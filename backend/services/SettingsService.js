/**
 * Small on/off settings an admin can change without a deploy.
 *
 * show_test_accounts: whether test/dummy accounts (users.is_test) appear in the
 * public app. On by default. Read on every request rather than cached, so the
 * switch takes effect at once and stays right with more than one server.
 */
const pool = require('../db/pool');

const SHOW_TEST = 'show_test_accounts';

async function migrate(conn) {
    await conn.query(`
        CREATE TABLE IF NOT EXISTS app_settings (
            name VARCHAR(50) PRIMARY KEY,
            value VARCHAR(255) NOT NULL,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        )`);
}

/** True unless an admin switched it off. */
async function getShowTestAccounts() {
    try {
        const [rows] = await pool.query('SELECT value FROM app_settings WHERE name = ?', [SHOW_TEST]);
        return !(rows && rows[0] && rows[0].value === '0');
    } catch (e) {
        // Requests arriving before the boot migration created the table: default.
        if (e.code === 'ER_NO_SUCH_TABLE') return true;
        throw e;
    }
}

async function setShowTestAccounts(show) {
    await pool.execute(
        'INSERT INTO app_settings (name, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)',
        [SHOW_TEST, show ? '1' : '0']);
}

/**
 * SQL fragment for public lists: '' while test accounts are shown, otherwise
 * "not a test user" on a user-id column. A viewer who is a test account
 * themselves still sees them, so testing goes on while visitors see none.
 */
async function hiddenTestFilter(column, viewerId) {
    if (await getShowTestAccounts()) return { sql: '', params: [] };
    const sql = ` AND (${column} NOT IN (SELECT id FROM users WHERE is_test = 1)`;
    if (!viewerId) return { sql: sql + ')', params: [] };
    return {
        sql: sql + ' OR EXISTS (SELECT 1 FROM users viewer WHERE viewer.id = ? AND viewer.is_test = 1))',
        params: [viewerId]
    };
}

module.exports = { migrate, getShowTestAccounts, setShowTestAccounts, hiddenTestFilter };
