/**
 * PersonName.js — the name to show for another account.
 *
 * Deleting an account keeps its row (bookings and chats refer to it) and stores
 * one German placeholder as its name (backend ModerationService.ERASED_NAME).
 * That is data, not a text to show: every reader gets the label in their own
 * language, the same one as for an account that is gone altogether.
 */
sap.ui.define([], function () {
    "use strict";

    var ERASED_NAME = "Gelöschter Nutzer";

    function known(sName) {
        var s = String(sName || "").trim();
        return s === ERASED_NAME ? "" : s;
    }

    return {
        /** The name, or "" for a deleted or unknown account (an avatar then shows a figure, not "GN"). */
        known: known,
        /** The name, or the translated "Deleted user". */
        label: function (sName, oBundle) { return known(sName) || oBundle.getText("msgUnknownUser"); },
        initials: function (sName) {
            return known(sName).split(/\s+/).map(function (w) { return w.charAt(0); }).join("").substring(0, 2).toUpperCase();
        }
    };
});
