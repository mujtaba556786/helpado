/**
 * When a booking is possible, and when it is over. The server decides
 * (backend/services/bookingRules.js, same rules); the app uses this to warn
 * before sending and to sort bookings into upcoming and past.
 *
 * Bookings are German local time, whatever the device is set to.
 */
sap.ui.define([], function () {
    "use strict";

    var oFormat = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Europe/Berlin", hourCycle: "h23",
        year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit"
    });
    var PARTS = ["morning", "afternoon", "evening", "night"];

    var Rules = {
        /** { day: "2026-12-24", time: "14:09" } in Germany at the given instant. */
        berlinNow: function (oDate) {
            var p = {};
            oFormat.formatToParts(oDate || new Date()).forEach(function (o) { p[o.type] = o.value; });
            return { day: p.year + "-" + p.month + "-" + p.day, time: p.hour + ":" + p.minute };
        },

        toDay: function (vDate) {
            var a = /^\d{4}-\d{2}-\d{2}/.exec(String(vDate || ""));
            return a ? a[0] : null;
        },

        /** "8:00" → "08:00"; null when there is no readable time. */
        toTime: function (sTime) {
            var a = /^(\d{1,2}):(\d{2})/.exec(String(sTime || ""));
            return a ? ("0" + a[1]).slice(-2) + ":" + a[2] : null;
        },

        /** The start has been reached. Without a time the booking lasts until its day ends. */
        hasStarted: function (vDay, sTime, oNow) {
            var sDay = Rules.toDay(vDay), t = Rules.toTime(sTime);
            oNow = oNow || Rules.berlinNow();
            if (!sDay) { return false; }
            if (sDay !== oNow.day) { return sDay < oNow.day; }
            return !!t && t <= oNow.time;
        },

        /** What a helper has set: ["weekdays", "morning"]; [] when nothing narrows it down. */
        hours: function (sAvailability) {
            var aSlots = String(sAvailability || "").toLowerCase().split(",").map(function (s) { return s.trim(); });
            var has = function (k) { return aSlots.indexOf(k) >= 0; };
            if (has("all_day")) { return ["all_day"]; }
            var aDays = ["weekdays", "weekends"].filter(has), aParts = PARTS.filter(has);
            var aAll = (aDays.length === 2 ? [] : aDays).concat(aParts.length === 4 ? [] : aParts);
            return aAll.length ? aAll : (aDays.length || aParts.length ? ["all_day"] : []);
        },

        /** Does a day (and time, if given) lie within the hours a helper has set? */
        fitsHours: function (sAvailability, vDay, sTime) {
            var aHours = Rules.hours(sAvailability), sDay = Rules.toDay(vDay), t = Rules.toTime(sTime);
            var has = function (k) { return aHours.indexOf(k) >= 0; };
            if (sDay && (has("weekdays") || has("weekends"))) {
                var a = sDay.split("-");
                var bWeekend = [0, 6].indexOf(new Date(Date.UTC(+a[0], a[1] - 1, +a[2])).getUTCDay()) >= 0;
                if (bWeekend !== has("weekends")) { return false; }
            }
            if (!t || !PARTS.some(has)) { return true; }
            var h = parseInt(t, 10);
            return has(h >= 6 && h < 12 ? "morning" : h >= 12 && h < 17 ? "afternoon" : h >= 17 && h < 22 ? "evening" : "night");
        }
    };

    return Rules;
});
