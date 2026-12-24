/**
 * OPA5 Journey — saved helpers, and what a screen shows when it is empty.
 */
sap.ui.define([
    "sap/ui/test/opaQunit",
    "sap/ui/test/Opa5",
    "sap/ui/test/actions/Press",
    "sap/ui/test/actions/EnterText",
    "helphub/test/integration/pages/DashboardPage",
    "helphub/test/mockserver/MockServer"
], function (opaTest, Opa5, Press, EnterText, DashboardPage, MockServer) {
    "use strict";

    var VIEW = "helphub.view.Dashboard", FAVS = "helpado_favorites";

    QUnit.module("Saved helpers and empty screens", {
        before: function () { MockServer.start(); },
        afterEach: function () { MockServer.clearOverrides(); localStorage.removeItem(FAVS); },
        after: function () { MockServer.stop(); }
    });

    function start(Given) { Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } }); }
    function model(o) { return o.getModel("appData"); }
    function text(o) { return o.getDomRef().innerText; }
    function press(When, sId) { When.waitFor({ id: sId, viewName: VIEW, actions: new Press(), errorMessage: sId + " not found" }); }
    function onTab(Then, sTab) {
        Then.waitFor({ id: "dashboardPage", viewName: VIEW, check: function (p) { return model(p).getProperty("/currentTab") === sTab; },
            success: function () { Opa5.assert.ok(true, "Now on: " + sTab); }, errorMessage: "Not on " + sTab });
    }

    opaTest("Saved helpers are still there after a reload; the heart removes one, a tap opens the profile", function (Given, When, Then) {
        // As it is right after a reload: only the ids are stored, the helpers come from the server.
        localStorage.setItem(FAVS, JSON.stringify(["p4", "p1"]));
        start(Given);
        When.onTheDashboard.iPressNavTab("saved");
        Then.waitFor({
            id: "favoritesList", viewName: VIEW, check: function (l) { return l.getItems().length === 2; },
            success: function (l) { Opa5.assert.ok(/Lisa Chen/.test(text(l)), "Both saved helpers are listed"); },
            errorMessage: "The saved helpers are missing after a reload"
        });
        When.waitFor({
            controlType: "sap.m.Button", viewName: VIEW,
            matchers: function (b) { var c = b.getBindingContext("appData"); return b.hasStyleClass("hhExpertSaveBtn") && !!c && /^.favoriteProviders/.test(c.getPath()) && c.getProperty("id") === "p1"; },
            success: function (a) { Opa5.assert.strictEqual(a[0].getIcon(), "sap-icon://heart", "The same filled heart as on the search cards"); },
            actions: new Press(), errorMessage: "No heart on the card"
        });
        Then.waitFor({
            id: "favoritesList", viewName: VIEW, check: function (l) { return l.getItems().length === 1; },
            success: function () {
                Opa5.assert.deepEqual(JSON.parse(localStorage.getItem(FAVS)), ["p4"], "Removed for good");
                Opa5.assert.notOk(document.querySelector(".sapMDialogOpen"), "The heart did not open the profile");
            }
        });
        When.waitFor({ id: "favoritesList", viewName: VIEW, success: function (l) { l.getItems()[0].firePress(); } });
        Then.waitFor({
            id: "profileDialog", viewName: VIEW, check: function (d) { return d.isOpen(); },
            success: function (d) { Opa5.assert.strictEqual(model(d).getProperty("/selectedProfile/id"), "p4", "The card opens that helper"); d.close(); },
            errorMessage: "The profile did not open"
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Nothing saved: the hint names the heart, not a star", function (Given, When, Then) {
        start(Given);
        When.onTheDashboard.iPressNavTab("saved");
        Then.waitFor({
            id: "savedEmptyState", viewName: VIEW, check: function (o) { return !!o.getDomRef(); },
            success: function (o) { Opa5.assert.ok(/heart/i.test(text(o)) && !/star/i.test(text(o)), text(o).replace(/\n+/g, " | ")); }
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Tasks: a search without a hit can be cleared; no tasks of my own leads to the form", function (Given, When, Then) {
        start(Given);
        When.onTheDashboard.iPressNavTab("tasks");
        var iAll;
        When.waitFor({ id: "taskFeedList", viewName: VIEW, check: function (l) { return l.getItems().length > 0; }, success: function (l) {
            iAll = l.getItems().length;
            MockServer.override("search=", function () { return MockServer.respond({ success: true, tasks: [] }); });
        } });
        When.waitFor({ id: "taskSearch", viewName: VIEW, actions: new EnterText({ text: "qqqq" }) });
        Then.waitFor({ id: "clearTaskSearchBtn", viewName: VIEW, success: function (b) {
            Opa5.assert.strictEqual(model(b).getProperty("/openTaskCount"), iAll, "The number in the menu does not drop while searching");
        }, actions: new Press(), errorMessage: "No way to clear the search" });
        Then.waitFor({
            id: ["taskFeedList", "taskSearch"], viewName: VIEW, check: function (a) { return a.length === 2 && a[0].getItems().length === iAll; },
            success: function (a) { Opa5.assert.strictEqual(a[1].getValue(), "", "All tasks are back and the box is empty"); },
            errorMessage: "The tasks did not come back"
        });
        When.waitFor({ id: "dashboardPage", viewName: VIEW, success: function (p) {
            model(p).setProperty("/taskViewMode", "mine"); model(p).setProperty("/myTasks", []);
        } });
        press(When, "emptyMinePostBtn");
        Then.waitFor({ id: "postTaskDialog", viewName: VIEW, check: function (d) { return d.isOpen(); },
            success: function (d) { Opa5.assert.ok(true, "The form is open"); d.close(); }, errorMessage: "The form did not open" });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Calendar: an empty filter can be lifted; without any booking the filter is gone", function (Given, When, Then) {
        start(Given);
        When.onTheDashboard.iPressNavTab("mySchedule");
        When.waitFor({ id: "bookingsList", viewName: VIEW, check: function (l) { return l.getItems().length > 0; }, success: function (l) {
            var m = model(l);
            m.setProperty("/bookingStatusFilter", "declined"); m.setProperty("/filteredBookings", []);
        } });
        press(When, "emptyBookingsAllBtn");
        Then.waitFor({ id: "bookingsList", viewName: VIEW, check: function (l) { return l.getItems().length > 0; }, success: function (l) {
            Opa5.assert.strictEqual(model(l).getProperty("/bookingStatusFilter"), "all", "All bookings are back");
            model(l).setProperty("/upcomingBookings", []); model(l).setProperty("/filteredBookings", []);
        }, errorMessage: "The bookings did not come back" });
        Then.waitFor({ id: "bookingStatusBtn", viewName: VIEW, visible: false, check: function (b) { return !b.getDomRef() || !b.getDomRef().offsetWidth; },
            success: function () { Opa5.assert.ok(true, "Nothing to filter, no filter button"); } });
        press(When, "emptyBookingsFindBtn");
        onTab(Then, "findHelp");
        Then.iTeardownMyUIComponent();
    });

    opaTest("Nobody nearby: the page says who is further away and shows them on a tap", function (Given, When, Then) {
        start(Given);
        When.waitFor({ id: "dashboardPage", viewName: VIEW, check: function (p) { return (model(p).getProperty("/providers") || []).length > 0; }, success: function (p) {
            var v = p; while (!v.getController) { v = v.getParent(); }
            v.getController()._bLocated = true;   // keep the place set here
            model(p).setProperty("/user/location", { lat: 52.52, lng: 13.405 });
            model(p).setProperty("/providers", [{ id: "x1", name: "Far Away", serviceType: "Cleaning", lat: 52.79, lng: 13.405, rate: 20, languages: "DE" }]);
        } });
        When.waitFor({ id: "homeSearch", viewName: VIEW, actions: new EnterText({ text: "cleaning" }) });
        Then.waitFor({
            id: "emptySearchBtn", viewName: VIEW,
            success: function (b) {
                var s = document.querySelector(".hhExpertEmpty").innerText;
                Opa5.assert.ok(/10 km/.test(s) && /1 helper/.test(s) && /50 km/.test(s), s.replace(/\n+/g, " | "));
            },
            actions: new Press(), errorMessage: "No hint about the helper 30 km away"
        });
        Then.waitFor({
            id: "distanceSelect", viewName: VIEW, check: function (o) { return model(o).getProperty("/filteredProviders").length > 0; },
            success: function (o) {
                Opa5.assert.strictEqual(o.getSelectedKey(), "50", "The distance field follows");
                Opa5.assert.strictEqual(model(o).getProperty("/filteredProviders/0/name"), "Far Away", "The helper is listed");
                model(o).setProperty("/filteredProviders", []);
            },
            errorMessage: "The wider search found nobody"
        });
        press(When, "emptySearchPostBtn");
        Then.waitFor({ id: "postTaskDialog", viewName: VIEW, check: function (d) { return d.isOpen(); }, success: function (d) {
            Opa5.assert.strictEqual(model(d).getProperty("/taskForm/category"), "Cleaning", "The task form opens with the category that was searched");
            d.close();
        }, errorMessage: "The task form did not open" });
        Then.iTeardownMyUIComponent();
    });
});
