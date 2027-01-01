const pool = require('../db/pool');
const path = require('path');
const fs = require('fs');
const MailService = require('./MailService');
const { blockExclusion } = require('../middleware/auth');
const { approxCoord } = require('./privacy');
const { photoUrl, withoutEmail } = require('./photoUrl');
const https = require('https');

// Nominatim asks callers to identify the application. The website does that;
// a personal address must not be sent to a third party or sit in a public repo.
const GEOCODE_USER_AGENT = 'Helpado/1.0 (+https://helpado.de)';

/**
 * Geocode a human-readable address using OpenStreetMap Nominatim (no API key needed).
 * Returns { lat, lng } or null if the address cannot be resolved.
 */
async function geocodeAddress({ street_name, street_number, city, state, country, pincode } = {}) {
    const parts = [
        street_number && street_name ? `${street_number} ${street_name}` : (street_name || ''),
        city,
        state,
        pincode,
        country
    ].filter(Boolean);
    if (!parts.length) return null;

    const q = encodeURIComponent(parts.join(', '));
    const url = `https://nominatim.openstreetmap.org/search?q=${q}&format=json&limit=1`;

    return new Promise((resolve) => {
        const req = https.get(url, { headers: { 'User-Agent': GEOCODE_USER_AGENT } }, (res) => {
            let body = '';
            res.on('data', d => body += d);
            res.on('end', () => {
                try {
                    const results = JSON.parse(body);
                    if (results && results[0]) {
                        resolve({ lat: parseFloat(results[0].lat), lng: parseFloat(results[0].lon) });
                    } else {
                        resolve(null);
                    }
                } catch { resolve(null); }
            });
        });
        req.on('error', () => resolve(null));
        req.setTimeout(5000, () => { req.destroy(); resolve(null); });
    });
}

const UPLOADS_DIR = path.join(__dirname, '../uploads');

// Admin user list. Explicit columns: SELECT * also sent the password column
// (and every other internal field) to the browser.
const ADMIN_LIST_COLUMNS = [
    'id', 'name', 'email', 'role', 'status', 'avatar', 'onboarded', 'provider', 'bio',
    'rating', 'rate', 'city', 'country', 'languages', 'service_categories', 'created_at',
    'trust_level', 'trust_score', 'risk_score', 'subscription_plan', 'is_test'
];

async function getAll() {
    const [rows] = await pool.query(`SELECT ${ADMIN_LIST_COLUMNS.join(', ')} FROM users ORDER BY created_at DESC`);
    return rows.map(r => ({ ...r, avatar: withoutEmail(r.avatar), isTest: !!r.is_test }));
}

async function setTestFlag(id, isTest) {
    const [r] = await pool.execute('UPDATE users SET is_test = ? WHERE id = ?', [isTest ? 1 : 0, id]);
    if (!r.affectedRows) throw Object.assign(new Error('user not found'), { status: 404 });
}

const ADDRESS_FIELDS = ['street_name', 'street_number', 'city', 'state', 'country', 'pincode'];

async function updateUser(id, b) {
    if (b.pincode && !/^[A-Za-z0-9\s\-]{3,10}$/.test(b.pincode.trim())) {
        throw Object.assign(new Error('Invalid postal code format'), { status: 400, code: 'postal_code' });
    }

    const fields = [];
    const values = [];
    const add = (col, val) => { fields.push(`${col} = ?`); values.push(val); };

    if (b.name        !== undefined) add('name',              b.name || null);
    if (b.bio         !== undefined) add('bio',               b.bio || null);
    if (b.languages   !== undefined) add('languages',         b.languages || null);
    if (b.years       !== undefined) add('years',             parseInt(b.years || 0));
    if (b.phone       !== undefined) add('phone',             b.phone || null);
    if (b.rate        !== undefined) add('rate',              parseFloat(b.rate || 0));
    if (b.availability !== undefined) {
        add('availability', Array.isArray(b.availability) ? b.availability.join(',') : (b.availability || ''));
    }
    if (b.accepts_bookings !== undefined) add('accepts_bookings', b.accepts_bookings ? 1 : 0);
    if (b.serviceCategories !== undefined) {
        const cats = Array.isArray(b.serviceCategories)
            ? b.serviceCategories
            : (b.serviceCategories || '').split(',').filter(Boolean);
        // Fetch current plan to enforce free-tier category limit
        const [[current]] = await pool.query('SELECT subscription_plan, role FROM users WHERE id = ?', [id]);
        if (current && current.role === 'provider' && (current.subscription_plan || 'free') === 'free' && cats.length > 3) {
            throw Object.assign(new Error('Free providers can list up to 3 service categories. Upgrade to Pro for unlimited.'), { status: 400, code: 'category_limit' });
        }
        add('service_categories', cats.join(','));
    }
    if (b.street_name   !== undefined) add('street_name',   b.street_name || null);
    if (b.street_number !== undefined) add('street_number', b.street_number || null);
    if (b.city          !== undefined) add('city',          b.city || null);
    if (b.state         !== undefined) add('state',         b.state || null);
    if (b.country       !== undefined) add('country',       b.country || null);
    if (b.pincode       !== undefined) add('pincode',       b.pincode || null);
    if (b.lat           !== undefined) add('lat',           parseFloat(b.lat) || null);
    if (b.lng           !== undefined) add('lng',           parseFloat(b.lng) || null);

    // The stored map position belongs to the stored address. It used to survive a
    // move, and even the removal of the address; drop it when the address changes.
    const latLngExplicit = b.lat !== undefined || b.lng !== undefined;
    const sentAddress = ADDRESS_FIELDS.filter(k => b[k] !== undefined);
    if (sentAddress.length && !latLngExplicit) {
        const [[old]] = await pool.query(`SELECT ${ADDRESS_FIELDS.join(', ')} FROM users WHERE id = ?`, [id]);
        if (old && sentAddress.some(k => String(b[k] || '') !== String(old[k] || ''))) {
            add('lat', null);
            add('lng', null);
        }
    }

    if (fields.length === 0) throw Object.assign(new Error('No fields to update'), { status: 400 });

    values.push(id);
    await pool.execute(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, values);

    // Auto-geocode: if address fields changed but lat/lng weren't explicitly provided,
    // look the address up. Without a position a helper is in no search, so the
    // caller gets the result and can say so.
    if (sentAddress.length && !latLngExplicit) {
        // Fetch current address from DB and geocode
        const [[row]] = await pool.query(
            'SELECT street_name, street_number, city, state, country, pincode, lat, lng FROM users WHERE id = ?', [id]
        );
        if (row && row.lat != null) return { position: { lat: Number(row.lat), lng: Number(row.lng) } };
        // A country alone would put a helper in the middle of it.
        if (row && (row.city || row.pincode)) {
            const find = module.exports.geocodeAddress;
            let coords = await find(row);
            // A street nobody knows must not hide a helper whose city is right.
            if (!coords && row.city && (row.street_name || row.state || row.pincode)) {
                coords = await find({ city: row.city, country: row.country });
            }
            if (coords) {
                await pool.execute('UPDATE users SET lat = ?, lng = ? WHERE id = ?', [coords.lat, coords.lng, id]);
                return { position: { lat: coords.lat, lng: coords.lng } };
            }
        }
        return { position: null };
    }
    return {};
}

async function uploadAvatar(id, filenameOrUrl) {
    const [existing] = await pool.query('SELECT avatar FROM users WHERE id = ?', [id]);
    const oldAvatar = existing[0]?.avatar;
    // Clean up old local file only (skip Cloudinary/external URLs)
    if (oldAvatar && oldAvatar.startsWith('/uploads/')) {
        const oldPath = path.join(UPLOADS_DIR, path.basename(oldAvatar));
        if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }
    // Cloudinary gives a full https URL; local disk gives just a filename
    const avatarUrl = filenameOrUrl.startsWith('http')
        ? filenameOrUrl
        : `/uploads/${filenameOrUrl}`;
    await pool.execute('UPDATE users SET avatar = ? WHERE id = ?', [avatarUrl, id]);
    return avatarUrl;
}

// What makes a user a helper on the marketplace: they offer at least one
// category and are not suspended (TrustService auto-suspend). There is no
// separate "provider" role to check — people become helpers by filling in
// their categories. Every query that counts or lists helpers must use this
// same predicate; the home activity strip once counted role = 'provider'
// instead, found nobody, and hid itself on the live site.
const HELPER_WHERE = `users.service_categories IS NOT NULL
                 AND users.service_categories != ''
                 AND users.service_categories != 'None'
                 AND (users.status IS NULL OR users.status = 'Active')`;

const HERO_CATEGORY = 'Cleaning';

async function getProviders(category, viewerId) {
    // Select monetization columns alongside existing fields
    // created_at and completed_jobs back the two facts shown on a provider card.
    // They replaced a "Verified" badge that claimed an identity check nobody
    // performs — these are things the database can actually prove.
    // NB: trust_level is deliberately NOT selected. It is an internal moderation
    // score (account age + activity + absence of reports), not a verification,
    // and must not be surfaced to users as one.
    // This list is PUBLIC (no login needed). Phone, booking value and exact
    // coordinates used to be in it, so anyone could collect them; keep them out.
    let sql = `SELECT id, name, avatar, bio, rating, rate, city, state, country,
                      lat, lng, languages, years, availability, accepts_bookings, service_categories,
                      subscription_plan, featured_until, featured_category,
                      created_at,
                      (SELECT COUNT(*) FROM bookings b
                        WHERE b.provider_id = users.id
                          AND b.status = 'completed') AS completed_jobs,
                      (SELECT COUNT(*) FROM ratings r
                        WHERE r.provider_id = users.id
                          AND r.status != 'rejected') AS review_count
               FROM users
               WHERE ${HELPER_WHERE}`;
    const params = [];
    if (category) {
        sql += ' AND FIND_IN_SET(?, service_categories)';
        params.push(category);
    }
    // A block is mutual for discovery: whoever blocked whom, neither sees the
    // other in the list, the map or search (which all come from this query).
    const excl = blockExclusion('users.id', viewerId);
    sql += excl.sql; params.push(...excl.params);
    // Test/dummy accounts disappear while the admin switch is off.
    const hidden = await require('./SettingsService').hiddenTestFilter('users.id', viewerId);
    sql += hidden.sql; params.push(...hidden.params);
    // Ranking: featured (1000) → Pro (+20) → hero category (+15) → rating×10
    const heroBoost  = category === HERO_CATEGORY ? 15 : 0;
    const catParam   = category || '';
    sql += `
        ORDER BY
          (CASE WHEN featured_until > NOW()
                 AND (featured_category = ? OR featured_category IS NULL)
                THEN 1000 ELSE 0 END) DESC,
          (CASE WHEN subscription_plan = 'pro' THEN 20 ELSE 0 END
           + ${heroBoost}
           + COALESCE(rating, 0) * 10) DESC`;
    params.push(catParam);

    const [rows] = await pool.query(sql, params);
    return rows.map(u => ({
        id: u.id,
        name: u.name,
        photo: photoUrl(u.avatar),
        bio: u.bio || '',
        // Was `|| 5.0`: a brand-new helper with no reviews showed five stars,
        // a stronger trust signal than anyone who had actually been reviewed.
        // 0 with review_count 0 lets the client show "New" instead of stars.
        rating: Number(u.review_count) > 0 ? (u.rating || 0) : 0,
        rate: u.rate || 0,
        currency: 'EUR',
        city: u.city || '',
        lat: approxCoord(u.lat),
        lng: approxCoord(u.lng),
        languages: u.languages || '',
        years: u.years || 0,
        availability: u.availability || 'Available Now',
        accepts_bookings: !!u.accepts_bookings,
        serviceType: u.service_categories || '',
        service_categories: u.service_categories || '',
        subscription_plan: u.subscription_plan || 'free',
        featured_until: u.featured_until || null,
        featured_category: u.featured_category || null,
        // This map is an allowlist, not a passthrough — selecting a column is
        // not enough, it has to be copied here too. Adding created_at and
        // completed_jobs to the SELECT alone left both undefined on the client,
        // so the profile facts silently rendered blank in production.
        // The allowlist is also why trust_level has never leaked; keep it that way.
        created_at: u.created_at || null,
        completed_jobs: Number(u.completed_jobs) || 0,
        review_count: Number(u.review_count) || 0
    }));
}

async function getProviderRatings(providerId) {
    const [rows] = await pool.query(
        `SELECT r.id, r.stars, r.comment, r.created_at, r.status,
                COALESCE(u.name, r.reviewer_name, 'Anonymous') AS reviewer_name,
                u.avatar AS reviewer_avatar
         FROM ratings r
         LEFT JOIN users u ON u.id = r.user_id
         WHERE r.provider_id = ? AND r.status IN ('approved', 'pending')
         ORDER BY r.created_at DESC`,
        [providerId]
    );
    return rows.map(r => ({ ...r, reviewer_avatar: photoUrl(r.reviewer_avatar) }));
}

/**
 * New accounts used to start at 5.0 (the column default), so people nobody had
 * reviewed showed "5 / 5". Runs at every start and only touches rows whose
 * rating no review backs up; the default is now "no rating".
 */
async function clearUnearnedRatings(conn = pool) {
    await conn.query('ALTER TABLE users ALTER COLUMN rating SET DEFAULT NULL');
    const [r] = await conn.query(
        `UPDATE users u SET u.rating = NULL
         WHERE u.rating IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM ratings r WHERE r.provider_id = u.id AND r.status != 'rejected')`);
    return r.affectedRows;
}

async function createRating({ provider_id, user_id, reviewer_name, stars, comment }) {
    if (!provider_id) throw Object.assign(new Error('provider_id is required'), { status: 400 });
    if (!user_id)     throw Object.assign(new Error('user_id is required — must be logged in to rate'), { status: 400 });
    if (user_id === provider_id) throw Object.assign(new Error('You cannot rate yourself'), { status: 400 });
    const iStars = parseInt(stars);
    if (!iStars || iStars < 1 || iStars > 5) throw Object.assign(new Error('stars must be 1–5'), { status: 400 });

    // You may only review someone you actually hired. Without this, any logged-in
    // user could rate any provider they had never met — enough for a competitor to
    // sink a provider's rating, and it made every existing rating meaningless.
    // Hiding the form client-side is not sufficient: this endpoint is callable
    // directly.
    const [[booked]] = await pool.query(
        "SELECT id FROM bookings WHERE customer_id = ? AND provider_id = ? AND status = 'completed' LIMIT 1",
        [user_id, provider_id]
    );
    if (!booked) {
        throw Object.assign(
            new Error('You can only review a helper after a completed booking with them'),
            { status: 403, code: 'review_not_booked' }
        );
    }

    const [[existing]] = await pool.query('SELECT id, status FROM ratings WHERE provider_id = ? AND user_id = ?', [provider_id, user_id]);
    // Changing a review the team took down would have put it back online.
    if (existing && existing.status === 'rejected') {
        throw Object.assign(new Error('This review was removed and cannot be changed'), { status: 403, code: 'review_removed' });
    }
    if (existing) {
        await pool.execute(
            'UPDATE ratings SET stars = ?, comment = ?, reviewer_name = ?, status = ?, created_at = NOW() WHERE provider_id = ? AND user_id = ?',
            [iStars, comment || null, reviewer_name || 'Anonymous', 'pending', provider_id, user_id]
        );
    } else {
        await pool.execute(
            'INSERT INTO ratings (provider_id, user_id, reviewer_name, stars, comment, status) VALUES (?, ?, ?, ?, ?, ?)',
            [provider_id, user_id, reviewer_name || 'Anonymous', iStars, comment || null, 'pending']
        );
    }

    const [[{ avg }]] = await pool.query(
        "SELECT ROUND(AVG(stars), 1) AS avg FROM ratings WHERE provider_id = ? AND status != 'rejected'",
        [provider_id]
    );
    await pool.execute('UPDATE users SET rating = ? WHERE id = ?', [avg || null, provider_id]);
    return { newAverage: avg, updated: !!existing };
}

async function updateStatus(id, status) {
    if (!status) throw Object.assign(new Error('status is required'), { status: 400 });
    await pool.execute('UPDATE users SET status = ? WHERE id = ?', [status, id]);
}

async function approveUser(id) {
    await pool.execute("UPDATE users SET status = 'Active' WHERE id = ?", [id]);
    try {
        const [[user]] = await pool.query('SELECT name, email FROM users WHERE id = ?', [id]);
        if (user) {
            await pool.execute(
                'INSERT INTO notifications (user_id, type, title, message) VALUES (?, ?, ?, ?)',
                [id, 'admin_warning', '🎉 Account Approved!',
                 'Your provider account has been approved. You can now receive bookings and apply to tasks.']
            );
            if (user.email) {
                // Same sender and provider as the login mail (SMTP_FROM via Resend).
                const mail = MailService.providerApprovedEmail(user.name);
                await MailService.sendEmail({ to: user.email, ...mail });
            }
        }
    } catch (e) {
        console.error('Provider approval notification error:', e.message);
    }
}

async function onboardUser(id, { name, role, bio }) {
    const newStatus = role === 'Provider' ? 'Pending Approval' : 'Active';
    await pool.execute(
        'UPDATE users SET name = ?, role = ?, bio = ?, onboarded = 1, status = ? WHERE id = ?',
        [name || null, role || 'Customer', bio || null, newStatus, id]
    );
    return newStatus;
}

async function updateProfile(id, { name, bio, avatar }) {
    await pool.execute(
        'UPDATE users SET name = ?, bio = ?, avatar = ? WHERE id = ?',
        [name || null, bio || null, avatar || null, id]
    );
}

module.exports = {
    geocodeAddress, getAll, updateUser, uploadAvatar, getProviders, getProviderRatings,
    createRating, updateStatus, approveUser, onboardUser, updateProfile,
    setTestFlag, clearUnearnedRatings, ADMIN_LIST_COLUMNS, HELPER_WHERE
};
