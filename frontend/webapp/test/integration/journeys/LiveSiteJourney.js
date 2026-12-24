/**
 * OPA5 Journey — faults found by looking at the live site on 2026-12-24.
 *
 *  1. The home strip counts every helper, so it must not say "nearby"
 *  2. The empty search result shows one message, not a second "No data"
 *  3. A helper nobody has reviewed showed "5 / 5" with five gold stars
 *  4. Posting a task sent the GPS position the app promises to keep on the device
 *  5. Saved helpers without a photo all showed the letter "P"
 */
sap.ui.define([
    "sap/ui/test/opaQunit",
    "sap/ui/test/Opa5",
    "helphub/test/integration/pages/DashboardPage",
    "helphub/test/integration/pages/SearchPage",
    "helphub/test/mockserver/MockServer"
], function (opaTest, Opa5, DashboardPage, SearchPage, MockServer) {
    "use strict";

    var VIEW = "helphub.view.Dashboard";

    QUnit.module("Live site faults — helper count, ratings, location, initials", {
        before: function () { MockServer.start(); },
        afterEach: function () { MockServer.clearOverrides(); },
        after: function () { MockServer.stop(); }
    });

    function start(Given) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });
    }

    function visibleTexts(oRoot) {
        return oRoot.findAggregatedObjects(true, function (c) {
            return c.getText && c.getDomRef() && c.getText();
        }).map(function (c) { return c.getText(); });
    }

    function renderedStars(oDialog) {
        return oDialog.findAggregatedObjects(true, function (c) {
            return c.isA("sap.ui.core.Icon") && c.getDomRef() && /\/\/(un)?favorite$/.test(c.getSrc());
        });
    }

    opaTest("Home strip counts helpers on Helpado, not nearby; an empty search shows a single message", function (Given, When, Then) {
        start(Given);
        Then.waitFor({
            id: "activityStrip", viewName: VIEW,
            success: function (oStrip) {
                var aTexts = visibleTexts(oStrip);
                Opa5.assert.ok(aTexts.indexOf("24 helpers on Helpado") >= 0, "count is worded for the whole platform: " + aTexts.join(" | "));
                Opa5.assert.notOk(/nearby/i.test(aTexts.join(" ")), "nothing claims they are nearby");
            }
        });
        // Same run on purpose: the app checks the terms 350 ms after it starts, and a
        // test that ends sooner leaves that popup over the next one.
        When.onTheDashboard.iPressServiceTile("Cleaning");
        Then.onTheSearchPage.iSeeSearchPage();
        Then.waitFor({
            id: "searchPage", viewName: VIEW,
            success: function (oPage) { oPage.getModel("appData").setProperty("/filteredProviders", []); }
        });
        Then.waitFor({
            id: "searchPage", viewName: VIEW,
            check: function (oPage) { return !oPage.getDomRef().querySelector(".hhExpertList .hhExpertCard"); },
            success: function (oPage) {
                Opa5.assert.ok(oPage.getDomRef().querySelector(".hhExpertEmpty"), "the helpful empty message is there");
                Opa5.assert.notOk(oPage.getDomRef().querySelector(".hhExpertList .sapMListNoData"), "and no second 'No data' line");
                var sMap = oPage.findAggregatedObjects(true, function (c) { return /mapToggleBtn$/.test(c.getId()); })[0].getTooltip();
                Opa5.assert.ok(/(Hide|Show) map$/.test(sMap), "map button text comes from the language file: " + sMap);
            }
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("A helper without reviews shows no stars, whatever number is stored", function (Given, When, Then) {
        MockServer.override("/ratings", function () { return MockServer.respond({ success: true, ratings: [] }); });
        start(Given);
        When.waitFor({
            id: "dashboardPage", viewName: VIEW,
            success: function (oPage) {
                var oView = oPage.getParent();
                while (!oView.isA("sap.ui.core.mvc.View")) { oView = oView.getParent(); }
                oView.getModel("appData").setProperty("/selectedProfile",
                    { id: "p1", name: "Test Tom", initials: "TT", rating: 5, years: 3, reviews: [] });
                oView.getController()._getProfileDialog().then(function (d) { d.open(); });
                oView.getController()._loadProfileRatings("p1");
            }
        });
        Then.waitFor({
            controlType: "sap.m.Dialog", searchOpenDialogs: true,
            // Rendering is asynchronous: wait for the stars to go, and time out if they stay.
            check: function (a) {
                return a[0].getModel("appData").getProperty("/selectedProfile/rating") === null &&
                    renderedStars(a[0]).length === 0;
            },
            success: function (a) {
                var aTexts = visibleTexts(a[0]);
                Opa5.assert.ok(aTexts.indexOf("No rating") >= 0, "no stars, and it says 'No rating'");
                Opa5.assert.notOk(/\/ 5/.test(aTexts.join(" ")), "nothing out of 5");
                Opa5.assert.ok(aTexts.indexOf("3 years of experience") >= 0, "experience comes from the language file");
            },
            errorMessage: "Profile dialog still shows stars for a helper without reviews"
        });
        Then.iTeardownMyUIComponent();
    });

    // [source, what must be sent]
    [["gps", null], ["profile", 48.14]].forEach(function (aCase) {
        opaTest("Posting a task with location source '" + aCase[0] + "' sends lat " + aCase[1], function (Given, When, Then) {
            var oBody = null;
            MockServer.override("/api/tasks", function (sUrl, oOpts) {
                if (oOpts && oOpts.method === "POST") { oBody = JSON.parse(oOpts.body); }
                return MockServer.respond({ success: true, taskId: "T1", tasks: [] });
            });
            start(Given);
            When.waitFor({
                id: "dashboardPage", viewName: VIEW,
                success: function (oPage) {
                    var oView = oPage.getParent();
                    while (!oView.isA("sap.ui.core.mvc.View")) { oView = oView.getParent(); }
                    var oModel = oView.getModel("appData");
                    oModel.setProperty("/user/location", { lat: 48.14, lng: 11.58 });
                    oModel.setProperty("/user/locationSource", aCase[0]);
                    oModel.setProperty("/taskForm", { title: "Help me", category: "Cleaning", location: "Munich" });
                    oView.getController().onConfirmPostTask();
                }
            });
            Then.waitFor({
                check: function () { return !!oBody; },
                success: function () {
                    Opa5.assert.strictEqual(oBody.lat, aCase[1], "lat");
                    Opa5.assert.strictEqual(oBody.lng, aCase[1] === null ? null : 11.58, "lng");
                    Opa5.assert.strictEqual(oBody.location, "Munich", "the place the person typed is still sent");
                },
                errorMessage: "No task was posted"
            });
            Then.iTeardownMyUIComponent();
        });
    });

    opaTest("Saved and recently viewed helpers show their own initials", function (Given, When, Then) {
        start(Given);
        When.waitFor({
            id: "dashboardPage", viewName: VIEW,
            success: function (oPage) {
                var oModel = oPage.getModel("appData");
                oModel.setProperty("/favoriteProviders", [{ id: "x1", name: "Ada Byron", photo: "", serviceType: "Cleaning" }]);
                oModel.setProperty("/recentlyViewed", [{ id: "x2", name: "Test Tom", photo: "", serviceType: "Cleaning" }]);
            }
        });
        When.onTheDashboard.iPressNavTab("saved");
        [["favoritesList", "AB"], ["recentlyViewedList", "TT"]].forEach(function (a) {
            Then.waitFor({
                id: a[0], viewName: VIEW,
                success: function (oList) {
                    var oAvatar = oList.findAggregatedObjects(true, function (c) { return c.isA("sap.m.Avatar"); })[0];
                    Opa5.assert.strictEqual(oAvatar.getInitials(), a[1], a[0]);
                }
            });
        });
        Then.iTeardownMyUIComponent();
    });

    function cards(oPage) {
        return oPage.findAggregatedObjects(true, function (c) {
            return c.isA("sap.m.Avatar") && c.hasStyleClass("hhExpertAvatar") && !c.getBindingContext("appData").getProperty("isAd");
        });
    }

    opaTest("Helpers without a photo show their initials in the search results", function (Given, When, Then) {
        start(Given);
        When.onTheDashboard.iPressServiceTile("Cleaning");
        Then.waitFor({
            id: "searchPage", viewName: VIEW,
            check: function (oPage) { return cards(oPage).length > 0; },
            success: function (oPage) {
                cards(oPage).forEach(function (oAvatar) {
                    var sName = oAvatar.getBindingContext("appData").getProperty("name");
                    var sWant = sName.split(" ").map(function (w) { return w.charAt(0); }).join("").substring(0, 2).toUpperCase();
                    Opa5.assert.strictEqual(oAvatar.getInitials(), sWant, sName);
                });
            },
            errorMessage: "No helper card"
        });
        Then.iTeardownMyUIComponent();
    });
});
