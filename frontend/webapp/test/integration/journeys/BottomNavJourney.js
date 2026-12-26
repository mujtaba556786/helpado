sap.ui.define([
    "sap/ui/test/opaQunit",
    "sap/ui/test/Opa5",
    "sap/ui/core/IconPool",
    "helphub/test/integration/pages/DashboardPage",
    "helphub/test/mockserver/MockServer"
], function (opaTest, Opa5, IconPool, DashboardPage, MockServer) {
    "use strict";

    var VIEW = "helphub.view.Dashboard";

    QUnit.module("Bottom navigation — selected state and rhythm", {
        before: function () { MockServer.start(); },
        after: function () { MockServer.stop(); }
    });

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
    // Walk up for the first ancestor with a painted background — a transparent
    // button sits on the bar, so its own background says nothing about contrast.
    function paintedBg(oDom) {
        var el = oDom;
        while (el && el !== document.documentElement) {
            var s = window.getComputedStyle(el).backgroundColor;
            if (s && s !== "transparent" && !/rgba\(0,\s*0,\s*0,\s*0\)/.test(s)) { return s; }
            el = el.parentElement;
        }
        return "rgb(255, 255, 255)";
    }

    // The main screen's menu; the search page carries its own copy for desktop.
    function navButtons(oView) {
        return oView.byId("dashboardPage").findAggregatedObjects(true, function (c) {
            return c.isA("sap.m.Button") && c.hasStyleClass && c.hasStyleClass("hhNavBtn");
        });
    }

    opaTest("Exactly one tab is marked selected, and it is the current one", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("mySchedule");

        Then.waitFor({
            id: "dashboardPage", viewName: VIEW,
            success: function (oPage) {
                var oView = oPage.getParent();
                while (!oView.isA("sap.ui.core.mvc.View")) { oView = oView.getParent(); }
                var aBtns = navButtons(oView);
                Opa5.assert.strictEqual(aBtns.length, 5, "five destinations");

                var aSelected = aBtns.filter(function (b) {
                    return b.getDomRef() && b.getDomRef().getAttribute("data-hhsel") === "true";
                });
                Opa5.assert.strictEqual(aSelected.length, 1,
                    "exactly one tab carries data-hhsel=true");

                var sTab = aSelected[0].getCustomData().filter(function (d) {
                    return d.getKey() === "tab";
                })[0].getValue();
                Opa5.assert.strictEqual(sTab, "mySchedule", "the marked tab is the one navigated to");

                // Selection must not be UI5's primary-action style — that renders a
                // solid fill and reads as a button dropped into the bar.
                aBtns.forEach(function (b) {
                    Opa5.assert.notStrictEqual(b.getType(), "Emphasized",
                        "no nav tab uses the Emphasized (primary action) type");
                });
            },
            errorMessage: "Bottom nav buttons not found"
        });

        Then.iTeardownMyUIComponent();
    });

    opaTest("All five tabs are the same width", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        Then.waitFor({
            id: "dashboardPage", viewName: VIEW,
            success: function (oPage) {
                var oView = oPage.getParent();
                while (!oView.isA("sap.ui.core.mvc.View")) { oView = oView.getParent(); }
                var aWidths = navButtons(oView).map(function (b) {
                    return Math.round(b.getDomRef().getBoundingClientRect().width);
                });
                // Tasks and Messages nest an extra flex item for their badge; they
                // used to collapse to their label width, so the selected pill
                // changed size as you moved along the bar.
                var iMin = Math.min.apply(null, aWidths);
                var iMax = Math.max.apply(null, aWidths);
                Opa5.assert.ok(iMax - iMin <= 1,
                    "tab widths are even (" + aWidths.join(", ") + ")");
            }
        });

        Then.iTeardownMyUIComponent();
    });

    // The Tasks count badge was anchored to the tab's right edge, so on a wide
    // desktop tab it sat on the border to Messages and read as an unread-message
    // count. It must sit on the Tasks icon, inside the Tasks button.
    opaTest("The Tasks badge sits on the Tasks icon, not on the border to Messages", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        Then.waitFor({
            controlType: "sap.m.Button",
            viewName: "helphub.view.Dashboard",
            matchers: function (oBtn) { return oBtn.data("tab") === "tasks"; },
            check: function (aBtns) {
                var oWrap = aBtns[0].getParent().getDomRef();
                return !!oWrap && !!oWrap.querySelector(".hhNavBadge") &&
                       aBtns[0].getModel("appData").getProperty("/openTaskCount") > 0;
            },
            success: function (aBtns) {
                var oBtn   = aBtns[0].getDomRef().getBoundingClientRect();
                var oIcon  = aBtns[0].getDomRef().querySelector(".sapUiIcon").getBoundingClientRect();
                var oBadge = aBtns[0].getParent().getDomRef().querySelector(".hhNavBadge").getBoundingClientRect();
                var fBadgeX = (oBadge.left + oBadge.right) / 2;
                Opa5.assert.ok(oBadge.left > oBtn.left && oBadge.right < oBtn.right,
                    "Badge (" + Math.round(oBadge.left) + "–" + Math.round(oBadge.right) + "px) is inside the Tasks button (" +
                    Math.round(oBtn.left) + "–" + Math.round(oBtn.right) + "px), clear of its right edge");
                // Phone: on the icon. Desktop side menu: at the end of the Tasks row.
                if (window.innerWidth < 1024) {
                    Opa5.assert.ok(Math.abs(fBadgeX - (oIcon.left + oIcon.right) / 2) <= 24,
                        "Badge is within 24px of the Tasks icon centre (" + Math.round((oIcon.left + oIcon.right) / 2) + "px)");
                } else {
                    Opa5.assert.ok(oBadge.top >= oBtn.top && oBadge.bottom <= oBtn.bottom,
                        "Badge lies inside the Tasks row of the side menu");
                }
                // Vertically it has to overlap the icon and stay inside the bar —
                // the bar's sapMBarPH clips overflow, so a badge floated above the
                // bar passes the horizontal checks while being invisible.
                var oBar = aBtns[0].getDomRef().closest(".hhBottomNav").getBoundingClientRect();
                Opa5.assert.ok(oBadge.top >= oBar.top && oBadge.bottom <= oBar.bottom,
                    "Badge (" + Math.round(oBadge.top) + "–" + Math.round(oBadge.bottom) + "px) lies inside the nav bar (" +
                    Math.round(oBar.top) + "–" + Math.round(oBar.bottom) + "px), so it is not clipped");
                Opa5.assert.ok(oBadge.bottom > oIcon.top && oBadge.top < oIcon.bottom,
                    "Badge overlaps the Tasks icon vertically (icon " + Math.round(oIcon.top) + "–" + Math.round(oIcon.bottom) + "px)");
            },
            errorMessage: "Tasks tab has no badge (openTaskCount is 0?)"
        });
        Then.iTeardownMyUIComponent();
    });

    // Only the current tab carries colour. Five filled green squares competed
    // with the page's one green action, so the others are plain grey glyphs.
    opaTest("Only the selected nav item is coloured; the icons are the tile glyph size", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        Then.waitFor({
            id: "dashboardPage", viewName: VIEW,
            check: function () {   // not halfway through the colour fade
                var oBar = Opa5.getWindow().document.querySelector(".hhBottomNav");
                return !!oBar && oBar.getAnimations({ subtree: true }).length === 0;
            },
            success: function (oPage) {
                var oView = oPage.getParent();
                while (!oView.isA("sap.ui.core.mvc.View")) { oView = oView.getParent(); }
                var oWin = Opa5.getWindow();
                var oTileIcon = oWin.document.querySelector(".fiSvcIcon.sapUiIcon");
                Opa5.assert.ok(oTileIcon, "a service tile icon is on screen to compare against");
                var sGlyph = oWin.getComputedStyle(oTileIcon).fontSize;

                navButtons(oView).forEach(function (b) {
                    var oDom = b.getDomRef();
                    var oIcon = oDom.querySelector(".sapMBtnIcon.sapUiIcon");
                    var st = oWin.getComputedStyle(oIcon);
                    var sTab = b.getCustomData().filter(function (d) { return d.getKey() === "tab"; })[0].getValue();
                    var bSel = oDom.getAttribute("data-hhsel") === "true";
                    Opa5.assert.strictEqual(st.fontSize, sGlyph, sTab + " glyph is the tile glyph size (" + sGlyph + ")");
                    Opa5.assert.strictEqual(st.color, bSel ? "rgb(28, 116, 73)" : "rgb(74, 85, 104)",
                        sTab + (bSel ? " (selected) glyph is brand green" : " glyph is grey"));
                    // Phone tints the pill behind the icon, the side menu the whole row.
                    var aBg = [oIcon, oDom.querySelector(".sapMBtnInner")].map(function (el) { return oWin.getComputedStyle(el).backgroundColor; });
                    Opa5.assert.strictEqual(aBg.indexOf("rgb(227, 243, 234)") >= 0, bSel,
                        sTab + (bSel ? " has" : " has no") + " tint (" + aBg.join(" / ") + ")");
                });

                // Saved uses the outline heart: the filled one was the only solid
                // glyph in the row and read heavier than its neighbours.
                var oSaved = navButtons(oView).filter(function (b) {
                    return b.getCustomData().some(function (d) { return d.getKey() === "tab" && d.getValue() === "saved"; });
                })[0];
                Opa5.assert.strictEqual(oSaved && oSaved.getIcon(), "sap-icon://heart-2",
                    "Saved tab uses the outline heart (heart-2)");
                Opa5.assert.ok(IconPool.getIconInfo("heart-2"), "heart-2 exists in the icon font");
            },
            errorMessage: "Bottom nav buttons not found"
        });

        Then.iTeardownMyUIComponent();
    });

    opaTest("Both selected and unselected labels are readable", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        Then.waitFor({
            id: "dashboardPage", viewName: VIEW,
            success: function (oPage) {
                var oView = oPage.getParent();
                while (!oView.isA("sap.ui.core.mvc.View")) { oView = oView.getParent(); }

                navButtons(oView).forEach(function (b) {
                    var oDom = b.getDomRef();
                    var oLabel = oDom.querySelector(".sapMBtnContent");
                    if (!oLabel) { return; }
                    var bSel = oDom.getAttribute("data-hhsel") === "true";
                    var fRatio = contrast(window.getComputedStyle(oLabel).color, paintedBg(oDom));
                    var sTab = b.getCustomData().filter(function (d) {
                        return d.getKey() === "tab";
                    })[0].getValue();
                    // The unselected labels regressed to #4bb87d on white (2.48:1)
                    // when the polish pass dropped the old override and relied on
                    // a theme token transparent buttons do not read.
                    Opa5.assert.ok(fRatio >= 4.5,
                        sTab + (bSel ? " (selected)" : " (unselected)") +
                        " label contrast is " + fRatio.toFixed(2) + ":1");
                });
            }
        });

        Then.iTeardownMyUIComponent();
    });

    // Every scrollable tab runs its ScrollContainer underneath the bottom nav, so
    // each one needs bottom padding of at least the nav's height. Tasks and Find
    // Help had it; Messages and My Schedule did not, and their last row sat behind
    // the nav at maximum scroll with no way to reach it (measured 35px clipped on
    // Messages with a full list). Checking the clearance rather than the clipping
    // keeps the test meaningful even when the fixture's lists are short.
    opaTest("Every tab clears the bottom nav, so its last row is reachable", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        ["findHelp", "tasks", "messages", "mySchedule"].forEach(function (sTab) {
            When.onTheDashboard.iPressNavTab(sTab);

            Then.waitFor({
                id: "dashboardPage",
                viewName: VIEW,
                success: function () {
                    var oNav = document.querySelector(".hhBottomNav");
                    Opa5.assert.ok(oNav, "Bottom nav is present");
                    // As a side menu (desktop) it covers no content, so nothing has to clear it.
                    if (window.innerWidth >= 1024) {
                        var oPanel = document.querySelector("section[id$='dashboardPage-cont']").getBoundingClientRect();
                        Opa5.assert.ok(oPanel.left >= oNav.getBoundingClientRect().right - 1, sTab + ": content starts beside the side menu");
                        return;
                    }
                    var fNavH = oNav.getBoundingClientRect().height;

                    // The visible tab panel's scroll content.
                    var oScroll = Array.prototype.slice
                        .call(document.querySelectorAll(".sapMScrollCont"))
                        .filter(function (el) { return el.offsetParent !== null; })[0];
                    Opa5.assert.ok(oScroll, sTab + ": scroll container is rendered");

                    var oInner = oScroll.querySelector(".sapMScrollContScroll");
                    var oContent = oInner && oInner.firstElementChild;
                    Opa5.assert.ok(oContent, sTab + ": tab content is rendered");

                    // Clearance may sit on the content root or on the one child that
                    // actually holds the list (Find Help puts it on the services grid).
                    var fClear = 0;
                    var aCandidates = [oContent].concat(
                        Array.prototype.slice.call(oContent.querySelectorAll("*")));
                    aCandidates.forEach(function (el) {
                        var f = parseFloat(window.getComputedStyle(el).paddingBottom) || 0;
                        if (f > fClear) { fClear = f; }
                    });

                    Opa5.assert.ok(fClear >= fNavH - 8,
                        sTab + ": clears the " + Math.round(fNavH) + "px nav (" +
                        Math.round(fClear) + "px bottom padding)");
                },
                errorMessage: sTab + ": dashboard page not found"
            });
        });

        Then.iTeardownMyUIComponent();
    });

    // The theme's frame ran straight through the labels. The bar only has its phone
    // layout below 1024px, so a copy of it is measured in a 390px frame.
    opaTest("The keyboard focus frame goes round icon and label, not through them", function (Given, When, Then) {
        var oFrame;
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });
        When.waitFor({
            id: "dashboardPage", viewName: VIEW,
            success: function () {
                oFrame = document.body.appendChild(document.createElement("iframe"));
                oFrame.style.cssText = "position:fixed;top:0;left:0;width:390px;height:300px;border:0";
                var oDoc = oFrame.contentDocument;
                oDoc.documentElement.className = document.documentElement.className;
                oDoc.documentElement.classList.add("hhKeyboardUse");
                oDoc.head.innerHTML = Array.prototype.map.call(document.querySelectorAll("link[rel=stylesheet]"), function (e) {
                    return '<link rel="stylesheet" href="' + e.href + '">';
                }).join("");
                oDoc.body.className = "sapUiBody sapUiSizeCozy";
                oDoc.body.innerHTML = document.querySelector(".hhBottomNav").outerHTML;
            }
        });
        Then.waitFor({
            check: function () {
                return Array.prototype.every.call(oFrame.contentDocument.querySelectorAll("link"), function (e) { return e.sheet; });
            },
            success: function () {
                var oDoc = oFrame.contentDocument, oBar = oDoc.querySelector(".hhBottomNav").getBoundingClientRect();
                var aBtns = oDoc.querySelectorAll(".hhNavBtn");
                Opa5.assert.strictEqual(aBtns.length, 5, "five destinations");
                aBtns.forEach(function (oBtn) {
                    var oInner = oBtn.querySelector(".sapMFocusable"), oBox = oInner.getBoundingClientRect();
                    var oStyle = oFrame.contentWindow.getComputedStyle(oInner, "::before");
                    var oIcon = oBtn.querySelector(".sapMBtnIcon").getBoundingClientRect();
                    var oLabel = oBtn.querySelector(".sapMBtnContent").getBoundingClientRect();
                    var fTop = oBox.top + parseFloat(oStyle.top), fBottom = oBox.bottom - parseFloat(oStyle.bottom);
                    // 2px line plus at least 1px of air
                    Opa5.assert.ok(oIcon.top - fTop >= 3 && fBottom - oLabel.bottom >= 3,
                        oBtn.textContent + ": " + (oIcon.top - fTop).toFixed(1) + "px above, " + (fBottom - oLabel.bottom).toFixed(1) + "px below");
                    Opa5.assert.ok(fTop >= oBar.top && fBottom <= oBar.bottom, "and stays inside the bar");
                });
                oFrame.remove();
            },
            errorMessage: "The copy of the bar did not load its styles"
        });
        Then.iTeardownMyUIComponent();
    });
});
