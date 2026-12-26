/**
 * OPA5 Journey — missing fields turn red, a new search opens at the top, focus frames
 * only with the Tab key, buttons away from the edge, and space between icon and label with large text.
 */
sap.ui.define([
    "sap/ui/test/opaQunit",
    "sap/ui/test/Opa5",
    "sap/ui/test/actions/Press",
    "helphub/test/integration/pages/DashboardPage",
    "helphub/test/integration/pages/SchedulePage",
    "helphub/test/integration/pages/BookingPage",
    "helphub/test/mockserver/MockServer"
], function (opaTest, Opa5, Press, DashboardPage, SchedulePage, BookingPage, MockServer) {
    "use strict";

    var VIEW = "helphub.view.Dashboard", oHtml = document.documentElement, sHtml;

    QUnit.module("Missing fields, search position, focus frames, button bars", {
        before: function () { MockServer.start(); },
        beforeEach: function () { sHtml = oHtml.className; },
        afterEach: function () { oHtml.className = sHtml; MockServer.clearOverrides(); },
        after: function () { MockServer.stop(); }
    });

    function start(Given) { Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } }); }
    function ctrl(o) { while (!o.getController) { o = o.getParent(); } return o.getController(); }
    function focused(o) { return o.getDomRef().contains(document.activeElement); }
    function text(o, s) { return o.getModel("i18n").getResourceBundle().getText(s); }

    opaTest("Post a task: everything missing turns red at once and clears when filled in", function (Given, When, Then) {
        var iPosts = 0;
        MockServer.override("/api/tasks", function (sUrl, o) {
            if (o && o.method === "POST") { iPosts++; }
            return MockServer.respond({ success: true, tasks: [] });
        });
        function states(a) { return [a[0].getValueState(), a[1].getValueState()]; }
        var IDS = ["taskTitle", "taskCategorySelect"];
        start(Given);
        When.waitFor({ id: "dashboardPage", viewName: VIEW, success: function (o) { ctrl(o).onOpenPostTask(); } });
        Then.waitFor({ id: IDS, viewName: VIEW, success: function (a) { Opa5.assert.deepEqual(states(a), ["None", "None"], "Nothing is red before the button is pressed"); } });
        When.waitFor({ id: "taskPublishBtn", viewName: VIEW, actions: new Press() });
        Then.waitFor({ id: IDS, viewName: VIEW, success: function (a) {
            Opa5.assert.deepEqual(states(a), ["Error", "Error"], "Title and category are red");
            // What a phone does after a tap: the button takes the focus.
            ctrl(a[0]).byId("taskPublishBtn").focus();
        } });
        Then.waitFor({ id: IDS, viewName: VIEW, check: function (a) { return focused(a[0]); }, success: function (a) {
            Opa5.assert.ok(true, "The title is ready to type");
            Opa5.assert.strictEqual(a[0].getValueStateText(), text(a[0], "taskErrNoTitle"), "It says what is missing");
            a[0].getModel("appData").setProperty("/taskForm/title", "  ");
            Opa5.assert.strictEqual(a[0].getValueState(), "Error", "Spaces are not a title");
            var oInner = a[0].getDomRef("inner"); oInner.value = "Walk the dog"; oInner.dispatchEvent(new Event("input", { bubbles: true }));
        }, errorMessage: "The form did not stay open" });
        Then.waitFor({ id: IDS, viewName: VIEW, check: function (a) { return states(a)[0] === "None"; }, success: function (a) {
            Opa5.assert.deepEqual(states(a), ["None", "Error"], "The title clears while typing, the category stays red");
        }, errorMessage: "The title stays red while typing" });
        When.waitFor({ id: "taskPublishBtn", viewName: VIEW, actions: new Press() });
        Then.waitFor({ id: IDS, viewName: VIEW, check: function (a) { return focused(a[1]); }, success: function (a) {
            Opa5.assert.strictEqual(a[1].getValueStateText(), text(a[1], "taskErrNoCategory"), "Now the category has the focus and says what is missing");
            a[1].getModel("appData").setProperty("/taskForm/category", "Pet Care");
            Opa5.assert.deepEqual(states(a), ["None", "None"], "Both filled in, nothing is red");
            Opa5.assert.strictEqual(iPosts, 0, "Nothing was sent");
            ctrl(a[0]).onClosePostTask(); ctrl(a[0]).onOpenPostTask();
        } });
        Then.waitFor({ id: IDS, viewName: VIEW, success: function (a) { Opa5.assert.deepEqual(states(a), ["None", "None"], "A new form starts without red"); ctrl(a[0]).onClosePostTask(); } });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Booking: a missing date turns red and gets the focus", function (Given, When, Then) {
        start(Given);
        When.onTheDashboard.iPressNavTab("mySchedule");
        When.onTheSchedulePage.iPressViewProfileButton();
        When.onTheBookingDialog.iPressBook();
        Then.waitFor({ id: "bookingDate", viewName: VIEW, success: function (o) { Opa5.assert.strictEqual(o.getValueState(), "None", "Not red at the start"); } });
        When.waitFor({ id: "bookingSendBtn", viewName: VIEW, actions: new Press() });
        Then.waitFor({ id: "bookingDate", viewName: VIEW, check: focused, success: function (o) {
            Opa5.assert.strictEqual(o.getValueState(), "Error", "Red, and in focus");
            Opa5.assert.strictEqual(o.getValueStateText(), text(o, "bookingErrNoDate"), "It says what is missing");
            o.getModel("appData").setProperty("/bookingForm/date", "2099-01-05");
            Opa5.assert.strictEqual(o.getValueState(), "None", "Clears with a date");
            ctrl(o).onCloseBooking();
        }, errorMessage: "The booking form did not stay open" });
        Then.iTeardownMyUIComponent();
    });

    opaTest("A new search opens at the top, not where the last one was left", function (Given, When, Then) {
        function area() { return document.querySelector("[id$='searchPage'] > section"); }
        function current(o) { return ctrl(o).byId("navContainer").getCurrentPage() === o; }
        start(Given);
        When.onTheDashboard.iPressServiceTile("Cleaning");
        When.waitFor({ id: "searchPage", viewName: VIEW, check: function (o) { return current(o) && document.querySelectorAll(".hhExpertBookBtn").length > 0; }, success: function (o) {
            // Few helpers in the test data: make room to scroll on every screen size.
            var oRoom = document.createElement("div"); oRoom.style.height = "2000px"; area().appendChild(oRoom);
            area().scrollTop = 500;
            Opa5.assert.strictEqual(area().scrollTop, 500, "Scrolled down");
            ctrl(o).byId("navContainer").to(ctrl(o).byId("dashboardPage"));
        }, errorMessage: "No search results" });
        When.onTheDashboard.iPressServiceTile("Cleaning");
        Then.waitFor({ id: "searchPage", viewName: VIEW, check: current, success: function () {
            Opa5.assert.strictEqual(area().scrollTop, 0, "At the top again");
        }, errorMessage: "The search did not open again" });
        Then.iTeardownMyUIComponent();
    });

    opaTest("No focus frame on any device until the Tab key is used", function (Given, When, Then) {
        function frame(o) { var s = getComputedStyle(o.getDomRef().querySelector(".sapMFocusable"), "::before"); return s.content !== "none" && s.display !== "none"; }
        start(Given);
        When.onTheDashboard.iPressNavTab("tasks");
        Then.waitFor({ id: "tasksPostBtn", viewName: VIEW, success: function (o) {
            // Whether the browser wants a frame depends on what was touched before, so the
            // test draws the one of the theme itself.
            var oStyle = document.head.appendChild(document.createElement("style"));
            oStyle.textContent = ".hhTestFrame > .sapMFocusable::before { content: ''; border: 2px solid; }";
            o.addStyleClass("hhTestFrame");
            ["phone", "computer"].forEach(function (sDevice) {
                oHtml.classList.toggle("sap-desktop", sDevice === "computer");
                document.dispatchEvent(new Event("pointerdown"));
                Opa5.assert.notOk(frame(o), sDevice + ": none after a touch or click");
                document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" }));
                Opa5.assert.ok(frame(o), sDevice + ": there with the Tab key");
            });
            document.dispatchEvent(new Event("pointerdown"));
            Opa5.assert.notOk(frame(o), "Gone after the next click");
            oStyle.remove();
        } });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Buttons keep 16px to the edge of a window, and large icons keep off the label", function (Given, When, Then) {
        function check(sOpen, sId, bIcon) {
            When.waitFor({ id: "dashboardPage", viewName: VIEW, success: function (o) { ctrl(o)[sOpen](); } });
            Then.waitFor({ controlType: "sap.m.Dialog", searchOpenDialogs: true, matchers: function (o) { return o.getId().indexOf(sId) >= 0 && o.oPopup.getOpenState() === "OPEN"; }, success: function (a) {
                var oDom = a[0].getDomRef(), oBox = oDom.getBoundingClientRect(), fRight = 0;
                oDom.querySelectorAll(".sapMDialogFooter .sapMBtn").forEach(function (e) { if (e.offsetHeight && e.textContent) { fRight = Math.max(fRight, e.getBoundingClientRect().right); } });
                Opa5.assert.ok(fRight > 0 && oBox.right - fRight >= 16 && oBox.right - fRight < 20, sId + ": " + (oBox.right - fRight) + "px at the edge");
                if (bIcon) {
                    var oIcon = oDom.querySelector(".sapMDialogFooter .sapMBtnText > .sapMBtnIcon"), oLabel = oIcon.nextElementSibling;
                    // 1.5x, the way Android enlarges it. ::before holds the glyph; this one is 0.875em wide.
                    oIcon.style.setProperty("font-size", "24px", "important");
                    var fGlyph = parseFloat(getComputedStyle(oIcon, "::before").width);
                    Opa5.assert.ok(fGlyph >= 20.9, "Room for the glyph: " + fGlyph);
                    Opa5.assert.ok(oLabel.getBoundingClientRect().left - oIcon.getBoundingClientRect().left - fGlyph >= 5, "and a gap to the label");
                }
                a[0].close();
            }, errorMessage: sId + " did not open" });
        }
        start(Given);
        check("onOpenPostTask", "postTaskDialog", true);
        check("onOpenFeedback", "feedbackDialog");
        check("onOpenHelp", "helpFaqDialog");
        Then.iTeardownMyUIComponent();
    });
});
