/**
 * The sign-in e-mail, and the page behind a link that no longer works, in the
 * four languages of the app. Plain functions, so they can be tested without a
 * server. Sending lives in MailService.
 */
const LANGS = ['de', 'en', 'tr', 'ar'];   // the first one is the default

const TEXTS = {
    de: {
        subject: 'Dein Helpado-Anmeldecode: {code}',
        intro: 'So meldest du dich an. Link und Code gelten 15 Minuten und nur einmal.',
        web: 'Im Browser: Tippe auf den Knopf.', webText: 'Im Browser, öffne diesen Link:',
        button: 'Bei Helpado anmelden',
        app: 'In der App: Gib diesen Code ein:',
        ignore: 'Du wolltest dich nicht anmelden? Dann kannst du diese E-Mail einfach ignorieren.',
        linkExpired: 'Dieser Anmeldelink ist abgelaufen. Links gelten 15 Minuten.',
        linkBusy: 'Zu viele Versuche. Bitte öffne den Link in 15 Minuten noch einmal oder fordere einen neuen an.',
        linkInvalid: 'Dieser Anmeldelink ist ungültig oder wurde schon benutzt.',
        newLink: 'Neuen Link anfordern'
    },
    en: {
        subject: 'Your Helpado sign-in code: {code}',
        intro: 'This is how you sign in. The link and the code are valid for 15 minutes and work only once.',
        web: 'On the web: tap the button.', webText: 'On the web, open this link:',
        button: 'Sign in to Helpado',
        app: 'In the app: enter this code:',
        ignore: "If you didn't request this, you can safely ignore this email.",
        linkExpired: 'This sign-in link has expired. Links are valid for 15 minutes.',
        linkBusy: 'Too many attempts. Please open the link again in 15 minutes, or request a new one.',
        linkInvalid: 'This sign-in link is invalid or has already been used.',
        newLink: 'Request a new link'
    },
    tr: {
        subject: 'Helpado giriş kodun: {code}',
        intro: 'Böyle giriş yaparsın. Bağlantı ve kod 15 dakika geçerlidir ve yalnızca bir kez kullanılabilir.',
        web: 'Tarayıcıda: Düğmeye dokun.', webText: 'Tarayıcıda bu bağlantıyı aç:',
        button: "Helpado'ya giriş yap",
        app: 'Uygulamada: Bu kodu gir:',
        ignore: 'Bunu sen istemediysen bu e-postayı yok sayabilirsin.',
        linkExpired: 'Bu giriş bağlantısının süresi doldu. Bağlantılar 15 dakika geçerlidir.',
        linkBusy: 'Çok fazla deneme. Lütfen bağlantıyı 15 dakika sonra tekrar aç veya yeni bir bağlantı iste.',
        linkInvalid: 'Bu giriş bağlantısı geçersiz veya daha önce kullanılmış.',
        newLink: 'Yeni bağlantı iste'
    },
    ar: {
        subject: 'رمز تسجيل الدخول إلى Helpado: {code}',
        intro: 'هكذا تسجّل الدخول. الرابط والرمز صالحان لمدة 15 دقيقة ولمرة واحدة فقط.',
        web: 'في المتصفح: اضغط على الزر.', webText: 'في المتصفح، افتح هذا الرابط:',
        button: 'تسجيل الدخول إلى Helpado',
        app: 'في التطبيق: أدخل هذا الرمز:',
        ignore: 'إذا لم تطلب ذلك، يمكنك تجاهل هذه الرسالة.',
        linkExpired: 'انتهت صلاحية رابط تسجيل الدخول. الروابط صالحة لمدة 15 دقيقة.',
        linkBusy: 'محاولات كثيرة جدًا. يرجى فتح الرابط مرة أخرى بعد 15 دقيقة أو طلب رابط جديد.',
        linkInvalid: 'رابط تسجيل الدخول غير صالح أو تم استخدامه من قبل.',
        newLink: 'طلب رابط جديد'
    }
};

/** The language chosen in the app, else the one of the browser or phone, else German. */
function pickLang(req, lang) {
    if (LANGS.includes(lang)) return lang;
    return req.acceptsLanguages(LANGS) || LANGS[0];
}

const dirOf = lang => (lang === 'ar' ? 'rtl' : 'ltr');

function signInMail(lang, magicUrl, code) {
    const t = TEXTS[lang];
    return {
        subject: t.subject.replace('{code}', code),
        html:
`<div lang="${lang}" dir="${dirOf(lang)}" style="font-family:sans-serif;max-width:420px;margin:auto">
    <h2 style="color:#1c7449">Helpado</h2>
    <p>${t.intro}</p>
    <p style="margin:8px 0 4px;color:#555"><strong>${t.web}</strong></p>
    <a href="${magicUrl}" style="display:inline-block;padding:12px 28px;background:#1c7449;color:#fff;border-radius:8px;text-decoration:none;font-weight:bold;font-size:16px;margin:8px 0 16px">${t.button}</a>
    <p style="margin:8px 0 4px;color:#555"><strong>${t.app}</strong></p>
    <p style="font-size:32px;font-weight:bold;letter-spacing:6px;color:#0f172a;margin:4px 0 16px"><span dir="ltr">${code}</span></p>
    <p style="color:#666;font-size:12px">${t.ignore}</p>
</div>`,
        // Plain-text alternative. An HTML-only message is a long-standing spam signal:
        // filters expect multipart/alternative, and a login mail that is one button and
        // one big number with no text part looks a lot like phishing. Resend builds the
        // multipart message when both `html` and `text` are supplied.
        text: ['Helpado', t.intro, `${t.webText}\n${magicUrl}`, `${t.app}\n${code}`, t.ignore].join('\n\n')
    };
}

/** @param {string} reason 'expired' or 'busy' (too many attempts), anything else counts as invalid */
function linkProblemPage(lang, reason, appUrl) {
    const t = TEXTS[lang];
    return `<!DOCTYPE html>
<html lang="${lang}" dir="${dirOf(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Helpado</title></head>
<body style="font-family:sans-serif;text-align:center;padding:40px">
<h2 style="color:#1c7449">Helpado</h2><p>${{ expired: t.linkExpired, busy: t.linkBusy }[reason] || t.linkInvalid}</p>
<p><a href="${appUrl}/index.html">${t.newLink}</a></p>
</body></html>`;
}

module.exports = { LANGS, TEXTS, pickLang, signInMail, linkProblemPage };
