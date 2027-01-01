sap.ui.define([
    "helphub/controller/mixins/MapMixin",
    "helphub/config",
    "helphub/controller/mixins/ProfileMixin",
    "helphub/test/unit/helpers/withTexts"
], function (MapMixin, Config, ProfileMixin, withTexts) {
    "use strict";

    var oEn = withTexts("en", MapMixin, ProfileMixin);
    var oDe = withTexts("de", MapMixin, ProfileMixin);

    // Shared user location (Berlin centre)
    var USER_LOC = { lat: 52.520, lng: 13.405 };

    // Helper: build a minimal context that provides the appData model
    function makeCtx(oModelData) {
        return {
            _calculateDistanceKm: MapMixin._calculateDistanceKm,
            _isAvailableNow:      MapMixin._isAvailableNow,
            getModel: function () {
                return {
                    getProperty: function (sPath) {
                        if (sPath === "/user/location")    { return oModelData.location || USER_LOC; }
                        if (sPath === "/filters/distance") { return oModelData.distance || 10; }
                        return null;
                    }
                };
            }
        };
    }

    // ── _calculateDistanceKm ──────────────────────────────────────────────────

    QUnit.module("MapMixin — _calculateDistanceKm");

    QUnit.test("same point returns 0 km", function (assert) {
        var dist = MapMixin._calculateDistanceKm(USER_LOC, USER_LOC);
        assert.strictEqual(dist, 0, "same coordinates = 0 km");
    });

    QUnit.test("Berlin to Munich is approximately 504 km", function (assert) {
        var oMunich = { lat: 48.137, lng: 11.576 };
        var dist = MapMixin._calculateDistanceKm(USER_LOC, oMunich);
        assert.ok(dist > 490 && dist < 520, "Berlin→Munich ≈ 504 km (got " + dist.toFixed(1) + ")");
    });

    QUnit.test("returns 999 when first point is null", function (assert) {
        var dist = MapMixin._calculateDistanceKm(null, USER_LOC);
        assert.strictEqual(dist, 999, "null oA returns 999");
    });

    QUnit.test("returns 999 when second point is null", function (assert) {
        var dist = MapMixin._calculateDistanceKm(USER_LOC, null);
        assert.strictEqual(dist, 999, "null oB returns 999");
    });

    QUnit.test("nearby provider (< 1 km) returns small distance", function (assert) {
        var oNearby = { lat: 52.521, lng: 13.406 };
        var dist = MapMixin._calculateDistanceKm(USER_LOC, oNearby);
        assert.ok(dist < 1, "nearby point is < 1 km (got " + dist.toFixed(3) + ")");
    });

    // ── _isAvailableNow ───────────────────────────────────────────────────────

    QUnit.module("MapMixin — _isAvailableNow");

    QUnit.test("all_day always returns true", function (assert) {
        assert.ok(MapMixin._isAvailableNow("all_day"), "all_day → true");
    });

    QUnit.test("all_day in comma-separated list returns true", function (assert) {
        assert.ok(MapMixin._isAvailableNow("weekdays,all_day,morning"), "contains all_day → true");
    });

    QUnit.test("empty string returns false", function (assert) {
        assert.notOk(MapMixin._isAvailableNow(""), "empty string → false");
    });

    QUnit.test("null/undefined returns false", function (assert) {
        assert.notOk(MapMixin._isAvailableNow(null), "null → false");
        assert.notOk(MapMixin._isAvailableNow(undefined), "undefined → false");
    });

    QUnit.test("morning matches hour 6–11", function (assert) {
        // Test with a date we control by checking logic with known hours
        // We mock Date by checking the implementation: morning = hour >= 6 && hour < 12
        // Since we can't mock Date.getHours() cleanly, we verify the logic boundary
        // by checking that if today IS morning, "morning" returns true
        var iHour = new Date().getHours();
        var bIsMorning = iHour >= 6 && iHour < 12;
        var result = MapMixin._isAvailableNow("morning");
        assert.strictEqual(result, bIsMorning, "morning matches current hour " + iHour);
    });

    QUnit.test("afternoon matches hour 12–16", function (assert) {
        var iHour = new Date().getHours();
        var bIsAfternoon = iHour >= 12 && iHour < 17;
        var result = MapMixin._isAvailableNow("afternoon");
        assert.strictEqual(result, bIsAfternoon, "afternoon matches current hour " + iHour);
    });

    QUnit.test("evening matches hour 17–21", function (assert) {
        var iHour = new Date().getHours();
        var bIsEvening = iHour >= 17 && iHour < 22;
        var result = MapMixin._isAvailableNow("evening");
        assert.strictEqual(result, bIsEvening, "evening matches current hour " + iHour);
    });

    QUnit.test("weekdays matches Mon–Fri only", function (assert) {
        var iDay = new Date().getDay();
        var bIsWeekday = iDay >= 1 && iDay <= 5;
        // weekdays with no time slot = time always matches, only day matters
        var result = MapMixin._isAvailableNow("weekdays");
        assert.strictEqual(result, bIsWeekday, "weekdays matches Mon–Fri (today day=" + iDay + ")");
    });

    QUnit.test("weekends matches Sat–Sun only", function (assert) {
        var iDay = new Date().getDay();
        var bIsWeekend = iDay === 0 || iDay === 6;
        var result = MapMixin._isAvailableNow("weekends");
        assert.strictEqual(result, bIsWeekend, "weekends matches Sat–Sun (today day=" + iDay + ")");
    });

    // ── formatPriceDisplay ────────────────────────────────────────────────────

    QUnit.module("MapMixin — formatPriceDisplay");

    // These asserted "EUR25/hr" and a "$" default, which predates the currency
    // symbol map in MapMixin — the app has shown symbols and defaulted to EUR
    // since then, so the tests were stale, not the code.
    QUnit.test("formats rate with the currency symbol", function (assert) {
        var result = oEn.formatPriceDisplay({ currency: "EUR", rate: 25 });
        assert.strictEqual(result, "\u20ac25/hr", "EUR renders as \u20ac25/hr");
    });

    QUnit.test("USD renders with its own symbol", function (assert) {
        var result = oEn.formatPriceDisplay({ currency: "USD", rate: 40 });
        assert.ok(/^(US)?\$40\/hr$/.test(result), "USD, British English writes US$: " + result);
    });

    QUnit.test("defaults to EUR when currency missing", function (assert) {
        var result = oEn.formatPriceDisplay({ rate: 30 });
        assert.strictEqual(result, "\u20ac30/hr", "defaults to \u20ac30/hr");
    });

    QUnit.test("returns empty string for null provider", function (assert) {
        assert.strictEqual(oEn.formatPriceDisplay(null), "", "null \u2192 empty string");
    });

    QUnit.test("shows a dash for a provider with no rate set", function (assert) {
        assert.strictEqual(oEn.formatPriceDisplay({ rate: 0 }), "\u2014",
            "no rate \u2192 em dash, not \u20ac0/hr");
    });

    // ── formatAvailabilityStatus / formatAvailabilityState ────────────────────

    QUnit.module("MapMixin — formatAvailabilityStatus / formatAvailabilityState");

    QUnit.test("formatAvailabilityStatus returns 'Available' for all_day", function (assert) {
        var result = oEn.formatAvailabilityStatus.call(oEn, { availability: "all_day" });
        assert.strictEqual(result, "Available", "all_day → Available");
    });

    QUnit.test("only a paused helper is 'Unavailable'; outside the hours it says so differently", function (assert) {
        // An hour that is certainly not now, so the result does not depend on the clock.
        var iHour = new Date().getHours(), sOther = iHour >= 6 && iHour < 12 ? "evening" : "morning";
        assert.strictEqual(oEn.formatAvailabilityStatus({ availability: sOther }), "Not right now");
        assert.strictEqual(oEn.formatAvailabilityStatus({ availability: "all_day", accepts_bookings: false }), "Unavailable", "hours do not matter when paused");
        assert.strictEqual(oEn.formatAvailabilityState({ availability: "all_day", accepts_bookings: false }), "Error");
        assert.strictEqual(oEn._isPaused({ availability: "all_day" }), false, "older data without the field");
    });

    QUnit.test("a location answer that comes after the screen is gone is ignored", function (assert) {
        var oGeo = navigator.geolocation, fnReal = oGeo.getCurrentPosition, fnFound, fnDenied;
        oGeo.getCurrentPosition = function (fnOk, fnError) { fnFound = fnOk; fnDenied = fnError; };
        try {
            var oView = { bIsDestroyed: false }, mSet = {}, iNotes = 0, iFilters = 0;
            var oCtx = {
                getView: function () { return oView; },
                getModel: function () { return { getProperty: function () {}, setProperty: function (sPath, v) { mSet[sPath] = v; } }; },
                _askPosition: MapMixin._askPosition,
                _refreshLocationNote: function () { iNotes++; },
                _refreshCurrentFilters: function () { iFilters++; }
            };
            var oPos = { coords: { latitude: 52.5, longitude: 13.4 } };
            MapMixin._locateUser.call(oCtx);
            fnFound(oPos);
            assert.deepEqual([mSet["/user/locationSource"], iNotes, iFilters], ["gps", 2, 1], "In time: used");
            fnDenied();
            assert.strictEqual(iNotes, 3, "In time: a refusal updates the note");

            oView.bIsDestroyed = true; mSet = {};
            fnFound(oPos);
            fnDenied();
            assert.deepEqual([mSet, iNotes, iFilters], [{}, 3, 1], "Too late: nothing is touched");
        } finally { oGeo.getCurrentPosition = fnReal; }
    });

    QUnit.test("formatHours names what the helper set", function (assert) {
        assert.strictEqual(oEn.formatHours("weekdays,morning"), "Weekdays \u00b7 Morning (6\u201312)");
        assert.strictEqual(oEn.formatHours("weekends,all_day"), "All Day");
        assert.strictEqual(oEn.formatHours("weekends,morning,afternoon,evening,night"), "Weekends", "all parts of the day say nothing");
        assert.strictEqual(oEn.formatHours("Available Now"), "", "old free text");
    });

    QUnit.test("formatAvailabilityState returns 'Success' for all_day", function (assert) {
        var oCtx = Object.assign({}, MapMixin);
        var result = MapMixin.formatAvailabilityState.call(oCtx, { availability: "all_day" });
        assert.strictEqual(result, "Success", "all_day → Success");
    });

    QUnit.test("formatAvailabilityState returns 'None' for null provider", function (assert) {
        var oCtx = Object.assign({}, MapMixin);
        var result = MapMixin.formatAvailabilityState.call(oCtx, null);
        assert.strictEqual(result, "None", "null → None");
    });

    // Two tile providers have failed the same way: a placeholder IMAGE served
    // with HTTP 200 (OSM's "403 Access blocked" tile for Chrome-family UAs with
    // no Referer, CARTO's "API KEY REQUIRED" watermark), so neither host may
    // come back. Both maps build their layer from Config.MAP_TILES.

    QUnit.module("MapMixin — tile provider", {
        beforeEach: function () {
            this.origL = window.L;
            this.captured = null;
            var that = this;
            window.L = { tileLayer: function (sUrl, oOpts) {
                that.captured = { url: sUrl, opts: oOpts };
                return { addTo: function () { return this; } };
            } };
        },
        afterEach: function () { window.L = this.origL; }
    });

    QUnit.test("the tile layer is built from Config.MAP_TILES", function (assert) {
        MapMixin._createTileLayer();
        assert.ok(this.captured, "L.tileLayer was called");
        assert.strictEqual(this.captured.url, Config.MAP_TILES.url, "url comes from config");
        assert.strictEqual(this.captured.opts.attribution, Config.MAP_TILES.attribution, "attribution comes from config");
        assert.strictEqual(this.captured.opts.maxZoom, Config.MAP_TILES.maxZoom, "maxZoom comes from config");
        // Leaflet only substitutes {s} when the url has it; passing subdomains
        // for a provider without {s} is harmless but a config lie.
        assert.strictEqual(this.captured.opts.subdomains, Config.MAP_TILES.subdomains,
            "subdomains are passed only when configured");
    });

    QUnit.test("the configured provider is neither host known to serve placeholder tiles", function (assert) {
        var sUrl = Config.MAP_TILES.url;
        assert.ok(sUrl.indexOf("openstreetmap.org") < 0, "not tile.openstreetmap.org (" + sUrl + ")");
        assert.ok(sUrl.indexOf("cartocdn.com") < 0, "not CARTO basemaps, which need an API key (" + sUrl + ")");
        assert.ok(/^https:\/\/.+\{z\}\/\{[xy]\}\/\{[xy]\}/.test(sUrl), "is a templated XYZ tile url");
        if (sUrl.indexOf("{s}") >= 0) {
            assert.ok(Config.MAP_TILES.subdomains, "a {s} url declares its subdomains");
        }
        assert.ok(/openstreetmap\.org\/copyright/.test(Config.MAP_TILES.attribution),
            "attribution credits OpenStreetMap contributors (part of the data is theirs)");
        assert.ok(/Esri/.test(Config.MAP_TILES.attribution), "attribution credits the tile provider");
    });

    // ── popups never treat user text as HTML ──────────────────────────────
    // A name like the one below ran as script for whoever tapped the pin.

    var EVIL = '<iframe srcdoc="<script>parent.__popupXss=1</scr' + 'ipt>"></iframe><b>Bob</b>';

    QUnit.module("MapMixin — map popups", {
        beforeEach: function () {
            var that = this;
            this.origL = window.L;
            this.popups = [];
            window.L = { icon: function (o) { return o; }, marker: function () {
                return {
                    addTo: function () { return this; },
                    bindPopup: function (v) { that.popups.push(v); return this; }
                };
            } };
            this.on = function (oCtrl) {
                return Object.assign({}, oCtrl, {
                    _oMap: { getContainer: function () { return { offsetWidth: 0 }; } }, _oTaskMap: {},
                    getModel: function () { return { getProperty: function () { return null; } }; }
                });
            };
        },
        afterEach: function () { window.L = this.origL; }
    });

    QUnit.test("a helper's name is shown as text and cannot create elements", function (assert) {
        this.on(oDe)._updateProviderMarkers([
            { name: EVIL, serviceType: "Cleaning", rate: 18, rating: 5, review_count: 0, lat: 52.5, lng: 13.4 }
        ]);
        var oNode = this.popups[0];
        assert.ok(oNode instanceof window.HTMLElement, "Leaflet gets a DOM node, not an HTML string");
        assert.strictEqual(oNode.querySelectorAll("iframe, script, b").length, 0, "no element from the name");
        assert.strictEqual(oNode.children[0].textContent, EVIL, "the name is printed literally");
        assert.strictEqual(oNode.children[1].textContent, "Reinigung", "category in the app's language");
        assert.strictEqual(oNode.children[2].textContent, oDe.formatPriceDisplay({ rate: 18 }), "no star without a review");
    });

    QUnit.test("the rating appears once there is a review", function (assert) {
        this.on(oEn)._updateProviderMarkers([
            { name: "Ada", serviceType: "Cleaning", rate: 18, rating: 4.5, review_count: 2, lat: 52.5, lng: 13.4 }
        ]);
        assert.ok(/4\.5$/.test(this.popups[0].textContent), this.popups[0].textContent);
    });

    QUnit.test("a task's title and place are shown as text too", function (assert) {
        this.on(oEn)._updateTaskMarkers([{ title: EVIL, category: "Cleaning", location: EVIL, lat: 52.5, lng: 13.4 }]);
        assert.strictEqual(this.popups[0].querySelectorAll("iframe, script, b").length, 0);
        assert.ok(this.popups[0].textContent.indexOf("Open budget") > 0, "no budget is said in words");
    });

    QUnit.test("ad slots and helpers without a position are skipped", function (assert) {
        this.on(oEn)._updateProviderMarkers([{ isAd: true }, { name: "No place", lat: null, lng: null }]);
        assert.strictEqual(this.popups.length, 0);
    });

    // ── What the map shows ────────────────────────────────────────────────
    // It used to stay at street level around the person, so helpers in the list
    // were outside it, and the person's own pin looked like one of them.

    QUnit.module("MapMixin — the map shows everyone in the list", {
        beforeEach: function () {
            var that = this;
            this.origL = window.L;
            this.fits = []; this.markers = []; this.width = 400; this.loc = USER_LOC;
            function layer() {
                var o = { opened: false, at: null };
                o.remove = function () { o.removed = true; return o; };
                ["addTo", "bindPopup", "setRadius"].forEach(function (k) { o[k] = function () { return o; }; });
                o.openPopup = function () { o.opened = true; return o; };
                o.setLatLng = function (a) { o.at = a; return o; };
                return o;
            }
            var oMap = {
                setView: function (a, iZoom) { that.view = [a, iZoom]; return oMap; },
                getContainer: function () { return { offsetWidth: that.width }; },
                fitBounds: function (aPoints, oOpts) { that.fits.push({ points: aPoints, opts: oOpts }); }
            };
            window.L = {
                map: function () { return oMap; }, tileLayer: layer, circle: layer,
                icon: function (o) { return o; },
                marker: function (a, oOpts) { var o = layer(); o.opts = oOpts; that.markers.push(o); return o; }
            };
            this.ctx = Object.assign({}, oEn, {
                getModel: function () {
                    return { getProperty: function (s) { return s === "/user/location" ? that.loc : null; } };
                }
            });
            this.ctx._initMap();
        },
        afterEach: function () { window.L = this.origL; }
    });

    var NEAR = { name: "Lena", serviceType: "Cleaning", rate: 18, lat: 52.53, lng: 13.41 };
    var FAR  = { name: "Tom",  serviceType: "Cleaning", rate: 18, lat: 52.76, lng: 13.03 };

    QUnit.test("it fits the person and every helper, however far away", function (assert) {
        this.ctx._updateProviderMarkers([NEAR, { isAd: true }, FAR]);
        assert.deepEqual(this.fits[0].points, [[52.52, 13.405], [52.53, 13.41], [52.76, 13.03]]);
        assert.strictEqual(this.fits[0].opts.maxZoom, 14, "one helper next door does not zoom in to the house");
    });

    QUnit.test("nobody found: it goes back to the person", function (assert) {
        this.ctx._updateProviderMarkers([FAR]);
        this.ctx._updateProviderMarkers([]);
        assert.deepEqual(this.fits[1].points, [[52.52, 13.405]]);
    });

    QUnit.test("the same list again leaves a map the person moved alone", function (assert) {
        this.ctx._updateProviderMarkers([NEAR]);
        this.ctx._updateProviderMarkers([NEAR]);
        assert.strictEqual(this.fits.length, 1);
        this.ctx._updateProviderMarkers([NEAR, FAR]);
        assert.strictEqual(this.fits.length, 2, "a new list fits again");
    });

    QUnit.test("a new position moves the own pin and the map", function (assert) {
        this.ctx._updateProviderMarkers([NEAR]);
        this.loc = { lat: 52.7, lng: 13.1 };
        this.ctx._updateProviderMarkers([NEAR]);
        assert.deepEqual(this.markers[0].at, [52.7, 13.1]);
        assert.deepEqual(this.fits[1].points[0], [52.7, 13.1]);
    });

    QUnit.test("without a position nobody is told 'You are here'", function (assert) {
        this.loc = null; this.markers = []; this.fits = [];
        this.ctx._initMap();
        assert.strictEqual(this.markers.length, 0, "no own pin");
        assert.ok(this.view[1] < 8, "the whole country, not a street in some city");
        this.ctx._updateProviderMarkers([]);
        assert.strictEqual(this.fits.length, 0, "nobody to show: nothing to fit");
        this.ctx._updateProviderMarkers([NEAR, FAR]);
        assert.deepEqual(this.fits[0].points, [[52.53, 13.41], [52.76, 13.03]], "only the helpers");

        this.loc = USER_LOC;
        this.ctx._updateProviderMarkers([NEAR]);
        var oOwn = this.markers.filter(function (o) { return o.opts.alt === "You are here"; })[0];
        assert.ok(oOwn, "the pin comes with the position");
        this.loc = null;
        this.ctx._updateProviderMarkers([NEAR]);
        assert.ok(oOwn.removed, "and goes with it");
    });

    QUnit.test("a closed map is fitted once it opens", function (assert) {
        this.width = 0;
        this.ctx._updateProviderMarkers([NEAR]);
        assert.strictEqual(this.fits.length, 0);
        this.width = 400;
        this.ctx._updateProviderMarkers([NEAR]);
        assert.strictEqual(this.fits.length, 1);
    });

    QUnit.test("the own pin looks different, says what it is and covers nobody", function (assert) {
        this.ctx._updateProviderMarkers([NEAR]);
        var oOwn = this.markers[0], oHelper = this.markers[1];
        assert.ok(/^data:image\/svg/.test(oOwn.opts.icon.iconUrl), "its own picture");
        assert.strictEqual(oOwn.opts.alt, "You are here");
        assert.notOk(oOwn.opened, "the label stays closed until it is tapped");
        assert.ok(/1c7449/.test(oHelper.opts.icon.iconUrl), "helpers have the green pin");
        assert.notOk(/1a73e8|3b82f6/.test(oHelper.opts.icon.iconUrl), "nothing blue in it");
        assert.strictEqual(oHelper.opts.alt, NEAR.name || "", "and it carries the name");
    });

    // ── German texts on the helper card ───────────────────────────────────

    QUnit.module("MapMixin — helper card in German");

    QUnit.test("price, availability and distance", function (assert) {
        var oConfig = sap.ui.getCore().getConfiguration(), sBefore = oConfig.getLanguage();
        oConfig.setLanguage("de");
        try { assert.strictEqual(oDe.formatPriceDisplay({ rate: 18 }), "18\u00a0\u20ac/Std."); } finally { oConfig.setLanguage(sBefore); }
        assert.strictEqual(oDe.formatAvailabilityStatus({ availability: "all_day" }), "Verf\u00fcgbar");
        var vLoc = USER_LOC, oCtx = Object.assign({}, oDe, {
            getModel: function () { return { getProperty: function () { return vLoc; } }; }
        });
        assert.ok(/^0[.,]0 km entfernt$/.test(oCtx.formatDistance(USER_LOC)), oCtx.formatDistance(USER_LOC));
        assert.ok(/km entfernt$/.test(oCtx.formatHelperPlace(52.6, 13.4, "Hamburg")), "with a position: how far");
        assert.strictEqual(oCtx.formatHelperPlace(null, null, "Hamburg"), "Hamburg", "a helper without a place: the city");
        vLoc = null;
        assert.strictEqual(oCtx.formatHelperPlace(52.6, 13.4, "Hamburg"), "Hamburg", "my place is unknown: the city, no distance");
        assert.strictEqual(oCtx.formatHelperPlace(52.6, 13.4, null), "", "and nothing at all without a city");
    });

    QUnit.test("experience and initials", function (assert) {
        assert.strictEqual(oDe.formatYearsExperience(3), "3 Jahre Erfahrung");
        assert.strictEqual(oDe.formatYearsExperience(1), "1 Jahr Erfahrung");
        assert.strictEqual(oDe.formatYearsExperience(0), "", "zero years says nothing");
        assert.strictEqual(oDe.formatInitials("Test Tom"), "TT");
        assert.strictEqual(oDe.formatInitials("  ada "), "A");
        assert.strictEqual(oDe.formatInitials(null), "");
    });

    QUnit.module("MapMixin — rating summary and position");

    QUnit.test("the rating is written out with the number of reviews", function (assert) {
        assert.strictEqual(oEn.formatRatingSummary(4.7, 7), "4.7 (7)");
        assert.strictEqual(oEn.formatRatingSummary(5, 1), "5.0 (1)");
        assert.strictEqual(oEn.formatRatingSummary(5, 0), "", "nothing without reviews");
        assert.strictEqual(oEn.formatRatingSummary(null, undefined), "", "nothing for missing data");
    });

    QUnit.test("the map of the tasks uses the known position and does not ask for it", function (assert) {
        var fnReal = navigator.geolocation.getCurrentPosition, L = window.L, iAsked = 0, aCentre;
        var oDiv = document.createElement("div"); oDiv.id = "taskMap"; document.body.appendChild(oDiv);
        var oMap = { setView: function (a) { aCentre = a; return this; }, invalidateSize: function () {} };
        var oMarker = { addTo: function () { return this; }, bindPopup: function () { return this; } };
        window.L = { map: function () { return oMap; }, icon: function (o) { return o; }, marker: function () { return oMarker; } };
        navigator.geolocation.getCurrentPosition = function () { iAsked++; };
        try {
            MapMixin._initTaskMap.call({ _ownPin: MapMixin._ownPin, _centredMap: MapMixin._centredMap,
                getModel: function () { return { getProperty: function (s) { return s === "/user/location" ? { lat: 48.1, lng: 11.5 } : []; } }; },
                _createTileLayer: function () { return oMarker; }, _popupContent: function () {}, _mapText: function () {}, _updateTaskMarkers: function () {}
            });
        } finally { navigator.geolocation.getCurrentPosition = fnReal; window.L = L; oDiv.remove(); }
        assert.deepEqual([aCentre, iAsked], [[48.1, 11.5], 0]);
    });

    QUnit.test("a new position refreshes the list even though the map is closed", function (assert) {
        var mData = {}, iRefreshed = 0, fnReal = navigator.geolocation.getCurrentPosition;
        var oCtx = {
            getView: function () { return {}; },
            getModel: function () { return { setProperty: function (k, v) { mData[k] = v; } }; },
            _askPosition: MapMixin._askPosition,
            _refreshLocationNote: function () {},
            _refreshCurrentFilters: function () { iRefreshed++; }
        };
        navigator.geolocation.getCurrentPosition = function (fnOk) { fnOk({ coords: { latitude: 48.1, longitude: 11.5 } }); };
        try {
            MapMixin._locateUser.call(oCtx);
            MapMixin._locateUser.call(oCtx);
        } finally { navigator.geolocation.getCurrentPosition = fnReal; }
        assert.deepEqual(mData["/user/location"], { lat: 48.1, lng: 11.5 }, "position stored");
        assert.strictEqual(iRefreshed, 1, "list refreshed once; the position is asked for once");
    });
});
