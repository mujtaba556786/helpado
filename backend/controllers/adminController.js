const svc             = require('../services/AdminService');
const SubscriptionSvc = require('../services/SubscriptionService');

// ── Reviews ───────────────────────────────────────────────────────────────────
async function getReviews(req, res) {
    const reviews = await svc.getReviews(req.query.status, ['1', 'true'].includes(String(req.query.includeTest)));
    res.json({ success: true, reviews });
}

async function approveReview(req, res) {
    const newAverage = await svc.approveReview(req.params.id);
    res.json({ success: true, newAverage });
}

async function rejectReview(req, res) {
    const newAverage = await svc.rejectReview(req.params.id);
    res.json({ success: true, newAverage });
}

async function deleteReview(req, res) {
    await svc.deleteReview(req.params.id);
    res.json({ success: true });
}

// ── Stats ─────────────────────────────────────────────────────────────────────
async function getStats(req, res) {
    const includeTest = req.query.includeTest === '1' || req.query.includeTest === 'true';
    const stats = await svc.getStats({ includeTest });
    res.json({ ...stats, includeTest });
}

// Overview KPIs for ?period=7|30 against the previous period. Test accounts
// are left out unless ?includeTest=1.
async function getOverview(req, res) {
    const includeTest = ['1', 'true'].includes(String(req.query.includeTest || '').toLowerCase());
    const data = await require('../services/MetricsService').getOverview({ period: req.query.period, includeTest });
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, ...data });
}

// ── Users (detail drawer, helper decisions, export audit) ───────────────────
const AdminUsers = require('../services/AdminUserService');
const Audit = require('../services/AuditService');

async function getUserDetail(req, res) {
    res.set('Cache-Control', 'no-store');
    res.json(await AdminUsers.getDetail(req.params.id));
}

// ── Test / dummy accounts ─────────────────────────────────────────────────────
const Settings = require('../services/SettingsService');
const Dummies  = require('../services/DummyService');

async function getTestAccounts(req, res) {
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, show: await Settings.getShowTestAccounts() });
}

async function setTestVisibility(req, res) {
    await Settings.setShowTestAccounts(req.body.show);
    await Audit.log(req, 'test.visibility', null, { show: req.body.show });
    res.json({ success: true, show: req.body.show });
}

async function createDummies(req, res) {
    const created = await Dummies.createDummies();
    await Audit.log(req, 'test.dummies_created', null, created);
    res.json({ success: true, ...created });
}

async function approveHelper(req, res) {
    await AdminUsers.approveHelper(req.params.id);
    await Audit.log(req, 'user.approved', req.params.id, { reason: req.body.reason });
    res.json({ success: true });
}

async function rejectHelper(req, res) {
    const { mailed } = await AdminUsers.rejectHelper(req.params.id, req.body.reason);
    await Audit.log(req, 'user.rejected', req.params.id, { reason: req.body.reason, mailed });
    res.json({ success: true, mailed });
}

// The CSV is built in the browser from the list the admin is looking at; the
// export itself is recorded here (how many rows, which filters), not the data.
async function logUserExport(req, res) {
    await Audit.log(req, 'users.exported', null, { count: req.body.count, filters: req.body.filters || {} });
    res.json({ success: true });
}

async function getAuditLog(req, res) {
    res.json({ success: true, entries: await require('../services/AuditService').list({ limit: req.query.limit }) });
}

// ── Blocks (admin) ────────────────────────────────────────────────────────────
async function getBlocks(req, res) {
    const blocks = await svc.getBlocks();
    res.json({ success: true, blocks });
}

async function deleteBlock(req, res) {
    await svc.deleteBlock(req.params.id);
    res.json({ success: true });
}

// ── Reports ───────────────────────────────────────────────────────────────────
async function getReports(req, res) {
    const result = await svc.getReports(req.query);
    res.json({ success: true, ...result });
}

async function actionReport(req, res) {
    await svc.actionReport(req.params.id, req.body.status);
    res.json({ success: true });
}

// ── Flagged users ─────────────────────────────────────────────────────────────
async function getFlaggedUsers(req, res) {
    const users = await svc.getFlaggedUsers();
    res.json({ success: true, users });
}

async function actionUser(req, res) {
    await svc.actionUser(req.params.id, req.body.action);
    res.json({ success: true });
}

// ── User-side blocking & reporting ────────────────────────────────────────────
async function blockUser(req, res) {
    await svc.blockUser(req.userId, req.params.id);
    res.json({ success: true });
}

async function unblockUser(req, res) {
    await svc.unblockUser(req.userId, req.params.id);
    res.json({ success: true });
}

async function getMyBlocks(req, res) {
    const blocked = await svc.getMyBlocks(req.userId);
    res.json({ success: true, blocked });
}

async function submitReport(req, res) {
    await svc.submitReport(req.userId, req.body);
    res.json({ success: true });
}

// ── Subscription plan management ──────────────────────────────────────────────
async function setSubscriptionPlan(req, res) {
    const result = await SubscriptionSvc.setSubscriptionPlan(req.params.id, req.body.plan);
    res.json({ success: true, ...result });
}

// ── Featured provider management ──────────────────────────────────────────────
async function featureProvider(req, res) {
    const { days = 7, category = null } = req.body;
    const pool = require('../db/pool');
    await pool.query(
        `UPDATE users
         SET featured_until = DATE_ADD(NOW(), INTERVAL ? DAY),
             featured_category = ?
         WHERE id = ?`,
        [days, category, req.params.id]
    );
    res.json({ success: true, featured_days: days, category });
}

async function unfeatureProvider(req, res) {
    const pool = require('../db/pool');
    await pool.query(
        'UPDATE users SET featured_until = NULL, featured_category = NULL WHERE id = ?',
        [req.params.id]
    );
    res.json({ success: true });
}

module.exports = {
    getTestAccounts, setTestVisibility, createDummies,
    getUserDetail, approveHelper, rejectHelper, logUserExport,
    getAuditLog,
    getOverview,
    getReviews, approveReview, rejectReview, deleteReview,
    getStats,
    getBlocks, deleteBlock,
    getReports, actionReport,
    getFlaggedUsers, actionUser,
    blockUser, unblockUser, getMyBlocks, submitReport,
    setSubscriptionPlan, featureProvider, unfeatureProvider
};
