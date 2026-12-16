const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const pool = require('../db/pool');
const { JWT_SECRET } = require('../config/secrets');
const { checkAdminSession, userAccessToken, userCsrfOk } = require('./security');

// The static x-admin-token master key (ADMIN_PANEL_TOKEN) is gone: it sat in
// the browser's sessionStorage and never expired. Admin access is now the
// httpOnly session cookie from POST /api/auth/admin-login (see security.js),
// or a Bearer JWT of a user whose role is Admin.

const handleAsync = (fn) => (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
};

// Every admin API call counts against this, per IP. Generous for a person
// clicking through the panel, tight for anything scripted.
const adminLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'Too many admin requests. Try again in a few minutes.' }
});

/**
 * Admin cookie session → true (passes), or answers 401/403 itself and returns
 * false. 'none' means no admin cookie was sent: the caller decides what next.
 */
function adminSessionGate(req, res) {
    // A Bearer token decides on its own. The admin cookie only counts for the
    // panel's own requests (X-Helpado-Client: admin, see checkAdminSession).
    if (String(req.headers.authorization || '').startsWith('Bearer ')) return 'none';
    const state = checkAdminSession(req);
    if (state === 'ok') { req.isAdminPanel = true; return true; }
    if (state === 'csrf') { res.status(403).json({ success: false, error: 'csrf_failed' }); return false; }
    if (state === 'invalid') { res.status(401).json({ success: false, error: 'admin_session_invalid' }); return false; }
    return 'none';
}

function requireAdmin(req, res, next) {
    adminLimiter(req, res, () => requireAdminInner(req, res, next));
}

async function requireAdminInner(req, res, next) {
    const gate = adminSessionGate(req, res);
    if (gate === true) return next();
    if (gate === false) return;

    // Identity comes from a signed JWT only. The previous x-user-id / ?user_id
    // fallback let any caller claim to be an admin just by setting a header.
    try {
        const userId = await authenticate(req, res);
        if (!userId) return;
        const [[user]] = await pool.query('SELECT role FROM users WHERE id = ?', [userId]);
        // The seed writes 'Admin'; compare case-insensitively so the panel's
        // Admin role and any lower-case variant both count.
        if (!user || !isAdminRole(user.role)) return res.status(403).json({ success: false, error: 'Admin only' });
        req.userId = userId;
        next();
    } catch (e) { next(e); }
}

function isAdminRole(role) { return String(role || '').toLowerCase() === 'admin'; }

// Statuses that end a session: an admin ban ('Blocked') and a GDPR erasure
// ('Deleted'). Checked on EVERY token-authenticated call — a still-valid access
// token used to keep a banned user fully functional for its remaining lifetime.
const DISABLED_STATUSES = new Set(['Blocked', 'Deleted']);

async function accountDisabled(userId) {
    const [[user]] = await pool.query('SELECT status FROM users WHERE id = ?', [userId]);
    return !user || DISABLED_STATUSES.has(user.status);
}

/**
 * The one place a credential becomes req.userId: a Bearer token (mobile app)
 * or the httpOnly access cookie (web app). Answers 401/403 itself and returns
 * null on any failure (no/invalid token, CSRF, disabled account), so every
 * middleware below shares the same rules.
 */
async function authenticate(req, res) {
    const { token, fromCookie } = userAccessToken(req);
    if (!token) { res.status(401).json({ success: false, error: 'Not authenticated' }); return null; }
    let userId;
    try {
        userId = jwt.verify(token, JWT_SECRET).userId;
    } catch {
        res.status(401).json({ success: false, error: 'Invalid or expired token' }); return null;
    }
    // Cookies travel automatically, so a cookie-authenticated change must also
    // prove it came from our page (double-submit CSRF). Bearer needs no check.
    if (fromCookie && !userCsrfOk(req, userId)) {
        res.status(403).json({ success: false, error: 'csrf_failed' }); return null;
    }
    if (await accountDisabled(userId)) {
        res.status(401).json({ success: false, error: 'account_disabled' }); return null;
    }
    return userId;
}

async function requireAuth(req, res, next) {
    try {
        const userId = await authenticate(req, res);
        if (!userId) return;
        req.userId = userId;
        next();
    } catch (e) { next(e); }
}

async function requireTerms(req, res, next) {
    const [[user]] = await pool.query('SELECT terms_accepted_at FROM users WHERE id = ?', [req.userId]);
    if (!user || !user.terms_accepted_at) {
        return res.status(403).json({ success: false, error: 'terms_required' });
    }
    next();
}

// Like requireAuth, but a missing/invalid token just leaves req.userId unset.
// For public reads that get personalised when a token is present (providers
// list: blocked users are dropped for the caller).
async function optionalAuth(req, res, next) {
    const { token, fromCookie } = userAccessToken(req);
    if (!token) return next();
    try {
        const payload = jwt.verify(token, JWT_SECRET);
        if (fromCookie && !userCsrfOk(req, payload.userId)) return next();   // anonymous, not an error
        if (!(await accountDisabled(payload.userId))) req.userId = payload.userId;
    } catch { /* anonymous */ }
    next();
}

/**
 * SQL fragment excluding users blocked in EITHER direction relative to
 * `userId`, for use as `AND <col> NOT IN (...)`. Returns { sql, params };
 * with no user it excludes nothing.
 */
function blockExclusion(column, userId) {
    if (!userId) return { sql: '', params: [] };
    return {
        sql: ` AND ${column} NOT IN (
                  SELECT blocked_id FROM user_blocks WHERE blocker_id = ?
                  UNION
                  SELECT blocker_id FROM user_blocks WHERE blocked_id = ?)`,
        params: [userId, userId]
    };
}

async function isBlocked(userA, userB) {
    const [[row]] = await pool.query(
        'SELECT id FROM user_blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)',
        [userA, userB, userB, userA]
    );
    return !!row;
}

/**
 * Ownership guards.
 *
 * Before these, every id came from the client: the URL said whose bookings to
 * read, the body said who was sending a message. Identity now comes from the
 * verified JWT (req.userId) and the client-supplied id is either checked
 * against it or overwritten by it.
 */

// The :param must be the caller's own id. A valid admin session also passes:
// an admin acting on a user's record is legitimate.
function requireSelfParam(sParam) {
    return [function (req, res, next) {
        const gate = adminSessionGate(req, res);
        if (gate === true) return next();
        if (gate === false) return;
        authenticate(req, res).then(function (userId) {
            if (!userId) return;
            req.userId = userId;
            next();
        }).catch(next);
    }, function (req, res, next) {
        if (!req.isAdminPanel && String(req.params[sParam]) !== String(req.userId)) {
            return res.status(403).json({ success: false, error: 'Not your data' });
        }
        next();
    }];
}

// Ignore whatever the body claims for these fields and use the real identity.
function forceBodyUser(...aFields) {
    return [requireAuth, function (req, res, next) {
        aFields.forEach(function (f) { req.body[f] = req.userId; });
        next();
    }];
}

// Wraps an async ownership check with auth + consistent error handling.
function ownershipGuard(fnCheck) {
    return async function (req, res, next) {
        try {
            const userId = await authenticate(req, res);
            if (!userId) return;
            req.userId = userId;
            await fnCheck(req, res, next);
        } catch (err) {
            next(err);
        }
    };
}

// Caller must be the customer or the provider on the booking in :id.
const requireBookingParticipant = ownershipGuard(async (req, res, next) => {
    const [[row]] = await pool.query(
        'SELECT customer_id, provider_id FROM bookings WHERE id = ?', [req.params.id]);
    if (!row) return res.status(404).json({ success: false, error: 'Booking not found' });
    if (String(row.customer_id) !== String(req.userId) &&
        String(row.provider_id) !== String(req.userId)) {
        return res.status(403).json({ success: false, error: 'Not your booking' });
    }
    req.booking = row;
    next();
});

// Caller must be one of the two participants of the conversation.
const requireConversationParticipant = ownershipGuard(async (req, res, next) => {
    const sId = req.params.conversationId || req.body.conversation_id;
    const [[row]] = await pool.query(
        'SELECT participant_1, participant_2 FROM conversations WHERE id = ?', [sId]);
    if (!row) return res.status(404).json({ success: false, error: 'Conversation not found' });
    if (String(row.participant_1) !== String(req.userId) &&
        String(row.participant_2) !== String(req.userId)) {
        return res.status(403).json({ success: false, error: 'Not your conversation' });
    }
    next();
});

// Caller must be the poster or the assigned provider of the task in :id.
const requireTaskParticipant = ownershipGuard(async (req, res, next) => {
    const [[row]] = await pool.query(
        'SELECT poster_id, assigned_provider_id FROM tasks WHERE id = ?', [req.params.id]);
    if (!row) return res.status(404).json({ success: false, error: 'Task not found' });
    if (String(row.poster_id) !== String(req.userId) &&
        String(row.assigned_provider_id) !== String(req.userId)) {
        return res.status(403).json({ success: false, error: 'Not your task' });
    }
    next();
});

// Caller must have posted the task in :id.
const requireTaskOwner = ownershipGuard(async (req, res, next) => {
    const [[row]] = await pool.query('SELECT poster_id FROM tasks WHERE id = ?', [req.params.id]);
    if (!row) return res.status(404).json({ success: false, error: 'Task not found' });
    if (String(row.poster_id) !== String(req.userId)) {
        return res.status(403).json({ success: false, error: 'Not your task' });
    }
    next();
});

module.exports = {
    handleAsync, requireAdmin, requireAuth, optionalAuth, requireTerms, isBlocked, isAdminRole, blockExclusion,
    requireSelfParam, forceBodyUser,
    requireBookingParticipant, requireConversationParticipant,
    requireTaskOwner, requireTaskParticipant
};
