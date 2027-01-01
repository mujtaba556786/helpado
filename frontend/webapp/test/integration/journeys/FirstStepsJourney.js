/**
 * OPA5 Journey — what a new person needs before others can deal with them: a name
 * instead of the email, a city for helpers, an honest Apply button, and a review
 * from the completed booking.
 */
sap.ui.define([
    "sap/ui/test/opaQunit",
    "sap/ui/test/Opa5",
    "sap/ui/test/actions/Press",
    "sap/ui/test/actions/EnterText",
    "helphub/model/BookingRules",
    "helphub/test/mockdata/data",
    "helphub/test/integration/pages/DashboardPage",
    "helphub/test/integration/pages/TasksPage",
    "helphub/test/mockserver/MockServer"
], function (opaTest, Opa5, Press, EnterText, Rules, MockData, DashboardPage, TasksPage, MockServer) {
    "use strict";

    var VIEW = "helphub.view.Dashboard", ME = "U_TEST_001";

    QUnit.module("First steps: name, city, applying, reviewing", {
        before: function () { MockServer.start(); },
        afterEach: function () { MockServer.clearOverrides(); },
        after: function () { MockServer.stop(); }
    });

    function start(Given) { Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } }); }
    function text(o, s) { return o.getModel("i18n").getResourceBundle().getText(s); }
    function data(o, s) { return o.getModel("appData").getProperty(s); }
    function me(o) {
        MockServer.override("/api/auth/me", function () { return MockServer.respond({ success: true, user: Object.assign({}, MockData.USER, o) }); });
    }
    function toast() {
        var a = Opa5.getWindow().document.querySelectorAll(".sapMMessageToast");
        return a.length ? a[a.length - 1].textContent : "";
    }
    /** Collects what is sent to my record; vAnswer may be a function. */
    function saves(vAnswer) {
        var a = [];
        MockServer.override("/api/users/" + ME, function (sUrl, o) { a.push(JSON.parse(o.body)); return typeof vAnswer === "function" ? vAnswer() : MockServer.respond(vAnswer); });
        return a;
    }

    // ── Name ────────────────────────────────────────────────────────────

    opaTest("Without a name of my own I am asked for one, and a failed save can be repeated", function (Given, When, Then) {
        var bOnline = false;
        me({ name: "julia.t", name_missing: true });
        var aSent = saves(function () { return bOnline ? MockServer.respond({ success: true }) : Promise.reject(new TypeError("offline")); });
        start(Given);
        Then.waitFor({ id: "nameDialog", viewName: VIEW, success: function (d) {
            Opa5.assert.strictEqual(data(d, "/nameForm/value"), "", "The start of the email is not suggested");
        }, errorMessage: "Nobody asked for a name" });
        When.waitFor({ id: "nameDialogSaveBtn", viewName: VIEW, actions: new Press() });
        Then.waitFor({ id: "nameDialogInput", viewName: VIEW, check: function (i) { return i.getValueState() === "Error"; }, success: function () {
            Opa5.assert.strictEqual(aSent.length, 0, "Empty is not accepted");
        } });
        When.waitFor({ id: "nameDialogInput", viewName: VIEW, actions: new EnterText({ text: "julia@example.org" }) });
        When.waitFor({ id: "nameDialogSaveBtn", viewName: VIEW, actions: new Press(), success: function () { Opa5.assert.strictEqual(aSent.length, 0, "Neither is an email address"); } });
        When.waitFor({ id: "nameDialogInput", viewName: VIEW, actions: new EnterText({ text: "  julia T. " }) });
        When.waitFor({ id: "nameDialogSaveBtn", viewName: VIEW, actions: new Press() });
        Then.waitFor({ id: "nameDialogSaveBtn", viewName: VIEW, check: function (b) { return aSent.length === 1 && b.getEnabled(); }, success: function (b) {
            Opa5.assert.ok(b.getDomRef(), "Offline: the window stays open and Save works again");
            Opa5.assert.strictEqual(data(b, "/user/name"), "julia.t", "and nothing pretends to be saved");
            bOnline = true;
        }, errorMessage: "Save cannot be pressed again" });
        When.waitFor({ id: "nameDialogSaveBtn", viewName: VIEW, actions: new Press() });
        Then.waitFor({ id: "headerAvatar", viewName: VIEW, visible: false, check: function (o) { return data(o, "/user/name") === "Julia T."; }, success: function (o) {
            Opa5.assert.deepEqual(aSent[1], { name: "Julia T." }, "Only the name is sent, trimmed and with a capital");
            Opa5.assert.strictEqual(data(o, "/user/initials"), "JT");
        }, errorMessage: "The name was not saved" });
        Then.waitFor({ id: "headerAvatar", viewName: VIEW, success: function (o) {
            Opa5.assert.notOk(o.getParent() && Opa5.getWindow().document.querySelector(".sapMDialogOpen"), "The window is gone");
        } });
        Then.iTeardownMyUIComponent();
    });

    opaTest("The way out of the name question is Sign out; with a name nobody asks", function (Given, When, Then) {
        me({ name: "julia.t", name_missing: true });
        start(Given);
        When.waitFor({ id: "nameDialogSignOutBtn", viewName: VIEW, actions: new Press(), errorMessage: "There is no way out" });
        Then.waitFor({ viewName: "helphub.view.Login", controlType: "sap.m.Input", success: function () { Opa5.assert.ok(true, "Back at sign-in"); }, errorMessage: "Not signed out" });
        Then.iTeardownMyUIComponent();
        Given.waitFor({ success: function () { MockServer.stop(); MockServer.start(); me({ name_missing: false }); } });
        start(Given);
        Then.waitFor({ id: "dashboardPage", viewName: VIEW, check: function (p) { return !!data(p, "/user/id"); }, success: function (p) {
            var c = p; while (!c.getController) { c = c.getParent(); }
            var bAsked = false, fnOld = c.getController()._getNameDialog;
            c.getController()._getNameDialog = function () { bAsked = true; return fnOld.call(this); };
            c.getController()._checkTermsAccepted();
            var iStart = Date.now();
            Then.waitFor({ check: function () { return Date.now() - iStart > 600; }, success: function () { Opa5.assert.notOk(bAsked, "Not asked"); } });
        } });
        Then.iTeardownMyUIComponent();
    });

    // ── City ────────────────────────────────────────────────────────────

    function editProfile(When, oChange) {
        When.waitFor({ id: "headerAvatar", viewName: VIEW, actions: new Press() });
        When.waitFor({ id: "cityInput", viewName: VIEW, success: function (i) {
            var m = i.getModel("appData");
            Object.keys(oChange).forEach(function (k) { m.setProperty("/user/" + k, oChange[k]); });
        } });
    }
    var NOWHERE = { "address/city": "", "address/street": "", "address/houseNumber": "", "address/postalCode": "", "address/state": "" };

    opaTest("A helper needs a city; somebody who only looks for help does not", function (Given, When, Then) {
        var aSent = saves({ success: true, position: null });
        me({ lat: null, lng: null });
        start(Given);
        editProfile(When, Object.assign({ serviceCategories: ["Cleaning"] }, NOWHERE));
        Then.waitFor({ id: "helperCityStrip", viewName: VIEW, success: function (s) { Opa5.assert.strictEqual(s.getText(), text(s, "helperCityNeeded"), "The form says why"); }, errorMessage: "No note for a helper without a place" });
        When.waitFor({ id: "saveProfileBtn", viewName: VIEW, actions: new Press() });
        Then.waitFor({ id: ["cityInput", "cityLabel"], viewName: VIEW, check: function (a) { return a[0].getValueState() === "Error"; }, success: function (a) {
            Opa5.assert.strictEqual(a[0].getValueStateText(), text(a[0], "cityRequired"));
            Opa5.assert.ok(a[1].getRequired(), "The field is marked as required");
            Opa5.assert.strictEqual(aSent.length, 0, "Nothing was saved");
            a[0].getModel("appData").setProperty("/user/serviceCategories", []);
        }, errorMessage: "A helper could be saved without a city" });
        Then.waitFor({ id: "cityLabel", viewName: VIEW, check: function (l) { return !l.getRequired(); }, success: function () { Opa5.assert.ok(true, "Optional again"); } });
        When.waitFor({ id: "saveProfileBtn", viewName: VIEW, actions: new Press() });
        Then.waitFor({ id: "headerAvatar", viewName: VIEW, check: function () { return aSent.length === 1; }, success: function () { Opa5.assert.ok(true, "Saved without a city"); }, errorMessage: "A customer could not save" });
        Then.iTeardownMyUIComponent();
    });

    opaTest("A city that is not on the map is pointed out; once found, the note is gone", function (Given, When, Then) {
        var sNote, oPosition = null, aSent = saves(function () { return MockServer.respond({ success: true, position: oPosition }); });
        me({ lat: null, lng: null });
        start(Given);
        editProfile(When, Object.assign({ serviceCategories: ["Cleaning"] }, NOWHERE, { "address/city": "Brelin" }));
        When.waitFor({ id: "saveProfileBtn", viewName: VIEW, actions: new Press() });
        Then.waitFor({ id: "cityInput", viewName: VIEW, check: function (i) { return i.getValueState() === "Warning"; }, success: function (i) {
            Opa5.assert.strictEqual(i.getValueStateText(), text(i, "helperCityUnknown"));
            Opa5.assert.notStrictEqual(toast(), text(i, "profileSaved"), "Not just \"saved\"");
            sNote = text(i, "helperCityNotFound");
            i.getModel("appData").setProperty("/user/address/city", "Berlin");
            oPosition = { lat: 52.51, lng: 13.39 };
        }, errorMessage: "Nobody said that the city was not found" });
        When.waitFor({ controlType: "sap.m.Dialog", searchOpenDialogs: true, matchers: function (d) { return d.getDomRef().textContent.indexOf(sNote) >= 0; },
            success: function (a) { Opa5.assert.ok(true, "It says what to do"); a[0].getButtons()[0].firePress(); }, errorMessage: "No explanation" });
        When.waitFor({ id: "saveProfileBtn", viewName: VIEW, actions: new Press() });
        Then.waitFor({ id: "headerAvatar", viewName: VIEW, check: function (o) { return aSent.length === 2 && data(o, "/user/onMap") === true; }, success: function (o) {
            Opa5.assert.strictEqual(toast(), text(o, "helperNowVisible"), "Saved for the first time as a helper: now others can find them");
        }, errorMessage: "The found city did not count" });
        Then.iTeardownMyUIComponent();
    });

    opaTest("An address that is taken out of the profile takes its place with it", function (Given, When, Then) {
        saves({ success: true, position: null });
        me({ lat: 52.5, lng: 13.4, city: "Berlin" });
        start(Given);
        editProfile(When, Object.assign({ serviceCategories: [] }, NOWHERE));
        Then.waitFor({ id: "cityInput", viewName: VIEW, success: function (o) { Opa5.assert.ok(data(o, "/user/location"), "There was a place"); } });
        When.waitFor({ id: "saveProfileBtn", viewName: VIEW, actions: new Press() });
        Then.waitFor({ id: "headerAvatar", viewName: VIEW, check: function (o) { return !data(o, "/user/location"); }, success: function () {
            Opa5.assert.ok(true, "No distances from an address that is gone");
        }, errorMessage: "The old place stayed" });
        Then.iTeardownMyUIComponent();
    });

    // ── Helping ─────────────────────────────────────────────────────────

    function inView(o) {
        var r = o.getDomRef() && o.getDomRef().getBoundingClientRect();
        return !!r && r.height > 0 && r.top >= 0 && r.top < window.innerHeight * 0.6;
    }

    opaTest("'I want to help' on the landing page leads to that part of the profile, once", function (Given, When, Then) {
        var sUrl = location.href;
        localStorage.removeItem("helpado_onboarded");
        history.replaceState({}, "", location.pathname + "?start=help");
        start(Given);
        Then.waitFor({ id: "profileHelping", viewName: VIEW, check: inView, success: function () {
            Opa5.assert.strictEqual(location.search, "", "The address is clean again");
            history.replaceState({}, "", sUrl);
            Opa5.assert.strictEqual(localStorage.getItem("helpado_start_helping"), null, "Not asked for a second time");
            Opa5.assert.strictEqual(localStorage.getItem("helpado_onboarded"), "1", "and no tour in between");
        }, errorMessage: "The helper part of the profile did not open" });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Somebody who helps already, or said so long ago, gets the normal start page", function (Given, When, Then) {
        function stays(sWhy) {
            start(Given);
            Then.waitFor({ id: "headerAvatar", viewName: VIEW, check: function () { return localStorage.getItem("helpado_start_helping") === null; }, success: function (o) {
                var v = o; while (!v.getController) { v = v.getParent(); }
                Opa5.assert.strictEqual(v.byId("navContainer").getCurrentPage(), v.byId("dashboardPage"), sWhy);
                localStorage.setItem("helpado_start_helping", String(Date.now() - 48 * 3600 * 1000));
                MockServer.clearOverrides();
            }, errorMessage: "The wish was not looked at" });
            Then.iTeardownMyUIComponent();
        }
        me({ service_categories: "Cleaning", city: "Berlin", lat: 52.5, lng: 13.4 });
        localStorage.setItem("helpado_start_helping", String(Date.now()));
        stays("A helper");
        stays("Two days ago");
    });

    opaTest("The tour has the same way in", function (Given, When, Then) {
        When.waitFor({ success: function () { localStorage.removeItem("helpado_start_helping"); localStorage.removeItem("helpado_onboarded"); } });
        start(Given);
        When.waitFor({ id: "onboardHelpBtn", viewName: VIEW, searchOpenDialogs: true, actions: new Press(), errorMessage: "No way in from the tour" });
        Then.waitFor({ id: "profileHelping", viewName: VIEW, check: inView, success: function () {
            Opa5.assert.strictEqual(localStorage.getItem("helpado_onboarded"), "1", "The tour is over");
        }, errorMessage: "The tour did not lead to the helper part" });
        Then.iTeardownMyUIComponent();
    });

    // ── Applying ────────────────────────────────────────────────────────

    function openTask(When) {
        When.onTheDashboard.iPressNavTab("tasks");
        When.waitFor({ controlType: "sap.m.CustomListItem", viewName: VIEW, matchers: function (i) { var c = i.getBindingContext("appData"); return !!c && c.getProperty("id") === "TX"; },
            success: function (a) { a[0].firePress(); }, errorMessage: "The task is not in the list" });
    }
    function task(sStatus, aApplications, fnApply) {
        var o = { status: sStatus, applications: aApplications };
        function row() { return { id: "TX", poster_id: "c9", poster_name: "Lena B.", title: "Clean the flat", category: "Cleaning", budget: 40, location: "Berlin", status: o.status, lat: 52.52, lng: 13.4, created_at: new Date().toISOString() }; }
        MockServer.override("/api/tasks?", function (sUrl) { return MockServer.respond({ success: true, tasks: /assigned=|poster_id=/.test(sUrl) ? [] : [Object.assign(row(), { status: "open" })] }); });
        MockServer.override("/api/tasks/TX", function (sUrl) {
            return /apply$/.test(sUrl) ? fnApply(o) : MockServer.respond({ success: true, task: row(), applications: o.applications });
        });
    }
    function footer(oDialog) {
        return ["taskApplyBtn", "taskAppliedStatus"].map(function (s) { return oDialog.findAggregatedObjects(true, function (o) { return o.getId().slice(-s.length) === s; })[0].getVisible(); });
    }

    opaTest("Having applied shows \"Applied\" instead of the button", function (Given, When, Then) {
        task("open", [{ id: "A1", provider_id: ME }]);
        start(Given);
        openTask(When);
        Then.waitFor({ id: "taskDetailDialog", viewName: VIEW, success: function (d) { Opa5.assert.deepEqual(footer(d), [false, true], "No button, but the state"); } });
        Then.iTeardownMyUIComponent();
    });

    opaTest("A task that was taken meanwhile: the reason is given and the button goes", function (Given, When, Then) {
        task("open", [], function (o) { o.status = "assigned"; return MockServer.respond({ success: false, error: "This task is no longer open", code: "task_not_open" }, 409); });
        start(Given);
        openTask(When);
        Then.waitFor({ id: "taskDetailDialog", viewName: VIEW, success: function (d) { Opa5.assert.deepEqual(footer(d), [true, false], "At first I can apply"); } });
        When.waitFor({ id: "taskApplyBtn", viewName: VIEW, actions: new Press() });
        Then.waitFor({ id: "taskDetailDialog", viewName: VIEW, check: function (d) { return !footer(d)[0]; }, success: function (d) {
            Opa5.assert.strictEqual(toast(), text(d, "taskErrNotOpen"), "In my language");
            Opa5.assert.deepEqual(footer(d), [false, false], "Neither button nor \"Applied\"");
        }, errorMessage: "The button is still there" });
        Then.iTeardownMyUIComponent();
    });

    // ── Reviewing ───────────────────────────────────────────────────────

    opaTest("A completed booking offers the review, and then to change it", function (Given, When, Then) {
        var oMine = null, aSent = [];
        function booking(sId, o) {
            return Object.assign({ id: sId, customer_id: ME, provider_id: "p1", provider_name: "Sarah Martinez", service: "Cleaning", status: "completed",
                scheduled_date: Rules.berlinNow(new Date(Date.now() - 86400000)).day, scheduled_time: "10:00", my_review: null }, o);
        }
        MockServer.override("/api/bookings/user/", function () {
            return MockServer.respond({ success: true, newCount: 0, bookings: [booking("DONE", { my_review: oMine }), booking("OPEN", { status: "confirmed" }),
                booking("HELPED", { customer_id: "c9", customer_name: "Max", provider_id: ME }), booking("GONE", { provider_name: "Gelöschter Nutzer" }),
                booking("REMOVED", { my_review: { stars: 1, comment: "x", status: "rejected" } })] });
        });
        MockServer.override("/api/ratings", function (sUrl, o) {
            aSent.push(JSON.parse(o.body));
            oMine = { stars: aSent[aSent.length - 1].stars, comment: aSent[aSent.length - 1].comment, status: "pending" };
            return MockServer.respond({ success: true });
        });
        function review(oList, sId) {
            var oItem = oList.getItems().filter(function (i) { var c = i.getBindingContext("appData"); return c && c.getProperty("id") === sId; })[0];
            return oItem && oItem.findAggregatedObjects(true, function (b) { return b.isA("sap.m.Button") && b.getIcon() === "sap-icon://favorite" && b.getVisible(); })[0];
        }
        start(Given);
        When.onTheDashboard.iPressNavTab("mySchedule");
        When.waitFor({ id: "bookingsList", viewName: VIEW, check: function (l) { return !!review(l, "DONE"); }, success: function (l) {
            Opa5.assert.strictEqual(review(l, "DONE").getText(), text(l, "reviewShort"));
            Opa5.assert.deepEqual(["OPEN", "HELPED", "GONE", "REMOVED"].filter(function (s) { return review(l, s); }), [],
                "Not before completion, not by the helper, not for a deleted account, not after a removal");
            review(l, "DONE").firePress();
        }, errorMessage: "A completed booking cannot be reviewed" });
        When.waitFor({ id: "ratingDialog", viewName: VIEW, success: function (d) {
            Opa5.assert.strictEqual(data(d, "/selectedProfile/name"), "Sarah Martinez", "It names the helper");
            Opa5.assert.strictEqual(data(d, "/newRating"), 0, "No stars yet");
            d.getModel("appData").setProperty("/newRating", 4);
        } });
        When.waitFor({ id: "newRatingComment", viewName: VIEW, actions: new EnterText({ text: "Very good" }) });
        When.waitFor({ id: "ratingDialog", viewName: VIEW, success: function (d) { d.getBeginButton().firePress(); } });
        When.waitFor({ id: "bookingsList", viewName: VIEW, check: function (l) { var b = review(l, "DONE"); return !!b && b.getText() === text(l, "reviewChange"); }, success: function (l) {
            Opa5.assert.deepEqual([aSent.length, aSent[0].provider_id, aSent[0].stars, aSent[0].comment], [1, "p1", 4, "Very good"], "Sent once");
            Opa5.assert.strictEqual(toast(), text(l, "ratingSubmitted"), "It is visible at once, and says so");
            review(l, "DONE").firePress();
        }, errorMessage: "The button does not offer to change the review" });
        Then.waitFor({ id: ["ratingDialog", "newRatingComment"], viewName: VIEW, success: function (a) {
            Opa5.assert.deepEqual([data(a[0], "/newRating"), a[1].getValue()], [4, "Very good"], "With what I wrote");
        } });
        Then.iTeardownMyUIComponent();
    });
});
