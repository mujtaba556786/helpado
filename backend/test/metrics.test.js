/**
 * Admin Overview KPI rules (pure functions, no database).
 *   node --test backend/test/metrics.test.js
 */
process.env.DB_HOST = process.env.DB_HOST || 'unused';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const M = require('../services/MetricsService');

test('trend: real percentage change, one decimal', () => {
    assert.deepEqual(M.trend(12, 10), { pct: 20, direction: 'up', good: true });
    assert.deepEqual(M.trend(7, 10), { pct: -30, direction: 'down', good: false });
    assert.deepEqual(M.trend(10, 3), { pct: 233.3, direction: 'up', good: true });
    assert.deepEqual(M.trend(5, 5), { pct: 0, direction: 'flat', good: null });
});

test('trend: no previous data → no percentage ("—"), never a fake number', () => {
    assert.equal(M.trend(4, 0).pct, null);
    assert.equal(M.trend(0, 0).pct, null);
    assert.equal(M.trend(0, 0).direction, 'flat');
    assert.equal(M.trend(4, 0).good, null, 'no verdict without a baseline');
});

test('trend: colour follows whether the change is welcome (cancellations, reports)', () => {
    assert.equal(M.trend(8, 4, { higherIsBetter: false }).good, false, 'more cancellations is bad');
    assert.equal(M.trend(2, 4, { higherIsBetter: false }).good, true, 'fewer reports is good');
    assert.equal(M.trend(2, 4, { higherIsBetter: false }).direction, 'down');
});

test('conversion rate: % with one decimal, null without conversations', () => {
    assert.equal(M.rate(1, 3), 33.3);
    assert.equal(M.rate(0, 5), 0);
    assert.equal(M.rate(0, 0), null);
    assert.deepEqual(M.rateTrend(40, 25), { points: 15, direction: 'up', good: true });
    assert.deepEqual(M.rateTrend(null, 25), { points: null, direction: 'flat', good: null });
    assert.deepEqual(M.rateTrend(20, null), { points: null, direction: 'flat', good: null });
});

test('messages per day: one row per day, oldest first, gaps filled with 0', () => {
    const now = new Date('2026-12-16T15:00:00Z');
    const out = M.zeroFillDays([{ day: '2026-12-14', value: 3 }, { day: '2026-12-16', value: '2' }], 7, now);
    assert.equal(out.length, 7);
    assert.equal(out[0].day, '2026-12-10');
    assert.equal(out[6].day, '2026-12-16');
    assert.deepEqual(out.map(d => d.value), [0, 0, 0, 0, 3, 0, 2]);
    assert.equal(M.zeroFillDays([], 30, now).every(d => d.value === 0), true, 'no data → all zeros (UI shows the empty state)');
});

test('period: only 7 or 30 days; anything else falls back to 7', () => {
    assert.equal(M.normalisePeriod('30'), 30);
    assert.equal(M.normalisePeriod(7), 7);
    assert.equal(M.normalisePeriod('365'), 7);
    assert.equal(M.normalisePeriod('1; DROP TABLE users'), 7);
    assert.equal(M.normalisePeriod(undefined), 7);
});

test('the old fake numbers are gone from the stats code', () => {
    const fs = require('fs'), path = require('path');
    const svc = fs.readFileSync(path.join(__dirname, '../services/AdminService.js'), 'utf8');
    const dash = fs.readFileSync(path.join(__dirname, '../components/Dashboard.tsx'), 'utf8');
    assert.ok(!/\+5\.2%/.test(dash), 'hard-coded +5.2% trend');
    assert.ok(!/\|\|\s*5\.0/.test(svc), 'average rating defaulting to 5.0');
    assert.ok(!/month: 'Jan', value: 0/.test(svc), 'fake Jan–Mar chart padding');
});
