/**
 * Static marketing pages (landing page, safety guide) under frontend/webapp/site.
 *
 * "/" answers two kinds of people. Someone new gets the landing page; someone
 * with a session, or coming back from a sign-in link (/?login=magic), gets the
 * app. The app is always reachable at /index.html, which is where the landing
 * page's buttons point. The landing page itself also answers at /welcome.
 */
const fs   = require('fs');
const path = require('path');
const { parseCookies, USER_CSRF_COOKIE } = require('../middleware/security');

const SITE_DIR = path.join(__dirname, '../../frontend/webapp/site');

const PAGES = {
    welcome:    'index.html',
    sicherheit: 'sicherheit.html'
};

/** Pure: token replacement only, so it can be tested without a server. */
function renderSitePage(html, appUrl) {
    const base = String(appUrl || '').replace(/\/+$/, '');
    return html.split('__APP_URL__').join(base);
}

/** The app's public base: FRONTEND_URL is what the magic link already redirects to. */
function appUrlFor(req) {
    return process.env.FRONTEND_URL || process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
}

function readPage(name) {
    const file = PAGES[name];
    if (!file) return null;
    return fs.readFileSync(path.join(SITE_DIR, file), 'utf8');
}

// Parameters that ad and share links add. They say nothing about the app.
const TRACKING = /^(utm_[a-z]+|fbclid|gclid|ttclid|igshid|igsh|ref)$/;

/**
 * True when "/" should show the landing page. Only the presence of the readable
 * session cookie is checked: a stale one merely opens the app's sign-in page.
 * Any parameter not known to come from an ad belongs to the app.
 */
function wantsLanding(req) {
    if (!['GET', 'HEAD'].includes(req.method)) return false;
    if (!Object.keys(req.query || {}).every(k => TRACKING.test(k))) return false;
    return !parseCookies(req.headers && req.headers.cookie)[USER_CSRF_COOKIE];
}

/** Registers the pages. Must run before the static handler, which owns "/" otherwise. */
function mount(app) {
    const send = (name) => (req, res) => {
        const html = readPage(name);
        if (html == null) return res.status(404).type('text/plain').send('Not found');
        res.set('Cache-Control', 'no-cache').type('text/html').send(renderSitePage(html, appUrlFor(req)));
    };
    app.get('/welcome',    send('welcome'));
    app.get('/sicherheit', send('sicherheit'));
    app.get('/', (req, res, next) => {
        res.vary('Cookie');   // same address, two answers
        return wantsLanding(req) ? send('welcome')(req, res) : next();
    });
}

/**
 * Old *.up.railway.app address → FRONTEND_URL, for browser page loads only.
 * Returns the target URL, or null when the request should be served as-is.
 * /api is never redirected: the installed APK and config.js still call the
 * Railway address, and a redirect there would break them.
 */
function canonicalRedirectUrl(req) {
    const canonical = (process.env.FRONTEND_URL || '').trim().replace(/\/+$/, '');
    if (!/^https?:\/\//.test(canonical)) return null;
    if (!['GET', 'HEAD'].includes(req.method)) return null;
    if (!(req.hostname || '').toLowerCase().endsWith('.up.railway.app')) return null;
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return null;
    if (!String(req.get('accept') || '').includes('text/html')) return null;
    return canonical + req.originalUrl;
}

module.exports = { renderSitePage, appUrlFor, readPage, wantsLanding, mount, canonicalRedirectUrl, PAGES };
