/**
 * Test / QA / demo accounts: marked with users.is_test = 1 and left out of the
 * admin statistics by default. Never deleted.
 *
 * Built-in rules cover the accounts that exist today (Test Tom, Test Ayşe,
 * QA Helper Anna, the demo account and anything on the reserved .invalid TLD).
 * Personal +alias addresses are NOT written into code: list them in the
 * TEST_ACCOUNT_EMAILS env var, comma-separated, '*' as a wildcard, e.g.
 *   TEST_ACCOUNT_EMAILS=someone+*@gmail.com,qa@example.org
 * An admin can also flip the flag per user in the panel.
 */
const BUILTIN_NAMES  = ['Test Tom', 'Test Ayşe', 'QA Helper Anna'];
const BUILTIN_EMAILS = ['demo@helphub.app', 'demo@test.invalid'];
const INVALID_TLD    = '%@%.invalid';

/** '*' → SQL LIKE '%', with LIKE's own wildcards escaped. */
function globToLike(pattern) {
    return String(pattern).trim().toLowerCase()
        .replace(/[\\%_]/g, c => '\\' + c)
        .replace(/\*/g, '%');
}

function envPatterns(env = process.env) {
    return String(env.TEST_ACCOUNT_EMAILS || '').split(',').map(s => s.trim()).filter(Boolean);
}

/**
 * Pure: the WHERE clause matching test accounts.
 * includeBuiltins=false gives only the env patterns (re-applied on every boot;
 * the built-in rules run once, when the column is created, so an admin
 * un-flagging one of them is not undone by the next deploy).
 */
function matchSql({ env = process.env, includeBuiltins = true } = {}) {
    const clauses = [], params = [];
    if (includeBuiltins) {
        clauses.push(`name IN (${BUILTIN_NAMES.map(() => '?').join(', ')})`);
        params.push(...BUILTIN_NAMES);
        clauses.push(`LOWER(email) IN (${BUILTIN_EMAILS.map(() => '?').join(', ')})`);
        params.push(...BUILTIN_EMAILS);
        clauses.push('LOWER(email) LIKE ?');
        params.push(INVALID_TLD);
    }
    for (const p of envPatterns(env)) {
        clauses.push("LOWER(email) LIKE ? ESCAPE '\\\\'");
        params.push(globToLike(p));
    }
    return { where: clauses.length ? '(' + clauses.join(' OR ') + ')' : '0', params };
}

/** Boot migration: column, one-time built-in marking, env marking, demo email. */
async function migrate(conn, env = process.env) {
    const [cols] = await conn.query("SHOW COLUMNS FROM users LIKE 'is_test'");
    const created = cols.length === 0;
    if (created) {
        await conn.query('ALTER TABLE users ADD COLUMN is_test TINYINT(1) NOT NULL DEFAULT 0');
    }
    // The demo account carried the pre-rebrand domain helphub.app (not ours).
    const [[clash]] = await conn.query("SELECT COUNT(*) AS n FROM users WHERE email = 'demo@test.invalid'");
    if (!clash.n) {
        await conn.query("UPDATE users SET email = 'demo@test.invalid' WHERE email = 'demo@helphub.app'");
    }
    const m = matchSql({ env, includeBuiltins: created });
    if (m.where !== '0') {
        const [r] = await conn.query(`UPDATE users SET is_test = 1 WHERE is_test = 0 AND ${m.where}`, m.params);
        if (r.affectedRows) console.log(`[USERS] Marked ${r.affectedRows} test account(s)`);
    }
}

/** SQL fragment for "not a test user" on a user-id column; '' when including test data. */
function excludeTestUsers(column, includeTest) {
    return includeTest ? '' : ` AND ${column} NOT IN (SELECT id FROM users WHERE is_test = 1)`;
}

module.exports = { matchSql, globToLike, envPatterns, migrate, excludeTestUsers, BUILTIN_NAMES, BUILTIN_EMAILS };
