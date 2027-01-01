sap.ui.define(["helphub/model/CategorySearch"], function (CategorySearch) {
    "use strict";

    var NO_FILTERS = { minRating: 0, language: "", maxPrice: 200, priceCategory: "all", availableNow: false };

    return {

        onOpenExpertFilters: function (oEvent) {
            var oButton = oEvent.getSource();
            if (!this._pExpertFiltersPopover) {
                var Fragment = sap.ui.require("sap/ui/core/Fragment");
                this._pExpertFiltersPopover = Fragment.load({
                    id:         this.getView().getId(),
                    name:       "helphub.view.fragments.ExpertFiltersPopover",
                    controller: this
                }).then(function (oPopover) {
                    this.getView().addDependent(oPopover);
                    return oPopover;
                }.bind(this));
            }
            this._pExpertFiltersPopover.then(function (oPopover) {
                oPopover.openBy(oButton);
            });
        },

        formatExpertFilterLabel: function (iCount) {
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            var sBase   = oBundle.getText("filterButton");
            return iCount > 0 ? sBase + " (" + iCount + ")" : sBase;
        },

        // Distance (5/10/25/50 km) — key is the radius in km.
        onDistancePreset: function (oEvent) {
            this._setDistance(parseInt(oEvent.getParameter("selectedItem").getKey(), 10));
            this._refreshCurrentFilters();
        },

        _setDistance: function (iVal) {
            var oModel = this.getModel("appData");
            oModel.setProperty("/filters/distance", iVal);
            oModel.setProperty("/filters/distanceLabel", "Within " + iVal + " km");

            if (this._oRadiusCircle) {
                this._oRadiusCircle.setRadius(iVal * 1000);
            }
        },

        // Quality SegmentedButton (All / Top rated / Budget) — reads the chosen item key.
        onPriceCategorySelect: function (oEvent) {
            // RadioButtonGroup reports a selectedIndex; the SegmentedButton it
            // replaced reported the item itself.
            var iIndex = oEvent.getParameter("selectedIndex");
            var sKey = ["all", "top", "budget"][iIndex] || "all";
            this.getModel("appData").setProperty("/filters/priceCategory", sKey);
            this._updateActiveFilterCount();
            this._refreshCurrentFilters();
        },

        // Availability Switch — reads the new on/off state directly.
        onAvailableNowSwitch: function (oEvent) {
            this.getModel("appData").setProperty("/filters/availableNow", oEvent.getParameter("state"));
            this._updateActiveFilterCount();
            this._refreshCurrentFilters();
        },

        // Language Select — key is a language code (EN/DE/…) or "" for any.
        onLanguageSelect: function (oEvent) {
            var oItem = oEvent.getParameter("selectedItem");
            this.getModel("appData").setProperty("/filters/language", oItem ? oItem.getKey() : "");
            this._updateActiveFilterCount();
            this._refreshCurrentFilters();
        },

        onRatingFilter: function (oEvent) {
            var sRating = oEvent.getSource().data("rating");
            this.getModel("appData").setProperty("/filters/minRating", parseFloat(sRating));
            this._updateActiveFilterCount();
            this._refreshCurrentFilters();
        },

        onPriceFilterChange: function (oEvent) {
            var iVal = oEvent.getParameter("value");
            this.getModel("appData").setProperty("/filters/maxPrice", iVal);
            this._updateActiveFilterCount();
            this._refreshCurrentFilters();
        },


        _updateActiveFilterCount: function () {
            var oModel = this.getModel("appData");
            var oFilters = oModel.getProperty("/filters") || {};
            var iCount = 0;
            if (oFilters.priceCategory !== "all") iCount++;
            if (oFilters.availableNow) iCount++;
            if (oFilters.minRating > 0) iCount++;
            if (oFilters.maxPrice < 200) iCount++;
            if (oFilters.language) iCount++;
            oModel.setProperty("/filters/activeCount", iCount);
        },

        _refreshCurrentFilters: function () {
            var oModel = this.getModel("appData");
            var sCategory = oModel.getProperty("/selectedCategoryName");
            if (sCategory || oModel.getProperty("/searchAll")) {
                this._updateProviderMarkers(this._showResults(sCategory));
            }
        },

        /** Fills the results page, and works out what to offer when nobody is found. */
        _showResults: function (sServiceName) {
            var oModel = this.getModel("appData");
            var aFiltered = this._applyFiltersForService(sServiceName);
            oModel.setProperty("/emptySearch", aFiltered.length ? null : this._findWayOut(sServiceName));
            oModel.setProperty("/filteredProviders", aFiltered);
            return aFiltered;
        },

        /**
         * Nobody found. "No helpers" reads as an empty app when someone is just
         * outside the chosen distance, or hidden by a filter. Tries a wider circle
         * first, then no filters, then both. Without a button when really nobody fits.
         */
        _findWayOut: function (sServiceName) {
            var oFilters = this.getModel("appData").getProperty("/filters") || {};
            var sMe = String(this.getModel("appData").getProperty("/user/id") || "");
            var oBundle = this.getOwnerComponent().getModel("i18n").getResourceBundle();
            var iNow = parseInt(oFilters.distance, 10);
            // Without a position nobody was left out for being too far away.
            var aWider = !this.getModel("appData").getProperty("/user/location") ? [] : [25, 50].filter(function (km) { return km > iNow; });
            var aTries = aWider.map(function (km) { return { km: km }; });
            if (oFilters.activeCount > 0) {
                aTries = aTries.concat({ reset: true }, aWider.map(function (km) { return { km: km, reset: true }; }));
            }
            for (var i = 0; i < aTries.length; i++) {
                var o = aTries[i];
                var n = this._applyFiltersForService(sServiceName, Object.assign({}, o.reset ? NO_FILTERS : null, o.km ? { distance: o.km } : null))
                    .filter(function (p) { return !p.isAd && String(p.id) !== sMe; }).length;
                if (n) {
                    return {
                        km: o.km, reset: o.reset,
                        title: o.km ? oBundle.getText("wayOutTitle", [iNow]) : "",
                        text: o.km ? oBundle.getText(n === 1 ? "wayOutFarOne" : "wayOutFar", [n, o.km])
                                   : oBundle.getText(n === 1 ? "wayOutFiltersOne" : "wayOutFilters", [n]),
                        button: !o.km ? oBundle.getText("resetFilters") : oBundle.getText(o.reset ? "wayOutBoth" : "wayOutBtn", [o.km])
                    };
                }
            }
            // A typed name is not something people "offer".
            if (this.getModel("appData").getProperty("/searchQuery")) { return { text: oBundle.getText("emptyTaskSearchText") }; }
            return this.getModel("appData").getProperty("/user/location") ? null : { text: oBundle.getText("emptySearchAnywhere") };
        },

        onEmptySearchAction: function () {
            var oWay = this.getModel("appData").getProperty("/emptySearch");
            if (!oWay) { return; }
            if (oWay.reset) { this._clearFilters(); }
            if (oWay.km) { this._setDistance(oWay.km); }
            this._refreshCurrentFilters();
        },

        /** @param {object} [oOther] filters to use in place of the chosen ones, to look ahead */
        _applyFiltersForService: function (sServiceName, oOther) {
            var oModel = this.getModel("appData");
            var aAll = oModel.getProperty("/providers") || [];
            var oFilters = Object.assign({}, oModel.getProperty("/filters"), oOther);
            // Without a position there is no distance: then everybody is listed, in the
            // order of the server, instead of those around a place we made up.
            var oUserLoc = oModel.getProperty("/user/location");
            var that = this;

            var sQuery = (oModel.getProperty("/searchQuery") || "").toLowerCase();
            var fMinRating = parseFloat(oFilters.minRating) || 0;
            var sLangFilter = (oFilters.language || "").trim().toLowerCase();
            var iMaxPrice = parseFloat(oFilters.maxPrice);
            if (isNaN(iMaxPrice) || iMaxPrice >= 200) { iMaxPrice = Infinity; }
            var bAvailableNow = oFilters.availableNow;

            var aFiltered = aAll.filter(function (p) {
                var aCategories = (p.serviceType || '').split(',').map(function (s) { return s.trim(); });
                if (sServiceName && aCategories.indexOf(sServiceName) < 0) { return false; }

                var fDist = oUserLoc ? that._calculateDistanceKm(oUserLoc, { lat: p.lat, lng: p.lng }) : 0;
                // Hard ceiling: never show anyone more than 100 km from the user's home,
                // whatever radius is selected (also excludes providers with no coordinates,
                // which compute as 999 km).
                if (fDist > 100) { return false; }
                if (fDist > oFilters.distance) { return false; }

                if (oFilters.priceCategory === "budget" && p.rate > 25) { return false; }
                if (oFilters.priceCategory === "top" && p.rating < 4.8) { return false; }

                if (bAvailableNow && (that._isPaused(p) || !that._isAvailableNow(p.availability))) { return false; }

                if (sQuery) {
                    var sName = (p.name || "").toLowerCase();
                    // The stored English name and the one the person actually sees.
                    var sType = (p.serviceType + "," + that.formatServiceList(p.serviceType)).toLowerCase();
                    if (!sName.includes(sQuery) && !sType.includes(sQuery)) { return false; }
                }

                if (fMinRating > 0 && (!p.rating || p.rating < fMinRating)) { return false; }

                if (sLangFilter) {
                    var sProvLang = (p.languages || "").toLowerCase();
                    if (!sProvLang.includes(sLangFilter)) { return false; }
                }

                if (iMaxPrice < Infinity && p.rate > iMaxPrice) { return false; }

                return true;
            });

            // No distance-dropping fallback: if nobody matches within the selected radius
            // the search page shows its empty state. Previously the list was re-filtered
            // without distance, which surfaced far-away helpers (e.g. a Bonn provider to a
            // Berlin user) as if they were nearby.

            if (oUserLoc) aFiltered.sort(function (a, b) {
                var da = that._calculateDistanceKm(oUserLoc, { lat: a.lat, lng: a.lng });
                var db = that._calculateDistanceKm(oUserLoc, { lat: b.lat, lng: b.lng });
                return da - db;
            });

            // Inject ad placeholders every 6th card for free users (max 4 per session)
            var sPlan = oModel.getProperty("/user/subscription_plan");
            if (sPlan !== "pro") {
                var iAdCount = 0, iAdMax = 4, aWithAds = [];
                aFiltered.forEach(function (p, i) {
                    aWithAds.push(p);
                    if ((i + 1) % 6 === 0 && iAdCount < iAdMax) {
                        aWithAds.push({ isAd: true });
                        iAdCount++;
                    }
                });
                return aWithAds;
            }

            return aFiltered;
        },

        /** Home search: a word for a category opens it, anything else searches all helpers. */
        onHomeSearch: function (oEvent) {
            var sText = (oEvent.getParameter("query") || "").trim();
            if (!sText || oEvent.getParameter("clearButtonPressed")) { return; }
            var oModel = this.getModel("appData");
            var oSvc = CategorySearch.find(sText, oModel.getProperty("/services"));
            this._navigateToResults(oSvc || { name: "" }, oSvc ? "" : sText);
        },

        /** Back on the home screen no search is running, so its field starts empty. */
        onHomeShown: function () {
            this.byId("homeSearch").setValue("");
        },

        onHelperSearch: function (oEvent) {
            var sQuery = oEvent.getParameter("query") || oEvent.getParameter("newValue") || "";   // Enter / typing
            this.getModel("appData").setProperty("/searchQuery", sQuery.trim().toLowerCase());
            this._refreshCurrentFilters();
        },

        onResetFilters: function () {
            this._clearFilters();
            this._refreshCurrentFilters();
        },

        _clearFilters: function () {
            var oModel = this.getModel("appData");
            Object.keys(NO_FILTERS).forEach(function (k) { oModel.setProperty("/filters/" + k, NO_FILTERS[k]); });
            oModel.setProperty("/filters/activeCount", 0);
        }

    };
});
