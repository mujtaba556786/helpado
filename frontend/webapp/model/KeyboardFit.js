sap.ui.define([], function () {
    "use strict";

    // Browser bars also change the visible height; a keyboard is taller than this.
    var MIN_KEYBOARD = 120;

    /**
     * iPhones do not make the page smaller for the keyboard, they push all of it up.
     * In the chat that moved the name and the messages off the screen. This keeps a
     * full-screen dialog inside the part that is still visible. Android and desktop
     * browsers resize the page themselves, so nothing is changed there.
     */
    return {

        /** Visible area while the keyboard covers part of the window, otherwise null. */
        area: function (oWin) {
            var oView = oWin.visualViewport;
            if (!oView || Math.abs(oView.scale - 1) > 0.01) { return null; }   // zoomed in by hand
            if (oWin.innerHeight - oView.height < MIN_KEYBOARD) { return null; }
            return { top: Math.max(0, Math.round(oView.offsetTop)), height: Math.round(oView.height) };
        },

        /**
         * @param {sap.m.Dialog} oDialog full-screen dialog with the class hhKeyboardFit
         * @param {function} fnChanged called after the dialog got a new size
         * @param {Window} [oWin] for the tests
         * @returns {function} stops following the keyboard
         */
        follow: function (oDialog, fnChanged, oWin) {
            oWin = oWin || window;
            var oView = oWin.visualViewport;
            if (!oView) { return function () {}; }
            var sLast = "";

            function apply() {
                var oDom = oDialog.getDomRef();
                if (!oDom) { return; }
                var oArea = oDialog.getStretch() ? this.area(oWin) : null;
                // The dialog fits now, so the page does not need to stay pushed up.
                if (oArea && oWin.scrollY) { oWin.scrollTo(0, 0); }
                var sNow = oArea ? oArea.top + "/" + oArea.height : "";
                if (sNow === sLast) { return; }
                sLast = sNow;
                oDom.toggleAttribute("data-hhkeyboard", !!oArea);
                oDom.style.setProperty("--hhVisibleTop", oArea ? oArea.top + "px" : "");
                oDom.style.setProperty("--hhVisibleHeight", oArea ? oArea.height + "px" : "");
                fnChanged();
            }
            var fnApply = apply.bind(this);
            oView.addEventListener("resize", fnApply);
            oView.addEventListener("scroll", fnApply);
            // UI5 writes the style again when it renders the dialog.
            var oDelegate = { onAfterRendering: function () { sLast = ""; fnApply(); } };
            oDialog.addEventDelegate(oDelegate);
            fnApply();

            return function () {
                oView.removeEventListener("resize", fnApply);
                oView.removeEventListener("scroll", fnApply);
                oDialog.removeEventDelegate(oDelegate);
                var oDom = oDialog.getDomRef();
                if (oDom) { oDom.removeAttribute("data-hhkeyboard"); }
            };
        }
    };
});
