sap.ui.define([
    "helphub/config",
    "sap/ui/core/format/NumberFormat"
], function (Config, NumberFormat) {
    "use strict";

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
            var oUserLoc = oModel.getProperty("/user/location") || { lat: 52.52, lng: 13.405 };
            var iRadius = (oModel.getProperty("/filters/distance") || 10) * 1000;

            this._oMap = L.map("googleMap", { zoomControl: true }).setView(
                [oUserLoc.lat, oUserLoc.lng], 13
            );

            this._createTileLayer().addTo(this._oMap);

            this._oUserMarker = L.marker([oUserLoc.lat, oUserLoc.lng])
                .addTo(this._oMap)
                .bindPopup(this._popupContent([this._mapText("mapYouAreHere")]))
                .openPopup();

            this._oRadiusCircle = L.circle([oUserLoc.lat, oUserLoc.lng], {
                radius: iRadius,
                color: "#3b82f6",
                fillColor: "#3b82f6",
                fillOpacity: 0.08,
                weight: 2
            }).addTo(this._oMap);

            this._aProviderMarkers = [];
            this._refreshLocationNote();

            if (navigator.geolocation) {
                navigator.geolocation.getCurrentPosition(function (pos) {
                    var oRealLoc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
                    oModel.setProperty("/user/location", oRealLoc);
                    oModel.setProperty("/user/locationSource", "gps");
                    this._oMap.setView([oRealLoc.lat, oRealLoc.lng], 13);
                    this._oUserMarker.setLatLng([oRealLoc.lat, oRealLoc.lng]);
                    this._oRadiusCircle.setLatLng([oRealLoc.lat, oRealLoc.lng]);
                    this._refreshLocationNote();
                }.bind(this), function () {
                    // Denied or unavailable: keep the saved-address fallback, or Berlin if there is none
                    this._refreshLocationNote();
                }.bind(this));
            }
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

            var oModel = this.getModel("appData");
            var iRadius = (oModel.getProperty("/filters/distance") || 10) * 1000;
            if (this._oRadiusCircle) {
                this._oRadiusCircle.setRadius(iRadius);
            }

            (aProviders || []).forEach(function (p) {
                // Ad slots and helpers without coordinates have no place on the map.
                if (p.lat == null || p.lng == null) { return; }
                var oMarker = L.marker([p.lat, p.lng])
                    .addTo(this._oMap)
                    .bindPopup(this._popupContent([
                        p.name,
                        this.formatServiceList(p.serviceType),
                        this.formatPriceDisplay(p) + (p.review_count > 0 ? " • ⭐ " + p.rating : "")
                    ]));
                this._aProviderMarkers.push(oMarker);
            }.bind(this));
        },

        _initTaskMap: function () {
            if (!window.L) return;
            if (!document.getElementById("taskMap")) return;
            var oModel = this.getModel("appData");
            var oUserLoc = oModel.getProperty("/user/location") || { lat: 52.52, lng: 13.405 };

            this._oTaskMap = L.map("taskMap", { zoomControl: true }).setView(
                [oUserLoc.lat, oUserLoc.lng], 13
            );
            this._createTileLayer().addTo(this._oTaskMap);

            L.marker([oUserLoc.lat, oUserLoc.lng])
                .addTo(this._oTaskMap)
                .bindPopup(this._popupContent([this._mapText("mapYouAreHere")]));

            this._aTaskMarkers = [];

            if (navigator.geolocation) {
                navigator.geolocation.getCurrentPosition(function (pos) {
                    var oLoc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
                    oModel.setProperty("/user/location", oLoc);
                    oModel.setProperty("/user/locationSource", "gps");
                    this._oTaskMap.setView([oLoc.lat, oLoc.lng], 13);
                }.bind(this), function () { });
            }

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
                var oMarker = L.marker([t.lat, t.lng])
                    .addTo(this._oTaskMap)
                    .bindPopup(this._popupContent([
                        t.title,
                        this.formatServiceList(t.category),
                        t.budget ? "€" + t.budget : this._mapText("openBudget"),
                        t.location
                    ]));
                this._aTaskMarkers.push(oMarker);
            }.bind(this));
        },

        _isAvailableNow: function (sAvailability) {
            if (!sAvailability) return false;
            var aSlots = sAvailability.toLowerCase().split(",").map(function (s) { return s.trim(); });

            if (aSlots.indexOf("all_day") >= 0) return true;

            var now = new Date();
            var iHour = now.getHours();
            var iDay = now.getDay();
            var bWeekend = (iDay === 0 || iDay === 6);
            var bWeekday = !bWeekend;

            var bDayMatch = false;
            if (aSlots.indexOf("weekdays") >= 0 && bWeekday) bDayMatch = true;
            if (aSlots.indexOf("weekends") >= 0 && bWeekend) bDayMatch = true;
            if (aSlots.indexOf("weekdays") < 0 && aSlots.indexOf("weekends") < 0) bDayMatch = true;

            if (!bDayMatch) return false;

            var bTimeMatch = false;
            if (aSlots.indexOf("morning") >= 0 && iHour >= 6 && iHour < 12) bTimeMatch = true;
            if (aSlots.indexOf("afternoon") >= 0 && iHour >= 12 && iHour < 17) bTimeMatch = true;
            if (aSlots.indexOf("evening") >= 0 && iHour >= 17 && iHour < 22) bTimeMatch = true;
            if (aSlots.indexOf("night") >= 0 && (iHour >= 22 || iHour < 6)) bTimeMatch = true;
            if (aSlots.indexOf("morning") < 0 && aSlots.indexOf("afternoon") < 0 &&
                aSlots.indexOf("evening") < 0 && aSlots.indexOf("night") < 0) bTimeMatch = true;

            return bTimeMatch;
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
        CURRENCY_SYMBOLS: { EUR: "\u20ac", USD: "$", GBP: "\u00a3", CHF: "CHF\u00a0", TRY: "\u20ba" },

        formatCurrency: function (vAmount, sCode) {
            var sSym = this.CURRENCY_SYMBOLS[(sCode || "EUR").toUpperCase()] || "\u20ac";
            return sSym + (vAmount || 0);
        },

        formatPriceDisplay: function (oProvider) {
            if (!oProvider) return "";                    // nothing selected yet
            if (!oProvider.rate) return "\u2014";          // known helper, no rate set
            return this._mapText("pricePerHour", [this.formatCurrency(oProvider.rate, oProvider.currency)]);
        },

        formatAvailabilityStatus: function (oProvider) {
            if (!oProvider) return "";
            return this._isAvailableNow(oProvider.availability) ? this._mapText("helperAvailable") : this._mapText("helperUnavailable");
        },

        formatAvailabilityState: function (oProvider) {
            if (!oProvider) return "None";
            return this._isAvailableNow(oProvider.availability) ? "Success" : "None";
        }

    };
});
