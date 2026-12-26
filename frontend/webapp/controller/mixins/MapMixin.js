sap.ui.define([
    "helphub/config",
    "sap/ui/core/format/NumberFormat",
    "helphub/model/BookingRules"
], function (Config, NumberFormat, Rules) {
    "use strict";

    // The person's own position: a blue dot, so it is not taken for a helper's pin.
    // A picture rather than a drawn circle, so it can still be reached by keyboard.
    var OWN_PIN = "data:image/svg+xml," + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24">' +
        '<circle cx="12" cy="12" r="11" fill="#1a73e8" fill-opacity=".25"/>' +
        '<circle cx="12" cy="12" r="7" fill="#1a73e8" stroke="#fff" stroke-width="2.5"/></svg>');
    // Everybody else: Leaflet's own pin is a blue picture, this one has the brand green.
    var PIN = "data:image/svg+xml," + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="40" viewBox="0 0 26 40">' +
        '<path d="M13 1C6.4 1 1 6.4 1 13c0 9 12 26 12 26s12-17 12-26C25 6.4 19.6 1 13 1z" fill="#1c7449" stroke="#fff" stroke-width="1.5"/>' +
        '<circle cx="13" cy="13" r="4.5" fill="#fff"/></svg>');

    return {

        _mapText: function (sKey, aArgs) {
            return this.getOwnerComponent().getModel("i18n").getResourceBundle().getText(sKey, aArgs);
        },

        /**
         * Popup content as a DOM node. Leaflet renders a popup STRING as HTML,
         * and names and task titles are typed by users: a name could carry an
         * <iframe srcdoc> whose script runs as whoever taps the pin (the page's
         * security policy allows inline scripts, UI5 needs them). textContent
         * never parses markup. First line bold, empty lines skipped.
         */
        _popupContent: function (aLines) {
            var oBox = document.createElement("div");
            aLines.filter(Boolean).forEach(function (sLine, i) {
                var oLine = document.createElement(i === 0 ? "strong" : "div");
                oLine.textContent = String(sLine);
                oBox.appendChild(oLine);
            });
            return oBox;
        },

        _pin: function (sName) {
            return {
                icon: L.icon({ iconUrl: PIN, iconSize: [26, 40], iconAnchor: [13, 39], popupAnchor: [0, -34] }),
                alt: sName || "", title: sName || ""
            };
        },

        _ownPin: function (sHere) {
            return {
                icon: L.icon({ iconUrl: OWN_PIN, iconSize: [24, 24], iconAnchor: [12, 12], popupAnchor: [0, -10] }),
                alt: sHere, title: sHere
            };
        },

        /** Tile layer from config — see Config.MAP_TILES for why not OSM directly. */
        _createTileLayer: function () {
            var oTiles = Config.MAP_TILES;
            var oOpts = { attribution: oTiles.attribution, maxZoom: oTiles.maxZoom || 19 };
            if (oTiles.subdomains) { oOpts.subdomains = oTiles.subdomains; }
            return L.tileLayer(oTiles.url, oOpts);
        },

        _calculateDistanceKm: function (oA, oB) {
            if (!oA || !oB) { return 999; }
            var R = 6371;
            var dLat = (oB.lat - oA.lat) * Math.PI / 180;
            var dLon = (oB.lng - oA.lng) * Math.PI / 180;
            var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                Math.cos(oA.lat * Math.PI / 180) * Math.cos(oB.lat * Math.PI / 180) *
                Math.sin(dLon / 2) * Math.sin(dLon / 2);
            var c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
            return R * c;
        },

        _initMap: function () {
            if (!window.L) return;

            var oModel = this.getModel("appData");
            var oUserLoc = this._mapCentre();
            var iRadius = (oModel.getProperty("/filters/distance") || 10) * 1000;

            this._oMap = L.map("googleMap", { zoomControl: true }).setView(
                [oUserLoc.lat, oUserLoc.lng], 13
            );

            this._createTileLayer().addTo(this._oMap);

            // The label opens on tap only: left open, it covered the helpers around it.
            var sHere = this._mapText("mapYouAreHere");
            this._oUserMarker = L.marker([oUserLoc.lat, oUserLoc.lng], this._ownPin(sHere))
                .addTo(this._oMap)
                .bindPopup(this._popupContent([sHere]));

            this._oRadiusCircle = L.circle([oUserLoc.lat, oUserLoc.lng], {
                radius: iRadius,
                color: "#1c7449",
                fillColor: "#1c7449",
                fillOpacity: 0.08,
                weight: 2
            }).addTo(this._oMap);

            this._aProviderMarkers = [];
            this._sMapFit = "";
        },

        /** Where the person is; the centre of Berlin while that is unknown. */
        _mapCentre: function () {
            return this.getModel("appData").getProperty("/user/location") || { lat: 52.52, lng: 13.405 };
        },

        /**
         * Shows the person and every helper in the list at once. Only when one of
         * them changed: a map the person moved themselves stays where it is.
         */
        _fitMap: function () {
            // A closed map has no size to fit into; _showMap comes back here.
            if (!this._oMap.getContainer().offsetWidth) { return; }
            var oUserLoc = this._mapCentre();
            var aPoints = [[oUserLoc.lat, oUserLoc.lng]].concat(this._aMapPoints);
            var sFit = JSON.stringify(aPoints);
            if (sFit === this._sMapFit) { return; }
            this._sMapFit = sFit;
            // More room at the top: a pin stands above the point it marks.
            this._oMap.fitBounds(aPoints, {
                paddingTopLeft: [30, 48], paddingBottomRight: [30, 20], maxZoom: 14, animate: false
            });
        },

        /** On desktop the map is always beside the list; on a phone it opens on request. */
        _watchMapWidth: function () {
            var that = this, oView = this.getView(), oModel = this.getModel("appData");
            var oQuery = window.matchMedia("(min-width: 1024px)");
            var fnApply = function () {
                if (oView.bIsDestroyed) { oQuery.removeListener(fnApply); return; }
                oModel.setProperty("/mapWide", oQuery.matches);
                oModel.setProperty("/mapExpanded", oQuery.matches);
                var oNav = that.byId("navContainer");
                if (oNav && oNav.getCurrentPage() === that.byId("searchPage")) { that._showMap(); }
            };
            oQuery.addListener(fnApply);   // addEventListener is missing in older WebViews
            fnApply();
        },

        /**
         * Draws the map if it is open. Leaflet needs its element on the page, and
         * a closed map has none, so it is created the first time it is shown.
         */
        _showMap: function () {
            var that = this, oModel = this.getModel("appData"), nTry = 0;
            clearTimeout(this._iMapTimer);
            if (!oModel.getProperty("/mapExpanded")) { return; }
            var fnTry = function () {
                var oDiv = document.getElementById("googleMap");
                if (!oDiv || !oDiv.offsetWidth) {
                    if (nTry++ < 20) { that._iMapTimer = setTimeout(fnTry, 100); }
                    return;
                }
                if (that._oMap && that._oMap.getContainer() !== oDiv) { that._oMap.remove(); that._oMap = null; }
                if (!that._oMap) { that._initMap(); }
                if (!that._oMap) { return; }
                that._oMap.invalidateSize();
                that._updateProviderMarkers(oModel.getProperty("/filteredProviders"));
            };
            this._iMapTimer = setTimeout(fnTry, 100);
        },

        /** Asks for the position whether or not the map is open: distances depend on it. */
        _locateUser: function () {
            var oModel = this.getModel("appData");
            this._refreshLocationNote();
            if (this._bLocated || !navigator.geolocation) { return; }
            this._bLocated = true;
            var oView = this.getView();   // the answer can come after the screen is gone
            navigator.geolocation.getCurrentPosition(function (pos) {
                if (oView.bIsDestroyed) { return; }
                var oLoc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
                oModel.setProperty("/user/location", oLoc);
                oModel.setProperty("/user/locationSource", "gps");
                this._refreshLocationNote();
                // The list was filtered and sorted by the old position; the map follows it.
                this._refreshCurrentFilters();
            }.bind(this), function () {
                if (oView.bIsDestroyed) { return; }
                // Denied or unavailable: keep the saved-address fallback, or Berlin if there is none
                this._refreshLocationNote();
            }.bind(this));
        },

        /**
         * Tells the user which location the map is using, and why. The source
         * is set in Component (profile) and here (GPS); see /user/locationSource.
         */
        _refreshLocationNote: function () {
            var oModel = this.getModel("appData");
            var oBundle = this.getModel("i18n").getResourceBundle();
            var sSource = oModel.getProperty("/user/locationSource");
            var sKey = "locationNoteNone";
            if (sSource === "gps") {
                sKey = "locationNoteGps";
            } else if (sSource === "profile") {
                sKey = "locationNoteProfile";
            }
            oModel.setProperty("/locationNote", oBundle.getText(sKey));
            oModel.setProperty("/locationNoteShowAction", sKey !== "locationNoteGps");
        },

        onLocationNoteAction: function () {
            this.onEditProfile();
        },

        _updateProviderMarkers: function (aProviders) {
            if (!this._oMap || !window.L) return;

            (this._aProviderMarkers || []).forEach(function (m) { m.remove(); });
            this._aProviderMarkers = [];
            this._aMapPoints = [];

            var oModel = this.getModel("appData");
            var oUserLoc = this._mapCentre();
            var iRadius = (oModel.getProperty("/filters/distance") || 10) * 1000;
            if (this._oRadiusCircle) {
                this._oRadiusCircle.setRadius(iRadius);
                this._oRadiusCircle.setLatLng([oUserLoc.lat, oUserLoc.lng]);
            }
            if (this._oUserMarker) { this._oUserMarker.setLatLng([oUserLoc.lat, oUserLoc.lng]); }

            (aProviders || []).forEach(function (p) {
                // Ad slots and helpers without coordinates have no place on the map.
                if (p.lat == null || p.lng == null) { return; }
                var oMarker = L.marker([p.lat, p.lng], this._pin(p.name))
                    .addTo(this._oMap)
                    .bindPopup(this._popupContent([
                        p.name,
                        this.formatServiceList(p.serviceType),
                        this.formatPriceDisplay(p) + (p.review_count > 0 ? " • ⭐ " + p.rating : "")
                    ]));
                this._aProviderMarkers.push(oMarker);
                this._aMapPoints.push([p.lat, p.lng]);
            }.bind(this));
            this._fitMap();
        },

        _initTaskMap: function () {
            if (!window.L) return;
            if (!document.getElementById("taskMap")) return;
            var oModel = this.getModel("appData");
            // The position if it is known, else the saved address. Only the helper search asks for it.
            var oUserLoc = oModel.getProperty("/user/location") || { lat: 52.52, lng: 13.405 };

            this._oTaskMap = L.map("taskMap", { zoomControl: true }).setView(
                [oUserLoc.lat, oUserLoc.lng], 13
            );
            this._createTileLayer().addTo(this._oTaskMap);

            L.marker([oUserLoc.lat, oUserLoc.lng], this._ownPin(this._mapText("mapYouAreHere")))
                .addTo(this._oTaskMap)
                .bindPopup(this._popupContent([this._mapText("mapYouAreHere")]));

            this._aTaskMarkers = [];

            var aTasks = oModel.getProperty("/tasksFeed") || [];
            this._updateTaskMarkers(aTasks);

            setTimeout(function () {
                if (this._oTaskMap) { this._oTaskMap.invalidateSize(); }
            }.bind(this), 200);
        },

        _updateTaskMarkers: function (aTasks) {
            if (!this._oTaskMap || !window.L) return;
            (this._aTaskMarkers || []).forEach(function (m) { m.remove(); });
            this._aTaskMarkers = [];
            (aTasks || []).forEach(function (t) {
                if (!t.lat || !t.lng) return;
                var oMarker = L.marker([t.lat, t.lng], this._pin(t.title))
                    .addTo(this._oTaskMap)
                    .bindPopup(this._popupContent([
                        t.title,
                        this.formatServiceList(t.category),
                        t.budget ? this.formatCurrency(t.budget) : this._mapText("openBudget"),
                        t.location
                    ]));
                this._aTaskMarkers.push(oMarker);
            }.bind(this));
        },

        _isAvailableNow: function (sAvailability) {
            if (!sAvailability) { return false; }
            var oNow = Rules.berlinNow();
            return Rules.fitsHours(sAvailability, oNow.day, oNow.time);
        },

        /** Switched "take new bookings" off. Older data without the field counts as on. */
        _isPaused: function (oProvider) {
            return !!oProvider && oProvider.accepts_bookings === false;
        },

        /** "Weekdays · Morning (6–12)": when this helper works; "" when they set nothing. */
        formatHours: function (sAvailability) {
            return Rules.hours(sAvailability).map(function (k) {
                return this._mapText(k === "all_day" ? "allDay" : k);
            }, this).join(" \u00b7 ");
        },

        formatDistance: function (oProvider) {
            if (!oProvider || !oProvider.lat) return this._mapText("distanceUnknown");
            var oModel = this.getModel("appData");
            var userLoc = oModel ? oModel.getProperty("/user/location") : null;
            if (!userLoc) return this._mapText("distanceCalculating");

            var R = 6371;
            var dLat = (oProvider.lat - userLoc.lat) * Math.PI / 180;
            var dLon = (oProvider.lng - userLoc.lng) * Math.PI / 180;
            var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                Math.cos(userLoc.lat * Math.PI / 180) * Math.cos(oProvider.lat * Math.PI / 180) *
                Math.sin(dLon / 2) * Math.sin(dLon / 2);
            var c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
            var sKm = NumberFormat.getFloatInstance({ minFractionDigits: 1, maxFractionDigits: 1 }).format(R * c);
            return this._mapText("distanceKmAway", [sKm]);
        },

        // Single source of truth for money. Providers store an ISO code
        // ("EUR"), which was being printed literally -> "EUR22/hr", and the
        // fallback was "$" on a euro-market app.
        CURRENCIES: ["EUR", "USD", "GBP", "CHF", "TRY"],

        formatCurrency: function (vAmount, sCode) {
            var sCurrency = String(sCode || "EUR").toUpperCase();
            if (this.CURRENCIES.indexOf(sCurrency) < 0) { sCurrency = "EUR"; }
            var fAmount = Number(vAmount) || 0;       // the API sends decimals as text
            // The language decides where the sign goes: "\u20ac18" in English, "18 \u20ac" in German.
            return NumberFormat.getCurrencyInstance({ currencyCode: false, decimals: fAmount % 1 ? 2 : 0 })
                .format(fAmount, sCurrency);
        },

        /** "4,9 (27)": the number the stars can only hint at, and how many people gave it. */
        formatRatingSummary: function (fRating, iCount) {
            if (!(iCount > 0)) { return ""; }
            return NumberFormat.getFloatInstance({ minFractionDigits: 1, maxFractionDigits: 1 }).format(fRating) + " (" + iCount + ")";
        },

        formatPriceDisplay: function (oProvider) {
            if (!oProvider) return "";                    // nothing selected yet
            if (!oProvider.rate) return "\u2014";          // known helper, no rate set
            return this._mapText("pricePerHour", [this.formatCurrency(oProvider.rate, oProvider.currency)]);
        },

        /**
         * "Unavailable" is only for a helper who takes no bookings. Outside their
         * hours it said the same, although they can be booked for another time.
         */
        formatAvailabilityStatus: function (oProvider) {
            if (!oProvider) return "";
            if (this._isPaused(oProvider)) return this._mapText("helperUnavailable");
            return this._mapText(this._isAvailableNow(oProvider.availability) ? "helperAvailable" : "helperNotNow");
        },

        formatAvailabilityState: function (oProvider) {
            if (this._isPaused(oProvider)) return "Error";
            return oProvider && this._isAvailableNow(oProvider.availability) ? "Success" : "None";
        }

    };
});
