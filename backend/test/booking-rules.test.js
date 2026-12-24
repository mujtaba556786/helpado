/**
 * When a booking is possible and when it is over, without a database.
 *   node --test test/booking-rules.test.js
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { berlinNow, toDay, toTime, hasStarted, fitsHours } = require('../services/bookingRules');

const NOW = { day: '2026-12-24', time: '14:09' };

test('the clock is German time, winter and summer, whatever the server runs in', () => {
    assert.deepEqual(berlinNow(new Date('2026-12-24T13:09:00Z')), { day: '2026-12-24', time: '14:09' });
    assert.deepEqual(berlinNow(new Date('2026-07-01T12:09:00Z')), { day: '2026-07-01', time: '14:09' });
    assert.deepEqual(berlinNow(new Date('2026-12-24T23:30:00Z')), { day: '2026-12-25', time: '00:30' }, 'already tomorrow in Germany');
});

test('a booking has started: future, just passed, no time, no day', () => {
    assert.equal(hasStarted('2026-12-24', '13:56', NOW), true, 'the reported case');
    assert.equal(hasStarted('2026-12-24', '14:09', NOW), true, 'this very minute');
    assert.equal(hasStarted('2026-12-24', '14:10', NOW), false);
    assert.equal(hasStarted('2026-12-24', '8:00', NOW), true, 'an hour without a leading zero');
    assert.equal(hasStarted('2026-12-24', null, NOW), false, 'no time: the whole day counts');
    assert.equal(hasStarted('2026-12-23', '', NOW), true, 'no time: over when its day ends');
    assert.equal(hasStarted('2027-01-01', '00:10', NOW), false, 'next year');
    assert.equal(hasStarted(null, '10:00', NOW), false, 'no day set');
});

test('days and times are read from what the database and the app send', () => {
    assert.equal(toDay(new Date(2026, 11, 24)), '2026-12-24', 'DATE column: local midnight');
    assert.equal(toDay('2026-12-24T00:00:00.000Z'), '2026-12-24');
    assert.equal(toDay('tomorrow'), null);
    assert.equal(toTime('17:19:00'), '17:19');
    assert.equal(toTime(''), null);
});

test('helper hours decide which day and time can be booked', () => {
    const THU = '2026-12-24', SAT = '2026-12-26';
    assert.equal(fitsHours('weekdays,morning', THU, '09:00'), true);
    assert.equal(fitsHours('weekdays,morning', THU, '12:00'), false, 'the morning ends at 12');
    assert.equal(fitsHours('weekdays,morning', SAT, '09:00'), false);
    assert.equal(fitsHours('weekdays,morning', THU, ''), true, 'no time: only the day counts');
    assert.equal(fitsHours('weekends', THU, null), false);
    assert.equal(fitsHours('weekdays,weekends,evening', SAT, '18:00'), true);
    assert.equal(fitsHours('evening', SAT, '18:00'), true, 'no day named: every day');
    assert.equal(fitsHours('night', THU, '02:00'), true);
    assert.equal(fitsHours('all_day', SAT, '03:00'), true);
    assert.equal(fitsHours('', SAT, '03:00'), true, 'nothing set: nothing to refuse');
    assert.equal(fitsHours('Available Now', SAT, '03:00'), true, 'old free text');
});
