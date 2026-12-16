/**
 * Admin security: CORS allowlist, cookie session + CSRF, /admin headers,
 * rate limits and the admin-route sweep. Real HTTP against a bare Express app
 * built from the production middleware and routers — no database needed.
 *   node --test backend/test/security.test.js
 */
process.env.DB_HOST = process.env.DB_HOST || 'unused';
process.env.DB_USER = process.env.DB_USER || 'unused';
process.env.DB_PASSWORD = process.env.DB_PASSWORD || 'unused';
process.env.DB_NAME = process.env.DB_NAME || 'unused';
process.env.ADMIN_PASSWORD = 'correct horse battery staple';
delete process.env.NODE_ENV;

const { test, before, after } = require('node:test');
const assert   = require('node:assert/strict');
const path     = require('path');
const fs       = require('fs');
const express  = require('express');
const cors     = require('cors');
const jwt      = require('jsonwebtoken');
const Security = require('../middleware/security');
const { requireAdmin, requireSelfParam } = require('../middleware/auth');

let server, base;

before(async () => {
    const app = express();
    app.use(cors(Security.corsOptions()));
    app.use(express.json());
    app.use('/api/auth', require('../routes/authRoutes'));
    app.get('/api/probe/admin', requireAdmin, (req, res) => res.json({ ok: true }));
    app.put('/api/probe/admin', requireAdmin, (req, res) => res.json({ ok: true }));
    app.put('/api/probe/users/:id', requireSelfParam('id'), (req, res) => res.json({ ok: true, admin: !!req.isAdminPanel }));
    app.use('/admin', Security.adminPanelHeaders);
    app.get('/admin/', (req, res) => res.type('html').send('<!doctype html><title>x</title>'));
    await new Promise(r => { server = app.listen(0, '127.0.0.1', r); });
    base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server && server.close());

const PW = process.env.ADMIN_PASSWORD;
const call = (p, opts = {}) => fetch(base + p, opts);
const cookiesOf = res => (res.headers.getSetCookie ? res.headers.getSetCookie() : []);
const jar = setCookies => setCookies.map(c => c.split(';')[0]).join('; ');

async function login() {
    const res = await call('/api/auth/admin-login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: PW })
    });
    const set = cookiesOf(res);
    const csrf = set.find(c => c.startsWith(Security.CSRF_COOKIE + '=')).split(';')[0].split('=')[1];
    return { res, set, cookie: jar(set), csrf, body: await res.json() };
}

// ── CORS ──────────────────────────────────────────────────────────────────────
test('CORS: an unknown https origin gets no CORS headers (was reflected before)', async () => {
    const res = await call('/api/auth/admin-session', { headers: { Origin: 'https://evil.example' } });
    assert.equal(res.headers.get('access-control-allow-origin'), null);
    assert.equal(res.headers.get('access-control-allow-credentials'), null);
});

test('CORS: helpado.de and the app WebView origins are allowed with credentials', async () => {
    for (const origin of ['https://helpado.de', 'http://localhost', 'app://localhost']) {
        const res = await call('/api/auth/admin-session', { headers: { Origin: origin } });
        assert.equal(res.headers.get('access-control-allow-origin'), origin, origin);
        assert.equal(res.headers.get('access-control-allow-credentials'), 'true');
    }
});

test('CORS: production drops dev origins; CORS_ORIGIN adds exact extras only', () => {
    const prod = Security.allowedOrigins({ NODE_ENV: 'production' });
    assert.ok(!prod.includes('http://localhost:5173'));
    assert.ok(prod.includes('https://helpado.de'));
    const extra = Security.allowedOrigins({ NODE_ENV: 'production', CORS_ORIGIN: 'https://staging.helpado.de' });
    assert.ok(extra.includes('https://staging.helpado.de'));
    assert.ok(prod.every(o => !o.includes('*')), 'no wildcards');
});

test('CORS: preflight allows X-CSRF-Token and no longer x-admin-token', async () => {
    const res = await call('/api/probe/admin', { method: 'OPTIONS', headers: {
        Origin: 'https://helpado.de', 'Access-Control-Request-Method': 'PUT',
        'Access-Control-Request-Headers': 'x-csrf-token' } });
    const allowed = (res.headers.get('access-control-allow-headers') || '').toLowerCase();
    assert.ok(allowed.includes('x-csrf-token'));
    assert.ok(!allowed.includes('x-admin-token'));
});

// ── Session cookie ────────────────────────────────────────────────────────────
test('login sets httpOnly+Secure+SameSite=Strict session and a CSRF cookie, no token in the body', async () => {
    const { res, set, body } = await login();
    assert.equal(res.status, 200);
    assert.deepEqual(body, { success: true });
    const session = set.find(c => c.startsWith(Security.SESSION_COOKIE + '='));
    const csrf    = set.find(c => c.startsWith(Security.CSRF_COOKIE + '='));
    for (const attr of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) assert.ok(session.includes(attr), 'session ' + attr);
    assert.ok(!csrf.includes('HttpOnly'), 'CSRF cookie must be readable by the panel');
    assert.ok(csrf.includes('SameSite=Strict') && csrf.includes('Secure'));
    assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('a wrong password sets no cookies', async () => {
    const res = await call('/api/auth/admin-login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'nope' }) });
    assert.equal(res.status, 401);
    assert.equal(cookiesOf(res).length, 0);
});

test('admin GET works with the session cookie; without it → 401', async () => {
    const { cookie } = await login();
    assert.equal((await call('/api/probe/admin', { headers: { 'X-Helpado-Client': 'admin', Cookie: cookie } })).status, 200);
    assert.equal((await call('/api/probe/admin')).status, 401);
});

test('CSRF: a state-changing call needs the matching X-CSRF-Token', async () => {
    const { cookie, csrf } = await login();
    const put = h => call('/api/probe/admin', { method: 'PUT', headers: { 'X-Helpado-Client': 'admin', Cookie: cookie, ...h } });
    assert.equal((await put({})).status, 403, 'missing header');
    assert.equal((await put({ 'X-CSRF-Token': 'forged' })).status, 403, 'wrong header');
    const other = await login();
    assert.equal((await put({ 'X-CSRF-Token': other.csrf })).status, 403, 'another session’s token');
    assert.equal((await put({ 'X-CSRF-Token': csrf })).status, 200, 'matching token');
});

test('tampered, expired or pre-password-change sessions are rejected', async () => {
    const { cookie } = await login();
    // Re-encode the payload with a later expiry but keep the old signature.
    const tok = cookie.match(/helpado_admin=([^;]+)/)[1];
    const [h, p, sig] = tok.split('.');
    const body = JSON.parse(Buffer.from(p, 'base64url').toString());
    body.exp += 3600;
    const tampered = `helpado_admin=${h}.${Buffer.from(JSON.stringify(body)).toString('base64url')}.${sig}`;
    assert.equal((await call('/api/probe/admin', { headers: { 'X-Helpado-Client': 'admin', Cookie: tampered } })).status, 401, 'tampered');

    const expired = jwt.sign({ scope: 'admin' }, Security.sessionKey(), { jwtid: 'y', expiresIn: -10 });
    assert.equal((await call('/api/probe/admin', { headers: { 'X-Helpado-Client': 'admin', Cookie: `helpado_admin=${expired}` } })).status, 401, 'expired');

    const forged = jwt.sign({ scope: 'admin' }, 'some-other-key', { jwtid: 'x', expiresIn: 60 });
    assert.equal((await call('/api/probe/admin', { headers: { 'X-Helpado-Client': 'admin', Cookie: `helpado_admin=${forged}` } })).status, 401);

    const prev = process.env.ADMIN_PASSWORD;
    process.env.ADMIN_PASSWORD = 'rotated';
    try {
        assert.equal((await call('/api/probe/admin', { headers: { 'X-Helpado-Client': 'admin', Cookie: cookie } })).status, 401, 'password change ends sessions');
    } finally { process.env.ADMIN_PASSWORD = prev; }
});

test('the old x-admin-token header grants nothing', async () => {
    process.env.ADMIN_PANEL_TOKEN = 'legacy-token';
    const res = await call('/api/probe/admin', { headers: { 'x-admin-token': 'legacy-token' } });
    assert.equal(res.status, 401);
});

test('requireSelfParam: admin session acts on any user; a Bearer token ignores the admin cookie', async () => {
    const { cookie, csrf } = await login();
    const ok = await call('/api/probe/users/U123', { method: 'PUT', headers: { 'X-Helpado-Client': 'admin', Cookie: cookie, 'X-CSRF-Token': csrf } });
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).admin, true);
    // Same browser, main app call: Bearer decides, so the admin cookie does
    // not turn it into a CSRF failure (and does not grant admin either).
    const bearer = await call('/api/probe/users/U123', { method: 'PUT', headers: { 'X-Helpado-Client': 'admin', Cookie: cookie, Authorization: 'Bearer not-a-jwt' } });
    assert.equal(bearer.status, 401);
    assert.equal((await bearer.json()).error, 'Invalid or expired token');
});

test('admin-session reports state; admin-logout clears both cookies', async () => {
    const { cookie } = await login();
    assert.equal((await (await call('/api/auth/admin-session', { headers: { 'X-Helpado-Client': 'admin', Cookie: cookie } })).json()).authenticated, true);
    assert.equal((await (await call('/api/auth/admin-session')).json()).authenticated, false);
    const out = await call('/api/auth/admin-logout', { method: 'POST', headers: { 'X-Helpado-Client': 'admin', Cookie: cookie } });
    const set = cookiesOf(out);
    assert.equal(set.length, 2);
    assert.ok(set.every(c => c.includes('Max-Age=0')));
});

// ── /admin headers ────────────────────────────────────────────────────────────
test('/admin CSP: no inline/eval, no SAP/unpkg/jsdelivr/tailwind/esm.sh, connect-src self only', async () => {
    const res = await call('/admin/');
    const csp = res.headers.get('content-security-policy');
    const dir = Object.fromEntries(csp.split(';').map(d => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));
    assert.deepEqual(dir['script-src'], ["'self'"]);
    assert.deepEqual(dir['style-src'], ["'self'"]);
    assert.deepEqual(dir['connect-src'], ["'self'"]);
    assert.deepEqual(dir['img-src'], ["'self'", 'data:', ...Security.ADMIN_IMG_HOSTS]);
    assert.deepEqual(dir['frame-ancestors'], ["'none'"]);
    assert.ok(!/unsafe|sap\.com|hana\.ondemand|unpkg|jsdelivr|tailwind|esm\.sh|googleapis|https:(\s|;|$)/.test(csp), csp);
    assert.match(res.headers.get('x-robots-tag'), /noindex/);
    assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('admin index.html carries the robots noindex meta and no third-party script or import map', () => {
    const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
    assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
    assert.ok(!/importmap|esm\.sh|cdn\.tailwindcss|fonts\.googleapis|<script(?![^>]*type="module")/.test(html), 'no CDN/import map/inline script');
});

// ── Admin route sweep ─────────────────────────────────────────────────────────
function routesOf(file, prefix) {
    const router = require(path.join('../routes', file));
    return router.stack.filter(l => l.route).flatMap(l =>
        Object.keys(l.route.methods).map(m => ({
            method: m.toUpperCase(), path: prefix + l.route.path,
            guards: l.route.stack.map(s => s.handle.name)
        })));
}

test('every admin endpoint is guarded by requireAdmin on the server', () => {
    const all = [
        ...routesOf('adminRoutes', ''), ...routesOf('feedbackRoutes', ''), ...routesOf('moderationRoutes', ''),
        ...routesOf('userRoutes', '/users'), ...routesOf('bookingRoutes', '/bookings'),
        ...routesOf('servicesRoutes', '/services')
    ];
    const mustBeAdmin = r =>
        r.path.startsWith('/admin') || r.path === '/stats' ||
        (r.path === '/users/' && r.method === 'GET') ||
        /^\/users\/:id\/(status|approve)$/.test(r.path) ||
        (r.path === '/bookings/' && r.method === 'GET') ||
        (r.path.startsWith('/services') && r.method !== 'GET');
    const targets = all.filter(mustBeAdmin);
    assert.ok(targets.length >= 20, 'sweep found the admin routes (' + targets.length + ')');
    const unguarded = targets.filter(r => !r.guards.includes('requireAdmin')).map(r => r.method + ' ' + r.path);
    assert.deepEqual(unguarded, []);
});

// ── Rate limiting (last: it exhausts the limiter for this IP) ─────────────────
test('admin-login locks out after 5 failed attempts; successes do not count', async () => {
    const bad = () => call('/api/auth/admin-login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'wrong' }) });
    const codes = [];
    for (let i = 0; i < 8; i++) codes.push((await bad()).status);
    assert.ok(codes.includes(429), 'got ' + codes.join(','));
    assert.ok(codes.filter(c => c === 401).length <= 5, 'at most 5 wrong guesses reach the check: ' + codes.join(','));
});

test('admin API is rate limited per IP', async () => {
    const { cookie } = await (async () => {
        // login is locked for this IP now, so mint a session directly.
        const s = Security.issueAdminSession();
        return { cookie: `${Security.SESSION_COOKIE}=${s.token}` };
    })();
    let last;
    for (let i = 0; i < 320; i++) {
        last = await call('/api/probe/admin', { headers: { 'X-Helpado-Client': 'admin', Cookie: cookie } });
        if (last.status === 429) break;
    }
    assert.equal(last.status, 429);
    assert.ok(last.headers.get('ratelimit-policy') || last.headers.get('ratelimit'), 'standard rate-limit headers');
});

test('5xx errors do not leak internals in production; 4xx messages and dev 5xx pass through', async () => {
    const mk = env => {
        const a = express();
        a.get('/boom', () => { throw new Error("ER_BAD_FIELD_ERROR: Unknown column 'pw' in users"); });
        a.get('/bad', () => { const e = new Error('Name is required'); e.status = 400; throw e; });
        a.use(Security.errorHandler(env));
        return new Promise(r => { const s = a.listen(0, () => r(s)); });
    };
    const origErr = console.error; console.error = () => {};
    try {
        const prod = await mk({ NODE_ENV: 'production' });
        const pb = `http://127.0.0.1:${prod.address().port}`;
        let r = await fetch(pb + '/boom');
        assert.equal(r.status, 500);
        assert.deepEqual(await r.json(), { success: false, error: 'Internal server error' });
        r = await fetch(pb + '/bad');
        assert.equal(r.status, 400);
        assert.equal((await r.json()).error, 'Name is required');
        prod.close();
        const dev = await mk({ NODE_ENV: 'development' });
        r = await fetch(`http://127.0.0.1:${dev.address().port}/boom`);
        assert.match((await r.json()).error, /Unknown column/);
        dev.close();
    } finally { console.error = origErr; }
});
