/**
 * What may leave the server about a person.
 *
 * The database rows hold more than any client needs (a password column, risk
 * and trust scores, exact home coordinates). Responses are built from the
 * allowlist below, so a column added later stays private until it is listed.
 */

const { withoutEmail } = require('./photoUrl');

// The signed-in user's own record, as login and /auth/me return it.
const OWN_USER_FIELDS = [
    'id', 'name', 'email', 'role', 'status', 'avatar', 'onboarded', 'bio',
    'rating', 'rate', 'phone', 'languages', 'years', 'availability', 'accepts_bookings', 'service_categories',
    'street_name', 'street_number', 'city', 'state', 'country', 'pincode', 'lat', 'lng',
    'terms_accepted_at', 'terms_version', 'subscription_plan'
];

function ownUser(row) {
    if (!row) return row;
    const out = {};
    for (const f of OWN_USER_FIELDS) if (row[f] !== undefined) out[f] = row[f];
    if (out.avatar) out.avatar = withoutEmail(out.avatar);
    if (row.email !== undefined) out.name_missing = nameMissing(row);
    return out;
}

/** Still the name we made up at sign-up: the part of the email before the @. */
function nameMissing({ name, email }) {
    const n = String(name || '').trim();
    return !n || n === String(email || '').split('@')[0];
}

/**
 * Two decimals is a grid of roughly 1 km: enough for a map pin and a distance,
 * not enough to find someone's front door. Missing coordinates stay null.
 */
function approxCoord(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

/** Exact location for the person who posted the task, approximate for everyone else. */
function taskForViewer(task, viewerId) {
    if (viewerId && String(task.poster_id) === String(viewerId)) return task;
    return { ...task, lat: approxCoord(task.lat), lng: approxCoord(task.lng) };
}

module.exports = { OWN_USER_FIELDS, ownUser, approxCoord, taskForViewer };
