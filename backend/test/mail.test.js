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
    await Mail.sendEmail({ to: 'a@example.com', subject: 's', html: '<p>h</p>', text: 't' });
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
    await Mail.sendEmail({ to: 'p@example.com', ...mail });
    assert.equal(calls.length, 1, 'went through Resend');
    assert.equal(calls[0].body.from, 'Helpado <noreply@helpado.de>');
    assert.ok(calls[0].body.text.includes('approved'), 'has a plain-text part');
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
