const crypto       = require('crypto');
const jwt          = require('jsonwebtoken');
const { REFRESH_SECRET } = require('../config/secrets');
const { OAuth2Client } = require('google-auth-library');
const AuthService  = require('../services/AuthService');
const pool         = require('../db/pool');
const Security     = require('../middleware/security');
const { sendEmail } = require('../services/MailService');
const { ownUser } = require('../services/privacy');

// ── Handing out a session ─────────────────────────────────────────────────────
// Mobile app: tokens in the JSON body, stored in the device's NativeStorage and
// sent as Bearer. Web app (X-Auth-Mode: cookie): tokens go into httpOnly
// cookies and never appear in the body, so page scripts cannot read them.
const REFRESH_MAX_AGE_S = AuthService.SESSION_DAYS * 24 * 60 * 60;

function sendSession(req, res, session, extra = {}) {
    // Allowlisted fields only: the row also holds internal scores and a password column.
    const result = { ...session, user: ownUser(session.user) };
    if (!Security.wantsCookieAuth(req)) return res.json({ success: true, ...extra, ...result });
    const { accessToken, refreshToken, ...rest } = result;
    Security.setUserSessionCookies(res, {
        accessToken, refreshToken, userId: rest.user && rest.user.id, refreshMaxAgeS: REFRESH_MAX_AGE_S
    });
    res.set('Cache-Control', 'no-store');
    return res.json({ success: true, ...extra, ...rest });
}

const GOOGLE_CLIENT_ID  = process.env.GOOGLE_CLIENT_ID;
const googleClient      = new OAuth2Client(GOOGLE_CLIENT_ID);

// ── Email content ─────────────────────────────────────────────────────────────
// Sending lives in services/MailService.js (Resend → Ethereal → SMTP), and the
// sender always comes from SMTP_FROM.

const EMAIL_HTML = (magicUrl, code) =>
    `<div style="font-family:sans-serif;max-width:420px;margin:auto">
        <h2 style="color:#4FB584">Helpado</h2>
        <p>Use either option below to sign in. This expires in <strong>15 minutes</strong> and can only be used once.</p>
        <p style="margin:8px 0 4px;color:#555"><strong>On the web:</strong> tap the button.</p>
        <a href="${magicUrl}" style="display:inline-block;padding:12px 28px;background:#4FB584;color:#fff;border-radius:8px;text-decoration:none;font-weight:bold;font-size:16px;margin:8px 0 16px">Sign in to Helpado</a>
        <p style="margin:8px 0 4px;color:#555"><strong>In the app:</strong> enter this code:</p>
        <p style="font-size:32px;font-weight:bold;letter-spacing:6px;color:#0f172a;margin:4px 0 16px">${code}</p>
        <p style="color:#888;font-size:12px">If you didn't request this, you can safely ignore this email.</p>
     </div>`;

// Plain-text alternative. An HTML-only message is a long-standing spam signal:
// filters expect multipart/alternative, and a login mail that is one button and
// one big number with no text part looks a lot like phishing. Resend builds the
// multipart message when both `html` and `text` are supplied.
const EMAIL_TEXT = (magicUrl, code) =>
`Helpado — sign in

Use either option below. Both expire in 15 minutes and work only once.

On the web, open this link:
${magicUrl}

In the app, enter this code:
${code}

If you didn't request this, you can ignore this email — nothing will happen.

Helpado`;

async function googleLogin(req, res) {
    const { idToken } = req.body;
    if (!idToken) return res.status(400).json({ success: false, error: 'idToken is required' });
    if (!GOOGLE_CLIENT_ID) return res.status(500).json({ success: false, error: 'GOOGLE_CLIENT_ID not configured on server' });

    let payload;
    try {
        const ticket = await googleClient.verifyIdToken({ idToken, audience: GOOGLE_CLIENT_ID });
        payload = ticket.getPayload();
    } catch (err) {
        console.error('Google token verification failed:', err.message);
        return res.status(401).json({ success: false, error: 'Invalid Google token' });
    }

    const { email, name, picture } = payload;
    const result = await AuthService.upsertSocialUser({ email, name, avatar: picture, provider: 'Google' });
    sendSession(req, res, result);
}

async function facebookLogin(req, res) {
    const { accessToken: fbAccessToken } = req.body;
    if (!fbAccessToken) return res.status(400).json({ success: false, error: 'accessToken is required' });

    let fbData;
    try {
        const fbRes = await fetch(`https://graph.facebook.com/me?fields=id,name,email,picture.type(large)&access_token=${encodeURIComponent(fbAccessToken)}`);
        fbData = await fbRes.json();
    } catch (err) {
        console.error('Facebook Graph API call failed:', err.message);
        return res.status(502).json({ success: false, error: 'Could not reach Facebook API' });
    }

    if (fbData.error) {
        console.error('Facebook token invalid:', fbData.error);
        return res.status(401).json({ success: false, error: 'Invalid Facebook token' });
    }

    const email  = fbData.email || `fb_${fbData.id}@facebook.com`;
    const avatar = fbData.picture?.data?.url || null;
    const result = await AuthService.upsertSocialUser({ email, name: fbData.name, avatar, provider: 'Facebook' });
    sendSession(req, res, result);
}

async function passwordlessLogin(req, res) {
    // SECURITY: this logs in any email with no ownership proof — testing only.
    // Disabled unless ALLOW_DEMO_LOGIN=true is explicitly set (never in production).
    if (process.env.ALLOW_DEMO_LOGIN !== 'true') {
        return res.status(403).json({ success: false, error: 'Demo login is disabled.' });
    }
    const { email, role, provider } = req.body;
    if (!email) return res.status(400).json({ success: false, error: 'email is required' });
    const result = await AuthService.loginPasswordless(email, role, provider);
    sendSession(req, res, result);
}

/**
 * Testing shortcut: addresses listed in TEST_AUTO_LOGIN_EMAILS skip the email
 * and the code entirely and get a session straight away.
 *
 * This was previously a hardcoded array holding the owner's own address, so
 * anyone who typed that public address into the login screen got a full
 * session. It is env-driven now: absent unless someone deliberately sets it,
 * never written in the repo, and switched off by deleting one Railway variable
 * instead of shipping a code change.
 *
 * OFF unless TEST_AUTO_LOGIN_EMAILS is set. Do not leave it set in production.
 */
function isTestAutoLoginEmail(sEmail) {
    const raw = process.env.TEST_AUTO_LOGIN_EMAILS;
    if (!raw) { return false; }
    const allowed = raw.split(',').map(e => e.trim().toLowerCase()).filter(Boolean);
    return allowed.includes(String(sEmail).toLowerCase().trim());
}

async function sendMagicLink(req, res) {
    const { email } = req.body;
    if (!email) return res.status(400).json({ success: false, error: 'email is required' });

    if (isTestAutoLoginEmail(email)) {
        const result = await AuthService.loginPasswordless(email, undefined, 'Email');
        console.warn(`[AUTH] TEST auto-login used for ${email} — TEST_AUTO_LOGIN_EMAILS is set`);
        return sendSession(req, res, result, { directLogin: true });
    }

    // SECURITY: every login must prove email ownership. We always send a one-time
    // link + 6-digit code; tokens are only issued after the link is clicked
    // (consumeMagicToken) or the code is entered (consumeMagicCode). There is NO
    // direct-login shortcut for existing users — that allowed account takeover by
    // anyone who merely knew the email. Returning users stay signed in via the
    // stored refresh token (auto-login in Component.js), so this only appears on a
    // new device or after logout.
    const rawToken    = crypto.randomBytes(32).toString('hex');
    const tokenHash   = crypto.createHash('sha256').update(rawToken).digest('hex');
    const code        = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    const codeHash    = crypto.createHash('sha256').update(code).digest('hex');
    const expiresAt   = new Date(Date.now() + 15 * 60 * 1000);
    const backendBase = process.env.BACKEND_URL || `${req.protocol}://${req.get('host')}`;

    await pool.execute('DELETE FROM magic_link_tokens WHERE email = ?', [email]);
    await pool.execute(
        'INSERT INTO magic_link_tokens (token_hash, code_hash, email, expires_at) VALUES (?, ?, ?, ?)',
        [tokenHash, codeHash, email, expiresAt]
    );

    const magicUrl = `${backendBase}/api/auth/magic?token=${rawToken}`;
    try {
        await sendEmail({
            to: email,
            subject: `Your Helpado sign-in code: ${code}`,
            html: EMAIL_HTML(magicUrl, code),
            text: EMAIL_TEXT(magicUrl, code)
        });
        console.log(`[AUTH] Magic-link + code email sent to: ${email}`);
        res.json({ success: true, directLogin: false, message: 'Sign-in link & code sent — check your inbox.' });
    } catch (err) {
        console.error('[AUTH] Failed to send magic link email:', err.message);
        console.log(`[DEV] Magic link for ${email}: ${magicUrl}  (code: ${code})`);
        res.status(500).json({ success: false, error: 'Could not send sign-in email. Please try again.' });
    }
}

// Verify the 6-digit code from the email (mobile-friendly path) and issue tokens.
async function verifyOtp(req, res) {
    const { email, code } = req.body;
    if (!email || !code) return res.status(400).json({ success: false, error: 'email and code are required' });
    try {
        const result = await AuthService.consumeMagicCode(email, code);
        console.log(`[AUTH] OTP code login for: ${email}`);
        sendSession(req, res, result);
    } catch (err) {
        const msg = err.message === 'expired'
            ? 'This code has expired. Request a new one.'
            : 'Invalid code. Please check and try again.';
        res.status(400).json({ success: false, error: msg });
    }
}

// Admin panel login: validates a password against ADMIN_PASSWORD (constant-time)
// and sets the admin session as an httpOnly cookie plus a readable CSRF cookie.
// No token ever appears in the response body or in browser storage.
async function adminLogin(req, res) {
    const { password } = req.body;
    const expected = process.env.ADMIN_PASSWORD;
    if (!expected) {
        return res.status(503).json({ success: false, error: 'Admin login is not configured on the server.' });
    }
    const a = crypto.createHash('sha256').update(String(password || '')).digest();
    const b = crypto.createHash('sha256').update(String(expected)).digest();
    if (!crypto.timingSafeEqual(a, b)) {
        return res.status(401).json({ success: false, error: 'Incorrect password.' });
    }
    Security.setAdminCookies(res, Security.issueAdminSession());
    res.set('Cache-Control', 'no-store');
    console.log('[AUTH] Admin panel login');
    res.json({ success: true });
}

// Lets the panel restore itself after a reload without holding any token.
function adminSession(req, res) {
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, authenticated: Security.checkAdminSession(req) === 'ok' });
}

function adminLogout(req, res) {
    Security.clearAdminCookies(res);
    res.json({ success: true });
}

async function magicLinkCallback(req, res) {
    const { token } = req.query;
    if (!token) return res.status(400).send('Missing token.');

    const frontendBase = process.env.FRONTEND_URL || process.env.BACKEND_URL || `${req.protocol}://${req.get('host')}`;
    // The cookies must be set by the host the web app runs on. A link that
    // points elsewhere (an old email with the Railway address, or BACKEND_URL)
    // is first bounced there, unused, so the token is consumed on the right host.
    const target = magicHostRedirect(req, frontendBase, token);
    if (target) return res.redirect(302, target);
    const tokenHash    = crypto.createHash('sha256').update(token).digest('hex');
    try {
        const result = await AuthService.consumeMagicToken(tokenHash);
        // No tokens in the URL any more: they used to land in browser history,
        // server logs and the Referer of the next request.
        Security.setUserSessionCookies(res, {
            accessToken: result.accessToken, refreshToken: result.refreshToken,
            userId: result.user && result.user.id, refreshMaxAgeS: REFRESH_MAX_AGE_S
        });
        res.set('Cache-Control', 'no-store');
        return res.redirect(`${frontendBase}/?login=magic`);
    } catch (err) {
        const msg = err.message === 'expired'
            ? 'This sign-in link has expired. Links are valid for 15 minutes.'
            : 'This sign-in link is invalid or has already been used.';
        return res.status(400).send(`<html><body style="font-family:sans-serif;text-align:center;padding:40px">
            <h2 style="color:#4FB584">Helpado</h2><p>${msg}</p>
            <p><a href="${frontendBase}/index.html">Request a new link</a></p>
            </body></html>`);
    }
}

async function getMe(req, res) {
    const { token } = Security.userAccessToken(req);
    if (!token) return res.status(401).json({ success: false, error: 'No token provided' });
    const user = await AuthService.getMe(token);
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, user: ownUser(user) });
}

/**
 * The refresh token comes from the body (mobile app, and the web app's one-time
 * move off localStorage) or from the httpOnly cookie (web app). The cookie is
 * ambient, so that path also needs the CSRF header.
 */
function refreshTokenFrom(req) {
    if (req.body && req.body.refreshToken) return { rt: req.body.refreshToken, fromCookie: false };
    const rt = Security.parseCookies(req.headers.cookie)[Security.USER_REFRESH_COOKIE];
    return { rt: rt || null, fromCookie: !!rt };
}

function refreshUserId(rt) {
    try { return jwt.verify(rt, REFRESH_SECRET).userId; } catch { return null; }
}

async function refreshToken(req, res) {
    const { rt, fromCookie } = refreshTokenFrom(req);
    if (!rt) return res.status(401).json({ success: false, error: 'refreshToken is required' });
    if (fromCookie) {
        const userId = refreshUserId(rt);
        if (!userId) { Security.clearUserSessionCookies(res); return res.status(401).json({ success: false, error: 'Invalid or expired refresh token' }); }
        if (!Security.userCsrfOk(req, userId)) return res.status(403).json({ success: false, error: 'csrf_failed' });
    }
    let accessToken;
    try {
        accessToken = await AuthService.refreshAccessToken(rt);
    } catch (e) {
        if (fromCookie && (e.statusCode === 401 || e.status === 401)) Security.clearUserSessionCookies(res);
        throw e;
    }
    res.set('Cache-Control', 'no-store');
    if (Security.wantsCookieAuth(req)) {
        // Moving a localStorage session over: the body's refresh token becomes the cookie.
        // Cookie refresh: the cookies slide with the server-side session. Body
        // refresh (moving a localStorage session over): the token becomes the cookie.
        Security.setUserSessionCookies(res, { accessToken, refreshToken: rt, userId: refreshUserId(rt), refreshMaxAgeS: REFRESH_MAX_AGE_S });
        return res.json({ success: true });
    }
    res.json({ success: true, accessToken });
}

async function logout(req, res) {
    const { rt, fromCookie } = refreshTokenFrom(req);
    if (fromCookie) {
        const userId = refreshUserId(rt);
        if (userId && !Security.userCsrfOk(req, userId)) return res.status(403).json({ success: false, error: 'csrf_failed' });
    }
    await AuthService.logout(rt);
    Security.clearUserSessionCookies(res);
    res.json({ success: true, message: 'Logged out' });
}

/** Absolute URL to replay this magic link on the web app's host, or null when already there. */
function magicHostRedirect(req, frontendBase, token) {
    let want;
    try { want = new URL(frontendBase).host.toLowerCase(); } catch { return null; }
    const here = String(req.get('host') || '').toLowerCase();
    if (!want || want === here) return null;
    return `${frontendBase.replace(/\/+$/, '')}/api/auth/magic?token=${encodeURIComponent(token)}`;
}

async function acceptTerms(req, res) {
    const version = await AuthService.acceptTerms(req.userId);
    res.json({ success: true, terms_version: version });
}

function getTermsVersion(req, res) {
    res.json({ version: AuthService.CURRENT_TERMS_VERSION });
}

module.exports = {
    googleLogin, facebookLogin, passwordlessLogin,
    sendMagicLink, verifyOtp, adminLogin, adminSession, adminLogout, magicLinkCallback,
    getMe, refreshToken, logout, acceptTerms, getTermsVersion, magicHostRedirect
};
