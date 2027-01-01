/**
 * Test-account rules, stats exclusion, erase confirmation and the admin user
 * list columns — the parts that need no database.
 *   node --test backend/test/users.test.js
 * The database side (migration, audit rows, erase) is in test/admin.e2e.js.
 */
process.env.DB_HOST = process.env.DB_HOST || 'unused';
process.env.DB_USER = process.env.DB_USER || 'unused';
process.env.DB_PASSWORD = process.env.DB_PASSWORD || 'unused';
process.env.DB_NAME = process.env.DB_NAME || 'unused';

const { test } = require('node:test');
const fs     = require('node:fs');
const path   = require('node:path');
const assert = require('node:assert/strict');
const T = require('../services/TestAccountService');
const { confirmEmailMatches } = require('../services/ModerationService');
const { ADMIN_LIST_COLUMNS } = require('../services/UserService');
const Audit = require('../services/AuditService');

test('built-in rules cover Test Tom, Test Ayşe, QA Helper Anna, the demo account and .invalid', () => {
    const m = T.matchSql({ env: {} });
    for (const n of ['Test Tom', 'Test Ayşe', 'QA Helper Anna']) assert.ok(m.params.includes(n), n);
    assert.ok(m.params.includes('demo@helphub.app'));
    assert.ok(m.params.includes('%@%.invalid'));
    assert.match(m.where, /^\(.*\)$/);
});

test('env patterns: * becomes %, LIKE wildcards in the address are escaped', () => {
    assert.equal(T.globToLike('Someone+*@Gmail.com'), 'someone+%@gmail.com');
    assert.equal(T.globToLike('a_b%c@x.de'), 'a\\_b\\%c@x.de');
    const m = T.matchSql({ env: { TEST_ACCOUNT_EMAILS: 'someone+*@gmail.com, qa@example.org' }, includeBuiltins: false });
    assert.deepEqual(m.params, ['someone+%@gmail.com', 'qa@example.org']);
    assert.ok(!m.params.includes('Test Tom'), 'built-ins only on first migration');
});

test('no rules → matches nothing (never "mark everyone")', () => {
    assert.equal(T.matchSql({ env: {}, includeBuiltins: false }).where, '0');
});

test('stats exclusion fragment', () => {
    assert.equal(T.excludeTestUsers('customer_id', true), '');
    assert.match(T.excludeTestUsers('customer_id', false), /customer_id NOT IN \(SELECT id FROM users WHERE is_test = 1\)/);
});

test('erase confirmation must match the email exactly (case/space-insensitive), never empty', () => {
    assert.equal(confirmEmailMatches('Anna@Example.org', ' anna@example.org '), true);
    assert.equal(confirmEmailMatches('anna@example.org', 'anna@example.com'), false);
    assert.equal(confirmEmailMatches('anna@example.org', ''), false);
    assert.equal(confirmEmailMatches('', ''), false);
    assert.equal(confirmEmailMatches('anna@example.org', 'DELETE'), false, 'the old "type DELETE" no longer works');
});

test('admin user list never selects the password column', () => {
    assert.ok(!ADMIN_LIST_COLUMNS.includes('password'));
    assert.ok(ADMIN_LIST_COLUMNS.includes('is_test'));
});

test('audit log refuses unknown actions', async () => {
    await assert.rejects(() => Audit.log({}, 'user.teleported', 'U1'), /unknown audit action/);
    assert.ok(Audit.ACTIONS.has('user.erased'));
});

// ── The stored map position follows the address ─────────────────────────────

const Users = require('../services/UserService');
const pool  = require('../db/pool');

async function saveProfile(row, body, find = () => null) {
    const real = { query: pool.query, execute: pool.execute, geo: Users.geocodeAddress };
    const seen = { sql: '', params: [], geocoded: [] };
    const db = { ...row };
    pool.query = async () => [[{ ...db }]];
    pool.execute = async (sql, params) => {
        if (!seen.sql) { seen.sql = sql; seen.params = params; }
        [...sql.matchAll(/(\w+) = \?/g)].forEach((m, i) => { db[m[1]] = params[i]; });
        return [{}];
    };
    Users.geocodeAddress = async (a) => { seen.geocoded.push(a.city); return find(a); };
    try { seen.result = await Users.updateUser('U1', body); }
    finally { pool.query = real.query; pool.execute = real.execute; Users.geocodeAddress = real.geo; }
    return { ...seen, db };
}
const HOME = { street_name: 'Weg', street_number: '1', city: 'Berlin', state: 'BE', country: 'DE', pincode: '10115', lat: 52.5, lng: 13.4 };

test('moving house drops the old map position and looks up the new one', async () => {
    const r = await saveProfile(HOME, { ...HOME, lat: undefined, lng: undefined, city: 'Bonn', pincode: '53111' });
    assert.equal(r.db.lat, null);
    assert.equal(r.db.lng, null);
    assert.deepEqual(r.geocoded, ['Bonn', 'Bonn'], 'the full address, then the city alone');
    assert.deepEqual(r.result, { position: null }, 'the caller learns that nothing was found');
});

test('removing the address removes the position too, and a country alone is not looked up', async () => {
    const r = await saveProfile(HOME, { street_name: '', street_number: '', city: '', state: '', country: 'DE', pincode: '' });
    assert.equal(r.db.city, null);
    assert.equal(r.db.lat, null);
    assert.deepEqual(r.geocoded, []);
});

test('saving an unchanged address, or no address, keeps the position', async () => {
    for (const body of [{ name: 'Ada', ...HOME, lat: undefined, lng: undefined }, { name: 'Ada' }]) {
        const r = await saveProfile(HOME, body);
        assert.equal(r.db.lat, 52.5);
        assert.deepEqual(r.geocoded, []);
    }
});

test('a profile can be saved without a postcode; a wrong one is still refused', () => {
    const { updateUser } = require('../middleware/schemas');
    for (const pincode of ['', '   ', '10178', 'SW1A 1AA']) assert.ok(updateUser.safeParse({ name: 'Jo', pincode }).success, JSON.stringify(pincode));
    for (const pincode of ['1', '10178!', '12345678901']) assert.ok(!updateUser.safeParse({ name: 'Jo', pincode }).success, pincode);
});

test('a street nobody knows does not hide a helper whose city is right', async () => {
    const r = await saveProfile({ ...HOME, lat: null, lng: null }, { ...HOME, lat: undefined, lng: undefined },
        a => (a.street_name ? null : { lat: 50.7, lng: 7.1 }));
    assert.deepEqual(r.result, { position: { lat: 50.7, lng: 7.1 } });
    assert.equal(r.db.lat, 50.7);
    assert.equal(r.db.street_name, 'Weg', 'the address stays as typed');
});

test('a save that leaves the address alone reports the position we have, or nothing', async () => {
    assert.deepEqual((await saveProfile(HOME, { ...HOME, lat: undefined, lng: undefined })).result, { position: { lat: 52.5, lng: 13.4 } });
    assert.deepEqual((await saveProfile(HOME, { name: 'Ada' })).result, {});
});

test('ids: unique within one millisecond, and short enough for the column', () => {
    const newId = require('../services/newId');
    const ids = Array.from({ length: 5000 }, () => newId('CONV'));
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(ids.every(i => /^CONV\d{13}[0-9a-f]{8}$/.test(i)));
    for (const f of ['AuthService', 'BookingService', 'TaskService', 'MessageService']) {
        assert.doesNotMatch(fs.readFileSync(path.join(__dirname, `../services/${f}.js`), 'utf8'), /'[A-Z]+' \+ Date\.now\(\)/, f);
    }
});

// ── Reviews ─────────────────────────────────────────────────────────────────

async function withDb(answer, fn) {
    const real = { query: pool.query, execute: pool.execute }, writes = [];
    pool.query = async (sql, p) => [answer(sql, p) || []];
    pool.execute = async (sql, p) => { writes.push([sql, p]); return [{}]; };
    try { return await fn(writes); } finally { Object.assign(pool, real); }
}

test('a review can be changed, but one the team removed does not come back', async () => {
    const run = status => withDb(
        s => (/FROM bookings/.test(s) ? [{ id: 'B1' }] : /SELECT id, status FROM ratings/.test(s) ? [{ id: 1, status }] : [{ avg: 4 }]),
        async writes => { await Users.createRating({ provider_id: 'P', user_id: 'U', stars: 4 }); return writes; });
    assert.match((await run('approved'))[0][0], /UPDATE ratings/);
    await assert.rejects(() => run('rejected'), e => e.status === 403 && e.code === 'review_removed');
});

test('bookings carry my own review of the helper, never for the helper\'s side', async () => {
    const Bookings = require('../services/BookingService');
    const rows = [{ id: 'B1', customer_id: 'U', provider_id: 'P' }, { id: 'B2', customer_id: 'U', provider_id: 'Q' }, { id: 'B3', customer_id: 'P', provider_id: 'U' }];
    const { bookings } = await withDb((s, p) => {
        if (/FROM ratings/.test(s)) { assert.deepEqual(p, ['U']); return [{ provider_id: 'P', stars: 4, comment: 'ok', status: 'pending' }]; }
        return rows;
    }, () => Bookings.getBookingsByUser('U'));
    assert.deepEqual(bookings.map(b => b.my_review), [{ stars: 4, comment: 'ok', status: 'pending' }, null, null]);
});

// ── Applying to a task ──────────────────────────────────────────────────────

test('applying: refused with a reason for own, taken, finished, missing and repeated', async () => {
    const Tasks = require('../services/TaskService');
    const apply = (task, dup) => withDb(
        s => (/SELECT poster_id, status FROM tasks/.test(s) ? (task ? [task] : []) : /SELECT id FROM task_applications/.test(s) ? (dup ? [{ id: 1 }] : [])
            : /SELECT poster_id, title/.test(s) ? [{ poster_id: 'P', title: 'T' }] : []),
        async writes => { await Tasks.applyToTask('T1', 'U', null); return writes; });
    const refused = async (code, ...a) => assert.rejects(() => apply(...a), e => e.code === code && e.statusCode < 500, code);
    await refused('task_own', { poster_id: 'U', status: 'open' });
    for (const status of ['assigned', 'completed', 'cancelled']) await refused('task_not_open', { poster_id: 'P', status });
    await refused('task_missing', null);
    await refused('task_applied', { poster_id: 'P', status: 'open' }, true);
    assert.match((await apply({ poster_id: 'P', status: 'open' }))[0][0], /INSERT INTO task_applications/);
});
