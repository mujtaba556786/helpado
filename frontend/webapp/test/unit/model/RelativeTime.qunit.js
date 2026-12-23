sap.ui.define([
    "helphub/model/RelativeTime",
    "helphub/test/unit/helpers/withTexts"
], function (RelativeTime, withTexts) {
    "use strict";

    // Tasks, notifications and reviews said "5 min ago" in every language.

    var MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;

    function ago(sLang, iMs, iMax) {
        var oBundle = withTexts(sLang).getOwnerComponent().getModel().getResourceBundle();
        return RelativeTime.format(oBundle, new Date(Date.now() - iMs), iMax);
    }

    QUnit.module("RelativeTime");

    QUnit.test("German", function (assert) {
        assert.strictEqual(ago("de", 5000), "Gerade eben");
        assert.strictEqual(ago("de", 5 * MIN + 1000), "vor 5 Min.");
        assert.strictEqual(ago("de", 3 * HOUR + 1000), "vor 3 Std.");
        assert.strictEqual(ago("de", 25 * HOUR), "Gestern");
        assert.strictEqual(ago("de", 3 * DAY + 1000), "vor 3 Tagen");
    });

    QUnit.test("every language puts the number in", function (assert) {
        ["en", "de", "tr", "ar"].forEach(function (l) {
            [5 * MIN, 5 * HOUR, 5 * DAY].forEach(function (i) {
                var s = ago(l, i + 1000);
                assert.ok(s.indexOf("5") >= 0 && s.indexOf("{") < 0, l + ": " + s);
            });
        });
    });

    QUnit.test("older entries show a date; the limit can be raised", function (assert) {
        assert.notOk(/ago/.test(ago("en", 10 * DAY)), "10 days: date by default");
        assert.strictEqual(ago("en", 10 * DAY + 1000, 30), "10 days ago", "reviews count up to 30 days");
        assert.ok(/2020/.test(RelativeTime.shortDate(new Date(2020, 3, 9))), "another year is named");
    });

    QUnit.test("missing or invalid dates are empty", function (assert) {
        assert.strictEqual(RelativeTime.format(null, null), "");
        assert.strictEqual(RelativeTime.format(null, "not-a-date"), "");
    });
});
