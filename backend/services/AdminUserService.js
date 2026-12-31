/**
 * Admin-only user operations: the detail drawer and helper-request decisions.
 *
 * The drawer shows what the admin needs to judge an account: profile, bookings,
 * reviews, reports and the admin audit history. It never returns chat content
 * (admins read a conversation only through a report, see TrustSafety).
 */
const pool = require('../db/pool');
const UserService = require('./UserService');
const { withoutEmail } = require('./photoUrl');
const MailService = require('./MailService');

const PROFILE_COLUMNS = [
    'id', 'name', 'email', 'role', 'status', 'avatar', 'bio', 'city', 'country', 'languages',
    'service_categories', 'rating', 'rate', 'trust_score', 'risk_score', 'subscription_plan',
    'is_test', 'created_at'
];

const notFound = () => Object.assign(new Error('user not found'), { status: 404 });

async function getDetail(id) {
    const [[profile]] = await pool.query(`SELECT ${PROFILE_COLUMNS.join(', ')} FROM users WHERE id = ?`, [id]);
    if (!profile) throw notFound();

    const [bookings] = await pool.query(
        `SELECT b.id, b.service, b.status, b.scheduled_date, b.created_at,
                b.customer_id, b.provider_id,
                cu.name AS customer_name, pu.name AS provider_name
           FROM bookings b
           LEFT JOIN users cu ON cu.id = b.customer_id
           LEFT JOIN users pu ON pu.id = b.provider_id
          WHERE b.customer_id = ? OR b.provider_id = ?
          ORDER BY b.created_at DESC LIMIT 50`, [id, id]);

    const [reviews] = await pool.query(
        `SELECT r.id, r.stars, r.comment, r.status, r.created_at, r.user_id, r.provider_id,
                au.name AS author_name, pu.name AS provider_name
           FROM ratings r
           LEFT JOIN users au ON au.id = r.user_id
           LEFT JOIN users pu ON pu.id = r.provider_id
          WHERE r.user_id = ? OR r.provider_id = ?
          ORDER BY r.created_at DESC LIMIT 50`, [id, id]);

    const [reports] = await pool.query(
        `SELECT rp.id, rp.category, rp.status, rp.description, rp.created_at, rp.reporter_id, rp.reported_id,
                ru.name AS reporter_name, du.name AS reported_name
           FROM reports rp
           LEFT JOIN users ru ON ru.id = rp.reporter_id
           LEFT JOIN users du ON du.id = rp.reported_id
          WHERE rp.reporter_id = ? OR (rp.reported_type = 'user' AND rp.reported_id = ?)
          ORDER BY rp.created_at DESC LIMIT 50`, [id, id]);

    const history = await require('./AuditService').forUser(id);

    return {
        profile: { ...profile, avatar: withoutEmail(profile.avatar), isTest: !!profile.is_test },
        bookings: bookings.map(b => ({ ...b, role: b.customer_id === id ? 'customer' : 'helper' })),
        reviews: reviews.map(r => ({ ...r, direction: r.user_id === id ? 'given' : 'received' })),
        reports: reports.map(r => ({ ...r, direction: r.reporter_id === id ? 'by' : 'against' })),
        history
    };
}

async function pendingHelper(id) {
    const [[u]] = await pool.query('SELECT id, name, email, status FROM users WHERE id = ?', [id]);
    if (!u) throw notFound();
    if (u.status !== 'Pending Approval') {
        throw Object.assign(new Error('This user has no open helper request'), { status: 409 });
    }
    return u;
}

/** Approve: account Active, helper keeps their categories, approval mail sent. */
async function approveHelper(id) {
    await pendingHelper(id);
    await UserService.approveUser(id);
}

/**
 * Decline (decision B): the person keeps a normal, active customer account.
 * Their helper categories are cleared so they do not appear as a helper, and
 * they are emailed the reason. A failed mail is logged; the decision stands.
 */
async function rejectHelper(id, reason) {
    const u = await pendingHelper(id);
    await pool.execute(
        "UPDATE users SET status = 'Active', role = 'Customer', service_categories = NULL WHERE id = ?", [id]);
    let mailed = false;
    try {
        await pool.execute(
            'INSERT INTO notifications (user_id, type, title, message) VALUES (?, ?, ?, ?)',
            [id, 'admin_warning', 'Helper request', 'Your helper request was not approved. We sent you an email with the reason.']);
    } catch (e) { console.error('[HELPER] notification failed:', e.message); }
    if (u.email) {
        try {
            await MailService.sendEmail({ to: u.email, ...MailService.helperRejectedEmail(u.name, reason) });
            mailed = true;
        } catch (e) { console.error('[HELPER] rejection mail failed:', e.message); }
    }
    return { mailed };
}

module.exports = { getDetail, approveHelper, rejectHelper, PROFILE_COLUMNS };
