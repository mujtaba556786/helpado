/**
 * End-to-end: no private fields over real HTTP. Never point this at production.
 * Same setup as test/webauth.e2e.js (server on :3100, database helpado_authtest,
 * freshly started because of the auth rate limit):
 *   MYSQL_PORT=8889 node test/privacy.e2e.js
 */
const crypto = require('crypto');
const mysql  = require('mysql2/promise');
const { OWN_USER_FIELDS } = require('../services/privacy');

const BASE = 'http://localhost:3100/api';
const HELPER = 'privacy-helper@example.org', OTHER = 'privacy-other@example.org';
let pass = 0, fail = 0;
const check = (name, ok, detail) => { (ok ? pass++ : fail++); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '   <-- ' + JSON.stringify(detail)}`); };
const sameKeys = o => JSON.stringify(Object.keys(o).sort()) === JSON.stringify([...OWN_USER_FIELDS].sort());

async function api(method, path, token, body) {
    const res = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json',
        ...(token && { Authorization: 'Bearer ' + token }) }, body: body && JSON.stringify(body) });
    return { status: res.status, json: await res.json().catch(() => null) };
}

(async () => {
    const db = await mysql.createPool({ host: '127.0.0.1', port: Number(process.env.MYSQL_PORT || 8889),
        user: 'root', password: 'root', database: 'helpado_authtest' });
    const clean = async () => {
        await db.execute("DELETE FROM tasks WHERE title = 'Privacy e2e task'");
        await db.execute('DELETE FROM users WHERE email IN (?, ?)', [HELPER, OTHER]);
    };
    async function login(email) {
        const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
        await db.execute('DELETE FROM magic_link_tokens WHERE email = ?', [email]);
        await db.execute('INSERT INTO magic_link_tokens (token_hash, code_hash, email, expires_at) VALUES (?, ?, ?, ?)',
            [crypto.randomBytes(32).toString('hex'), crypto.createHash('sha256').update(code).digest('hex'), email, new Date(Date.now() + 600000)]);
        return (await api('POST', '/auth/verify-otp', null, { email, code })).json;
    }
    try {
        await clean();
        const helper = await login(HELPER), other = await login(OTHER);
        check('login returns tokens and only the allowed user fields', helper.accessToken && helper.refreshToken && sameKeys(helper.user), Object.keys(helper.user));

        const id = helper.user.id, A = helper.accessToken, B = other.accessToken;
        let r = await api('PUT', '/users/' + id, A, { phone: '+49 151 9876543', serviceCategories: ['Cleaning'],
            street_name: 'Testweg', street_number: '7', city: 'Berlin', country: 'Germany', pincode: '10115', lat: 52.51234, lng: 13.38765 });
        check('saving the profile still works', r.status === 200, r);

        r = await api('GET', '/auth/me', A);
        check('/auth/me returns only the allowed fields', r.status === 200 && sameKeys(r.json.user), Object.keys(r.json.user || {}));
        check('...with your own phone, address and exact location', r.json.user.phone === '+49 151 9876543' && r.json.user.street_name === 'Testweg'
            && Math.abs(r.json.user.lat - 52.51234) < 0.001 && r.json.user.lat !== 52.51, r.json.user);

        for (const [who, t] of [['without a login', null], ['signed in as someone else', B]]) {
            r = await api('GET', '/providers', t);
            const p = r.json.providers.find(x => x.id === id);
            check(`helper list ${who}: helper is listed at an approximate place`, p && p.lat === 52.51 && p.lng === 13.39, p);
            check(`...with no phone, address or booking value for anyone`, !r.json.providers.some(x => 'phone' in x || 'street_name' in x || 'pincode' in x || 'monthly_booking_value' in x)
                && !JSON.stringify(r.json).includes('9876543'), Object.keys(p || {}));
        }
        r = await api('GET', '/providers?category=Cleaning');
        check('a new helper has no rating', r.json.providers.find(x => x.id === id)?.rating === 0, r.json.providers.find(x => x.id === id));
        const [[stored]] = await db.query('SELECT rating FROM users WHERE id = ?', [id]);
        check('...and none is stored either (the column no longer starts at 5)', stored.rating === null, stored);
        const [[wrong]] = await db.query("SELECT COUNT(*) AS n FROM users u WHERE u.rating IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ratings x WHERE x.provider_id = u.id AND x.status != 'rejected')");
        check('starting the server cleared ratings without a review', Number(wrong.n) === 0, wrong);
        check('category filter still finds the helper', r.json.providers.some(x => x.id === id), r.json.providers.length);

        r = await api('POST', '/tasks', A, { title: 'Privacy e2e task', description: 'Test task', category: 'Cleaning', location: 'Berlin', lat: 52.51234, lng: 13.38765 });
        check('posting a task works', r.status === 200, r);
        const T = r.json.taskId;
        const find = async t => [(await api('GET', '/tasks', t)).json.tasks.find(x => x.id === T), (await api('GET', '/tasks/' + T, t)).json.task];
        const mine = await find(A), theirs = await find(B);
        const [[row]] = await db.query('SELECT ROUND(lat, 4) AS lat, ROUND(lng, 4) AS lng FROM tasks WHERE id = ?', [T]);
        check('the stored task position is already rounded to about 1 km', Number(row.lat) === 52.51 && Number(row.lng) === 13.39, row);
        check('the poster sees that same place (list and detail)', mine.every(t => t && Math.abs(t.lat - 52.51) < 0.0001), mine);
        check('everyone else sees it rounded (list and detail)', theirs.every(t => t && t.lat === 52.51 && t.lng === 13.39), theirs);
    } finally { await clean(); await db.end(); }
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
