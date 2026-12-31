/**
 * Every form field needs a name for screen readers. A label above a field is only text
 * until it points at the field (labelFor) or the field points at it (ariaLabelledBy).
 */
sap.ui.define([], function () {
    "use strict";

    QUnit.module("Accessibility — names of form fields, contrast");

    var FILES = ["Login.view", "Dashboard.view"].concat(["PostTaskDialog", "BookingDialog", "RatingDialog", "FeedbackDialog",
        "ReportDialog", "ExpertFiltersPopover", "TermsAcceptanceDialog", "TaskDetailDialog", "DmChatDialog", "SettingsDialog",
        "ProfileDialog", "OnboardingDialog"].map(function (s) { return "fragments/" + s + ".fragment"; }));
    var FIELDS = ["Input", "TextArea", "Select", "ComboBox", "MultiComboBox", "DatePicker", "TimePicker", "Switch", "CheckBox",
        "RadioButtonGroup", "SegmentedButton"];
    // No label on screen; the browser reads the placeholder as the name.
    var BY_PLACEHOLDER = ["dmInput"];

    function text(sPath) {
        return fetch("../../" + sPath).then(function (r) {
            if (!r.ok) { throw new Error(sPath + ": " + r.status); }
            return r.text();
        });
    }
    function contrast(a, b) {
        function lum(sHex) {
            return [1, 3, 5].reduce(function (f, i, n) {
                var c = parseInt(sHex.substr(i, 2), 16) / 255;
                return f + [0.2126, 0.7152, 0.0722][n] * (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
            }, 0);
        }
        var x = lum(a), y = lum(b);
        return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    }

    FILES.forEach(function (sFile) {
        QUnit.test(sFile + ": every field has a name, every reference exists", function (assert) {
            return text("view/" + sFile + ".xml").then(function (sXml) {
                var aAll = Array.from(new DOMParser().parseFromString(sXml, "text/xml").getElementsByTagName("*"));
                var aIds = aAll.map(function (e) { return e.getAttribute("id"); });
                var aFor = aAll.map(function (e) { return e.getAttribute("labelFor"); }).filter(Boolean);
                var aBy = aAll.reduce(function (a, e) { return a.concat((e.getAttribute("ariaLabelledBy") || "").split(" ").filter(Boolean)); }, []);
                var aBad = aAll.filter(function (e) {
                    var sId = e.getAttribute("id");
                    return FIELDS.indexOf(e.localName) >= 0 && aFor.indexOf(sId) < 0 && !e.getAttribute("ariaLabelledBy") && BY_PLACEHOLDER.indexOf(sId) < 0;
                }).map(function (e) { return e.localName + " " + (e.getAttribute("id") || "without id"); });
                assert.ok(aAll.length > 5, aAll.length + " elements read");
                assert.deepEqual(aBad, [], "no field without a name");
                assert.deepEqual(aFor.concat(aBy).filter(function (s) { return aIds.indexOf(s) < 0; }), [], "no reference into nothing");
            });
        });
    });

    QUnit.test("small coloured text is readable (4.5:1)", function (assert) {
        return Promise.all([text("css/style.css"), text("site/sicherheit.html")]).then(function (a) {
            var sBadge = /\.fiSponsoredBadge\.sapMObjStatus \.sapMObjStatusIcon \{ color: (#[0-9a-f]{6})/.exec(a[0])[1];
            var sGreen = /--green: (#[0-9a-fA-F]{6})/.exec(a[1])[1], sBrand = /--hhBrand: (#[0-9a-f]{6})/.exec(a[0])[1];
            [["Sponsored on white", sBadge, "#ffffff"], ["Sponsored on a pressed card", sBadge, "#e3f3ea"], ["Switch", sBrand, "#ffffff"],
                ["Safety page heading", sGreen, "#f9fcf5"], ["Safety page box", sGreen, "#E6F4EC"]].forEach(function (c) {
                assert.ok(contrast(c[1], c[2]) >= 4.5, c[0] + ": " + contrast(c[1], c[2]).toFixed(2));
            });
        });
    });
});
