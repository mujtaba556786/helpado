const svc = require('../services/UserService');
const Audit = require('../services/AuditService');

async function getAll(req, res) {
    const users = await svc.getAll();
    res.json(users);
}

async function updateUser(req, res) {
    const result = await svc.updateUser(req.params.id, req.body);
    if (req.isAdminPanel) await Audit.log(req, 'user.updated', req.params.id, { fields: Object.keys(req.body) });
    res.json({ success: true, ...result });
}

async function uploadAvatar(req, res) {
    if (!req.file) return res.status(400).json({ success: false, error: 'No file uploaded' });
    // Cloudinary gives req.file.path (full https URL); local disk gives req.file.filename
    const avatarUrl = await svc.uploadAvatar(req.params.id, req.file.path || req.file.filename);
    res.json({ success: true, avatarUrl });
}

async function getProviders(req, res) {
    const providers = await svc.getProviders(req.query.category, req.userId);
    res.json({ success: true, providers });
}

async function getProviderRatings(req, res) {
    const ratings = await svc.getProviderRatings(req.params.id);
    res.json({ success: true, ratings });
}

async function createRating(req, res) {
    const result = await svc.createRating(req.body);
    res.json({ success: true, ...result, pending: true });
}

async function updateStatus(req, res) {
    await svc.updateStatus(req.params.id, req.body.status);
    await Audit.log(req, 'user.status_changed', req.params.id, { status: req.body.status });
    res.json({ success: true });
}

async function approveUser(req, res) {
    await svc.approveUser(req.params.id);
    await Audit.log(req, 'user.approved', req.params.id);
    res.json({ success: true });
}

async function setTestFlag(req, res) {
    await svc.setTestFlag(req.params.id, req.body.isTest);
    await Audit.log(req, 'user.test_flag', req.params.id, { isTest: req.body.isTest });
    res.json({ success: true });
}

async function onboardUser(req, res) {
    const status = await svc.onboardUser(req.params.id, req.body);
    res.json({ success: true, status });
}

async function updateProfile(req, res) {
    await svc.updateProfile(req.params.id, req.body);
    res.json({ success: true });
}

module.exports = {
    getAll, updateUser, uploadAvatar, getProviders, getProviderRatings,
    createRating, updateStatus, approveUser, onboardUser, updateProfile, setTestFlag
};
