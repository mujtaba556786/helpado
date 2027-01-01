sap.ui.define([
    "helphub/model/ApiError",
    "sap/base/i18n/ResourceBundle"
], function (ApiError, ResourceBundle) {
    "use strict";

    QUnit.module("model/ApiError — what the server refused, in the user's language");

    ["en", "de", "tr", "ar"].forEach(function (sLang) {
        QUnit.test("every code has a text: " + sLang, function (assert) {
            var oBundle = ResourceBundle.create({ url: "../../i18n/i18n.properties", locale: sLang, async: false, supportedLocales: ["", "en", "de", "tr", "ar"], fallbackLocale: "en" });
            Object.keys(ApiError.KEYS).forEach(function (sCode) {
                assert.ok(oBundle.hasText(ApiError.KEYS[sCode]), sCode + ": " + ApiError.known(oBundle, sCode));
            });
        });
    });

    QUnit.test("the English text of the server is never shown", function (assert) {
        var oBundle = { getText: function (s) { return "<" + s + ">"; } };
        assert.strictEqual(ApiError.text(oBundle, { error: "Invalid code.", code: "code_invalid" }, "x"), "<loginErrCode>");
        assert.strictEqual(ApiError.text(oBundle, { error: "Something rare" }, "errFailed"), "<errFailed>");
        assert.strictEqual(ApiError.text(oBundle, { error: "New", code: "from_a_newer_server" }, "errFailed"), "<errFailed>");
        assert.strictEqual(ApiError.text(oBundle, null, "errFailed"), "<errFailed>");
    });

    QUnit.test("no screen shows the text of the server", function (assert) {
        var aFiles = ["Login.controller", "Dashboard.controller", "mixins/BookingMixin", "mixins/TaskMixin", "mixins/ProfileMixin",
            "mixins/TrustSafetyMixin", "mixins/FeedbackMixin", "mixins/DmMixin"];
        return Promise.all(aFiles.map(function (s) {
            return fetch("../../controller/" + s + ".js").then(function (r) { return r.text(); }).then(function (t) {
                assert.ok(t.length > 500 && !/oData\.error/.test(t), s);
            });
        }));
    });
});
