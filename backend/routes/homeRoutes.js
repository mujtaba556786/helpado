const express = require('express');
const router  = express.Router();
const pool    = require('../db/pool');
const { handleAsync, optionalAuth, blockExclusion } = require('../middleware/auth');
const { HELPER_WHERE } = require('../services/UserService');
const { hiddenTestFilter } = require('../services/SettingsService');
const { OVERDUE } = require('../services/TaskService');
const { berlinNow } = require('../services/bookingRules');

// GET /api/home/activity — public, no auth required
// Returns live marketplace pulse signals for the home screen activity strip
router.get('/activity', optionalAuth, handleAsync(async (req, res) => {
    // Same definition of "helper" as the marketplace list (HELPER_WHERE) —
    // this used to require role = 'provider', which no real account has, so
    // the strip counted 0 and hid itself in production. "Nearby" still needs
    // a location. With a token, users blocked either way are left out, so the
    // number matches the list the person actually gets.
    const excl = blockExclusion('users.id', req.userId);
    // Test/dummy accounts do not count while the admin switch is off.
    const [noHelper, noPoster, noProvider, noCustomer] = await Promise.all(
        ['users.id', 'tasks.poster_id', 'b.provider_id', 'b.customer_id'].map(c => hiddenTestFilter(c, req.userId)));
    const [[{ helpers }]] = await pool.query(
        `SELECT COUNT(*) AS helpers FROM users
         WHERE ${HELPER_WHERE}
           AND lat IS NOT NULL${excl.sql}${noHelper.sql}`,
        [...excl.params, ...noHelper.params]
    );

    const [[{ requests }]] = await pool.query(
        `SELECT COUNT(*) AS requests FROM tasks
         WHERE status = 'open'
           AND created_at > DATE_SUB(NOW(), INTERVAL 24 HOUR)
           AND NOT ${OVERDUE('tasks')}${noPoster.sql}`,
        [berlinNow().day, ...noPoster.params]
    );

    const [recent] = await pool.query(
        `SELECT b.service, u.city
         FROM bookings b
         JOIN users u ON u.id = b.provider_id
         WHERE b.status IN ('confirmed', 'completed')${noProvider.sql}${noCustomer.sql}
         ORDER BY b.created_at DESC
         LIMIT 3`,
        [...noProvider.params, ...noCustomer.params]
    );

    res.json({ success: true, helpers, requests, recent });
}));

module.exports = router;
