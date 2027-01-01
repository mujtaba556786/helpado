sap.ui.define([
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/m/Popover",
    "sap/m/List",
    "sap/m/StandardListItem",
    "sap/m/CustomListItem",
    "sap/m/HBox",
    "sap/m/Text",
    "sap/ui/core/Icon",
    "helphub/config",
    "sap/ui/core/format/DateFormat",
    "sap/m/GroupHeaderListItem",
    "helphub/model/BookingRules",
    "helphub/model/PersonName"
], function (MessageToast, MessageBox, Popover, List, StandardListItem, CustomListItem,
            HBox, Text, Icon, Config, DateFormat, GroupHeaderListItem, Rules, PersonName) {
    "use strict";

    var API_BASE = Config.API_BASE;

    return {

        onOpenBooking: function() {
            var oModel = this.getModel("appData");
            oModel.setProperty("/bookingForm/date", "");
            oModel.setProperty("/bookingForm/time", "");
            oModel.setProperty("/bookingForm/message", "");
            oModel.setProperty("/bookingForm/problem", "");
            oModel.setProperty("/bookingForm/checked", false);
            Promise.all([this._getProfileDialog(), this._getBookingDialog()]).then(function(aDialogs) {
                aDialogs[0].close();
                aDialogs[1].open();
            }.bind(this));
        },

        onCloseBooking: function() {
            this._getBookingDialog().then(function(d) { d.close(); }.bind(this));
        },

        /**
         * Booking status was rendered straight from the database column, so the
         * schedule showed the English words "pending" / "confirmed" in every
         * language, and the status toast read "Booking confirmed." regardless of
         * locale.
         */
        formatStatusLabel: function (sStatus) {
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            var mKeys = {
                pending:   "statusPending",
                confirmed: "statusConfirmed",
                completed: "statusCompleted",
                declined:  "statusDeclined",
                cancelled: "statusCancelled"
            };
            var sKey = mKeys[String(sStatus).toLowerCase()];
            return sKey ? oBundle.getText(sKey) : (sStatus || "");
        },

        onConfirmBooking: function() {
            var oModel      = this.getModel("appData");
            var sDate       = oModel.getProperty("/bookingForm/date");
            var sTime       = oModel.getProperty("/bookingForm/time");
            var sMessage    = oModel.getProperty("/bookingForm/message");
            var sProviderId = oModel.getProperty("/selectedProfile/id");
            var sService    = oModel.getProperty("/selectedProfile/serviceType");
            var sCustomerId = oModel.getProperty("/user/id") || localStorage.getItem("helpado_user_id");

            // The helper paused while this form was open: the button now says "Message".
            if (oModel.getProperty("/selectedProfile/accepts_bookings") === false) {
                this.onCloseBooking();
                this.onStartDm();
                return;
            }

            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();

            oModel.setProperty("/bookingForm/checked", true);   // an empty date turns red now
            if (!sDate) { this._focusField("bookingDate"); return; }
            if (!sCustomerId) { MessageToast.show(oBundle.getText("bookingErrNotLoggedIn")); return; }
            if (this.onBookingSlotChange()) { MessageToast.show(oModel.getProperty("/bookingForm/problem")); return; }

            fetch(API_BASE + "/api/bookings", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    customer_id:    sCustomerId,
                    provider_id:    sProviderId,
                    service:        sService,
                    scheduled_date: sDate,
                    scheduled_time: sTime,
                    message:        sMessage
                })
            })
            .then(function(r) { return r.json(); })
            .then(function(oData) {
                if (oData.success) {
                    var sProviderName = oModel.getProperty("/selectedProfile/name") ||
                        oBundle.getText("bookingTheHelper");
                    this._getBookingDialog().then(function(d) { d.close(); }.bind(this));
                    MessageBox.success(
                        oBundle.getText("bookingSentMsg", [sProviderName]),
                        {
                            title: oBundle.getText("bookingSentTitle"),
                            onClose: function() {
                                // A status filter left over from earlier (e.g. "Cancelled")
                                // would hide the booking that was just made.
                                oModel.setProperty("/bookingStatusFilter", "all");
                                this._loadSchedule();
                                // The tab panels live on dashboardPage. Booking usually starts
                                // from the Local Experts search page, so switching the tab
                                // alone changed nothing visible — the NavContainer stayed on
                                // searchPage and the user never saw their new booking.
                                this._showDashboardPage();
                                oModel.setProperty("/currentTab", "mySchedule");
                                this._markBookingsSeen && this._markBookingsSeen();
                            }.bind(this)
                        }
                    );
                } else if (this._bookingProblem(oData.code)) {
                    this._onBookingRefused(oData.code);
                } else {
                    MessageToast.show(oBundle.getText("bookingFailed",
                        [oData.error || oBundle.getText("bookingUnknownError")]));
                }
            }.bind(this))
            .catch(function() { MessageToast.show(oBundle.getText("bookingNoServer")); });
        },

        /** "Review" on a completed booking; what was written before is there to change. */
        onReviewBooking: function (oEvent) {
            var oBooking = oEvent.getSource().getBindingContext("appData").getObject();
            var oModel = this.getModel("appData"), oOld = oBooking.my_review || {};
            oModel.setProperty("/selectedProfile", { id: oBooking.provider_id, name: oBooking.counterpartName, reviews: [] });
            this._getRatingDialog().then(function (oDialog) {
                oModel.setProperty("/newRating", oOld.stars || 0);
                this.byId("newRatingComment").setValue(oOld.comment || "");
                oDialog.open();
            }.bind(this));
        },

        /** The reason a booking or an application to a task is not possible, in the user's language; "" for a code we do not know. */
        _bookingProblem: function (sCode) {
            var mKeys = {
                helper_paused: "helperPausedNote", in_past: "bookingErrPast",
                outside_hours: "bookingErrHours", booking_expired: "bookingErrExpired",
                booking_started: "bookingErrStarted",
                task_own: "taskErrOwn", task_not_open: "taskErrNotOpen",
                task_applied: "taskErrApplied", task_missing: "taskErrMissing"
            };
            return mKeys[sCode] ? this.getOwnerComponent().getModel("i18n").getResourceBundle().getText(mKeys[sCode]) : "";
        },

        /** Says so in the form as soon as a day or time is picked that cannot work. */
        onBookingSlotChange: function () {
            var oModel = this.getModel("appData");
            var oForm = oModel.getProperty("/bookingForm"), sCode = "";
            if (Rules.hasStarted(oForm.date, oForm.time)) {
                sCode = "in_past";
            } else if (!Rules.fitsHours(oModel.getProperty("/selectedProfile/availability"), oForm.date, oForm.time)) {
                sCode = "outside_hours";
            }
            oModel.setProperty("/bookingForm/problem", this._bookingProblem(sCode));
            return !!sCode;
        },

        /** The server said no: show why, keep what was typed, and catch up with the helper's data. */
        _onBookingRefused: function (sCode) {
            var oModel = this.getModel("appData");
            var sText = this._bookingProblem(sCode);
            if (sCode === "helper_paused") {
                // A new object, so everything bound to the helper as a whole follows.
                var oHelper = Object.assign({}, oModel.getProperty("/selectedProfile"), { accepts_bookings: false });
                oModel.setProperty("/selectedProfile", oHelper);
            } else {
                oModel.setProperty("/bookingForm/problem", sText);
            }
            MessageToast.show(sText);
            this._loadProvidersFromApi();
        },

        /** Bring the inner NavContainer back to dashboardPage if it is elsewhere. */
        _showDashboardPage: function() {
            var oNav = this.byId("navContainer");
            var oPage = oNav && oNav.getCurrentPage();
            if (oPage && oPage.getId().indexOf("dashboardPage") < 0) {
                oNav.to(this.byId("dashboardPage"));
            }
        },

        onAcceptBooking: function(oEvent) {
            this._updateBookingStatus(oEvent, "confirmed");
        },

        onDeclineBooking: function(oEvent) {
            this._updateBookingStatus(oEvent, "declined");
        },

        onCancelBooking: function(oEvent) {
            // getBindingContext walks the parent tree automatically — no fragile getParent() chain
            var oCtx = oEvent.getSource().getBindingContext("appData");
            if (!oCtx) return;
            var oBooking = oCtx.getObject();
            var sBookingId = oBooking && oBooking.id;
            if (!sBookingId) return;
            var sUserId = this.getModel("appData").getProperty("/user/id");
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            var that = this;

            // "OK / Cancel" on a "cancel this booking?" question was ambiguous —
            // Cancel meant keep. Name the outcomes instead.
            var sYes  = oBundle.getText("cancelBookingYes");
            var sKeep = oBundle.getText("keepBooking");
            // Somebody who has agreed to come is let down: say so before, not after.
            var sText = oBooking.status === "confirmed"
                ? oBundle.getText("bookingCancelAccepted", [PersonName.label(oBooking.provider_name, oBundle)])
                : oBundle.getText("bookingCancelConfirm");
            MessageBox.confirm(sText, {
                title: oBundle.getText("cancelBooking"),
                actions: [sYes, sKeep],
                emphasizedAction: sKeep,
                onClose: function(sAction) {
                    if (sAction !== sYes) return;
                    fetch(API_BASE + "/api/bookings/" + encodeURIComponent(sBookingId) + "/status", {
                        method: "PUT",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ status: "cancelled", user_id: sUserId })
                    })
                    .then(function(r) { return r.json(); })
                    .then(function(oData) {
                        if (oData.success) {
                            MessageToast.show(oBundle.getText("bookingCancelled"));
                            that._loadSchedule();
                        } else {
                            MessageToast.show(that._bookingProblem(oData.code) || oBundle.getText("bookingUpdateFailed"));
                            if (oData.code) { that._loadSchedule(); }   // our list was out of date
                        }
                    })
                    .catch(function() { MessageToast.show(oBundle.getText("bookingNoServer")); });
                }
            });
        },

        /**
         * Whether the "Mark as completed" action applies to this booking.
         * Written as a formatter, not an expression binding: UI5 expression
         * bindings do not support `new Date(...)`, so the inline version silently
         * failed and the button appeared on every booking regardless of status.
         */
        formatCanMarkCompleted: function (sStatus, sCustomerId, sDate, sUserId) {
            if (String(sStatus) !== "confirmed") return false;
            if (!sUserId || String(sCustomerId) !== String(sUserId)) return false;
            if (!sDate) return false;
            // The API sends the DATE column as "2026-09-14T00:00:00.000Z". new Date()
            // of that is 02:00 local in Berlin, which is *after* local midnight, so
            // the button only appeared the day after the booking for anyone east of
            // UTC. Take the calendar day and build it as a local date, exactly as
            // formatBookingDate does.
            var dScheduled = this._parseBookingDay(sDate);
            if (!dScheduled) return false;
            var dToday = new Date();
            dToday.setHours(0, 0, 0, 0);
            return dScheduled <= dToday;
        },

        /**
         * Whether this booking's provider may accept or decline it.
         *
         * Was an inline expression binding comparing String(${appData>/user/id})
         * with String(${appData>provider_id}). That mixes an absolute path into a
         * list row's relative context, and when the row renders before auto-login
         * has populated /user/id, String(undefined) === String(undefined) is true —
         * the same latch that made Edit Profile appear on strangers' profiles. Here
         * it would have shown the customer an Accept/Decline pair on their own
         * booking. Computed per row instead, from an id with a storage fallback.
         */
        formatCanRespond: function (sStatus, sProviderId, sUserId) {
            return String(sStatus) === "pending" &&
                   !!sUserId && String(sProviderId) === String(sUserId);
        },

        /** Whether this booking's customer may still cancel it; it must not have started either. */
        formatCanCancel: function (sStatus, sCustomerId, sUserId) {
            return ["pending", "confirmed"].indexOf(String(sStatus)) >= 0 &&
                   !!sUserId && String(sCustomerId) === String(sUserId);
        },

        /**
         * Customer confirms the work actually happened. This is the only path that
         * moves a booking to 'completed', which in turn is what unlocks reviewing
         * that helper — before this existed no booking had ever reached that state,
         * so nobody could review anyone.
         */
        onMarkBookingCompleted: function (oEvent) {
            var oCtx = oEvent.getSource().getBindingContext("appData");
            if (!oCtx) return;
            var oBooking = oCtx.getObject();
            if (!oBooking || !oBooking.id) return;

            var sBookingId = oBooking.id;
            var sUserId    = this.getModel("appData").getProperty("/user/id");
            var oBundle    = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            var that       = this;

            MessageBox.confirm(
                oBundle.getText("markCompletedConfirm",
                    [PersonName.known(oBooking.provider_name) || oBundle.getText("bookingTheHelper")]), {
                title: oBundle.getText("markCompleted"),
                actions: [MessageBox.Action.OK, MessageBox.Action.CANCEL],
                emphasizedAction: MessageBox.Action.OK,
                onClose: function (sAction) {
                    if (sAction !== MessageBox.Action.OK) return;
                    fetch(API_BASE + "/api/bookings/" + encodeURIComponent(sBookingId) + "/status", {
                        method: "PUT",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ status: "completed", user_id: sUserId })
                    })
                    .then(function (r) { return r.json(); })
                    .then(function (oData) {
                        if (oData.success) {
                            MessageToast.show(oBundle.getText("bookingCompleted"));
                            that._loadSchedule();
                        } else {
                            MessageToast.show(oData.error || oBundle.getText("bookingUpdateFailed"));
                        }
                    })
                    .catch(function () { MessageToast.show(oBundle.getText("errNoServer")); });
                }
            });
        },

        /**
         * Accept / decline. The success handler referenced `that`, which was never
         * defined in this function, so every accept and decline threw a TypeError
         * right after the server had already changed the status: no toast, no list
         * refresh, and the helper was left thinking nothing had happened.
         */
        _updateBookingStatus: function(oEvent, sStatus) {
            var oCtx = oEvent.getSource().getBindingContext("appData");
            if (!oCtx) return;
            var sBookingId = oCtx.getObject().id;
            var sUserId    = this.getModel("appData").getProperty("/user/id");
            var oBundle    = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            var that       = this;

            return fetch(API_BASE + "/api/bookings/" + encodeURIComponent(sBookingId) + "/status", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: sStatus, user_id: sUserId })
            })
            .then(function(r) { return r.json(); })
            .then(function(oData) {
                if (oData.success) {
                    MessageToast.show(oBundle.getText("bookingStatusChanged",
                        [that.formatStatusLabel(sStatus)]));
                    that._loadSchedule();
                } else {
                    MessageToast.show(that._bookingProblem(oData.code) || oData.error || oBundle.getText("bookingUpdateFailed"));
                    if (oData.code) { that._loadSchedule(); }   // our list was out of date
                }
            })
            .catch(function() { MessageToast.show(oBundle.getText("bookingUpdateFailed")); });
        },

        // Status options for the filter popover — order + icons mirror the old chip row.
        _aBookingStatusOptions: [
            { value: "all",       key: "filterAll",       icon: "sap-icon://filter" },
            { value: "pending",   key: "filterPending",   icon: "sap-icon://pending" },
            { value: "confirmed", key: "filterConfirmed", icon: "sap-icon://status-positive" },
            // Was sys-enter-2, which renders pixel-identical to status-positive above —
            // two rows of a six-row status menu looked like the same option. "complete"
            // is a checked square, so it differs by shape, not just by weight.
            { value: "completed", key: "filterCompleted", icon: "sap-icon://complete" },
            { value: "declined",  key: "filterDeclined",  icon: "sap-icon://status-negative" },
            // Was sys-cancel, a near-twin of status-negative (outline vs filled X circle).
            // "cancel" is the slashed no-entry circle: a different shape and a better
            // match for "called off" than another X.
            { value: "cancelled", key: "filterCancelled", icon: "sap-icon://cancel" }
        ],

        onBookingStatusMenu: function(oEvent) {
            var oModel   = this.getModel("appData");
            var oBundle  = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            var that     = this;
            var sCurrent = oModel.getProperty("/bookingStatusFilter") || "all";

            // With a filter active the chip reads "Status: Pending ✕" — the ✕
            // promises "tap to clear", but the tap reopened the menu. Clear.
            if (sCurrent !== "all") {
                oModel.setProperty("/bookingStatusFilter", "all");
                this._applyBookingFilter();
                return;
            }

            var oList = new List({
                mode: "SingleSelectMaster",
                showSeparators: "None",
                // SingleSelectMaster consumes item "press"; read the status from
                // the list's selectionChange instead (same pattern as Tasks).
                selectionChange: function(oEvt) {
                    var oItem = oEvt.getParameter("listItem");
                    oModel.setProperty("/bookingStatusFilter", oItem.data("status"));
                    that._applyBookingFilter();
                    oPopover.close();
                },
                // StandardListItem gives its icon a fixed 44px box but lets the
                // glyph inherit the app's line-height, which scales with the
                // system font. Measured on the test device at 1.3x: root font
                // 20.8px, line-height 57.2px, glyph content 57px tall inside a
                // 44px box — so the icons rendered clipped. Setting size and
                // width on an Icon pins its own line box, which the inherited
                // one can no longer override. Same fix as the category filter.
                items: this._aBookingStatusOptions.map(function(opt) {
                    // Brand green, matching the category filter — these popovers are menus of
                    // choices, so they read as one control family. The semantic red/amber/green
                    // still lives on the booking rows themselves, as ObjectStatus badges.
                    var oIcon = new Icon({ src: opt.icon, size: "1.25rem", width: "1.75rem",
                                           color: "#2E8B57" });
                    oIcon.addStyleClass("sapUiTinyMarginEnd");

                    var oLI = new CustomListItem({
                        selected: opt.value === sCurrent,
                        content: [
                            new HBox({
                                alignItems: "Center",
                                items: [oIcon, new Text({ text: oBundle.getText(opt.key) })]
                            }).addStyleClass("sapUiSmallMarginBegin sapUiTinyMarginTopBottom")
                        ]
                    });
                    oLI.data("status", opt.value);
                    return oLI;
                })
            });

            var oPopover = new Popover({
                title:        oBundle.getText("bookingFilterByStatus"),
                placement:    "Bottom",
                contentWidth: "220px",
                content:      [oList],
                afterClose:   function() { oPopover.destroy(); }
            });
            oPopover.openBy(oEvent.getSource());
        },

        formatBookingFilterLabel: function(sFilter) {
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            if (!sFilter || sFilter === "all") {
                return oBundle.getText("bookingFilterByStatus") + " ▾";
            }
            var oOpt = this._aBookingStatusOptions.filter(function(o) { return o.value === sFilter; })[0];
            var sLabel = oOpt ? oBundle.getText(oOpt.key) : sFilter;
            return oBundle.getText("bookingFilterStatusPrefix") + " " + sLabel + " ✕";
        },

        _applyBookingFilter: function() {
            var oModel = this.getModel("appData");
            var sFilter = oModel.getProperty("/bookingStatusFilter") || "all";
            var aAll = oModel.getProperty("/upcomingBookings") || [];
            var aFiltered;
            if (sFilter === "all") {
                // Hide cancelled bookings from the default view — they are terminal
                aFiltered = aAll.filter(function(b) { return b.status !== "cancelled"; });
            } else {
                aFiltered = aAll.filter(function(b) {
                    // Nobody can answer an expired request any more, so it is not "pending".
                    return b.status === sFilter && !this._isBookingExpired(b);
                }, this);
            }
            // Precompute the "can be marked completed" flag here rather than in the
            // view. Expression bindings cannot call new Date(), and a parts/formatter
            // binding on the HBox's visible silently did not apply at all (every row
            // stayed visible), so a plain boolean property is the reliable option.
            var sUserId = String(oModel.getProperty("/user/id") ||
                                 localStorage.getItem("helpado_user_id") || "");
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            aFiltered = aFiltered.map(function (b) {
                var bIsHelper = String(b.provider_id) === sUserId;
                var bPast = this._isBookingPast(b);
                var bExpired = this._isBookingExpired(b);
                var sName = bIsHelper ? b.customer_name : b.provider_name;
                return Object.assign({}, b, {
                    // The card always showed provider_name, so a helper looking at
                    // her own schedule saw her own name on every booking and had no
                    // idea who had booked her. Show the other party instead.
                    counterpartName: PersonName.label(sName, oBundle),
                    counterpartAvatar: (bIsHelper ? b.customer_avatar : b.provider_avatar) || "",
                    counterpartInitials: PersonName.initials(sName),
                    // The button opens the helper's profile. On a booking I received
                    // that is my own, which is not what "Profile" beside a customer means.
                    canViewProfile: !bIsHelper && !!b.provider_id,
                    group: bPast ? "past" : "upcoming",
                    when: this._formatBookingWhen(b),
                    statusText: bExpired ? oBundle.getText("bookingExpired") : this.formatStatusLabel(b.status),
                    canFindOthers: bExpired && !bIsHelper,
                    // A confirmed booking from last month must not look current.
                    statusState: bPast && (b.status === "confirmed" || b.status === "pending")
                        ? "None" : this.formatBookingState(b.status),
                    canMarkCompleted: this.formatCanMarkCompleted(
                        b.status, b.customer_id, b.scheduled_date, sUserId
                    ),
                    canRespond: !bExpired && this.formatCanRespond(b.status, b.provider_id, sUserId),
                    canMessage: b.status === "confirmed" && !!PersonName.known(sName),   // not to a deleted account
                    // Not for a deleted account, and not for a review the team took down.
                    canReview:  !bIsHelper && b.status === "completed" && !!PersonName.known(sName) &&
                                !(b.my_review && b.my_review.status === "rejected"),
                    reviewText: oBundle.getText(b.my_review ? "reviewChange" : "reviewShort"),
                    canCancel:  !bPast && this.formatCanCancel(b.status, b.customer_id, sUserId)
                });
            }.bind(this));

            // Next appointment first; below that, the most recent past one first.
            var fnKey = function (b) { return String(b.scheduled_date || "9999").substring(0, 10) + " " + (b.scheduled_time || ""); };
            aFiltered.sort(function (a, b) {
                if (a.group !== b.group) { return a.group === "upcoming" ? -1 : 1; }
                var i = fnKey(a) < fnKey(b) ? -1 : (fnKey(a) > fnKey(b) ? 1 : 0);
                return a.group === "upcoming" ? i : -i;
            });

            oModel.setProperty("/filteredBookings", aFiltered);
        },

        /** Over: declined, cancelled or completed, or its start has been reached (no time set: its day is over). */
        _isBookingPast: function (oBooking) {
            if (["declined", "cancelled", "completed"].indexOf(oBooking.status) >= 0) return true;
            return Rules.hasStarted(oBooking.scheduled_date, oBooking.scheduled_time);
        },

        /** Asked for, never answered, and the time has come and gone. */
        _isBookingExpired: function (oBooking) {
            return oBooking.status === "pending" && this._isBookingPast(oBooking);
        },

        /**
         * Runs with the notification timer and when a tab is opened: a booking
         * passes its start while the app stays open. The list is only rebuilt
         * when one did.
         */
        _refreshBookingTimes: function (bForce) {
            var oModel = this.getModel("appData");
            var aAll = oModel.getProperty("/upcomingBookings") || [];
            var sPast = aAll.filter(this._isBookingPast, this).map(function (b) { return b.id; }).join();
            if (!bForce && sPast === this._sPastBookings) { return; }
            this._sPastBookings = sPast;
            this._applyBookingFilter();
            oModel.setProperty("/home/nextBooking", this._nextBooking(aAll,
                oModel.getProperty("/user/id") || localStorage.getItem("helpado_user_id")));
        },

        /** "Message" on a confirmed booking: the chat with the other party. */
        onMessageBooking: function (oEvent) {
            var oBooking = oEvent.getSource().getBindingContext("appData").getObject();
            var sUserId = String(this.getModel("appData").getProperty("/user/id") || localStorage.getItem("helpado_user_id") || "");
            this._openChatWith(String(oBooking.provider_id) === sUserId ? oBooking.customer_id : oBooking.provider_id,
                oBooking.counterpartName);
        },

        /** From an expired request to the helpers of the same category. */
        onFindOtherHelpers: function (oEvent) {
            var oCtx = oEvent.getSource().getBindingContext("appData");
            var sCategory = String(oCtx && oCtx.getProperty("service") || "").split(",")[0].trim();
            var oSvc = (this.getModel("appData").getProperty("/services") || [])
                .filter(function (s) { return s.name === sCategory; })[0];
            this._navigateToResults(oSvc || { name: "" });
        },

        /** "Heute, 17:19" / "Mi., 30. Sept., 17:19"; the year only when it is not this year. */
        _formatBookingWhen: function (oBooking) {
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            var dDay = oBooking.scheduled_date ? this._parseBookingDay(oBooking.scheduled_date) : null;
            if (!dDay) { return oBundle.getText("bookingNoDate"); }
            var dToday = this._parseBookingDay(Rules.berlinNow().day);
            var iDays = Math.round((dDay - dToday) / 86400000);   // rounded: a clock change makes a day 23 or 25 hours
            var sDay = iDays === 0 ? oBundle.getText("msgToday")
                     : iDays === 1 ? oBundle.getText("taskDueTomorrow")
                     : DateFormat.getDateInstance({ format: dDay.getFullYear() === dToday.getFullYear() ? "MMMEd" : "yMMMEd" }).format(dDay);
            return oBooking.scheduled_time ? sDay + ", " + String(oBooking.scheduled_time).replace(/^(\d\d:\d\d):\d\d$/, "$1") : sDay;
        },

        groupBookings: function (oContext) {
            var sGroup = oContext.getProperty("group");
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            return { key: sGroup, text: oBundle.getText(sGroup === "past" ? "bookingsPast" : "bookingsUpcoming") };
        },

        bookingGroupHeader: function (oGroup) {
            return new GroupHeaderListItem({ title: oGroup.text, upperCase: false }).addStyleClass("hhGroupHeader");
        },

        /** Keeps the order _applyBookingFilter made; UI5 only groups through a sorter. */
        compareBookingGroups: function () { return 0; },

        _loadSchedule: function() {
            var oModel   = this.getModel("appData");
            var sUserId  = oModel.getProperty("/user/id") || localStorage.getItem("helpado_user_id");
            if (!sUserId) return Promise.resolve();

            return fetch(API_BASE + "/api/bookings/user/" + encodeURIComponent(sUserId))
                .then(function(r) { return r.json(); })
                .then(function(oData) {
                    if (oData.success) {
                        oModel.setProperty("/upcomingBookings", oData.bookings);
                        oModel.setProperty("/bookingCount", oData.newCount || 0);
                        this._refreshBookingTimes(true);
                    }
                }.bind(this))
                .catch(function() { /* keep empty */ });
        },

        /** The calendar was opened: get what changed since, then count it as seen (in this order). */
        _openSchedule: function() {
            this._refreshBookingTimes();
            this._loadSchedule().then(this._markBookingsSeen.bind(this));
        },

        /** The first booking still ahead, as the home screen shows it; null without one. */
        _nextBooking: function(aBookings, sUserId) {
            var fnKey = function (b) { return String(b.scheduled_date).substring(0, 10) + " " + (b.scheduled_time || ""); };
            var b = (aBookings || []).filter(function (o) { return o.scheduled_date && !this._isBookingPast(o); }, this)
                .sort(function (x, y) { return fnKey(x) < fnKey(y) ? -1 : 1; })[0];
            if (!b) { return null; }
            var bIsHelper = String(b.provider_id) === String(sUserId);
            var sName = bIsHelper ? b.customer_name : b.provider_name;
            return {
                when: this._formatBookingWhen(b),
                who: [PersonName.label(sName, this.getOwnerComponent().getModel("i18n").getResourceBundle()), this.formatServiceList(b.service), this.formatStatusLabel(b.status)].filter(Boolean).join(" \u00b7 "),
                avatar: (bIsHelper ? b.customer_avatar : b.provider_avatar) || "",
                initials: PersonName.initials(sName)
            };
        },

        onShowAllBookings: function() {
            this.getModel("appData").setProperty("/bookingStatusFilter", "all");
            this._applyBookingFilter();
        },

        onOpenNextBooking: function() {
            var oModel = this.getModel("appData");
            oModel.setProperty("/bookingStatusFilter", "all");
            this._applyBookingFilter();
            oModel.setProperty("/currentTab", "mySchedule");
            this._openSchedule();
        },

        _markBookingsSeen: function() {
            var oModel  = this.getModel("appData");
            var sUserId = oModel.getProperty("/user/id") || localStorage.getItem("helpado_user_id");
            if (!sUserId) return;
            fetch(API_BASE + "/api/bookings/user/" + encodeURIComponent(sUserId) + "/mark-seen", { method: "PUT" })
                .then(function() {
                    oModel.setProperty("/bookingCount", 0);
                })
                .catch(function() { /* silent */ });
        },

        /**
         * Calendar day of a booking as a LOCAL midnight Date, whatever the API
         * wrapped around it ("2026-09-14", "2026-09-14T00:00:00.000Z", ...).
         * Returns null when it cannot be read.
         */
        _parseBookingDay: function (sDate) {
            var aParts = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(sDate));
            var d = aParts ? new Date(+aParts[1], +aParts[2] - 1, +aParts[3]) : new Date(sDate);
            return isNaN(d.getTime()) ? null : d;
        },

        formatBookingDate: function(sDate) {
            if (!sDate) { return ""; }
            try {
                // Was pinned to "en-US", so a German or Turkish user still saw
                // "Aug 1, 2026". DateFormat follows the app's configured locale.
                var d = this._parseBookingDay(sDate);
                if (!d) { return sDate; }
                return DateFormat.getDateInstance({ style: "medium" }).format(d);
            } catch (e) { return sDate; }
        },

        formatBookingState: function(sStatus) {
            switch (sStatus) {
                case "confirmed":  return "Success";
                case "declined":   return "Error";
                case "cancelled":  return "Error";
                case "completed":  return "None";
                default:           return "Warning"; // pending
            }
        }

    };
});
