/**
 * What the API may reveal about a person. The helper list is public, so a
 * phone number or an exact home coordinate in it is readable by anyone.
 * The pool is stubbed; the same rules over real HTTP and MySQL are in
 * test/privacy.e2e.js.
 *   node --test backend/test/privacy.test.js
 */
for (const k of ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME']) process.env[k] = process.env[k] || 'unused';

const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const jwt    = require('jsonwebtoken');
const pool   = require('../db/pool');
const { JWT_SECRET } = require('../config/secrets');
const { ownUser, OWN_USER_FIELDS, approxCoord, taskForViewer } = require('../services/privacy');
const Users  = require('../services/UserService');
const Tasks  = require('../services/TaskService');
const auth   = require('../controllers/authController');

const realQuery = pool.query;
afterEach(() => { pool.query = realQuery; });

const ROW = {
    id: 'U1', name: 'Ada', email: 'ada@example.org', role: 'Customer', status: 'Active', avatar: '', onboarded: 1,
    bio: '', rating: 4.5, rate: 20, phone: '+49 151 000', languages: 'DE', years: 2, availability: 'weekdays', accepts_bookings: 1,
    service_categories: 'Cleaning', street_name: 'Weg', street_number: '1', city: 'Berlin', state: 'BE',
    country: 'DE', pincode: '10115', lat: 52.52345, lng: 13.41234, terms_accepted_at: null, terms_version: '1.0',
    subscription_plan: 'free', password: 'hash', risk_score: 9, trust_score: 3, trust_level: 'new_user',
    is_test: 1, monthly_booking_value: '120.00', featured_until: null, some_future_column: 'secret'
};
const PRIVATE = ['password', 'risk_score', 'trust_score', 'trust_level', 'is_test', 'monthly_booking_value', 'some_future_column'];

test('own record: exactly the allowlist, so internal and future columns never leave', () => {
    const u = ownUser(ROW);
    assert.deepEqual(Object.keys(u).sort(), [...OWN_USER_FIELDS, 'name_missing'].sort());
    for (const f of PRIVATE) assert.ok(!(f in u), f);
    assert.equal(u.phone, ROW.phone);
    assert.equal(u.lat, ROW.lat, 'your own location stays exact');
    assert.equal(u.terms_accepted_at, null, 'null is kept: the terms dialog depends on it');
});

test('GET /auth/me goes through the allowlist', async () => {
    pool.query = async () => [[ROW]];
    let body;
    await auth.getMe(
        { headers: { authorization: 'Bearer ' + jwt.sign({ userId: 'U1' }, JWT_SECRET) } },
        { set() {}, json(b) { body = b; } });
    assert.equal(body.success, true);
    assert.deepEqual(Object.keys(body.user).sort(), [...OWN_USER_FIELDS, 'name_missing'].sort());
});

test('approxCoord: two decimals; missing stays null and never becomes 0', () => {
    assert.equal(approxCoord(52.52345), 52.52);
    assert.equal(approxCoord('13.41734'), 13.42);
    assert.equal(approxCoord(-0.1278), -0.13);
    for (const v of [null, undefined, '', 'x']) assert.equal(approxCoord(v), null);
});

test('public helper list: no phone, no booking value, approximate coordinates, exact set of fields', async () => {
    let sql;
    pool.query = async s => { sql = s; return [[{ ...ROW, completed_jobs: 1, review_count: 2 }]]; };
    const [p] = await Users.getProviders();
    assert.deepEqual(Object.keys(p).sort(), [
        'accepts_bookings', 'availability', 'bio', 'city', 'completed_jobs', 'created_at', 'currency', 'featured_category',
        'featured_until', 'id', 'languages', 'lat', 'lng', 'name', 'photo', 'rate', 'rating', 'review_count',
        'serviceType', 'service_categories', 'subscription_plan', 'years']);
    assert.equal(p.lat, 52.52);
    assert.equal(p.lng, 13.41);
    assert.ok(!JSON.stringify(p).includes(ROW.phone));
    assert.doesNotMatch(sql, /\bphone\b|monthly_booking_value/);
});

test('a helper without coordinates stays null (the map skips them)', async () => {
    pool.query = async () => [[{ ...ROW, lat: null, lng: null }]];
    const [p] = await Users.getProviders();
    assert.equal(p.lat, null);
    assert.equal(p.lng, null);
});

test('tasks: exact location for the poster only', async () => {
    const task = { id: 'T1', poster_id: 'U1', title: 'x', lat: 52.52345, lng: 13.41234, poster_avatar: '' };
    assert.equal(taskForViewer(task, 'U1').lat, 52.52345);
    for (const v of ['U2', undefined, null, '']) assert.equal(taskForViewer(task, v).lat, 52.52, String(v));

    pool.query = async () => [[{ ...task }, { ...task, id: 'T2', poster_id: 'U2' }]];
    const list = await Tasks.listTasks({}, 'U1');
    assert.deepEqual(list.map(t => t.lat), [52.52345, 52.52]);

    pool.query = async s => (/task_applications ta LEFT/.test(s) ? [[]] : [[{ ...task }]]);
    assert.equal((await Tasks.getTask('T1', 'U1')).task.lng, 13.41234);
    assert.equal((await Tasks.getTask('T1', 'U2')).task.lng, 13.41);
});

test('a new task is stored with a position rounded to about 1 km, and no position stays empty', async () => {
    const realExec = pool.execute;
    const stored = [];
    pool.query = async s => (/recentCount/.test(s) ? [[{ recentCount: 0 }]] : [[]]);
    pool.execute = async (s, p) => { stored.push(p.slice(-2)); return [{}]; };
    try {
        const base = { poster_id: 'U1', title: 'Help', category: 'Cleaning' };
        await Tasks.createTask({ ...base, lat: 52.52345, lng: 13.41734 });
        await Tasks.createTask(base);
        await Tasks.createTask({ ...base, lat: 0, lng: 0 }); // JSON null reaches here as 0
        assert.deepEqual(stored, [[52.52, 13.42], [null, null], [null, null]]);
    } finally { pool.execute = realExec; }
});

test('a helper nobody has reviewed has no rating, even if the database says 5', async () => {
    pool.query = async () => [[{ ...ROW, rating: 5, review_count: 0 }, { ...ROW, rating: 4.5, review_count: 2 }]];
    assert.deepEqual((await Users.getProviders()).map(p => p.rating), [0, 4.5]);
});

test('no table definition gives new accounts a rating', () => {
    const fs = require('fs'), path = require('path');
    for (const f of ['../server.js', '../database.sql']) {
        assert.doesNotMatch(fs.readFileSync(path.join(__dirname, f), 'utf8'), /rating\s+FLOAT\s+DEFAULT\s+[1-9]/i, f);
    }
});

test('applicants and their messages are for the poster; a helper sees only their own application', async () => {
    const apps = [{ id: 'A1', provider_id: 'U2', message: 'mine' }, { id: 'A2', provider_id: 'U3', message: 'other' }];
    pool.query = async s => (/task_applications ta LEFT/.test(s) ? [apps.map(a => ({ ...a }))] : [[{ id: 'T1', poster_id: 'U1' }]]);
    const ids = async v => (await Tasks.getTask('T1', v)).applications.map(a => a.id);
    assert.deepEqual(await ids('U1'), ['A1', 'A2']);
    assert.deepEqual(await ids('U2'), ['A1']);
    for (const v of ['U9', undefined, null, '']) assert.deepEqual(await ids(v), [], String(v));
});

test('"assigned=me" lists the viewer\'s own assignments, whatever else is asked', async () => {
    let sql, params;
    pool.query = async (s, p) => { if (/FROM tasks t/.test(s)) { sql = s; params = p; } return [[]]; };
    await Tasks.listTasks({ assigned: 'me' }, 'U2');
    assert.match(sql, /AND t\.assigned_provider_id = \?/);
    assert.equal(params[0], 'U2');
    await Tasks.listTasks({ assigned: 'U3' }, 'U2');
    assert.ok(!params.includes('U3'), 'another person cannot be asked for');
});

test('the own record says when the name is still the start of the email', () => {
    const missing = (name, email = 'anna.k@example.org') => ownUser({ id: 'U1', name, email }).name_missing;
    for (const n of ['anna.k', ' anna.k ', '', null, undefined]) assert.equal(missing(n), true, String(n));
    for (const n of ['Anna K.', 'Anna.k', 'anna']) assert.equal(missing(n), false, n);
});
