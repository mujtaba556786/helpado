/**
 * The sign-in mail and its errors in the user's language. The database and the
 * mail provider are replaced, so nothing is sent and no MySQL is needed.
 *   node --test backend/test/signin-mail.test.js
 */
for (const k of ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME']) process.env[k] = process.env[k] || 'unused';
delete process.env.NODE_ENV;
delete process.env.TEST_AUTO_LOGIN_EMAILS;

const { test, before, after, beforeEach } = require('node:test');
const assert  = require('node:assert/strict');
const express = require('express');
const pool    = require('../db/pool');
const Mail    = require('../services/MailService');

// Before the controller is loaded: it takes sendEmail out of the module once.
let sent = [], broken = false, rows = [];
Mail.sendEmail = async m => { if (broken) throw new Error('provider down'); sent.push(m); };
pool.execute = async () => [{}];
pool.query   = async () => [rows];

const { LANGS, TEXTS, signInMail } = require('../services/signInMail');
const ctrl     = require('../controllers/authController');
const validate = require('../middleware/validate');
const schemas  = require('../middleware/schemas');

let server, base;
before(async () => {
    const app = express();
    app.use(express.json());
    // Without the limiter: this file signs in more often than it allows.
    app.post('/send', validate(schemas.sendMagicLink), ctrl.sendMagicLink);
    app.post('/otp', validate(schemas.verifyOtp), ctrl.verifyOtp);
    app.get('/magic', ctrl.magicLinkCallback);
    app.use('/api/auth', require('../routes/authRoutes'));
    await new Promise(r => { server = app.listen(0, '127.0.0.1', r); });
    base = `http://127.0.0.1:${server.address().port}`;
    process.env.FRONTEND_URL = base;   // .env may name another host, and links are sent there first
});
after(() => server.close());
beforeEach(() => { sent = []; broken = false; rows = []; });

const post = (p, body, lang) => fetch(base + p, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept-Language': lang || '*' }, body: JSON.stringify(body)
});
const START = { de: 'Dein ', en: 'Your ', tr: 'Helpado giriş', ar: 'رمز ' };

test('every language has every text, and the mail carries the link and the code twice', () => {
    for (const lang of LANGS) {
        assert.deepEqual(Object.keys(TEXTS[lang]), Object.keys(TEXTS.de), lang);
        const m = signInMail(lang, 'https://x.example/api/auth/magic?token=abc', '012345');
        assert.ok(m.subject.includes('012345') && m.subject.startsWith(START[lang]), m.subject);
        for (const part of [m.html, m.text]) assert.ok(part.includes('magic?token=abc') && part.includes('012345'), lang);
        assert.ok(!/undefined|\{code\}/.test(m.subject + m.html + m.text), lang);
        assert.equal(m.html.includes('dir="rtl"'), lang === 'ar', 'only Arabic runs from right to left');
    }
});

test('the mail comes in the language chosen in the app, else that of the browser, else German', async () => {
    const cases = [
        ['tr', 'en-US', 'tr'], ['ar', undefined, 'ar'], ['en', 'de-DE', 'en'],   // chosen in the app
        [undefined, 'tr-TR,tr;q=0.9,en;q=0.8', 'tr'], [undefined, 'en-GB', 'en'],  // installed apps send no language
        [undefined, undefined, 'de'], [undefined, 'fr-FR', 'de'],
        ['xx', undefined, 'de'], [7, 'en', 'en'], ['a'.repeat(50), undefined, 'de']  // never a reason to refuse
    ];
    for (const [lang, header, want] of cases) {
        const r = await post('/send', { email: 'a@example.org', lang }, header);
        assert.equal(r.status, 200, String(lang));
        assert.ok(sent.pop().subject.startsWith(START[want]), `${lang} / ${header} → ${want}`);
    }
});

test('when the mail cannot be sent, neither the link nor the code reaches the log', async t => {
    broken = true;
    const log = [];
    for (const k of ['log', 'error', 'warn']) t.mock.method(console, k, (...a) => { log.push(a.join(' ')); });
    const r = await post('/send', { email: 'a@example.org' });
    assert.equal(r.status, 500);
    assert.equal((await r.json()).code, 'mail_failed');
    assert.ok(log.length, 'the failure itself is logged');
    assert.doesNotMatch(log.join('\n'), /token=|\b\d{6}\b/);
});

test('a wrong and an expired code can be told apart by the app', async () => {
    const otp = async () => (await (await post('/otp', { email: 'a@example.org', code: '123456' })).json()).code;
    assert.equal(await otp(), 'code_invalid');
    rows = [{ id: 1, email: 'a@example.org', code_hash: 'x', expires_at: new Date(Date.now() - 1000) }];
    assert.equal(await otp(), 'code_expired');
});

test('a link that no longer works says so in the language of the browser', async () => {
    const page = async lang => (await fetch(base + '/magic?token=x', { headers: { 'Accept-Language': lang } })).text();
    assert.ok((await page('tr')).includes(TEXTS.tr.linkInvalid));
    rows = [{ id: 1, expires_at: new Date(Date.now() - 1000) }];
    const ar = await page('ar');
    assert.ok(ar.includes(TEXTS.ar.linkExpired) && ar.includes('dir="rtl"'));
});

test('too many attempts carry a code, so the app can say it in its language', async () => {
    let last;
    for (let i = 0; i < 11; i++) last = await post('/api/auth/verify-otp', { email: 'a@example.org', code: 'x' });
    assert.equal(last.status, 429);
    assert.equal((await last.json()).code, 'too_many_attempts');
    // The same limit counts for the link in the mail, which a person opens.
    const page = await fetch(base + '/api/auth/magic?token=x', { headers: { 'Accept-Language': 'de' } });
    assert.equal(page.status, 429);
    assert.match(page.headers.get('content-type'), /html/);
    assert.ok((await page.text()).includes(TEXTS.de.linkBusy));
});
