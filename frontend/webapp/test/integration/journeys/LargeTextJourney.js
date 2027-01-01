/**
 * OPA5 Journey — labels and icons in the middle of their box with large text, a
 * profile that opens at the top, the title of the clock, and sent messages that stay.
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

    var VIEW = "helphub.view.Dashboard";
    var TARGETS = ".sapMBtnInner > .sapMBtnContent, .sapMBtnInner > .sapMBtnIcon.sapUiIcon, .sapMSegBBtnInner,"
        + " .sapMPanelWrappingDiv > .sapMPanelHdr, .sapMPanelWrappingDiv > .sapUiIcon, .hhEmptyIcon, .sapMInputBaseIcon.sapUiIcon,"
        + " .sapMSltArrow, .sapMSFS, .fiSvcIconWrap .sapUiIcon, .fiSvcIconWrap img, .sapMTPCNumber, .sapMSwtLabel";
    var GLYPH = ".sapUiIcon, .sapMSltArrow, .sapMSFS";
    var fnInterval, fnRefresh;

    QUnit.module("Large text, profile position, clock title, sent messages", {
        before: function () { MockServer.start(); },
        beforeEach: function () { fnInterval = window.setInterval; fnRefresh = null; },
        afterEach: function () { window.setInterval = fnInterval; MockServer.clearOverrides(); },
        after: function () { MockServer.stop(); }
    });

    function start(Given) { Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } }); }
    function ctrl(o) { while (!o.getController) { o = o.getParent(); } return o.getController(); }

    /** The way Android enlarges text: font size and line height grow, box heights do not. */
    function offCentre(fZoom) {
        var aEl = Array.prototype.filter.call(document.querySelectorAll(TARGETS), function (e) {
            return e.getClientRects().length && getComputedStyle(e).visibility !== "hidden" && !e.closest(".hhBottomNav");
        });
        var aStyle = aEl.map(function (e) { var s = getComputedStyle(e); return [parseFloat(s.fontSize), parseFloat(s.lineHeight)]; });
        aEl.forEach(function (e, i) {
            e.style.setProperty("font-size", aStyle[i][0] * fZoom + "px", "important");
            if (aStyle[i][1]) { e.style.setProperty("line-height", aStyle[i][1] * fZoom + "px", "important"); }
        });
        var aBad = [];
        aEl.forEach(function (e) {
            var oRange = document.createRange(), oText, oBox;
            // The glyph of an icon is drawn by ::before, which cannot be measured:
            // its line box is as tall as the line height and starts at the top, or is centred.
            if (e.matches("img")) { oText = e.getBoundingClientRect(); }
            else if (e.matches(GLYPH)) {
                var r = e.getBoundingClientRect(), s = getComputedStyle(e), fLine = parseFloat(s.lineHeight), fTop = parseFloat(s.paddingTop);
                var fMid = s.display.indexOf("flex") >= 0 ? (r.top + r.bottom) / 2 : r.top + fTop + fLine / 2;
                oText = { top: fMid, bottom: fMid, height: 1 };
            } else { oRange.selectNodeContents(e); oText = oRange.getBoundingClientRect(); }
            oBox = (e.closest(".sapMBtnInner, .fiSvcIconWrap") || (e.matches(".hhEmptyIcon,.sapMSegBBtnInner,.sapMTPCNumber") ? e : e.matches(".sapMSwtLabel") ? e.closest(".sapMSwt") : e.parentElement)).getBoundingClientRect();
            var fOff = (oText.top + oText.bottom - oBox.top - oBox.bottom) / 2;
            if (oText.height && Math.abs(fOff) > 1.5) { aBad.push(e.className.slice(0, 60) + " '" + e.textContent.slice(0, 15) + "' " + fOff.toFixed(1)); }
        });
        aEl.forEach(function (e) { e.style.removeProperty("font-size"); e.style.removeProperty("line-height"); });
        return { count: aEl.length, bad: aBad };
    }
    function centred(sWhere, iMin) {
        [1, 1.3, 1.5].forEach(function (f) {
            var o = offCentre(f);
            Opa5.assert.ok(o.count >= iMin, sWhere + ": " + o.count + " labels and icons measured");
            Opa5.assert.deepEqual(o.bad, [], sWhere + ", text at " + f + "x: all in the middle");
        });
    }
    function dialog(Then, sId, fn) {
        Then.waitFor({ controlType: "sap.m.Dialog", searchOpenDialogs: true,
            matchers: function (o) { return o.getId().indexOf(sId) >= 0 && o.oPopup.getOpenState() === "OPEN"; },
            success: function (a) { fn(a[0]); a[0].close(); }, errorMessage: sId + " did not open" });
    }

    opaTest("Large text: labels and icons stay in the middle of buttons, fields and rows", function (Given, When, Then) {
        start(Given);
        Then.waitFor({ id: "dashboardPage", viewName: VIEW, check: function () { return document.querySelectorAll(".fiSvcIconWrap img").length > 3; },
            success: function () { centred("Home", 12); }, errorMessage: "No category tiles" });
        When.onTheDashboard.iPressServiceTile("Cleaning");
        Then.waitFor({ id: "helperSearch", viewName: VIEW, check: function () { return document.querySelectorAll(".hhExpertBookBtn").length > 0; },
            success: function (o) { centred("Search", 8); var n = ctrl(o).byId("navContainer"); n.to(ctrl(o).byId("dashboardPage")); }, errorMessage: "No search results" });
        When.onTheDashboard.iPressNavTab("tasks");
        Then.waitFor({ id: "tasksPostBtn", viewName: VIEW, success: function (o) { centred("Tasks", 5); ctrl(o).onOpenFeedback(); } });
        dialog(Then, "feedbackDialog", function () { centred("Feedback", 6); });
        When.waitFor({ id: "dashboardPage", viewName: VIEW, success: function (o) { ctrl(o).onOpenHelp(); } });
        dialog(Then, "helpFaqDialog", function () {
            centred("Help", 10);
            var a = Array.prototype.map.call(document.querySelectorAll(".sapMPanelWrappingDiv"), function (e) { return e.getBoundingClientRect().height; });
            Opa5.assert.ok(a.length > 3 && Math.min.apply(null, a) >= 43.9, "Every question is a 44px row: " + a.join());
        });
        When.waitFor({ id: "dashboardPage", viewName: VIEW, success: function (o) { ctrl(o).onOpenPostTask(); } });
        dialog(Then, "postTaskDialog", function () { centred("Post a task", 5); });
        When.waitFor({ id: "dashboardPage", viewName: VIEW, success: function (o) { ctrl(o).onEditProfile(); } });
        Then.waitFor({ id: "saveProfileBtn", viewName: VIEW, success: function () { centred("Profile", 4); }, errorMessage: "No profile form" });
        Then.iTeardownMyUIComponent();
    });

    opaTest("My profile opens at the top, not where it was left", function (Given, When, Then) {
        function area() { return document.querySelector("[id$='editPage'] > section"); }
        function current(o) { return ctrl(o).byId("navContainer").getCurrentPage() === o; }
        start(Given);
        When.waitFor({ id: "dashboardPage", viewName: VIEW, success: function (o) { ctrl(o).onEditProfile(); } });
        When.waitFor({ id: "editPage", viewName: VIEW, check: current, success: function (o) {
            area().scrollTop = 400;
            Opa5.assert.ok(area().scrollTop > 100, "Scrolled down: " + area().scrollTop);
        }, errorMessage: "No profile form" });
        When.waitFor({ id: "editPage", viewName: VIEW, success: function (o) { o.fireNavButtonPress(); } });
        When.waitFor({ id: "dashboardPage", viewName: VIEW, check: current, success: function (o) { ctrl(o).onEditProfile(); }, errorMessage: "Not back home" });
        Then.waitFor({ id: "editPage", viewName: VIEW, check: current, success: function () {
            Opa5.assert.strictEqual(area().scrollTop, 0, "At the top again");
        }, errorMessage: "The profile did not open again" });
        Then.iTeardownMyUIComponent();
    });

    opaTest("The clock is titled with the name of the field, not with the example time", function (Given, When, Then) {
        start(Given);
        When.onTheDashboard.iPressNavTab("mySchedule");
        When.onTheSchedulePage.iPressViewProfileButton();
        When.onTheBookingDialog.iPressBook();
        Then.waitFor({ id: "bookingTime", viewName: VIEW, success: function (o) {
            // What TimePicker reads on phones: the first label of the field.
            var sId = o.getDomRef("inner").getAttribute("aria-labelledby").split(" ")[0];
            Opa5.assert.strictEqual(document.getElementById(sId).textContent, o.getModel("i18n").getResourceBundle().getText("preferredTime"), "First label of the field");
        }, errorMessage: "No time field" });
        When.onTheBookingDialog.iOpenTheTimePicker();
        Then.waitFor({ id: "bookingTime", viewName: VIEW, check: function () { return document.querySelectorAll(".sapMTPCNumber").length > 11; },
            success: function () { centred("Clock", 12); }, errorMessage: "No clock" });
        When.onTheBookingDialog.iCloseTheTimePicker();
        Then.iTeardownMyUIComponent();
    });

    function openChat(Given, When, fnMessages) {
        window.setInterval = function (fn, iMs) { if (iMs === 8000 && /_isDmChatSeen/.test(String(fn))) { fnRefresh = fn; return 0; } return fnInterval.apply(window, arguments); };
        MockServer.override("/api/messages", fnMessages);
        start(Given);
        When.onTheDashboard.iPressNavTab("messages");
        When.waitFor({ controlType: "sap.m.CustomListItem", viewName: VIEW, matchers: function (o) { var c = o.getBindingContext("appData"); return !!c && typeof c.getObject().other_name === "string"; }, actions: new Press() });
    }
    function send(When, sText) {
        When.waitFor({ id: "dmInput", viewName: VIEW, check: function (o) { return !!o.getDomRef() && !!fnRefresh; },
            success: function (o) { o.setValue(sText); ctrl(o).onDmSend(); }, errorMessage: "The chat did not open" });
    }
    function count(sText) { return Array.prototype.filter.call(document.querySelectorAll(".hhBubble"), function (e) { return e.textContent.indexOf(sText) >= 0; }).length; }

    opaTest("A sent message stays while an older answer of the server arrives, and is never doubled", function (Given, When, Then) {
        var aStored = [], bOld = true, iLists = 0;
        openChat(Given, When, function (sUrl, o) {
            if (o && o.method === "POST") {
                aStored.push({ id: "NEW1", conversation_id: "CONV1", sender_id: JSON.parse(o.body).sender_id, content: "Still here?", is_read: 0, created_at: new Date().toISOString() });
                return MockServer.respond({ success: true, messageId: "NEW1" });
            }
            if (/\/read/.test(sUrl)) { return MockServer.respond({ success: true }); }
            iLists++;
            return MockServer.respond({ success: true, messages: bOld ? [] : aStored.slice() });
        });
        send(When, "Still here?");
        var iBefore;
        When.waitFor({ check: function () { return count("Still here?") === 1; }, success: function () { iBefore = iLists; fnRefresh(); }, errorMessage: "The sent message is not shown" });
        Then.waitFor({ id: "dmInput", viewName: VIEW, check: function () { return iLists > iBefore; }, success: function (o) {
            var bDone = false; setTimeout(function () { bDone = true; }, 300);
            Then.waitFor({ check: function () { return bDone; }, success: function () {
                Opa5.assert.strictEqual(count("Still here?"), 1, "Still there after a list without it");
                Opa5.assert.strictEqual(ctrl(o)._dmMessages[0].id, "NEW1", "It can be edited and deleted");
                bOld = false; fnRefresh(); bDone = false; setTimeout(function () { bDone = true; }, 300);
            } });
            Then.waitFor({ check: function () { return bDone; }, success: function () {
                Opa5.assert.strictEqual(count("Still here?"), 1, "Once, when the list contains it");
                Opa5.assert.notOk(ctrl(o)._dmMessages[0].sending, "the one of the server");
            } });
        } });
        Then.iTeardownMyUIComponent();
    });

    opaTest("A message that was not sent does not look sent; its text is back in the field", function (Given, When, Then) {
        openChat(Given, When, function (sUrl, o) { return MockServer.respond(o && o.method === "POST" ? { success: false } : { success: true, messages: [] }); });
        send(When, "Please keep me");
        Then.waitFor({ id: "dmInput", viewName: VIEW, check: function (o) { return o.getValue() === "Please keep me"; },
            success: function () { Opa5.assert.strictEqual(count("Please keep me"), 0, "No bubble, and the text can be sent again"); },
            errorMessage: "The text is lost" });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Large text: every label of the bottom menu is whole, in all languages", function (Given, When, Then) {
        var oCfg = sap.ui.getCore().getConfiguration(), sBefore = oCfg.getLanguage(), iWidth = 400, oStyle;
        function labels() { return Array.prototype.filter.call(document.querySelectorAll(".hhBottomNav .sapMBtnContent"), function (e) { return e.clientWidth; }); }
        start(Given);
        When.waitFor({ id: "dashboardPage", viewName: VIEW, success: function () {
            oStyle = document.createElement("style");
            // 1.3x text in a menu as wide as a phone; the size from NavFit.js still counts.
            oStyle.textContent = ".hhBottomNav.sapMBar, .hhBottomNav .sapMBarMiddle, .hhBottomNav .sapMBarPH, .hhBottomNavRow { width: " + iWidth + "px !important; min-width: " + iWidth + "px !important; }"
                + ".hhBottomNavRow { flex-direction: row !important; }"
                + ".hhBottomNavRow > .sapMFlexItem { flex: 1 1 0 !important; }"
                + ".hhBottomNav .hhNavBtn .sapMBtnInner { flex-direction: column !important; }"
                + ".hhBottomNav .hhNavBtn .sapMBtnContent { font-size: calc(0.975rem * var(--hhNavFit, 1)) !important; }";
            document.head.appendChild(oStyle);
        } });
        ["de", "tr", "ar", "en"].forEach(function (sLang) {
            When.waitFor({ success: function () { oCfg.setLanguage(sLang); } });
            Then.waitFor({ id: "dashboardPage", viewName: VIEW, check: function () {
                var a = labels();
                return a.length === 5 && a.every(function (e) { return e.scrollWidth <= e.clientWidth; });
            }, success: function () {
                Opa5.assert.ok(labels().every(function (e) { return parseFloat(getComputedStyle(e).fontSize) >= 9; }), sLang + ": " + labels().map(function (e) { return e.textContent; }).join(" | "));
            }, errorMessage: sLang + ": a label is cut off" });
        });
        Then.waitFor({ success: function () { oStyle.remove(); oCfg.setLanguage(sBefore); } });
        Then.iTeardownMyUIComponent();
    });
});
