sap.ui.define([], function () {
    "use strict";

    // Where the API lives, and how the app proves who it is.
    //
    // The packaged mobile app (Cordova, origin http://localhost or app://localhost)
    // and local UI5 development (ui5 serve on :8080) call the API on another
    // origin and send a Bearer token kept in device storage.
    //
    // The web app served BY the API server (helpado.de, the old Railway address,
    // or a local backend on :3000/:3100) calls its own origin and is signed in
    // with httpOnly cookies, so no page script can ever read a token.
    var REMOTE_API = "https://helphub-production.up.railway.app";
    var SAME_ORIGIN_HOSTS = [
        "helpado.de", "www.helpado.de", "helphub-production.up.railway.app",
        "localhost:3000", "localhost:3100", "127.0.0.1:3000", "127.0.0.1:3100"
    ];

    function servedByApi(oLocation) {
        if (!oLocation || !/^https?:$/.test(oLocation.protocol)) { return false; }
        return SAME_ORIGIN_HOSTS.indexOf(String(oLocation.host).toLowerCase()) !== -1;
    }

    var bCookie = servedByApi(typeof window !== "undefined" ? window.location : null);

    return {
        API_BASE: bCookie ? "" : REMOTE_API,
        // "cookie" on the web (httpOnly session cookies + CSRF header),
        // "bearer" in the mobile app and in local UI5 development.
        AUTH_MODE: bCookie ? "cookie" : "bearer",
        servedByApi: servedByApi,           // exposed for the unit test
        // Where Contact Support sends mail. Kept here rather than inline in a
        // controller so it is changed in one place — note it ships in the client
        // and is therefore public, so use a support address, not a personal one.
        SUPPORT_EMAIL: "mujtabaahmed556@gmail.com",
        // Map tiles. Two providers have already been burned, and both fail the
        // same way — a placeholder IMAGE served with HTTP 200, so a status check
        // proves nothing; look at the pixels:
        //   - tile.openstreetmap.org serves a "403 Access blocked" tile (plus an
        //     x-blocked header) to Chrome-family user agents that send no
        //     Referer, which is what the Android WebView did.
        //   - CARTO's basemaps now need an API key and watermark every tile
        //     with "API KEY REQUIRED".
        // Esri's World Street Map is key-free, needs neither UA nor Referer,
        // and asks only for attribution. Note the {z}/{y}/{x} order.
        MAP_TILES: {
            url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
            attribution: "Tiles &copy; <a href=\"https://www.esri.com/\">Esri</a> &mdash; Esri, HERE, Garmin, FAO, NOAA, USGS, &copy; <a href=\"https://www.openstreetmap.org/copyright\">OpenStreetMap</a> contributors",
            maxZoom: 19
        }
    };
});
