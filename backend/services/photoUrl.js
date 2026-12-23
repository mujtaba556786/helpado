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

function photoUrl(avatar) {
    if (!avatar) return '';
    if (!avatar.startsWith('/uploads/')) return avatar;
    const base = process.env.BACKEND_URL || process.env.API_BASE_URL || DEFAULT_BASE;
    return base.replace(/\/+$/, '') + avatar;
}

module.exports = { photoUrl };
