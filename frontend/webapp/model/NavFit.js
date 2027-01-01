sap.ui.define([], function () {
    "use strict";

    var SMALLEST = 0.6;

    /**
     * Android enlarges text, but the five entries of the bottom menu keep their width:
     * at 1.3x "Kaydedilenler" lost its end and touched its neighbour. All labels of one
     * menu get the same smaller size, only as small as the longest one needs.
     */
    return {

        /** Measures the labels of one menu and sets --hhNavFit on it (style.css). */
        fit: function (oRow) {
            if (!oRow || !oRow.offsetWidth) { return 1; }   // on a page that is not shown
            oRow.style.removeProperty("--hhNavFit");
            var fFit = 1;
            Array.prototype.forEach.call(oRow.querySelectorAll(".sapMBtnContent"), function (oLabel) {
                if (oLabel.clientWidth && oLabel.scrollWidth > oLabel.clientWidth) {
                    fFit = Math.min(fFit, oLabel.clientWidth / oLabel.scrollWidth);
                }
            });
            if (fFit < 1) {
                fFit = Math.max(SMALLEST, Math.floor(fFit * 100 - 1) / 100);   // widths are rounded to whole pixels
                oRow.style.setProperty("--hhNavFit", fFit);
            }
            return fFit;
        },

        /** Keeps the menu fitting: new language, turned phone, page shown again. */
        follow: function (oRow) {
            var iFrame = 0, oSize = null, that = this;
            function later() {
                cancelAnimationFrame(iFrame);
                iFrame = requestAnimationFrame(function () { that.fit(oRow.getDomRef()); });
            }
            oRow.findAggregatedObjects(true, function (o) { return o.isA("sap.m.Button"); }).forEach(function (oBtn) {
                oBtn.addEventDelegate({ onAfterRendering: later });
            });
            oRow.addEventDelegate({ onAfterRendering: function () {
                if (oSize) { oSize.disconnect(); }
                // Its width also changes from 0 when the page comes back.
                oSize = window.ResizeObserver ? new ResizeObserver(later) : null;
                if (oSize) { oSize.observe(oRow.getDomRef()); }
                later();
            } });
        }
    };
});
