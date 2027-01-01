sap.ui.define([
    "sap/m/MessageToast",
    "sap/ui/core/Fragment",
    "helphub/config",
    "helphub/model/PersonName",
    "helphub/model/ApiError"
], function(MessageToast, Fragment, Config, PersonName, ApiError) {
    "use strict";

    var API_BASE = Config.API_BASE;

    // Must match CURRENT_TERMS_VERSION in backend/server.js.
    // Bump both when T&C or Privacy Policy change — existing users will be re-prompted.
    var CURRENT_TERMS_VERSION = "1.0";

    return {

        // ── Terms Acceptance ─────────────────────────────────────────────────

        _checkTermsAccepted: function() {
            var oModel       = this.getModel("appData");
            var sTermsAt     = oModel.getProperty("/user/terms_accepted_at");
            var sUserVersion = oModel.getProperty("/user/terms_version");
            var bNeedsAccept = !sTermsAt || sUserVersion !== CURRENT_TERMS_VERSION;

            if (bNeedsAccept) {
                // Terms needed — show terms dialog, hold onboarding until accepted
                var bIsUpdate = !!sTermsAt && sUserVersion !== CURRENT_TERMS_VERSION;
                oModel.setProperty("/user/termsUpdateRequired", bIsUpdate);
                oModel.setProperty("/termsCheckbox", false);

                this._getTermsDialog().then(function(oDialog) {
                    oDialog.open();
                }.bind(this));
            } else {
                // Terms already accepted — safe to check the name and onboarding now
                setTimeout(this._checkName.bind(this), 150);
            }
        },

        onAcceptTerms: function() {
            this.apiFetch(API_BASE + "/api/auth/accept-terms", { method: "POST" })
                .then(function(oData) {
                    if (oData.success) {
                        var oModel = this.getModel("appData");
                        oModel.setProperty("/user/terms_accepted_at", new Date().toISOString());
                        oModel.setProperty("/user/terms_version", CURRENT_TERMS_VERSION);
                        oModel.setProperty("/user/termsUpdateRequired", false);
                        this._getTermsDialog().then(function(oDialog) { oDialog.close(); });
                        // Terms just accepted — now check the name, then onboarding
                        setTimeout(this._checkName.bind(this), 300);
                    }
                }.bind(this))
                .catch(function() {
                    MessageToast.show(this.getOwnerComponent().getModel("i18n")
                        .getResourceBundle().getText("termsSaveFailed"));
                }.bind(this));
        },

        onTermsEscapeHandler: function(oPromise) {
            // Prevent dismissal — user must accept before using the app
            oPromise.reject();
        },

        onDeclineTerms: function() {
            // User declined — clear session and return to login
            window.HelpadoStorage.clear();
            this._getTermsDialog().then(function(oDialog) { oDialog.close(); });
            this.getRouter().navTo("login", {}, true);
        },

        // ── Name ─────────────────────────────────────────────────────────────

        /**
         * Sign-up only knows the email, so the server starts with the part before
         * the @. Everybody else would see that: ask for a real name, once.
         */
        _checkName: function() {
            var oModel = this.getModel("appData");
            if (!oModel.getProperty("/user/nameMissing")) { this._checkOnboarding(); return; }
            oModel.setProperty("/nameForm", { value: "", state: "None", busy: false });
            this._getNameDialog().then(function(oDialog) { oDialog.open(); });
        },

        onSaveName: function() {
            var oModel = this.getModel("appData"), that = this;
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            var sName = (oModel.getProperty("/nameForm/value") || "").trim();
            if (oModel.getProperty("/nameForm/busy")) { return; }
            if (!sName || sName.indexOf("@") >= 0) {
                oModel.setProperty("/nameForm/state", "Error");
                this._focusField("nameDialogInput");
                return;
            }
            // "anna" from anna@… is a real name, but exactly what the server made up.
            sName = sName.charAt(0).toUpperCase() + sName.slice(1);
            oModel.setProperty("/nameForm/state", "None");
            oModel.setProperty("/nameForm/busy", true);
            this.apiFetch(API_BASE + "/api/users/" + encodeURIComponent(oModel.getProperty("/user/id")), {
                method: "PUT",
                body: JSON.stringify({ name: sName })
            }).then(function(oData) {
                oModel.setProperty("/nameForm/busy", false);
                if (!oData.success) {
                    MessageToast.show(ApiError.text(oBundle, oData, "profileSaveFailed"));
                    return;
                }
                oModel.setProperty("/user/name", sName);
                oModel.setProperty("/user/initials", PersonName.initials(sName));
                oModel.setProperty("/user/nameMissing", false);
                that._getNameDialog().then(function(oDialog) { oDialog.close(); });
                setTimeout(that._checkOnboarding.bind(that), 300);
            }).catch(function() {
                oModel.setProperty("/nameForm/busy", false);   // stays open: press again, or sign out
                MessageToast.show(oBundle.getText("errNoServer"));
            });
        },

        onNameSignOut: function() {
            this._getNameDialog().then(function(oDialog) {
                oDialog.close();
                this.onLogout();
            }.bind(this));
        },

        _getNameDialog: function() {
            if (!this._pNameDialog) {
                this._pNameDialog = Fragment.load({
                    id:         this.getView().getId(),
                    name:       "helphub.view.fragments.NameDialog",
                    controller: this
                }).then(function(oDialog) {
                    this.getView().addDependent(oDialog);
                    return oDialog;
                }.bind(this));
            }
            return this._pNameDialog;
        },

        // ── Blocking ─────────────────────────────────────────────────────────

        onBlockUser: function() {
            var oModel  = this.getModel("appData");
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            var sId     = oModel.getProperty("/selectedProfile/id");
            var sName   = oModel.getProperty("/selectedProfile/name") || oBundle.getText("thisUser");
            if (!sId) return;

            var that = this;

            // Use sap.m.Dialog directly instead of MessageBox.confirm so that
            // the confirmation text wraps correctly when opened on top of a
            // stretch (full-screen) profile dialog on mobile — MessageBox
            // mis-calculates its content height in that stacked-dialog context.
            sap.ui.require(["sap/m/Dialog", "sap/m/Button", "sap/m/Text"],
                function(Dialog, Button, MText) {
                    var fnDoBlock = function() {
                        that.apiFetch(API_BASE + "/api/users/" + sId + "/block", { method: "POST" })
                            .then(function(oData) {
                                if (oData.success) {
                                    MessageToast.show(oBundle.getText("userBlocked", [sName]));
                                    that._getProfileDialog().then(function(d) { d.close(); });
                                    // The server now drops blocked users from /api/providers;
                                    // refetch so the list, map and search follow immediately.
                                    that._loadMyBlocks();
                                    if (that._loadProvidersFromApi) { that._loadProvidersFromApi(); }
                                }
                            })
                            .catch(function() {
                                MessageToast.show(oBundle.getText("blockFailed"));
                            });
                    };

                    var oDialog = new Dialog({
                        title: oBundle.getText("blockUser"),
                        type: "Message",
                        state: "Warning",
                        content: new MText({
                            text: oBundle.getText("blockUserConfirm", [sName]),
                            wrapping: true
                        }),
                        // Cancel stays Emphasized: on a destructive confirmation the
                        // safe choice should be the prominent one.
                        beginButton: new Button({
                            text: oBundle.getText("blockAction"),
                            type: "Reject",
                            press: function() { oDialog.close(); fnDoBlock(); }
                        }),
                        endButton: new Button({
                            text: oBundle.getText("cancel"),
                            type: "Emphasized",
                            press: function() { oDialog.close(); }
                        }),
                        afterClose: function() { oDialog.destroy(); }
                    });
                    oDialog.open();
                }
            );
        },

        // ── Blocks: list, unblock ─────────────────────────────────────────────

        /** GET /users/me/blocks → /myBlocks (rows) and /myBlockedIds (strings) for quick lookups. */
        _loadMyBlocks: function() {
            var oModel = this.getModel("appData");
            return this.apiFetch(API_BASE + "/api/users/me/blocks")
                .then(function(oData) {
                    var aRows = (oData && oData.success && oData.blocked) ? oData.blocked : [];
                    oModel.setProperty("/myBlocks", aRows);
                    oModel.setProperty("/myBlockedIds", aRows.map(function(r) { return String(r.blocked_id); }));
                    return aRows;
                })
                .catch(function() { return []; });
        },

        onOpenBlockedUsers: function() {
            var that = this;
            this._loadMyBlocks().then(function() {
                that._getBlockedUsersDialog().then(function(oDialog) { oDialog.open(); });
            });
        },

        onCloseBlockedUsers: function() {
            this._getBlockedUsersDialog().then(function(oDialog) { oDialog.close(); });
        },

        /** From the profile dialog of a user I blocked. */
        onUnblockUser: function() {
            var oModel = this.getModel("appData");
            var sId    = oModel.getProperty("/selectedProfile/id");
            var sName  = oModel.getProperty("/selectedProfile/name") || "";
            if (!sId) return;
            this._unblock(sId, sName);
        },

        /** From a row of the Blocked users list. */
        onUnblockFromList: function(oEvent) {
            var oCtx = oEvent.getSource().getBindingContext("appData");
            var oRow = oCtx && oCtx.getObject();
            if (!oRow) return;
            this._unblock(String(oRow.blocked_id), oRow.name || "");
        },

        _unblock: function(sId, sName) {
            var that = this;
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            this.apiFetch(API_BASE + "/api/users/" + encodeURIComponent(sId) + "/block", { method: "DELETE" })
                .then(function(oData) {
                    if (!oData.success) { MessageToast.show(ApiError.text(oBundle, oData, "unblockFailed")); return; }
                    MessageToast.show(oBundle.getText("userUnblocked", [sName]));
                    that._loadMyBlocks().then(function() {
                        // Re-evaluate the open profile's flags (Book/Message come back).
                        if (that._refreshRateDisplay) { that._refreshRateDisplay(); }
                    });
                    if (that._loadProvidersFromApi) { that._loadProvidersFromApi(); }
                })
                .catch(function() { MessageToast.show(oBundle.getText("unblockFailed")); });
        },

        _getBlockedUsersDialog: function() {
            if (!this._pBlockedUsersDialog) {
                this._pBlockedUsersDialog = Fragment.load({
                    id:         this.getView().getId(),
                    name:       "helphub.view.fragments.BlockedUsersDialog",
                    controller: this
                }).then(function(oDialog) {
                    this.getView().addDependent(oDialog);
                    return oDialog;
                }.bind(this));
            }
            return this._pBlockedUsersDialog;
        },

        onBlockCurrentDm: function() {
            var oBundle  = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            var sOtherId = this._currentConvoOtherId;
            var sName    = this._currentConvoOtherName || oBundle.getText("thisUser");
            if (!sOtherId) return;

            this.apiFetch(API_BASE + "/api/users/" + sOtherId + "/block", { method: "POST" })
                .then(function(oData) {
                    if (oData.success) {
                        MessageToast.show(oBundle.getText("userBlocked", [sName]));
                        this.onCloseDmChat();
                    }
                }.bind(this))
                .catch(function() {
                    MessageToast.show(oBundle.getText("blockFailed"));
                });
        },

        // ── Reporting ─────────────────────────────────────────────────────────

        onReportUser: function() {
            var oModel = this.getModel("appData");
            var sId    = oModel.getProperty("/selectedProfile/id");
            if (!sId) return;
            oModel.setProperty("/report", { type: "user", id: sId, category: "", description: "" });
            this._getReportDialog().then(function(oDialog) { oDialog.open(); });
        },

        onReportCurrentDm: function() {
            var oModel = this.getModel("appData");
            if (!this._currentConvoOtherId) return;
            oModel.setProperty("/report", { type: "user", id: this._currentConvoOtherId, category: "", description: "" });
            this._getReportDialog().then(function(oDialog) { oDialog.open(); });
        },

        onSubmitReport: function() {
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            var oReport = this.getModel("appData").getProperty("/report") || {};
            if (!oReport.category) {
                MessageToast.show(oBundle.getText("reportPickCategory"));
                return;
            }
            this.apiFetch(API_BASE + "/api/reports", {
                method: "POST",
                body: JSON.stringify({
                    reported_type: oReport.type,
                    reported_id:   oReport.id,
                    category:      oReport.category,
                    description:   oReport.description || ""
                })
            })
            .then(function(oData) {
                if (oData.success) {
                    this._getReportDialog().then(function(oDialog) { oDialog.close(); });
                    MessageToast.show(oBundle.getText("reportSubmitted"));
                } else {
                    MessageToast.show(ApiError.text(oBundle, oData, "reportFailed"));
                }
            }.bind(this))
            .catch(function() {
                MessageToast.show(oBundle.getText("reportFailed"));
            });
        },

        onCloseReport: function() {
            this._getReportDialog().then(function(oDialog) { oDialog.close(); });
        },

        // ── Lazy dialog loaders ───────────────────────────────────────────────

        _getTermsDialog: function() {
            if (!this._pTermsDialog) {
                this._pTermsDialog = Fragment.load({
                    id:         this.getView().getId(),
                    name:       "helphub.view.fragments.TermsAcceptanceDialog",
                    controller: this
                }).then(function(oDialog) {
                    this.getView().addDependent(oDialog);
                    return oDialog;
                }.bind(this));
            }
            return this._pTermsDialog;
        },

        _getReportDialog: function() {
            if (!this._pReportDialog) {
                this._pReportDialog = Fragment.load({
                    id:         this.getView().getId(),
                    name:       "helphub.view.fragments.ReportDialog",
                    controller: this
                }).then(function(oDialog) {
                    this.getView().addDependent(oDialog);
                    return oDialog;
                }.bind(this));
            }
            return this._pReportDialog;
        }

    };
});
