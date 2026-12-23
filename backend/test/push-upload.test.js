/**
 * Push messages and photo uploads after the Firebase 14 / Cloudinary 2 move.
 * The real SDK clients are used; only their network call is replaced.
 *   node --test backend/test/push-upload.test.js
 */
for (const k of ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME']) process.env[k] = process.env[k] || 'unused';

const { test, before, after, afterEach } = require('node:test');
const assert  = require('node:assert/strict');
const crypto  = require('crypto');
const { Writable } = require('stream');
const express = require('express');
const multer  = require('multer');
const firebase  = require('firebase-admin/app');
const messaging = require('firebase-admin/messaging');
const cloudinary = require('cloudinary').v2;
const pool = require('../db/pool');
const Push = require('../services/PushService');
const { cloudinaryStorage } = require('../config/cloudinaryStorage');

const realQuery = pool.query;
afterEach(() => { pool.query = realQuery; });

// ── Push ────────────────────────────────────────────────────────────────────
test('push: without Firebase settings nothing is sent and nothing throws', async () => {
    pool.query = async () => [[{ token: 'a' }]];
    assert.equal(firebase.getApps().length, 0);
    await Push.sendToUser('U1', 'Hi', 'There');
});

test('push: reaches the real Firebase client, and dead device tokens are removed', async () => {
    const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048,
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
    firebase.initializeApp({ credential: firebase.cert({ projectId: 'x', clientEmail: 'x@x.iam.gserviceaccount.com', privateKey }) });
    const client = messaging.getMessaging();
    // The old code called a method the installed SDK did not have; this fails if that happens again.
    assert.equal(typeof client.sendEachForMulticast, 'function');
    let sent, deleted;
    client.sendEachForMulticast = async m => {
        sent = m;
        return { responses: [{ success: true }, { success: false, error: { code: 'messaging/registration-token-not-registered' } }] };
    };
    pool.query = async (sql, p) => {
        if (/^DELETE/.test(sql)) { deleted = p; return [{}]; }
        return [[{ token: 'live' }, { token: 'dead' }]];
    };
    await Push.sendToUser('U1', 'Booking', 'Confirmed', { bookingId: 7 });
    assert.deepEqual(sent.tokens, ['live', 'dead']);
    assert.deepEqual(sent.notification, { title: 'Booking', body: 'Confirmed' });
    assert.equal(sent.data.bookingId, '7', 'data values must be strings');
    assert.deepEqual(deleted, [['dead']]);
});

// ── Photo upload ────────────────────────────────────────────────────────────
let server, base, calls;
const real = { up: cloudinary.uploader.upload_stream, del: cloudinary.uploader.destroy };
let failWith = null;
before(async () => {
    cloudinary.uploader.upload_stream = (opts, cb) => {
        const parts = [];
        return new Writable({ write(c, e, n) { parts.push(c); n(); }, final(n) {
            n(); const body = Buffer.concat(parts); calls.push(['upload', opts, body]);
            if (failWith) return cb(failWith);
            cb(null, { secure_url: 'https://res.cloudinary.com/x/a.png', public_id: opts.folder + '/' + opts.public_id, bytes: body.length });
        } });
    };
    cloudinary.uploader.destroy = (id, o, cb) => { calls.push(['destroy', id]); cb(null); };
    const storage = cloudinaryStorage({ cloudinary, params: req => ({ folder: 'f', public_id: 'avatar_' + req.params.id }) });
    const app = express();
    app.post('/:id', multer({ storage, limits: { fileSize: 1000 } }).single('avatar'), (req, res) => res.json(req.file));
    app.use((err, req, res, next) => res.status(400).json({ error: err.message, code: err.code }));
    await new Promise(r => { server = app.listen(0, '127.0.0.1', r); });
    base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { cloudinary.uploader.upload_stream = real.up; cloudinary.uploader.destroy = real.del; server.close(); });

async function send(bytes) {
    calls = [];
    const fd = new FormData();
    fd.append('avatar', new Blob([bytes], { type: 'image/png' }), 'me.png');
    const r = await fetch(base + '/U1', { method: 'POST', body: fd });
    return { status: r.status, json: await r.json() };
}

test('upload: the whole photo is sent and the address comes back', async () => {
    const photo = crypto.randomBytes(900);
    const r = await send(photo);
    assert.equal(r.status, 200);
    assert.equal(r.json.path, 'https://res.cloudinary.com/x/a.png');
    assert.equal(r.json.filename, 'f/avatar_U1');
    assert.equal(r.json.size, 900);
    assert.ok(calls[0][2].equals(photo));
});

test('upload: a photo over the limit is refused and the current photo is left alone', async () => {
    const r = await send(crypto.randomBytes(5000));
    assert.equal(r.status, 400);
    assert.equal(r.json.code, 'LIMIT_FILE_SIZE');
    assert.deepEqual(calls, [], 'neither overwritten nor deleted');
});

test('upload: a Cloudinary error reaches the caller as an error', async () => {
    failWith = { message: 'Invalid image file', http_code: 400 };
    const r = await send(Buffer.from('nope'));
    failWith = null;
    assert.equal(r.status, 400);
    assert.equal(r.json.error, 'Invalid image file');
});

test('the real avatar settings are unchanged', () => {
    const { avatarStorage } = require('../config/cloudinary');
    assert.equal(typeof avatarStorage._handleFile, 'function');
    let opts;
    const up = cloudinary.uploader.upload_stream;
    cloudinary.uploader.upload_stream = o => { opts = o; return new Writable({ write(c, e, n) { n(); } }); };
    const { PassThrough } = require('stream');
    const stream = new PassThrough();
    avatarStorage._handleFile({ params: { id: 'U9' } }, { stream }, () => {});
    stream.end('x');
    return new Promise(r => setTimeout(r, 50)).then(() => {
        cloudinary.uploader.upload_stream = up;
        assert.deepEqual(opts, { folder: 'helpmate/avatars', public_id: 'avatar_U9', overwrite: true,
            allowed_formats: ['jpg', 'jpeg', 'png', 'gif', 'webp'],
            transformation: [{ width: 400, height: 400, crop: 'fill', gravity: 'face' }] });
    });
});
