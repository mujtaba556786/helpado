/**
 * Address a client can load a stored profile photo from.
 *
 * Cloudinary and social photos are full URLs and pass through. Photos on the
 * server's own disk are stored as "/uploads/…" and need the public host in
 * front, because the mobile app does not run on this origin. One helper for
 * every response: tasks and chats once hard-coded http://localhost:3000, so
 * those photos only ever loaded on the developer's machine.
 */
const DEFAULT_BASE = 'https://helphub-production.up.railway.app';

/**
 * Accounts without a photo used to get a cartoon whose address held their email
 * (…/svg?seed=someone@example.org), and the public helper list handed it out.
 * Such an address never leaves the server; the clients show initials instead.
 */
function withoutEmail(avatar) {
    return /^https?:\/\/api\.dicebear\.com\/.*(@|%40)/i.test(avatar || '') ? '' : avatar;
}

function photoUrl(stored) {
    const avatar = withoutEmail(stored);
    if (!avatar) return '';
    if (!avatar.startsWith('/uploads/')) return avatar;
    const base = process.env.BACKEND_URL || process.env.API_BASE_URL || DEFAULT_BASE;
    return base.replace(/\/+$/, '') + avatar;
}

module.exports = { photoUrl, withoutEmail };
