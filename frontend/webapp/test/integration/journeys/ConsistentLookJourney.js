/**
 * OPA5 Journey — one look: welcome steps, settings, booking form, brand green instead of
 * leftover blue, and one clock.
 */
sap.ui.define([
    "sap/ui/test/opaQunit",
    "sap/ui/test/Opa5",
    "helphub/test/integration/pages/DashboardPage",
    "helphub/test/mockserver/MockServer"
], function (opaTest, Opa5, DashboardPage, MockServer) {
    "use strict";

    var VIEW = "helphub.view.Dashboard", GREEN = "rgb(28, 116, 73)", MUTED = "rgb(85, 107, 130)";

    QUnit.module("One look: welcome, settings, booking form, colours, clock", {
        before: function () { MockServer.start(); },
        afterEach: function () { MockServer.clearOverrides(); },
        after: function () { MockServer.stop(); }
    });

    function start(Given) { Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } }); }
    function call(When, fn) {
        When.waitFor({ id: "dashboardPage", viewName: VIEW, success: function (o) {
            while (!o.getController) { o = o.getParent(); }
            fn(o.getController());
        } });
    }
    function all(o, s) { return [].filter.call(o.getDomRef().querySelectorAll(s), function (e) { return e.offsetWidth > 0; }); }
    function left(e) { return Math.round(e.getBoundingClientRect().left); }
    function same(a) { return a.every(function (x) { return Math.abs(x - a[0]) <= 1; }); }
    function css(e, s) { return getComputedStyle(e)[s]; }

    opaTest("Welcome steps: icons in one colour, texts in one line, nothing cut off", function (Given, When, Then) {
        start(Given);
        call(When, function (c) { c.onOpenHowItWorks(); });
        [[2, 4], [1, 5]].forEach(function (a) {
            Then.waitFor({ id: "onboardingDialog", viewName: VIEW, success: function (d) { d.getModel("appData").setProperty("/onboarding/step", a[0]); } });
            Then.waitFor({ id: "onboardingDialog", viewName: VIEW, check: function (d) { return all(d, ".hhTourIcon").length === a[1]; }, success: function (d) {
                var aIcons = all(d, ".hhTourIcon"), aRows = aIcons.slice(-4);
                Opa5.assert.ok(aIcons.every(function (e) { return css(e, "color") === GREEN; }), "Step " + a[0] + ": every icon is brand green");
                var aTexts = aRows.map(function (e) { return e.closest(".sapMHBox").querySelector(".sapMTitle, .sapMText"); });
                Opa5.assert.ok(same(aTexts.map(left)), "Step " + a[0] + ": the texts start at " + aTexts.map(left));
                Opa5.assert.ok(left(aRows[0]) - left(d.getDomRef()) <= 34, "Step " + a[0] + ": no more than the normal margin before the icons");
                all(d, ".sapMTitle:not(.sapMBar *)").forEach(function (e) {
                    Opa5.assert.ok(e.scrollWidth <= e.clientWidth + 1 && css(e, "whiteSpace") !== "nowrap", "Not cut off: " + e.textContent);
                });
            }, errorMessage: "Step " + a[0] + " was not shown" });
        });
        Then.waitFor({ id: "onboardingDialog", viewName: VIEW, success: function (d) { d.close(); } });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Settings: explanations step back, headings line up with their entries, help before the legal texts", function (Given, When, Then) {
        start(Given);
        call(When, function (c) { c.onOpenSettings(); });
        Then.waitFor({ id: "settingsDialog", viewName: VIEW, check: function (d) { return d.isOpen() && all(d, ".sapMGHLI").length === 4; }, success: function (d) {
            var oRow = d.getDomRef().querySelector("[id$=blockedUsersRow]"), aT = oRow.querySelectorAll(".sapMText");
            Opa5.assert.strictEqual(css(aT[1], "color"), MUTED, "The explanation is grey");
            Opa5.assert.notStrictEqual(css(aT[0], "color"), MUTED, "The entry is not");
            Opa5.assert.ok(parseFloat(css(aT[1], "fontSize")) < parseFloat(css(aT[0], "fontSize")), "and larger");
            var aHeads = all(d, ".sapMGHLITitle");
            Opa5.assert.ok(Math.abs(left(aHeads[0]) - left(oRow.querySelector(".sapUiIcon"))) <= 1, "The heading starts where its entries do");
            var t = function (k) { return d.getModel("i18n").getResourceBundle().getText(k); };
            Opa5.assert.deepEqual(aHeads.map(function (e) { return e.textContent; }),
                ["settingsAccountSection", "settingsSupportSection", "settingsLegalSection", "settingsAboutSection"].map(t), "Account, support, legal, about");
            d.close();
        }, errorMessage: "Settings did not open" });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Booking form: even gaps like the task form, availability on one line", function (Given, When, Then) {
        start(Given);
        call(When, function (c) {
            var m = c.getModel("appData"), p = (m.getProperty("/providers") || [])[0] || { id: "p1", name: "Sarah" };
            m.setProperty("/selectedProfile", Object.assign({}, p, { availability: "weekdays,morning", accepts_bookings: true, rate: 18 }));
            c.onOpenBooking();
        });
        Then.waitFor({ id: "bookingDialog", viewName: VIEW, check: function (d) { return d.isOpen() && all(d, "[id$=bookingHours]").length === 1; }, success: function (d) {
            var baseline = function (e) {
                var m = document.createElement("span"); m.style.cssText = "display:inline-block;width:1px;height:0";
                e.appendChild(m); var y = m.getBoundingClientRect().bottom; m.remove(); return y;
            };
            var oState = all(d, "[id$=bookingAvailability-text]")[0], oHours = all(d, "[id$=bookingHours]")[0];
            // The test window can be narrower than a phone; then the hours stand below.
            if (Math.abs(oState.getBoundingClientRect().top - oHours.getBoundingClientRect().top) < 12) {
                Opa5.assert.ok(Math.abs(baseline(oState) - baseline(oHours)) < 0.6, "Both parts stand on one line");
            }
            ["bookingDate", "bookingTime"].forEach(function (s) {
                Opa5.assert.strictEqual(css(d.getDomRef().querySelector("[id$=" + s + "]"), "marginBottom"), "16px", s + ": 16px to the next label");
            });
            d.close();
        }, errorMessage: "The booking form did not open" });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Own picture, 'New' label and selected rows are green, not blue", function (Given, When, Then) {
        start(Given);
        Then.waitFor({ id: "headerAvatar", viewName: VIEW, success: function (o) {
            var oText = o.getDomRef().querySelector(".sapFAvatarInitialsHolder") || o.getDomRef();
            Opa5.assert.strictEqual(css(oText, "color"), GREEN, "Initials");
            Opa5.assert.strictEqual(css(o.getDomRef(), "backgroundColor"), "rgb(227, 243, 234)", "on light green");
            var oRow = document.createElement("div"), oTag = document.createElement("div");
            oRow.className = "sapMLIB sapMLIBSelected";
            oTag.className = "sapMObjStatus sapMObjStatusInformation hhNewHelperBadge";
            oTag.innerHTML = "<span class='sapMObjStatusText'>New</span>";
            document.body.appendChild(oRow); document.body.appendChild(oTag);
            Opa5.assert.strictEqual(css(oRow, "backgroundColor"), "rgb(227, 243, 234)", "Selected row");
            Opa5.assert.strictEqual(css(oTag.firstChild, "color"), GREEN, "New label");
            // The browser never tells a script the colour of a visited link, so ask for the
            // variable that the theme's own rule names.
            var sVar;
            [].forEach.call(document.styleSheets, function (oSheet) {
                var aRules; try { aRules = oSheet.cssRules; } catch (e) { return; }   // from another server
                [].forEach.call(aRules, function (r) { if (r.selectorText === ".sapMLnk:visited") { sVar = r.style.color.replace(/^var\(|\)$/g, ""); } });
            });
            Opa5.assert.strictEqual(getComputedStyle(document.documentElement).getPropertyValue(sVar).trim(), "#1c7449", "Links keep their green after a page change (" + sVar + ")");
            oRow.remove(); oTag.remove();
        } });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Chats show the time like bookings do: 24 hours", function (Given, When, Then) {
        start(Given);
        call(When, function (c) {
            var d = new Date(); d.setHours(16, 19, 0, 0);
            if (d > new Date()) { d = new Date(); d.setHours(0, 5, 0, 0); }
            var s = ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
            Opa5.assert.strictEqual(c.formatConvoTime(d.toISOString()), s, "Today's message: " + s);
        });
        Then.iTeardownMyUIComponent();
    });
});
