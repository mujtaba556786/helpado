/**
 * OPA5 Journey — My profile shows countries and states in the app language and
 * still saves the values it always saved ("DE", "Bavaria").
 */
sap.ui.define([
    "sap/ui/test/opaQunit",
    "sap/ui/test/Opa5",
    "sap/ui/test/actions/Press",
    "sap/ui/core/Core",
    "helphub/test/integration/pages/DashboardPage",
    "helphub/test/mockserver/MockServer"
], function (opaTest, Opa5, Press, Core, DashboardPage, MockServer) {
    "use strict";

    var VIEW = "helphub.view.Dashboard", sBefore;

    QUnit.module("Country and state in the app language", {
        before: function () { MockServer.start(); sBefore = Core.getConfiguration().getLanguage(); },
        afterEach: function () { Core.getConfiguration().setLanguage(sBefore); MockServer.clearOverrides(); },
        after: function () { MockServer.stop(); }
    });

    function open(Given, When, sLang, sCountry, sState) {
        Core.getConfiguration().setLanguage(sLang);
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });
        When.waitFor({ id: "dashboardPage", viewName: VIEW, success: function (o) {
            var m = o.getModel("appData");
            m.setProperty("/user/address/country", sCountry);
            m.setProperty("/user/address/state", sState);
            while (!o.getController) { o = o.getParent(); }
            o.getController().onEditProfile();
        } });
    }
    function shows(Then, sId, sText, sKey) {
        Then.waitFor({
            id: sId, viewName: VIEW,
            check: function (o) { return !!o.getDomRef() && o.getDomRef().textContent.indexOf(sText) >= 0; },
            success: function (o) {
                Opa5.assert.strictEqual(o.getSelectedItem().getText(), sText, sId + " shows " + sText);
                Opa5.assert.strictEqual(o.getSelectedKey(), sKey, sId + " holds " + sKey);
            },
            errorMessage: sId + " does not show " + sText
        });
    }
    function pick(When, sId, sText) {
        When.waitFor({ id: sId, viewName: VIEW, actions: new Press() });
        When.waitFor({
            controlType: "sap.ui.core.Item", visible: false,
            matchers: function (o) { return o.getText() === sText && !!o.getDomRef() && o.getDomRef().offsetHeight > 0; },
            actions: new Press(), errorMessage: sText + " is not in the list"
        });
    }

    opaTest("German: a saved address opens translated, and a new choice saves the old value", function (Given, When, Then) {
        var aSaved = [];
        MockServer.override("/api/users/U_TEST_001", function (url, options) {
            if (options && options.method === "PUT") { aSaved.push(JSON.parse(options.body)); }
            return MockServer.respond({ success: true });
        });
        open(Given, When, "de", "DE", "Lower Saxony");
        shows(Then, "countrySelect", "Deutschland", "DE");
        shows(Then, "stateSelect", "Niedersachsen", "Lower Saxony");
        pick(When, "stateSelect", "Bayern");
        shows(Then, "stateSelect", "Bayern", "Bavaria");
        When.waitFor({ id: "saveProfileBtn", viewName: VIEW, actions: new Press() });
        Then.waitFor({
            check: function () { return aSaved.length === 1; },
            success: function () { Opa5.assert.deepEqual([aSaved[0].country, aSaved[0].state], ["DE", "Bavaria"], "The saved values are the ones used before"); },
            errorMessage: "The profile was not saved"
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("German: another country brings its own states", function (Given, When, Then) {
        open(Given, When, "de", "DE", "Bavaria");
        pick(When, "countrySelect", "Österreich");
        Then.waitFor({
            id: "stateSelect", viewName: VIEW,
            check: function (o) { return o.getItems().length === 9; },
            success: function (o) {
                Opa5.assert.strictEqual(o.getSelectedKey(), "", "No state is made up");
                Opa5.assert.strictEqual(o.getItems()[8].getText(), "Wien");
            },
            errorMessage: "The Austrian states did not appear"
        });
        pick(When, "stateSelect", "Kärnten");
        shows(Then, "stateSelect", "Kärnten", "Carinthia");
        Then.iTeardownMyUIComponent();
    });

    [["tr", "Almanya", "Bavyera"], ["ar", "ألمانيا", "بافاريا"], ["en", "Germany", "Bavaria"]].forEach(function (a) {
        opaTest("The same address in " + a[0], function (Given, When, Then) {
            open(Given, When, a[0], "DE", "Bavaria");
            shows(Then, "countrySelect", a[1], "DE");
            shows(Then, "stateSelect", a[2], "Bavaria");
            Then.iTeardownMyUIComponent();
        });
    });
});
