sap.ui.define([
    "sap/ui/test/opaQunit",
    "sap/ui/test/Opa5",
    "sap/ui/test/actions/Press",
    "sap/ui/qunit/QUnitUtils",
    "sap/ui/events/KeyCodes",
    "helphub/test/mockserver/MockServer"
], function (opaTest, Opa5, Press, QUtils, KeyCodes, MockServer) {
    "use strict";

    var VIEW = "helphub.view.Login";

    QUnit.module("Login — brand artwork and copy", {
        before: function () {
            MockServer.start();
            // MockServer seeds a token so the other journeys land on the dashboard.
        },
        // The Login view only renders when the app starts signed out, and two of the
        // tests below sign in.
        beforeEach: function () {
            localStorage.removeItem("helpado_access_token");
            localStorage.removeItem("helpado_refresh_token");
            localStorage.removeItem("helpado_user_id");
        },
        afterEach: function () { MockServer.clearOverrides(); },
        after: function () { MockServer.stop(); }
    });

    opaTest("The browser may fill in the e-mail address and the code; links are 44px high", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });
        Then.waitFor({ id: "emailInput", viewName: VIEW, success: function (o) {
            Opa5.assert.strictEqual(o.getFocusDomRef().autocomplete, "email", "E-mail");
            var oMain = o.getDomRef().closest("[role=main]");
            Opa5.assert.ok(oMain && oMain.querySelectorAll("h1").length === 1, "in the main area, below one h1");
        } });
        ["loginImprintLink", "loginPrivacyLink"].forEach(function (sId) {
            Then.waitFor({ id: sId, viewName: VIEW, success: function (o) { Opa5.assert.ok(o.getDomRef().offsetHeight >= 44, sId + ": " + o.getDomRef().offsetHeight + "px"); } });
        });
        When.waitFor({ id: "stepLinkSent", viewName: VIEW, visible: false, success: function (o) { o.setVisible(true); } });
        Then.waitFor({ id: "otpInput", viewName: VIEW, success: function (o) { Opa5.assert.strictEqual(o.getFocusDomRef().autocomplete, "one-time-code", "Code"); } });
        Then.iTeardownMyUIComponent();
    });

    // ── Legal footer ─────────────────────────────────────────────────────────
    // § 5 DDG: the Impressum has to be reachable without an account. Settings
    // only exists behind the login, so the login card carries the links.

    opaTest("Login card links to the Impressum and Privacy Policy, and the Impressum link opens it", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        Then.waitFor({
            id: "loginLegalLinks",
            viewName: VIEW,
            success: function (oBox) {
                var aTexts = oBox.findAggregatedObjects(true, function (oCtrl) {
                    return oCtrl.isA("sap.m.Link");
                }).map(function (oLink) { return oLink.getText(); });
                Opa5.assert.ok(aTexts.some(function (t) { return /Impressum/i.test(t); }),
                    "an Impressum link is on the login card (" + aTexts.join(" | ") + ")");
                Opa5.assert.ok(aTexts.some(function (t) { return /Privacy|Datenschutz/i.test(t); }),
                    "a Privacy Policy link is on the login card");
            },
            errorMessage: "loginLegalLinks not rendered on the Login view"
        });

        When.waitFor({
            id: "loginImprintLink",
            viewName: VIEW,
            actions: new Press(),
            errorMessage: "Impressum link not found on the login card"
        });

        Then.waitFor({
            controlType: "sap.m.Dialog",
            matchers: function (oDialog) {
                if (oDialog.getTitle() !== "Impressum" || !oDialog.isOpen()) { return false; }
                var oDom = oDialog.getDomRef();
                var oFrame = oDom && oDom.querySelector("iframe");
                return !!(oFrame && /\/legal\/imprint\.html$/.test(oFrame.getAttribute("src") || ""));
            },
            success: function () {
                Opa5.assert.ok(true, "Impressum opens from the login card before sign-in");
            },
            errorMessage: "Legal dialog with /legal/imprint.html did not open from the login card"
        });

        Then.iTeardownMyUIComponent();
    });

    // Relative luminance / contrast per WCAG 2.1, same helper as PolishJourney.
    function luminance(sColor) {
        var a = sColor.match(/[\d.]+/g).slice(0, 3).map(function (n) {
            var c = Number(n) / 255;
            return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
        });
        return a[0] * 0.2126 + a[1] * 0.7152 + a[2] * 0.0722;
    }
    function contrast(sFg, sBg) {
        var l1 = luminance(sFg), l2 = luminance(sBg);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }

    opaTest("Login shows the pin logo, the network subtitle and the neighbourhood scene", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        Then.waitFor({
            id: "brandLogo", viewName: VIEW,
            success: function (oAvatar) {
                Opa5.assert.ok(/img\/logo\.png(\?.*)?$/.test(oAvatar.getSrc()),
                    "Logo resolves to img/logo.png (got " + oAvatar.getSrc() + ")");
                Opa5.assert.strictEqual(getComputedStyle(oAvatar.getDomRef()).backgroundColor, "rgba(0, 0, 0, 0)",
                    "No coloured corners behind the round logo");
            },
            errorMessage: "Brand logo is not rendered on the login page"
        });

        Then.waitFor({
            id: "brandSubtitle", viewName: VIEW,
            success: function (oText) {
                Opa5.assert.strictEqual(oText.getText(), "Neighborhood Help Network",
                    "Subtitle reads 'Neighborhood Help Network'");
                Opa5.assert.strictEqual(oText.getTextAlign(), "Center", "Subtitle is centred");
            },
            errorMessage: "Brand subtitle is missing"
        });

        Then.waitFor({
            id: "brandScene", viewName: VIEW,
            success: function (oImage) {
                Opa5.assert.ok(/img\/neighbourhood\.svg(\?.*)?$/.test(oImage.getSrc()),
                    "Bottom scene resolves to img/neighbourhood.svg");
                var oRect = oImage.getDomRef().getBoundingClientRect();
                Opa5.assert.ok(oRect.width > 0 && oRect.height > 0,
                    "Scene renders with a real size (" + Math.round(oRect.width) + "x" + Math.round(oRect.height) + ")");
                // The scene SVG carries no intrinsic width on purpose — with one it
                // set the flex basis and pushed the whole page into overflow.
                Opa5.assert.ok(document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
                    "Scene does not push the page into horizontal overflow");
            },
            errorMessage: "Neighbourhood scene is not rendered"
        });

        Then.iTeardownMyUIComponent();
    });

    opaTest("Sign In button keeps a readable label on the shipped theme", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        Then.waitFor({
            id: "signInButton", viewName: VIEW,
            success: function (oButton) {
                var oInner = oButton.getDomRef("inner");
                var oLabel = oButton.getDomRef("content") || oInner;
                var fRatio = contrast(
                    window.getComputedStyle(oLabel).color,
                    window.getComputedStyle(oInner).backgroundColor
                );
                Opa5.assert.ok(fRatio >= 4.5,
                    "Sign In label contrast is " + fRatio.toFixed(2) + ":1 (WCAG AA needs 4.5:1)");
            },
            errorMessage: "Sign In button not found on the login page"
        });

        Then.iTeardownMyUIComponent();
    });

    // ── Terms after signing in ───────────────────────────────────────────────
    // The sign-in dropped the accepted version, so everyone who had accepted the
    // terms was told "Terms Updated" at every sign-in.
    function signIn(Given, When, sTermsVersion, bEnter) {
        MockServer.override("/api/auth/send-magic-link", function () {
            return MockServer.respond({ success: true, directLogin: true, accessToken: "t", refreshToken: "r", user: {
                id: "U_TEST_001", name: "Test User", email: "test@example.org",
                terms_accepted_at: "2024-01-01T00:00:00.000Z", terms_version: sTermsVersion
            } });
        });
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });
        When.waitFor({ id: "emailInput", viewName: VIEW, success: function (o) { o.setValue("test@example.org"); }, errorMessage: "No email field" });
        if (bEnter) {
            When.waitFor({ id: "emailInput", viewName: VIEW, success: function (o) {
                o.focus(); QUtils.triggerKeydown(o.getFocusDomRef(), KeyCodes.ENTER);
            } });
            return;
        }
        When.waitFor({ id: "signInButton", viewName: VIEW, actions: new Press(), errorMessage: "No sign-in button" });
    }
    function termsOpen() {
        return !!document.querySelector(".sapMDialogOpen[id$='termsAcceptanceDialog']");
    }

    opaTest("Signing in with the current terms accepted goes straight to the app", function (Given, When, Then) {
        var iSince = 0;
        signIn(Given, When, "1.0");
        Then.waitFor({
            id: "dashboardPage", viewName: "helphub.view.Dashboard", searchOpenDialogs: false, visible: false,
            // The app checks the terms shortly after the dashboard appears: give it time to be wrong.
            check: function (oPage) {
                if (!oPage.getDomRef()) { return false; }
                iSince = iSince || Date.now();
                return termsOpen() || Date.now() - iSince > 1500;
            },
            success: function () { Opa5.assert.notOk(termsOpen(), "Terms that were accepted are not asked for again"); },
            errorMessage: "The dashboard did not open"
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("The Enter key signs in like the button", function (Given, When, Then) {
        signIn(Given, When, "1.0", true);
        Then.waitFor({ id: "dashboardPage", viewName: "helphub.view.Dashboard",
            success: function () { Opa5.assert.ok(true, "Signed in with Enter"); }, errorMessage: "Enter did nothing" });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Signing in with older terms accepted still asks again", function (Given, When, Then) {
        signIn(Given, When, "0.9");
        Then.waitFor({
            id: "dashboardPage", viewName: "helphub.view.Dashboard", visible: false,
            check: termsOpen,
            success: function () { Opa5.assert.ok(true, "New terms have to be accepted"); },
            errorMessage: "The terms dialog did not open"
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("The mail is asked for in the language on the screen, and a refusal is said in it", function (Given, When, Then) {
        var oCfg = sap.ui.getCore().getConfiguration(), sBefore = oCfg.getLanguage(), aSent = [];
        function toast() { var a = Opa5.getWindow().document.querySelectorAll(".sapMMessageToast"); return a.length ? a[a.length - 1].textContent : ""; }
        MockServer.override("/api/auth/send-magic-link", function (sUrl, o) { aSent.push(JSON.parse(o.body)); return MockServer.respond({ success: true }); });
        MockServer.override("/api/auth/verify-otp", function () { return MockServer.respond({ success: false, code: "code_expired", error: "This code has expired. Request a new one." }, 400); });
        When.waitFor({ success: function () { oCfg.setLanguage("de"); } });
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });
        When.waitFor({ id: "emailInput", viewName: VIEW, success: function (o) {
            o.setValue("a@example.org");
            var v = o; while (!v.getController) { v = v.getParent(); }
            v.getController().onSendMagicLink();
        } });
        When.waitFor({ id: "otpInput", viewName: VIEW, success: function (o) {
            Opa5.assert.deepEqual(aSent, [{ email: "a@example.org", lang: "de" }], "German on the screen, German mail");
            o.setValue("123456");
            var v = o; while (!v.getController) { v = v.getParent(); }
            v.getController().onVerifyOtp();
        }, errorMessage: "The code step did not open" });
        Then.waitFor({ id: "otpInput", viewName: VIEW, check: function () { return /abgelaufen/.test(toast()); }, success: function () {
            Opa5.assert.ok(!/expired/.test(toast()), toast());
            oCfg.setLanguage(sBefore);
        }, errorMessage: "The refusal was not said in German" });
        Then.iTeardownMyUIComponent();
    });
});
