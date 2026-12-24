/**
 * Admin audit log: one row per admin action that changes a user or a setting.
 *
 * Stores the target's user id, never their name or email: after a GDPR
 * erasure the log must not keep the personal data the erasure removed.
 * There is one shared admin login, so the actor is the panel session.
 */
const pool = require('../db/pool');

const ACTIONS = new Set([
    'user.erased', 'user.status_changed', 'user.approved', 'user.rejected', 'user.test_flag', 'user.updated',
    'users.exported', 'test.visibility', 'test.dummies_created'
]);

async function migrate(conn) {
    await conn.query(`
        CREATE TABLE IF NOT EXISTS admin_audit_log (
            id INT AUTO_INCREMENT PRIMARY KEY,
            action VARCHAR(40) NOT NULL,
            target_user_id VARCHAR(50) NULL,
            details TEXT NULL,
            actor VARCHAR(50) NOT NULL DEFAULT 'admin-panel',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_created (created_at),
            INDEX idx_target (target_user_id)
        )`);
}

function actorOf(req) {
    return req && req.isAdminPanel ? 'admin-panel' : (req && req.userId ? 'user:' + req.userId : 'admin-panel');
}

/** Never throws: a failed audit write is logged, the action itself stands. */
async function log(req, action, targetUserId, details) {
    if (!ACTIONS.has(action)) throw new Error('unknown audit action ' + action);
    try {
        await pool.execute(
            'INSERT INTO admin_audit_log (action, target_user_id, details, actor) VALUES (?, ?, ?, ?)',
            [action, targetUserId || null, details ? JSON.stringify(details) : null, actorOf(req)]);
    } catch (e) {
        console.error('[AUDIT] write failed:', action, targetUserId, e.message);
    }
}

async function list({ limit = 200 } = {}) {
    const n = Math.max(1, Math.min(500, parseInt(limit, 10) || 200));
    const [rows] = await pool.query(
        `SELECT id, action, target_user_id, details, actor, created_at
           FROM admin_audit_log ORDER BY created_at DESC, id DESC LIMIT ${n}`);
    return rows.map(r => ({ ...r, details: r.details ? safeJson(r.details) : null }));
}

/** Admin actions on one user, newest first (for the user detail drawer). */
async function forUser(userId, { limit = 50 } = {}) {
    const n = Math.max(1, Math.min(200, parseInt(limit, 10) || 50));
    const [rows] = await pool.query(
        `SELECT id, action, details, actor, created_at FROM admin_audit_log
          WHERE target_user_id = ? ORDER BY created_at DESC, id DESC LIMIT ${n}`, [userId]);
    return rows.map(r => ({ ...r, details: r.details ? safeJson(r.details) : null }));
}

function safeJson(s) { try { return JSON.parse(s); } catch { return null; } }

module.exports = { migrate, log, list, forUser, ACTIONS };
