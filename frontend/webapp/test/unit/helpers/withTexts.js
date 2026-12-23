/**
 * Gives a mixin the controller plumbing it needs to look up texts, backed by
 * the app's REAL bundle for a language. A made-up bundle would pass even if a
 * key were missing or its {0} were lost in translation.
 */
sap.ui.define(["sap/base/i18n/ResourceBundle"], function (ResourceBundle) {
    "use strict";

    var mBundles = {};

    function bundle(sLang) {
        if (!mBundles[sLang]) {
            mBundles[sLang] = ResourceBundle.create({
                url: sap.ui.require.toUrl("helphub/i18n/i18n_" + sLang + ".properties"), async: false
            });
        }
        return mBundles[sLang];
    }

    /** @returns {object} a stand-in controller made of the given mixins */
    return function withTexts(sLang) {
        var oI18n = { getResourceBundle: function () { return bundle(sLang); } };
        var aMixins = Array.prototype.slice.call(arguments, 1);
        return Object.assign.apply(Object, [{}].concat(aMixins, {
            getOwnerComponent: function () { return { getModel: function () { return oI18n; } }; }
        }));
    };
});
