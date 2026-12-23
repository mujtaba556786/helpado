/**
 * MailService: one sender for every mail, taken from SMTP_FROM. No network —
 * Resend's endpoint is stubbed on global.fetch.
 *   node --test backend/test/mail.test.js
 */
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('fs');
const path   = require('path');
const Mail   = require('../services/MailService');

const ENV_KEYS = ['RESEND_API_KEY', 'SMTP_FROM', 'SMTP_REPLY_TO', 'USE_ETHEREAL', 'SMTP_USER', 'SMTP_PASS'];
let savedEnv, savedFetch, calls;

beforeEach(() => {
    savedEnv = Object.fromEntries(ENV_KEYS.map(k => [k, process.env[k]]));
    ENV_KEYS.forEach(k => delete process.env[k]);
    savedFetch = global.fetch;
    calls = [];
    global.fetch = async (url, opts) => {
        calls.push({ url, body: JSON.parse(opts.body) });
        return { ok: true, json: async () => ({ id: 'stub-id' }) };
    };
});

afterEach(() => {
    ENV_KEYS.forEach(k => (savedEnv[k] === undefined ? delete process.env[k] : (process.env[k] = savedEnv[k])));
    global.fetch = savedFetch;
});

test('sendEmail sends through Resend with SMTP_FROM as the sender', async () => {
    process.env.RESEND_API_KEY = 'test-key';
    process.env.SMTP_FROM = 'Helpado <noreply@helpado.de>';
    await Mail.sendEmail({ to: 'a@helpado.de', subject: 's', html: '<p>h</p>', text: 't' });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://api.resend.com/emails');
    assert.equal(calls[0].body.from, 'Helpado <noreply@helpado.de>');
    assert.equal(calls[0].body.text, 't', 'plain-text part is passed through');
});

test('the provider-approved mail goes out through Resend with SMTP_FROM, not SMTP_USER', async () => {
    // The regression: approval mail used its own SMTP transport, sent "from"
    // SMTP_USER or noreply@helpado.app, and never reached Resend at all.
    process.env.RESEND_API_KEY = 'test-key';
    process.env.SMTP_FROM = 'Helpado <noreply@helpado.de>';
    process.env.SMTP_USER = 'someone@gmail.example';
    const mail = Mail.providerApprovedEmail('Ayşe');
    await Mail.sendEmail({ to: 'p@helpado.de', ...mail });
    assert.equal(calls.length, 1, 'went through Resend');
    assert.equal(calls[0].body.from, 'Helpado <noreply@helpado.de>');
    assert.ok(calls[0].body.text.includes('approved'), 'has a plain-text part');
});

test('reserved test addresses are never sent to, whichever provider is set', async () => {
    // The regression: a local test run approved U_BOB@t.invalid and the Gmail
    // fallback really sent it, so the bounce landed in the owner's inbox.
    const nodemailer = require('nodemailer');
    const real = nodemailer.createTransport;
    let transports = 0;
    nodemailer.createTransport = () => { transports++; return { sendMail: async () => ({}) }; };
    try {
        for (const env of [{ RESEND_API_KEY: 'k' }, { SMTP_USER: 'u', SMTP_PASS: 'p' }]) {
            Object.assign(process.env, env);
            for (const to of ['U_BOB@t.invalid', 'x@Test.Invalid', 'a@b.test', 'a@example.org', 'a@mail.example.com', 'a@localhost', 'Bob <b@t.invalid>'])
                await Mail.sendEmail({ to, subject: 's', html: 'h', text: 't' });
            Object.keys(env).forEach(k => delete process.env[k]);
        }
        assert.equal(calls.length, 0, 'nothing through Resend');
        assert.equal(transports, 0, 'nothing through SMTP');

        Object.assign(process.env, { SMTP_USER: 'u', SMTP_PASS: 'p' });
        await Mail.sendEmail({ to: 'real@helpado.de', subject: 's', html: 'h', text: 't' });
        assert.equal(transports, 1, 'real addresses still go out');
    } finally { nodemailer.createTransport = real; }
});

test('look-alike real domains are not mistaken for reserved ones', () => {
    for (const to of ['a@gmail.com', 'a@myexample.com', 'a@latest.de', 'a@test.de', 'a@example.de', 'test@invalid.org'])
        assert.equal(Mail.isUndeliverable(to), false, to);
});

test('providerApprovedEmail escapes the user-supplied name in HTML', () => {
    const mail = Mail.providerApprovedEmail('<img src=x onerror=alert(1)>');
    assert.ok(!mail.html.includes('<img'), 'no raw tag from the name');
    assert.ok(mail.html.includes('&lt;img'), 'name is escaped');
    assert.ok(Mail.providerApprovedEmail('').html.includes('Welcome to Helpado, there!'));
});

test('no mail code outside MailService picks its own sender or a domain we do not own', () => {
    const root = path.join(__dirname, '..');
    const files = ['controllers', 'services'].flatMap(d =>
        fs.readdirSync(path.join(root, d)).filter(f => f.endsWith('.js')).map(f => path.join(root, d, f)));
    for (const f of files) {
        if (f.endsWith('MailService.js')) continue;
        const src = fs.readFileSync(f, 'utf8');
        assert.ok(!/createTransport\(|sendMail\(/.test(src), path.basename(f) + ' builds its own transport');
        assert.ok(!/helpado\.app/.test(src), path.basename(f) + ' mentions helpado.app');
    }
});
