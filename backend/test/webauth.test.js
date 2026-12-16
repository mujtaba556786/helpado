/**
 * Customer web app: httpOnly cookie session + CSRF, alongside the mobile app's
 * Bearer tokens. Real HTTP against a bare Express app; everything here is
 * decided before the database is touched, so no MySQL is needed.
 * The full sign-in → refresh → logout round trip is in test/webauth.e2e.js.
 *   node --test backend/test/webauth.test.js
 */
process.env.DB_HOST = process.env.DB_HOST || 'unused';
process.env.DB_USER = process.env.DB_USER || 'unused';
process.env.DB_PASSWORD = process.env.DB_PASSWORD || 'unused';
process.env.DB_NAME = process.env.DB_NAME || 'unused';
process.env.ADMIN_PASSWORD = 'correct horse battery staple';
delete process.env.NODE_ENV;

const { test, before, after } = require('node:test');
const assert   = require('node:assert/strict');
const express  = require('express');
const jwt      = require('jsonwebtoken');
const Security = require('../middleware/security');
const { JWT_SECRET, REFRESH_SECRET } = require('../config/secrets');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { magicHostRedirect } = require('../controllers/authController');

let server, base;
const access  = (userId = 'U1', opts = { expiresIn: '15m' }) => jwt.sign({ userId }, JWT_SECRET, opts);
const refresh = (userId = 'U1') => jwt.sign({ userId }, REFRESH_SECRET, { expiresIn: '1d' });
const call = (p, opts = {}) => fetch(base + p, opts);

before(async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/auth', require('../routes/authRoutes'));
    // requireAuth reaches the DB only after the token and CSRF checks pass; a
    // probe that fails before that point proves the rule without MySQL.
    app.post('/api/probe/me', requireAuth, (req, res) => res.json({ ok: true }));
    app.post('/api/probe/admin', requireAdmin, (req, res) => res.json({ ok: true }));
    app.use(Security.errorHandler({}));
    await new Promise(r => { server = app.listen(0, '127.0.0.1', r); });
    base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server && server.close());

test('session cookies: access is httpOnly and scoped to /api, refresh only to /api/auth, CSRF readable', () => {
    const headers = [];
    const res = { append: (k, v) => headers.push(v) };
    Security.setUserSessionCookies(res, { accessToken: 'A', refreshToken: 'R', userId: 'U1', refreshMaxAgeS: 5184000 });
    const [at, rt, csrf] = headers;
    assert.match(at, /^helpado_at=A; Path=\/api; Max-Age=900; Secure; SameSite=Strict; HttpOnly$/);
    assert.match(rt, /^helpado_rt=R; Path=\/api\/auth; Max-Age=5184000; Secure; SameSite=Strict; HttpOnly$/);
    assert.match(csrf, /^helpado_csrf=[\w-]{43}; Path=\/; Max-Age=5184000; Secure; SameSite=Strict$/);
    assert.ok(!/HttpOnly/.test(csrf), 'the app must be able to read the CSRF cookie');
});

test('CSRF token is per user and cannot be derived without the server key', () => {
    assert.notEqual(Security.userCsrfFor('U1'), Security.userCsrfFor('U2'));
    assert.equal(Security.userCsrfFor('U1'), Security.userCsrfFor('U1'));
    assert.notEqual(Security.userCsrfFor('U1', { JWT_SECRET: 'other-key' }), Security.userCsrfFor('U1'));
});

test('a Bearer header always wins over the cookie (mobile app keeps working)', () => {
    const req = { headers: { authorization: 'Bearer B', cookie: 'helpado_at=C' } };
    assert.deepEqual(Security.userAccessToken(req), { token: 'B', fromCookie: false });
    assert.deepEqual(Security.userAccessToken({ headers: { cookie: 'helpado_at=C' } }), { token: 'C', fromCookie: true });
    assert.deepEqual(Security.userAccessToken({ headers: {} }), { token: null, fromCookie: false });
});

test('cookie-authenticated POST without the CSRF header → 403; with a wrong one → 403', async () => {
    const cookie = `helpado_at=${access()}`;
    let r = await call('/api/probe/me', { method: 'POST', headers: { Cookie: cookie } });
    assert.equal(r.status, 403);
    assert.equal((await r.json()).error, 'csrf_failed');
    r = await call('/api/probe/me', { method: 'POST', headers: { Cookie: cookie, 'X-CSRF-Token': Security.userCsrfFor('SOMEONE_ELSE') } });
    assert.equal(r.status, 403, "another user's CSRF token does not fit");
});

test('a forged or expired access cookie → 401, never reaches the handler', async () => {
    const forged = jwt.sign({ userId: 'U1' }, 'not-the-key');
    let r = await call('/api/probe/me', { method: 'POST', headers: { Cookie: `helpado_at=${forged}`, 'X-CSRF-Token': Security.userCsrfFor('U1') } });
    assert.equal(r.status, 401);
    const expired = access('U1', { expiresIn: -10 });
    r = await call('/api/probe/me', { method: 'POST', headers: { Cookie: `helpado_at=${expired}`, 'X-CSRF-Token': Security.userCsrfFor('U1') } });
    assert.equal(r.status, 401);
});

test('Bearer requests need no CSRF header (mobile app unchanged)', async () => {
    // A bad Bearer gets 401, not csrf_failed: the CSRF rule is for cookies only.
    const r = await call('/api/probe/me', { method: 'POST', headers: { Authorization: 'Bearer not-a-jwt' } });
    assert.equal(r.status, 401);
    assert.notEqual((await r.json()).error, 'csrf_failed');
});

test('refresh via cookie needs the CSRF header; a bad cookie clears the session cookies', async () => {
    const cookie = `helpado_rt=${refresh('U1')}`;
    let r = await call('/api/auth/refresh', { method: 'POST', headers: { Cookie: cookie, 'X-Auth-Mode': 'cookie', 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(r.status, 403);
    assert.equal((await r.json()).error, 'csrf_failed');
    r = await call('/api/auth/refresh', { method: 'POST', headers: { Cookie: 'helpado_rt=garbage', 'X-Auth-Mode': 'cookie', 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(r.status, 401);
    const cleared = r.headers.getSetCookie();
    assert.ok(cleared.some(c => /^helpado_rt=; Path=\/api\/auth; Max-Age=0/.test(c)), cleared.join(' | '));
    assert.ok(cleared.some(c => /^helpado_at=; Path=\/api; Max-Age=0/.test(c)));
});

test('refresh with neither a body token nor a cookie → 401 (schema no longer demands the body)', async () => {
    const r = await call('/api/auth/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(r.status, 401);
});

test('logout via cookie needs the CSRF header', async () => {
    const r = await call('/api/auth/logout', { method: 'POST', headers: { Cookie: `helpado_rt=${refresh('U1')}`, 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(r.status, 403);
});

test('the admin cookie is ignored on customer-app requests (no X-Helpado-Client header)', async () => {
    const s = Security.issueAdminSession();
    const adminCookie = `${Security.SESSION_COOKIE}=${s.token}; ${Security.CSRF_COOKIE}=${s.csrf}`;
    // Customer app: user cookie + admin cookie in the same browser, POST with the USER csrf.
    const cookie = `${adminCookie}; helpado_at=${access('U1')}`;
    const r = await call('/api/probe/me', { method: 'POST', headers: { Cookie: cookie } });
    assert.equal((await r.json()).error, 'csrf_failed', 'judged as a user request, not failed as an admin one');
    // And without the header the admin cookie grants nothing.
    const a = await call('/api/probe/admin', { method: 'POST', headers: { Cookie: adminCookie, 'X-CSRF-Token': s.csrf } });
    assert.equal(a.status, 401);
    const ok = await call('/api/probe/admin', { method: 'POST', headers: { Cookie: adminCookie, 'X-CSRF-Token': s.csrf, 'X-Helpado-Client': 'admin' } });
    assert.equal(ok.status, 200);
});

test('magic link: a link on another host is replayed on the web app host before the token is used', () => {
    const req = host => ({ get: () => host });
    assert.equal(magicHostRedirect(req('helphub-production.up.railway.app'), 'https://helpado.de', 'abc'),
        'https://helpado.de/api/auth/magic?token=abc');
    assert.equal(magicHostRedirect(req('helpado.de'), 'https://helpado.de/', 'abc'), null, 'already there');
    assert.equal(magicHostRedirect(req('x'), 'not a url', 'abc'), null);
});

test('magic link callback with a bad token never sets cookies or puts tokens in a URL', async () => {
    process.env.FRONTEND_URL = base;
    try {
        const r = await call('/api/auth/magic?token=nope', { redirect: 'manual' });
        // DB is unreachable here, so the token lookup fails → the error page.
        assert.equal(r.status, 400);
        assert.equal(r.headers.getSetCookie().length, 0);
        assert.equal(r.headers.get('location'), null);
    } finally { delete process.env.FRONTEND_URL; }
});

test('the web app gets the real config.js (no server-generated stub that drops MAP_TILES)', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '../server.js'), 'utf8');
    assert.ok(!/app\.get\(\s*['"]\/config\.js['"]/.test(src), 'server.js must not generate /config.js');
    const cfg = require('fs').readFileSync(require('path').join(__dirname, '../../frontend/webapp/config.js'), 'utf8');
    for (const k of ['MAP_TILES', 'SUPPORT_EMAIL', 'AUTH_MODE', 'helpado.de']) assert.ok(cfg.includes(k), k);
});
