/**
 * What the server refused, in the user's language. The server's own text is
 * English and is never shown: a code we know has its own sentence, for anything
 * else the caller names the sentence that fits what was being done.
 */
sap.ui.define([], function () {
    "use strict";

    var KEYS = {
        // sign-in
        code_invalid: "loginErrCode", code_expired: "loginErrExpired",
        mail_failed: "loginErrMail", too_many_attempts: "loginErrTooMany",
        // bookings
        helper_paused: "helperPausedNote", in_past: "bookingErrPast",
        outside_hours: "bookingErrHours", booking_expired: "bookingErrExpired",
        booking_started: "bookingErrStarted",
        // tasks
        task_own: "taskErrOwn", task_not_open: "taskErrNotOpen",
        task_applied: "taskErrApplied", task_missing: "taskErrMissing",
        task_limit: "taskErrLimit", task_duplicate: "taskErrDuplicate",
        // profile and reviews
        category_limit: "profileErrCategories", postal_code: "profileErrPostal",
        review_not_booked: "reviewErrNotBooked", review_removed: "reviewErrRemoved"
    };

    /** "" for a code we do not know. */
    function known(oBundle, sCode) {
        return KEYS[sCode] ? oBundle.getText(KEYS[sCode]) : "";
    }

    return {
        KEYS: KEYS,
        known: known,
        text: function (oBundle, oData, sFallbackKey) {
            return known(oBundle, oData && oData.code) || oBundle.getText(sFallbackKey);
        }
    };
});
