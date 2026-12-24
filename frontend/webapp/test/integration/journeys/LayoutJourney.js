/**
 * OPA5 Journey — the layout at phone and desktop width.
 *
 * Run it at both widths: each test checks what applies to the window it is in.
 *  Phone:   the task button was cut off at the screen edge, a nav label was
 *           truncated ("Mein Kale…") and only 8 of 12 categories were visible.
 *  Desktop: a phone tab bar, full-screen dialogs, and a map that pushed the
 *           helpers below the fold.
 */
sap.ui.define([
    "sap/ui/test/opaQunit",
    "sap/ui/test/Opa5",
    "sap/ui/test/actions/Press",
    "helphub/test/integration/pages/DashboardPage",
    "helphub/test/integration/pages/SearchPage",
    "helphub/test/mockserver/MockServer"
], function (opaTest, Opa5, Press, DashboardPage, SearchPage, MockServer) {
    "use strict";

    var VIEW = "helphub.view.Dashboard";

    QUnit.module("Layout — phone and desktop", {
        before: function () { MockServer.start(); },
        after: function () { MockServer.stop(); }
    });

    function start(Given) { Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } }); }
    function rect(el) { return el.getBoundingClientRect(); }
    function isWide() { return window.innerWidth >= 1024; }

    opaTest("Home: nav labels are complete, and every category can be reached", function (Given, When, Then) {
        // The test page gives the app 80% of the window; a 390px phone would be measured at 312px.
        var oStyle = document.createElement("style");
        oStyle.textContent = ".sapUiOpaComponent { margin-left: 0 !important; width: 100% !important; }";
        document.head.appendChild(oStyle);
        start(Given);
        Then.waitFor({
            id: "dashboardPage", viewName: VIEW,
            check: function () { return document.querySelectorAll(".fiSvcCard").length >= 10 && !!document.querySelector("[id$='homeNextBooking'] .sapMTitle"); },
            success: function () {
                document.querySelectorAll(".hhBottomNav .sapMBtnContent").forEach(function (el) {
                    // Cut off = the text is wider than its box AND the box cannot grow any further.
                    var bCut = el.scrollWidth > el.clientWidth + 1 && rect(el).width >= rect(el.parentNode).width - 1;
                    Opa5.assert.ok(!bCut, el.textContent + " is not truncated (" + el.scrollWidth + " in " + Math.round(rect(el.parentNode).width) + "px)");
                });
                var oNav = rect(document.querySelector(".hhBottomNav"));
                var aTiles = Array.prototype.slice.call(document.querySelectorAll(".fiSvcCard"));
                if (isWide()) {
                    Opa5.assert.ok(oNav.height > oNav.width, "The menu stands at the side (" + Math.round(oNav.width) + "x" + Math.round(oNav.height) + ")");
                    Opa5.assert.ok(aTiles.every(function (t) { return rect(t).left >= oNav.right; }), "No tile lies under the menu");
                    Opa5.assert.ok(rect(aTiles[0]).width <= 260, "Tiles keep a normal width");
                } else if (window.innerHeight >= 800) {
                    Opa5.assert.ok(aTiles.every(function (t) { return rect(t).bottom <= oNav.top; }),
                        "All " + aTiles.length + " categories are visible without scrolling, even below a booking (" +
                        Math.round(Math.max.apply(null, aTiles.map(function (t) { return rect(t).bottom; }))) + " / " + Math.round(oNav.top) + ")");
                }
                oStyle.remove();
            }
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Tasks: the post button is fully on screen", function (Given, When, Then) {
        start(Given);
        When.onTheDashboard.iPressNavTab("tasks");
        Then.waitFor({
            id: "tasksPostBtn", viewName: VIEW,
            check: function (oBtn) { return !!oBtn.getDomRef() && rect(oBtn.getDomRef()).width > 0; },
            success: function (oBtn) {
                var r = rect(oBtn.getDomRef());
                Opa5.assert.ok(r.left >= 0 && r.right <= window.innerWidth, "Button spans " + Math.round(r.left) + "–" + Math.round(r.right) + " of " + window.innerWidth + "px");
                Opa5.assert.ok(!!oBtn.getText() && !!oBtn.getTooltip(), "It has a label (" + oBtn.getText() + ") and says what it does (" + oBtn.getTooltip() + ")");
            }
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Search: action buttons share one line, and on desktop the map sits beside the list", function (Given, When, Then) {
        start(Given);
        When.onTheDashboard.iPressServiceTile("Cleaning");
        Then.waitFor({
            id: "searchPage", viewName: VIEW,
            check: function () { var c = document.querySelector(".hhExpertCard"); return !!c && rect(c).width > 0; },
            success: function () {
                var aMid = Array.prototype.slice.call(document.querySelector(".hhExpertActions").querySelectorAll(".sapMBtnInner"))
                    .filter(function (el) { return rect(el).width > 0; })
                    .map(function (el) { return (rect(el).top + rect(el).bottom) / 2; });
                Opa5.assert.ok(aMid.length === 3 && Math.max.apply(null, aMid) - Math.min.apply(null, aMid) <= 1,
                    "Button centres line up (" + aMid.map(Math.round).join(", ") + ")");
                if (!isWide()) { return; }
                var oCard = rect(document.querySelector(".hhExpertCard")), oMap = rect(document.querySelector("#googleMap"));
                Opa5.assert.ok(oMap.left >= oCard.right, "Map starts right of the helper cards");
                Opa5.assert.ok(oCard.top < window.innerHeight / 2, "First helper is in the upper half of the window (" + Math.round(oCard.top) + "px)");
                Opa5.assert.ok(oCard.left >= 232, "The list starts beside the menu");
            }
        });
        Then.iTeardownMyUIComponent();
    });

    // Leaflet comes from a CDN and is not loaded here. This records each map that
    // is created and, like the real one, fails when its element is not on the page.
    function fakeLeaflet() {
        var aMaps = [];
        function layer() {
            var o = {};
            ["addTo", "bindPopup", "openPopup", "setLatLng", "setRadius", "remove"].forEach(function (k) { o[k] = function () { return o; }; });
            return o;
        }
        window.L = {
            map: function (sId) {
                var oDiv = document.getElementById(sId);
                if (!oDiv) { throw new Error("Map container not found."); }
                var o = { getContainer: function () { return oDiv; }, remove: function () {}, invalidateSize: function () {}, setView: function () { return o; },
                    fitBounds: function (aPoints) { aMaps.fit = aPoints; } };
                if (sId === "googleMap") { aMaps.push(rect(oDiv)); }
                return o;
            },
            tileLayer: layer, marker: layer, circle: layer, icon: function (o) { return o; }
        };
        return aMaps;
    }

    opaTest("Search: helpers come first, and the map opens on request on a phone", function (Given, When, Then) {
        var oRealL = window.L, aMaps = fakeLeaflet();
        start(Given);
        When.onTheDashboard.iPressServiceTile("Cleaning");
        Then.waitFor({
            id: "searchPage", viewName: VIEW,
            check: function () { var c = document.querySelector(".hhExpertCard"); return !!c && rect(c).width > 0; },
            success: function (oPage) {
                this.getContext().helpers = oPage.getModel("appData").getProperty("/filteredProviders").filter(function (p) { return !p.isAd; });
                Opa5.assert.ok(rect(document.querySelector(".hhExpertCard")).top < 400, "First helper starts at " + Math.round(rect(document.querySelector(".hhExpertCard")).top) + "px");
                var aRow = Array.prototype.slice.call(document.querySelector(".hhFilterRow").children).map(rect);
                var fnSameRow = function (r) { return Math.abs((r.top + r.bottom) / 2 - (aRow[0].top + aRow[0].bottom) / 2) <= 2; };
                if (window.innerWidth < 430) {   // at 16px "Any language" does not fit beside the others
                    Opa5.assert.ok(fnSameRow(aRow[2]) && aRow[1].top >= aRow[0].bottom, "Distance and filter share a row, language has the next one");
                    Opa5.assert.ok(Math.abs(aRow[1].left - aRow[0].left) < 2 && Math.abs(aRow[1].right - aRow[2].right) < 2, "Both rows are equally wide");
                } else {
                    Opa5.assert.ok(aRow.every(fnSameRow), "Distance, language and filter share one row");
                }
                if (!isWide()) { Opa5.assert.notOk(document.querySelector("#googleMap"), "The map is closed at first"); }
            }
        });
        if (!isWide()) {
            When.waitFor({ id: "mapToggleBtn", viewName: VIEW, actions: new Press() });
        }
        Then.waitFor({
            id: "mapContainer", viewName: VIEW,
            check: function () { return aMaps.length > 0; },
            success: function () {
                var oMap = rect(document.querySelector("#googleMap")), oCard = rect(document.querySelector(".hhExpertCard"));
                Opa5.assert.ok(oMap.height >= 180 && oMap.width > 150, "The map is drawn once it is visible (" + Math.round(oMap.width) + "x" + Math.round(oMap.height) + ")");
                if (!isWide()) { Opa5.assert.ok(oMap.bottom <= oCard.top + 1, "It opens above the list"); }
                var aShown = this.getContext().helpers;
                Opa5.assert.ok(aShown.length > 0 && aShown.every(function (p) {
                    return (aMaps.fit || []).some(function (a) { return a[0] === p.lat && a[1] === p.lng; });
                }), "All " + aShown.length + " helpers in the list are inside the map");
            },
            errorMessage: "The map was not drawn"
        });
        if (!isWide()) {
            When.waitFor({ id: "mapToggleBtn", viewName: VIEW, actions: new Press() });
            Then.waitFor({
                id: "searchPage", viewName: VIEW,
                check: function (oPage) { return !oPage.getDomRef().querySelector("#googleMap"); },
                success: function () { Opa5.assert.ok(true, "A second tap closes it"); }
            });
        }
        if (!isWide()) {
            When.waitFor({ id: "mapToggleBtn", viewName: VIEW, actions: new Press() });
        }
        Then.waitFor({
            id: "mapContainer", viewName: VIEW,
            check: function () { return !!document.querySelector("#googleMap"); },
            success: function () {
                Opa5.assert.strictEqual(aMaps.length, 1, "Opening it again reuses the same map");
                window.L = oRealL;
            }
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Search: the desktop menu stays and leads back; a phone keeps its back button", function (Given, When, Then) {
        start(Given);
        When.onTheDashboard.iPressServiceTile("Cleaning");
        Then.waitFor({
            id: "searchPage", viewName: VIEW,
            check: function () { var c = document.querySelector(".hhExpertCard"); return !!c && rect(c).width > 0; },
            success: function (oPage) {
                var oNav = oPage.getDomRef().querySelector(".hhBottomNav");
                Opa5.assert.strictEqual(!!oNav && rect(oNav).width > 0, isWide(), "Menu on the search page only on desktop");
            }
        });
        if (isWide()) {
            When.onTheDashboard.iPressNavTab("messages");
        } else {
            When.onTheSearchPage.iPressNavBack();
        }
        Then.waitFor({
            id: "navContainer", viewName: VIEW,
            check: function (oNav) { return /dashboardPage$/.test(oNav.getCurrentPage().getId()); },
            success: function (oNav) {
                Opa5.assert.strictEqual(oNav.getModel("appData").getProperty("/currentTab"), isWide() ? "messages" : "findHelp", "The right tab is open");
            },
            errorMessage: "Did not get back to the main screen"
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Search: tapping a card opens that helper's profile, its buttons do not", function (Given, When, Then) {
        start(Given);
        When.onTheDashboard.iPressServiceTile("Cleaning");
        When.waitFor({
            controlType: "sap.m.Button", viewName: VIEW,
            matchers: function (b) { return b.hasStyleClass("hhExpertSaveBtn") && b.getBindingContext("appData").getProperty("id") === "p4"; },
            actions: new Press()
        });
        Then.waitFor({
            controlType: "sap.m.Button", viewName: VIEW,
            matchers: function (b) { return b.hasStyleClass("hhExpertSaveBtn") && b.getBindingContext("appData").getProperty("id") === "p4"; },
            success: function (a) {
                Opa5.assert.ok(a[0].getTooltip(), "The save icon says what it does: " + a[0].getTooltip());
                var aOpen = sap.ui.core.Element.registry.filter(function (e) { return e.isA("sap.m.Dialog") && e.isOpen(); });
                Opa5.assert.strictEqual(aOpen.length, 0, "Saving opened no dialog");
            }
        });
        When.waitFor({
            controlType: "sap.m.CustomListItem", viewName: VIEW,
            matchers: function (i) { return i.hasStyleClass("hhExpertCardItem") && i.getBindingContext("appData").getProperty("id") === "p4"; },
            actions: new Press()
        });
        Then.waitFor({
            controlType: "sap.m.Dialog", searchOpenDialogs: true,
            success: function (a) {
                Opa5.assert.ok(/profileDialog$/.test(a[0].getId()), "The profile opened");
                Opa5.assert.strictEqual(a[0].getModel("appData").getProperty("/selectedProfile/id"), "p4", "of the helper that was tapped");
                a[0].close();
            },
            errorMessage: "Tapping the card opened nothing"
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("The post-task form is a window on desktop and full screen on a phone", function (Given, When, Then) {
        start(Given);
        When.onTheDashboard.iPressPostTaskCta();
        Then.waitFor({
            searchOpenDialogs: true, controlType: "sap.m.Dialog",
            check: function (a) { return a[0].isOpen() && rect(a[0].getDomRef()).height > 200; },
            success: function (a) {
                var oDialog = a[0], r = rect(oDialog.getDomRef());
                Opa5.assert.strictEqual(oDialog.getStretch(), window.innerWidth <= 820, "Full screen only on a phone");
                if (isWide()) {
                    Opa5.assert.ok(r.width <= 660 && r.height < window.innerHeight, "Window is " + Math.round(r.width) + "x" + Math.round(r.height));
                }
                var oLabel = oDialog.getDomRef().querySelector(".sapMDialogSection .sapMLabel");
                Opa5.assert.ok(rect(oLabel).top >= rect(oDialog.getDomRef().querySelector(".sapMDialogTitleGroup")).bottom, "First label is not under the title");
                oDialog.close();
            }
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Own chat messages are readable on the green bubble", function (Given, When, Then) {
        start(Given);
        When.onTheDashboard.iPressNavTab("messages");
        When.waitFor({
            controlType: "sap.m.CustomListItem", viewName: VIEW,
            matchers: function (o) { return o.hasStyleClass("hhMsgItem"); },
            actions: function (a) { (Array.isArray(a) ? a[0] : a).firePress(); }
        });
        Then.waitFor({
            id: "dmMessageList", viewName: VIEW,
            check: function () { return !!document.querySelector(".hhBubble[data-hhown='true'] .sapMText"); },
            success: function () {
                var oBubble = document.querySelector(".hhBubble[data-hhown='true']");
                Opa5.assert.strictEqual(getComputedStyle(oBubble).backgroundColor, "rgb(28, 116, 73)", "bubble is brand green");
                Opa5.assert.strictEqual(getComputedStyle(oBubble.querySelector(".sapMText")).color, "rgb(255, 255, 255)", "text is white");
            }
        });
        Then.iTeardownMyUIComponent();
    });

    // 4.5 was drawn as five full stars, and Book scrolled away with the page.
    opaTest("Profile: exact stars and price at the top, main buttons always in view", function (Given, When, Then) {
        MockServer.override("/ratings", function () {
            return MockServer.respond({ success: true, ratings: [5, 4].map(function (n, i) {
                return { id: i, reviewer_name: "Reviewer " + n, stars: n, comment: new Array(60).join("Good work. "), created_at: "2026-01-0" + n };
            }) });
        });
        start(Given);
        When.onTheDashboard.iPressServiceTile("Cleaning");
        When.waitFor({
            controlType: "sap.m.CustomListItem", viewName: VIEW,
            matchers: function (i) { return i.hasStyleClass("hhExpertCardItem") && i.getBindingContext("appData").getProperty("id") === "p4"; },
            actions: new Press()
        });
        Then.waitFor({
            id: "profileDialog", viewName: VIEW,
            check: function (d) { return d.isOpen() && /\(2\)/.test(d.getDomRef().querySelector(".hhProfileHero").textContent); },
            success: function (d) {
                var oDom = d.getDomRef(), oHero = oDom.querySelector(".hhProfileHero");
                Opa5.assert.ok(/Lisa Chen/.test(oHero.textContent) && /4\.5 \(2\)/.test(oHero.textContent) && /22/.test(oHero.querySelector(".hhProfilePrice").textContent),
                    "Name, rating and price are in the header: " + oHero.textContent);
                var aStars = Array.prototype.slice.call(oHero.querySelectorAll("[data-hhstar]"));
                Opa5.assert.deepEqual(aStars.map(function (el) { return el.getAttribute("data-hhstar"); }), ["whole", "whole", "whole", "whole", "half"], "4.5 is four and a half stars");
                Opa5.assert.ok(/gradient/.test(getComputedStyle(aStars[4]).backgroundImage), "and the half one is painted as such");

                var oScroll = oDom.querySelector(".sapMDialogSection");
                oScroll.scrollTop = 99999;
                var aBtn = Array.prototype.slice.call(oDom.querySelectorAll(".hhActionFooter .sapMBtn")), oBox = rect(oDom);
                Opa5.assert.strictEqual(aBtn.length, 2, "Message and Book, no extra Close button");
                aBtn.forEach(function (b) {
                    var r = rect(b);
                    Opa5.assert.ok(r.top >= oBox.top && r.bottom <= Math.min(oBox.bottom, window.innerHeight) + 1, b.textContent + " is on screen at the end of the page");
                    // The runner shows the app at half the window: narrower than any phone.
                    if (oBox.width >= 300) { Opa5.assert.ok(r.left >= oBox.left && r.right <= oBox.right, b.textContent + " is not cut off at the side"); }
                });
                d.close();
                MockServer.clearOverrides();
            },
            errorMessage: "Profile did not show the rating"
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("My own profile shows my services, and no row is framed on opening", function (Given, When, Then) {
        start(Given);
        When.waitFor({
            id: "dashboardPage", viewName: VIEW,
            check: function (p) { return !!p.getModel("appData").getProperty("/user/id"); },
            success: function (p) {
                var oView = p;
                while (!oView.getController) { oView = oView.getParent(); }
                p.getModel("appData").setProperty("/user/serviceCategories", ["Cleaning", "Gardening"]);
                oView.getController().onOpenMyProfile();
            }
        });
        Then.waitFor({
            id: "profileDialog", viewName: VIEW,
            check: function (d) { return d.isOpen() && d.getDomRef().contains(document.activeElement); },
            success: function (d) {
                Opa5.assert.ok(/Cleaning, Gardening/.test(d.getDomRef().querySelector(".hhProfileHero").textContent), "Both services are in the header");
                Opa5.assert.ok(!document.activeElement.closest(".sapMLIB, .sapMBtn"), "The focus is on no row or button");
                d.close();
            },
            errorMessage: "Own profile did not open"
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("My profile: three cards, address optional, save button in line with the form", function (Given, When, Then) {
        start(Given);
        When.waitFor({ id: "headerAvatar", viewName: VIEW, actions: new Press() });
        Then.waitFor({
            id: ["profileBasics", "profileHelping", "profileAddress", "saveProfileBtn", "stateSelect", "editPage"], viewName: VIEW,
            check: function (a) { return a.length === 6 && a.every(function (c) { return !!c.getDomRef(); }) && rect(a[0].getDomRef()).width > 0; },
            success: function (a) {
                var c = rect(a[0].getDomRef()), b = rect(a[3].getDomRef());
                Opa5.assert.ok(Math.abs(b.right - c.right) <= 1, "Save ends where the cards end (" + Math.round(b.right) + " / " + Math.round(c.right) + ")");
                Opa5.assert.strictEqual(a[2].getDomRef().querySelectorAll(".sapMLabelRequired").length, 0, "No address field claims to be required");
                Opa5.assert.ok(a[5].getHeaderContent().every(function (o) { return !/log$/.test(o.getIcon()); }), "Sign out is no longer beside the settings");
                a.slice(0, 3).forEach(function (card) {
                    var box = rect(card.getDomRef());
                    card.getDomRef().querySelectorAll(".hhFormItem").forEach(function (el) {
                        Opa5.assert.ok(rect(el).left >= box.left && rect(el).right <= box.right, el.textContent.slice(0, 20) + " stays inside its card");
                    });
                });
            },
            errorMessage: "The three profile cards did not appear"
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("My profile: an emptied address is sent as empty, and no state is made up", function (Given, When, Then) {
        var aSaved = [];
        MockServer.override("/api/users/U_TEST_001", function (url, options) {
            if (options && options.method === "PUT") { aSaved.push(JSON.parse(options.body)); }
            return MockServer.respond({ success: true });
        });
        start(Given);
        When.waitFor({ id: "headerAvatar", viewName: VIEW, actions: new Press() });
        When.waitFor({ id: "stateSelect", viewName: VIEW, success: function (o) {
            var m = o.getModel("appData");
            m.setProperty("/user/address/state", "");
            ["street", "houseNumber", "city", "postalCode"].forEach(function (k) { m.setProperty("/user/address/" + k, ""); });
        } });
        When.waitFor({ id: "saveProfileBtn", viewName: VIEW, actions: new Press() });
        Then.waitFor({
            check: function () { return aSaved.length === 1; },
            success: function () {
                var o = aSaved[0];
                Opa5.assert.deepEqual([o.street_name, o.street_number, o.city, o.pincode, o.state], ["", "", "", "", ""], "Empty fields are sent, so the server clears them");
                MockServer.clearOverrides();
            },
            errorMessage: "The profile was not saved"
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("My profile: leaving with unsaved changes asks first, and discarding brings the old values back", function (Given, When, Then) {
        var oBefore;
        function back() {
            When.waitFor({ id: "editPage", viewName: VIEW, success: function (p) { p.fireNavButtonPress(); } });
        }
        function sheet(sClass) {
            When.waitFor({
                controlType: "sap.m.Button", searchOpenDialogs: true,
                matchers: function (b) { return b.hasStyleClass(sClass); },
                actions: new Press(), errorMessage: "The question did not appear"
            });
        }
        function onPage(sPage, sMsg, fn) {
            Then.waitFor({
                id: "navContainer", viewName: VIEW,
                check: function (n) { return n.getCurrentPage().getId().indexOf(sPage) > 0 && !document.querySelector(".sapMDialogOpen"); },
                success: function (n) { Opa5.assert.ok(true, sMsg); if (fn) { fn(n.getModel("appData")); } },
                errorMessage: sMsg
            });
        }
        start(Given);
        When.waitFor({ id: "headerAvatar", viewName: VIEW, actions: new Press() });
        onPage("editPage", "The form opens");
        back();
        onPage("dashboardPage", "Without changes it closes with no question");
        When.waitFor({ id: "headerAvatar", viewName: VIEW, actions: new Press() });
        onPage("editPage", "The form opens again", function (m) {
            oBefore = JSON.stringify([m.getProperty("/user/name"), m.getProperty("/user/address"), m.getProperty("/user/rate")]);
            m.setProperty("/user/name", "Somebody Else");
            m.setProperty("/user/address/city", "Elsewhere");
            m.setProperty("/user/rate", "99");
        });
        back();
        sheet("hhSheetCancelBtn");
        onPage("editPage", "'Keep editing' stays, with the changes", function (m) {
            Opa5.assert.strictEqual(m.getProperty("/user/name"), "Somebody Else", "The typed name is still there");
        });
        back();
        sheet("hhSheetConfirmBtn");
        onPage("dashboardPage", "'Discard' leaves", function (m) {
            Opa5.assert.strictEqual(JSON.stringify([m.getProperty("/user/name"), m.getProperty("/user/address"), m.getProperty("/user/rate")]), oBefore, "Name, address and price are as before");
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Settings: account comes first, and signing out leads to the login page", function (Given, When, Then) {
        start(Given);
        When.waitFor({ id: "headerAvatar", viewName: VIEW, actions: new Press() });
        When.waitFor({ id: "editPage", viewName: VIEW, success: function (p) {
            p.getHeaderContent().filter(function (b) { return b.getIcon() === "sap-icon://action-settings"; })[0].firePress();
        } });
        Then.waitFor({ id: "settingsDialog", viewName: VIEW, check: function (d) { return d.isOpen() && d.oPopup.getOpenState() === "OPEN"; }, success: function (d) {
            var aRows = d.findAggregatedObjects(true, function (o) { return o.isA("sap.m.CustomListItem"); }).map(function (o) { return o.getId().split("--").pop(); });
            Opa5.assert.deepEqual(aRows.slice(0, 2), ["blockedUsersRow", "signOutRow"], "Account is on top");
            Opa5.assert.ok(!d.getDomRef().querySelector(".sapMLIB:focus, .sapMBtn:focus"), "No row is framed on opening");
            Opa5.assert.strictEqual(aRows[aRows.length - 1], "deleteAccountRow", "Deleting the account stays last");
        } });
        Then.waitFor({ id: "signOutRow", viewName: VIEW, success: function (o) {
            Opa5.assert.ok(/@/.test(o.getDomRef().textContent), "It says who is signed in: " + o.getDomRef().textContent);
        }, actions: new Press() });
        Then.waitFor({
            controlType: "sap.m.Input", viewName: "helphub.view.Login",
            success: function () { Opa5.assert.ok(!document.querySelector(".sapMDialogOpen"), "The login page is shown with no dialog over it"); },
            errorMessage: "Signing out did not lead to the login page"
        });
        Then.iTeardownMyUIComponent();
    });
});
