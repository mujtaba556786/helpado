/**
 * The admin switch that hides test accounts in the public app, and the dummy
 * helpers. Fake database; the real SQL runs in test/test-accounts.e2e.js.
 */
for (const k of ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME']) process.env[k] = process.env[k] || 'unused';
process.env.JWT_SECRET = 'test-accounts-secret';
process.env.ADMIN_PASSWORD = 'correct horse battery staple';
delete process.env.NODE_ENV;

const { test, before, after, beforeEach } = require('node:test');
const assert  = require('node:assert/strict');
const fs      = require('fs');
const path    = require('path');
const express = require('express');
const jwt     = require('jsonwebtoken');

const queries = [];
let stored, readError;
const run = async (sql, params) => {
    queries.push({ sql, params });
    if (/SELECT value FROM app_settings/.test(sql)) {
        if (readError) throw readError;
        return [stored === undefined ? [] : [{ value: stored }]];
    }
    if (/INSERT INTO app_settings/.test(sql)) { stored = params[1]; return [{}]; }
    if (/COUNT\(\*\)/.test(sql)) return [[{ helpers: 0, requests: 0 }]];
    if (/^\s*INSERT/.test(sql)) return [{ affectedRows: 1 }];
    return [[]];
};
const tx = [];
const fakePool = { query: run, execute: run, getConnection: async () => ({
    query: run, execute: run, release() { tx.push('release'); },
    beginTransaction: async () => tx.push('begin'), commit: async () => tx.push('commit'), rollback: async () => tx.push('rollback')
}) };
require.cache[path.join(__dirname, '../db/pool.js')] = { id: 'pool', filename: 'pool', loaded: true, exports: fakePool };

const Settings = require('../services/SettingsService');
const Dummies  = require('../services/DummyService');
const Users    = require('../services/UserService');
const Tasks    = require('../services/TaskService');
const Mail     = require('../services/MailService');
const Security = require('../middleware/security');

let server, base;
before(async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/auth', require('../routes/authRoutes'));
    app.use('/api/home', require('../routes/homeRoutes'));
    app.use('/api', require('../routes/adminRoutes'));
    app.use((err, req, res, next) => res.status(err.status || 500).json({ error: err.message }));
    await new Promise(r => { server = app.listen(0, '127.0.0.1', r); });
    base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server && server.close());
beforeEach(() => { queries.length = 0; tx.length = 0; stored = undefined; readError = undefined; });

const HIDES = /NOT IN \(SELECT id FROM users WHERE is_test = 1\)/;
const placeholders = q => (q.sql.match(/\?/g) || []).length;

test('test accounts are shown until an admin switches them off', async () => {
    assert.equal(await Settings.getShowTestAccounts(), true);
    await Settings.setShowTestAccounts(false);
    assert.equal(await Settings.getShowTestAccounts(), false);
    await Settings.setShowTestAccounts(true);
    assert.equal(await Settings.getShowTestAccounts(), true);
});

test('a missing settings table means "shown"; any other database error is not swallowed', async () => {
    readError = Object.assign(new Error('no table'), { code: 'ER_NO_SUCH_TABLE' });
    assert.equal(await Settings.getShowTestAccounts(), true);
    readError = Object.assign(new Error('gone'), { code: 'ECONNREFUSED' });
    await assert.rejects(() => Settings.getShowTestAccounts(), /gone/);
});

test('helper list, task list and home counts filter only while switched off', async () => {
    const publicQueries = async () => {
        queries.length = 0;
        await Users.getProviders('Cleaning', 'U1');
        await Tasks.listTasks({ status: 'open' }, 'U1');
        assert.equal((await fetch(base + '/api/home/activity')).status, 200);
        return queries.filter(q => !/app_settings/.test(q.sql));
    };
    let qs = await publicQueries();
    assert.equal(qs.length, 5);
    assert.ok(!qs.some(q => HIDES.test(q.sql)), 'shown: nothing is filtered');
    stored = '0';
    qs = await publicQueries();
    assert.equal(qs.length, 5);
    for (const q of qs) {
        assert.match(q.sql, HIDES);
        assert.equal(placeholders(q), (q.params || []).length, 'one value per placeholder: ' + q.sql);
    }
});

test('a signed-in test account keeps seeing test accounts, a visitor does not', async () => {
    stored = '0';
    const viewer = await Settings.hiddenTestFilter('users.id', 'U1');
    assert.match(viewer.sql, /viewer\.id = \? AND viewer\.is_test = 1/);
    assert.deepEqual(viewer.params, ['U1']);
    const visitor = await Settings.hiddenTestFilter('users.id');
    assert.doesNotMatch(visitor.sql, /viewer/);
    assert.deepEqual(visitor.params, []);
});

// ── Dummies ─────────────────────────────────────────────────────────────────
test('one dummy per app category, marked as test and recognisable as invented', () => {
    const src = fs.readFileSync(path.join(__dirname, '../../frontend/webapp/model/ServiceConstants.js'), 'utf8');
    const categories = [...src.matchAll(/\{ name: "([^"]+)"/g)].map(m => m[1]);
    const rows = Dummies.helperRows();
    assert.equal(rows.length, 12);
    assert.deepEqual(rows.map(r => r.service_categories).sort(), categories.sort());
    for (const r of rows) {
        assert.equal(r.is_test, 1);
        assert.match(r.name, /^Test \p{L}+$/u, "clearly a test, and two letters for the avatar");
        assert.match(r.bio, /keine echte Person/);
        assert.ok(!('rating' in r), 'no invented rating');
    }
    assert.equal(new Set(rows.map(r => r.email)).size, 12);
    const ids = rows.map(r => r.id);
    for (const [, poster, title, , category] of Dummies.TASKS) {
        assert.ok(ids.includes(poster)); assert.match(title, /\(Test\)$/); assert.ok(categories.includes(category));
    }
});

test('dummies are between 1 and 32 km from Oberkrämer', () => {
    for (const r of Dummies.helperRows()) {
        const km = Math.hypot((r.lat - 52.7) * 111.2, (r.lng - 13.11) * 67.4);
        assert.ok(km > 1 && km < 32, `${r.name}: ${km.toFixed(1)} km`);
    }
});

test('no mail ever leaves for a dummy', async () => {
    const realFetch = global.fetch, key = process.env.RESEND_API_KEY;
    let calls = 0;
    global.fetch = async () => { calls++; return { ok: true, json: async () => ({}) }; };
    process.env.RESEND_API_KEY = 'x';
    try {
        for (const r of Dummies.helperRows()) await Mail.sendEmail({ to: r.email, subject: 's', html: 'h', text: 't' });
    } finally {
        global.fetch = realFetch;
        if (key === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = key;
    }
    assert.equal(calls, 0);
});

test('creating dummies is all or nothing', async () => {
    const r = await Dummies.createDummies();
    assert.deepEqual([r.helpers, r.tasks], [12, 4]);
    assert.deepEqual(tx, ['begin', 'commit', 'release']);
    for (const q of queries) assert.equal(placeholders(q), q.params.length);
});

// ── Endpoints ───────────────────────────────────────────────────────────────
const ROUTES = [
    ['GET', '/api/admin/test-accounts'],
    ['PUT', '/api/admin/test-accounts/visibility', { show: false }],
    ['POST', '/api/admin/test-accounts/dummies'],
];
const opts = (method, body, headers = {}) => ({ method, headers: { 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body) });

test('only an admin session reaches the switch and the generator', async () => {
    const token = jwt.sign({ userId: 'U1', role: 'Customer' }, process.env.JWT_SECRET, { expiresIn: '5m' });
    for (const [m, p, body] of ROUTES) {
        assert.equal((await fetch(base + p, opts(m, body))).status, 401, p);
        assert.ok([401, 403].includes((await fetch(base + p, opts(m, body, { Authorization: 'Bearer ' + token }))).status), p);
    }
    assert.ok(!queries.some(q => /INSERT/.test(q.sql)), 'nothing was written');
});

test('the switch is stored and audit-logged, and refuses anything but true/false', async () => {
    const login = await fetch(base + '/api/auth/admin-login', opts('POST', { password: process.env.ADMIN_PASSWORD }));
    const set = login.headers.getSetCookie();
    const h = { Cookie: set.map(c => c.split(';')[0]).join('; '), 'X-Helpado-Client': 'admin',
        'X-CSRF-Token': set.find(c => c.startsWith(Security.CSRF_COOKIE + '=')).split(';')[0].split('=')[1] };
    const audits = () => queries.filter(q => /INSERT INTO admin_audit_log/.test(q.sql)).map(q => [q.params[0], JSON.parse(q.params[2])]);

    assert.equal((await fetch(base + ROUTES[1][1], opts('PUT', { show: 'no' }, h))).status, 400);
    assert.equal(stored, undefined);
    const off = await fetch(base + ROUTES[1][1], opts('PUT', { show: false }, h));
    assert.equal(off.status, 200);
    assert.equal((await (await fetch(base + ROUTES[0][1], { headers: h })).json()).show, false);
    const made = await (await fetch(base + ROUTES[2][1], opts('POST', undefined, h))).json();
    assert.equal(made.helpers, 12);
    assert.deepEqual(audits(), [['test.visibility', { show: false }], ['test.dummies_created', { helpers: 12, tasks: 4 }]]);
});
