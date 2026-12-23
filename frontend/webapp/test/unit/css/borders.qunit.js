/**
 * A border without a colour takes the TEXT colour. "border: 1px solid" on the
 * cards therefore drew near-black outlines round every tile, task and helper.
 */
sap.ui.define([], function () {
    "use strict";

    QUnit.module("style.css — borders and theme colours");

    function css() {
        return fetch("../../css/style.css").then(function (r) { return r.text(); })
            .then(function (s) { return s.replace(/\/\*[\s\S]*?\*\//g, ""); });
    }
    function luminance(sHex) {
        var a = [1, 3, 5].map(function (i) {
            var c = parseInt(sHex.substr(i, 2), 16) / 255;
            return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
        });
        return a[0] * 0.2126 + a[1] * 0.7152 + a[2] * 0.0722;
    }
    function contrast(a, b) {
        var x = luminance(a), y = luminance(b);
        return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    }

    QUnit.test("every drawn border names its colour", function (assert) {
        return css().then(function (s) {
            var aAll = s.match(/border(-[a-z-]+)?\s*:[^;}]*(solid|dashed)[^;}]*/g) || [];
            var aBad = aAll.filter(function (d) { return !/#|rgb|var\(|transparent/.test(d); });
            assert.ok(aAll.length > 5, aAll.length + " borders checked");
            assert.deepEqual(aBad, [], "none falls back to the text colour");
        });
    });

    QUnit.test("theme text colours are readable (4.5:1), field outlines visible (3:1)", function (assert) {
        return css().then(function (s) {
            function v(sName) { return (new RegExp("--" + sName + ":\\s*(#[0-9a-fA-F]{6})").exec(s) || [])[1]; }
            ["sapButton_TextColor", "sapButton_Lite_TextColor", "sapButton_Hover_TextColor", "sapButton_Reject_TextColor",
                "sapPositiveTextColor", "sapButton_Emphasized_Background", "sapButton_Emphasized_Hover_Background"].forEach(function (sName) {
                assert.ok(contrast(v(sName), "#ffffff") >= 4.5, sName + " " + v(sName) + " against white: " + contrast(v(sName), "#ffffff").toFixed(2));
            });
            assert.ok(contrast(v("sapButton_Accept_TextColor"), v("sapButton_Accept_Background")) >= 4.5, "accept button");
            assert.ok(contrast(v("sapField_BorderColor"), "#ffffff") >= 3, "field outline " + contrast(v("sapField_BorderColor"), "#ffffff").toFixed(2));
        });
    });
});
