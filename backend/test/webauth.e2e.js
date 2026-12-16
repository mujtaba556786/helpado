/**
 * End-to-end: the customer web app's cookie session against a REAL server and a
 * throwaway database. Never point this at production.
 *
 * Same setup as test/auth.e2e.js (server on :3100, database helpado_authtest).
 * The auth routes allow 10 calls per 15 minutes per IP, so start a fresh
 * server before running this one:
 *   MYSQL_PORT=8889 node test/webauth.e2e.js
 */
const crypto = require('crypto');
const mysql  = require('mysql2/promise');

const ORIGIN = 'http://localhost:3100';
const BASE   = ORIGIN + '/api';
const EMAIL  = 'webauth-e2e@example.org';
let pass = 0, fail = 0;
const check = (name, ok, detail) => { (ok ? pass++ : fail++); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '   <-- ' + detail}`); };

// A tiny cookie jar, as a browser would keep it (path-scoped).
const jar = {};
function store(res) {
    for (const c of res.headers.getSetCookie()) {
        const [pair, ...attrs] = c.split(';').map(s => s.trim());
        const i = pair.indexOf('=');
        const name = pair.slice(0, i), value = pair.slice(i + 1);
        const path = (attrs.find(a => /^Path=/i.test(a)) || 'Path=/').slice(5);
        const maxAge = (attrs.find(a => /^Max-Age=/i.test(a)) || '').slice(8);
        if (maxAge === '0' || value === '') delete jar[name];
        else jar[name] = { value, path, raw: c };
    }
}
const cookieFor = p => Object.entries(jar).filter(([, c]) => p.startsWith(c.path)).map(([k, c]) => `${k}=${c.value}`).join('; ');

async function web(method, path, body, { csrf = true } = {}) {
    const url = BASE + path;
    const headers = { Cookie: cookieFor('/api' + path), 'X-Auth-Mode': 'cookie' };
    if (body) headers['Content-Type'] = 'application/json';
    if (csrf && method !== 'GET' && jar.helpado_csrf) headers['X-CSRF-Token'] = jar.helpado_csrf.value;
    const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' });
    store(res);
    let json = null; try { json = await res.clone().json(); } catch {}
    return { status: res.status, json, res };
}

async function seedCode(db, email) {
    const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
    const raw  = crypto.randomBytes(32).toString('hex');
    await db.execute('DELETE FROM magic_link_tokens WHERE email = ?', [email]);
    await db.execute('INSERT INTO magic_link_tokens (token_hash, code_hash, email, expires_at) VALUES (?, ?, ?, ?)', [
        crypto.createHash('sha256').update(raw).digest('hex'),
        crypto.createHash('sha256').update(code).digest('hex'), email, new Date(Date.now() + 600000)]);
    return { code, raw };
}

(async () => {
    const db = await mysql.createPool({ host: '127.0.0.1', port: Number(process.env.MYSQL_PORT || 8889),
        user: 'root', password: 'root', database: 'helpado_authtest' });
    await db.execute("DELETE FROM users WHERE email IN (?, ?)", [EMAIL, 'webauth-magic@example.org']);

    // ── 1. Sign in with the email code, web mode ────────────────────────────
    const { code } = await seedCode(db, EMAIL);
    let r = await web('POST', '/auth/verify-otp', { email: EMAIL, code });
    check('verify-otp (cookie mode) → 200', r.status === 200, r.status);
    check('...the body carries the user but NO tokens', r.json && r.json.user && !('accessToken' in r.json) && !('refreshToken' in r.json), JSON.stringify(r.json));
    check('...access cookie is httpOnly, Path=/api', /HttpOnly/.test(jar.helpado_at?.raw) && jar.helpado_at.path === '/api', jar.helpado_at?.raw);
    check('...refresh cookie is httpOnly, Path=/api/auth', /HttpOnly/.test(jar.helpado_rt?.raw) && jar.helpado_rt.path === '/api/auth', jar.helpado_rt?.raw);
    check('...CSRF cookie is readable', jar.helpado_csrf && !/HttpOnly/.test(jar.helpado_csrf.raw), jar.helpado_csrf?.raw);
    const userId = r.json.user.id;

    // ── 2. Use the session ──────────────────────────────────────────────────
    r = await web('GET', '/auth/me');
    check('GET /auth/me with the cookie → the same user', r.status === 200 && r.json.user.id === userId, r.status);
    r = await web('GET', `/bookings/user/${userId}`);
    check('GET own bookings with the cookie → 200', r.status === 200, r.status);
    r = await web('PUT', `/users/${userId}`, { name: 'Web Cookie' }, { csrf: false });
    check('PUT own profile WITHOUT the CSRF header → 403', r.status === 403 && r.json.error === 'csrf_failed', r.status);
    r = await web('PUT', `/users/${userId}`, { name: 'Web Cookie' });
    check('PUT own profile with the CSRF header → 200', r.status === 200, r.status);
    const [[saved]] = await db.query('SELECT name FROM users WHERE id = ?', [userId]);
    check('...and it saved', saved.name === 'Web Cookie', saved.name);

    // ── 3. Expired access token → refresh from the cookie ───────────────────
    delete jar.helpado_at;
    r = await web('GET', '/auth/me');
    check('without the access cookie → 401', r.status === 401, r.status);
    r = await web('POST', '/auth/refresh', {}, { csrf: false });
    check('refresh from the cookie WITHOUT CSRF → 403', r.status === 403, r.status);
    r = await web('POST', '/auth/refresh', {});
    check('refresh from the cookie with CSRF → 200, no token in the body', r.status === 200 && !('accessToken' in r.json), JSON.stringify(r.json));
    check('...a fresh access cookie was set', !!jar.helpado_at, Object.keys(jar));
    r = await web('GET', '/auth/me');
    check('...and the session works again', r.status === 200, r.status);

    // ── 4. Mobile app: Bearer, tokens in the body, unchanged ────────────────
    const { code: code2 } = await seedCode(db, EMAIL);
    let m = await fetch(BASE + '/auth/verify-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: EMAIL, code: code2 }) });
    const mj = await m.json();
    check('mobile verify-otp → tokens in the body, no cookies', !!mj.accessToken && !!mj.refreshToken && m.headers.getSetCookie().length === 0, Object.keys(mj));
    m = await fetch(`${BASE}/users/${userId}`, { method: 'PUT', headers: { Authorization: 'Bearer ' + mj.accessToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Web Cookie' }) });
    check('mobile PUT with Bearer, no CSRF → 200', m.status === 200, m.status);

    // ── 5. Moving an old localStorage session over (body token → cookies) ───
    const saveJar = { ...jar }; for (const k of Object.keys(jar)) delete jar[k];
    r = await web('POST', '/auth/refresh', { refreshToken: mj.refreshToken });
    check('refresh with a body token in cookie mode → 200 and cookies set', r.status === 200 && !!jar.helpado_at && !!jar.helpado_rt && !('accessToken' in r.json), JSON.stringify(r.json));
    r = await web('GET', '/auth/me');
    check('...the moved session works from cookies alone', r.status === 200 && r.json.user.id === userId, r.status);
    Object.assign(jar, saveJar);

    // ── 6. Logout revokes the server session and clears the cookies ─────────
    const rtBefore = jar.helpado_rt.value;
    r = await web('POST', '/auth/logout', {});
    check('logout → 200', r.status === 200, r.status);
    check('...all three cookies cleared', !jar.helpado_at && !jar.helpado_rt && !jar.helpado_csrf, Object.keys(jar));
    jar.helpado_rt = { value: rtBefore, path: '/api/auth' }; jar.helpado_csrf = saveJar.helpado_csrf;
    r = await web('POST', '/auth/refresh', {});
    check('...the old refresh cookie no longer works (revoked server-side)', r.status === 401, r.status);
    delete jar.helpado_rt; delete jar.helpado_csrf;

    // ── 7. Magic link: cookies, and no tokens in the redirect URL ───────────
    const { raw } = await seedCode(db, 'webauth-magic@example.org');
    const ml = await fetch(`${BASE}/auth/magic?token=${raw}`, { redirect: 'manual' });
    const loc = ml.headers.get('location') || '';
    check('magic link → redirect to the app', ml.status === 302 && /\/\?login=magic$/.test(loc), `${ml.status} ${loc}`);
    check('...the redirect URL carries no token', !/accessToken|refreshToken|eyJ/.test(loc), loc);
    store(ml);
    check('...and the session cookies are set', !!jar.helpado_at && !!jar.helpado_rt && !!jar.helpado_csrf, Object.keys(jar));
    r = await web('GET', '/auth/me');
    check('...which sign the browser in', r.status === 200 && r.json.user.email === 'webauth-magic@example.org', r.status);

    await db.execute("DELETE FROM refresh_tokens WHERE user_id IN (SELECT id FROM users WHERE email IN (?, ?))", [EMAIL, 'webauth-magic@example.org']);
    await db.execute("DELETE FROM users WHERE email IN (?, ?)", [EMAIL, 'webauth-magic@example.org']);
    await db.end();
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
