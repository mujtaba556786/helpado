/**
 * OPA5 Journey — the saved session survives everything except the server
 * saying "no".
 *
 * Access tokens last 15 minutes, so nearly every app open refreshes. The old
 * boot code cleared BOTH tokens whenever the refresh call failed for any
 * reason — a rejected fetch (offline, weak mobile link), a 5xx, or Railway's
 * 502 HTML page mid-redeploy — so the next open showed the login screen and
 * sent another code email. Only a 401/403 from the server may end a session.
 */
sap.ui.define([
    "sap/ui/test/opaQunit",
    "sap/ui/test/Opa5",
    "helphub/test/mockdata/data",
    "helphub/test/mockserver/MockServer"
], function (opaTest, Opa5, MockData, MockServer) {
    "use strict";

    var CTX;   // cheap way to reach the running component's appData model

    QUnit.module("Session — kept through network errors, ended only by the server", {
        before: function () {
            MockServer.start();
            window.__hhBootRetryMs = [50, 50, 50];   // 3 quick retries instead of 2s/4s/8s
        },
        beforeEach: function () { MockServer.clearOverrides(); },
        after: function () {
            MockServer.clearOverrides();
            delete window.__hhBootRetryMs;
            MockServer.stop();
        }
    });

    function tokensInStorage() {
        return { access: localStorage.getItem("helpado_access_token"), refresh: localStorage.getItem("helpado_refresh_token") };
    }

    // Waits until Component.js has finished its auto-login attempt, i.e.
    // /magicLinkProcessing went back to false (or the user was applied).
    function whenBootSettled(Then, fnAssert) {
        Then.waitFor({
            controlType: "sap.ui.core.mvc.View",
            check: function (aViews) {
                var oModel = aViews[0] && aViews[0].getModel("appData");
                return !!oModel && oModel.getProperty("/magicLinkProcessing") === false;
            },
            success: function (aViews) { fnAssert(aViews[0].getModel("appData")); },
            errorMessage: "App never finished its auto-login attempt"
        });
    }

    opaTest("Server unreachable at open (network error): session is KEPT, login page shows, no logout", function (Given, When, Then) {
        localStorage.setItem("helpado_access_token", MockData.ACCESS_TOKEN);
        localStorage.setItem("helpado_refresh_token", MockData.REFRESH_TOKEN);
        var iMeCalls = 0;
        MockServer.override("/api/auth/me",      function () { iMeCalls++; return MockServer.networkError(); });
        MockServer.override("/api/auth/refresh", function () { return MockServer.networkError(); });

        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        whenBootSettled(Then, function (oModel) {
            var o = tokensInStorage();
            Opa5.assert.strictEqual(o.refresh, MockData.REFRESH_TOKEN, "refresh token still in storage after the server could not be reached");
            Opa5.assert.strictEqual(o.access, MockData.ACCESS_TOKEN, "access token still in storage");
            Opa5.assert.ok(iMeCalls >= 4, "/me was retried with backoff before giving up (" + iMeCalls + " attempts)");
            Opa5.assert.ok(!oModel.getProperty("/user/id"), "no user applied — the app waits on the login page, session intact");
        });
        Then.iTeardownMyUIComponent();
    });

    ["Try again", "the connection coming back"].forEach(function (sWay, i) {
        opaTest("Server unreachable at open: " + sWay + " opens the app without closing it", function (Given, When, Then) {
            localStorage.setItem("helpado_access_token", MockData.ACCESS_TOKEN);
            localStorage.setItem("helpado_refresh_token", MockData.REFRESH_TOKEN);
            MockServer.override("/api/auth/me", function () { return MockServer.networkError(); });
            Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });
            When.waitFor({ id: "retryButton", viewName: "helphub.view.Login", success: function (o) {
                Opa5.assert.ok(o.getDomRef().closest("[id$=stepRetry]").innerText.indexOf(o.getText()) > 20, "The page says what happened, above the button");
                o.firePress();
            }, errorMessage: "No way to try again" });
            // Still no connection: the button must come back, not an endless wait.
            When.waitFor({ id: "retryButton", viewName: "helphub.view.Login", success: function (o) {
                Opa5.assert.ok(true, "Failed once more, the button is there again");
                MockServer.clearOverrides();
                if (i) { window.dispatchEvent(new Event("online")); } else { o.firePress(); }
            }, errorMessage: "The button did not come back" });
            Then.waitFor({ id: "dashboardPage", viewName: "helphub.view.Dashboard", success: function (o) {
                Opa5.assert.strictEqual(o.getModel("appData").getProperty("/user/id"), MockData.USER.id, "Signed in again, no code needed");
                Opa5.assert.notOk(o.getModel("appData").getProperty("/bootFailed"), "and nothing left to retry");
            }, errorMessage: "The app did not open" });
            Then.iTeardownMyUIComponent();
        });
    });

    opaTest("Access token expired and the refresh answers 502 HTML (Railway mid-redeploy): session is KEPT", function (Given, When, Then) {
        localStorage.setItem("helpado_access_token", MockData.ACCESS_TOKEN);
        localStorage.setItem("helpado_refresh_token", MockData.REFRESH_TOKEN);
        MockServer.override("/api/auth/me",      function () { return MockServer.respond({ success: false, error: "expired" }, 401); });
        MockServer.override("/api/auth/refresh", function () { return MockServer.respondHtml(502, "<html><body>Application failed to respond</body></html>"); });

        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        whenBootSettled(Then, function () {
            Opa5.assert.strictEqual(tokensInStorage().refresh, MockData.REFRESH_TOKEN, "a 502 with an HTML body does not end the session");
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Access token expired and the refresh answers 500 JSON: session is KEPT", function (Given, When, Then) {
        localStorage.setItem("helpado_access_token", MockData.ACCESS_TOKEN);
        localStorage.setItem("helpado_refresh_token", MockData.REFRESH_TOKEN);
        MockServer.override("/api/auth/me",      function () { return MockServer.respond({ success: false }, 401); });
        MockServer.override("/api/auth/refresh", function () { return MockServer.respond({ success: false, error: "db down" }, 500); });

        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        whenBootSettled(Then, function () {
            Opa5.assert.strictEqual(tokensInStorage().refresh, MockData.REFRESH_TOKEN, "a 5xx does not end the session");
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("The server rejects the refresh token (401): session is CLEARED — the one case that must log out", function (Given, When, Then) {
        localStorage.setItem("helpado_access_token", MockData.ACCESS_TOKEN);
        localStorage.setItem("helpado_refresh_token", MockData.REFRESH_TOKEN);
        MockServer.override("/api/auth/me",      function () { return MockServer.respond({ success: false }, 401); });
        MockServer.override("/api/auth/refresh", function () { return MockServer.respond({ success: false, error: "Refresh token revoked or expired" }, 401); });

        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        whenBootSettled(Then, function () {
            var o = tokensInStorage();
            Opa5.assert.strictEqual(o.refresh, null, "refresh token removed after the server refused it");
            Opa5.assert.strictEqual(o.access, null, "access token removed too");
        });
        Then.iTeardownMyUIComponent();
    });

    function openThen(Given, When, oRefresh) {
        localStorage.setItem("helpado_access_token", MockData.ACCESS_TOKEN);
        localStorage.setItem("helpado_refresh_token", MockData.REFRESH_TOKEN);
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });
        When.waitFor({ id: "dashboardPage", viewName: "helphub.view.Dashboard", success: function (o) {
            while (!o.getController) { o = o.getParent(); }
            var c = o.getController();
            c.onOpenPostTask();
            MockServer.override("/unread-count", function () { return MockServer.respond({ success: false }, 401); });
            MockServer.override("/api/auth/refresh", oRefresh);
            setTimeout(function () { c._loadNotificationCount(); c._loadUnreadDmCount(); }, 600);   // what runs every 30 seconds
        }, errorMessage: "Not signed in at the start" });
    }

    opaTest("The session ends while the app is open: back to the sign-in page, with the reason", function (Given, When, Then) {
        openThen(Given, When, function () { return MockServer.respond({ success: false }, 401); });
        Then.waitFor({ id: "signInButton", viewName: "helphub.view.Login", check: function (o) { return !o.getModel("appData").getProperty("/isLoggedIn"); }, success: function (o) {
            var oModel = o.getModel("appData"), sWant = o.getModel("i18n").getResourceBundle().getText("sessionExpiredShort");
            Opa5.assert.strictEqual(oModel.getProperty("/isLoggedIn"), false, "Signed out");
            Opa5.assert.strictEqual(tokensInStorage().refresh, null, "No session is kept");
            var aToasts = [].filter.call(document.querySelectorAll(".sapMMessageToast"), function (e) { return e.textContent === sWant; });
            Opa5.assert.strictEqual(aToasts.length, 1, "It says why, once, although two requests were refused");
        }, errorMessage: "The app stayed on the page" });
        Then.waitFor({ id: "signInButton", viewName: "helphub.view.Login", check: function () { return !document.querySelector(".sapMDialogOpen"); },
            success: function () { Opa5.assert.ok(true, "The open form does not cover the sign-in page"); }, errorMessage: "A window is still open" });
        // A toast closes by itself when the page changes; this one has to outlive that.
        var iSince = 0;
        Then.waitFor({ id: "signInButton", viewName: "helphub.view.Login",
            check: function () { iSince = iSince || Date.now(); return Date.now() - iSince > 1500; },
            success: function () {
                var aSeen = [].filter.call(document.querySelectorAll(".sapMMessageToast"), function (e) { return e.offsetWidth > 0 && parseFloat(getComputedStyle(e).opacity) > 0.9; });
                Opa5.assert.strictEqual(aSeen.length, 1, "The reason can still be read on the sign-in page");
            }, errorMessage: "The sign-in page went away" });
        Then.iTeardownMyUIComponent();
    });

    opaTest("The server cannot be reached while the app is open: nobody is signed out", function (Given, When, Then) {
        var iTried = 0;
        openThen(Given, When, function () { iTried++; return MockServer.networkError(); });
        Then.waitFor({ id: "dashboardPage", viewName: "helphub.view.Dashboard", check: function () { return iTried > 0; }, success: function (o) {
            Opa5.assert.strictEqual(o.getModel("appData").getProperty("/isLoggedIn"), true, "Still signed in");
            Opa5.assert.strictEqual(tokensInStorage().refresh, MockData.REFRESH_TOKEN, "The session is kept");
        }, errorMessage: "The refresh was not tried" });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Access token expired and the refresh succeeds: signed in without any code", function (Given, When, Then) {
        localStorage.setItem("helpado_access_token", "stale-access-token");
        localStorage.setItem("helpado_refresh_token", MockData.REFRESH_TOKEN);
        MockServer.override("/api/auth/me", function (sUrl, oOpts) {
            var sAuth = (oOpts && oOpts.headers && oOpts.headers.Authorization) || "";
            return sAuth.indexOf("stale-access-token") >= 0
                ? MockServer.respond({ success: false }, 401)
                : MockServer.respond({ success: true, user: MockData.USER });
        });

        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        Then.waitFor({
            controlType: "sap.ui.core.mvc.View",
            check: function (aViews) {
                var oModel = aViews[0] && aViews[0].getModel("appData");
                return !!oModel && oModel.getProperty("/user/id") === MockData.USER.id;
            },
            success: function () {
                Opa5.assert.strictEqual(localStorage.getItem("helpado_access_token"), MockData.ACCESS_TOKEN, "new access token stored from the refresh");
                Opa5.assert.strictEqual(localStorage.getItem("helpado_refresh_token"), MockData.REFRESH_TOKEN, "refresh token kept");
            },
            errorMessage: "User was not signed in after a successful refresh"
        });
        Then.iTeardownMyUIComponent();
    });
    opaTest("A session saved under the pre-rebrand keys (helpmate_token, helphub_refresh_token) stays signed in after the rename", function (Given, When, Then) {
        ["helpado_access_token", "helpado_refresh_token", "helpado_user_id"].forEach(function (k) { localStorage.removeItem(k); });
        localStorage.setItem("helpmate_token", MockData.ACCESS_TOKEN);
        localStorage.setItem("helphub_refresh_token", MockData.REFRESH_TOKEN);
        localStorage.setItem("helpmate_user_id", MockData.USER.id);

        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        Then.waitFor({
            controlType: "sap.ui.core.mvc.View",
            check: function (aViews) {
                var oModel = aViews[0] && aViews[0].getModel("appData");
                return !!oModel && oModel.getProperty("/user/id") === MockData.USER.id;
            },
            success: function () {
                Opa5.assert.ok(true, "signed in from the legacy keys without a new login code");
                Opa5.assert.strictEqual(localStorage.getItem("helpado_refresh_token"), MockData.REFRESH_TOKEN, "refresh token now under helpado_refresh_token");
                Opa5.assert.strictEqual(localStorage.getItem("helpmate_token"), null, "legacy helpmate_token removed");
                Opa5.assert.strictEqual(localStorage.getItem("helphub_refresh_token"), null, "legacy helphub_refresh_token removed");
            },
            errorMessage: "User was not signed in from the legacy storage keys"
        });
        Then.iTeardownMyUIComponent();
    });
});
