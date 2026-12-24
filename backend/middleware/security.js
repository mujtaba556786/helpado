/**
 * HTTP security for the admin panel and the API: CORS allowlist, the admin
 * session cookie + CSRF, and the /admin response headers (CSP, noindex).
 *
 * Kept free of the database so it can be tested on a bare Express app.
 */
const crypto = require('crypto');
const jwt    = require('jsonwebtoken');
const { JWT_SECRET } = require('../config/secrets');

// ── CORS ──────────────────────────────────────────────────────────────────────
// Credentials are allowed, so the origin list must be explicit: reflecting any
// https:// origin (the previous production rule) lets every site on the web
// make credentialed calls to the API.
const PROD_ORIGINS = [
    'https://helpado.de',
    'https://www.helpado.de',
    'https://helphub-production.up.railway.app',  // baked into installed APKs
    'http://localhost',                            // Cordova Android WebView
    'http://localhost:80',
    'app://localhost'                              // Cordova iOS WKWebView
];
const DEV_ORIGINS = [
    'http://localhost:8080', 'http://127.0.0.1:8080',   // ui5 serve
    'http://localhost:5173', 'http://127.0.0.1:5173',   // vite (admin)
    'http://localhost:3000', 'http://localhost:3100'
];

function allowedOrigins(env = process.env) {
    const extra = String(env.CORS_ORIGIN || '').split(',').map(s => s.trim()).filter(Boolean);
    const base  = env.NODE_ENV === 'production' ? PROD_ORIGINS : PROD_ORIGINS.concat(DEV_ORIGINS);
    return Array.from(new Set(base.concat(extra)));
}

function corsOptions(env = process.env) {
    const list = allowedOrigins(env);
    return {
        origin(origin, cb) {
            // No Origin header: same-origin navigation, curl, server-to-server.
            if (!origin) return cb(null, true);
            // Unknown origin: no CORS headers at all (the browser blocks the
            // response) rather than an error that turns into a 500.
            cb(null, list.includes(origin));
        },
        credentials: true,
        methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Auth-Mode', 'X-Helpado-Client']
    };
}

// ── Admin session cookie + CSRF ───────────────────────────────────────────────
// The panel used to hold a static master token (ADMIN_PANEL_TOKEN) in
// sessionStorage, readable by any script on the origin and valid forever.
// Now admin-login sets a signed, 8-hour session in an httpOnly cookie that
// scripts cannot read, plus a CSRF token bound to that session.
const SESSION_COOKIE = 'helpado_admin';
const CSRF_COOKIE    = 'helpado_admin_csrf';
const CSRF_HEADER    = 'x-csrf-token';
const SESSION_TTL_S  = 8 * 60 * 60;
const SAFE_METHODS   = new Set(['GET', 'HEAD', 'OPTIONS']);

// Signing key mixes in ADMIN_PASSWORD, so changing the password ends every
// open admin session at once.
function sessionKey(env = process.env) {
    return crypto.createHash('sha256')
        .update('admin-session\0' + JWT_SECRET + '\0' + String(env.ADMIN_PASSWORD || ''))
        .digest();
}

function csrfFor(jti, env = process.env) {
    return crypto.createHmac('sha256', sessionKey(env)).update('csrf\0' + jti).digest('base64url');
}

function issueAdminSession(env = process.env) {
    const jti   = crypto.randomBytes(16).toString('base64url');
    const token = jwt.sign({ scope: 'admin' }, sessionKey(env),
        { expiresIn: SESSION_TTL_S, jwtid: jti, algorithm: 'HS256' });
    return { token, csrf: csrfFor(jti, env) };
}

function cookieAttrs(maxAgeS, httpOnly, path = '/') {
    return [
        `Path=${path}`,
        `Max-Age=${maxAgeS}`,
        'Secure',              // browsers accept Secure cookies on http://localhost too
        'SameSite=Strict',
        httpOnly ? 'HttpOnly' : null
    ].filter(Boolean).join('; ');
}

function setAdminCookies(res, { token, csrf }) {
    res.append('Set-Cookie', `${SESSION_COOKIE}=${token}; ${cookieAttrs(SESSION_TTL_S, true)}`);
    // Readable on purpose: the panel copies it into the X-CSRF-Token header.
    res.append('Set-Cookie', `${CSRF_COOKIE}=${csrf}; ${cookieAttrs(SESSION_TTL_S, false)}`);
}

function clearAdminCookies(res) {
    res.append('Set-Cookie', `${SESSION_COOKIE}=; ${cookieAttrs(0, true)}`);
    res.append('Set-Cookie', `${CSRF_COOKIE}=; ${cookieAttrs(0, false)}`);
}

function parseCookies(header) {
    const out = {};
    String(header || '').split(';').forEach(part => {
        const i = part.indexOf('=');
        if (i < 1) return;
        const k = part.slice(0, i).trim();
        if (!(k in out)) out[k] = decodeURIComponent(part.slice(i + 1).trim());
    });
    return out;
}

function safeEqual(a, b) {
    const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
    return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

/**
 * Checks the admin cookie session on a request.
 * Returns 'none' (no admin cookie), 'ok', or an error string:
 * 'invalid' (bad/expired session) or 'csrf' (state-changing call without a
 * matching CSRF header).
 */
function checkAdminSession(req, env = process.env) {
    // Only the panel's own requests are judged by the admin cookie. It is sent
    // with every request to this origin, so without this the customer app's
    // calls (cookie-authenticated too, no admin CSRF header) would fail CSRF
    // whenever the same browser is also signed in to /admin. A cross-site page
    // cannot set a custom header without passing the CORS allowlist.
    if (req.headers[ADMIN_CLIENT_HEADER] !== 'admin') return 'none';
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (!token) return 'none';
    if (!env.ADMIN_PASSWORD) return 'invalid';
    let payload;
    try {
        payload = jwt.verify(token, sessionKey(env), { algorithms: ['HS256'] });
    } catch { return 'invalid'; }
    if (payload.scope !== 'admin' || !payload.jti) return 'invalid';
    if (!SAFE_METHODS.has(req.method)) {
        if (!safeEqual(req.headers[CSRF_HEADER], csrfFor(payload.jti, env))) return 'csrf';
    }
    return 'ok';
}

// ── Customer web-app session (httpOnly cookies) ───────────────────────────────
// The web app on helpado.de used to keep its access and refresh tokens in
// localStorage, where any XSS could read them. In a browser they now live in
// httpOnly cookies; the mobile app keeps sending Bearer tokens (its WebView
// origin is not the API's, and installed APKs cannot be updated remotely).
// A client opts in per request with X-Auth-Mode: cookie.
const USER_ACCESS_COOKIE  = 'helpado_at';
const USER_REFRESH_COOKIE = 'helpado_rt';
const USER_CSRF_COOKIE    = 'helpado_csrf';
const AUTH_MODE_HEADER    = 'x-auth-mode';
const ADMIN_CLIENT_HEADER = 'x-helpado-client';
const ACCESS_TTL_S        = 15 * 60;
const REFRESH_PATH        = '/api/auth';

function wantsCookieAuth(req) {
    return String(req.headers[AUTH_MODE_HEADER] || '').toLowerCase() === 'cookie';
}

/** CSRF token for a user's cookie session: unforgeable without the server key, stable across refreshes. */
function userCsrfFor(userId, env = process.env) {
    const key = env === process.env ? JWT_SECRET : (env.JWT_SECRET || JWT_SECRET);
    return crypto.createHmac('sha256', key).update('user-csrf\0' + String(userId)).digest('base64url');
}

function setUserAccessCookie(res, accessToken) {
    res.append('Set-Cookie', `${USER_ACCESS_COOKIE}=${accessToken}; ${cookieAttrs(ACCESS_TTL_S, true, '/api')}`);
}

/** Full sign-in: access + refresh (scoped to /api/auth) + readable CSRF cookie. */
function setUserSessionCookies(res, { accessToken, refreshToken, userId, refreshMaxAgeS }) {
    setUserAccessCookie(res, accessToken);
    if (refreshToken) {
        res.append('Set-Cookie', `${USER_REFRESH_COOKIE}=${refreshToken}; ${cookieAttrs(refreshMaxAgeS, true, REFRESH_PATH)}`);
    }
    // Readable on purpose: the app copies it into X-CSRF-Token. Lives as long as the session.
    res.append('Set-Cookie', `${USER_CSRF_COOKIE}=${userCsrfFor(userId)}; ${cookieAttrs(refreshMaxAgeS, false)}`);
}

function clearUserSessionCookies(res) {
    res.append('Set-Cookie', `${USER_ACCESS_COOKIE}=; ${cookieAttrs(0, true, '/api')}`);
    res.append('Set-Cookie', `${USER_REFRESH_COOKIE}=; ${cookieAttrs(0, true, REFRESH_PATH)}`);
    res.append('Set-Cookie', `${USER_CSRF_COOKIE}=; ${cookieAttrs(0, false)}`);
}

/**
 * Where this request's user credential comes from. A Bearer header always wins
 * (mobile app). Otherwise the access cookie. Returns { token, fromCookie }.
 */
function userAccessToken(req) {
    const auth = String(req.headers.authorization || '');
    if (auth.startsWith('Bearer ')) return { token: auth.slice(7), fromCookie: false };
    const c = parseCookies(req.headers.cookie)[USER_ACCESS_COOKIE];
    return c ? { token: c, fromCookie: true } : { token: null, fromCookie: false };
}

/** True when a cookie-authenticated request may proceed: safe method, or a matching CSRF header. */
function userCsrfOk(req, userId) {
    if (SAFE_METHODS.has(req.method)) return true;
    return safeEqual(req.headers[CSRF_HEADER], userCsrfFor(userId));
}

// ── /admin response headers ───────────────────────────────────────────────────
// The main UI5 app needs 'unsafe-eval' and the SAP CDN; the admin panel is a
// Vite bundle and needs neither, so it gets its own, much tighter policy.
const ADMIN_IMG_HOSTS = ['https://res.cloudinary.com', 'https://api.dicebear.com'];

function adminCsp() {
    return [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self'",
        `img-src 'self' data: ${ADMIN_IMG_HOSTS.join(' ')}`,
        "font-src 'self'",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
        "script-src-attr 'none'",
        'upgrade-insecure-requests'
    ].join('; ');
}

function adminPanelHeaders(req, res, next) {
    res.setHeader('Content-Security-Policy', adminCsp());
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    res.setHeader('X-Frame-Options', 'DENY');
    // index.html must never be cached (it names the hashed bundle); the hashed
    // assets themselves are safe to cache.
    if (!/\/assets\//.test(req.path)) res.setHeader('Cache-Control', 'no-store');
    next();
}

// Final error handler. A 5xx message can carry internals (SQL text, file paths),
// so production clients get a generic message; the full error goes to the log.
// 4xx messages are written for the client and pass through unchanged.
function errorHandler(env = process.env) {
    return (err, req, res, next) => {
        const status = err.status || err.statusCode || 500;
        if (status >= 500) console.error('🔥 Server Error:', err.stack);
        const hide = status >= 500 && env.NODE_ENV === 'production';
        const body = { success: false, error: hide ? 'Internal server error' : err.message };
        // Lets the app show the reason in the user's language.
        if (status < 500 && typeof err.code === 'string') body.code = err.code;
        res.status(status).json(body);
    };
}

module.exports = {
    USER_ACCESS_COOKIE, USER_REFRESH_COOKIE, USER_CSRF_COOKIE, ADMIN_CLIENT_HEADER, REFRESH_PATH,
    wantsCookieAuth, userCsrfFor, setUserAccessCookie, setUserSessionCookies, clearUserSessionCookies,
    userAccessToken, userCsrfOk,
    errorHandler,
    allowedOrigins, corsOptions,
    SESSION_COOKIE, CSRF_COOKIE, CSRF_HEADER, SESSION_TTL_S,
    issueAdminSession, setAdminCookies, clearAdminCookies, parseCookies, checkAdminSession, csrfFor, sessionKey,
    adminCsp, adminPanelHeaders, ADMIN_IMG_HOSTS
};
