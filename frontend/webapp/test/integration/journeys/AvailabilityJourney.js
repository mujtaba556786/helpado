/**
 * OPA5 Journey — who can be booked, what happens to requests nobody answered,
 * and what Browse shows.
 */
sap.ui.define([
    "sap/ui/test/opaQunit",
    "sap/ui/test/Opa5",
    "sap/ui/test/actions/Press",
    "helphub/model/BookingRules",
    "helphub/test/integration/pages/DashboardPage",
    "helphub/test/mockserver/MockServer"
], function (opaTest, Opa5, Press, Rules, DashboardPage, MockServer) {
    "use strict";

    var VIEW = "helphub.view.Dashboard", ME = "U_TEST_001";
    var aPosted;

    QUnit.module("Availability, expired requests, tasks near you", {
        before: function () { MockServer.start(); },
        beforeEach: function () { aPosted = []; },
        afterEach: function () { MockServer.clearOverrides(); },
        after: function () { MockServer.stop(); }
    });

    function start(Given) { Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } }); }
    function day(n) { return Rules.berlinNow(new Date(Date.now() + n * 86400000)).day; }
    function weekday(iWant) { for (var n = 1; n < 9; n++) { if (new Date(day(n) + "T12:00:00Z").getUTCDay() === iWant) { return day(n); } } }
    function helper(id, o) {
        return Object.assign({ id: id, name: id, serviceType: "Cleaning", service_categories: "Cleaning", rate: 20, currency: "EUR", city: "Berlin", lat: 52.52, lng: 13.41,
            languages: "DE", years: 3, availability: "weekdays,morning", accepts_bookings: true, review_count: 0, created_at: "2025-01-01T00:00:00.000Z" }, o);
    }
    function helpers(a) { MockServer.override("/api/providers", function (sUrl) { return MockServer.respond(/ratings/.test(sUrl) ? { success: true, ratings: [] } : { success: true, providers: a }); }); }
    function openCleaning(When) {
        When.waitFor({ id: "dashboardPage", viewName: VIEW, check: function (p) { return (p.getModel("appData").getProperty("/providers") || []).some(function (h) { return h.id === "Anna"; }); },
            success: function (p) { ctrl(p)._navigateToResults({ name: "Cleaning", label: "Cleaning" }); }, errorMessage: "Helpers not loaded" });
    }
    function ctrl(o) { while (!o.getController) { o = o.getParent(); } return o.getController(); }
    function cardButtons(sName) {
        var el = Array.prototype.filter.call(document.querySelectorAll(".hhExpertCard"), function (e) { return e.querySelector(".hhExpertName").textContent === sName; })[0];
        return el ? { text: el.textContent, buttons: Array.prototype.map.call(el.querySelectorAll(".hhExpertActions .sapMBtn"), function (b) { var t = b.querySelector(".sapMBtnContent"); return t && t.textContent || "icon"; }) } : null;
    }
    function onCard(When, sName, sIcon) {
        When.waitFor({ controlType: "sap.m.Button", viewName: VIEW,
            matchers: function (b) { var c = b.getBindingContext("appData"); return b.hasStyleClass("hhExpertBookBtn") && b.getIcon() === sIcon && c && c.getProperty("name") === sName; },
            actions: new Press(), errorMessage: "No such button on the card of " + sName });
    }
    function inForm(o, fn, sMessage) {
        o.waitFor({ controlType: "sap.m.Dialog", searchOpenDialogs: true, matchers: function (d) { return /bookingDialog$/.test(d.getId()); },
            check: function (a) { return !!a[0].getDomRef() && (!fn.until || fn.until(a[0])); },
            success: function (a) { fn(a[0], a[0].getModel("appData")); }, errorMessage: sMessage || "The booking form is not open" });
    }
    function pick(When, sDay, sTime) {
        inForm(When, function (d, m) {
            m.setProperty("/bookingForm/date", sDay); m.setProperty("/bookingForm/time", sTime);
            ctrl(d).onBookingSlotChange();
        });
    }
    function sendBtn(d) { return d.findAggregatedObjects(true, function (c) { return /bookingSendBtn$/.test(c.getId()); })[0]; }
    function send(When) { inForm(When, function (d) { sendBtn(d).firePress(); }); }

    opaTest("Card and profile: a helper on a break shows Unavailable, and Message instead of Book", function (Given, When, Then) {
        helpers([helper("Anna"), helper("Pausa", { accepts_bookings: false })]);
        start(Given);
        openCleaning(When);
        Then.waitFor({ id: "searchPage", viewName: VIEW, check: function () { return !!cardButtons("Pausa"); }, success: function () {
            var a = cardButtons("Anna"), p = cardButtons("Pausa");
            Opa5.assert.deepEqual(a.buttons, ["Book", "icon", "icon"], "Can be booked");
            Opa5.assert.ok(/Weekdays \u00b7 Morning/.test(a.text) && !/Unavailable/.test(a.text), "The card names the hours: " + a.text);
            Opa5.assert.deepEqual(p.buttons, ["Message", "icon"], "Cannot be booked; no second message button");
            Opa5.assert.ok(/Unavailable/.test(p.text), "and says so");
            var w = Array.prototype.map.call(document.querySelectorAll(".hhExpertActions"), function (e) { return e.querySelector(".hhExpertBookBtn").getBoundingClientRect().width / e.getBoundingClientRect().width; });
            Opa5.assert.ok(w[1] >= w[0], "Message fills the row like Book: " + w);
        }, errorMessage: "No helper cards" });
        When.waitFor({ controlType: "sap.m.CustomListItem", viewName: VIEW, matchers: function (i) { var c = i.getBindingContext("appData"); return i.hasStyleClass("hhExpertCardItem") && c.getProperty("name") === "Pausa"; },
            success: function (a) { a[0].firePress(); } });
        Then.waitFor({ controlType: "sap.m.Dialog", searchOpenDialogs: true, matchers: function (d) { return /profileDialog$/.test(d.getId()); }, success: function (a) {
            var el = a[0].getDomRef(), aTexts = Array.prototype.map.call(el.querySelectorAll(".hhActionFooter .sapMBtn"), function (b) { return b.textContent; });
            Opa5.assert.deepEqual(aTexts, ["Message"], "Only Message in the profile");
            Opa5.assert.ok(/not taking bookings/.test(el.textContent) && /Unavailable/.test(el.textContent), "The profile explains why");
        }, errorMessage: "The profile did not open" });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Form: shows the hours, warns about a wrong time, sends a right one", function (Given, When, Then) {
        helpers([helper("Anna")]);
        MockServer.override("/api/bookings", function (sUrl, o) {
            if (o && o.method === "POST") { aPosted.push(JSON.parse(o.body)); return MockServer.respond({ success: true, bookingId: "B1" }); }
            return MockServer.respond({ success: true, bookings: [], newCount: 0 });
        });
        start(Given);
        openCleaning(When);
        onCard(When, "Anna", "sap-icon://appointment-2");
        pick(When, weekday(1), "20:00");
        send(When);
        inForm(Then, function (d) {
            Opa5.assert.ok(/Weekdays \u00b7 Morning/.test(d.getDomRef().textContent), "The hours stand in the form");
            Opa5.assert.ok(/not available then/.test(d.getDomRef().textContent), "20:00 is outside them, and the form says so");
            Opa5.assert.strictEqual(aPosted.length, 0, "Nothing was sent");
        });
        pick(When, day(-1), "09:00");
        inForm(Then, function (d) { Opa5.assert.ok(/already passed/.test(d.getDomRef().textContent), "Yesterday has passed"); });
        pick(When, weekday(1), "09:00");
        inForm(Then, function (d) { Opa5.assert.notOk(/not available then|already passed/.test(d.getDomRef().textContent), "The warning goes away"); });
        send(When);
        Then.waitFor({ controlType: "sap.m.Dialog", searchOpenDialogs: true, matchers: function (d) { return d.getType() === "Message"; }, success: function (a) {
            Opa5.assert.strictEqual(aPosted.length, 1, "Sent once");
            a[0].getButtons()[0].firePress();
        }, errorMessage: "The booking was not sent" });
        Then.iTeardownMyUIComponent();
    });

    opaTest("The helper pauses while the form is open: the form says so and offers Message", function (Given, When, Then) {
        helpers([helper("Anna")]);
        MockServer.override("/api/bookings", function (sUrl, o) {
            if (o && o.method === "POST") { return MockServer.respond({ success: false, code: "helper_paused", error: "server text" }, 409); }
            return MockServer.respond({ success: true, bookings: [], newCount: 0 });
        });
        start(Given);
        openCleaning(When);
        onCard(When, "Anna", "sap-icon://appointment-2");
        inForm(When, function (d) { Opa5.assert.strictEqual(sendBtn(d).getText(), "Send Request"); helpers([helper("Anna", { accepts_bookings: false })]); });
        pick(When, weekday(1), "09:00");
        send(When);
        var fn = function (d) {
            Opa5.assert.ok(/not taking bookings/.test(d.getDomRef().textContent) && !Array.prototype.some.call(document.querySelectorAll(".sapMMessageToast"), function (e) { return /server text/.test(e.textContent); }), "Explained in the user's language");
            Opa5.assert.strictEqual(sendBtn(d).getText(), "Message", "The main button is Message now");
        };
        fn.until = function (d) { return sendBtn(d).getText() === "Message" && /not taking bookings/.test(d.getDomRef().textContent); };
        inForm(Then, fn, "The form did not notice");
        Then.waitFor({ id: "searchPage", viewName: VIEW, searchOpenDialogs: false, visible: false, check: function () { var c = cardButtons("Anna"); return c && c.buttons[0] === "Message"; },
            success: function () { Opa5.assert.ok(true, "The card behind it followed"); }, errorMessage: "The card still says Book" });
        send(When);
        Then.waitFor({ controlType: "sap.m.Title", viewName: VIEW, visible: false, check: function (a) { return a.some(function (t) { return t.getModel("appData").getProperty("/currentDmOtherName") === "Anna"; }); },
            success: function () { Opa5.assert.ok(true, "Message opens the chat with Anna"); }, errorMessage: "No chat" });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Expired request: not on Home, not acceptable, leads to other helpers", function (Given, When, Then) {
        var b = function (id, sDay, sTime, sStatus, bHelper) {
            return { id: id, customer_id: bHelper ? "c9" : ME, customer_name: "Max Kunde", provider_id: bHelper ? ME : "Anna", provider_name: "Anna", service: "Cleaning", scheduled_date: sDay, scheduled_time: sTime, status: sStatus };
        };
        helpers([helper("Anna")]);
        MockServer.override("/api/bookings/user/", function () { return MockServer.respond({ success: true, newCount: 0, bookings: [
            b("PASSED", day(0), "00:00", "pending"), b("ASKED", day(0), "00:00", "pending", true), b("TODAY", day(0), null, "pending"), b("AHEAD", day(2), "10:00", "confirmed")] }); });
        start(Given);
        Then.waitFor({ id: "homeNextBooking", viewName: VIEW, check: function (o) { return !!o.getDomRef(); }, success: function (o) {
            Opa5.assert.ok(!/00:00/.test(o.getDomRef().textContent) && /Today/.test(o.getDomRef().textContent), "Today without a time still counts, the passed one does not: " + o.getDomRef().textContent);
        }, errorMessage: "No next booking" });
        When.onTheDashboard.iPressNavTab("mySchedule");
        Then.waitFor({ id: "bookingsList", viewName: VIEW, matchers: function (l) { return l.getItems().length > 4 && !!l.getItems()[0].getDomRef(); }, success: function (l) {
            var m = {}, sGroup;
            l.getItems().forEach(function (i) { if (i.getTitle) { sGroup = i.getTitle(); return; }
                m[i.getBindingContext("appData").getProperty("id")] = { group: sGroup, text: i.getDomRef().textContent, buttons: Array.prototype.map.call(i.getDomRef().querySelectorAll(".sapMBtn"), function (e) { return e.textContent; }) }; });
            Opa5.assert.strictEqual(m.PASSED.group, "Past and closed"); Opa5.assert.ok(/Expired - no reply/.test(m.PASSED.text), "Labelled as expired");
            var oHead = l.getItems().filter(function (i) { return !i.getTitle && i.getBindingContext("appData").getProperty("id") === "PASSED"; })[0].getDomRef().querySelector(".bookingInfoBox");
            Opa5.assert.ok(oHead.getBoundingClientRect().width >= 110, "The long label does not squeeze the name: " + oHead.getBoundingClientRect().width);
            Opa5.assert.deepEqual(m.PASSED.buttons, ["Find other helpers", "Profile"], "No Cancel for something that is over");
            Opa5.assert.deepEqual(m.ASKED.buttons, [], "The helper can no longer accept it");
            Opa5.assert.strictEqual(m.TODAY.group, "Upcoming"); Opa5.assert.strictEqual(m.AHEAD.group, "Upcoming");
        }, errorMessage: "Bookings not shown" });
        When.waitFor({ controlType: "sap.m.Button", viewName: VIEW, matchers: function (o) { return o.getText() === "Find other helpers"; }, actions: new Press(), errorMessage: "No such action" });
        Then.waitFor({ id: "navContainer", viewName: VIEW, check: function (n) { return /searchPage$/.test(n.getCurrentPage().getId()); }, success: function (n) {
            Opa5.assert.strictEqual(n.getModel("appData").getProperty("/selectedCategoryName"), "Cleaning", "Helpers of the same category");
        }, errorMessage: "The search did not open" });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Browse: no overdue task, nothing beyond 50 km, and a way to look further", function (Given, When, Then) {
        function task(id, o) { return Object.assign({ id: id, poster_id: "x", poster_name: "Max", title: id, category: "Cleaning", status: "open", location: "Bonn", created_at: day(-1), task_date: day(3), lat: 50.7, lng: 7.1 }, o); }
        MockServer.override("/api/tasks?", function () { return MockServer.respond({ success: true, tasks: [task("BONN"), task("OLD", { lat: 52.52, lng: 13.4, task_date: day(-2) })] }); });
        start(Given);
        When.waitFor({ id: "dashboardPage", viewName: VIEW, success: function (p) { p.getModel("appData").setProperty("/user/location", { lat: 52.52, lng: 13.405 }); } });
        When.onTheDashboard.iPressNavTab("tasks");
        Then.waitFor({ id: "farTasksBtn", viewName: VIEW, success: function (b) {
            Opa5.assert.ok(/No tasks near you/.test(document.body.textContent), "The empty screen says why");
            Opa5.assert.strictEqual(b.getModel("appData").getProperty("/openTaskCount"), 0, "The menu does not count what is not shown");
        }, actions: new Press(), errorMessage: "No empty screen for far tasks" });
        Then.waitFor({ id: "taskFeedList", viewName: VIEW, check: function (l) { return l.getItems().length === 1; }, success: function (l) {
            Opa5.assert.strictEqual(l.getItems()[0].getBindingContext("appData").getProperty("id"), "BONN", "The far one appears, the overdue one stays hidden");
        }, errorMessage: "The far task did not appear" });
        When.waitFor({ id: "taskDistBtn", viewName: VIEW, actions: new Press() });
        When.waitFor({ controlType: "sap.m.Button", searchOpenDialogs: true, matchers: function (b) { return b.getText() === "Within 100 km"; }, actions: new Press(), errorMessage: "No distance menu" });
        Then.waitFor({ id: "farTasksBtn", viewName: VIEW, success: function () { Opa5.assert.ok(true, "Within 100 km there is nothing again"); }, errorMessage: "The distance was not applied" });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Profile form: the pause switch is on by default and is saved", function (Given, When, Then) {
        var oSaved = null;
        MockServer.override("/api/users/" + ME, function (sUrl, o) { oSaved = JSON.parse(o.body); return MockServer.respond({ success: true }); });
        start(Given);
        When.waitFor({ id: "dashboardPage", viewName: VIEW, check: function (p) { return !!p.getModel("appData").getProperty("/user/id"); }, success: function (p) { ctrl(p).onEditProfile(); } });
        When.waitFor({ id: "acceptsBookingsSwitch", viewName: VIEW, success: function (s) { Opa5.assert.strictEqual(s.getState(), true, "On unless switched off"); }, errorMessage: "No switch in the profile form" });
        When.waitFor({ id: "acceptsBookingsSwitch", viewName: VIEW, actions: new Press() });
        Then.waitFor({ id: "acceptsBookingsSwitch", viewName: VIEW, check: function (s) { return !s.getState(); }, success: function (s) {
            Opa5.assert.ok(ctrl(s)._isProfileChanged(), "Counts as a change, so leaving asks first");
            ctrl(s).onSaveProfile();
            Opa5.assert.strictEqual(oSaved && oSaved.accepts_bookings, false, "The server is told");
        }, errorMessage: "The switch did not move" });
        Then.iTeardownMyUIComponent();
    });
});
