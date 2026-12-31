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

async function saveProfile(row, body) {
    const real = { query: pool.query, execute: pool.execute, geo: Users.geocodeAddress };
    const seen = { sql: '', params: [], geocoded: [] };
    const db = { ...row };
    pool.query = async () => [[{ ...db }]];
    pool.execute = async (sql, params) => {
        if (!seen.sql) { seen.sql = sql; seen.params = params; }
        [...sql.matchAll(/(\w+) = \?/g)].forEach((m, i) => { db[m[1]] = params[i]; });
        return [{}];
    };
    Users.geocodeAddress = async (a) => { seen.geocoded.push(a.city); return null; };
    try { await Users.updateUser('U1', body); }
    finally { pool.query = real.query; pool.execute = real.execute; Users.geocodeAddress = real.geo; }
    return { ...seen, db };
}
const HOME = { street_name: 'Weg', street_number: '1', city: 'Berlin', state: 'BE', country: 'DE', pincode: '10115', lat: 52.5, lng: 13.4 };

test('moving house drops the old map position and looks up the new one', async () => {
    const r = await saveProfile(HOME, { ...HOME, lat: undefined, lng: undefined, city: 'Bonn', pincode: '53111' });
    assert.equal(r.db.lat, null);
    assert.equal(r.db.lng, null);
    assert.deepEqual(r.geocoded, ['Bonn']);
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
