/**
 * End-to-end: admin hardening against a REAL server and a throwaway database.
 * Never point this at production — it writes and erases rows.
 *
 * Same setup as test/auth.e2e.js (server on :3100, database helpado_authtest),
 * with ADMIN_PASSWORD=test-admin-password and TEST_ACCOUNT_EMAILS='qa+*@example.org':
 *   MYSQL_PORT=8889 node test/admin.e2e.js
 */
process.env.MYSQL_HOST = '127.0.0.1';
process.env.MYSQL_USER = 'root';
process.env.MYSQL_PASSWORD = 'root';
process.env.MYSQL_DATABASE = 'helpado_authtest';
const mysql = require('mysql2/promise');
const TestAccounts = require('../services/TestAccountService');

const ORIGIN = 'http://localhost:3100';
const BASE = ORIGIN + '/api';
let pass = 0, fail = 0;
const check = (name, ok, detail) => { (ok ? pass++ : fail++); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '   <-- ' + detail}`); };

let cookie = '', csrf = '';
async function login() {
    const res = await fetch(BASE + '/auth/admin-login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'test-admin-password' }) });
    const set = res.headers.getSetCookie();
    cookie = set.map(c => c.split(';')[0]).join('; ');
    csrf = set.find(c => c.startsWith('helpado_admin_csrf=')).split(';')[0].split('=')[1];
    return res;
}
async function api(method, path, body, { withCsrf = true } = {}) {
    const headers = { Cookie: cookie, 'X-Helpado-Client': 'admin' };
    if (body) headers['Content-Type'] = 'application/json';
    if (withCsrf && method !== 'GET') headers['X-CSRF-Token'] = csrf;
    const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    let json = null; try { json = await res.json(); } catch {}
    return { status: res.status, json, headers: res.headers };
}

(async () => {
    const db = await mysql.createPool({ host: '127.0.0.1', port: Number(process.env.MYSQL_PORT || 8889),
        user: 'root', password: 'root', database: 'helpado_authtest' });

    // ── Seed: a real user, the known test accounts, an env-pattern alias ─────
    const seed = [
        ['E2E_REAL',  'Real Person',    'real@example.org',        'Customer'],
        ['E2E_TOM',   'Test Tom',       'test-tom@test.invalid',   'Provider'],
        ['E2E_AYSE',  'Test Ayşe',      'test-ayse@test.invalid',  'Customer'],
        ['E2E_ANNA',  'QA Helper Anna', 'qa+helper@example.org',   'Customer'],
        ['E2E_DEMO',  'demo',           'demo@helphub.app',        'Customer'],
        ['E2E_ALIAS', 'Alias',          'qa+customer@example.org', 'Customer'],
    ];
    await db.query("DELETE FROM users WHERE id LIKE 'E2E\\_%'");
    for (const [id, name, email, role] of seed) {
        await db.query("INSERT INTO users (id, name, email, role, status, password) VALUES (?, ?, ?, ?, 'Active', 'hash-should-never-leave')",
            [id, name, email, role]);
    }

    // ── Migration on EXISTING data, as the first production deploy will see it ─
    await db.query('ALTER TABLE users DROP COLUMN is_test');
    const conn = await db.getConnection();
    await TestAccounts.migrate(conn, { TEST_ACCOUNT_EMAILS: 'qa+*@example.org' });
    conn.release();
    const [flags] = await db.query("SELECT id, email, is_test FROM users WHERE id LIKE 'E2E\\_%' ORDER BY id");
    const flag = Object.fromEntries(flags.map(r => [r.id, r.is_test]));
    check('real user is NOT marked as test', flag.E2E_REAL === 0, JSON.stringify(flag));
    check('Test Tom, Test Ayşe, QA Helper Anna, demo and the env alias are marked',
        ['E2E_TOM', 'E2E_AYSE', 'E2E_ANNA', 'E2E_DEMO', 'E2E_ALIAS'].every(k => flag[k] === 1), JSON.stringify(flag));
    check('demo account moved off the helphub.app domain', flags.find(r => r.id === 'E2E_DEMO').email === 'demo@test.invalid', flags.find(r => r.id === 'E2E_DEMO').email);
    const [[{ n }]] = await db.query("SELECT COUNT(*) n FROM users WHERE id LIKE 'E2E\\_%'");
    check('nothing was deleted', n === seed.length, n);

    // Admin un-flags one; a re-run (next deploy) must not undo that for built-ins.
    await db.query("UPDATE users SET is_test = 0 WHERE id = 'E2E_TOM'");
    const conn2 = await db.getConnection();
    await TestAccounts.migrate(conn2, {});
    conn2.release();
    const [[tom]] = await db.query("SELECT is_test FROM users WHERE id = 'E2E_TOM'");
    check('a later boot does not re-flag a built-in the admin cleared', tom.is_test === 0, tom.is_test);
    await db.query("UPDATE users SET is_test = 1 WHERE id = 'E2E_TOM'");

    // ── Login + session cookie on the real server ──────────────────────────────
    const lr = await login();
    check('admin-login → 200 with httpOnly cookie', lr.status === 200 && /HttpOnly/.test(lr.headers.getSetCookie().join()), lr.status);

    // ── Users list: no password column ──────────────────────────────────────────
    let r = await api('GET', '/users');
    const real = (r.json || []).find(u => u.id === 'E2E_REAL');
    check('GET /users → 200 and rows carry isTest', r.status === 200 && real && real.isTest === false, r.status);
    check('GET /users never returns the password column', (r.json || []).every(u => !('password' in u)), Object.keys(real || {}));
    check('GET /users does not leak the seeded hash anywhere', !JSON.stringify(r.json).includes('hash-should-never-leave'), 'leaked');

    // ── Stats exclude test accounts by default ─────────────────────────────────
    const [[{ all }]] = await db.query('SELECT COUNT(*) AS `all` FROM users');
    const [[{ nonTest }]] = await db.query('SELECT COUNT(*) AS nonTest FROM users WHERE is_test = 0');
    r = await api('GET', '/stats');
    check('stats exclude test accounts by default', r.json.totalUsers === nonTest && r.json.includeTest === false, `${r.json.totalUsers} vs ${nonTest}`);
    r = await api('GET', '/stats?includeTest=1');
    check('stats include them on request', r.json.totalUsers === all, `${r.json.totalUsers} vs ${all}`);

    // ── CSRF on the real server ─────────────────────────────────────────────────
    r = await api('PUT', '/admin/users/E2E_REAL/test', { isTest: true }, { withCsrf: false });
    check('state change without CSRF header → 403', r.status === 403, r.status);
    r = await api('PUT', '/admin/users/E2E_REAL/test', { isTest: true });
    check('test flag toggle with CSRF → 200', r.status === 200, r.status);
    r = await api('PUT', '/admin/users/E2E_REAL/test', { isTest: false });

    // ── Erase: email confirmation enforced server-side, audit entry written ──────
    r = await api('DELETE', '/admin/users/E2E_REAL', { confirmEmail: 'DELETE' });
    check('erase with the wrong confirmation → 400', r.status === 400 && r.json.error === 'confirm_email_mismatch', r.status);
    r = await api('DELETE', '/admin/users/E2E_REAL', {});
    check('erase with no confirmation → 400', r.status === 400, r.status);
    const [[still]] = await db.query("SELECT status FROM users WHERE id = 'E2E_REAL'");
    check('...and the user is untouched', still.status === 'Active', still.status);
    r = await api('DELETE', '/admin/users/E2E_REAL', { confirmEmail: ' REAL@example.org ' });
    check('erase with the matching email → 200', r.status === 200, r.status);
    const [[gone]] = await db.query("SELECT status, email FROM users WHERE id = 'E2E_REAL'");
    check('...user is erased', gone.status === 'Deleted' && !gone.email.includes('real@'), JSON.stringify(gone));

    r = await api('GET', '/admin/audit-log');
    const entries = r.json.entries || [];
    const erased = entries.find(e => e.action === 'user.erased' && e.target_user_id === 'E2E_REAL');
    check('audit log has the erasure', !!erased, JSON.stringify(entries.slice(0, 3)));
    check('audit log keeps no personal data of the erased user', !JSON.stringify(entries).includes('real@example.org') && !JSON.stringify(entries).includes('Real Person'), 'pii in log');
    check('audit log has both test-flag changes', entries.filter(e => e.action === 'user.test_flag' && e.target_user_id === 'E2E_REAL').length === 2, entries.length);

    // ── Headers on the real server ──────────────────────────────────────────────
    const page = await fetch(ORIGIN + '/admin/');
    const csp = page.headers.get('content-security-policy') || '';
    check('/admin CSP: script-src self only', /script-src 'self';/.test(csp) && !/unsafe/.test(csp), csp);
    check('/admin X-Robots-Tag noindex', /noindex/.test(page.headers.get('x-robots-tag') || ''), page.headers.get('x-robots-tag'));
    const app = await fetch(ORIGIN + '/');
    check('main app keeps its own CSP (UI5 needs it)', /ui5\.sap\.com/.test(app.headers.get('content-security-policy') || ''), 'changed');
    const evil = await fetch(BASE + '/health', { headers: { Origin: 'https://evil.example' } });
    check('CORS: unknown origin not reflected', evil.headers.get('access-control-allow-origin') === null, evil.headers.get('access-control-allow-origin'));

    await db.query("DELETE FROM users WHERE id LIKE 'E2E\\_%'");
    await db.query("DELETE FROM admin_audit_log WHERE target_user_id LIKE 'E2E\\_%'");
    await db.end();
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
