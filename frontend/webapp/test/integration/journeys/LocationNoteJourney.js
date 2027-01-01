sap.ui.define([
    "sap/ui/test/opaQunit",
    "sap/ui/test/Opa5",
    "sap/ui/test/actions/Press",
    "helphub/test/integration/pages/DashboardPage",
    "helphub/test/integration/pages/SearchPage",
    "helphub/test/mockserver/MockServer",
    "helphub/test/mockdata/data"
], function (opaTest, Opa5, Press, DashboardPage, SearchPage, MockServer, MockData) {
    "use strict";

    var VIEW = "helphub.view.Dashboard";

    QUnit.module("Map location note — which location the map is using", {
        before: function () { MockServer.start(); },
        after: function () { MockServer.stop(); }
    });

    // Sets the location source the way Component and MapMixin do, then asks the
    // controller to re-derive the note. The strip is checked as the user sees it.
    function applyState(oView, sSource, bHasLocation) {
        var oModel = oView.getModel("appData");
        oModel.setProperty("/user/locationSource", sSource);
        oModel.setProperty("/user/location", bHasLocation ? { lat: 48.14, lng: 11.58 } : undefined);
        oView.getController()._refreshLocationNote();
    }

    function viewOf(oControl) {
        var oView = oControl;
        while (!oView.isA("sap.ui.core.mvc.View")) { oView = oView.getParent(); }
        return oView;
    }

    function expectedText(oView, sKey) {
        return oView.getModel("i18n").getResourceBundle().getText(sKey);
    }

    opaTest("GPS fix: note says helpers are near the current location, no edit button", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });
        When.onTheDashboard.iPressServiceTile("Cleaning");
        Then.onTheSearchPage.iSeeSearchPage();
        Then.waitFor({
            id: "searchPage", viewName: VIEW,
            success: function (oPage) {
                var oView = viewOf(oPage);
                applyState(oView, "gps", true);
                var oStrip = oView.byId("locationNoteStrip");
                Opa5.assert.strictEqual(oStrip.getText(), expectedText(oView, "locationNoteGps"), "GPS note shown");
                Opa5.assert.strictEqual(oStrip.getVisible(), true, "strip is visible");
                Opa5.assert.strictEqual(oView.byId("locationNoteAction").getVisible(), false, "no edit button when GPS is on");
            }
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Saved address: note says the profile address is used, with a button to edit it", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });
        When.onTheDashboard.iPressServiceTile("Cleaning");
        Then.onTheSearchPage.iSeeSearchPage();
        Then.waitFor({
            id: "searchPage", viewName: VIEW,
            success: function (oPage) {
                var oView = viewOf(oPage);
                applyState(oView, "profile", true);
                Opa5.assert.strictEqual(oView.byId("locationNoteStrip").getText(), expectedText(oView, "locationNoteProfile"), "profile note shown");
                Opa5.assert.strictEqual(oView.byId("locationNoteAction").getVisible(), true, "edit-address button shown");
            }
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("No GPS and no address: note asks for an address, still with the edit button", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });
        When.onTheDashboard.iPressServiceTile("Cleaning");
        Then.onTheSearchPage.iSeeSearchPage();
        Then.waitFor({
            id: "searchPage", viewName: VIEW,
            success: function (oPage) {
                var oView = viewOf(oPage);
                applyState(oView, undefined, false);
                Opa5.assert.strictEqual(oView.byId("locationNoteStrip").getText(), expectedText(oView, "locationNoteNone"), "fallback note shown");
                Opa5.assert.strictEqual(oView.byId("locationNoteAction").getVisible(), true, "edit-address button shown");
            }
        });
        Then.iTeardownMyUIComponent();
    });

    function shown(oView, sClass) {
        return Array.prototype.map.call(oView.getDomRef().querySelectorAll(sClass), function (o) { return o.textContent; }).filter(Boolean);
    }

    opaTest("Nobody knows where I am: no distances, no 'near you', helpers from everywhere; with an address all of it is back", function (Given, When, Then) {
        var aAll = [
            { id: "far", name: "Mia", serviceType: "Cleaning", city: "Hamburg", lat: 53.55, lng: 9.99, rate: 20, languages: "DE" },
            { id: "near", name: "Ben", serviceType: "Cleaning", city: "Berlin", lat: 52.53, lng: 13.41, rate: 20, languages: "DE" }
        ];
        MockServer.override("/api/providers", function () { return MockServer.respond({ success: true, providers: aAll }); });
        MockServer.override("/api/auth/me", function () {
            return MockServer.respond({ success: true, user: Object.assign({}, MockData.USER, { city: null, lat: null, lng: null }) });
        });
        var fnReal = navigator.geolocation.getCurrentPosition, iAsked = 0;
        navigator.geolocation.getCurrentPosition = function (fnOk, fnNo) { iAsked++; fnNo({ code: 1 }); };
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });
        When.waitFor({ id: "dashboardPage", viewName: VIEW, check: function (o) { return (o.getModel("appData").getProperty("/providers") || []).length === 2; }, success: function (o) {
            viewOf(o).getController()._navigateToResults({ name: "Cleaning", label: "Cleaning" });
        }, errorMessage: "The helpers did not load" });
        Then.waitFor({ id: "helperList", viewName: VIEW, check: function (o) { return shown(viewOf(o), ".hhExpertPlace").length === 2; }, success: function (o) {
            var v = viewOf(o);
            Opa5.assert.deepEqual(shown(v, ".hhExpertPlace"), ["Hamburg", "Berlin"], "Everybody is listed, with the city");
            Opa5.assert.notOk(/\d km/.test(v.byId("searchPage").getDomRef().textContent), "no distance anywhere on the page");
            Opa5.assert.notOk(v.byId("distanceSelect").getVisible(), "and none to choose");
            var aRow = ["languageSelect", "expertFilterBtn"].map(function (s) { var r = v.byId(s).getDomRef().getBoundingClientRect(); return (r.top + r.bottom) / 2; });
            Opa5.assert.ok(Math.abs(aRow[0] - aRow[1]) <= 2, "language and filter share the row, on a phone too (" + window.innerWidth + "px)");
            Opa5.assert.strictEqual(v.byId("searchPage").getTitle(), expectedText(v, "helpersAnywhereTitle"));
            Opa5.assert.notOk(/near/i.test(v.byId("helpersNearbyTitle").getText()), v.byId("helpersNearbyTitle").getText());
            Opa5.assert.strictEqual(v.byId("locationNoteAction").getText(), expectedText(v, "locationNoteAdd"), "one way out: the address");
            iAsked = 0;
        }, errorMessage: "The helpers are not listed with their cities" });
        When.waitFor({ id: "locationNoteUse", viewName: VIEW, actions: new Press(), errorMessage: "No way to use the position" });
        Then.waitFor({ id: "helperList", viewName: VIEW, check: function () { return iAsked === 1; }, success: function (o) {
            var a = Opa5.getWindow().document.querySelectorAll(".sapMMessageToast");
            Opa5.assert.strictEqual(a[a.length - 1].textContent, expectedText(viewOf(o), "locationDenied"), "Refused: it says what to do");
            navigator.geolocation.getCurrentPosition = function (fnOk) { fnOk({ coords: { latitude: 52.52, longitude: 13.405 } }); };
        }, errorMessage: "The position was not asked for again" });
        When.waitFor({ id: "locationNoteUse", viewName: VIEW, actions: new Press() });
        Then.waitFor({ id: "helperList", viewName: VIEW, check: function (o) { return shown(viewOf(o), ".hhExpertPlace").length === 1; }, success: function (o) {
            var v = viewOf(o);
            Opa5.assert.ok(/^\d.*km/.test(shown(v, ".hhExpertPlace")[0]), "With a position: who is near, and how far");
            Opa5.assert.ok(v.byId("distanceSelect").getVisible(), "the distance can be chosen");
            Opa5.assert.ok(/near/i.test(v.byId("helpersNearbyTitle").getText()), v.byId("helpersNearbyTitle").getText());
            Opa5.assert.notOk(v.byId("locationNoteUse").getVisible(), "nothing left to ask for");
            navigator.geolocation.getCurrentPosition = fnReal;
            MockServer.clearOverrides();
        }, errorMessage: "The position changed nothing" });
        Then.iTeardownMyUIComponent();
    });
});
