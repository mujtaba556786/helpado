/**
 * OPA5 Journey — what the packaged phone apps need: the Android back key, the chat
 * above the iPhone keyboard, and the location question where it makes sense.
 */
sap.ui.define([
    "sap/ui/test/opaQunit",
    "sap/ui/test/Opa5",
    "sap/ui/test/actions/Press",
    "sap/m/MessageToast",
    "sap/m/Popover",
    "helphub/test/integration/pages/DashboardPage",
    "helphub/test/mockserver/MockServer"
], function (opaTest, Opa5, Press, MessageToast, Popover, DashboardPage, MockServer) {
    "use strict";

    var VIEW = "helphub.view.Dashboard", TOAST = ".sapMMessageToast";
    var fnReal, iAsked;

    QUnit.module("Phone apps — back key, keyboard in the chat, location question", {
        before: function () { MockServer.start(); },
        beforeEach: function () {
            var oGeo = navigator.geolocation;
            iAsked = 0; fnReal = oGeo.getCurrentPosition;
            oGeo.getCurrentPosition = function () { iAsked++; };
        },
        afterEach: function () {
            navigator.geolocation.getCurrentPosition = fnReal;
            delete window.visualViewport;   // back to the browser's own
            delete navigator.app;
            MockServer.clearOverrides();
        },
        after: function () { MockServer.stop(); }
    });

    function start(Given) { Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } }); }
    function ctrl(o) { while (!o.getController) { o = o.getParent(); } return o.getController(); }
    function back() { document.dispatchEvent(new Event("backbutton")); }
    // Only the message of the back key: others ("Welcome back") may be on the screen as well.
    function exitToast(o) {
        var s = o.getModel("i18n").getResourceBundle().getText("pressBackAgain");
        return Array.prototype.some.call(document.querySelectorAll(TOAST), function (e) { return e.textContent === s; });
    }
    function current(o) { return ctrl(o).byId("navContainer").getCurrentPage(); }

    function onPage(Then, sId, sText, fn) {
        Then.waitFor({ id: sId, viewName: VIEW, check: function (o) { return current(o) === o; },
            success: function (o) { Opa5.assert.ok(true, sText); if (fn) { fn(o); } }, errorMessage: "Not on " + sId + ": " + sText });
    }

    opaTest("Android back key: unsaved profile changes are asked about, not lost", function (Given, When, Then) {
        start(Given);
        When.waitFor({ id: "dashboardPage", viewName: VIEW, success: function (o) { ctrl(o).onEditProfile(); } });
        onPage(Then, "editPage", "Profile open", function (o) {
            var m = o.getModel("appData"); m.setProperty("/user/bio", (m.getProperty("/user/bio") || "") + " new text");
            back();
        });
        Then.waitFor({ controlType: "sap.m.Dialog", searchOpenDialogs: true,
            success: function (a) {
                Opa5.assert.strictEqual(a.length, 1, "The question is open: " + a[0].getTitle());
                Opa5.assert.notOk(exitToast(a[0]), "no exit message");
                back();
            }, errorMessage: "No question about unsaved changes" });
        onPage(Then, "editPage", "Another press closes the question and stays in the profile");
        Then.iTeardownMyUIComponent();
    });

    opaTest("Android back key: closes an open menu first; a short message does not use up the press", function (Given, When, Then) {
        start(Given);
        When.onTheDashboard.iPressServiceTile("Cleaning");
        onPage(Then, "searchPage", "Results open", function (o) {
            var oPop = new Popover("backKeyPopover", { showHeader: false });
            o.addDependent(oPop);
            oPop.openBy(o);
        });
        Then.waitFor({ controlType: "sap.m.Popover", searchOpenDialogs: true, matchers: function (o) { return o.getId() === "backKeyPopover"; },
            success: back, errorMessage: "No menu" });
        Then.waitFor({ id: "searchPage", viewName: VIEW, check: function () { return !sap.ui.getCore().byId("backKeyPopover").isOpen(); },
            success: function (o) {
                Opa5.assert.strictEqual(current(o), o, "The menu is closed, the results are still there");
                MessageToast.show("Saved");
                back();
            }, errorMessage: "The menu is still open" });
        onPage(Then, "dashboardPage", "One press goes home although a message is showing");
        Then.iTeardownMyUIComponent();
    });

    // The back key closed every window directly, also those that have to be answered.
    opaTest("Android back key: the terms and the question for the name cannot be skipped", function (Given, When, Then) {
        function stays(oDlg, sText) {
            back();
            return new Promise(function (r) { setTimeout(r, 700); }).then(function () {   // longer than the closing animation
                Opa5.assert.ok(oDlg.isOpen(), sText);
                oDlg.close();
            });
        }
        function check(sOpen, sId, sText) {
            var bDone = false;
            When.waitFor({ id: "dashboardPage", viewName: VIEW, success: function (o) { ctrl(o)[sOpen]().then(function (d) { d.open(); }); } });
            Then.waitFor({ controlType: "sap.m.Dialog", searchOpenDialogs: true,
                matchers: function (o) { return o.getId().indexOf(sId) >= 0 && o.oPopup.getOpenState() === "OPEN"; },
                success: function (a) { stays(a[0], sText).then(function () { bDone = true; }); }, errorMessage: sId + " did not open" });
            Then.waitFor({ check: function () { return bDone; }, success: function () {} });
        }
        start(Given);
        check("_getTermsDialog", "termsAcceptanceDialog", "The terms stay open");
        check("_getNameDialog", "nameDialog", "The question for the name stays open");
        Then.iTeardownMyUIComponent();
    });

    opaTest("A half-filled task is not thrown away without asking; an empty form just closes", function (Given, When, Then) {
        var oForm;
        function form(When, sTitle) {
            When.waitFor({ id: "dashboardPage", viewName: VIEW, success: function (o) { ctrl(o).onOpenPostTask(); } });
            When.waitFor({ id: "postTaskDialog", viewName: VIEW, check: function (d) { return d.isOpen() && d.oPopup.getOpenState() === "OPEN"; }, success: function (d) {
                oForm = d; d.getModel("appData").setProperty("/taskForm/title", sTitle);
            } });
        }
        function question(Then, fn) {
            Then.waitFor({ controlType: "sap.m.Dialog", searchOpenDialogs: true, matchers: function (o) { return o.data("sheet") === "discardTask" && o.oPopup.getOpenState() === "OPEN"; },
                success: function (a) { fn(a[0]); }, errorMessage: "No question" });
        }
        function press(oSheet, sClass) { oSheet.findAggregatedObjects(true, function (o) { return o.hasStyleClass && o.hasStyleClass(sClass); })[0].firePress(); }
        function closed(Then, sText) { Then.waitFor({ check: function () { return !oForm.isOpen(); }, success: function () { Opa5.assert.ok(true, sText); }, errorMessage: "Still open: " + sText }); }

        start(Given);
        form(When, "");
        When.waitFor({ success: back });
        closed(Then, "An empty form closes at once");
        form(When, "Water plants");
        When.waitFor({ success: back });
        question(Then, function (o) {
            Opa5.assert.ok(oForm.isOpen(), "Back asks first");
            press(o, "hhSheetCancelBtn");
        });
        Then.waitFor({ id: "postTaskDialog", viewName: VIEW, check: function () { return !Opa5.getWindow().document.querySelector(".hhSheet"); }, success: function (d) {
            Opa5.assert.strictEqual(d.getModel("appData").getProperty("/taskForm/title"), "Water plants", "Keep editing: the text is still there");
            d.getFooter().findAggregatedObjects(true, function (o) { return o.isA("sap.m.Button"); })[0].firePress();   // Cancel
        } });
        question(Then, function (o) { press(o, "hhSheetConfirmBtn"); });
        closed(Then, "Discard closes it");
        Then.iTeardownMyUIComponent();
    });

    // Last of them: its exit message stays on the screen for a while.
    opaTest("Android back key: from the profile and the results back home, there press twice to leave", function (Given, When, Then) {
        var iLeft = 0;
        navigator.app = { exitApp: function () { iLeft++; } };
        start(Given);
        // The app opened with a saved session: App.view's own empty container is older than the pages.
        When.waitFor({ id: "dashboardPage", viewName: VIEW, success: function (o) { ctrl(o).onEditProfile(); } });
        onPage(Then, "editPage", "Profile open", back);
        onPage(Then, "dashboardPage", "The back key closed the profile");
        When.onTheDashboard.iPressServiceTile("Cleaning");
        onPage(Then, "searchPage", "Results open", back);
        onPage(Then, "dashboardPage", "The back key closed the results", function (o) {
            Opa5.assert.notOk(exitToast(o), "No exit message on the way home");
            back();
        });
        Then.waitFor({ id: "dashboardPage", viewName: VIEW, check: exitToast,
            success: function () {
                Opa5.assert.strictEqual(iLeft, 0, "The first press on home only warns");
                back();
                Opa5.assert.strictEqual(iLeft, 1, "the second one leaves the app");
            }, errorMessage: "No exit message" });
        Then.iTeardownMyUIComponent();
    });

    opaTest("iPhone chat: with the keyboard open, name, newest message and input stay in view", function (Given, When, Then) {
        var oView = new EventTarget();
        function keyboard(iHeight) { oView.height = window.innerHeight - iHeight; oView.dispatchEvent(new Event("resize")); }
        oView.scale = 1; oView.offsetTop = 0; oView.height = window.innerHeight;
        Object.defineProperty(window, "visualViewport", { value: oView, configurable: true });
        MockServer.override("/api/messages/", function () {
            var a = []; for (var i = 0; i < 30; i++) { a.push({ id: "m" + i, conversation_id: "CONV1", sender_id: "p1", content: "Message " + i, is_read: 1, created_at: new Date().toISOString() }); }
            return MockServer.respond({ success: true, messages: a });
        });
        start(Given);
        When.onTheDashboard.iPressNavTab("messages");
        When.waitFor({ controlType: "sap.m.CustomListItem", viewName: VIEW, matchers: function (o) { var c = o.getBindingContext("appData"); return !!c && typeof c.getObject().other_name === "string"; }, actions: new Press() });
        Then.waitFor({ id: "dmMessageList", viewName: VIEW, check: function () { return document.querySelectorAll(".hhBubble").length === 30; },
            success: function () { keyboard(300); }, errorMessage: "The chat did not open" });
        function visible(e, iBottom) { var r = e.getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= iBottom + 1; }
        Then.waitFor({ id: "dmInput", viewName: VIEW,
            check: function (o) {
                if (window.innerWidth >= 600) { return true; }   // the chat is a window or a pane there
                var a = document.querySelectorAll(".hhBubble");
                return visible(o.getDomRef(), oView.height) && visible(a[a.length - 1], oView.height);
            },
            success: function (o) {
                var oDialog = document.querySelector("[id$='dmChatDialog']");
                if (window.innerWidth >= 600) { Opa5.assert.notOk(oDialog && oDialog.hasAttribute("data-hhkeyboard"), "Large screens are left alone"); return; }
                Opa5.assert.ok(true, "Input and newest message are above the keyboard");
                Opa5.assert.ok(visible(oDialog.querySelector("[id$='dmChatBackBtn']"), oView.height), "Back arrow and name are in view");
                keyboard(0);
                Opa5.assert.ok(Math.abs(oDialog.getBoundingClientRect().bottom - window.innerHeight) <= 1, "Full height again without the keyboard");
                ctrl(o).onCloseDmChat();
            }, errorMessage: "Input or newest message is hidden by the keyboard" });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Location: not asked at the start, only when the helper results open", function (Given, When, Then) {
        var oPerm = navigator.permissions, fnQuery = oPerm.query;
        oPerm.query = function () { return Promise.resolve({ state: "prompt" }); };
        start(Given);
        Then.waitFor({ id: "homeSearch", viewName: VIEW, success: function () { Opa5.assert.strictEqual(iAsked, 0, "Nobody is asked at the start"); } });
        When.onTheDashboard.iPressServiceTile("Cleaning");
        onPage(Then, "searchPage", "Results open", function () { Opa5.assert.strictEqual(iAsked, 1, "Asked once, with the results"); oPerm.query = fnQuery; });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Location: already allowed, so it is used from the start without a question", function (Given, When, Then) {
        var oPerm = navigator.permissions, fnQuery = oPerm.query;
        oPerm.query = function () { return Promise.resolve({ state: "granted" }); };
        navigator.geolocation.getCurrentPosition = function (fnOk) { fnOk({ coords: { latitude: 48.1, longitude: 11.5 } }); };
        start(Given);
        Then.waitFor({ id: "homeSearch", viewName: VIEW, check: function (o) { return !!o.getModel("appData") && o.getModel("appData").getProperty("/user/locationSource") === "gps"; },
            success: function (o) { Opa5.assert.deepEqual(o.getModel("appData").getProperty("/user/location"), { lat: 48.1, lng: 11.5 }, "Position is known"); oPerm.query = fnQuery; }, errorMessage: "Position not used" });
        Then.iTeardownMyUIComponent();
    });
});
