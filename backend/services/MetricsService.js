/**
 * Admin Overview numbers: every KPI for a 7- or 30-day window, compared with
 * the window before it. Replaces getStats' hard-coded "+5.2%", the "Messages"
 * chart that actually plotted bookings, and the 5.0 rating shown with no reviews.
 *
 * The comparison rules are pure functions so they can be tested without MySQL.
 */
const pool = require('../db/pool');
const TestAccounts = require('./TestAccountService');

const PERIODS = [7, 30];
const CANCELLED = ['cancelled', 'declined', 'rejected'];

// ── Pure helpers ──────────────────────────────────────────────────────────────

/**
 * Change of a count against the previous window.
 * pct is null ("—" in the UI) when there is nothing to compare with: the
 * previous window was 0, so any percentage would be infinite or meaningless.
 * good says whether the change is welcome: more signups is good, more
 * cancellations or reports is not. null when flat or unknown.
 */
function trend(current, previous, { higherIsBetter = true } = {}) {
    const c = Number(current) || 0, p = Number(previous) || 0;
    if (p === 0) return { pct: null, direction: c > 0 ? 'up' : 'flat', good: null };
    const pct = Math.round(((c - p) / p) * 1000) / 10;          // one decimal
    const direction = pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat';
    const good = direction === 'flat' ? null : (direction === 'up') === higherIsBetter;
    return { pct, direction, good };
}

/** Change of a rate (conversion %) in percentage points; null when either window had no base. */
function rateTrend(current, previous) {
    if (current == null || previous == null) return { points: null, direction: 'flat', good: null };
    const points = Math.round((current - previous) * 10) / 10;
    const direction = points > 0 ? 'up' : points < 0 ? 'down' : 'flat';
    return { points, direction, good: direction === 'flat' ? null : direction === 'up' };
}

/** rate in % with one decimal, or null when the base is 0 (no conversations → no conversion). */
function rate(numerator, base) {
    const b = Number(base) || 0;
    return b === 0 ? null : Math.round((Number(numerator) / b) * 1000) / 10;
}

/** One row per day for the last `days` days (oldest first), 0 where the query returned nothing. */
function zeroFillDays(rows, days, now = new Date()) {
    const byDay = new Map(rows.map(r => [String(r.day).slice(0, 10), Number(r.value) || 0]));
    const out = [];
    for (let i = days - 1; i >= 0; i--) {
        const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
        const key = d.toISOString().slice(0, 10);
        out.push({ day: key, value: byDay.get(key) || 0 });
    }
    return out;
}

function normalisePeriod(p) {
    const n = parseInt(p, 10);
    return PERIODS.includes(n) ? n : 7;
}

// ── Migration ─────────────────────────────────────────────────────────────────

/**
 * Bookings recorded only when they were created, so "completed this week"
 * could not be told apart from "created this week and completed later".
 * From now on every status change stamps status_changed_at; older bookings
 * fall back to created_at.
 */
async function migrate(conn) {
    const [cols] = await conn.query("SHOW COLUMNS FROM bookings LIKE 'status_changed_at'");
    if (!cols.length) {
        await conn.query('ALTER TABLE bookings ADD COLUMN status_changed_at TIMESTAMP NULL DEFAULT NULL');
        console.log('[METRICS] bookings.status_changed_at added');
    }
}

// ── Queries ───────────────────────────────────────────────────────────────────

const WINDOW_CUR  = (col) => `${col} >= DATE_SUB(NOW(), INTERVAL ? DAY)`;
const WINDOW_PREV = (col) => `${col} >= DATE_SUB(NOW(), INTERVAL ? DAY) AND ${col} < DATE_SUB(NOW(), INTERVAL ? DAY)`;

/** Runs `sql` (with {W} for the window clause) for the current and the previous window. */
async function both(sql, col, days, params = []) {
    const [[cur]]  = await pool.query(sql.replace('{W}', WINDOW_CUR(col)),  [...params, days]);
    const [[prev]] = await pool.query(sql.replace('{W}', WINDOW_PREV(col)), [...params, days * 2, days]);
    return [Number(cur.n) || 0, Number(prev.n) || 0];
}

// Someone counts as a helper once they offer a category (the same rule as the
// marketplace list) or signed up as a provider; everyone else is a customer.
const IS_HELPER = `((service_categories IS NOT NULL AND service_categories NOT IN ('', 'None')) OR LOWER(role) = 'provider')`;

async function getOverview({ period, includeTest = false } = {}) {
    const days = normalisePeriod(period);
    const userX = includeTest ? '' : ' AND is_test = 0';
    const bookX = TestAccounts.excludeTestUsers('customer_id', includeTest) + TestAccounts.excludeTestUsers('provider_id', includeTest);
    const convX = TestAccounts.excludeTestUsers('c.participant_1', includeTest) + TestAccounts.excludeTestUsers('c.participant_2', includeTest);
    const msgX  = TestAccounts.excludeTestUsers('sender_id', includeTest);
    const rateX = TestAccounts.excludeTestUsers('user_id', includeTest) + TestAccounts.excludeTestUsers('provider_id', includeTest);
    const repX  = TestAccounts.excludeTestUsers('reporter_id', includeTest);
    const changedAt = 'COALESCE(status_changed_at, created_at)';

    const [helpersNew, helpersPrev] = await both(`SELECT COUNT(*) n FROM users WHERE {W} AND ${IS_HELPER}${userX}`, 'created_at', days);
    const [custNew, custPrev]       = await both(`SELECT COUNT(*) n FROM users WHERE {W} AND NOT ${IS_HELPER}${userX}`, 'created_at', days);
    const [bkNew, bkPrev]           = await both(`SELECT COUNT(*) n FROM bookings WHERE {W}${bookX}`, 'created_at', days);
    const [bkDone, bkDonePrev]      = await both(`SELECT COUNT(*) n FROM bookings WHERE status = 'completed' AND {W}${bookX}`, changedAt, days);
    const [bkCanc, bkCancPrev]      = await both(`SELECT COUNT(*) n FROM bookings WHERE status IN (${CANCELLED.map(() => '?').join(',')}) AND {W}${bookX}`, changedAt, days, CANCELLED);
    const [repNew, repPrev]         = await both(`SELECT COUNT(*) n FROM reports WHERE {W}${repX}`, 'created_at', days);

    // Inquiry → booking: of the conversations started in the window, how many
    // led to a booking between the same two people (either direction) after
    // the conversation began. Counts only — no message content is read.
    const convSql = `SELECT COUNT(*) n, COALESCE(SUM(EXISTS (
            SELECT 1 FROM bookings b
            WHERE b.created_at >= c.created_at
              AND ((b.customer_id = c.participant_1 AND b.provider_id = c.participant_2)
                OR (b.customer_id = c.participant_2 AND b.provider_id = c.participant_1)))), 0) AS booked
        FROM conversations c WHERE {W}${convX}`;
    const [[convCur]]  = await pool.query(convSql.replace('{W}', WINDOW_CUR('c.created_at')), [days]);
    const [[convPrev]] = await pool.query(convSql.replace('{W}', WINDOW_PREV('c.created_at')), [days * 2, days]);
    const convRate = rate(convCur.booked, convCur.n), convRatePrev = rate(convPrev.booked, convPrev.n);

    const [[{ pending }]]   = await pool.query(`SELECT COUNT(*) pending FROM users WHERE status = 'Pending Approval'${userX}`);
    const [[{ openReps }]]  = await pool.query(`SELECT COUNT(*) openReps FROM reports WHERE status = 'pending'${repX}`);
    const [[{ totalUsers }]] = await pool.query(`SELECT COUNT(*) totalUsers FROM users WHERE status != 'Deleted'${userX}`);
    const [[ratingRow]]     = await pool.query(`SELECT ROUND(AVG(stars), 1) avg, COUNT(*) n FROM ratings WHERE status = 'approved'${rateX}`);

    // Messages per day: COUNT only. Deleted messages still happened, so they count.
    const [msgRows] = await pool.query(
        `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day, COUNT(*) AS value
         FROM direct_messages WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)${msgX}
         GROUP BY DATE_FORMAT(created_at, '%Y-%m-%d')`, [days - 1]);
    const messagesPerDay = zeroFillDays(msgRows, days);

    return {
        period: days,
        includeTest: !!includeTest,
        totalUsers: Number(totalUsers) || 0,
        signups: {
            customers: { value: custNew, previous: custPrev, trend: trend(custNew, custPrev) },
            helpers:   { value: helpersNew, previous: helpersPrev, trend: trend(helpersNew, helpersPrev) }
        },
        helpersPending: Number(pending) || 0,
        bookings: {
            created:   { value: bkNew,  previous: bkPrev,     trend: trend(bkNew, bkPrev) },
            completed: { value: bkDone, previous: bkDonePrev, trend: trend(bkDone, bkDonePrev) },
            cancelled: { value: bkCanc, previous: bkCancPrev, trend: trend(bkCanc, bkCancPrev, { higherIsBetter: false }) }
        },
        conversion: {
            rate: convRate, previous: convRatePrev,
            conversations: Number(convCur.n) || 0, booked: Number(convCur.booked) || 0,
            trend: rateTrend(convRate, convRatePrev)
        },
        reports: {
            open: Number(openReps) || 0,
            new: { value: repNew, previous: repPrev, trend: trend(repNew, repPrev, { higherIsBetter: false }) }
        },
        rating: { average: ratingRow.n ? Number(ratingRow.avg) : null, count: Number(ratingRow.n) || 0 },
        messagesPerDay,
        messagesTotal: messagesPerDay.reduce((s, d) => s + d.value, 0)
    };
}

module.exports = { trend, rateTrend, rate, zeroFillDays, normalisePeriod, migrate, getOverview, PERIODS, CANCELLED };
