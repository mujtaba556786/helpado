/**
 * End-to-end: the test-account switch and the dummies on a REAL server and a
 * throwaway database. Never point this at production, it writes and deletes rows.
 * Same setup as test/admin.e2e.js:  MYSQL_PORT=8889 node test/test-accounts.e2e.js
 */
const jwt   = require('jsonwebtoken');
const mysql = require('mysql2/promise');
const BASE = 'http://localhost:3100/api';
let pass = 0, fail = 0;
const check = (name, ok, detail) => { (ok ? pass++ : fail++); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '   <-- ' + JSON.stringify(detail)}`); };

(async () => {
    const db = await mysql.createPool({ host: '127.0.0.1', port: Number(process.env.MYSQL_PORT || 8889),
        user: 'root', password: 'root', database: 'helpado_authtest', dateStrings: true });
    const clean = async () => {
        await db.query("DELETE FROM tasks WHERE id LIKE 'DUMMY\\_%' OR id LIKE 'SW\\_%'");
        await db.query("DELETE FROM users WHERE id LIKE 'DUMMY\\_%' OR id LIKE 'SW\\_%'");
        await db.query("DELETE FROM app_settings WHERE name = 'show_test_accounts'");
        await db.query("DELETE FROM admin_audit_log WHERE action LIKE 'test.%'");
    };
    await clean();
    for (const [id, t] of [['SW_REAL', 0], ['SW_TESTER', 1], ['SW_HELPER', 0]])
        await db.query("INSERT INTO users (id, name, email, status, is_test, service_categories, lat, lng) VALUES (?, ?, ?, 'Active', ?, ?, 52.7, 13.1)",
            [id, id, id + '@example.org', t, id === 'SW_HELPER' ? 'Cleaning' : null]);
    await db.query("INSERT INTO tasks (id, poster_id, title, category) VALUES ('SW_T1', 'SW_REAL', 'Real task', 'Moving')");

    const login = await fetch(BASE + '/auth/admin-login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'test-admin-password' }) });
    const set = login.headers.getSetCookie();
    const csrf = set.find(c => c.startsWith('helpado_admin_csrf=')).split(';')[0].split('=')[1];
    const admin = async (method, path, body) => (await fetch(BASE + path, { method, body: body && JSON.stringify(body),
        headers: { Cookie: set.map(c => c.split(';')[0]).join('; '), 'X-Helpado-Client': 'admin', 'X-CSRF-Token': csrf, 'Content-Type': 'application/json' } })).json();
    const as = async (id, path) => (await fetch(BASE + path, { headers: id ? { Authorization: 'Bearer ' + jwt.sign({ userId: id }, 'test-jwt-secret-local', { expiresIn: '5m' }) } : {} })).json();
    const list = x => Array.isArray(x) ? x : (x.providers || x.tasks || []);
    const dummies = rows => list(rows).filter(r => /^DUMMY_/.test(r.id)).length;
    const see = async id => ({ helpers: dummies(await as(id, '/providers')), tasks: id ? dummies(await as(id, '/tasks?status=open')) : null, home: await as(id, '/home/activity') });

    check('shown by default', (await admin('GET', '/admin/test-accounts')).show === true);
    let r = await admin('POST', '/admin/test-accounts/dummies');
    check('first run adds 12 helpers and 4 tasks', r.helpers === 12 && r.tasks === 4, r);

    // Stale dates, an erased dummy and an assigned task are all put right again.
    await db.query("UPDATE tasks SET task_date = '2020-01-01', status = 'assigned', assigned_provider_id = 'SW_HELPER' WHERE id = 'DUMMY_T01'");
    await db.query("UPDATE users SET status = 'Deleted', name = 'x', is_test = 0 WHERE id = 'DUMMY_H01'");
    r = await admin('POST', '/admin/test-accounts/dummies');
    const [[n]] = await db.query("SELECT (SELECT COUNT(*) FROM users WHERE id LIKE 'DUMMY\\_%') u, (SELECT COUNT(*) FROM tasks WHERE id LIKE 'DUMMY\\_%') t, (SELECT MIN(task_date) > CURDATE() FROM tasks WHERE id LIKE 'DUMMY\\_%') future");
    check('second run adds no duplicates', r.helpers === 0 && r.tasks === 0 && n.u === 12 && n.t === 4, { r, n });
    check('second run moves every date into the future', n.future === 1, n);
    const [[h1]] = await db.query("SELECT name, status, is_test FROM users WHERE id = 'DUMMY_H01'");
    check('second run restores an edited dummy', h1.name === 'Test Lena' && h1.status === 'Active' && h1.is_test === 1, h1);

    const on = await see('SW_REAL');
    check('ON: a normal user sees all dummies and their tasks', on.helpers === 12 && on.tasks === 4, on);
    const provider = list(await as(null, '/providers')).find(p => p.id === 'DUMMY_H01');
    check('ON: no stars, no jobs, no test flag or email leaked', provider && provider.rating === 0 && !provider.completed_jobs && !/is_?test|invalid/i.test(JSON.stringify(provider)), provider);

    await admin('PUT', '/admin/test-accounts/visibility', { show: false });
    const off = await see('SW_REAL'), visitor = await see(null), tester = await see('SW_TESTER');
    check('OFF: a normal user sees no dummies and no dummy tasks', off.helpers === 0 && off.tasks === 0, off);
    check('OFF: a visitor sees none either', visitor.helpers === 0, visitor);
    check('OFF: real helpers and real tasks stay', list(await as('SW_REAL', '/providers')).some(p => p.id === 'SW_HELPER') && list(await as('SW_REAL', '/tasks?status=open')).some(t => t.id === 'SW_T1'));
    check('OFF: the home numbers drop with the lists', off.home.helpers <= on.home.helpers - 12 && off.home.requests <= on.home.requests - 4, { on: on.home, off: off.home });
    check('OFF: a test account still sees everything', tester.helpers === 12 && tester.tasks === 4 && tester.home.helpers === on.home.helpers, tester);
    const [[kept]] = await db.query("SELECT COUNT(*) n FROM users WHERE id LIKE 'DUMMY\\_%'");
    check('OFF: nothing was deleted', kept.n === 12, kept);

    await admin('PUT', '/admin/test-accounts/visibility', { show: true });
    const back = await see('SW_REAL');
    check('BACK ON: everything returns', back.helpers === 12 && back.tasks === 4 && back.home.helpers === on.home.helpers, back);
    const log = (await admin('GET', '/admin/audit-log')).entries.filter(e => /^test\./.test(e.action)).map(e => e.action).sort().join();
    check('audit log has both switches and both runs', log === 'test.dummies_created,test.dummies_created,test.visibility,test.visibility', log);

    if (!process.env.KEEP) await clean();
    await db.end();
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
