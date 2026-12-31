sap.ui.define([], function () {
    "use strict";

    /**
     * sap.m.Input writes autocomplete="off" into every field and has no property for
     * anything else. This tells the browser what the field holds, so it can offer the
     * e-mail address, phone number or address the person has saved (WCAG 1.3.5).
     */
    return {
        /**
         * @param {sap.ui.core.mvc.View} oView view with the fields
         * @param {object} mFields field id -> value of the HTML attribute "autocomplete"
         */
        apply: function (oView, mFields) {
            Object.keys(mFields).forEach(function (sId) {
                var oInput = oView.byId(sId);
                var fnSet = function () {
                    var oDom = oInput.getFocusDomRef();
                    if (oDom) { oDom.setAttribute("autocomplete", mFields[sId]); }
                };
                oInput.addEventDelegate({ onAfterRendering: fnSet });
                fnSet();
            });
        }
    };
});
