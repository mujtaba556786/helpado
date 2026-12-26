/**
 * "5 min ago" in the app's language, for tasks, notifications and reviews.
 *
 * These three each had their own copy with hardcoded English, and fell back to
 * toLocaleDateString([]), which follows the browser's language, not the app's.
 */
sap.ui.define(["sap/ui/core/format/DateFormat"], function (DateFormat) {
    "use strict";

    var MIN = 60, HOUR = 3600, DAY = 86400;

    return {
        /**
         * @param {sap.base.i18n.ResourceBundle} oBundle the app's texts
         * @param {string|Date} vDate when it happened
         * @param {int} [iMaxDays=7] older than this shows the date instead
         * @returns {string} "" for a missing or invalid date
         */
        format: function (oBundle, vDate, iMaxDays) {
            var oDate = vDate ? new Date(vDate) : null;
            if (!oDate || isNaN(oDate.getTime())) { return ""; }
            var iSec = Math.floor((Date.now() - oDate) / 1000);
            if (iSec < MIN)     { return oBundle.getText("timeJustNow"); }
            if (iSec < HOUR)    { return oBundle.getText("timeMinAgo", [Math.floor(iSec / MIN)]); }
            if (iSec < DAY)     { return oBundle.getText("timeHrAgo", [Math.floor(iSec / HOUR)]); }
            if (iSec < 2 * DAY) { return oBundle.getText("yesterday"); }
            if (iSec < (iMaxDays || 7) * DAY) { return oBundle.getText("timeDaysAgo", [Math.floor(iSec / DAY)]); }
            return this.shortDate(oDate);
        },

        /** "16:19": the 24 hours bookings use, whatever the browser is set to. */
        time: function (vDate) {
            return DateFormat.getTimeInstance({ pattern: "HH:mm" }).format(new Date(vDate));
        },

        /** "6 Jul", with the year once it is not this year. */
        shortDate: function (oDate) {
            var bThisYear = oDate.getFullYear() === new Date().getFullYear();
            return DateFormat.getDateInstance({ format: bThisYear ? "MMMd" : "yMMMd" }).format(oDate);
        }
    };
});
