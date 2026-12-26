sap.ui.define([], function () {
    "use strict";

    var CLASS = "hhKeyboardUse", oFollowed;

    /**
     * The browser draws a focus frame whenever the app itself moves the focus, as after
     * every page change. On a phone that put a green box around the bell or the back
     * arrow. The frame is for people who move with the Tab key, so phones only show it
     * after that key (css/style.css); the next touch hides it again.
     */
    return {
        follow: function (oDoc) {
            if (oFollowed === oDoc) { return; }   // init() runs for every component instance
            oFollowed = oDoc;
            var oList = oDoc.documentElement.classList;
            oDoc.addEventListener("keydown", function (e) { if (e.key === "Tab") { oList.add(CLASS); } }, true);
            oDoc.addEventListener("pointerdown", function () { oList.remove(CLASS); }, true);
        }
    };
});
