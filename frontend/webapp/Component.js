sap.ui.define([
    "sap/ui/core/UIComponent",
    "helphub/model/models",
    "helphub/config",
    "helphub/model/StorageKeys",
    "helphub/model/KeyboardUse",
    "helphub/model/SelectDropdown"
], (UIComponent, models, Config, StorageKeys, KeyboardUse, SelectDropdown) => {
    "use strict";

    var API_BASE = Config.API_BASE; // TODO: replace with production URL before release

    // ── StorageHelper ──────────────────────────────────────────────────────────
    // Uses Cordova NativeStorage (iOS/Android) when available, falls back to
    // localStorage for browser/dev. Swap NativeStorage → cordova-plugin-secure-key-store
    // for encrypted Keychain/Keystore storage in production.
    // Synchronous mirror of the access token. StorageHelper.get is callback-based
    // (NativeStorage is async on Cordova), but the fetch wrapper below has to
    // attach the Authorization header synchronously, so every read and write of
    // the token keeps this in step.
    // Move pre-rebrand keys (helpmate_*, helphub_*, hh*) to helpado_* before
    // anything reads them, so existing sessions survive the rename.
    try { StorageKeys.migrate(window.localStorage); } catch (e) { /* ignore */ }

    // Web app (helpado.de): the session lives in httpOnly cookies the server
    // sets, so no token is ever held in page-readable storage. See config.js.
    var COOKIE_MODE = Config.AUTH_MODE === "cookie";
    var TOKEN_KEYS = ["helpado_access_token", "helpado_refresh_token"];
    // Token keys from every era, removed from localStorage on the web.
    var STALE_TOKEN_KEYS = TOKEN_KEYS.concat(["helpmate_token", "helphub_refresh_token", "hhToken", "token", "refreshToken"]);

    // The one session token a pre-cookie build left in localStorage, read once
    // so it can be swapped for cookies (see moveStoredSession) — then purged.
    var _sStoredRefresh = null;
    if (COOKIE_MODE) {
        try { _sStoredRefresh = localStorage.getItem("helpado_refresh_token"); } catch (e) { /* ignore */ }
    }

    function purgeStoredTokens() {
        STALE_TOKEN_KEYS.forEach(function (k) {
            try { localStorage.removeItem(k); } catch (e) { /* ignore */ }
        });
    }

    function readCookie(sName) {
        var m = document.cookie.match(new RegExp("(?:^|;\\s*)" + sName + "=([^;]*)"));
        return m ? decodeURIComponent(m[1]) : "";
    }

    var _sAccessToken = null;
    if (!COOKIE_MODE) {
        try { _sAccessToken = localStorage.getItem("helpado_access_token"); } catch (e) { /* ignore */ }
    }
    var _fnRefreshSession = function () { return Promise.resolve(null); };   // set once the fetch patch installs
    var _fnSessionEnded = function () {};   // the server no longer accepts this session; set by each start
    var _fnOnline = null;    // connection is back; replaced when the component starts again
    var _fnBackKey = null;   // Android back key; replaced when the component starts again

    var StorageHelper = {
        set: function(k, v) {
            // Cookie mode: tokens are never written to storage (a login response
            // carries none anyway); a stale copy is removed instead.
            if (COOKIE_MODE && TOKEN_KEYS.indexOf(k) !== -1) {
                try { localStorage.removeItem(k); } catch (e) { /* ignore */ }
                return;
            }
            if (k === "helpado_access_token") { _sAccessToken = v; }
            if (window.NativeStorage) {
                window.NativeStorage.setItem(k, v, function() {}, function() {});
            } else {
                localStorage.setItem(k, v);
            }
        },
        get: function(k, cb) {
            if (COOKIE_MODE && TOKEN_KEYS.indexOf(k) !== -1) { cb(null); return; }
            function done(v) {
                if (k === "helpado_access_token") { _sAccessToken = v; }
                cb(v);
            }
            if (window.NativeStorage) {
                // NativeStorage is async, so the rename is migrated on first read:
                // a missing new key falls back to its legacy name once, then moves.
                var sLegacy = StorageKeys.LEGACY[k];
                window.NativeStorage.getItem(k, done, function() {
                    if (!sLegacy) { done(null); return; }
                    window.NativeStorage.getItem(sLegacy, function (v) {
                        window.NativeStorage.setItem(k, v, function() {}, function() {});
                        window.NativeStorage.remove(sLegacy, function() {}, function() {});
                        done(v);
                    }, function () { done(null); });
                });
            } else {
                done(localStorage.getItem(k));
            }
        },
        remove: function(k) {
            if (k === "helpado_access_token") { _sAccessToken = null; }
            if (window.NativeStorage) {
                window.NativeStorage.remove(k, function() {}, function() {});
            } else {
                localStorage.removeItem(k);
            }
        },
        authMode: Config.AUTH_MODE,
        clear: function() {
            ["helpado_access_token", "helpado_refresh_token", "helpado_user_id"].forEach(function(k) {
                StorageHelper.remove(k);
            });
        }
    };

    return UIComponent.extend("helphub.Component", {
        metadata: {
            manifest: "json",
            interfaces: [
                "sap.ui.core.IAsyncContentCreation"
            ]
        },

        init() {
            // Also on every start (the module is loaded once per page): a legacy
            // key written by an older build in another tab still gets moved.
            try {
                if (StorageKeys.migrate(window.localStorage) > 0) {
                    _sAccessToken = localStorage.getItem("helpado_access_token");
                }
            } catch (e) { /* ignore */ }
            UIComponent.prototype.init.apply(this, arguments);

            // ── Authenticate every API call ────────────────────────────────────
            // The API used to take the caller's identity from the URL or request
            // body, so nothing needed a token. Now that it verifies a JWT, all 42
            // call sites need one — wrapping fetch once here does that without
            // touching each of them, and gives them refresh-on-401 too. Access
            // tokens last 15 minutes, so without the retry the app would start
            // failing a quarter of an hour into every session.
            if (!window.__hhFetchAuthPatched) {
                window.__hhFetchAuthPatched = true;
                var _fetch = window.fetch;

                function isApiCall(sUrl) {
                    return typeof sUrl === "string" &&
                        sUrl.indexOf("/api/") !== -1 &&
                        sUrl.indexOf("/api/auth/") === -1;
                }

                function isAuthCall(sUrl) {
                    return typeof sUrl === "string" && sUrl.indexOf("/api/auth/") !== -1;
                }

                function withAuth(oInit, sToken, sUrl) {
                    var oNext = Object.assign({}, oInit || {});
                    var oHeaders = Object.assign({}, (oInit && oInit.headers) || {});
                    if (COOKIE_MODE) {
                        // The browser sends the httpOnly cookies itself; a change
                        // must also carry the CSRF token (double submit).
                        oNext.credentials = "same-origin";
                        if (isAuthCall(sUrl)) { oHeaders["X-Auth-Mode"] = "cookie"; }
                        var sMethod = String(oNext.method || "GET").toUpperCase();
                        if (["GET", "HEAD", "OPTIONS"].indexOf(sMethod) === -1 && !oHeaders["X-CSRF-Token"]) {
                            var sCsrf = readCookie("helpado_csrf");
                            if (sCsrf) { oHeaders["X-CSRF-Token"] = sCsrf; }
                        }
                    } else if (sToken && !oHeaders.Authorization && !oHeaders.authorization) {
                        // Never overwrite a header a caller set deliberately.
                        oHeaders.Authorization = "Bearer " + sToken;
                    }
                    oNext.headers = oHeaders;
                    return oNext;
                }

                // Exchange the stored refresh token for a new access token.
                // Resolves to the token, or null. The session is cleared ONLY when
                // the server itself rejects the refresh token (401/403: expired,
                // revoked, account suspended). A rejected fetch (offline, weak
                // mobile link), a 5xx, or a non-JSON body (Railway's 502 page
                // during a redeploy) used to clear it too — every hiccup at app
                // open cost the user a fresh login email. Those now keep the
                // session; the next attempt simply tries again.
                var pRefresh = null;   // shared so a burst of 401s refreshes once

                // Cookie mode: the refresh token is the httpOnly cookie. Resolves
                // to "cookie" on success (the new access cookie is already set),
                // or null. Same rule as below: only the server's 401/403 ends it.
                function refreshFromCookie() {
                    return new Promise(function (resolve) {
                        if (!readCookie("helpado_csrf")) { _fnSessionEnded(); return resolve(null); }   // no session in this browser
                        _fetch(API_BASE + "/api/auth/refresh", withAuth({
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: "{}"
                        }, null, "/api/auth/refresh"))
                        .then(function (r) {
                                  if (r.status === 401 || r.status === 403) { _fnSessionEnded(); }
                                  resolve(r.ok ? "cookie" : null);
                              },
                              function () { resolve(null); });
                    });
                }

                function refreshOnce() {
                    if (pRefresh) { return pRefresh; }
                    if (COOKIE_MODE) {
                        pRefresh = refreshFromCookie().then(function (s) { pRefresh = null; return s; });
                        return pRefresh;
                    }
                    pRefresh = new Promise(function (resolve) {
                        StorageHelper.get("helpado_refresh_token", function (sRefresh) {
                            if (!sRefresh) { _fnSessionEnded(); return resolve(null); }
                            _fetch(API_BASE + "/api/auth/refresh", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ refreshToken: sRefresh })
                            })
                            .then(function (r) {
                                if (r.status === 401 || r.status === 403) {
                                    StorageHelper.clear();          // the server said no
                                    _fnSessionEnded();
                                    return null;
                                }
                                if (!r.ok) { return null; }         // 5xx: keep the session
                                return r.json().then(function (d) {
                                    if (d && d.success && d.accessToken) {
                                        StorageHelper.set("helpado_access_token", d.accessToken);
                                        return d.accessToken;
                                    }
                                    return null;
                                }, function () { return null; });   // not JSON: keep the session
                            })
                            .then(resolve, function () { resolve(null); });   // network: keep the session
                        });
                    }).then(function (sToken) {
                        pRefresh = null;
                        return sToken;
                    });
                    return pRefresh;
                }
                _fnRefreshSession = refreshOnce;   // module-level: the patch runs once, components start many times (OPA5)

                window.fetch = function (input, init) {
                    if (COOKIE_MODE && isAuthCall(input)) {
                        // Login, refresh, logout, /me: cookie headers, no retry loop.
                        return _fetch.call(this, input, withAuth(init, null, input));
                    }
                    if (!isApiCall(input)) {
                        return _fetch.call(this, input, init);
                    }
                    var that = this;
                    return _fetch.call(that, input, withAuth(init, _sAccessToken, input))
                        .then(function (oRes) {
                            if (oRes.status !== 401) { return oRes; }
                            return refreshOnce().then(function (sToken) {
                                if (!sToken) { return oRes; }
                                return _fetch.call(that, input, withAuth(init, sToken, input));
                            });
                        });
                };
            }

            // While the app was open the page used to stay and just stop updating.
            // The dashboard signs out and says why (Dashboard.controller _onSessionEnded).
            var oComponent = this;
            _fnSessionEnded = function () {
                var oData = oComponent.getModel("appData");
                if (oData && oData.getProperty("/isLoggedIn")) { oComponent.getEventBus().publish("session", "ended"); }
            };

            KeyboardUse.follow(document);
            SelectDropdown.apply();   // before the views create their lists

            // Hide the bottom navigation bar whenever ANY dialog is open. Even a
            // full-screen (stretch) dialog was letting the fixed bottom nav show
            // through/underneath. Toggle a body class on Dialog open/close; CSS then
            // hides .hhBottomNav while a dialog is up. Counter handles stacked dialogs.
            sap.ui.require(["sap/m/Dialog", "sap/m/InstanceManager"], function (Dialog, InstanceManager) {
                // Patch the prototype once only. init() runs for every component
                // instance, so re-wrapping stacked wrappers each with their own
                // private counter.
                if (Dialog.prototype._hhNavTogglePatched) { return; }
                Dialog.prototype._hhNavTogglePatched = true;

                // Derive the state from the dialogs that are actually open rather
                // than from a counter. A dialog that is destroyed instead of closed
                // never ran close(), so the old counter never returned to zero and
                // the bottom nav stayed hidden until a reload. Destroyed instances
                // can linger in InstanceManager, so filter them out explicitly.
                function syncBottomNav() {
                    var bAnyOpen = InstanceManager.getOpenDialogs().some(function (oDialog) {
                        return oDialog && !oDialog.bIsDestroyed &&
                            typeof oDialog.isOpen === "function" && oDialog.isOpen();
                    });
                    document.body.classList.toggle("hhDialogOpen", bAnyOpen);
                }

                var fnOpen = Dialog.prototype.open;
                var fnExit = Dialog.prototype.exit;

                Dialog.prototype.open = function () {
                    // afterClose fires once the close animation has finished and the
                    // dialog has left InstanceManager — more reliable than wrapping
                    // close(), which runs before either happens.
                    this.attachEventOnce("afterClose", syncBottomNav);
                    var vResult = fnOpen.apply(this, arguments);
                    syncBottomNav();
                    return vResult;
                };

                Dialog.prototype.exit = function () {
                    var vResult = fnExit ? fnExit.apply(this, arguments) : undefined;
                    syncBottomNav();
                    return vResult;
                };
            });

            // Android hardware Back button (Cordova). Default behaviour popped the
            // router history back to the login page. Handle it: close an open
            // dialog/popover first, then step back within the in-app NavContainer,
            // and on the main page require a double-tap to exit — never navigate to login.
            sap.ui.require([
                "sap/m/InstanceManager", "sap/ui/core/Element", "sap/m/MessageToast"
            ], function (InstanceManager, Element, MessageToast) {
                var iLastBack = 0;
                // One handler only, also when the component starts again.
                if (_fnBackKey) { document.removeEventListener("backbutton", _fnBackKey, false); }
                _fnBackKey = function () {
                    if (InstanceManager.hasOpenDialog()) {
                        var aDlg = InstanceManager.getOpenDialogs();
                        var oTop = aDlg[aDlg.length - 1];
                        // As UI5 does for the Escape key: the window itself may say no. Closing it
                        // directly let people skip the terms and the question for their name.
                        var fnEscape = oTop.getEscapeHandler && oTop.getEscapeHandler();
                        if (fnEscape) {
                            new Promise(function (resolve, reject) { fnEscape({ resolve: resolve, reject: reject }); })
                                .then(function () { oTop.close(); }, function () { /* it stays open */ });
                        } else { oTop.close(); }
                        return;
                    }
                    // UI5 lists its short messages (MessageToast) here too. They are no controls, and
                    // must not use up the press: "press back again" would never leave the app.
                    var aPopovers = InstanceManager.getOpenPopovers().filter(function (o) {
                        return o.isA && o.isA("sap.ui.core.Control");
                    });
                    if (aPopovers.length) {
                        aPopovers.forEach(function (o) { o.close(); });
                        return;
                    }
                    // There are more containers (the app itself, an empty one in App.view), and
                    // which comes first depends on how the app started. Take the one with the pages,
                    // and only if it is on the screen.
                    var oNav = Element.registry.filter(function (el) {
                        return el.isA && el.isA("sap.m.NavContainer") && el.getDomRef() && el.getPages().some(function (oPage) {
                            return /dashboardPage$/.test(oPage.getId());
                        });
                    })[0];
                    if (oNav && oNav.getCurrentPage() && !/dashboardPage$/.test(oNav.getCurrentPage().getId())) {
                        // The same as the arrow on the page, which asks about unsaved changes.
                        oNav.getCurrentPage().fireNavButtonPress();
                        return;
                    }
                    var iNow = Date.now();
                    if (iNow - iLastBack < 2000) {
                        if (navigator.app && navigator.app.exitApp) { navigator.app.exitApp(); }
                    } else {
                        iLastBack = iNow;
                        MessageToast.show(that.getModel("i18n").getResourceBundle().getText("pressBackAgain"));
                    }
                };
                document.addEventListener("backbutton", _fnBackKey, false);
            });

            const oDeviceModel = models.createDeviceModel();
            this.setModel(oDeviceModel, "device");

            // Cordova WebView (the packaged APK) does not reliably report as a "phone",
            // so dialogs bound to stretch="{device>/system/phone}" stayed as floating
            // modals (bottom nav showing through, content clipped). Force phone mode once
            // Cordova is ready — deviceready always fires in the APK — and also on resize
            // for narrow non-Cordova viewports. setProperty re-evaluates the bindings, so
            // even already-loaded dialogs update.
            const forcePhone = function () {
                oDeviceModel.setProperty("/system/phone", true);
                oDeviceModel.setProperty("/system/desktop", false);
            };
            document.addEventListener("deviceready", forcePhone, false);
            // Dialogs fill the screen on a phone and are a normal window otherwise, so
            // a browser window that was narrow once must get its real type back.
            const oRealSystem = { phone: !!oDeviceModel.getProperty("/system/phone"), desktop: !!oDeviceModel.getProperty("/system/desktop") };
            const applyNarrow = function () {
                if (window.cordova) { forcePhone(); return; }
                // Only the layout follows the width. "desktop" stays true on a computer:
                // UI5 switches the arrow keys, Enter and the Tab loop of windows off without
                // it, and a computer at 200% zoom has a narrow window too.
                oDeviceModel.setProperty("/system/phone", oRealSystem.phone || !!(window.innerWidth && window.innerWidth <= 820));
                oDeviceModel.setProperty("/system/desktop", oRealSystem.desktop);
            };
            applyNarrow();
            window.addEventListener("resize", applyNarrow);

            // Create appData BEFORE router so the magic-link flag is readable
            // by Login.view the moment the router renders it.
            const oAppData = models.createAppDataModel();
            this.setModel(oAppData, "appData");

            // Overwrite service icons with sap-icon:// paths regardless of what models.js cached
            var SERVICE_ICONS = {
                "Cleaning":     "sap-icon://home-share",
                "Gardening":    "sap-icon://tree",
                "Handyman":     "sap-icon://wrench",
                "Babysitting":  "sap-icon://group",
                "Elder Care":   "sap-icon://heart",
                "Pet Care":     "sap-icon://customer",
                "Transport":    "sap-icon://car-rental",
                "Groceries":    "sap-icon://basket",
                "Cooking":      "sap-icon://meal",
                "Massage":      "sap-icon://physical-activity",
                "Math Tuition": "sap-icon://education",
                "IT Support":   "sap-icon://laptop"
            };
            var aServices = oAppData.getProperty("/services") || [];
            aServices.forEach(function(s) {
                if (SERVICE_ICONS[s.name]) s.icon = SERVICE_ICONS[s.name];
            });
            oAppData.setProperty("/services", aServices);

            // Expose StorageHelper globally so all controllers can use it
            window.HelpadoStorage = StorageHelper;

            // ── Session check + magic-link pick-up (BEFORE router.initialize) ──
            // Always set magicLinkProcessing=true so the Login view shows a
            // "Resuming your session…" screen instead of flashing the email form
            // while the async token check runs. It is cleared to false as soon as
            // we know whether the user has a valid session or not.
            oAppData.setProperty("/magicLinkProcessing", true);

            var oUrlParams    = new URLSearchParams(window.location.search);
            var sMagicAccess  = oUrlParams.get("accessToken");
            var sMagicRefresh = oUrlParams.get("refreshToken");
            if (sMagicAccess && !COOKIE_MODE) {
                // Bearer builds only. On the web the magic link now sets cookies
                // and redirects to /?login=magic with no token in the URL.
                StorageHelper.set("helpado_access_token", sMagicAccess);
                if (sMagicRefresh) StorageHelper.set("helpado_refresh_token", sMagicRefresh);
            }
            if (oUrlParams.get("start") === "help") {
                // "I want to help" on the landing page. The sign-in link loads the page
                // anew, so it is kept with its time; the dashboard picks it up.
                try { localStorage.setItem(StorageKeys.KEYS.START_HELPING, String(Date.now())); } catch (e) { /* storage blocked */ }
            }
            if (sMagicAccess || oUrlParams.has("login") || oUrlParams.has("start")) {
                // Never leave a token (or the marker) in the address bar or history.
                window.history.replaceState({}, "", window.location.pathname);
            }

            this.getRouter().initialize();

            var oRouter = this.getRouter();

            // ── Apply user data to model after successful auth ─────────────────
            function applyUser(u) {
                var sAvatar = u.avatar || "";
                if (sAvatar) {
                    if (sAvatar.indexOf("://") === -1) {
                        sAvatar = API_BASE + sAvatar;
                    } else if (sAvatar.indexOf("localhost") !== -1 || sAvatar.indexOf("127.0.0.1") !== -1) {
                        try { sAvatar = API_BASE + new URL(sAvatar).pathname; } catch(e) { sAvatar = ""; }
                    }
                }

                // Derive initials from the user's display name so the header
                // Avatar always shows something meaningful when no photo is set.
                var sName     = u.name || "";
                var sInitials = sName
                    .split(" ")
                    .filter(Boolean)
                    .map(function(p) { return p[0].toUpperCase(); })
                    .join("")
                    .substring(0, 2) || "?";

                oAppData.setProperty("/user/id",       u.id || "");
                oAppData.setProperty("/user/name",     sName);
                oAppData.setProperty("/user/nameMissing", !!u.name_missing);
                oAppData.setProperty("/user/onMap",    u.lat != null && u.lng != null);
                oAppData.setProperty("/user/email",    u.email || "");
                oAppData.setProperty("/user/photo",    sAvatar);
                oAppData.setProperty("/user/initials", sInitials);
                oAppData.setProperty("/user/bio",      u.bio       || "");
                oAppData.setProperty("/user/phone",    u.phone     || "");
                oAppData.setProperty("/user/languages", u.languages || "");
                oAppData.setProperty("/user/years",    u.years     || 0);
                oAppData.setProperty("/user/rate",     u.rate      || 0);
                oAppData.setProperty("/user/availability",      (u.availability       || "").split(",").filter(Boolean));
                oAppData.setProperty("/user/availabilityFlags", models.availabilityFlags(u.availability));
                oAppData.setProperty("/user/acceptsBookings",   models.acceptsBookings(u.accepts_bookings));
                oAppData.setProperty("/user/serviceCategories", (u.service_categories || "").split(",").filter(Boolean));
                oAppData.setProperty("/user/address/street",      u.street_name   || "");
                oAppData.setProperty("/user/address/houseNumber", u.street_number || "");
                oAppData.setProperty("/user/address/city",        u.city          || "");
                oAppData.setProperty("/user/address/state",       u.state         || "");
                oAppData.setProperty("/user/address/country",     u.country       || "");
                oAppData.setProperty("/user/address/postalCode",  u.pincode       || "");
                // Saved-address coordinates are the map's fallback when GPS is denied.
                // A real GPS fix always wins, whichever of the two arrives first.
                if (u.lat != null && u.lng != null && oAppData.getProperty("/user/locationSource") !== "gps") {
                    oAppData.setProperty("/user/location", { lat: parseFloat(u.lat), lng: parseFloat(u.lng) });
                    oAppData.setProperty("/user/locationSource", "profile");
                } else if (oAppData.getProperty("/user/locationSource") === "profile") {
                    // The address of whoever was signed in here before.
                    oAppData.setProperty("/user/location", null);
                    oAppData.setProperty("/user/locationSource", "");
                }
                oAppData.setProperty("/user/role",           u.role          || "Customer");
                oAppData.setProperty("/user/terms_accepted_at", u.terms_accepted_at || "");
                oAppData.setProperty("/user/terms_version",     u.terms_version     || "");
                oAppData.setProperty("/isLoggedIn",           true);
                oAppData.setProperty("/bootFailed",           false);
                oAppData.setProperty("/magicLinkProcessing", false);
                oRouter.navTo("dashboard", {}, true);
            }

            // ── Auto-login on app open ─────────────────────────────────────────
            // Access tokens last 15 minutes, so almost every open goes through
            // a refresh. Only a 401/403 from the server ends the session (see
            // refreshOnce). A network error or 5xx — offline, a weak mobile
            // link, Railway mid-redeploy — is retried with backoff; if the
            // server stays unreachable we land on the login page WITH the
            // session kept, so the next open signs in without a code.
            var that = this;
            var BOOT_RETRY_MS = window.__hhBootRetryMs || [2000, 4000, 8000];   // tests shorten the backoff

            function settle() { oAppData.setProperty("/magicLinkProcessing", false); }

            // The server did not answer, the session is still there: the sign-in page says so
            // and offers "Try again" (Login.view.xml). It also starts by itself once the
            // phone is online again. Before, only closing the app helped.
            function unreachable() {
                oAppData.setProperty("/bootFailed", true);
                settle();
            }
            this.retryBoot = function () {
                if (!oAppData.getProperty("/bootFailed") || oAppData.getProperty("/isLoggedIn")) { return; }
                oAppData.setProperty("/bootFailed", false);
                oAppData.setProperty("/magicLinkProcessing", true);
                resume();
            };
            if (_fnOnline) { window.removeEventListener("online", _fnOnline); }
            _fnOnline = this.retryBoot;
            window.addEventListener("online", _fnOnline);

            function resume() {
                if (COOKIE_MODE) {
                    // The readable CSRF cookie lives exactly as long as the session:
                    // without it there is nothing to resume, so skip the round trip.
                    if (!readCookie("helpado_csrf")) { settle(); return; }
                    bootWithToken("cookie", 0);
                    return;
                }
                StorageHelper.get("helpado_access_token", function(sToken) {
                    if (!sToken) {
                        settle();
                        return; // no session — stay on login
                    }
                    bootWithToken(sToken, 0);
                });
            }

            function fetchMe(sToken) {
                return fetch(API_BASE + "/api/auth/me",
                    COOKIE_MODE ? {} : { headers: { "Authorization": "Bearer " + sToken } }
                ).then(function (r) {
                    if (r.status === 401 || r.status === 403) { return { unauthorized: true }; }
                    if (!r.ok) { throw new Error("me " + r.status); }
                    return r.json();
                });
            }

            function bootWithToken(sToken, iAttempt) {
                return fetchMe(sToken).then(function (oData) {
                    if (oData && oData.unauthorized) {
                        // Access token expired — refresh, then try /me again.
                        return _fnRefreshSession().then(function (sNew) {
                            if (!sNew) {
                                // Refused by the server (session cleared), or not reached.
                                if (COOKIE_MODE) { return readCookie("helpado_csrf") ? unreachable() : settle(); }
                                return StorageHelper.get("helpado_refresh_token", function (s) { if (s) { unreachable(); } else { settle(); } });
                            }
                            return fetchMe(sNew).then(function (oAgain) {
                                if (oAgain && oAgain.success) { applyUser(oAgain.user); }
                                else { settle(); }
                            });
                        });
                    }
                    if (oData && oData.success) { applyUser(oData.user); }
                    else { settle(); }
                }).catch(function () {
                    // Transient: keep the session, try again shortly.
                    if (iAttempt < BOOT_RETRY_MS.length) {
                        return new Promise(function (resolve) {
                            setTimeout(function () { resolve(bootWithToken(sToken, iAttempt + 1)); }, BOOT_RETRY_MS[iAttempt]);
                        });
                    }
                    unreachable();
                });
            }
            this._bootWithToken = bootWithToken;

            if (COOKIE_MODE) {
                // A browser signed in by an older build still holds its refresh
                // token in localStorage: swap it for cookies once (the server
                // sets them), then remove every stored token either way.
                var pMoved = _sStoredRefresh
                    ? fetch(API_BASE + "/api/auth/refresh", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ refreshToken: _sStoredRefresh })
                      }).then(function (r) {
                          // Keep the stored token on a transient failure so the
                          // next open can try again; drop it once the server answered.
                          if (r.ok || r.status === 401 || r.status === 403) { purgeStoredTokens(); }
                      }, function () { /* offline: try again next open */ })
                    : Promise.resolve(purgeStoredTokens());
                pMoved.then(resume);
            } else {
                resume();
            }

            // Use the position from the start only if it was allowed before. The question
            // itself comes with the helper search, where the reason is clear (MapMixin).
            if (navigator.geolocation && navigator.permissions && navigator.permissions.query) {
                navigator.permissions.query({ name: "geolocation" }).then(function (oState) {
                    if (oState.state !== "granted") { return; }
                    navigator.geolocation.getCurrentPosition(function (pos) {
                        oAppData.setProperty("/user/location", {
                            lat: pos.coords.latitude,
                            lng: pos.coords.longitude
                        });
                        oAppData.setProperty("/user/locationSource", "gps");
                    }, function () { /* the saved address stays */ });
                }).catch(function () { /* not supported: asked in the search */ });
            }
        }
    });
});