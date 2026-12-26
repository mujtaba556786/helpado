/**
 * OPA5 Journey — on a phone every short list (distance, language, state, country,
 * category, report reason) opens as a dropdown at its field, not as a full-screen dialog.
 */
sap.ui.define([
    "sap/ui/test/opaQunit",
    "sap/ui/test/Opa5",
    "sap/ui/test/actions/Press",
    "sap/ui/Device",
    "helphub/test/integration/pages/DashboardPage",
    "helphub/test/mockserver/MockServer"
], function (opaTest, Opa5, Press, Device, DashboardPage, MockServer) {
    "use strict";

    var VIEW = "helphub.view.Dashboard", bPhone, bDesktop;

    QUnit.module("Lists open as a dropdown on phones", {
        before: function () { MockServer.start(); },
        beforeEach: function () {
            bPhone = Device.system.phone; bDesktop = Device.system.desktop;
            Device.system.phone = true; Device.system.desktop = false;
        },
        afterEach: function () { Device.system.phone = bPhone; Device.system.desktop = bDesktop; },
        after: function () { MockServer.stop(); }
    });

    function start(Given) { Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } }); }
    function ctrl(o) { while (!o.getController) { o = o.getParent(); } return o.getController(); }
    function run(When, fn) { When.waitFor({ id: "dashboardPage", viewName: VIEW, success: function (o) { fn(ctrl(o)); } }); }

    // Opens the list, checks where it sits, picks the last entry.
    function check(When, Then, sId, iMin) {
        var oSelect;
        When.waitFor({ id: sId, viewName: VIEW, actions: new Press(), errorMessage: sId + " cannot be pressed" });
        Then.waitFor({
            id: sId, viewName: VIEW,
            check: function (o) { return o.isOpen() && o.getPicker().oPopup.getOpenState() === "OPEN"; },
            success: function (o) {
                oSelect = o;
                var oPicker = o.getPicker(), oBox = oPicker.getDomRef().getBoundingClientRect(), oField = o.getDomRef().getBoundingClientRect();
                Opa5.assert.ok(oPicker.isA("sap.m.Popover"), sId + ": a dropdown");
                Opa5.assert.ok(Math.abs(oBox.top - oField.bottom) <= 4 || Math.abs(oBox.bottom - oField.top) <= 4, sId + ": right at its field");
                Opa5.assert.ok(oBox.top >= 0 && oBox.left >= 0 && oBox.bottom <= window.innerHeight + 1 && oBox.right <= window.innerWidth + 1, sId + ": on the screen");
                Opa5.assert.ok(oBox.width < window.innerWidth && oBox.height <= window.innerHeight * 0.45 + 4, sId + ": leaves more than half of it free (" + Math.round(oBox.height) + "px)");
                Opa5.assert.ok(o.getItems().length >= iMin, sId + ": " + o.getItems().length + " entries");
            },
            errorMessage: sId + " did not open"
        });
        When.waitFor({
            controlType: "sap.ui.core.Item", visible: false,
            matchers: function (o) { return !!oSelect && o === oSelect.getItems()[oSelect.getItems().length - 1]; },
            success: function (a) {
                var oRow = a[0].getDomRef();
                oRow.scrollIntoView({ block: "nearest" });
                var oBox = oRow.getBoundingClientRect();
                var oHit = document.elementFromPoint(oBox.left + oBox.width / 2, oBox.top + oBox.height / 2);
                Opa5.assert.ok(oRow.contains(oHit), sId + ": the last entry can be reached");
                new Press().executeOn(a[0]);
            },
            errorMessage: sId + " has no last entry"
        });
        Then.waitFor({
            id: sId, viewName: VIEW, visible: false,
            check: function (o) { return !o.isOpen(); },
            success: function (o) {
                Opa5.assert.strictEqual(o.getSelectedKey(), o.getItems()[o.getItems().length - 1].getKey(), sId + ": picked, and the list is closed");
            },
            errorMessage: sId + " did not close"
        });
    }

    opaTest("Search: distance and language", function (Given, When, Then) {
        start(Given);
        run(When, function (c) { c._navigateToResults({ name: "Cleaning", label: "Cleaning" }); });
        check(When, Then, "distanceSelect", 4);
        check(When, Then, "languageSelect", 5);
        Then.iTeardownMyUIComponent();
    });

    opaTest("Profile: the long list of states, and the country", function (Given, When, Then) {
        start(Given);
        run(When, function (c) { c.onEditProfile(); });
        // Germany: 16 states, the longest list
        When.waitFor({ id: "countrySelect", viewName: VIEW, success: function (o) {
            o.setSelectedKey("DE");
            o.fireChange({ selectedItem: o.getSelectedItem() });
        } });
        check(When, Then, "stateSelect", 16);
        check(When, Then, "countrySelect", 2);
        Then.iTeardownMyUIComponent();
    });

    opaTest("Lists inside a window: the window fills the phone, the list does not", function (Given, When, Then) {
        start(Given);
        run(When, function (c) { c.onOpenPostTask(); });
        Then.waitFor({ id: "postTaskDialog", viewName: VIEW, success: function (o) { Opa5.assert.ok(o.getStretch(), "Post a task still fills the screen"); } });
        check(When, Then, "taskCategorySelect", 8);
        run(When, function (c) { 
            c.byId("postTaskDialog").close();
            c.getModel("appData").setProperty("/selectedProfile", { id: "p1" });
            c.onReportUser();
        });
        check(When, Then, "reportCategorySelect", 7);
        Then.iTeardownMyUIComponent();
    });
});
