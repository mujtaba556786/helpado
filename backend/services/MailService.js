/**
 * The one place mail leaves the server.
 *
 * Priority: Resend API (HTTPS, works on Railway) → Ethereal (dev preview) →
 * SMTP (local dev with a Gmail app-password).
 *
 * Every message takes its sender from SMTP_FROM. Before this module existed the
 * provider-approval mail built its own nodemailer transport from SMTP_USER and
 * fell back to noreply@helpado.app — a domain we do not own — and since Railway
 * only has RESEND_API_KEY, that mail never left the server at all.
 */
const nodemailer = require('nodemailer');

// Names reserved for testing and documentation (RFC 2606 / 6761): no mailbox can
// ever exist there. Sending to them only produces bounces, which arrive in the
// sender's own inbox and damage the domain's reputation.
const RESERVED_DOMAIN = /(^|\.)(invalid|test|example|localhost|example\.(com|net|org))$/;

function isUndeliverable(to) {
    const domain = String(to || '').trim().toLowerCase().replace(/>$/, '').split('@').pop();
    return RESERVED_DOMAIN.test(domain);
}

async function sendEmail({ to, subject, html, text }) {
    if (isUndeliverable(to)) {
        console.log(`[MAIL] Skipped, reserved test address: ${to}`);
        return;
    }

    // ── Resend (HTTPS API — no port 587 needed, works on Railway) ────────────
    if (process.env.RESEND_API_KEY) {
        const from = process.env.SMTP_FROM || 'Helpado <onboarding@resend.dev>';
        const res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${process.env.RESEND_API_KEY}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                from, to, subject, html, text,
                // A real Reply-To on the sending domain reads as a genuine sender
                // rather than an unattended blast.
                reply_to: process.env.SMTP_REPLY_TO || undefined
            })
        });
        const data = await res.json();
        if (!res.ok) throw new Error('Resend error: ' + (data.message || JSON.stringify(data)));
        console.log(`[MAIL] Sent via Resend to ${to} (id: ${data.id})`);
        return;
    }

    // ── Ethereal (dev preview — set USE_ETHEREAL=true) ───────────────────────
    if (process.env.USE_ETHEREAL === 'true') {
        const testAccount = await nodemailer.createTestAccount();
        const t = nodemailer.createTransport({
            host: 'smtp.ethereal.email', port: 587, secure: false,
            auth: { user: testAccount.user, pass: testAccount.pass }
        });
        const info = await t.sendMail({ from: 'Helpado <noreply@helphub.local>', to, subject, html, text });
        console.log(`\n📧 Ethereal preview: ${nodemailer.getTestMessageUrl(info)}\n`);
        return;
    }

    // ── SMTP fallback (local dev with Gmail app-password) ────────────────────
    if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
        throw new Error('No email provider configured. Set RESEND_API_KEY in Railway env vars.');
    }
    const host = process.env.SMTP_HOST || 'smtp.gmail.com';
    const t = nodemailer.createTransport({
        host, port: parseInt(process.env.SMTP_PORT || '587'),
        secure: process.env.SMTP_SECURE === 'true',
        family: 4,
        connectionTimeout: 8000, greetingTimeout: 5000, socketTimeout: 10000,
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
    });
    await t.sendMail({
        from: process.env.SMTP_FROM || '"Helpado" <noreply@helphub.local>',
        to, subject, html, text
    });
    console.log(`[MAIL] Sent via SMTP to ${to}`);
}

function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/**
 * Pure: the provider-approved message. The name is user-supplied, so it is
 * escaped — it would otherwise be raw HTML inside a mail we send.
 */
function providerApprovedEmail(name) {
    const who = (name && String(name).trim()) || 'there';
    return {
        subject: 'Your Helpado provider account is approved',
        html: `<div style="font-family:sans-serif;max-width:520px;margin:auto">
            <h2 style="color:#4FB584">Welcome to Helpado, ${escapeHtml(who)}!</h2>
            <p>Your provider account has been <strong>approved</strong>.</p>
            <p>You can now:</p>
            <ul>
                <li>Receive booking requests from customers</li>
                <li>Browse and apply to posted tasks</li>
                <li>Collect reviews from completed bookings</li>
            </ul>
            <p>Log in to get started.</p>
            <p style="color:#888;font-size:12px">Helpado</p>
        </div>`,
        text:
`Welcome to Helpado, ${who}!

Your provider account has been approved. You can now:
- Receive booking requests from customers
- Browse and apply to posted tasks
- Collect reviews from completed bookings

Log in to get started.

Helpado`
    };
}

/**
 * Pure: the helper request was declined. The admin's reason is sent as plain
 * text (escaped) so a stray "<" cannot change the mail. The account itself
 * stays active as a customer account.
 */
function helperRejectedEmail(name, reason) {
    const who = (name && String(name).trim()) || 'there';
    const why = String(reason || '').trim();
    return {
        subject: 'Your Helpado helper request',
        html: `<div style="font-family:sans-serif;max-width:520px;margin:auto">
            <h2 style="color:#2F855A">Hello ${escapeHtml(who)},</h2>
            <p>Thank you for wanting to help on Helpado. We could not approve your helper profile yet.</p>
            <p><strong>Reason:</strong><br>${escapeHtml(why).replace(/\n/g, '<br>')}</p>
            <p>Your account stays active, and you can keep booking help as a customer.
               You are welcome to update your profile and apply again.</p>
            <p style="color:#888;font-size:12px">Helpado</p>
        </div>`,
        text:
`Hello ${who},

Thank you for wanting to help on Helpado. We could not approve your helper profile yet.

Reason:
${why}

Your account stays active, and you can keep booking help as a customer. You are welcome to update your profile and apply again.

Helpado`
    };
}

module.exports = { sendEmail, isUndeliverable, providerApprovedEmail, helperRejectedEmail, escapeHtml };
