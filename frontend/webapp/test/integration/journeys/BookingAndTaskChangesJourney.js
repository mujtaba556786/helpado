/**
 * OPA5 Journey — changing plans: cancel or message from a confirmed booking until it
 * starts, and give a task another day instead of deleting it.
 */
sap.ui.define([
    "sap/ui/test/opaQunit",
    "sap/ui/test/Opa5",
    "sap/ui/test/actions/Press",
    "sap/ui/unified/DateRange",
    "helphub/model/BookingRules",
    "helphub/test/integration/pages/DashboardPage",
    "helphub/test/integration/pages/TasksPage",
    "helphub/test/mockserver/MockServer"
], function (opaTest, Opa5, Press, DateRange, Rules, DashboardPage, TasksPage, MockServer) {
    "use strict";

    var VIEW = "helphub.view.Dashboard", ME = "U_TEST_001";

    QUnit.module("Changing plans: confirmed bookings and task dates", {
        before: function () { MockServer.start(); },
        afterEach: function () { MockServer.clearOverrides(); },
        after: function () { MockServer.stop(); }
    });

    function day(n) { return Rules.berlinNow(new Date(Date.now() + n * 86400000)).day; }
    function booking(sId, o) {
        return Object.assign({ id: sId, customer_id: ME, customer_name: "Julia Tester", provider_id: "p1", provider_name: "Sarah Martinez",
            service: "Cleaning", scheduled_date: day(2), scheduled_time: "10:00", status: "confirmed" }, o);
    }
    function start(Given) { Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } }); }
    var oBundle;   // kept: a MessageBox is outside the view and has no texts of its own
    function text(o, s, a) {
        var m = o.getModel("i18n");
        if (m) { oBundle = m.getResourceBundle(); }
        return oBundle.getText(s, a);
    }
    function buttons(oItem) {
        return oItem.findAggregatedObjects(true, function (o) { return o.isA("sap.m.Button") && o.getVisible(); });
    }
    function card(oList, sId) {
        return oList.getItems().filter(function (i) { var c = i.getBindingContext("appData"); return c && c.getProperty("id") === sId; })[0];
    }
    function button(oItem, sKey) {
        return oItem && buttons(oItem).filter(function (b) { return b.getText() === text(b, sKey); })[0];
    }
    /** Presses a button on one booking card. */
    function press(When, sId, sKey) {
        When.waitFor({ id: "bookingsList", viewName: VIEW, check: function (l) { return !!button(card(l, sId), sKey); },
            success: function (l) { button(card(l, sId), sKey).firePress(); }, errorMessage: "Card " + sId + " has no button " + sKey });
    }

    opaTest("A confirmed booking offers Message and Cancel until it starts", function (Given, When, Then) {
        MockServer.override("/api/bookings/user/", function () {
            return MockServer.respond({ success: true, newCount: 0, bookings: [
                booking("AHEAD"), booking("STARTED", { scheduled_date: day(0), scheduled_time: "00:00" }),
                booking("ASKED", { status: "pending" }), booking("HELPING", { customer_id: "c9", customer_name: "Max", provider_id: ME }),
                booking("NO", { status: "declined" })] });
        });
        start(Given);
        When.onTheDashboard.iPressNavTab("mySchedule");
        Then.waitFor({ id: "bookingsList", viewName: VIEW, check: function (l) { return !!card(l, "NO"); }, success: function (l) {
            var has = function (sId) { return ["messageAction", "cancelBooking"].map(function (k) { return !!button(card(l, sId), k); }); };
            Opa5.assert.deepEqual(has("AHEAD"), [true, true], "Confirmed and ahead: message and cancel");
            Opa5.assert.deepEqual(has("STARTED"), [true, false], "Started: too late to cancel, still possible to write");
            Opa5.assert.deepEqual(has("ASKED"), [false, true], "Not answered yet: cancel, as before");
            Opa5.assert.deepEqual(has("HELPING"), [true, false], "The helper can write to the customer");
            Opa5.assert.deepEqual(has("NO"), [false, false], "Declined: neither");
        }, errorMessage: "The bookings were not shown" });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Cancelling a confirmed booking names the helper first; a refusal gives the reason", function (Given, When, Then) {
        var aSent = [], bLate = false;
        MockServer.override("/api/bookings/user/", function () { return MockServer.respond({ success: true, newCount: 0, bookings: [booking("AHEAD")] }); });
        MockServer.override("/api/bookings/AHEAD/status", function (sUrl, o) {
            aSent.push(JSON.parse(o.body).status);
            return MockServer.respond(bLate ? { success: false, code: "booking_started", error: "raw English" } : { success: true });
        });
        function confirm(sKey, fnDialog) {
            press(When, "AHEAD", "cancelBooking");
            When.waitFor({ controlType: "sap.m.Dialog", searchOpenDialogs: true, success: function (a) {
                if (fnDialog) { fnDialog(a[0]); }
                a[0].getButtons().filter(function (b) { return b.getText() === text(b, sKey); })[0].firePress();
            }, errorMessage: "No question before cancelling" });
        }
        function toast(sKey) {
            Then.waitFor({ id: "bookingsList", viewName: VIEW, check: function (l) {
                return [].some.call(document.querySelectorAll(".sapMMessageToast"), function (e) { return e.textContent === text(l, sKey); });
            }, success: function () { Opa5.assert.ok(true, "It says: " + sKey); }, errorMessage: "No message " + sKey });
        }
        start(Given);
        When.onTheDashboard.iPressNavTab("mySchedule");
        confirm("keepBooking", function (d) {
            Opa5.assert.ok(d.getDomRef().textContent.indexOf(text(d, "bookingCancelAccepted", ["Sarah Martinez"])) >= 0, "It says that Sarah Martinez has accepted and will be told");
        });
        Then.waitFor({ id: "bookingsList", viewName: VIEW, success: function () { Opa5.assert.deepEqual(aSent, [], "Keep booking sends nothing"); } });
        confirm("cancelBookingYes");
        toast("bookingCancelled");
        Then.waitFor({ id: "bookingsList", viewName: VIEW, success: function () { Opa5.assert.deepEqual(aSent, ["cancelled"], "The booking is cancelled once"); bLate = true; } });
        confirm("cancelBookingYes");
        toast("bookingErrStarted");
        Then.iTeardownMyUIComponent();
    });

    opaTest("Message on a booking opens the chat with the other person", function (Given, When, Then) {
        var aWith = [];
        MockServer.override("/api/bookings/user/", function () {
            return MockServer.respond({ success: true, newCount: 0, bookings: [booking("HELPING", { customer_id: "c9", customer_name: "Max Kunde", provider_id: ME })] });
        });
        MockServer.override("/api/conversations", function (sUrl, o) {
            if (o && o.method === "POST") { aWith.push(JSON.parse(o.body).user2_id); return MockServer.respond({ success: true, conversation: { id: "C_NEW" } }); }
            return MockServer.respond({ success: true, conversations: [], messages: [] });
        });
        start(Given);
        When.onTheDashboard.iPressNavTab("mySchedule");
        press(When, "HELPING", "messageAction");
        Then.waitFor({ controlType: "sap.m.TextArea", matchers: function (o) { return !!o.getDomRef() && /dm/i.test(o.getId()); }, success: function (a) {
            var oHome = a[0]; while (oHome.getParent() && !oHome.isA("sap.m.Dialog")) { oHome = oHome.getParent(); }
            Opa5.assert.deepEqual(aWith, ["c9"], "The chat is with the customer, not with myself");
            Opa5.assert.ok(document.body.textContent.indexOf("Max Kunde") >= 0, "The chat carries the customer's name");
            if (oHome.isA("sap.m.Dialog")) { oHome.close(); }
        }, errorMessage: "No chat opened" });
        Then.iTeardownMyUIComponent();
    });

    opaTest("An overdue task gets a new day from its details", function (Given, When, Then) {
        var aSent = [], oTask = { id: "OLD", poster_id: ME, poster_name: "Julia", title: "Clean windows", description: "", category: "Cleaning",
            budget: 20, task_date: day(-3), location: "Berlin", status: "open", application_count: 0, created_at: new Date().toISOString() };
        MockServer.override("/api/tasks?", function () { return MockServer.respond({ success: true, tasks: [oTask] }); });
        MockServer.override("/api/tasks/OLD", function (sUrl, o) {
            if (/\/date$/.test(sUrl)) { aSent.push([o.method, JSON.parse(o.body)]); oTask = Object.assign({}, oTask, { task_date: day(4) }); return MockServer.respond({ success: true }); }
            return MockServer.respond({ success: true, task: oTask, applications: [] });
        });
        function overdue(d) { return d.getDomRef().textContent.indexOf(text(d, "taskDueOverdue")) >= 0; }
        start(Given);
        When.onTheDashboard.iPressNavTab("tasks");
        When.onTheTasksPage.iPressToggle("mine");
        When.waitFor({ id: "myTasksList", viewName: VIEW, check: function (l) { return l.getItems().length === 1; }, success: function (l) { l.getItems()[0].firePress(); } });
        Then.waitFor({ id: "taskDetailDialog", viewName: VIEW, check: overdue, success: function () { Opa5.assert.ok(true, "The task is overdue"); } });
        When.waitFor({ id: "taskChangeDateBtn", viewName: VIEW, actions: new Press(), errorMessage: "There is no way to change the date" });
        When.waitFor({ controlType: "sap.ui.unified.Calendar", searchOpenDialogs: false, matchers: function (o) { return !!o.getDomRef(); }, success: function (a) {
            var oCal = a[0], p = day(4).split("-"), oMin = oCal.getMinDate();
            Opa5.assert.ok(oMin && oMin.toDateString() === new Date().toDateString(), "Days that have passed cannot be picked");
            var oPicker = oCal; while (!oPicker.isA("sap.m.DatePicker")) { oPicker = oPicker.getParent(); }
            Opa5.assert.strictEqual(sap.ui.getCore().byId(oPicker.getAriaLabelledBy()[0]).getText(), text(oPicker, "taskChangeDate"), "The calendar has a title");
            oCal.removeAllSelectedDates();
            oCal.addSelectedDate(new DateRange({ startDate: new Date(+p[0], p[1] - 1, +p[2]) }));
            oCal.fireSelect();
        }, errorMessage: "No calendar opened" });
        Then.waitFor({ id: "taskDetailDialog", viewName: VIEW, check: function (d) { return aSent.length === 1 && !overdue(d); }, success: function (d) {
            Opa5.assert.deepEqual(aSent, [["PUT", { task_date: day(4) }]], "The new day is saved once");
            Opa5.assert.strictEqual(d.getModel("appData").getProperty("/selectedTask/task_date").slice(0, 10), day(4), "The details show the new day");
            d.close();
        }, errorMessage: "The new day was not saved" });
        Then.waitFor({ id: "myTasksList", viewName: VIEW, check: function (l) { return String(l.getItems()[0].getBindingContext("appData").getProperty("task_date")).slice(0, 10) === day(4); },
            success: function () { Opa5.assert.ok(true, "So does the list"); }, errorMessage: "The list still shows the old day" });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Only my own open task can be moved", function (Given, When, Then) {
        start(Given);
        When.waitFor({ id: "dashboardPage", viewName: VIEW, success: function (o) {
            while (!o.getController) { o = o.getParent(); }
            var c = o.getController();
            c._getTaskDetailDialog().then(function (d) { d.open(); });
        } });
        function shown(bOwn, sStatus, bWant) {
            Then.waitFor({ id: "taskDetailDialog", viewName: VIEW, success: function (d) {
                var m = d.getModel("appData");
                m.setProperty("/isOwnTask", bOwn); m.setProperty("/isOtherTask", !bOwn);
                m.setProperty("/selectedTask", { id: "X", title: "X", status: sStatus, task_date: day(1) });
                var bShown = d.findAggregatedObjects(true, function (b) { return /taskChangeDateBtn$/.test(b.getId()); })[0].getParent().getVisible();
                Opa5.assert.strictEqual(bShown, bWant, (bOwn ? "mine, " : "somebody else's, ") + sStatus);
            } });
        }
        shown(true, "open", true); shown(true, "assigned", true); shown(true, "completed", false); shown(false, "open", false);
        Then.waitFor({ id: "taskDetailDialog", viewName: VIEW, success: function (d) { d.close(); } });
        Then.iTeardownMyUIComponent();
    });
});
