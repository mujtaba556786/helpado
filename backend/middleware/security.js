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
        allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token']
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

function cookieAttrs(maxAgeS, httpOnly) {
    return [
        'Path=/',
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
        res.status(status).json({ success: false, error: hide ? 'Internal server error' : err.message });
    };
}

module.exports = {
    errorHandler,
    allowedOrigins, corsOptions,
    SESSION_COOKIE, CSRF_COOKIE, CSRF_HEADER, SESSION_TTL_S,
    issueAdminSession, setAdminCookies, clearAdminCookies, parseCookies, checkAdminSession, csrfFor, sessionKey,
    adminCsp, adminPanelHeaders, ADMIN_IMG_HOSTS
};
