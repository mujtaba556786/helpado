/**
 * OPA5 Journey — home search field, booking form, chat header, deleted messages and users.
 */
sap.ui.define([
    "sap/ui/test/opaQunit",
    "sap/ui/test/Opa5",
    "sap/ui/test/actions/Press",
    "helphub/test/integration/pages/DashboardPage",
    "helphub/test/mockserver/MockServer"
], function (opaTest, Opa5, Press, DashboardPage, MockServer) {
    "use strict";

    var VIEW = "helphub.view.Dashboard", ERASED = "Gelöschter Nutzer", ME = "U_TEST_001";

    QUnit.module("Finishing touches — search field, booking form, chat, deleted users", {
        before: function () { MockServer.start(); },
        afterEach: function () { MockServer.clearOverrides(); },
        after: function () { MockServer.stop(); }
    });

    function start(Given) { Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } }); }
    function ctrl(o) { while (!o.getController) { o = o.getParent(); } return o.getController(); }
    function rect(e) { return e.getBoundingClientRect(); }
    function day(n) { var d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
    function texts(sSel) { return Array.prototype.filter.call(document.querySelectorAll(sSel), function (e) { return e.getClientRects().length; }).map(function (e) { return e.textContent; }); }

    opaTest("Home: the search field is empty after a search and after another tab", function (Given, When, Then) {
        start(Given);
        function type(sText, bSearch) {
            When.waitFor({ id: "homeSearch", viewName: VIEW, success: function (o) { o.setValue(sText); if (bSearch) { o.fireSearch({ query: sText }); } } });
        }
        function isEmpty(sWhen) {
            Then.waitFor({ id: "homeSearch", viewName: VIEW, check: function (o) { return o.getValue() === ""; },
                success: function (o) { Opa5.assert.strictEqual(o.getDomRef().querySelector("input").value, "", sWhen); }, errorMessage: "Old text is left " + sWhen });
        }
        type("Lisa", true);
        Then.waitFor({ id: "searchPage", viewName: VIEW, check: function (o) { return ctrl(o).byId("navContainer").getCurrentPage() === o; },
            success: function (o) {
                Opa5.assert.strictEqual(o.getModel("appData").getProperty("/searchText"), "Lisa", "The results keep the text of the search that is running");
                ctrl(o).onNavBack();
            }, errorMessage: "No results" });
        isEmpty("after coming back from the results");
        type("half a wo");
        When.onTheDashboard.iPressNavTab("saved");
        When.onTheDashboard.iPressNavTab("findHelp");
        isEmpty("after a visit to another tab");
        Then.iTeardownMyUIComponent();
    });

    opaTest("Booking form: the name starts under the title, the buttons sit as in Post a Task", function (Given, When, Then) {
        var aPost;
        function buttons(d) {
            return Array.prototype.map.call(d.getDomRef().querySelectorAll(".hhActionFooter button"), function (b) {
                var r = rect(b), c = b.querySelector(".sapMBtnContent");
                // On a phone-sized window the test page draws dialogs at half width; nothing fits in 180px.
                if (rect(d.getDomRef()).width >= 320) { Opa5.assert.ok(c.scrollWidth <= c.clientWidth + 1, c.textContent + " fits"); }
                return { type: b.querySelector(".sapMBtnEmphasized") ? "main" : "plain", h: Math.round(r.height), l: r.left, r: r.right, icon: !!b.querySelector(".sapMBtnIcon") };
            });
        }
        function dialog(sId, fn) {
            Then.waitFor({ controlType: "sap.m.Dialog", searchOpenDialogs: true, matchers: function (d) { return new RegExp(sId + "$").test(d.getId()); },
                check: function (a) { return a[0].isOpen() && a[0].getDomRef().querySelectorAll(".hhActionFooter button").length === 2; },
                success: function (a) { fn(a[0]); }, errorMessage: sId + " is not open" });
        }
        start(Given);
        When.onTheDashboard.iPressPostTaskCta();
        dialog("postTaskDialog", function (d) { aPost = buttons(d); ctrl(d).onClosePostTask(); });
        When.waitFor({ id: "dashboardPage", viewName: VIEW, success: function (p) {
            var m = p.getModel("appData"); m.setProperty("/selectedProfile", m.getProperty("/providers/0")); ctrl(p).onOpenBooking();
        } });
        dialog("bookingDialog", function (d) {
            var e = d.getDomRef(), fLabel = rect(e.querySelector(".sapMDialogScrollCont .sapMLabel")).left;
            Opa5.assert.ok(Math.abs(rect(e.querySelector(".hhBookingFor .sapMTitle")).left - rect(document.getElementById(d.getId() + "-title")).left) < 1, "Title and name start at the same place");
            Opa5.assert.ok(Math.abs(rect(e.querySelector(".hhBookingFor .sapMTitle")).left - fLabel) < 1, "and so do the fields");
            var a = buttons(d), fnKind = function (b) { return [b.type, b.h, b.icon].join(); };
            Opa5.assert.deepEqual(a.map(fnKind), aPost.map(fnKind), "Cancel first, then the main button with its icon, equally high");
            Opa5.assert.ok(a[0].r <= a[1].l, "side by side");
            if (window.innerWidth < 600) { Opa5.assert.ok(Math.abs((a[0].r - a[0].l) - (a[1].r - a[1].l)) < 1, "and equally wide on a phone"); }
            ctrl(d).onCloseBooking();
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Chat: only the back arrow on a phone; deleted messages are light grey on both sides", function (Given, When, Then) {
        MockServer.override("/api/messages/", function () {
            var msg = function (id, s, o) { return Object.assign({ id: id, conversation_id: "CONV1", sender_id: s, content: "", is_read: 1, created_at: new Date().toISOString() }, o); };
            return MockServer.respond({ success: true, messages: [msg("1", "p1", { deleted: 1 }), msg("2", ME, { deleted: 1 }), msg("3", ME, { content: "Still here" })] });
        });
        start(Given);
        When.onTheDashboard.iPressNavTab("messages");
        When.waitFor({ controlType: "sap.m.CustomListItem", viewName: VIEW, matchers: function (o) { var c = o.getBindingContext("appData"); return !!c && typeof c.getObject().other_name === "string"; }, actions: new Press() });
        Then.waitFor({
            id: "dmMessageList", viewName: VIEW, check: function () { return document.querySelectorAll(".hhBubble").length === 3; },
            success: function (oList) {
                var a = Array.prototype.map.call(document.querySelectorAll(".hhBubble"), function (e) { return { bg: getComputedStyle(e).backgroundColor, color: getComputedStyle(e.querySelector(".sapMText")).color, text: e.textContent }; });
                Opa5.assert.strictEqual(a[0].bg, "rgb(238, 241, 244)", "Their deleted message is light grey");
                Opa5.assert.deepEqual([a[1].bg, a[1].color], [a[0].bg, a[0].color], "and mine looks the same, not green");
                Opa5.assert.notStrictEqual(a[2].bg, a[1].bg, "A message that is still there stays green");
                Opa5.assert.notOk(/\u2713/.test(a[1].text), "No read ticks on a deleted message");
                var fn = function (s) { var e = document.querySelector("[id$='" + s + "']"); return !!e && e.getClientRects().length > 0; };
                if (window.innerWidth < 600) {
                    Opa5.assert.ok(fn("dmChatBackBtn"), "Back arrow");
                    Opa5.assert.notOk(fn("dmChatCloseBtn"), "no X beside it");
                    ctrl(oList).byId("dmChatBackBtn").firePress();
                }
            }, errorMessage: "The chat did not open"
        });
        Then.waitFor({ id: "dmChatDialog", viewName: VIEW, visible: false, searchOpenDialogs: false,
            check: function (d) { return window.innerWidth >= 600 || !d.isOpen(); },
            success: function () { Opa5.assert.ok(true, "The arrow closes the chat"); }, errorMessage: "The chat is still open" });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Deleted users have one translated label everywhere, never the stored German one", function (Given, When, Then) {
        MockServer.override("/api/conversations/", function () { return MockServer.respond({ success: true, totalUnread: 0, conversations: [{ id: "C1", other_id: "gone", other_name: ERASED, last_message: "hi", has_messages: true, last_message_at: new Date().toISOString(), unread_count: 0 }] }); });
        MockServer.override("/api/bookings/user/", function () { return MockServer.respond({ success: true, newCount: 0, bookings: [{ id: "B1", customer_id: ME, customer_name: "Max", provider_id: "gone", provider_name: ERASED, service: "Cleaning", scheduled_date: day(2), scheduled_time: "10:00", status: "confirmed" }] }); });
        MockServer.override("/api/tasks?", function () { return MockServer.respond({ success: true, tasks: [{ id: "T1", poster_id: "gone", poster_name: ERASED, title: "Old task", category: "Cleaning", status: "open", lat: 52.52, lng: 13.4, created_at: new Date().toISOString() }] }); });
        start(Given);
        function shows(sTab, sSel) {
            When.onTheDashboard.iPressNavTab(sTab);
            Then.waitFor({ id: "dashboardPage", viewName: VIEW, check: function () { return texts(sSel).some(function (s) { return s.indexOf("Deleted user") >= 0; }); },
                success: function (p) { Opa5.assert.ok(p.getDomRef().textContent.indexOf(ERASED) < 0, sTab + ": " + texts(sSel)[0]); }, errorMessage: sTab + " has no label for a deleted user" });
        }
        shows("messages", ".hhMsgName");
        shows("mySchedule", "[id*='bookingsList'] .sapMText");
        shows("tasks", ".hhTaskCard .sapMText");
        shows("findHelp", ".fiTabContent .sapMText");   // "Your next booking"
        Then.iTeardownMyUIComponent();
    });

    opaTest("Task list: built-in and drawn category icons have the same size and colour", function (Given, When, Then) {
        MockServer.override("/api/tasks?", function () { return MockServer.respond({ success: true, tasks: ["Handyman", "Pet Care"].map(function (c) { return { id: c, poster_id: "x", poster_name: "Max", title: c, category: c, status: "open", lat: 52.52, lng: 13.4, created_at: new Date().toISOString() }; }) }); });
        start(Given);
        When.onTheDashboard.iPressNavTab("tasks");
        Then.waitFor({ id: "taskFeedList", viewName: VIEW,
            check: function (l) { var e = l.getDomRef(); return !!e && !!e.querySelector(".hhTaskIcon.sapFAvatarIcon .sapUiIcon") && !!e.querySelector(".hhTaskIcon .sapFAvatarImageHolder"); },
            success: function (l) {
                var g = getComputedStyle(l.getDomRef().querySelector(".hhTaskIcon.sapFAvatarIcon .sapUiIcon")), d = getComputedStyle(l.getDomRef().querySelector(".hhTaskIcon .sapFAvatarImageHolder"));
                Opa5.assert.strictEqual(g.fontSize, d.backgroundSize.split(" ")[0], "Same size");
                Opa5.assert.strictEqual(g.color, "rgb(28, 116, 73)", "Brand green like the drawings");
            }, errorMessage: "No task cards" });
        Then.iTeardownMyUIComponent();
    });
});
