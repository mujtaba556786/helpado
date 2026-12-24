/**
 * OPA5 Journey — editing, unsending and deleting in a DM chat.
 *
 *  1. Tapping the OTHER person's bubble opens nothing; tapping an own, fresh
 *     bubble opens a menu with Edit and Delete; an own bubble older than the
 *     15-minute window offers Delete only.
 *  2. Edit: the composer fills with the text and shows the edit bar; Send does
 *     exactly one PUT /api/messages/<id> with the new text (no POST), the bubble
 *     shows the new text plus "(edited)", and the edit bar closes.
 *  3. Unsend: confirm → exactly one DELETE /api/messages/<id>; the bubble shows
 *     the "message deleted" placeholder, styled like a removed one.
 *  4. Delete chat: header ⋮ → Delete chat → confirm → exactly one
 *     DELETE /api/conversations/<id>/me and the chat closes.
 *  5. Menus open at what was pressed, a long text can be read while editing,
 *     and an empty chat greets with the other person's name.
 */
sap.ui.define([
    "sap/ui/test/opaQunit",
    "sap/ui/test/Opa5",
    "sap/ui/test/actions/Press",
    "sap/ui/test/actions/EnterText",
    "helphub/test/integration/pages/DashboardPage",
    "helphub/test/mockserver/MockServer",
    "helphub/test/mockdata/data"
], function (opaTest, Opa5, Press, EnterText, DashboardPage, MockServer, MockData) {
    "use strict";

    var VIEW = "helphub.view.Dashboard";
    var ME = "U_TEST_001";   // MockData.USER.id

    QUnit.module("DM chat — edit, unsend, delete chat", {
        before: function () { MockServer.start(); },
        after:  function () { MockServer.stop(); }
    });

    function messagesFixture() {
        var now = Date.now();
        return [
            { id: "MX1", conversation_id: "CONV1", sender_id: "p1", content: "Hi! Are you free on Saturday?", is_read: 1, created_at: new Date(now - 60 * 60000).toISOString() },
            { id: "MX2", conversation_id: "CONV1", sender_id: ME,   content: "Yes, 10 am wroks for me",     is_read: 1, created_at: new Date(now - 2 * 60000).toISOString() },
            { id: "MX3", conversation_id: "CONV1", sender_id: ME,   content: "Old message from earlier",     is_read: 1, created_at: new Date(now - 40 * 60000).toISOString() }
        ];
    }

    function iOpenTheChat(Given, When, aCalls, aFixture) {
        aFixture = aFixture || messagesFixture();
        MockServer.override("/api/messages/", function (url, options) {
            var sMethod = (options && options.method || "GET").toUpperCase();
            if (sMethod === "GET") { return MockServer.respond({ success: true, messages: aFixture }); }
            if (url.indexOf("/read") >= 0) { return MockServer.respond({ success: true }); }
            aCalls.push({ method: sMethod, url: String(url), body: options && options.body ? JSON.parse(options.body) : null });
            return MockServer.respond({ success: true });
        });
        MockServer.override("/api/messages", function (url, options) {
            // bare /api/messages = POST send; must NOT happen during an edit
            aCalls.push({ method: (options.method || "GET").toUpperCase(), url: String(url), body: options.body ? JSON.parse(options.body) : null });
            return MockServer.respond({ success: true, messageId: "NEW" });
        });
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });
        When.onTheDashboard.iPressNavTab("messages");
        When.waitFor({
            controlType: "sap.m.CustomListItem", viewName: VIEW,
            matchers: function (oItem) {
                var oCtx = oItem.getBindingContext("appData");
                return !!(oCtx && oCtx.getObject() && typeof oCtx.getObject().other_name === "string");
            },
            actions: new Press(), errorMessage: "No conversation row to press"
        });
        if (!aFixture.length) { return; }
        When.waitFor({
            id: "dmMessageList", viewName: VIEW,
            matchers: function (oList) {
                return oList.getItems().length === aFixture.length && oList.getItems().every(function (i) { return !!i.getDomRef(); });
            },
            errorMessage: "DM list with the fixture messages not rendered"
        });
    }

    function bubbleFor(sId) {
        return function (oItem) {
            var oCtx = oItem.getBindingContext("appData");
            return !!(oCtx && oCtx.getObject() && oCtx.getObject().id === sId);
        };
    }

    // A menu is a sap.m.Popover (hhMenu) at the pressed control, a question a
    // sap.m.Dialog (hhSheet), both from SheetMixin.
    function isMenu(o) { return o.isA("sap.m.Popover") && o.hasStyleClass("hhMenu") && o.isOpen(); }
    function isQuestion(o) { return o.isA("sap.m.Dialog") && o.hasStyleClass("hhSheet") && o.isOpen(); }
    function inside(oCtrl, fnIs) {
        var o = oCtrl.getParent();
        while (o && !(o.isA && fnIs(o))) { o = o.getParent(); }
        return !!o;
    }
    function rect(o) { return o.getDomRef().getBoundingClientRect(); }

    /** The menu touches what was pressed, above or below it, and is fully on screen. */
    function isAt(oMenu, oAnchor) {
        var m = rect(oMenu), a = rect(oAnchor);
        var bTouches = Math.min(Math.abs(m.top - a.bottom), Math.abs(a.top - m.bottom)) <= 12;
        // The test page can push the app partly out of a narrow window; the menu stays inside.
        return bTouches && m.left <= a.right && m.right >= Math.min(a.left, window.innerWidth - 12)
            && m.left >= 0 && m.right <= window.innerWidth && m.top >= 0 && m.bottom <= window.innerHeight;
    }
    function dotsOf(oItem) {
        return oItem.findAggregatedObjects(true, function (c) { return c.isA("sap.m.Button") && c.hasStyleClass("hhBubbleMore"); })[0];
    }
    function iPressDotsOf(When, sId) {
        When.waitFor({
            controlType: "sap.m.Button", viewName: VIEW,
            matchers: function (oBtn) { return oBtn.hasStyleClass("hhBubbleMore") && bubbleFor(sId)(oBtn); },
            actions: new Press(), errorMessage: "no dots beside " + sId
        });
    }
    function iSeeTheMenuAt(Then, fnAnchor, sWhere, fnMore) {
        var oMenu;
        Then.waitFor({
            controlType: "sap.m.Popover",
            matchers: isMenu,
            check: function (aMenus) { oMenu = aMenus[0]; return isAt(oMenu, fnAnchor()); },
            success: function () {
                Opa5.assert.ok(true, "The menu opens " + sWhere);
                if (fnMore) { fnMore(oMenu); }
            },
            errorMessage: "The menu is not " + sWhere
        });
    }

    function iPressActionSheetButton(When, sText) {
        When.waitFor({
            controlType: "sap.m.Button",
            matchers: function (oBtn) { return oBtn.getText() === sText && inside(oBtn, isMenu); },
            actions: new Press(), errorMessage: "Menu row '" + sText + "' not found"
        });
    }
    function iAnswer(When, sText) {
        When.waitFor({
            controlType: "sap.m.Button",
            matchers: function (oBtn) { return oBtn.getText() === sText && inside(oBtn, isQuestion); },
            actions: new Press(), errorMessage: "Answer '" + sText + "' not found"
        });
    }

    // ── 1. Who gets a menu ───────────────────────────────────────────────────

    opaTest("Only own, intact bubbles open a menu; a 40-minute-old one offers no Edit", function (Given, When, Then) {
        var aCalls = [];
        iOpenTheChat(Given, When, aCalls);

        Then.waitFor({
            id: "dmMessageList", viewName: VIEW,
            success: function (oList) {
                var aItems = oList.getItems();
                var byId = function (sId) { return aItems.filter(bubbleFor(sId))[0]; };
                Opa5.assert.strictEqual(byId("MX1").getType(), "Inactive", "the other person's bubble is not pressable");
                Opa5.assert.strictEqual(byId("MX2").getType(), "Active", "own fresh bubble is pressable");
                Opa5.assert.strictEqual(byId("MX3").getType(), "Active", "own old bubble is pressable (unsend still allowed)");
                var oOld = byId("MX3").getBindingContext("appData").getObject();
                Opa5.assert.strictEqual(oOld.canEdit, false, "40-minute-old own message is not editable");
                Opa5.assert.strictEqual(byId("MX2").getBindingContext("appData").getObject().canEdit, true, "2-minute-old own message is editable");
            }
        });

        // Open the menu on the fresh own bubble and read its buttons.
        When.waitFor({ controlType: "sap.m.CustomListItem", viewName: VIEW, matchers: bubbleFor("MX2"), actions: new Press(), errorMessage: "own bubble MX2 not found" });
        var oBubble;
        Then.waitFor({
            controlType: "sap.m.CustomListItem", viewName: VIEW, matchers: bubbleFor("MX2"),
            success: function (a) { oBubble = a[0].findAggregatedObjects(true, function (c) { return c.hasStyleClass && c.hasStyleClass("hhBubble"); })[0]; }
        });
        iSeeTheMenuAt(Then, function () { return oBubble; }, "right at the pressed message", function (oMenu) {
            var aRows = oMenu.getContent();
            Opa5.assert.deepEqual(aRows.map(function (b) { return b.getText(); }), ["Edit", "Delete message"], "Edit and Delete message, no Cancel");
            Opa5.assert.deepEqual(aRows.map(function (b) { return b.hasStyleClass("hhMenuDanger"); }), [false, true], "only Delete is red");
            oMenu.close();
        });

        // The dots beside a message do the same, and say that there is something to press.
        var oDots;
        Then.waitFor({
            id: "dmMessageList", viewName: VIEW,
            success: function (oList) {
                Opa5.assert.deepEqual(oList.getItems().map(function (i) { return dotsOf(i).getVisible(); }), [false, true, true], "Dots only beside own messages");
                oDots = dotsOf(oList.getItems()[2]);
            }
        });
        iPressDotsOf(When, "MX3");
        iSeeTheMenuAt(Then, function () { return oDots; }, "right at the dots", function (oMenu) {
            Opa5.assert.deepEqual(oMenu.getContent().map(function (b) { return b.getText(); }), ["Delete message"], "an old message can only be deleted");
        });
        iPressDotsOf(When, "MX3");
        Then.waitFor({
            check: function () { return !document.querySelector(".hhMenu"); },
            success: function () { Opa5.assert.ok(true, "Pressing the dots again closes the menu"); },
            errorMessage: "The menu stayed open, or a second one opened"
        });

        Then.waitFor({ success: function () { Opa5.assert.strictEqual(aCalls.length, 0, "opening a menu sends nothing"); MockServer.clearOverrides(); } });
        Then.iTeardownMyUIComponent();
    });

    // ── 2. Edit ──────────────────────────────────────────────────────────────

    opaTest("Edit fills the composer, PUTs once with the new text, shows (edited) and no POST happens", function (Given, When, Then) {
        var aCalls = [];
        iOpenTheChat(Given, When, aCalls);

        When.waitFor({ controlType: "sap.m.CustomListItem", viewName: VIEW, matchers: bubbleFor("MX2"), actions: new Press(), errorMessage: "own bubble MX2 not found" });
        iPressActionSheetButton(When, "Edit");

        Then.waitFor({
            id: "dmInput", viewName: VIEW,
            matchers: function (oInput) { return oInput.getValue() === "Yes, 10 am wroks for me"; },
            success: function () { Opa5.assert.ok(true, "composer holds the original text"); },
            errorMessage: "composer was not filled with the message text"
        });
        Then.waitFor({ id: "dmEditBar", viewName: VIEW, success: function (oBar) { Opa5.assert.ok(oBar.getVisible(), "edit bar is visible"); } });

        When.waitFor({ id: "dmInput", viewName: VIEW, actions: new EnterText({ text: "Yes, 10 am works for me", clearTextFirst: true }), errorMessage: "dmInput not found" });
        When.waitFor({ id: "dmSendBtn", viewName: VIEW, actions: new Press(), errorMessage: "Send not found" });

        Then.waitFor({
            controlType: "sap.m.CustomListItem", viewName: VIEW,
            matchers: function (oItem) {
                var o = oItem.getBindingContext("appData") && oItem.getBindingContext("appData").getObject();
                return !!o && o.id === "MX2" && o.content === "Yes, 10 am works for me";
            },
            success: function (aItems) {
                var o = aItems[0].getBindingContext("appData").getObject();
                Opa5.assert.strictEqual(aCalls.length, 1, "exactly one request left the app");
                Opa5.assert.strictEqual(aCalls[0].method, "PUT", "it was a PUT (not a POST of a new message)");
                Opa5.assert.ok(/\/api\/messages\/MX2$/.test(aCalls[0].url), "to /api/messages/MX2");
                Opa5.assert.deepEqual(aCalls[0].body, { content: "Yes, 10 am works for me" }, "with the corrected text");
                Opa5.assert.strictEqual(o.editedLabel, "(edited)", "bubble carries the (edited) label");
            },
            errorMessage: "edited bubble did not update"
        });
        Then.waitFor({ id: "dmEditBar", viewName: VIEW, visible: false, success: function (oBar) { Opa5.assert.notOk(oBar.getVisible(), "edit bar closed after saving"); } });
        Then.waitFor({ id: "dmInput", viewName: VIEW, success: function (oInput) { Opa5.assert.strictEqual(oInput.getValue(), "", "composer is empty again"); } });

        Then.waitFor({ success: function () { MockServer.clearOverrides(); } });
        Then.iTeardownMyUIComponent();
    });

    // ── 3. Unsend ────────────────────────────────────────────────────────────

    opaTest("Unsend: confirm → one DELETE /api/messages/<id> and the placeholder bubble", function (Given, When, Then) {
        var aCalls = [];
        iOpenTheChat(Given, When, aCalls);

        When.waitFor({ controlType: "sap.m.CustomListItem", viewName: VIEW, matchers: bubbleFor("MX3"), actions: new Press(), errorMessage: "own bubble MX3 not found" });
        iPressActionSheetButton(When, "Delete message");
        iAnswer(When, "Delete");

        Then.waitFor({
            controlType: "sap.m.CustomListItem", viewName: VIEW,
            matchers: function (oItem) {
                var o = oItem.getBindingContext("appData") && oItem.getBindingContext("appData").getObject();
                return !!o && o.id === "MX3" && o.deleted === true;
            },
            success: function (aItems) {
                var o = aItems[0].getBindingContext("appData").getObject();
                var sWant = aItems[0].getModel("i18n").getResourceBundle().getText("dmMessageDeleted");
                Opa5.assert.deepEqual(aCalls.map(function (c) { return c.method + " " + c.url.replace(/^.*\/api/, "/api"); }),
                    ["DELETE /api/messages/MX3"], "exactly one DELETE to the message");
                Opa5.assert.strictEqual(o.content, sWant, "bubble shows \"" + sWant + "\"");
                Opa5.assert.strictEqual(o.removedStr, "true", "placeholder is styled as secondary text");
                Opa5.assert.strictEqual(aItems[0].getType(), "Inactive", "a deleted bubble has no menu any more");
            },
            errorMessage: "unsent bubble did not turn into the placeholder"
        });

        Then.waitFor({ success: function () { MockServer.clearOverrides(); } });
        Then.iTeardownMyUIComponent();
    });

    // ── 4. Delete chat ───────────────────────────────────────────────────────

    opaTest("Delete chat: ⋮ → Delete chat → confirm → one DELETE /api/conversations/<id>/me and the dialog closes", function (Given, When, Then) {
        var aCalls = [];
        var aConvCalls = [];
        // The override replaces the whole /api/conversations handler, so the list
        // GET must still answer with the mock conversations or there is no chat to open.
        MockServer.override("/api/conversations", function (url, options) {
            var sMethod = (options && options.method || "GET").toUpperCase();
            if (sMethod === "GET") {
                return MockServer.respond({ success: true, conversations: MockData.CONVERSATIONS, totalUnread: MockData.DM_UNREAD_COUNT });
            }
            aConvCalls.push({ method: sMethod, url: String(url) });
            return MockServer.respond({ success: true });
        });
        iOpenTheChat(Given, When, aCalls);

        When.waitFor({ id: window.innerWidth >= 1024 ? "dmPaneMenuBtn" : "dmChatMenuBtn", viewName: VIEW, actions: new Press(), errorMessage: "chat ⋮ button not found" });
        iSeeTheMenuAt(Then, function () {
            return Opa5.getPlugin().getMatchingControls({ id: window.innerWidth >= 1024 ? "dmPaneMenuBtn" : "dmChatMenuBtn", viewName: VIEW });
        }, "right at the dots in the header", function (oMenu) {
            Opa5.assert.deepEqual(oMenu.getContent().map(function (b) { return b.getText(); }), ["Delete chat"], "with one row and no Cancel");
        });
        iPressActionSheetButton(When, "Delete chat");
        Then.waitFor({
            controlType: "sap.m.Dialog", matchers: isQuestion,
            check: function (a) {
                var r = rect(a[0]);
                return window.innerWidth >= 600
                    ? Math.abs(r.top + r.bottom - window.innerHeight) <= 4 && Math.abs(r.left + r.right - window.innerWidth) <= 4
                    : Math.abs(r.bottom - window.innerHeight) <= 2;
            },
            success: function () { Opa5.assert.ok(true, "The question is in the middle of a wide window, at the bottom of a phone"); },
            errorMessage: "The question is in the wrong place"
        });
        iAnswer(When, "Delete chat");

        Then.waitFor({
            id: "dmChatDialog", viewName: VIEW, visible: false,
            matchers: function (oDialog) { return !oDialog.isOpen() && !oDialog.getModel("appData").getProperty("/dmPaneOpen"); },
            success: function () {
                var aMine = aConvCalls.filter(function (c) { return c.method === "DELETE"; });
                Opa5.assert.strictEqual(aMine.length, 1, "exactly one DELETE on conversations");
                Opa5.assert.ok(/\/api\/conversations\/[^/]+\/me$/.test(aMine[0].url), "to /api/conversations/<id>/me (" + aMine[0].url + ")");
                Opa5.assert.strictEqual(aCalls.length, 0, "no message endpoint was touched");
            },
            errorMessage: "chat dialog did not close after deleting the chat"
        });

        Then.waitFor({ success: function () { MockServer.clearOverrides(); } });
        Then.iTeardownMyUIComponent();
    });

    // ── 5. Long texts, scrolling, and a chat without messages ────────────────

    opaTest("A long message can be read in full while it is edited", function (Given, When, Then) {
        var sLong = "I will bring the ladder and the paint, you only need to clear the hallway. ".repeat(2).trim();
        iOpenTheChat(Given, When, [], [{ id: "L1", conversation_id: "CONV1", sender_id: ME, content: sLong, is_read: 1, created_at: new Date().toISOString() }]);
        iPressDotsOf(When, "L1");
        iPressActionSheetButton(When, "Edit");
        Then.waitFor({
            id: "dmInput", viewName: VIEW,
            matchers: function (oInput) { return oInput.getValue() === sLong; },
            check: function (oInput) {
                var oField = oInput.getDomRef("inner");
                return oField === document.activeElement && Math.abs(oField.offsetHeight - oInput.getDomRef().offsetHeight) <= 2;
            },
            success: function () { Opa5.assert.ok(true, "The field has the focus and is as tall as its box"); },
            errorMessage: "The text is cut off or the field has no focus"
        });
        Then.waitFor({ success: function () { MockServer.clearOverrides(); } });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Scrolling the chat never leaves a menu standing somewhere else", function (Given, When, Then) {
        var aMany = [];
        for (var i = 0; i < 40; i++) {
            aMany.push({ id: "S" + i, conversation_id: "CONV1", sender_id: ME, content: "Message " + i, is_read: 1, created_at: new Date().toISOString() });
        }
        iOpenTheChat(Given, When, [], aMany);
        Then.waitFor({
            id: "dmScrollContainer", viewName: VIEW,
            check: function (oScroll) {
                var o = oScroll.getDomRef(), aBubbles = o.querySelectorAll(".hhBubble"), oLast = aBubbles[aBubbles.length - 1].getBoundingClientRect();
                return o.scrollHeight > o.clientHeight + 100 && oLast.bottom <= document.querySelector(".hhComposer").getBoundingClientRect().top + 1
                    && document.querySelector(".hhComposer").getBoundingClientRect().bottom <= window.innerHeight
                    // Focus on the oldest message scrolls up to it, sooner or later. Phones
                    // keep UI5's default, or the keyboard would open with the chat.
                    && (window.innerWidth <= 820 || !o.contains(document.activeElement));
            },
            success: function () { Opa5.assert.ok(true, "A long chat scrolls, starts at its newest message and keeps the text field on screen"); },
            errorMessage: "A long chat cannot be scrolled, or its text field is off the screen"
        });
        var oDots, iTop;
        iPressDotsOf(When, "S38");
        Then.waitFor({ id: "dmMessageList", viewName: VIEW, success: function (oList) { oDots = dotsOf(oList.getItems()[38]); } });
        iSeeTheMenuAt(Then, function () { return oDots; }, "at the dots, also at the lower edge");
        When.waitFor({
            controlType: "sap.m.Popover",
            matchers: function (o) { return isMenu(o) && o.oPopup.getOpenState() === "OPEN"; },   // done fading in
            success: function () {
                iTop = rect(oDots).top;
                document.querySelector("[id$='dmScrollContainer']").scrollTop = 0;
            }
        });
        Then.waitFor({
            check: function () {
                var oMenu = document.querySelector(".hhMenu");
                return Math.abs(rect(oDots).top - iTop) > 100 && !oMenu;
            },
            success: function () { Opa5.assert.ok(true, "It closes when its message scrolls away"); },
            errorMessage: "The menu stayed behind"
        });
        Then.waitFor({ success: function () { MockServer.clearOverrides(); } });
        Then.iTeardownMyUIComponent();
    });

    opaTest("An empty chat says so in the middle, with the name, until something is written", function (Given, When, Then) {
        iOpenTheChat(Given, When, [], []);
        Then.waitFor({
            id: "dmEmptyChat", viewName: VIEW,
            success: function (oBox) {
                var oText = oBox.findAggregatedObjects(true, function (c) { return c.isA("sap.m.Text"); })[0];
                var sName = oBox.getModel("appData").getProperty("/currentDmOtherName");
                Opa5.assert.ok(sName, "There is a name");
                Opa5.assert.strictEqual(oText.getText(), "Say hello to " + sName + ".");
                var b = document.querySelector("[id$='dmChatBody']").getBoundingClientRect(), t = rect(oText);
                Opa5.assert.ok(t.top > b.top + b.height * 0.3 && t.bottom < b.top + b.height * 0.75, "It stands in the middle");
            },
            errorMessage: "No empty state"
        });
        When.waitFor({ id: "dmInput", viewName: VIEW, actions: new EnterText({ text: "Hello" }) });
        When.waitFor({ id: "dmSendBtn", viewName: VIEW, actions: new Press() });
        Then.waitFor({
            id: "dmMessageList", viewName: VIEW,
            matchers: function (oList) { return oList.getItems().length === 1; },
            success: function (oList) {
                Opa5.assert.notOk(oList.getModel("appData").getProperty("/dmEmpty"), "The first message takes its place");
            },
            errorMessage: "The sent message is not shown"
        });
        Then.waitFor({ success: function () { MockServer.clearOverrides(); } });
        Then.iTeardownMyUIComponent();
    });

});
