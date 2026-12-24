/**
 * When a booking is possible, and when it is over. All times are German local
 * time: a booking says "24 December, 13:56" and nothing about a zone, and the
 * server's own clock runs in UTC.
 *
 * The app has the same rules in frontend/webapp/model/BookingRules.js, to warn
 * before sending. This side decides.
 */
const ZONE = 'Europe/Berlin';
const FORMAT = new Intl.DateTimeFormat('en-GB', {
    timeZone: ZONE, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
});

/** { day: '2026-12-24', time: '14:09' } in Germany at the given instant. */
function berlinNow(date = new Date()) {
    const p = {};
    for (const { type, value } of FORMAT.formatToParts(date)) p[type] = value;
    return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** Calendar day of a DATE column (mysql2 gives a Date at local midnight) or a string. */
function toDay(value) {
    if (!value) return null;
    if (value instanceof Date) {
        const two = n => String(n).padStart(2, '0');
        return `${value.getFullYear()}-${two(value.getMonth() + 1)}-${two(value.getDate())}`;
    }
    const m = /^\d{4}-\d{2}-\d{2}/.exec(String(value));
    return m ? m[0] : null;
}

/** '8:00' → '08:00'; null when there is no readable time. */
function toTime(value) {
    const m = /^(\d{1,2}):(\d{2})/.exec(String(value || ''));
    return m ? m[1].padStart(2, '0') + ':' + m[2] : null;
}

/** The start has been reached. Without a time the booking lasts until its day ends. */
function hasStarted(day, time, now = berlinNow()) {
    const d = toDay(day), t = toTime(time);
    if (!d) return false;
    if (d !== now.day) return d < now.day;
    return !!t && t <= now.time;
}

/** Does a day (and time, if given) lie within the hours a helper has set? */
function fitsHours(availability, day, time) {
    const slots = String(availability || '').toLowerCase().split(',').map(s => s.trim());
    const has = k => slots.includes(k);
    if (has('all_day')) return true;

    const d = toDay(day);
    if (d && has('weekdays') !== has('weekends')) {
        const [y, m, n] = d.split('-').map(Number);
        const weekend = [0, 6].includes(new Date(Date.UTC(y, m - 1, n)).getUTCDay());
        if (weekend !== has('weekends')) return false;
    }

    const t = toTime(time);
    const parts = ['morning', 'afternoon', 'evening', 'night'].filter(has);
    if (!t || !parts.length) return true;
    const h = Number(t.slice(0, 2));
    return parts.includes(h >= 6 && h < 12 ? 'morning' : h >= 12 && h < 17 ? 'afternoon' : h >= 17 && h < 22 ? 'evening' : 'night');
}

module.exports = { berlinNow, toDay, toTime, hasStarted, fitsHours };
