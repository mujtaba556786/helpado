sap.ui.define([], function () {
    "use strict";

    var CLASS = "hhKeyboardUse", oFollowed;

    /**
     * The browser draws a focus frame whenever the app itself moves the focus, as after
     * every page change, and the theme draws one after every click. That put a green box
     * around the bell, the back arrow or the tab just pressed. The frame is for people who
     * move with the Tab key, so it only shows after that key (css/style.css); the next
     * touch or click hides it again.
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
