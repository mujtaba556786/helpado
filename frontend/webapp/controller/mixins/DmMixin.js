sap.ui.define([
    "sap/m/MessageToast",
    "helphub/config",
    "helphub/model/RelativeTime",
    "sap/ui/Device",
    "helphub/model/PersonName",
    "helphub/model/KeyboardFit",
    "helphub/model/ChatMessages"
], function (MessageToast, Config, RelativeTime, Device, PersonName, KeyboardFit, ChatMessages) {
    "use strict";

    var API_BASE = Config.API_BASE;
    // From here on the list and the chat share the screen; same width as in style.css.
    var WIDE = "(min-width: 1024px)";

    return {

        _loadConversations: function () {
            // Keep empty groups hidden even before a response or after a failed refresh.
            this._categorizeMsgConvos();
            var oModel = this.getModel("appData");
            var sUserId = oModel.getProperty("/user/id") || localStorage.getItem("helpado_user_id");
            if (!sUserId) return;
            var that = this;

            fetch(API_BASE + "/api/conversations/" + encodeURIComponent(sUserId))
                .then(function (r) { return r.json(); })
                .then(function (oData) {
                    if (oData.success) {
                        oModel.setProperty("/conversations", oData.conversations);
                        oModel.setProperty("/unreadDmCount", oData.totalUnread || 0);
                        that._categorizeMsgConvos();
                    }
                })
                .catch(function () { /* silent */ });
        },

        _loadUnreadDmCount: function () {
            var oModel = this.getModel("appData");
            var sUserId = oModel.getProperty("/user/id") || localStorage.getItem("helpado_user_id");
            if (!sUserId) return;

            fetch(API_BASE + "/api/messages/unread-count/" + encodeURIComponent(sUserId))
                .then(function (r) { return r.json(); })
                .then(function (oData) {
                    if (oData.success) {
                        oModel.setProperty("/unreadDmCount", oData.count || 0);
                    }
                })
                .catch(function () { /* silent */ });
        },

        onStartDm: function () {
            var oModel = this.getModel("appData");
            var sUserId = oModel.getProperty("/user/id") || localStorage.getItem("helpado_user_id");
            var sProviderId = oModel.getProperty("/selectedProfile/id");
            var sProviderName = oModel.getProperty("/selectedProfile/name") || "Helper";

            if (!sUserId) { MessageToast.show(this.getOwnerComponent().getModel("i18n").getResourceBundle().getText("errLoginFirst")); return; }
            if (sUserId === sProviderId) { MessageToast.show(this.getOwnerComponent().getModel("i18n").getResourceBundle().getText("dmSelfMessage")); return; }

            var that = this;
            fetch(API_BASE + "/api/conversations", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ user1_id: sUserId, user2_id: sProviderId })
            })
                .then(function (r) { return r.json(); })
                .then(function (oData) {
                    if (oData.success) {
                        that._getProfileDialog().then(function (d) { d.close(); });
                        that._currentConvoId = oData.conversation.id;
                        that._currentConvoOtherName = sProviderName;
                        that._currentConvoOtherId = sProviderId;
                        that._openDmChatForConversation(oData.conversation.id, sProviderName);
                    }
                })
                .catch(function () { MessageToast.show(that.getOwnerComponent().getModel("i18n").getResourceBundle().getText("dmStartFailed")); });
        },

        /** Opens the chat with somebody, starting it if there is none yet. */
        _openChatWith: function (sOtherId, sName) {
            var that = this;
            var sUserId = this.getModel("appData").getProperty("/user/id") || localStorage.getItem("helpado_user_id");
            var fnFailed = function () {
                MessageToast.show(that.getOwnerComponent().getModel("i18n").getResourceBundle().getText("dmStartFailed"));
            };
            return fetch(API_BASE + "/api/conversations", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ user1_id: sUserId, user2_id: sOtherId })
            })
                .then(function (r) { return r.json(); })
                .then(function (oData) {
                    if (!oData.success) { return fnFailed(); }
                    that._currentConvoId = oData.conversation.id;
                    that._currentConvoOtherName = sName;
                    that._currentConvoOtherId = sOtherId;
                    return that._openDmChatForConversation(oData.conversation.id, sName);
                })
                .catch(fnFailed);
        },

        onOpenDmChat: function (oEvent) {
            var oCtx = oEvent.getSource().getBindingContext("appData");
            if (!oCtx) return;
            var oConvo = oCtx.getObject();
            var oModel = this.getModel("appData");
            var bPane = !!oModel.getProperty("/dmWide");
            if (bPane && oModel.getProperty("/dmPaneOpen") && this._currentConvoId === oConvo.id) return;
            this._currentConvoId = oConvo.id;
            this._currentConvoOtherName = oConvo._name;
            this._currentConvoOtherId = oConvo.other_id;
            this._openDmChatForConversation(oConvo.id, oConvo._name, bPane ? oConvo : null);
        },

        // Tells the view whether there is room for the chat beside the list. A chat
        // open there moves into the dialog when the window gets too narrow for both.
        _watchDmWidth: function () {
            var that = this, oView = this.getView(), oModel = this.getModel("appData");
            var oQuery = window.matchMedia(WIDE);
            var fnApply = function () {
                if (oView.bIsDestroyed) { oQuery.removeListener(fnApply); return; }
                oModel.setProperty("/dmWide", oQuery.matches);
                if (!oQuery.matches && oModel.getProperty("/dmPaneOpen")) { that._showDmChat(false); }
            };
            oQuery.addListener(fnApply);   // addEventListener is missing in older WebViews
            fnApply();
        },

        // One chat body, two homes: the pane beside the list, or the dialog.
        _showDmChat: function (bPane) {
            var oModel = this.getModel("appData");
            return this._getDmChatDialog().then(function (oDialog) {
                var oBody = this.byId("dmChatBody");
                oModel.setProperty("/dmPaneOpen", bPane);
                if (bPane) {
                    this.byId("dmPane").addItem(oBody);
                } else {
                    oDialog.addContent(oBody);
                    // By default the focus goes to the first, oldest message and scrolls
                    // there. Not on phones and tablets: it would open the keyboard.
                    if (Device.system.desktop) { oDialog.setInitialFocus(this.byId("dmInput")); }
                    oDialog.open();
                }
            }.bind(this));
        },

        // Unsent text belongs to its conversation, or it would go to the wrong person.
        _swapDmDraft: function (sNextId) {
            var oInput = this.byId("dmInput");
            if (!oInput) return;
            this._dmDrafts = this._dmDrafts || {};
            if (this._dmShownId && !this.getModel("appData").getProperty("/dmEditing")) {
                this._dmDrafts[this._dmShownId] = oInput.getValue();
            }
            this._dmShownId = sNextId;
            oInput.setValue((sNextId && this._dmDrafts[sNextId]) || "");
        },

        // The pane stays open while the user is on another tab, page or window.
        // Messages arriving then are not seen, so they must not be marked as read.
        _isDmChatSeen: function () {
            if (!this.getModel("appData").getProperty("/dmPaneOpen")) return true;
            var oDom = this.byId("dmPane").getDomRef();
            return !document.hidden && !!oDom && oDom.offsetParent !== null
                && getComputedStyle(oDom).visibility !== "hidden";
        },

        /** @param {object} [oPaneConvo] list entry to show beside the list; without it the dialog opens */
        _openDmChatForConversation: function (sConvoId, sOtherName, oPaneConvo) {
            var that = this;
            var oModel = this.getModel("appData");
            var oView = this.getView();
            var sUserId = oModel.getProperty("/user/id") || localStorage.getItem("helpado_user_id");

            oModel.setProperty("/currentDmOtherName", sOtherName || "");
            oModel.setProperty("/currentDm", oPaneConvo ? { id: sConvoId, avatar: oPaneConvo.other_avatar, initials: oPaneConvo._initials } : {});
            // Drop the previous conversation so it cannot flash in this one
            // while the new messages are still loading.
            this._dmMessages = [];
            this._sDmShown = null;
            this._iDmShown = 0;
            oModel.setProperty("/dmMessages", []);
            oModel.setProperty("/dmEmpty", false);   // not known before the answer is here
            oModel.setProperty("/dmEmptyHint", sOtherName
                ? this.getOwnerComponent().getModel("i18n").getResourceBundle().getText("dmEmptyHint", [sOtherName]) : "");

            this._showDmChat(!!oPaneConvo).then(function () {
                that._swapDmDraft(sConvoId);
                oModel.setProperty("/dmEditing", null);
            });

            var fnLoadMessages = function (bFirst) {
                if (oView.bIsDestroyed) { clearInterval(that._dmRefreshInterval); return; }
                if (bFirst !== true && !that._isDmChatSeen()) return;
                fetch(API_BASE + "/api/messages/" + encodeURIComponent(sConvoId))
                    .then(function (r) { return r.json(); })
                    .then(function (oData) {
                        // A slow answer must not land in the chat opened since.
                        if (!oData.success || that._currentConvoId !== sConvoId) return;
                        var aShown = that._dmMessages || [];
                        var iPrev = aShown.filter(function (m) { return !m.sending; }).length;
                        that._dmMessages = ChatMessages.merge(aShown, oData.messages);
                        that._setDmMessages();
                        if (oData.messages.length > iPrev) {
                            fetch(API_BASE + "/api/messages/" + encodeURIComponent(sConvoId) + "/read", {
                                method: "PUT",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ user_id: sUserId })
                            }).then(function () {
                                // After the PUT, or the badge would still count these.
                                if (oModel.getProperty("/dmPaneOpen")) { that._loadConversations(); }
                                else { that._loadUnreadDmCount(); }
                            }).catch(function () { });
                        }
                    })
                    .catch(function () { if (!that._dmMessages) { that._dmMessages = []; that._setDmMessages(); } });
            };

            if (this._dmRefreshInterval) { clearInterval(this._dmRefreshInterval); }
            fnLoadMessages(true);
            // Auto-refresh messages while chat is open
            this._dmRefreshInterval = setInterval(fnLoadMessages, 8000);
        },

        // Normalizes raw messages into the appData model so the List in
        // DmChatDialog renders them. Replaces the old raw-HTML/inline-style
        // rendering: UI5 Text escapes content for us, and the bubble styling
        // now comes from the theme instead of hardcoded colours.
        _setDmMessages: function () {
            var oModel = this.getModel("appData");
            if (!oModel) return;

            var sUserId = oModel.getProperty("/user/id") || localStorage.getItem("helpado_user_id");
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();

            var sLastDay = "";
            var EDIT_WINDOW_MS = 15 * 60 * 1000;   // mirrors MessageService.EDIT_WINDOW_MINUTES
            var aMessages = (this._dmMessages || []).map(function (m) {
                var bOwn = m.sender_id === sUserId;
                var bRead = !!m.is_read;
                var bRemoved = !!m.removed;
                var bDeleted = !!m.deleted;
                var bEdited  = !!m.edited;
                var iAge = m.created_at ? (Date.now() - new Date(m.created_at).getTime()) : 0;
                var sContent = bRemoved ? oBundle.getText("messageRemoved")
                             : bDeleted ? oBundle.getText("dmMessageDeleted")
                             : (m.content || "");
                var sDay = m.created_at ? new Date(m.created_at).toDateString() : sLastDay;
                var sDayLabel = sDay !== sLastDay ? this._dmDayLabel(m.created_at) : "";
                sLastDay = sDay;
                return {
                    id: m.id,
                    dayLabel: sDayLabel,   // set on the first message of each day
                    // Moderation-removed and sender-unsent messages arrive as content ''
                    // plus a flag; the reader sees the placeholder in their language.
                    content: sContent,
                    removed: bRemoved,
                    deleted: bDeleted,
                    // One DOM attribute drives the grey placeholder style for both cases.
                    removedStr: (bRemoved || bDeleted) ? "true" : "false",
                    edited: bEdited,
                    editedLabel: bEdited && !bRemoved && !bDeleted ? oBundle.getText("dmEdited") : "",
                    // Own, intact and young enough: the bubble offers "Bearbeiten".
                    canEdit: bOwn && !bRemoved && !bDeleted && iAge <= EDIT_WINDOW_MS,
                    canUnsend: bOwn && !bRemoved && !bDeleted,
                    isOwn: bOwn,
                    isOwnStr: bOwn ? "true" : "false",
                    time: m.created_at
                        ? new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                        : "",
                    ticks: bOwn ? (bRead ? "\u2713\u2713" : "\u2713") : "",
                    tickTooltip: bOwn
                        ? oBundle.getText(bRead ? "messageRead" : "messageSent")
                        : ""
                };
            }.bind(this));

            // The 8-second refresh usually brings nothing new. Rendering it anyway
            // threw the reader back to the newest message each time.
            var sShown = JSON.stringify(aMessages);
            if (sShown === this._sDmShown) return;
            this._sDmShown = sShown;
            oModel.setProperty("/dmMessages", aMessages);
            oModel.setProperty("/dmEmpty", !aMessages.length);
            if (aMessages.length !== this._iDmShown) { this._scrollDmToBottom(); }
            this._iDmShown = aMessages.length;
        },

        _dmDayLabel: function (sTime) {
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            var sDay = new Date(sTime).toDateString();
            var oYest = new Date(); oYest.setDate(oYest.getDate() - 1);
            if (sDay === new Date().toDateString()) return oBundle.getText("msgToday");
            if (sDay === oYest.toDateString()) return oBundle.getText("msgYesterday");
            return RelativeTime.shortDate(new Date(sTime));
        },

        _scrollDmToBottom: function () {
            var oScroll = this.byId("dmScrollContainer");
            if (!oScroll) return;
            // Wait for the List to re-render the new items before scrolling.
            setTimeout(function () { oScroll.scrollTo(0, 99999, 0); }, 50);
        },

        onDmSend: function () {
            var oInput = this.byId("dmInput");
            var sText = oInput.getValue().trim();
            if (!sText) return;

            var oModel = this.getModel("appData");
            var sUserId = oModel.getProperty("/user/id") || localStorage.getItem("helpado_user_id");
            var sConvoId = this._currentConvoId;
            if (!sConvoId || !sUserId) return;

            // Edit mode: the composer holds a message being corrected → PUT, not POST.
            var oEditing = oModel.getProperty("/dmEditing");
            if (oEditing && oEditing.id) {
                this._submitEdit(oEditing.id, sText);
                return;
            }

            oInput.setValue("");

            if (!this._dmMessages) { this._dmMessages = []; }
            var oSent = {
                sender_id: sUserId,
                content: sText,
                is_read: 0,
                created_at: new Date().toISOString(),
                sending: true   // until the server lists it, see ChatMessages.js
            };
            this._dmMessages.push(oSent);
            this._setDmMessages();

            var that = this;
            // Not sent: it must not look sent. The text goes back, to be sent again.
            var fnFailed = function (sKey) {
                MessageToast.show(that.getOwnerComponent().getModel("i18n").getResourceBundle().getText(sKey));
                if (that._currentConvoId !== sConvoId) return;
                that._dmMessages = that._dmMessages.filter(function (m) { return m !== oSent; });
                that._setDmMessages();
                if (!oInput.getValue() && !oModel.getProperty("/dmEditing")) { oInput.setValue(sText); }
            };
            fetch(API_BASE + "/api/messages", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    conversation_id: sConvoId,
                    sender_id: sUserId,
                    content: sText
                })
            })
                .then(function (r) { return r.json(); })
                .then(function (oData) {
                    if (!oData.success) { fnFailed("dmSendFailed"); return; }
                    oSent.id = oData.messageId;
                    if (that._currentConvoId === sConvoId) { that._setDmMessages(); }   // it can be edited and deleted now
                    if (oModel.getProperty("/dmPaneOpen")) {
                        that._loadConversations();   // new preview and order in the list beside it
                    }
                })
                .catch(function () { fnFailed("errNoServer"); });
        },

        // ── Own-message menu: Bearbeiten / Löschen ───────────────────────────
        // From the message itself or from the dots beside it; opens at what was pressed.
        onDmBubblePress: function (oEvent) {
            var oSource = oEvent.getSource();
            var oCtx = oSource.getBindingContext("appData");
            var oMsg = oCtx && oCtx.getObject();
            if (!oMsg || !oMsg.isOwn || !oMsg.canUnsend) return;   // other people's and gone messages: no menu
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            var that = this;
            var aActions = [];
            if (oMsg.canEdit) {
                aActions.push({ id: "edit", text: oBundle.getText("dmEdit"), icon: "sap-icon://edit",
                    press: function () { that._startEdit(oMsg); } });
            }
            aActions.push({ id: "unsend", text: oBundle.getText("dmUnsend"), icon: "sap-icon://delete", danger: true,
                press: function () { that._confirmUnsend(oMsg); } });
            // The row is as wide as the chat, so the menu goes to the bubble in it.
            var oAnchor = oSource.isA("sap.m.Button") ? oSource
                : oSource.findAggregatedObjects(true, function (c) { return c.hasStyleClass && c.hasStyleClass("hhBubble"); })[0];
            this._openMenu(oAnchor, { id: "messageMenu", actions: aActions });
        },

        _startEdit: function (oMsg) {
            var oModel = this.getModel("appData");
            oModel.setProperty("/dmEditing", { id: oMsg.id, original: oMsg.content });
            var oInput = this.byId("dmInput");
            oInput.setValue(oMsg.content);
            setTimeout(function () { oInput.focus(); }, 0);
        },

        onDmCancelEdit: function () {
            this.getModel("appData").setProperty("/dmEditing", null);
            this.byId("dmInput").setValue("");
        },

        _submitEdit: function (sMessageId, sText) {
            var that = this;
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            fetch(API_BASE + "/api/messages/" + encodeURIComponent(sMessageId), {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ content: sText })
            })
                .then(function (r) { return r.json(); })
                .then(function (oData) {
                    if (!oData.success) {
                        MessageToast.show(oData.code === "edit_window_over"
                            ? oBundle.getText("dmEditWindowOver") : oBundle.getText("dmActionFailed"));
                        return;
                    }
                    (that._dmMessages || []).forEach(function (m) {
                        if (m.id === sMessageId) { m.content = sText; m.edited = 1; }
                    });
                    that.onDmCancelEdit();
                    that._setDmMessages();
                })
                .catch(function () { MessageToast.show(oBundle.getText("errNoServer")); });
        },

        _confirmUnsend: function (oMsg) {
            var that = this;
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            this._confirmSheet({
                id: "unsendConfirm",
                title: oBundle.getText("dmUnsendConfirmTitle"),
                text: oBundle.getText("dmUnsendConfirmText"),
                confirmText: oBundle.getText("delete"),
                cancelText: oBundle.getText("cancel"),
                onConfirm: function () {
                    fetch(API_BASE + "/api/messages/" + encodeURIComponent(oMsg.id), { method: "DELETE" })
                        .then(function (r) { return r.json(); })
                        .then(function (oData) {
                            if (!oData.success) { MessageToast.show(oBundle.getText("dmActionFailed")); return; }
                            (that._dmMessages || []).forEach(function (m) {
                                if (m.id === oMsg.id) { m.content = ""; m.deleted = 1; }
                            });
                            that._setDmMessages();
                        })
                        .catch(function () { MessageToast.show(oBundle.getText("errNoServer")); });
                }
            });
        },

        // ── Chat header ⋮ : Chat löschen (for me) ────────────────────────────
        onDmChatMenu: function (oEvent) {
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            var that = this;
            this._openMenu(oEvent.getSource(), {
                id: "chatMenu",
                actions: [{ id: "deleteChat", text: oBundle.getText("dmDeleteChat"), icon: "sap-icon://delete", danger: true,
                    press: function () { that._confirmDeleteChat(); } }]
            });
        },

        _confirmDeleteChat: function () {
            var that = this;
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            var sConvoId = this._currentConvoId;
            if (!sConvoId) return;
            this._confirmSheet({
                id: "deleteChatConfirm",
                title: oBundle.getText("dmDeleteChatConfirmTitle"),
                text: oBundle.getText("dmDeleteChatConfirmText"),
                confirmText: oBundle.getText("dmDeleteChat"),
                cancelText: oBundle.getText("cancel"),
                onConfirm: function () {
                    fetch(API_BASE + "/api/conversations/" + encodeURIComponent(sConvoId) + "/me", { method: "DELETE" })
                        .then(function (r) { return r.json(); })
                        .then(function (oData) {
                            if (!oData.success) { MessageToast.show(oBundle.getText("dmActionFailed")); return; }
                            MessageToast.show(oBundle.getText("dmChatDeleted"));
                            that.onCloseDmChat();   // reloads the conversation list, which no longer has it
                        })
                        .catch(function () { MessageToast.show(oBundle.getText("errNoServer")); });
                }
            });
        },

        onDmQuickReply: function (oEvent) {
            var sText = oEvent.getSource().getText().replace(/\s*[\u{1F600}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}]+$/u, "").trim();
            this.byId("dmInput").setValue(sText);
            this.onDmSend();
        },

        onCloseDmChat: function () {
            return this._getDmChatDialog().then(function (d) {
                if (d.isOpen()) { d.close(); } else { this._endDmChat(); }
            }.bind(this));
        },

        // Messages can arrive before the dialog is open and could be scrolled.
        onDmDialogOpened: function (oEvent) {
            this._scrollDmToBottom();
            if (this._fnStopKeyboardFit) { this._fnStopKeyboardFit(); }
            this._fnStopKeyboardFit = KeyboardFit.follow(oEvent.getSource(), this._scrollDmToBottom.bind(this));
        },

        // Also reached with the Escape key, which used to leave the refresh running
        // and new messages marked as read behind the user's back.
        onDmDialogClosed: function (oEvent) {
            if (this._fnStopKeyboardFit && !oEvent.getSource().isOpen()) {
                this._fnStopKeyboardFit();
                this._fnStopKeyboardFit = null;
            }
            if (oEvent.getSource().isOpen() || this.getModel("appData").getProperty("/dmPaneOpen")) return;
            this._endDmChat();
        },

        _endDmChat: function (bLoggedOut) {
            var oModel = this.getModel("appData");
            clearInterval(this._dmRefreshInterval);
            this._dmRefreshInterval = null;
            this._swapDmDraft(null);
            this._currentConvoId = null;
            this._dmMessages = [];
            oModel.setProperty("/dmMessages", []);
            oModel.setProperty("/dmEmpty", false);
            oModel.setProperty("/dmEditing", null);
            oModel.setProperty("/dmPaneOpen", false);
            oModel.setProperty("/currentDm", {});
            if (bLoggedOut) {
                this._dmDrafts = {};
                oModel.setProperty("/conversations", []);
                this._categorizeMsgConvos();
            } else {
                this._loadConversations();
            }
        },

        formatConvoTime: function (sTime) {
            if (!sTime) return "";
            var d = new Date(sTime);
            var now = new Date();
            var oYest = new Date(now); oYest.setDate(oYest.getDate() - 1);
            if (d.toDateString() === now.toDateString()) {
                return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
            }
            if (d.toDateString() === oYest.toDateString()) {
                return this.getOwnerComponent().getModel("i18n").getResourceBundle().getText("yesterday");
            }
            return RelativeTime.shortDate(d);
        },

        _getPinnedIds: function () {
            try {
                return JSON.parse(localStorage.getItem("helpado_pinned_convos") || "[]");
            } catch (e) { return []; }
        },

        _categorizeMsgConvos: function () {
            var oModel = this.getModel("appData");
            var aAll = oModel.getProperty("/conversations") || [];
            var sSearch = (oModel.getProperty("/msgSearch") || "").toLowerCase().trim();
            var aPinned = this._getPinnedIds();

            // Sort newest first
            aAll = aAll.slice().sort(function (a, b) {
                return new Date(b.last_message_at || 0) - new Date(a.last_message_at || 0);
            });

            // Annotate each item. The other account may have no name, and the last
            // message may be missing or deleted; neither may leave a blank row.
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            aAll = aAll.map(function (c) {
                return Object.assign({}, c, {
                    _name: PersonName.label(c.other_name, oBundle),
                    _preview: c.last_message || oBundle.getText(c.has_messages ? "dmMessageDeleted" : "noMessagesYet"),
                    _muted: c.last_message ? "false" : "true",
                    _initials: PersonName.initials(c.other_name),
                    _pinned: aPinned.indexOf(String(c.id)) !== -1
                });
            });

            // Apply search filter
            if (sSearch) {
                aAll = aAll.filter(function (c) {
                    return c._name.toLowerCase().indexOf(sSearch) !== -1
                        || (c.last_message || "").toLowerCase().indexOf(sSearch) !== -1;
                });
            }

            var now = new Date();
            var sTodayStr = now.toDateString();
            var oYest = new Date(now); oYest.setDate(oYest.getDate() - 1);
            var sYestStr = oYest.toDateString();

            var aMsgPinned = [], aMsgToday = [], aMsgYesterday = [], aMsgEarlier = [];

            aAll.forEach(function (c) {
                if (c._pinned) { aMsgPinned.push(c); return; }
                var sD = c.last_message_at ? new Date(c.last_message_at).toDateString() : "";
                if (sD === sTodayStr)       { aMsgToday.push(c); }
                else if (sD === sYestStr)   { aMsgYesterday.push(c); }
                else                        { aMsgEarlier.push(c); }
            });

            oModel.setProperty("/msgPinned",    aMsgPinned);
            oModel.setProperty("/msgToday",     aMsgToday);
            oModel.setProperty("/msgYesterday", aMsgYesterday);
            oModel.setProperty("/msgEarlier",   aMsgEarlier);

            oModel.setProperty("/msgPinnedVisible",    aMsgPinned.length > 0);
            oModel.setProperty("/msgTodayVisible",     aMsgToday.length > 0);
            oModel.setProperty("/msgYesterdayVisible", aMsgYesterday.length > 0);
            oModel.setProperty("/msgEarlierVisible",   aMsgEarlier.length > 0);

            var bAnyVisible = aMsgPinned.length + aMsgToday.length + aMsgYesterday.length + aMsgEarlier.length > 0;
            var aConvos = oModel.getProperty("/conversations") || [];
            oModel.setProperty("/msgEmptyNoConvos", aConvos.length === 0 && !sSearch);
            oModel.setProperty("/msgEmptySearch",   !bAnyVisible && !!sSearch);
        },

        onMsgSearch: function () {
            this._categorizeMsgConvos();
        },

        onMsgLongPress: function (oEvent) {
            var oCtx = oEvent.getSource().getBindingContext("appData");
            if (!oCtx) return;
            var oConvo = oCtx.getObject();
            var aPinned = this._getPinnedIds();
            var sId = String(oConvo.id);
            var bIsPinned = aPinned.indexOf(sId) !== -1;
            var that = this;
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();

            sap.ui.require(["sap/m/ActionSheet", "sap/m/Button"], function (ActionSheet, Button) {
                var oSheet = new ActionSheet({
                    title: oConvo._name,
                    buttons: [
                        new Button({
                            icon: "sap-icon://pushpin-on",
                            text: oBundle.getText(bIsPinned ? "unpinConversation" : "pinConversation"),
                            press: function () {
                                if (bIsPinned) {
                                    aPinned = aPinned.filter(function (id) { return id !== sId; });
                                } else {
                                    aPinned.push(sId);
                                }
                                localStorage.setItem("helpado_pinned_convos", JSON.stringify(aPinned));
                                that._categorizeMsgConvos();
                                oSheet.close();
                            }
                        })
                    ],
                    cancelButton: new Button({ text: oBundle.getText("cancel"), press: function () { oSheet.close(); } })
                });
                oSheet.openBy(oEvent.getSource());
            });
        }

    };
});
