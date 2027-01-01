/** Country and state names follow the app language; the saved values never change. */
sap.ui.define(["helphub/model/countryStates", "sap/base/i18n/ResourceBundle", "sap/ui/core/Core"], function (CountryStates, ResourceBundle, Core) {
    "use strict";

    var LANGS = ["en", "de", "tr", "ar"], COUNT = { DE: 16, AT: 9, CH: 26 }, sBefore;

    function bundle(sFile) {
        return ResourceBundle.create({ url: sap.ui.require.toUrl("helphub/i18n/" + sFile + ".properties"), async: false });
    }
    function setLang(s) { Core.getConfiguration().setLanguage(s); }
    function states(sLang, sCountry) { setLang(sLang); return CountryStates.getStates(sCountry, bundle("i18n_" + sLang)); }
    function name(a, sField, sValue) { return (a.filter(function (o) { return o[sField] === sValue; })[0] || {}).name; }

    QUnit.module("model/countryStates", {
        beforeEach: function () { sBefore = Core.getConfiguration().getLanguage(); },
        afterEach: function () { setLang(sBefore); }
    });

    QUnit.test("Every state of Germany, Austria and Switzerland has a name in all five files", function (assert) {
        ["i18n"].concat(LANGS.map(function (s) { return "i18n_" + s; })).forEach(function (sFile) {
            var oBundle = bundle(sFile);
            Object.keys(COUNT).forEach(function (sCountry) {
                var a = CountryStates.getStates(sCountry, oBundle);
                assert.strictEqual(a.length, COUNT[sCountry], sFile + " " + sCountry + ": all states");
                assert.deepEqual(a.filter(function (o) { return !o.name || /^state_/.test(o.name); }), [], sFile + " " + sCountry + ": no missing name");
                assert.strictEqual(new Set(a.map(function (o) { return o.name; })).size, a.length, sFile + " " + sCountry + ": no name twice");
            });
        });
    });

    QUnit.test("English shows exactly the saved value, so every code belongs to the right state", function (assert) {
        Object.keys(COUNT).forEach(function (sCountry) {
            assert.deepEqual(states("en", sCountry).filter(function (o) { return o.key !== o.name; }), [], sCountry);
        });
    });

    QUnit.test("The saved values are the same in every language", function (assert) {
        function keys(sLang, sCountry) { return states(sLang, sCountry).map(function (o) { return o.key; }).sort(); }
        function codes(sLang) { setLang(sLang); return CountryStates.getCountries().map(function (o) { return o.code; }).sort(); }
        LANGS.forEach(function (sLang) {
            ["DE", "AT", "CH", "US"].forEach(function (c) { assert.deepEqual(keys(sLang, c), keys("en", c), sLang + " " + c); });
            assert.deepEqual(codes(sLang), ["AE", "AT", "AU", "CA", "CH", "DE", "FR", "GB", "IN", "NL", "NZ", "PK", "US", "ZA"], sLang + " countries");
        });
    });

    QUnit.test("The names in each language", function (assert) {
        var m = { en: ["Germany", "Bavaria", "Vienna"], de: ["Deutschland", "Bayern", "Wien"], tr: ["Almanya", "Bavyera", "Viyana"], ar: ["ألمانيا", "بافاريا", "فيينا"] };
        LANGS.forEach(function (sLang) {
            assert.deepEqual([
                (setLang(sLang), name(CountryStates.getCountries(), "code", "DE")),
                name(states(sLang, "DE"), "key", "Bavaria"),
                name(states(sLang, "AT"), "key", "Vienna")
            ], m[sLang], sLang);
        });
    });

    QUnit.test("Both lists are in the order of the shown names", function (assert) {
        setLang("de");
        var a = CountryStates.getCountries().map(function (o) { return o.name; });
        assert.ok(a.indexOf("Neuseeland") < a.indexOf("Österreich") && a.indexOf("Österreich") < a.indexOf("Pakistan"), "Ö is sorted like O: " + a.join(", "));
        a = states("de", "AT").map(function (o) { return o.name; });
        assert.deepEqual(a, ["Burgenland", "Kärnten", "Niederösterreich", "Oberösterreich", "Salzburg", "Steiermark", "Tirol", "Vorarlberg", "Wien"]);
    });

    QUnit.test("A language without texts, and a browser without country names, show English", function (assert) {
        setLang("fr");
        assert.strictEqual(name(CountryStates.getCountries(), "code", "DE"), "Germany", "French reads English, like the rest of the app");
        var fn = Intl.DisplayNames;
        try {
            Intl.DisplayNames = undefined;
            setLang("de");
            assert.strictEqual(name(CountryStates.getCountries(), "code", "DE"), "Germany", "old browser");
        } finally { Intl.DisplayNames = fn; }
    });

    QUnit.test("Other countries keep their names; an unknown one has no states", function (assert) {
        assert.strictEqual(name(states("de", "FR"), "key", "Bretagne"), "Bretagne");
        assert.deepEqual(states("de", "XX"), []);
        assert.deepEqual(states("de", ""), []);
    });

    QUnit.test("The first country comes from the time zone, not from the browser language", function (assert) {
        assert.strictEqual(CountryStates.detectCountryCode("Europe/Berlin"), "DE");
        assert.strictEqual(CountryStates.detectCountryCode("Europe/Vienna"), "AT");
        assert.strictEqual(CountryStates.detectCountryCode("Europe/Zurich"), "CH");
        assert.strictEqual(CountryStates.detectCountryCode("America/New_York"), "DE", "Anywhere else: Germany");
        assert.strictEqual(CountryStates.detectCountryCode.toString().indexOf("navigator"), -1);
    });
});
