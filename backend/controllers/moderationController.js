const svc = require('../services/ModerationService');
const Audit = require('../services/AuditService');
const pool = require('../db/pool');

async function getReportConversation(req, res) {
    const data = await svc.getReportConversation(req.params.id);
    res.json({ success: true, ...data });
}

async function removeMessage(req, res) {
    const r = await svc.removeMessage(req.params.id);
    res.json({ success: true, already: r.already });
}

// The panel makes the admin type the user's email; the server checks it too,
// so a stray or scripted DELETE cannot erase the wrong account.
async function adminEraseUser(req, res) {
    const [[user]] = await pool.query('SELECT email, status FROM users WHERE id = ?', [req.params.id]);
    if (!user) return res.status(404).json({ success: false, error: 'user not found' });
    if (user.status !== 'Deleted' && !svc.confirmEmailMatches(user.email, req.body && req.body.confirmEmail)) {
        return res.status(400).json({ success: false, error: 'confirm_email_mismatch' });
    }
    const r = await svc.eraseUser(req.params.id, { by: 'admin' });
    if (!r.already) await Audit.log(req, 'user.erased', req.params.id);
    res.json({ success: true, already: r.already });
}

async function eraseMe(req, res) {
    const r = await svc.eraseUser(req.userId, { by: 'self' });
    res.json({ success: true, already: r.already });
}

module.exports = { getReportConversation, removeMessage, adminEraseUser, eraseMe };
