const router    = require('express').Router();
const rateLimit = require('express-rate-limit');
const { handleAsync, requireAuth } = require('../middleware/auth');
const validate  = require('../middleware/validate');
const s         = require('../middleware/schemas');
const ctrl      = require('../controllers/authController');
const { pickLang, linkProblemPage } = require('../services/signInMail');

// Admin password: 5 failed tries per 15 minutes per IP. Successful logins
// do not count, so a correct password is never locked out by its own use.
const adminLoginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    skipSuccessfulRequests: true,
    message: { success: false, error: 'Too many attempts. Please try again in 15 minutes.' },
    standardHeaders: true,
    legacyHeaders: false
});

const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: { success: false, code: 'too_many_attempts', error: 'Too many attempts. Please try again in 15 minutes.' },
    // The link from the mail is opened by a person, not by the app: a page, not data.
    handler: (req, res, next, options) => res.status(options.statusCode).send(
        req.path === '/magic' ? linkProblemPage(pickLang(req), 'busy', ctrl.frontendBase(req)) : options.message),
    standardHeaders: true,
    legacyHeaders: false
});

router.post('/google',          authLimiter, validate(s.googleLogin),       handleAsync(ctrl.googleLogin));
router.post('/facebook',        authLimiter, validate(s.facebookLogin),     handleAsync(ctrl.facebookLogin));
router.post('/passwordless',    authLimiter, validate(s.passwordlessLogin), handleAsync(ctrl.passwordlessLogin));
router.post('/send-magic-link', authLimiter, validate(s.sendMagicLink),     handleAsync(ctrl.sendMagicLink));
router.post('/verify-otp',      authLimiter, validate(s.verifyOtp),         handleAsync(ctrl.verifyOtp));
router.post('/admin-login',     adminLoginLimiter, validate(s.adminLogin), handleAsync(ctrl.adminLogin));
router.get('/admin-session',                                                  ctrl.adminSession);
router.post('/admin-logout',                                                  ctrl.adminLogout);
router.get('/magic',            authLimiter,                                 handleAsync(ctrl.magicLinkCallback));
router.get('/me',                                                             handleAsync(ctrl.getMe));
router.post('/refresh',         authLimiter, validate(s.refreshToken),      handleAsync(ctrl.refreshToken));
router.post('/logout',                       validate(s.logout),             handleAsync(ctrl.logout));
router.post('/accept-terms',    requireAuth,                                 handleAsync(ctrl.acceptTerms));
router.get('/terms-version',                                                  ctrl.getTermsVersion);

module.exports = router;
