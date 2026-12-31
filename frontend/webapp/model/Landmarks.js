sap.ui.define([], function () {
    "use strict";

    /**
     * Lets screen readers jump to the main area and the menu (WCAG 1.3.1).
     * Not done with sap.m.PageAccessibleLandmarkInfo: with it UI5 draws header and footer
     * as div, and the styles for the iPhone notch and the menu need the real tags.
     */
    function onDraw(oControl, fnSet) {
        oControl.addEventDelegate({ onAfterRendering: fnSet });
        fnSet();
    }

    return {
        /** @param {sap.m.Page[]} aPages pages whose content is the main area */
        main: function (aPages) {
            aPages.forEach(function (oPage) {
                onDraw(oPage, function () {
                    var oDom = oPage.getDomRef("cont");
                    if (oDom) { oDom.setAttribute("role", "main"); }
                });
            });
        },

        /**
         * @param {sap.ui.core.Control} oControl box around the menu entries
         * @param {string} sLabel name of the menu
         */
        menu: function (oControl, sLabel) {
            onDraw(oControl, function () {
                var oDom = oControl.getDomRef();
                if (oDom) { oDom.setAttribute("role", "navigation"); oDom.setAttribute("aria-label", sLabel); }
            });
        }
    };
});
