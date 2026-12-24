sap.ui.define(["helphub/model/PersonName", "helphub/controller/mixins/ProfileMixin", "sap/base/i18n/ResourceBundle"], function (PersonName, ProfileMixin, ResourceBundle) {
    "use strict";

    var ERASED = "Gelöschter Nutzer";   // backend/services/ModerationService.js, ERASED_NAME
    var oBundle = { getText: function (k) { return "<" + k + ">"; } };

    QUnit.module("model/PersonName — deleted and unknown accounts");

    QUnit.test("The stored placeholder and a missing name give the same translated label", function (assert) {
        [ERASED, " " + ERASED + " ", "", "  ", null, undefined].forEach(function (s) {
            assert.strictEqual(PersonName.label(s, oBundle), "<msgUnknownUser>", JSON.stringify(s));
            assert.strictEqual(PersonName.initials(s), "", "and no initials");
        });
    });

    QUnit.test("Real names stay as they are", function (assert) {
        assert.strictEqual(PersonName.label(" Anna Maria Krüger ", oBundle), "Anna Maria Krüger");
        assert.strictEqual(PersonName.initials("Anna  Maria Krüger"), "AM");
        assert.strictEqual(PersonName.label("Gelöschter Nutzername", oBundle), "Gelöschter Nutzername", "only the exact placeholder counts");
    });

    QUnit.test("A review by a deleted account", function (assert) {
        var oSelf = { getOwnerComponent: function () { return { getModel: function () { return { getResourceBundle: function () { return oBundle; } }; } }; } };
        var a = ProfileMixin._formatReviews.call(oSelf, [{ reviewer_name: ERASED, stars: 5 }, { reviewer_name: "Max Kunde", stars: 4 }]);
        assert.strictEqual(a[0].reviewer_name, "<msgUnknownUser>");
        assert.strictEqual(a[0].reviewer_initials, "", "no letters made from the placeholder");
        assert.strictEqual(a[1].reviewer_name + a[1].reviewer_initials, "Max KundeMK");
    });

    ["en", "de", "tr", "ar"].forEach(function (sLang) {
        QUnit.test("Label in " + sLang, function (assert) {
            var s = ResourceBundle.create({ url: sap.ui.require.toUrl("helphub/i18n/i18n_" + sLang + ".properties"), async: false }).getText("msgUnknownUser");
            assert.strictEqual(s, { en: "Deleted user", de: ERASED, tr: "Silinmiş kullanıcı", ar: "مستخدم محذوف" }[sLang]);
        });
    });
});
