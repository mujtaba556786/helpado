/**
 * Marketing pages: token replacement and host routing, without a database.
 *   node --test backend/test/site.test.js
 */
const { test } = require('node:test');
const assert   = require('node:assert/strict');
const Site     = require('../services/SiteService');

test('renderSitePage replaces every __APP_URL__ and strips a trailing slash', () => {
    const html = '<a href="__APP_URL__/">x</a><a href="__APP_URL__/">y</a>';
    assert.equal(Site.renderSitePage(html, 'https://app.example.de/'),
        '<a href="https://app.example.de/">x</a><a href="https://app.example.de/">y</a>');
    assert.equal(Site.renderSitePage(html, 'https://app.example.de'),
        '<a href="https://app.example.de/">x</a><a href="https://app.example.de/">y</a>');
});

test('both site pages exist and every app link carries the token, never a hard-coded host', () => {
    for (const name of Object.keys(Site.PAGES)) {
        const html = Site.readPage(name);
        assert.ok(html && html.length > 1000, name + ' loads');
        assert.ok(!/helphub-production|railway\.app/.test(html), name + ' has no hard-coded app host');
    }
    assert.ok(Site.readPage('welcome').includes('__APP_URL__/'), 'landing links to the app via the token');
    assert.equal(Site.readPage('nope'), null, 'unknown page → null, not a path lookup');
});

// The real registration order against a real server: landing rule first, then a
// static handler that owns "/" like the one in server.js.
function serve() {
    const express = require('express');
    const app = express();
    Site.mount(app);
    app.use('/', express.static(require('node:path').join(__dirname, '../../frontend/webapp')));
    return new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
}
const isLanding = t => t.includes('id="cta-need"');
const isApp     = t => t.includes('_HH_BUILD');

test('"/" shows new visitors the landing page and everyone with a session the app', async () => {
    const server = await serve();
    const get = (p, cookie) => fetch(`http://127.0.0.1:${server.address().port}${p}`, { headers: cookie ? { cookie } : {} });
    try {
        const fresh = await get('/');
        assert.match(fresh.headers.get('vary') || '', /cookie/i, 'caches must keep the two answers apart');
        assert.equal(fresh.headers.get('cache-control'), 'no-cache');
        const html = await fresh.text();
        assert.ok(isLanding(html), 'new visitor → landing page');
        assert.ok(!html.includes('__APP_URL__'), 'links are filled in');

        const signedIn = await get('/', 'x=1; helpado_csrf=abc');
        assert.match(signedIn.headers.get('vary') || '', /cookie/i);
        assert.ok(isApp(await signedIn.text()), 'signed in → app');
        assert.ok(isApp(await (await get('/?login=magic')).text()), 'back from the sign-in link → app, even without the cookie');
        assert.ok(isApp(await (await get('/?accessToken=x&refreshToken=y')).text()), 'old sign-in link → app');
        assert.ok(isApp(await (await get('/?utm_source=x&login=magic')).text()), 'an app parameter wins over an ad parameter');
        assert.ok(isLanding(await (await get('/?utm_source=ig&fbclid=1')).text()), 'from an ad → landing page');
        assert.ok(isApp(await (await get('/index.html')).text()), '/index.html is always the app');
        assert.ok(isLanding(await (await get('/welcome', 'helpado_csrf=abc')).text()), '/welcome is always the landing page');
        assert.equal((await get('/sicherheit')).status, 200);
    } finally { server.close(); }
});

test('the landing page never sends a new visitor back to itself', () => {
    const links = Site.readPage('welcome').match(/<a [^>]*__APP_URL__[^>]*>/g);
    assert.ok(links.length >= 5);
    for (const l of links) assert.match(l, /href="__APP_URL__\/index\.html(\?start=help)?"/, l);
    for (const l of links) assert.equal(l.includes('?start=help'), /ctaHelp|cta-help/.test(l), 'only "I want to help" says so: ' + l);
});

test('the page itself sends people into the app when the server could not know better', () => {
    // The session cookie is SameSite=Strict: a signed-in person coming from
    // another site arrives without it, but the page can still read it.
    const script = Site.readPage('welcome').match(/<script>([\s\S]*?)<\/script>/)[1];
    const run = (pathname, cookie, hash = '') => {
        let to = null;
        require('node:vm').runInNewContext(script, { document: { cookie }, location: { pathname, hash, replace: u => { to = u; } } });
        return to;
    };
    assert.equal(run('/', 'a=1; helpado_csrf=xyz'), '/index.html', 'signed in, from another site → app');
    assert.equal(run('/', ''), null, 'new visitor stays');
    assert.equal(run('/', 'helpado_csrf='), null, 'signed out (emptied cookie) stays');
    assert.equal(run('/', 'nothelpado_csrf=1'), null, 'another cookie does not count');
    assert.equal(run('/welcome', 'helpado_csrf=xyz'), null, '/welcome never leaves');
    assert.equal(run('/', '', '#/dashboard'), '/index.html#/dashboard', 'an open place in the app is kept');
    assert.equal(run('/', '', '#helfen'), null, "the page's own anchor stays");
});

test('an expired sign-in link offers the sign-in page, not the landing page', () => {
    const { linkProblemPage } = require('../services/signInMail');
    assert.match(linkProblemPage('en', 'expired', 'https://a.example'), /https:\/\/a\.example\/index\.html">Request a new link/);
});

test('appUrlFor prefers FRONTEND_URL (the magic-link base) over the request origin', () => {
    const prev = process.env.FRONTEND_URL;
    process.env.FRONTEND_URL = 'https://app.helpado.de';
    assert.equal(Site.appUrlFor({ protocol: 'http', get: () => 'localhost:3000' }), 'https://app.helpado.de');
    delete process.env.FRONTEND_URL; delete process.env.APP_URL;
    assert.equal(Site.appUrlFor({ protocol: 'http', get: () => 'localhost:3000' }), 'http://localhost:3000');
    if (prev !== undefined) process.env.FRONTEND_URL = prev;
});

test('canonicalRedirectUrl sends old Railway page loads to FRONTEND_URL, keeping path and query', () => {
    const prev = process.env.FRONTEND_URL;
    process.env.FRONTEND_URL = 'https://helpado.de/';
    const page = (over) => Object.assign({
        method: 'GET', hostname: 'helphub-production.up.railway.app', path: '/', originalUrl: '/?x=1',
        get: (h) => (h === 'accept' ? 'text/html,application/xhtml+xml' : undefined)
    }, over);
    try {
        assert.equal(Site.canonicalRedirectUrl(page({})), 'https://helpado.de/?x=1', 'root page redirects');
        assert.equal(Site.canonicalRedirectUrl(page({ path: '/admin/', originalUrl: '/admin/' })), 'https://helpado.de/admin/', 'admin redirects too');
        assert.equal(Site.canonicalRedirectUrl(page({ method: 'HEAD' })), 'https://helpado.de/?x=1', 'HEAD redirects');

        assert.equal(Site.canonicalRedirectUrl(page({ path: '/api/users', originalUrl: '/api/users' })), null, 'API never redirects (APK still calls Railway)');
        assert.equal(Site.canonicalRedirectUrl(page({ path: '/uploads/a.png', originalUrl: '/uploads/a.png' })), null, 'uploads never redirect');
        assert.equal(Site.canonicalRedirectUrl(page({ method: 'POST' })), null, 'POST never redirects');
        assert.equal(Site.canonicalRedirectUrl(page({ hostname: 'helpado.de' })), null, 'already on the canonical host');
        assert.equal(Site.canonicalRedirectUrl(page({ get: () => 'application/json' })), null, 'non-page request (no text/html) is not redirected');

        delete process.env.FRONTEND_URL;
        assert.equal(Site.canonicalRedirectUrl(page({})), null, 'FRONTEND_URL unset → never redirect');
    } finally {
        if (prev === undefined) delete process.env.FRONTEND_URL; else process.env.FRONTEND_URL = prev;
    }
});
