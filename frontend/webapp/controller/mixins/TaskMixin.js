sap.ui.define([
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/m/Popover",
    "sap/m/List",
    "sap/m/StandardListItem",
    "sap/m/CustomListItem",
    "sap/m/HBox",
    "sap/m/Text",
    "sap/m/Image",
    "sap/ui/core/Icon",
    "helphub/config",
    "sap/ui/core/format/DateFormat",
    "helphub/model/RelativeTime",
    "helphub/model/ServiceConstants",
    "sap/ui/core/format/NumberFormat",
    "sap/ui/core/Locale",
    "helphub/model/PersonName",
    "sap/m/GroupHeaderListItem",
    "sap/ui/model/Sorter",
    "helphub/model/ApiError"
], function (MessageToast, MessageBox, Popover, List, StandardListItem, CustomListItem,
            HBox, Text, Image, Icon, Config, DateFormat, RelativeTime, ServiceConstants, NumberFormat, Locale, PersonName, GroupHeaderListItem, Sorter, ApiError) {
    "use strict";

    var API_BASE = Config.API_BASE;

    return {

        _loadTasksFeed: function() {
            var oModel    = this.getModel("appData");
            var sSearch   = oModel.getProperty("/taskSearchQuery") || "";
            var sCategory = oModel.getProperty("/taskCategoryFilter") || "";
            var sUrl = API_BASE + "/api/tasks?status=open";
            if (sCategory) { sUrl += "&category=" + encodeURIComponent(sCategory); }
            if (sSearch)   { sUrl += "&search="   + encodeURIComponent(sSearch); }

            fetch(sUrl)
                .then(function(r) { return r.json(); })
                .then(function(oData) {
                    if (oData.success) {
                        oModel.setProperty("/_allTasksFeed", oData.tasks);
                        this._updateTaskMarkers(oData.tasks);
                        this._applyTaskFilters();
                        if (!sSearch && !sCategory) {
                            // Not while searching: the number in the menu counts all open tasks.
                            oModel.setProperty("/openTaskCount", this._tasksToBrowse(oData.tasks).length);
                            this._refreshHomeTasks(oData.tasks);
                        }
                    }
                }.bind(this))
                .catch(function() { /* silent */ });
        },

        /**
         * Up to three open tasks of other people for the home screen, never overdue
         * ones. "Near you" only when the position is known: then within 50 km, nearest
         * first. Otherwise just the newest.
         */
        _refreshHomeTasks: function(aTasks) {
            var oModel = this.getModel("appData");
            if (aTasks) { this._aHomeTasks = aTasks; }
            var sUserId = String(oModel.getProperty("/user/id") || localStorage.getItem("helpado_user_id") || "");
            var oLoc = oModel.getProperty("/user/location");
            var aOpen = (this._aHomeTasks || []).filter(function(t) {
                return t.status === "open" && String(t.poster_id) !== sUserId && !this._isTaskOverdue(t.task_date, t.status);
            }, this).map(function(t) {
                var bPlaced = !!oLoc && t.lat != null && t.lng != null;
                return Object.assign({}, t, {
                    km: bPlaced ? this._calculateDistanceKm(oLoc, { lat: t.lat, lng: t.lng }) : null,
                    facts: [this.formatServiceList(t.category), bPlaced ? this.formatDistance(t) : t.location, this.formatTaskWhen(t.task_date, t.status)].filter(Boolean).join(" \u00b7 ")
                });
            }, this);
            if (oLoc) {
                aOpen = aOpen.filter(function(t) { return t.km !== null && t.km <= 50; }).sort(function(a, b) { return a.km - b.km; });
            } else {
                aOpen.sort(function(a, b) { return new Date(b.created_at || 0) - new Date(a.created_at || 0); });
            }
            oModel.setProperty("/home/tasksTitle", this._taskText(oLoc ? "homeTasksNear" : "homeTasksNew"));
            oModel.setProperty("/home/tasks", aOpen.slice(0, 3));
        },

        onOpenAllTasks: function() {
            var oModel = this.getModel("appData");
            oModel.setProperty("/taskViewMode", "browse");
            oModel.setProperty("/currentTab", "tasks");
            this._loadTasksFeed();
        },

        _loadMyTasks: function() {
            var oModel  = this.getModel("appData");
            var sUserId = oModel.getProperty("/user/id") || localStorage.getItem("helpado_user_id");
            if (!sUserId) return;

            // My own tasks and the ones I was picked for. The second list used to be
            // missing: a task left the feed once it was assigned and was gone for its helper.
            var fnLoad = function(sQuery) {
                return fetch(API_BASE + "/api/tasks?" + sQuery).then(function(r) { return r.json(); });
            };
            Promise.all([fnLoad("poster_id=" + encodeURIComponent(sUserId)), fnLoad("assigned=me")])
                .then(function(aData) {
                    if (!aData[0].success || !aData[1].success) { return; }
                    var aHelping = aData[1].tasks.filter(function(t) { return String(t.assigned_provider_id) === String(sUserId); });
                    var fnMark = function(bHelping) {
                        return function(t) { return Object.assign({}, t, { helping: bHelping }); };
                    };
                    oModel.setProperty("/myTasks", this._sortTasks(aData[0].tasks.map(fnMark(false)).concat(aHelping.map(fnMark(true)))));
                    this._groupMyTasks(aHelping.length > 0);
                }.bind(this))
                .catch(function() { /* silent */ });
        },

        /** Two groups in "My tasks", but only when I am helping somebody: one group needs no heading. */
        _groupMyTasks: function(bHelping) {
            var oBinding = this.byId("myTasksList").getBinding("items");
            if (!oBinding) { return; }
            oBinding.sort(!bHelping ? [] : new Sorter("helping", true, function(oContext) {
                var b = !!oContext.getProperty("helping");
                return { key: String(b), text: this._taskText(b ? "taskGroupHelping" : "taskGroupOwn") };
            }.bind(this)));
        },

        myTasksGroupHeader: function(oGroup) {
            return new GroupHeaderListItem({ title: oGroup.text, upperCase: false }).addStyleClass("hhGroupHeader");
        },

        onToggleTaskView: function(oEvent) {
            var sMode  = oEvent.getSource().data("mode");
            var oModel = this.getModel("appData");
            // Both lists share one scroll area: each keeps its own place in it.
            var oScroll = this.byId("tasksScroll"), oArea = oScroll && oScroll.getDomRef();
            if (oArea && oModel.getProperty("/taskViewMode") !== sMode) {
                var iTop = (this._mTaskScroll || {})[sMode] || 0;
                this._mTaskScroll = {};
                this._mTaskScroll[oModel.getProperty("/taskViewMode")] = oArea.scrollTop;
                setTimeout(function () { oScroll.scrollTo(0, iTop, 0); }, 0);
            }
            oModel.setProperty("/taskViewMode", sMode);
            if (sMode === "mine") {
                this._loadMyTasks();
            } else {
                this._loadTasksFeed();
            }
        },

        onTaskSearch: function(oEvent) {
            var sQuery = oEvent.getParameter("query") || oEvent.getParameter("newValue") || "";
            this.getModel("appData").setProperty("/taskSearchQuery", sQuery.trim());
            clearTimeout(this._taskSearchTimer);
            var that = this;
            this._taskSearchTimer = setTimeout(function() { that._loadTasksFeed(); }, 300);
        },

        /**
         * What Browse may show: nothing whose day is over, and nothing further away
         * than the chosen distance. The distance is worked out here and not on the
         * server, because a GPS position never leaves the device. Without a position,
         * or for a task without one, there is nothing to compare, so it stays.
         */
        _tasksToBrowse: function(aTasks, iKm) {
            var oModel = this.getModel("appData"), oLoc = oModel.getProperty("/user/location");
            if (iKm === undefined) { iKm = oModel.getProperty("/taskDistance"); }
            return (aTasks || []).filter(function(t) {
                if (this._isTaskOverdue(t.task_date, t.status)) { return false; }
                return !iKm || !oLoc || t.lat == null || t.lng == null ||
                    this._calculateDistanceKm(oLoc, { lat: t.lat, lng: t.lng }) <= iKm;
            }, this);
        },

        formatTaskDistance: function(iKm) {
            return (iKm ? this._taskText("taskWithinKm", [iKm]) : this._taskText("taskAnyDistance")) + " \u25be";
        },

        onTaskDistanceMenu: function(oEvent) {
            this._openMenu(oEvent.getSource(), { id: "taskDistance", actions: [10, 25, 50, 100, 0].map(function(iKm) {
                return {
                    id: "km" + iKm,
                    text: iKm ? this._taskText("taskWithinKm", [iKm]) : this._taskText("taskAnyDistance"),
                    icon: iKm === this.getModel("appData").getProperty("/taskDistance") ? "sap-icon://accept" : "sap-icon://map",
                    press: this._setTaskDistance.bind(this, iKm)
                };
            }, this) });
        },

        onShowFarTasks: function() { this._setTaskDistance(0); },

        _setTaskDistance: function(iKm) {
            this.getModel("appData").setProperty("/taskDistance", iKm);
            this._applyTaskFilters();
        },

        onClearTaskSearch: function() {
            var oModel = this.getModel("appData");
            clearTimeout(this._taskSearchTimer);
            this.byId("taskSearch").setValue("");
            oModel.setProperty("/taskSearchQuery", "");
            oModel.setProperty("/taskCategoryFilter", "");
            this._loadTasksFeed();
        },

        onTaskCategoryFilter: function(oEvent) {
            var sCat = oEvent.getSource().data("cat");
            this.getModel("appData").setProperty("/taskCategoryFilter", sCat);
            this._loadTasksFeed();
        },

        onTaskCategoryMore: function(oEvent) {
            var oModel   = this.getModel("appData");
            var oBundle  = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            var that     = this;
            var sCurrent = oModel.getProperty("/taskCategoryFilter") || "";

            var aServices = oModel.getProperty("/services") || [];
            var aCategories = [
                { label: oBundle.getText("serviceAllTasks"), value: "", icon: "sap-icon://filter" }
            ].concat(aServices.map(function(svc) {
                return { label: svc.label, value: svc.name, icon: svc.display || svc.icon };
            }));

            var oList = new List({
                mode: "SingleSelectMaster",
                showSeparators: "None",
                // In SingleSelectMaster the item "press" event doesn't fire on tap
                // (selection consumes it), so the filter did nothing. Use the list's
                // selectionChange and read the category from the item's custom data.
                selectionChange: function(oEvt) {
                    var oItem = oEvt.getParameter("listItem");
                    oModel.setProperty("/taskCategoryFilter", oItem.data("cat"));
                    that._loadTasksFeed();
                    oPopover.close();
                },
                // Built from standard controls rather than StandardListItem.
                // StandardListItem treats an <img> as a thumbnail — 48x48 in an
                // 80px row against 44x44 in a 44px row for a glyph — and the
                // only way to reconcile that was overriding SAP's CSS. An Image
                // and an Icon both take a plain size property, so the row is
                // consistent using nothing but the controls' own API.
                items: aCategories.map(function(cat) {
                    var bImage = String(cat.icon || "").indexOf("sap-icon://") !== 0;
                    // Both graphic types get the SAME box width so every label starts
                    // on one vertical line. They resolve rem differently on device
                    // (a font glyph scales with the system font, an <img> does not),
                    // so the shared value is the one that matters, not the unit.
                    var oGraphic = bImage
                        ? new Image({ src: cat.icon, width: "1.75rem", height: "1.25rem",
                                      densityAware: false, decorative: true })
                        // The custom SVGs are drawn in the brand green; a glyph left in
                        // the text colour made the list read as two icon sets. The
                        // colour lives in .hhCatMenuIcon with the other pickers.
                        : new Icon({ src: cat.icon, size: "1.25rem", width: "1.75rem" })
                              .addStyleClass("hhCatMenuIcon");
                    oGraphic.addStyleClass("sapUiTinyMarginEnd");

                    var oLI = new CustomListItem({
                        selected: cat.value === sCurrent,
                        content: [
                            new HBox({
                                alignItems: "Center",
                                items: [oGraphic, new Text({ text: cat.label })]
                            }).addStyleClass("sapUiSmallMarginBegin sapUiTinyMarginTopBottom")
                        ]
                    });
                    oLI.data("cat", cat.value);
                    return oLI;
                })
            });

            var oPopover = new Popover({
                title:        oBundle.getText("taskFilterByCategory"),
                placement:    "Bottom",
                contentWidth: "220px",
                content:      [oList],
                afterClose:   function() { oPopover.destroy(); }
            });
            oPopover.openBy(oEvent.getSource());
        },

        onOpenPostTask: function() {
            var oModel = this.getModel("appData");
            var oToday  = new Date(), oTomorrow = new Date();
            oToday.setHours(0, 0, 0, 0);
            oTomorrow.setHours(0, 0, 0, 0);
            oTomorrow.setDate(oTomorrow.getDate() + 1);
            var oFormat = DateFormat.getDateInstance({ pattern: "yyyy-MM-dd" }, new Locale("en"));
            oModel.setProperty("/today", oToday);   // the calendar starts here
            oModel.setProperty("/taskForm", {
                title: "", description: "", category: "", budget: "", task_date: "", location: "", checked: false,
                today: oFormat.format(oToday), tomorrow: oFormat.format(oTomorrow)
            });
            this._getPostTaskDialog().then(function(d) { d.open(); }.bind(this));
        },

        /** "Today" / "Tomorrow" under the date field; a second tap clears the date again. */
        onPickTaskDay: function(oEvent) {
            var oModel = this.getModel("appData"), oBtn = oEvent.getSource();
            oModel.setProperty("/taskForm/task_date",
                oBtn.getPressed() ? oModel.getProperty("/taskForm/" + oBtn.data("day")) : "");
        },

        _taskText: function(sKey, aArgs) {
            return this.getOwnerComponent().getModel("i18n").getResourceBundle().getText(sKey, aArgs);
        },

        /** Whole days from today to the task's date; null without a (valid) date. */
        _daysUntil: function(sDate) {
            var oDue = sDate ? this._toCalendarDate(sDate) : null;
            if (!oDue) { return null; }
            var oToday = new Date();
            oToday.setHours(0, 0, 0, 0);
            return Math.round((oDue - oToday) / 86400000);
        },

        /** Only a task that still waits to be done can be overdue. */
        _isTaskOverdue: function(sDate, sStatus) {
            var iDays = this._daysUntil(sDate);
            return (sStatus === "open" || sStatus === "assigned") && iDays !== null && iDays < 0;
        },

        /** What is still ahead first, then overdue, then closed. */
        _sortTasks: function(aTasks) {
            var that = this;
            function rank(t) {
                if (t.status !== "open" && t.status !== "assigned") { return 2; }
                return that._isTaskOverdue(t.task_date, t.status) ? 1 : 0;
            }
            return (aTasks || []).slice().sort(function(a, b) { return rank(a) - rank(b); });
        },

        formatTaskIcon: function(sCategory) {
            var oSvc = ServiceConstants.find(function(o) { return o.name === sCategory; }) ||
                       ServiceConstants.find(function(o) { return o.name === "Other"; });
            return oSvc.img ? sap.ui.require.toUrl("helphub/" + oSvc.img) : oSvc.icon;
        },

        /** "Cleaning · Berlin Mitte" */
        formatTaskPlace: function(sCategory, sLocation) {
            return [this.formatServiceList(sCategory), sLocation].filter(Boolean).join(" \u00b7 ");
        },

        /** "Max Weber · 3 h ago"; for a task of my own "3 h ago · 2 applicants". */
        formatTaskByline: function(sName, sCreatedAt, iApplicants, sMode, bHelping) {
            var sTime = this.formatPostedTime(sCreatedAt);
            return (sMode === "mine" && !bHelping ? [sTime, this.formatApplicantCount(iApplicants)] : [this.formatPersonName(sName), sTime]).filter(Boolean).join(" \u00b7 ");
        },

        formatTaskWhen: function(sDate, sStatus) {
            if (!sDate) { return this._taskText("taskFlexible"); }
            var iDays = this._daysUntil(sDate);
            if (iDays !== null && iDays < 0 && !this._isTaskOverdue(sDate, sStatus)) {
                return DateFormat.getDateInstance({ style: "medium" }).format(this._toCalendarDate(sDate));
            }
            return this.formatTaskDue(sDate);
        },

        formatTaskWhenState: function(sDate, sStatus) {
            return this._isTaskOverdue(sDate, sStatus) ? "Error" : "None";
        },

        formatTaskRating: function(fRating) {
            return NumberFormat.getFloatInstance({ minFractionDigits: 1, maxFractionDigits: 1 }).format(fRating);
        },

        // ── Inline label formatters ──────────────────────────────────────────
        // These strings used to sit as English literals inside {= } expression
        // bindings in the views ('Open budget', 'Flexible', 'OPEN', 'Posted by '
        // + name). Literals inside an expression are invisible to a grep for
        // hardcoded text and to the i18n coverage test, which is how they
        // survived the sweep. Concatenating a name is also wrong in any language
        // whose word order differs, so it goes through a {0} placeholder.
        formatTaskStatusLabel: function (sStatus) {
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            if (sStatus === "open")     { return oBundle.getText("taskStatusOpen"); }
            if (sStatus === "assigned") { return oBundle.getText("taskStatusAssigned"); }
            return oBundle.getText("taskStatusClosed");
        },

        formatTaskBudget: function (vBudget) {
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            return vBudget ? this.formatCurrency(vBudget) : oBundle.getText("taskOpenBudget");
        },

        /**
         * A stored task date is a calendar day, serialised as midnight UTC
         * ("2026-08-01T00:00:00.000Z"). Building it from the Y-M-D parts rather
         * than `new Date(iso)` keeps that day intact — parsing the full string
         * gives a UTC instant, which renders as the PREVIOUS day for anyone west
         * of Greenwich.
         */
        _toCalendarDate: function (vDate) {
            if (vDate instanceof Date) { return isNaN(vDate.getTime()) ? null : vDate; }
            var aParts = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(vDate));
            if (aParts) { return new Date(+aParts[1], +aParts[2] - 1, +aParts[3]); }
            var oDate = new Date(vDate);
            return isNaN(oDate.getTime()) ? null : oDate;
        },

        formatTaskDate: function (sDate) {
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            if (!sDate) { return oBundle.getText("taskFlexible"); }
            // This used to return sDate untouched, so the task detail dialog
            // printed the raw ISO string at the user.
            var oDate = this._toCalendarDate(sDate);
            if (!oDate) { return sDate; }
            return DateFormat.getDateInstance({ style: "long" }).format(oDate);
        },

        formatTaskLocation: function (sLocation) {
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            return sLocation || oBundle.getText("taskNotSpecified");
        },

        formatPersonName: function (sName) {
            return PersonName.label(sName, this.getOwnerComponent().getModel("i18n").getResourceBundle());
        },

        formatPostedBy: function (sName) {
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            return oBundle.getText("taskPostedBy", [this.formatPersonName(sName)]);
        },

        formatTaskCategoryFilter: function (sCategory) {
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            // The ✕ signals "tap to clear" and stays out of the bundle so
            // translators cannot lose it.
            return sCategory
                ? oBundle.getText("taskFilterCategoryPrefix", [this.formatServiceList(sCategory)]) + " \u2715"
                : oBundle.getText("taskFilterCategory");
        },

        onConfirmPostTask: function() {
            var oModel  = this.getModel("appData");
            var oForm   = oModel.getProperty("/taskForm");
            var sUserId = oModel.getProperty("/user/id") || localStorage.getItem("helpado_user_id");

            // Every missing field turns red at once; the first one gets the focus, which shows its message.
            oModel.setProperty("/taskForm/checked", true);
            if (!(oForm.title || "").trim()) { this._focusField("taskTitle"); return; }
            if (!oForm.category) { this._focusField("taskCategorySelect"); return; }
            if (!sUserId) { MessageToast.show(this._taskText("errLoginFirst")); return; }

            var that     = this;
            // The app promises that a GPS position never leaves the device, so
            // only the place of the saved address goes with a task.
            var oTaskLoc = oModel.getProperty("/user/locationSource") === "profile"
                ? oModel.getProperty("/user/location") : null;
            fetch(API_BASE + "/api/tasks", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    poster_id:   sUserId,
                    title:       oForm.title.trim(),
                    description: oForm.description,
                    category:    oForm.category,
                    budget:      oForm.budget ? parseFloat(oForm.budget) : null,
                    task_date:   oForm.task_date || null,
                    location:    oForm.location,
                    lat:         oTaskLoc ? oTaskLoc.lat : null,
                    lng:         oTaskLoc ? oTaskLoc.lng : null
                })
            })
            .then(function(r) { return r.json(); })
            .then(function(oData) {
                if (oData.success) {
                    that._getPostTaskDialog().then(function(d) { d.close(); });
                    MessageToast.show(that._taskText("taskPosted"));
                    that._loadTasksFeed();
                    that._loadMyTasks();
                } else {
                    MessageToast.show(ApiError.text(that.getOwnerComponent().getModel("i18n").getResourceBundle(), oData, "errFailed"));
                }
            })
            .catch(function() { MessageToast.show(that._taskText("errNoServer")); });
        },

        /** Something typed or chosen? Then closing asks first; the category alone is set by "post a task instead". */
        _isTaskFormFilled: function() {
            var oForm = this.getModel("appData").getProperty("/taskForm") || {};
            return ["title", "description", "budget", "task_date", "location"].some(function(k) {
                return String(oForm[k] || "").trim() !== "";
            });
        },

        _leavePostTask: function(fnClose) {
            if (!this._isTaskFormFilled()) { fnClose(); return; }
            this._confirmSheet({
                id: "discardTask",
                title: this._taskText("discardTitle"), text: this._taskText("discardTaskText"),
                confirmText: this._taskText("discardYes"), cancelText: this._taskText("discardNo"),
                onConfirm: fnClose
            });
        },

        onCancelPostTask: function() { this._leavePostTask(this.onClosePostTask.bind(this)); },

        /** Escape key, and the back key of Android (Component.js). */
        onPostTaskEscape: function(oPromise) {
            oPromise.reject();
            this.onCancelPostTask();
        },

        onClosePostTask: function() {
            this._getPostTaskDialog().then(function(d) { d.close(); }.bind(this));
        },

        onTaskPress: function(oEvent) {
            var oCtx = oEvent.getSource().getBindingContext("appData");
            if (!oCtx) return;
            var oTask  = oCtx.getObject();
            var oModel = this.getModel("appData");
            oModel.setProperty("/selectedTask", oTask);
            oModel.setProperty("/taskApplications", []);
            oModel.setProperty("/taskApplied", false);

            var that = this;
            this._loadTaskDetail(oTask.id).then(function() {
                that._getTaskDetailDialog().then(function(d) { d.open(); });
            });
        },

        /** The task as it is now. Of somebody else's task the server only sends my own application. */
        _loadTaskDetail: function(sTaskId) {
            var oModel = this.getModel("appData"), sMe = String(oModel.getProperty("/user/id") || "");
            return fetch(API_BASE + "/api/tasks/" + encodeURIComponent(sTaskId))
                .then(function(r) { return r.json(); })
                .then(function(oData) {
                    if (!oData.success) { return; }
                    var aApplications = oData.applications || [];
                    oModel.setProperty("/selectedTask", oData.task);
                    oModel.setProperty("/taskApplications", aApplications);
                    oModel.setProperty("/taskApplied", aApplications.some(function(a) { return String(a.provider_id) === sMe; }));
                })
                .catch(function() { /* show what the list knew */ });
        },

        onApplyToTask: function() {
            var oModel  = this.getModel("appData");
            var sTaskId = oModel.getProperty("/selectedTask/id");
            var sUserId = oModel.getProperty("/user/id") || localStorage.getItem("helpado_user_id");

            if (!sUserId) { MessageToast.show(this._taskText("errLoginFirst")); return; }

            var that = this;
            fetch(API_BASE + "/api/tasks/" + encodeURIComponent(sTaskId) + "/apply", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ provider_id: sUserId })
            })
            .then(function(r) { return r.json(); })
            .then(function(oData) {
                if (oData.success) {
                    MessageToast.show(that._taskText("taskApplied"));
                    that._getTaskDetailDialog().then(function(d) { d.close(); });
                    that._loadTasksFeed();
                } else {
                    MessageToast.show(that._bookingProblem(oData.code) || that._taskText("errFailed"));
                    that._loadTaskDetail(sTaskId);   // the buttons follow what the task is now
                    that._loadTasksFeed();
                }
            })
            .catch(function() { MessageToast.show(that._taskText("errNoServer")); });
        },

        onAssignProvider: function(oEvent) {
            var oCtx = oEvent.getSource().getBindingContext("appData");
            if (!oCtx) return;
            var sProviderId = oCtx.getObject().provider_id;
            var oModel      = this.getModel("appData");
            var sTaskId     = oModel.getProperty("/selectedTask/id");

            var that = this;
            fetch(API_BASE + "/api/tasks/" + encodeURIComponent(sTaskId) + "/assign", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ provider_id: sProviderId })
            })
            .then(function(r) { return r.json(); })
            .then(function(oData) {
                if (oData.success) {
                    MessageToast.show(that._taskText("taskAssigned"));
                    that._getTaskDetailDialog().then(function(d) { d.close(); });
                    that._loadTasksFeed();
                    that._loadMyTasks();
                }
            })
            .catch(function() { MessageToast.show(that._taskText("taskAssignFailed")); });
        },

        onCompleteTask: function() {
            var oModel  = this.getModel("appData");
            var sTaskId = oModel.getProperty("/selectedTask/id");

            var that = this;
            fetch(API_BASE + "/api/tasks/" + encodeURIComponent(sTaskId) + "/status", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: "completed" })
            })
            .then(function(r) { return r.json(); })
            .then(function(oData) {
                if (oData.success) {
                    MessageToast.show(that._taskText("taskCompleted"));
                    that._getTaskDetailDialog().then(function(d) { d.close(); });
                    that._loadTasksFeed();
                    that._loadMyTasks();
                }
            })
            .catch(function() { MessageToast.show(that._taskText("taskUpdateFailed")); });
        },

        /** "Change date" in the details of my own task: opens the calendar at the button. */
        onChangeTaskDate: function(oEvent) {
            var oPicker = this.byId("taskNewDate"), oTask = this.getModel("appData").getProperty("/selectedTask");
            var oToday = new Date(), oOld = oTask.task_date ? this._toCalendarDate(oTask.task_date) : null;
            oToday.setHours(0, 0, 0, 0);
            oPicker.setMinDate(oToday);
            oPicker.setDateValue(oOld && oOld >= oToday ? oOld : null);
            oPicker.openBy(oEvent.getSource().getDomRef());
        },

        onTaskDatePicked: function(oEvent) {
            var sDay = oEvent.getParameter("value"), oModel = this.getModel("appData"), that = this;
            var oTask = oModel.getProperty("/selectedTask");
            if (!sDay || !oEvent.getParameter("valid")) { return; }
            fetch(API_BASE + "/api/tasks/" + encodeURIComponent(oTask.id) + "/date", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ task_date: sDay })
            })
            .then(function(r) { return r.json(); })
            .then(function(oData) {
                if (!oData.success) {
                    MessageToast.show(that._bookingProblem(oData.code) || that._taskText("taskUpdateFailed"));
                    return;
                }
                // Another task may have been opened in the meantime.
                if (oModel.getProperty("/selectedTask/id") === oTask.id) { oModel.setProperty("/selectedTask/task_date", sDay); }
                MessageToast.show(that._taskText("taskDateChanged", [that.formatTaskDate(sDay)]));
                that._loadTasksFeed();
                that._loadMyTasks();
            })
            .catch(function() { MessageToast.show(that._taskText("taskUpdateFailed")); });
        },

        onDeleteTask: function() {
            var oModel  = this.getModel("appData");
            // Was missing: onDeleteTask referenced oBundle without declaring it, so
            // tapping Delete threw a ReferenceError before the confirm even opened.
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            var sTaskId = oModel.getProperty("/selectedTask/id");
            var sUserId = oModel.getProperty("/user/id") || localStorage.getItem("helpado_user_id");
            var sTitle  = oModel.getProperty("/selectedTask/title") || "";

            if (!sUserId) { MessageToast.show(oBundle.getText("errLoginFirst")); return; }

            var that = this;
            this._confirmSheet({
                id: "deleteTaskConfirm",
                title: oBundle.getText("taskDeleteTitle"),
                text: oBundle.getText("taskDeleteConfirm", [sTitle]),
                confirmText: oBundle.getText("delete"),
                cancelText: oBundle.getText("cancel"),
                onConfirm: function() {
                    fetch(API_BASE + "/api/tasks/" + encodeURIComponent(sTaskId), {
                        method: "DELETE",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ user_id: sUserId })
                    })
                    .then(function(r) { return r.json(); })
                    .then(function(oData) {
                        // `this` is not the controller inside a plain .then; the old code
                        // called this.getOwnerComponent() here and threw AFTER the server
                        // had deleted the task, so the dialog stayed open and the lists
                        // kept the task.
                        if (oData.success) {
                            MessageToast.show(oBundle.getText("taskDeleted"));
                            that._getTaskDetailDialog().then(function(d) { if (d.isOpen()) { d.close(); } });
                            that._loadTasksFeed();
                            that._loadMyTasks();
                        } else {
                            MessageToast.show(ApiError.text(oBundle, oData, "taskDeleteFailed"));
                        }
                    })
                    .catch(function() { MessageToast.show(oBundle.getText("errNoServer")); });
                }
            });
        },

        /** Trash icon on a card in "My tasks": same confirm + DELETE as the detail dialog. */
        onDeleteTaskFromList: function(oEvent) {
            var oCtx = oEvent.getSource().getBindingContext("appData");
            if (!oCtx) return;
            this.getModel("appData").setProperty("/selectedTask", oCtx.getObject());
            this.onDeleteTask();
        },

        formatApplicantCount: function(iCount) {
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            return oBundle.getText(Number(iCount) === 1 ? "applicantOne" : "applicantMany", [Number(iCount) || 0]);
        },

        onCloseTaskDetail: function() {
            this._getTaskDetailDialog().then(function(d) { d.close(); }.bind(this));
        },

        onMessageTaskPoster: function() {
            var oModel      = this.getModel("appData");
            var sUserId     = oModel.getProperty("/user/id") || localStorage.getItem("helpado_user_id");
            var sPosterId   = oModel.getProperty("/selectedTask/poster_id");
            var sPosterName = this.formatPersonName(oModel.getProperty("/selectedTask/poster_name"));

            if (!sUserId) { MessageToast.show(this._taskText("errLoginFirst")); return; }
            if (sUserId === sPosterId) { MessageToast.show(this._taskText("taskOwnTask")); return; }

            var that = this;
            this._getTaskDetailDialog().then(function(d) { d.close(); }.bind(this));
            fetch(API_BASE + "/api/conversations", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ user1_id: sUserId, user2_id: sPosterId })
            })
            .then(function(r) { return r.json(); })
            .then(function(oData) {
                if (oData.success) {
                    that._currentConvoId = oData.conversation.id;
                    that._currentConvoOtherName = sPosterName;
                    that._currentConvoOtherId = sPosterId;
                    that._openDmChatForConversation(oData.conversation.id, sPosterName);
                }
            })
            .catch(function() { MessageToast.show(that._taskText("dmStartFailed")); });
        },

        onMessageApplicant: function(oEvent) {
            var oCtx = oEvent.getSource().getBindingContext("appData");
            if (!oCtx) return;
            var oApplicant    = oCtx.getObject();
            var oModel        = this.getModel("appData");
            var sUserId       = oModel.getProperty("/user/id") || localStorage.getItem("helpado_user_id");
            var sProviderId   = oApplicant.provider_id;
            var sProviderName = this.formatPersonName(oApplicant.provider_name);

            if (!sUserId) { MessageToast.show(this._taskText("errLoginFirst")); return; }

            var that = this;
            this._getTaskDetailDialog().then(function(d) { d.close(); }.bind(this));
            fetch(API_BASE + "/api/conversations", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ user1_id: sUserId, user2_id: sProviderId })
            })
            .then(function(r) { return r.json(); })
            .then(function(oData) {
                if (oData.success) {
                    that._currentConvoId = oData.conversation.id;
                    that._currentConvoOtherName = sProviderName;
                    that._currentConvoOtherId = sProviderId;
                    that._openDmChatForConversation(oData.conversation.id, sProviderName);
                }
            })
            .catch(function() { MessageToast.show(that._taskText("dmStartFailed")); });
        },

        formatTaskState: function(sStatus) {
            switch (sStatus) {
                case "open":      return "Success";
                case "assigned":  return "Warning";
                case "completed": return "None";
                default:          return "Information";
            }
        },

        formatPostedTime: function(sCreatedAt) {
            if (!sCreatedAt) { return ""; }
            return RelativeTime.format(this.getOwnerComponent().getModel("i18n").getResourceBundle(), sCreatedAt);
        },

        formatTaskDue: function(sDate) {
            if (!sDate) { return ""; }
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            var oDue = this._toCalendarDate(sDate);
            if (!oDue) { return sDate; }

            // Compare whole days, not instants: "today" must stay today all day,
            // and the old (oDue - oNow) subtraction flipped to "Overdue" the
            // moment the clock passed midnight-relative-to-now.
            var iDiff = this._daysUntil(sDate);

            if (iDiff === 0) { return oBundle.getText("taskDueToday"); }
            if (iDiff === 1) { return oBundle.getText("taskDueTomorrow"); }
            if (iDiff < 0)   { return oBundle.getText("taskDueOverdue"); }
            if (iDiff < 7)   { return oBundle.getText("taskDueInDays", [iDiff]); }
            return DateFormat.getDateInstance({ style: "medium" }).format(oDue);
        },

        onTaskFilterMenu: function(oEvent) {
            var oModel  = this.getModel("appData");
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            var that    = this;
            sap.ui.require(["sap/m/ActionSheet", "sap/m/Button"], function(ActionSheet, Button) {
                var sBudget = oModel.getProperty("/taskBudgetFilter") || "";
                var sSort   = oModel.getProperty("/taskSort") || "newest";
                var oSheet  = new ActionSheet({
                    title: "Filter & Sort",
                    showCancelButton: true,
                    buttons: [
                        new Button({ text: oBundle.getText("taskBudgetAny"),    icon: sBudget === ""       ? "sap-icon://accept" : "sap-icon://money-bills",  type: sBudget === ""       ? "Emphasized" : "Default", press: function() { oModel.setProperty("/taskBudgetFilter", "");       that._applyTaskFilters(); oSheet.close(); } }),
                        new Button({ text: oBundle.getText("taskBudgetUnder50"),icon: sBudget === "<€50"   ? "sap-icon://accept" : "sap-icon://money-bills",  type: sBudget === "<€50"   ? "Emphasized" : "Default", press: function() { oModel.setProperty("/taskBudgetFilter", "<€50");   that._applyTaskFilters(); oSheet.close(); } }),
                        new Button({ text: oBundle.getText("taskBudget50to100"),icon: sBudget === "€50–100"? "sap-icon://accept" : "sap-icon://money-bills",  type: sBudget === "€50–100"? "Emphasized" : "Default", press: function() { oModel.setProperty("/taskBudgetFilter", "€50–100"); that._applyTaskFilters(); oSheet.close(); } }),
                        new Button({ text: oBundle.getText("taskBudgetOver100"),icon: sBudget === ">€100"  ? "sap-icon://accept" : "sap-icon://money-bills",  type: sBudget === ">€100"  ? "Emphasized" : "Default", press: function() { oModel.setProperty("/taskBudgetFilter", ">€100");   that._applyTaskFilters(); oSheet.close(); } }),
                        new Button({ text: oBundle.getText("taskSortNewest"),     icon: sSort === "newest"      ? "sap-icon://accept" : "sap-icon://sort-descending", type: sSort === "newest"      ? "Emphasized" : "Default", press: function() { oModel.setProperty("/taskSort", "newest");      that._applyTaskFilters(); oSheet.close(); } }),
                        new Button({ text: oBundle.getText("taskSortHighestPay"), icon: sSort === "budget_high" ? "sap-icon://accept" : "sap-icon://high-priority",   type: sSort === "budget_high" ? "Emphasized" : "Default", press: function() { oModel.setProperty("/taskSort", "budget_high"); that._applyTaskFilters(); oSheet.close(); } }),
                        new Button({ text: oBundle.getText("taskSortLowestPay"),  icon: sSort === "budget_low"  ? "sap-icon://accept" : "sap-icon://down",             type: sSort === "budget_low"  ? "Emphasized" : "Default", press: function() { oModel.setProperty("/taskSort", "budget_low");  that._applyTaskFilters(); oSheet.close(); } })
                    ]
                });
                oSheet.openBy(oEvent.getSource());
            });
        },

        onTaskBudgetMenu: function(oEvent) {
            var oModel  = this.getModel("appData");
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            var that    = this;
            sap.ui.require(["sap/m/ActionSheet", "sap/m/Button"], function(ActionSheet, Button) {
                var sBudget = oModel.getProperty("/taskBudgetFilter") || "";
                var oSheet = new ActionSheet({
                    title: oBundle.getText("taskBudgetAny"),
                    showCancelButton: true,
                    buttons: [
                        new Button({ text: oBundle.getText("taskBudgetAny"),     icon: "sap-icon://money-bills", press: function() { oModel.setProperty("/taskBudgetFilter", "");       that._applyTaskFilters(); oSheet.close(); } }),
                        new Button({ text: oBundle.getText("taskBudgetUnder50"), icon: "sap-icon://money-bills", press: function() { oModel.setProperty("/taskBudgetFilter", "<€50");   that._applyTaskFilters(); oSheet.close(); } }),
                        new Button({ text: oBundle.getText("taskBudget50to100"), icon: "sap-icon://money-bills", press: function() { oModel.setProperty("/taskBudgetFilter", "€50–100"); that._applyTaskFilters(); oSheet.close(); } }),
                        new Button({ text: oBundle.getText("taskBudgetOver100"), icon: "sap-icon://money-bills", press: function() { oModel.setProperty("/taskBudgetFilter", ">€100");   that._applyTaskFilters(); oSheet.close(); } })
                    ]
                });
                oSheet.openBy(oEvent.getSource());
            });
        },

        onTaskSortMenu: function(oEvent) {
            var oModel  = this.getModel("appData");
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            var that    = this;
            sap.ui.require(["sap/m/ActionSheet", "sap/m/Button"], function(ActionSheet, Button) {
                var oSheet = new ActionSheet({
                    title: "Sort Tasks",
                    showCancelButton: true,
                    buttons: [
                        new Button({ text: oBundle.getText("taskSortNewest"),     icon: "sap-icon://sort-descending", press: function() { oModel.setProperty("/taskSort", "newest");      that._applyTaskFilters(); oSheet.close(); } }),
                        new Button({ text: oBundle.getText("taskSortHighestPay"), icon: "sap-icon://high-priority",   press: function() { oModel.setProperty("/taskSort", "budget_high"); that._applyTaskFilters(); oSheet.close(); } }),
                        new Button({ text: oBundle.getText("taskSortLowestPay"),  icon: "sap-icon://down",            press: function() { oModel.setProperty("/taskSort", "budget_low");  that._applyTaskFilters(); oSheet.close(); } })
                    ]
                });
                oSheet.openBy(oEvent.getSource());
            });
        },

        _applyTaskFilters: function() {
            var oModel  = this.getModel("appData");
            var sBudget = oModel.getProperty("/taskBudgetFilter") || "";
            var sSort   = oModel.getProperty("/taskSort") || "newest";
            var aFeed   = oModel.getProperty("/_allTasksFeed") || [];
            var aAll    = this._tasksToBrowse(aFeed);
            // Nothing here, but something further away: the empty screen offers to look there.
            oModel.setProperty("/tasksOnlyFar", !aAll.length && this._tasksToBrowse(aFeed, 0).length > 0);

            // Budget filter
            if (sBudget === "<€50") {
                aAll = aAll.filter(function(t) { return !t.budget || t.budget < 50; });
            } else if (sBudget === "€50–100") {
                aAll = aAll.filter(function(t) { return t.budget >= 50 && t.budget <= 100; });
            } else if (sBudget === ">€100") {
                aAll = aAll.filter(function(t) { return t.budget > 100; });
            }

            // Sort
            if (sSort === "budget_high") {
                aAll.sort(function(a, b) { return (b.budget || 0) - (a.budget || 0); });
            } else if (sSort === "budget_low") {
                aAll.sort(function(a, b) { return (a.budget || 0) - (b.budget || 0); });
            } else {
                aAll.sort(function(a, b) { return new Date(b.created_at || 0) - new Date(a.created_at || 0); });
            }

            // Array.sort is stable, so the order chosen above survives in each group.
            oModel.setProperty("/tasksFeed", this._sortTasks(aAll));
        }

    };
});
