/**
 * End-to-end: who can be booked, who may answer, and which tasks are public, on
 * a REAL server and a throwaway database. Never point this at production.
 * Same setup as test/admin.e2e.js:  MYSQL_PORT=8889 node test/phase1.e2e.js
 */
const jwt   = require('jsonwebtoken');
const mysql = require('mysql2/promise');
const { berlinNow } = require('../services/bookingRules');
const BASE = 'http://localhost:3100/api';
let pass = 0, fail = 0;
const check = (name, ok, detail) => { (ok ? pass++ : fail++); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '   <-- ' + JSON.stringify(detail)}`); };
const day = n => berlinNow(new Date(Date.now() + n * 86400000)).day;
const nextWeekday = want => { for (let n = 1; n < 9; n++) if (new Date(day(n) + 'T12:00:00Z').getUTCDay() === want) return day(n); };

(async () => {
    const db = await mysql.createPool({ host: '127.0.0.1', port: Number(process.env.MYSQL_PORT || 8889),
        user: 'root', password: 'root', database: 'helpado_authtest', dateStrings: true });
    const clean = async () => {
        await db.query("DELETE FROM bookings WHERE customer_id LIKE 'P1\\_%'");
        await db.query("DELETE FROM tasks WHERE id LIKE 'P1\\_%'");
        await db.query("DELETE FROM notifications WHERE user_id LIKE 'P1\\_%'");
        await db.query("DELETE FROM users WHERE id LIKE 'P1\\_%'");
    };
    await clean();
    for (const id of ['P1_CUST', 'P1_HELPER', 'P1_OTHER'])
        await db.query("INSERT INTO users (id, name, email, status, service_categories, availability, lat, lng, terms_accepted_at) VALUES (?, ?, ?, 'Active', ?, ?, 52.7, 13.1, NOW())",
            [id, id, id + '@example.org', id === 'P1_HELPER' ? 'Cleaning' : null, id === 'P1_HELPER' ? 'weekdays,morning' : null]);
    const call = async (who, method, path, body) => {
        const r = await fetch(BASE + path, { method, body: body && JSON.stringify(body), headers: { 'Content-Type': 'application/json',
            ...(who ? { Authorization: 'Bearer ' + jwt.sign({ userId: who }, 'test-jwt-secret-local', { expiresIn: '5m' }) } : {}) } });
        return { status: r.status, ...(await r.json()) };
    };
    const book = (date, time, extra) => call('P1_CUST', 'POST', '/bookings', { provider_id: 'P1_HELPER', service: 'Cleaning', scheduled_date: date, scheduled_time: time, ...extra });
    const MON = nextWeekday(1), SAT = nextWeekday(6);
    const count = async () => (await db.query("SELECT COUNT(*) n FROM bookings WHERE customer_id = 'P1_CUST'"))[0][0].n;

    // ── Booking ──
    let r = await book(MON, '09:00');
    check('available: the booking is made', r.success && r.bookingId, r);
    const FIRST = r.bookingId;
    r = await book(MON, '20:00');
    check('outside the hours: refused with a reason', r.status === 409 && r.code === 'outside_hours', r);
    r = await book(SAT, '');
    check('wrong day without a time: refused', r.status === 409 && r.code === 'outside_hours', r);
    r = await book(day(-1), '09:00');
    check('yesterday: refused', r.status === 409 && r.code === 'in_past', r);
    r = await book(MON, "9:00'; DROP TABLE bookings; --");
    check('a time that is no time: refused', r.status === 400, r);
    r = await call('P1_CUST', 'POST', '/bookings', { provider_id: 'P1_NOBODY', scheduled_date: MON });
    check('unknown helper: refused', r.status === 404 && r.code === 'helper_missing', r);
    r = await call('P1_OTHER', 'POST', '/bookings', { customer_id: 'P1_CUST', provider_id: 'P1_HELPER', scheduled_date: MON });
    check('nobody books in another person\'s name', r.status === 403 || (await count()) === 1, r);

    r = await call('P1_HELPER', 'PUT', '/users/P1_HELPER', { accepts_bookings: false });
    check('the helper can pause', r.success, r);
    const listed = async () => (await call(null, 'GET', '/providers')).providers.find(p => p.id === 'P1_HELPER');
    check('the public list says so', (await listed()).accepts_bookings === false, await listed());
    check('the helper sees their own setting after a reload', (await call('P1_HELPER', 'GET', '/auth/me')).user.accepts_bookings === 0);
    r = await book(MON, '10:00');
    check('paused while the form was open: refused', r.status === 409 && r.code === 'helper_paused' && /not taking bookings/.test(r.error), r);
    check('nothing was stored for any refused booking', (await count()) === 1, await count());
    r = await call('P1_CUST', 'PUT', '/users/P1_HELPER', { accepts_bookings: true });
    check('nobody else can change the switch', r.status === 403 && (await listed()).accepts_bookings === false, r);
    r = await call('P1_HELPER', 'PUT', '/users/P1_HELPER', { accepts_bookings: 'yes' });
    check('the switch takes only true or false', r.status === 400, r);
    await call('P1_HELPER', 'PUT', '/users/P1_HELPER', { accepts_bookings: true });

    // ── Answering ──
    const answer = (who, id, status) => call(who, 'PUT', `/bookings/${id}/status`, { status });
    r = await answer('P1_CUST', FIRST, 'confirmed');
    check('a customer cannot confirm their own booking', r.status === 403 && r.code === 'helper_only', r);
    r = await answer('P1_CUST', FIRST, 'completed');
    check('nor complete one that was never confirmed', r.status === 409, r);
    r = await answer('P1_OTHER', FIRST, 'confirmed');
    check('a stranger cannot either', r.status === 403, r);
    r = await answer('P1_HELPER', FIRST, 'confirmed');
    check('the helper can', r.success, r);
    r = await answer('P1_HELPER', FIRST, 'declined');
    check('an answered booking cannot be answered again', r.status === 409 && r.code === 'not_pending', r);
    r = await answer('P1_CUST', FIRST, 'cancelled');
    check('the customer can still cancel', r.success, r);
    r = await answer('P1_CUST', FIRST, 'cancelled');
    check('but only once', r.status === 409 && r.code === 'booking_closed', r);
    const [told] = await db.query("SELECT user_id, message FROM notifications WHERE type = 'booking_cancelled' AND booking_id = ? ORDER BY user_id", [FIRST]);
    check('both are told, once; the helper reads which day', told.length === 2 && told[1].user_id === 'P1_HELPER' && told[1].message.includes(`on ${MON} at 09:00`), told);
    const status = async id => (await db.query('SELECT status FROM bookings WHERE id = ?', [id]))[0][0].status;
    for (const [id, n, time, st] of [['P1_RUN', 0, '00:00', 'confirmed'], ['P1_AHEAD', 3, '09:00', 'confirmed'], ['P1_DONE', 3, '09:00', 'completed']])
        await db.query("INSERT INTO bookings (id, customer_id, provider_id, service, scheduled_date, scheduled_time, status) VALUES (?, 'P1_CUST', 'P1_HELPER', 'Cleaning', ?, ?, ?)", [id, day(n), time, st]);
    r = await answer('P1_CUST', 'P1_RUN', 'cancelled');
    check('too late once it has started', r.status === 409 && r.code === 'booking_started' && (await status('P1_RUN')) === 'confirmed', r);
    r = await answer('P1_CUST', 'P1_DONE', 'cancelled');
    check('a completed booking stays completed', r.status === 409 && r.code === 'booking_closed' && (await status('P1_DONE')) === 'completed', r);
    r = await answer('P1_HELPER', 'P1_AHEAD', 'cancelled');
    check('the helper cannot cancel in the customer\'s name', r.status === 403 && r.code === 'customer_only' && (await status('P1_AHEAD')) === 'confirmed', r);
    r = await answer('P1_OTHER', 'P1_AHEAD', 'cancelled');
    check('nor can a stranger', r.status === 403, r);
    await db.query("INSERT INTO bookings (id, customer_id, provider_id, service, scheduled_date, scheduled_time) VALUES ('P1_OLD', 'P1_CUST', 'P1_HELPER', 'Cleaning', ?, '09:00')", [day(-1)]);
    r = await answer('P1_HELPER', 'P1_OLD', 'confirmed');
    check('an expired request cannot be accepted', r.status === 409 && r.code === 'booking_expired', r);

    // ── Tasks ──
    const home0 = (await call('P1_OTHER', 'GET', '/home/activity')).requests;
    for (const [id, n, helper] of [['P1_OLD', -1, null], ['P1_TODAY', 0, null], ['P1_NODATE', null, null], ['P1_MINE', -1, 'P1_HELPER']])
        await db.query("INSERT INTO tasks (id, poster_id, title, category, task_date, status, assigned_provider_id) VALUES (?, 'P1_CUST', ?, 'Moving', ?, ?, ?)",
            [id, id, n === null ? null : day(n), helper ? 'assigned' : 'open', helper]);
    const tasks = async (who, q) => (await call(who, 'GET', '/tasks?' + q)).tasks.map(t => t.id).filter(id => /^P1_/.test(id)).sort().join();
    check('Browse: overdue is gone, today and undated stay', (await tasks('P1_OTHER', 'status=open')) === 'P1_NODATE,P1_TODAY', await tasks('P1_OTHER', 'status=open'));
    check('My tasks: the owner sees all of them', (await tasks('P1_CUST', 'poster_id=P1_CUST')) === 'P1_MINE,P1_NODATE,P1_OLD,P1_TODAY', await tasks('P1_CUST', 'poster_id=P1_CUST'));
    check('asking for somebody else\'s list does not reveal them', (await tasks('P1_OTHER', 'poster_id=P1_CUST')) === 'P1_NODATE,P1_TODAY', await tasks('P1_OTHER', 'poster_id=P1_CUST'));
    check('the helper it was given to keeps it', (await tasks('P1_HELPER', '')) === 'P1_MINE,P1_NODATE,P1_TODAY', await tasks('P1_HELPER', ''));
    const home = (await call('P1_OTHER', 'GET', '/home/activity')).requests;
    check('the home counter leaves overdue ones out', home === home0 + 2, { home0, home });

    // ── Another day for a task ──
    const move = (who, id, task_date) => call(who, 'PUT', `/tasks/${id}/date`, { task_date });
    const dateOf = async id => (await db.query('SELECT task_date FROM tasks WHERE id = ?', [id]))[0][0].task_date;
    r = await move('P1_OTHER', 'P1_OLD', day(5));
    check('only its owner can move a task', r.status === 403 && (await dateOf('P1_OLD')) === day(-1), r);
    r = await move(null, 'P1_OLD', day(5));
    check('and only signed in', r.status === 401, r);
    r = await move('P1_CUST', 'P1_OLD', day(-1));
    check('not to a day that has passed', r.status === 409 && r.code === 'in_past', r);
    for (const bad of ['2026-02-31', 'tomorrow', '', null]) {
        r = await move('P1_CUST', 'P1_OLD', bad);
        check(`"${bad}" is not a day`, r.status === 400, r);
    }
    r = await move('P1_CUST', 'P1_OLD', day(5));
    check('an overdue task gets a new day', r.success && (await dateOf('P1_OLD')) === day(5), r);
    check('and helpers can find it again', (await tasks('P1_OTHER', 'status=open')) === 'P1_NODATE,P1_OLD,P1_TODAY', await tasks('P1_OTHER', 'status=open'));
    r = await move('P1_CUST', 'P1_OLD', day(0));
    check('today is fine', r.success, r);
    r = await move('P1_CUST', 'P1_MINE', day(6));
    const [news] = await db.query("SELECT user_id, message FROM notifications WHERE type = 'task_date_changed' AND user_id LIKE 'P1\\_%'");
    check('the helper it was given to is told, nobody else', r.success && news.length === 1 && news[0].user_id === 'P1_HELPER' && news[0].message.includes(day(6)), news);
    await db.query("UPDATE tasks SET status = 'completed' WHERE id = 'P1_MINE'");
    r = await move('P1_CUST', 'P1_MINE', day(7));
    check('a finished task stays as it is', r.status === 409 && r.code === 'task_closed' && (await dateOf('P1_MINE')) === day(6), r);

    if (!process.env.KEEP) await clean();
    await db.end();
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
