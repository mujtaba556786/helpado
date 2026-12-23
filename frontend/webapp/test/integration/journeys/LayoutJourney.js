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
    "helphub/test/mockserver/MockServer"
], function (opaTest, Opa5, Press, DashboardPage, MockServer) {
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
        start(Given);
        Then.waitFor({
            id: "dashboardPage", viewName: VIEW,
            check: function () { return document.querySelectorAll(".fiSvcCard").length >= 10; },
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
                        "All " + aTiles.length + " categories are visible without scrolling");
                }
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
                Opa5.assert.ok(aMid.length >= 4 && Math.max.apply(null, aMid) - Math.min.apply(null, aMid) <= 1,
                    "Button centres line up (" + aMid.map(Math.round).join(", ") + ")");
                if (!isWide()) { return; }
                var oCard = rect(document.querySelector(".hhExpertCard")), oMap = rect(document.querySelector("#googleMap"));
                Opa5.assert.ok(oMap.left >= oCard.right, "Map starts right of the helper cards");
                Opa5.assert.ok(oCard.top < window.innerHeight / 2, "First helper is in the upper half of the window (" + Math.round(oCard.top) + "px)");
            }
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
            searchOpenDialogs: true, controlType: "sap.m.Dialog",
            check: function () { return !!document.querySelector(".hhBubble[data-hhown='true'] .sapMText"); },
            success: function (a) {
                var oBubble = document.querySelector(".hhBubble[data-hhown='true']");
                Opa5.assert.strictEqual(getComputedStyle(oBubble).backgroundColor, "rgb(28, 116, 73)", "bubble is brand green");
                Opa5.assert.strictEqual(getComputedStyle(oBubble.querySelector(".sapMText")).color, "rgb(255, 255, 255)", "text is white");
                a[0].close();
            }
        });
        Then.iTeardownMyUIComponent();
    });
});
