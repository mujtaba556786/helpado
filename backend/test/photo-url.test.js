/**
 * Profile photos in tasks and chats must load for real users, and address
 * lookups must not send anyone's personal email to a third party.
 *   node --test backend/test/photo-url.test.js
 */
for (const k of ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME']) process.env[k] = process.env[k] || 'unused';

const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('fs');
const path   = require('path');
const https  = require('https');
const { EventEmitter } = require('events');
const pool   = require('../db/pool');
const { photoUrl } = require('../services/photoUrl');
const Users    = require('../services/UserService');
const Tasks    = require('../services/TaskService');
const Messages = require('../services/MessageService');
const Bookings = require('../services/BookingService');

const saved = { query: pool.query, get: https.get, b: process.env.BACKEND_URL, a: process.env.API_BASE_URL };
const setEnv = (k, v) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; };
beforeEach(() => { setEnv('BACKEND_URL', 'https://api.example.org/'); setEnv('API_BASE_URL', undefined); });
afterEach(() => { pool.query = saved.query; https.get = saved.get; setEnv('BACKEND_URL', saved.b); setEnv('API_BASE_URL', saved.a); });

test('photoUrl: stored uploads get the public host, full URLs pass through, missing is empty', () => {
    assert.equal(photoUrl('/uploads/a.png'), 'https://api.example.org/uploads/a.png');
    assert.equal(photoUrl('https://res.cloudinary.com/x/a.png'), 'https://res.cloudinary.com/x/a.png');
    for (const v of [null, undefined, '']) assert.equal(photoUrl(v), '');
    setEnv('BACKEND_URL', undefined);
    assert.match(photoUrl('/uploads/a.png'), /^https:\/\/[^/]+\/uploads\/a\.png$/, 'never localhost by default');
});

// ── No email address in a picture address ────────────────────────────────────
const LEAK = 'https://api.dicebear.com/7.x/avataaars/svg?seed=anna@example.org';

test('a picture address with an email in it never leaves the server', async () => {
    for (const v of [LEAK, LEAK.replace('@', '%40')]) assert.equal(photoUrl(v), '', v);
    assert.equal(photoUrl('https://api.dicebear.com/7.x/avataaars/svg?seed=anna'), 'https://api.dicebear.com/7.x/avataaars/svg?seed=anna');

    const row = { id: 'X', participant_1: 'U1', participant_2: 'U2', poster_id: 'U1', provider_id: 'U2' };
    for (const k of ['avatar', 'p1_avatar', 'p2_avatar', 'poster_avatar', 'provider_avatar', 'customer_avatar', 'reviewer_avatar', 'sender_avatar']) row[k] = LEAK;
    // Like the database: only the picture columns the query asks for.
    const asked = (sql, k) => (k === 'avatar' ? /[\s.]avatar\s*(,|FROM)/ : new RegExp(`AS ${k}\\b`)).test(sql);
    pool.query = async sql => [[Object.fromEntries(Object.entries(row).filter(([k]) => !/avatar/.test(k) || asked(sql, k)))]];
    const { ownUser } = require('../services/privacy');
    const Admin = require('../services/AdminService');
    const all = {
        helpers: await Users.getProviders(), reviews: await Users.getProviderRatings('U2'), adminUsers: await Users.getAll(),
        tasks: await Tasks.listTasks({}, 'U9'), task: await Tasks.getTask('X', 'U1'),
        chats: await Messages.getConversations('U1'), messages: await Messages.getMessages('X', 'U1'),
        bookings: await Bookings.getBookingsByUser('U1'), adminBookings: await Bookings.getAllBookings(),
        blocks: await Admin.getMyBlocks('U1'), self: ownUser(row)
    };
    for (const [k, v] of Object.entries(all)) {
        assert.ok(JSON.stringify(v).length > 10, k + ' returned something');
        assert.doesNotMatch(JSON.stringify(v), /anna/, k);
    }
});

test('new accounts are created without a picture made from the email', async () => {
    const code = fs.readFileSync(path.join(__dirname, '../services/AuthService.js'), 'utf8');
    assert.doesNotMatch(code, /dicebear|seed=/);
    const exec = pool.execute, stored = [];
    pool.execute = async (sql, params) => { if (/INSERT INTO users/.test(sql)) stored.push([sql, params]); return [{}]; };
    pool.query = async s => (/WHERE email/.test(s) ? [[]] : [[{ id: 'U1', email: 'anna@example.org' }]]);
    try { await require('../services/AuthService').upsertSocialUser({ email: 'anna@example.org', name: 'Anna', avatar: null, provider: 'Google' }); }
    finally { pool.execute = exec; }
    assert.equal(stored.length, 1);
    assert.equal(stored[0][1].filter(p => String(p).includes('anna@')).length, 1, 'the email is stored once, as the email');
});

test('task list and task detail return loadable photos for poster and applicants', async () => {
    const task = { id: 'T1', poster_id: 'U1', poster_avatar: '/uploads/p.png', lat: null, lng: null };
    pool.query = async s => (/task_applications ta LEFT/.test(s) ? [[{ id: 1, provider_avatar: '/uploads/h.png' }]] : [[{ ...task }]]);
    assert.equal((await Tasks.listTasks({}, 'U2'))[0].poster_avatar, 'https://api.example.org/uploads/p.png');
    const d = await Tasks.getTask('T1', 'U1');
    assert.equal(d.task.poster_avatar, 'https://api.example.org/uploads/p.png');
    assert.equal(d.applications[0].provider_avatar, 'https://api.example.org/uploads/h.png');
});

test('chat list returns a loadable photo of the other person', async () => {
    pool.query = async () => [[{ id: 'C1', participant_1: 'U1', participant_2: 'U2', p1_avatar: '/uploads/1.png', p2_avatar: '/uploads/2.png' }]];
    const r = await Messages.getConversations('U1');
    const list = Array.isArray(r) ? r : r.conversations;
    assert.equal(list[0].other_avatar, 'https://api.example.org/uploads/2.png');
});

test('chat list tells an empty chat from one whose last message was deleted', async () => {
    let sql;
    const row = { participant_1: 'U1', participant_2: 'U2', last_message: null };
    pool.query = async s => { sql = s; return [[{ ...row, id: 'C1', has_messages: 1 }, { ...row, id: 'C2', has_messages: 0 }]]; };
    const { conversations } = await Messages.getConversations('U1');
    assert.deepEqual(conversations.map(c => c.has_messages), [true, false]);
    assert.match(sql, /EXISTS \(SELECT 1 FROM direct_messages dm2[\s\S]*dm2\.created_at > h\.hidden_at/, 'messages before a "delete chat" do not count');
});

test('booking list returns loadable photos of both sides', async () => {
    pool.query = async () => [[{ id: 'B1', is_seen: 0, customer_avatar: '/uploads/c.png', provider_avatar: null }]];
    const { bookings, newCount } = await Bookings.getBookingsByUser('U1');
    assert.deepEqual([bookings[0].customer_avatar, bookings[0].provider_avatar, newCount], ['https://api.example.org/uploads/c.png', '', 1]);
});

test('no service builds localhost links', () => {
    const dir = path.join(__dirname, '../services');
    for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
        const code = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
        assert.doesNotMatch(code, /localhost:3000/, f);
    }
});

test('address lookup identifies the app by its website, with no email address', async () => {
    let opts;
    https.get = (url, o, cb) => {
        opts = o;
        const res = new EventEmitter();
        setImmediate(() => { cb(res); res.emit('data', '[{"lat":"52.5","lon":"13.4"}]'); res.emit('end'); });
        return Object.assign(new EventEmitter(), { setTimeout() {}, destroy() {} });
    };
    assert.deepEqual(await Users.geocodeAddress({ city: 'Berlin' }), { lat: 52.5, lng: 13.4 });
    assert.match(opts.headers['User-Agent'], /^Helpado\/.*helpado\.de/);
    assert.ok(!opts.headers['User-Agent'].includes('@'));
});
