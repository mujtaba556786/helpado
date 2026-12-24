/**
 * OPA5 Journey — Messages tab (conversations list, unread badge).
 *
 * Scenarios covered:
 *  1. Messages nav-tab button exists in the bottom navigation bar
 *  2. Switching to Messages tab shows at least one conversation
 *  3. A conversation with unread_count > 0 shows an unread badge
 *  4. The chat opens beside the list (1024px and up) or in a dialog
 *  5. Messages render as real UI5 controls with their text content
 *  6. Own vs received messages are distinguished (alignment + read ticks)
 *  7. Missing names and messages are labelled; long previews end in dots
 *  8. Slow answers and unsent text stay with their own conversation
 *  9. A failed send is reported
 * 10. Unseen chats are not refreshed or marked as read; logout clears them
 */
sap.ui.define([
    "sap/ui/test/opaQunit",
    "sap/ui/test/Opa5",
    "sap/ui/test/actions/Press",
    "sap/ui/test/matchers/AggregationFilled",
    "helphub/test/integration/pages/DashboardPage",
    "helphub/test/integration/pages/MessagesPage",
    "helphub/test/mockserver/MockServer"
], function (opaTest, Opa5, Press, AggregationFilled, DashboardPage, MessagesPage, MockServer) {
    "use strict";

    QUnit.module("Messages tab — conversations and unread counts", {
        before: function () { MockServer.start(); },
        after:  function () { MockServer.stop(); }
    });

    // On a wide window the chat opens beside the list, otherwise in a dialog.
    var bWide = window.innerWidth >= 1024;

    function iPressConversation(When, sId) {
        When.waitFor({
            controlType: "sap.m.CustomListItem",
            viewName: "helphub.view.Dashboard",
            visible: false,          // on a phone the list lies behind the open chat
            // Match on the bound data: only conversation rows carry other_id.
            matchers: function (oItem) {
                var oData = oItem.getBindingContext("appData") && oItem.getBindingContext("appData").getObject();
                return !!oData && "other_id" in oData && oData.id === sId;
            },
            success: function (aItems) { aItems[0].firePress(); },
            errorMessage: "No conversation item found to press"
        });
    }
    function controllerOf(oControl) {
        while (!oControl.isA("sap.ui.core.mvc.View")) { oControl = oControl.getParent(); }
        return oControl.getController();
    }
    function conversations() {
        var ago = function (h) { return new Date(Date.now() - h * 3600000).toISOString(); };
        return [
            { id: "CONV1", other_id: "p1", other_name: "Sarah Martinez", other_avatar: "", unread_count: 0, has_messages: true, last_message_at: ago(1),
              last_message: "A long message that cannot possibly fit into one line of the list next to an open chat, whatever the width of the window happens to be, and so has to end in dots." },
            { id: "CONV2", other_id: "p4", other_name: "Lisa Chen", other_avatar: "", unread_count: 0, has_messages: true, last_message: null, last_message_at: ago(200) },
            { id: "CONV3", other_id: "p5", other_name: null, other_avatar: null, unread_count: 0, has_messages: true, last_message: "hi", last_message_at: ago(300) },
            { id: "CONV4", other_id: "p6", other_name: " ", other_avatar: null, unread_count: 0, has_messages: false, last_message: null, last_message_at: ago(400) }
        ];
    }
    function startWith(Given, When, fnMessages) {
        MockServer.override("/api/conversations", function () {
            return MockServer.respond({ success: true, conversations: conversations(), totalUnread: 0 });
        });
        if (fnMessages) { MockServer.override("/api/messages", fnMessages); }
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });
        When.onTheDashboard.iPressNavTab("messages");
    }
    function end(Then) {
        Then.waitFor({ success: function () { MockServer.clearOverrides(); } });
        Then.iTeardownMyUIComponent();
    }

    // ── 1. Tab button ─────────────────────────────────────────────────────

    opaTest("Messages nav-tab button is present in the bottom bar", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        Then.onTheMessagesPage.iSeeMessagesTabButton();
        Then.iTeardownMyUIComponent();
    });

    // ── 2. Conversations list ─────────────────────────────────────────────

    opaTest("Switching to Messages tab shows at least one conversation", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("messages");

        Then.onTheMessagesPage.iSeeAtLeastOneConversation();
        Then.iTeardownMyUIComponent();
    });

    // ── 3. Unread badge ───────────────────────────────────────────────────

    opaTest("A conversation with unread messages shows an unread count badge", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("messages");

        Then.onTheMessagesPage.iSeeUnreadBadgeOnConversation();
        Then.iTeardownMyUIComponent();
    });

    // ── 4. Open DM chat dialog ────────────────────────────────────────────

    opaTest("Pressing a conversation opens the chat: beside the list on a wide window, else in a dialog", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("messages");

        iPressConversation(When, "CONV1");

        Then.waitFor({
            id: "dmMessageList", viewName: "helphub.view.Dashboard",
            matchers: function (oList) { return !!oList.getDomRef(); },
            success: function (oList) {
                var oController = controllerOf(oList);
                var oDialog = oController.byId("dmChatDialog"), oPane = oController.byId("dmPane");
                Opa5.assert.strictEqual(oDialog.isOpen(), !bWide, "Dialog only without room for both");
                if (bWide) {
                    var oTab = document.querySelector(".hhMsgTab").getBoundingClientRect();
                    var r = oPane.getDomRef().getBoundingClientRect();
                    Opa5.assert.ok(r.left >= oTab.right - 1 && r.width > oTab.width, "The chat stands beside the list (" + Math.round(oTab.width) + " | " + Math.round(r.width) + "px)");
                    Opa5.assert.ok(oController.byId("dmSendBtn").getDomRef().getBoundingClientRect().bottom <= window.innerHeight, "Send is on screen");
                    Opa5.assert.strictEqual(document.querySelectorAll('.hhMsgItem[data-hhselected="true"]').length, 1, "One conversation is marked as open");
                }
            },
            errorMessage: "The chat did not open"
        });

        Then.iTeardownMyUIComponent();
    });

    // ── 5. Messages render as real UI5 controls ───────────────────────────
    // Guards the redesign: bubbles used to be an injected HTML string via
    // core:HTML, which rendered no controls at all and could not be asserted.

    opaTest("DM chat renders each message as a UI5 control with its text", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("messages");
        iPressConversation(When, "CONV1");

        Then.waitFor({
            id: "dmMessageList", viewName: "helphub.view.Dashboard",
            matchers: new AggregationFilled({ name: "items" }),
            success: function (oList) {
                var aTexts = [];
                oList.findAggregatedObjects(true, function (o) {
                    if (o.isA("sap.m.Text")) { aTexts.push(o.getText()); }
                    return false;
                });
                Opa5.assert.ok(
                    aTexts.indexOf("See you tomorrow!") > -1,
                    "Message body is rendered by a real sap.m.Text control"
                );
            },
            errorMessage: "DM message list rendered no items"
        });

        Then.iTeardownMyUIComponent();
    });

    // ── 6. Own vs received distinction ────────────────────────────────────

    opaTest("Own messages are right-aligned and show a read tick", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("messages");
        iPressConversation(When, "CONV1");

        Then.waitFor({
            id: "dmMessageList", viewName: "helphub.view.Dashboard",
            matchers: new AggregationFilled({ name: "items" }),
            success: function (oList) {
                var bOwnAligned = false, bTick = false;
                oList.findAggregatedObjects(true, function (o) {
                    if (o.isA("sap.m.HBox") && o.getJustifyContent() === "End") { bOwnAligned = true; }
                    if (o.isA("sap.m.Text") && /\u2713/.test(o.getText() || "")) { bTick = true; }
                    return false;
                });
                Opa5.assert.ok(bOwnAligned, "Own message is aligned to the end (right)");
                Opa5.assert.ok(bTick, "Own message shows a delivery/read tick");
            },
            errorMessage: "Could not inspect rendered DM messages"
        });

        Then.iTeardownMyUIComponent();
    });

    // ── 7. No blank rows ──────────────────────────────────────────────────

    opaTest("No blank rows: missing names and messages are labelled, long previews end in dots", function (Given, When, Then) {
        startWith(Given, When);
        Then.waitFor({
            id: "msgEarlierGroup", viewName: "helphub.view.Dashboard",
            check: function () { return document.querySelectorAll(".hhMsgItem .hhMsgName").length === 4; },
            success: function () {
                var text = function (sSel) { return Array.prototype.map.call(document.querySelectorAll(".hhMsgItem " + sSel), function (e) { return e.textContent; }); };
                Opa5.assert.deepEqual(text(".hhMsgName"), ["Sarah Martinez", "Lisa Chen", "Unknown user", "Unknown user"], "Every row has a name");
                Opa5.assert.deepEqual(text(".hhMsgPreview").slice(1), ["Message deleted", "hi", "No messages yet"], "A deleted message and an empty chat read differently");
                var oText = document.querySelector(".hhMsgItem .hhMsgPreview"), oRow = document.querySelector(".hhMsgItem");
                Opa5.assert.ok(oText.scrollWidth > oText.clientWidth, "The long preview is shortened");
                Opa5.assert.ok(oText.getBoundingClientRect().right <= oRow.getBoundingClientRect().right - 8, "and stays inside its row");
            }
        });
        end(Then);
    });

    // ── 8. Switching between chats ────────────────────────────────────────

    opaTest("Switching chats: a slow answer and an unsent text stay with their own person", function (Given, When, Then) {
        var fnAnswerSlowChat;
        startWith(Given, When, function (url) {
            if (/CONV1$/.test(url)) {
                return new Promise(function (resolve) {
                    fnAnswerSlowChat = function () { resolve(MockServer.respond({ success: true, messages: [{ id: "S1", sender_id: "p1", content: "for Sarah's chat", created_at: new Date().toISOString() }] })); };
                });
            }
            return MockServer.respond({ success: true, messages: [{ id: "L1", sender_id: "p4", content: "for Lisa's chat", created_at: new Date().toISOString() }] });
        });
        iPressConversation(When, "CONV1");
        When.waitFor({ id: "dmInput", viewName: "helphub.view.Dashboard", success: function (o) { o.setValue("Hello Sarah"); } });
        iPressConversation(When, "CONV2");
        When.waitFor({
            id: "dmMessageList", viewName: "helphub.view.Dashboard",
            matchers: new AggregationFilled({ name: "items" }),
            success: function (oList) {
                Opa5.assert.strictEqual(controllerOf(oList).byId("dmInput").getValue(), "", "Sarah's text is not offered to Lisa");
                fnAnswerSlowChat();
            }
        });
        Then.waitFor({
            id: "dmMessageList", viewName: "helphub.view.Dashboard",
            success: function (oList) {
                var aShown = oList.getModel("appData").getProperty("/dmMessages").map(function (m) { return m.content; });
                Opa5.assert.deepEqual(aShown, ["for Lisa's chat"], "The late answer did not replace the open chat");
            }
        });
        iPressConversation(When, "CONV1");
        Then.waitFor({
            id: "dmInput", viewName: "helphub.view.Dashboard",
            matchers: function (o) { return o.getValue() !== ""; },
            success: function (o) { Opa5.assert.strictEqual(o.getValue(), "Hello Sarah", "The unsent text is back in Sarah's chat"); }
        });
        end(Then);
    });

    // ── 9. Failed send ────────────────────────────────────────────────────

    opaTest("A message that could not be sent says so", function (Given, When, Then) {
        startWith(Given, When, function (url, options) {
            return MockServer.respond(options && options.method === "POST" ? { success: false } : { success: true, messages: [] });
        });
        iPressConversation(When, "CONV1");
        When.waitFor({
            id: "dmInput", viewName: "helphub.view.Dashboard",
            matchers: function (o) { return !!o.getDomRef(); },
            success: function (o) { o.setValue("Hi"); controllerOf(o).onDmSend(); }
        });
        Then.waitFor({
            // other notices may be on screen at the same time
            check: function () { return /could not be sent|not sent|failed/i.test(Array.prototype.map.call(document.querySelectorAll(".sapMMessageToast"), function (e) { return e.textContent; }).join("|")); },
            success: function () { Opa5.assert.ok(true, "The failure is reported"); },
            errorMessage: "No notice after a failed send"
        });
        end(Then);
    });

    // ── 10. Leaving the chat ──────────────────────────────────────────────

    opaTest("Leaving the chat: nothing is marked as read unseen, and logout clears it", function (Given, When, Then) {
        startWith(Given, When);
        iPressConversation(When, "CONV1");
        When.waitFor({
            id: "dmMessageList", viewName: "helphub.view.Dashboard",
            matchers: new AggregationFilled({ name: "items" }),
            success: function (oList) {
                var oController = controllerOf(oList), oModel = oList.getModel("appData");
                Opa5.assert.ok(oController._dmRefreshInterval, "The open chat refreshes itself");
                if (bWide) {
                    Opa5.assert.ok(oController._isDmChatSeen() || document.hidden, "It counts as seen");
                    oModel.setProperty("/currentTab", "tasks");
                } else {
                    oController.byId("dmChatDialog").close();      // what the Escape key does
                }
            }
        });
        Then.waitFor({
            id: "dashboardPage", viewName: "helphub.view.Dashboard",
            check: function () { var o = document.querySelector(".hhDmBody"); return !o || !o.offsetParent; },
            success: function (oPage) {
                var oController = controllerOf(oPage), oModel = oPage.getModel("appData");
                if (bWide) {
                    Opa5.assert.notOk(oController._isDmChatSeen(), "On another tab it does not count as seen");
                    oController._showDmChat(false);                // the window gets too narrow for both
                } else {
                    Opa5.assert.strictEqual(oController._dmRefreshInterval, null, "The refresh stopped");
                }
                Opa5.assert.ok(oModel.getProperty("/conversations").length > 0, "Conversations are loaded");
            }
        });
        Then.waitFor({
            id: "dashboardPage", viewName: "helphub.view.Dashboard",
            visible: false,
            check: function () { return !bWide || !!document.querySelector(".sapMDialog .hhDmBody"); },
            success: function (oPage) {
                var oPageControl = Array.isArray(oPage) ? oPage[0] : oPage;
                var oController = controllerOf(oPageControl), oModel = oPageControl.getModel("appData");
                if (bWide) { Opa5.assert.ok(true, "The open chat moved into the dialog"); }
                oController._endDmChat(true);
                Opa5.assert.deepEqual([oModel.getProperty("/conversations").length, oModel.getProperty("/dmMessages").length, oController._dmRefreshInterval], [0, 0, null],
                    "After logout no conversation, message or refresh is left");
                oController.byId("dmChatDialog").close();
            }
        });
        end(Then);
    });
});
