/**
 * Admin round 2: Overview, user detail, helper decisions, export audit.
 *   - every new route is admin-only (no session → 401, customer token → 401)
 *   - a helper decision without a reason is refused before any database work
 *   - test accounts are left out of every Overview query unless asked for
 *   - the decline mail escapes the admin's reason
 * Bare Express app, fake database (no MySQL needed).
 */
process.env.DB_HOST = process.env.DB_HOST || 'unused';
process.env.DB_USER = process.env.DB_USER || 'unused';
process.env.DB_PASSWORD = process.env.DB_PASSWORD || 'unused';
process.env.DB_NAME = process.env.DB_NAME || 'unused';
process.env.JWT_SECRET = 'round2-test-secret';
process.env.ADMIN_PASSWORD = 'correct horse battery staple';
delete process.env.NODE_ENV;

const { test, before, after, beforeEach } = require('node:test');
const assert  = require('node:assert/strict');
const path    = require('path');
const express = require('express');
const jwt     = require('jsonwebtoken');

// ── Fake pool: records every query, answers with harmless zero rows ─────────
const queries = [];
const fakePool = {
    async query(sql, params) { queries.push({ sql, params }); return [fakeRows(sql)]; },
    async execute(sql, params) { queries.push({ sql, params }); return [{ affectedRows: 1 }]; },
    async getConnection() { return { release() {}, query: fakePool.query, execute: fakePool.execute }; }
};
function fakeRows(sql) {
    if (/COUNT\(\*\) n, COALESCE\(SUM/.test(sql)) return [{ n: 0, booked: 0 }];
    if (/AVG\(stars\)/.test(sql)) return [{ avg: null, n: 0 }];
    if (/COUNT\(\*\)/.test(sql)) return [{ n: 0, pending: 0, openReps: 0, totalUsers: 0 }];
    if (/SELECT id, name, email, status FROM users/.test(sql)) return [{ id: 'U9', name: 'Bob', email: 'bob@example.org', status: 'Pending Approval' }];
    return [];
}
require.cache[path.join(__dirname, '../db/pool.js')] = { id: 'pool', filename: 'pool', loaded: true, exports: fakePool };

const Security = require('../middleware/security');
const Metrics  = require('../services/MetricsService');
const Mail     = require('../services/MailService');
const sent = [];
Mail.sendEmail = async (m) => { sent.push(m); };

let server, base;
before(async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/auth', require('../routes/authRoutes'));
    app.use('/api', require('../routes/adminRoutes'));
    app.use('/api/users', require('../routes/userRoutes'));
    app.use((err, req, res, next) => res.status(err.status || 500).json({ error: err.message }));
    await new Promise(r => { server = app.listen(0, '127.0.0.1', r); });
    base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server && server.close());
beforeEach(() => { queries.length = 0; sent.length = 0; });

const call = (p, opts = {}) => fetch(base + p, opts);
async function adminSession() {
    const res = await call('/api/auth/admin-login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: process.env.ADMIN_PASSWORD })
    });
    const set = res.headers.getSetCookie();
    const csrf = set.find(c => c.startsWith(Security.CSRF_COOKIE + '=')).split(';')[0].split('=')[1];
    return { cookie: set.map(c => c.split(';')[0]).join('; '), csrf };
}
const json = (method, body, headers = {}) => ({ method, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

const NEW_ROUTES = [
    ['GET',  '/api/admin/overview?period=30'],
    ['GET',  '/api/admin/users/U1/detail'],
    ['PUT',  '/api/admin/users/U1/approve', { reason: 'Profile checked' }],
    ['PUT',  '/api/admin/users/U1/reject',  { reason: 'No categories set' }],
    ['POST', '/api/admin/users/export',     { count: 3 }],
    ['PUT',  '/api/users/U1/approve',       { reason: 'Profile checked' }],
];

test('admin-only: every new route refuses a request without an admin session', async () => {
    for (const [m, p, body] of NEW_ROUTES) {
        const res = await call(p, body ? json(m, body) : { method: m });
        assert.equal(res.status, 401, `${m} ${p}`);
    }
    assert.equal(queries.length, 0, 'nothing reached the database');
});

test('admin-only: a signed-in customer (Bearer token) is refused too', async () => {
    const token = jwt.sign({ userId: 'U1', role: 'Customer' }, process.env.JWT_SECRET, { expiresIn: '5m' });
    for (const [m, p, body] of NEW_ROUTES) {
        const res = await call(p, body ? json(m, body, { Authorization: 'Bearer ' + token }) : { method: m, headers: { Authorization: 'Bearer ' + token } });
        assert.ok([401, 403].includes(res.status), `${m} ${p} → ${res.status}`);
    }
});

test('admin-only: the admin cookie without the admin-client header grants nothing', async () => {
    const s = await adminSession();
    const res = await call('/api/admin/overview', { headers: { Cookie: s.cookie } });
    assert.equal(res.status, 401);
});

test('the new routes are in the requireAdmin sweep', () => {
    const router = require('../routes/adminRoutes');
    const find = (m, p) => router.stack.find(l => l.route && l.route.path === p && l.route.methods[m]);
    for (const [m, p] of [['get', '/admin/overview'], ['get', '/admin/users/:id/detail'], ['put', '/admin/users/:id/approve'],
                          ['put', '/admin/users/:id/reject'], ['post', '/admin/users/export']]) {
        const layer = find(m, p);
        assert.ok(layer, `${m} ${p} exists`);
        assert.ok(layer.route.stack.map(s => s.handle.name).includes('requireAdmin'), `${m} ${p} guarded`);
    }
});

test('helper decisions need a reason (≥5 chars) — refused before any database work', async () => {
    const s = await adminSession();
    const h = { Cookie: s.cookie, 'X-CSRF-Token': s.csrf, 'X-Helpado-Client': 'admin' };
    for (const body of [{}, { reason: '' }, { reason: '   ok  ' }, { reason: 'x'.repeat(501) }]) {
        for (const p of ['/api/admin/users/U9/approve', '/api/admin/users/U9/reject', '/api/users/U9/approve']) {
            const res = await call(p, json('PUT', body, h));
            assert.equal(res.status, 400, `${p} ${JSON.stringify(body).slice(0, 30)}`);
        }
    }
    assert.equal(queries.length, 0);
});

test('decline: customer account stays Active, categories cleared, reason emailed, audit entry written', async () => {
    const s = await adminSession();
    const h = { Cookie: s.cookie, 'X-CSRF-Token': s.csrf, 'X-Helpado-Client': 'admin' };
    const res = await call('/api/admin/users/U9/reject', json('PUT', { reason: 'Please add <b>your</b> services' }, h));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { success: true, mailed: true });
    const upd = queries.find(q => /^UPDATE users SET status/.test(q.sql));
    assert.match(upd.sql, /status = 'Active', role = 'Customer', service_categories = NULL/);
    assert.ok(!queries.some(q => /Blocked/.test(q.sql)), 'never blocks the person');
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, 'bob@example.org');
    assert.ok(sent[0].html.includes('&lt;b&gt;your&lt;/b&gt;'), 'reason is escaped in the HTML mail');
    const audit = queries.find(q => /INSERT INTO admin_audit_log/.test(q.sql));
    assert.equal(audit.params[0], 'user.rejected');
    assert.equal(audit.params[1], 'U9');
    assert.match(audit.params[2], /Please add/);
});

test('approve records the reason in the audit log', async () => {
    const s = await adminSession();
    const h = { Cookie: s.cookie, 'X-CSRF-Token': s.csrf, 'X-Helpado-Client': 'admin' };
    const res = await call('/api/admin/users/U9/approve', json('PUT', { reason: 'Profile and categories checked' }, h));
    assert.equal(res.status, 200);
    const audit = queries.find(q => /INSERT INTO admin_audit_log/.test(q.sql));
    assert.deepEqual([audit.params[0], audit.params[1]], ['user.approved', 'U9']);
    assert.match(audit.params[2], /Profile and categories checked/);
});

test('export is audit-logged with the row count, not the data', async () => {
    const s = await adminSession();
    const h = { Cookie: s.cookie, 'X-CSRF-Token': s.csrf, 'X-Helpado-Client': 'admin' };
    const res = await call('/api/admin/users/export', json('POST', { count: 42, filters: { status: 'Active', search: '' } }, h));
    assert.equal(res.status, 200);
    const audit = queries.find(q => /INSERT INTO admin_audit_log/.test(q.sql));
    assert.equal(audit.params[0], 'users.exported');
    assert.equal(audit.params[1], null);
    assert.deepEqual(JSON.parse(audit.params[2]), { count: 42, filters: { status: 'Active', search: '' } });
});

// ── Test-account filtering in the Overview ──────────────────────────────────
const TEST_EXCLUSION = /is_test = 0|NOT IN \(SELECT id FROM users WHERE is_test = 1\)/;

test('Overview leaves test accounts out of EVERY query by default', async () => {
    const o = await Metrics.getOverview({ period: 7 });
    assert.equal(o.includeTest, false);
    const userQueries = queries.filter(q => /FROM (users|bookings|conversations|direct_messages|ratings|reports)/.test(q.sql));
    assert.ok(userQueries.length >= 15, 'all KPI queries ran (' + userQueries.length + ')');
    const missing = userQueries.filter(q => !TEST_EXCLUSION.test(q.sql)).map(q => q.sql.replace(/\s+/g, ' ').slice(0, 90));
    assert.deepEqual(missing, []);
    // Both parties of a booking/conversation are checked, not just one.
    const bk = queries.find(q => /FROM bookings WHERE/.test(q.sql));
    assert.match(bk.sql, /customer_id NOT IN/); assert.match(bk.sql, /provider_id NOT IN/);
});

test('Overview includes test accounts only when asked', async () => {
    const o = await Metrics.getOverview({ period: 30, includeTest: true });
    assert.equal(o.includeTest, true);
    assert.equal(o.period, 30);
    assert.ok(!queries.some(q => TEST_EXCLUSION.test(q.sql)));
});

test('Overview with no data: zero counts, no trend percentages, rating "—" (null), 7 empty days', async () => {
    const o = await Metrics.getOverview({ period: 7 });
    assert.equal(o.bookings.created.value, 0);
    assert.equal(o.bookings.created.trend.pct, null);
    assert.equal(o.conversion.rate, null);
    assert.equal(o.rating.average, null);
    assert.equal(o.rating.count, 0);
    assert.equal(o.messagesPerDay.length, 7);
    assert.equal(o.messagesTotal, 0);
});

test('decline mail is plain and kind (pure template)', () => {
    const m = Mail.helperRejectedEmail('Anna <script>', 'Line one\nLine two');
    assert.ok(!m.html.includes('<script>'));
    assert.ok(m.html.includes('Line one<br>Line two'));
    assert.ok(m.text.includes('Line one\nLine two'));
    assert.match(m.text, /account stays active/);
});

test('admin bookings and reviews lists leave test accounts out by default, include them on request', async () => {
    const Bookings = require('../services/BookingService');
    const Admin = require('../services/AdminService');
    await Bookings.getAllBookings();
    await Admin.getReviews('all');
    await Admin.getReviews('pending');
    const [bk, rvAll, rvPending] = queries.map(q => q.sql);
    assert.match(bk, /b\.customer_id NOT IN \(SELECT id FROM users WHERE is_test = 1\)/);
    assert.match(bk, /b\.provider_id NOT IN/);
    for (const rv of [rvAll, rvPending]) { assert.match(rv, /r\.user_id NOT IN/); assert.match(rv, /r\.provider_id NOT IN/); }
    queries.length = 0;
    await Bookings.getAllBookings({ includeTest: true });
    await Admin.getReviews('all', true);
    assert.ok(!queries.some(q => TEST_EXCLUSION.test(q.sql)));
});

test('the bookings and reviews endpoints pass ?includeTest through', async () => {
    const s = await adminSession();
    const h = { Cookie: s.cookie, 'X-Helpado-Client': 'admin' };
    // adminRoutes is mounted; bookings need their own router here.
    let res = await call('/api/admin/reviews?status=all', { headers: h });
    assert.equal(res.status, 200);
    assert.ok(TEST_EXCLUSION.test(queries.at(-1).sql));
    res = await call('/api/admin/reviews?status=all&includeTest=1', { headers: h });
    assert.ok(!TEST_EXCLUSION.test(queries.at(-1).sql));
});
