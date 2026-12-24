/**
 * OPA5 Journey — the home screen: search box, next booking, tasks nearby.
 */
sap.ui.define([
    "sap/ui/test/opaQunit",
    "sap/ui/test/Opa5",
    "sap/ui/test/actions/Press",
    "sap/ui/test/actions/EnterText",
    "helphub/test/mockserver/MockServer"
], function (opaTest, Opa5, Press, EnterText, MockServer) {
    "use strict";

    var VIEW = "helphub.view.Dashboard", ME = "U_TEST_001";

    QUnit.module("Home — search, next booking, tasks nearby", {
        before: function () { MockServer.start(); },
        afterEach: function () { MockServer.clearOverrides(); },
        after: function () { MockServer.stop(); }
    });

    function start(Given) { Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } }); }
    function day(n) {
        var d = new Date(); d.setDate(d.getDate() + n);
        return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    }
    function booking(sId, iDays, sTime, sStatus, bHelper) {
        return { id: sId, customer_id: bHelper ? "c9" : ME, customer_name: "Max Kunde", provider_id: bHelper ? ME : "p4", provider_name: "Lisa Chen",
                 service: "Cleaning", scheduled_date: day(iDays), scheduled_time: sTime, status: sStatus };
    }
    function bookings(a) {
        MockServer.override("/api/bookings/user/", function () { return MockServer.respond({ success: true, bookings: a, newCount: 0 }); });
    }
    function search(When, sText) {
        // On a search field EnterText also submits, like the Enter key.
        When.waitFor({ id: "homeSearch", viewName: VIEW, actions: new EnterText({ text: sText }) });
    }
    function results(Then, fn) {
        Then.waitFor({
            id: "navContainer", viewName: VIEW,
            check: function (n) { return /searchPage$/.test(n.getCurrentPage().getId()); },
            success: function (n) { fn(n.getModel("appData")); }, errorMessage: "The results did not open"
        });
    }
    function helpers(m) { return m.getProperty("/filteredProviders").filter(function (p) { return !p.isAd; }); }

    opaTest("Typing an everyday word opens the category it means", function (Given, When, Then) {
        start(Given);
        search(When, "putzen");
        results(Then, function (m) {
            Opa5.assert.strictEqual(m.getProperty("/selectedCategoryName"), "Cleaning", "'putzen' means Cleaning");
            Opa5.assert.strictEqual(m.getProperty("/searchQuery"), "", "The word does not filter the category again");
            Opa5.assert.ok(helpers(m).length > 0 && helpers(m).every(function (p) { return /Cleaning/.test(p.serviceType); }), helpers(m).length + " cleaning helpers");
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Typing a name searches every category; the next category starts clean", function (Given, When, Then) {
        start(Given);
        search(When, "Lisa");
        results(Then, function (m) {
            Opa5.assert.ok(helpers(m).length > 0 && helpers(m).every(function (p) { return /lisa/i.test(p.name); }), "Only helpers called Lisa");
            Opa5.assert.strictEqual(m.getProperty("/searchText"), "Lisa", "The name stands in the search box there");
        });
        When.waitFor({ id: "helperSearch", viewName: VIEW, actions: new EnterText({ text: "" }) });
        Then.waitFor({
            id: "helperSearch", viewName: VIEW,
            check: function (o) { return new Set(helpers(o.getModel("appData")).map(function (p) { return p.serviceType; })).size > 1; },
            success: function () { Opa5.assert.ok(true, "An emptied box shows helpers of all categories"); },
            errorMessage: "Emptying the box did not widen the list"
        });
        When.waitFor({ id: "helperSearch", viewName: VIEW, actions: new EnterText({ text: "zzz" }) });
        When.waitFor({ id: "searchPage", viewName: VIEW, success: function (p) { p.fireNavButtonPress(); } });
        search(When, "cleaning");
        results(Then, function (m) {
            Opa5.assert.ok(helpers(m).length > 0, "The old text 'zzz' does not filter the new search");
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("The next booking is the first one still ahead, and opens the calendar", function (Given, When, Then) {
        bookings([booking("B9", 5, "09:00", "confirmed"), booking("B8", 2, "10:00:00", "confirmed"), booking("B7", 1, "08:00", "cancelled"), booking("B6", -3, "08:00", "confirmed")]);
        start(Given);
        Then.waitFor({
            id: "homeNextBooking", viewName: VIEW,
            check: function (o) { return !!o.getDomRef(); },
            success: function (o) {
                var s = o.getDomRef().textContent;
                Opa5.assert.ok(/10:00/.test(s) && !/10:00:00/.test(s), "The day after tomorrow at 10:00, not the cancelled, past or later one: " + s);
                Opa5.assert.ok(/Lisa Chen/.test(s), "It names the helper");
            },
            errorMessage: "No next booking on the home screen"
        });
        When.waitFor({
            controlType: "sap.m.Button", viewName: VIEW,
            matchers: function (b) { return b.getParent().getId().endsWith("homeNextBooking"); }, actions: new Press()
        });
        Then.waitFor({
            id: "dashboardPage", viewName: VIEW,
            check: function (p) { return p.getModel("appData").getProperty("/currentTab") === "mySchedule"; },
            success: function () { Opa5.assert.ok(true, "The calendar is open"); }, errorMessage: "The calendar did not open"
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("A helper sees who booked; with nothing ahead there is no booking card", function (Given, When, Then) {
        bookings([booking("B5", 1, "16:00", "pending", true)]);
        start(Given);
        Then.waitFor({
            id: "homeNextBooking", viewName: VIEW, check: function (o) { return !!o.getDomRef(); },
            success: function (o) {
                Opa5.assert.ok(/Max Kunde/.test(o.getDomRef().textContent), "The customer's name, not my own");
                bookings([booking("B6", -3, "08:00", "confirmed"), booking("B7", 1, "08:00", "declined")]);
                var v = o; while (!v.getController) { v = v.getParent(); }
                v.getController()._loadSchedule();
            }
        });
        Then.waitFor({
            id: "homeNextBooking", viewName: VIEW, visible: false, check: function (o) { return !o.getVisible(); },
            success: function () { Opa5.assert.ok(true, "Hidden with only past and declined bookings"); }, errorMessage: "The card stayed"
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Tasks: only open ones of others that are not overdue, nearest first, three at most", function (Given, When, Then) {
        function task(id, o) { return Object.assign({ id: id, poster_id: "x", title: id, category: "Cleaning", status: "open", location: "Berlin", created_at: day(-1), task_date: day(3), lat: 52.52, lng: 13.4 }, o); }
        MockServer.override("/api/tasks?", function () {
            return MockServer.respond({ success: true, tasks: [
                task("far", { lat: 48.1, lng: 11.5 }), task("third", { lat: 52.6 }), task("mine", { poster_id: ME }), task("overdue", { task_date: day(-2) }),
                task("closed", { status: "assigned" }), task("fourth", { lat: 52.7 }), task("second", { lat: 52.55, task_date: null }), task("first", {})
            ] });
        });
        start(Given);
        function reload(o, vLoc) {
            var v = o; while (!v.getController) { v = v.getParent(); }
            o.getModel("appData").setProperty("/user/location", vLoc);
            v.getController()._loadTasksFeed();
        }
        function titles(o) { return (o.getModel("appData").getProperty("/home/tasks") || []).map(function (t) { return t.title; }); }
        When.waitFor({ id: "dashboardPage", viewName: VIEW, success: function (o) { reload(o, { lat: 52.52, lng: 13.4 }); } });
        Then.waitFor({
            id: "homeTasks", viewName: VIEW, check: function (o) { return titles(o)[0] === "first"; },
            success: function (o) {
                Opa5.assert.deepEqual(titles(o), ["first", "second", "third"], "Nearest first");
                reload(o, null);
            },
            errorMessage: "The tasks did not appear nearest first"
        });
        Then.waitFor({
            id: "homeTasks", viewName: VIEW, check: function (o) { return titles(o).indexOf("far") >= 0; },
            success: function (o) {
                var a = titles(o), s = o.getModel("appData").getProperty("/home/tasksTitle");
                Opa5.assert.ok(a.indexOf("mine") < 0 && a.indexOf("overdue") < 0 && a.indexOf("closed") < 0, "Still none of mine, overdue or closed: " + a);
                Opa5.assert.ok(!/near/i.test(s), "Without a known position it does not say 'near you': " + s);
            },
            errorMessage: "Without a position the newest tasks should show"
        });
        When.waitFor({
            controlType: "sap.m.CustomListItem", viewName: VIEW, matchers: function (o) { return o.hasStyleClass("fiHomeTaskItem"); },
            success: function (a) { a[0].firePress(); }
        });
        Then.waitFor({
            controlType: "sap.m.Dialog", searchOpenDialogs: true,
            success: function (a) { Opa5.assert.ok(a[0].getDomRef().textContent.length > 0, "Tapping a task opens its details"); a[0].close(); },
            errorMessage: "The task details did not open"
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("With only overdue tasks the section is hidden", function (Given, When, Then) {
        MockServer.override("/api/tasks?", function () {
            return MockServer.respond({ success: true, tasks: [{ id: "o", poster_id: "x", title: "old", category: "Cleaning", status: "open", task_date: day(-9) }] });
        });
        start(Given);
        Then.waitFor({
            id: "homeTasks", viewName: VIEW, visible: false,
            check: function (o) { return !!o.getModel("appData") && o.getModel("appData").getProperty("/openTaskCount") !== undefined && (o.getModel("appData").getProperty("/_allTasksFeed") || []).length === 1; },
            success: function (o) { Opa5.assert.ok(!o.getVisible(), "No empty section"); }, errorMessage: "The task list did not load"
        });
        Then.iTeardownMyUIComponent();
    });
});
