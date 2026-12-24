/**
 * OPA5 Page Object — Book a Helper dialog and the onboarding dialog.
 *
 * Covers the two things that were wrong before:
 *  - the booking dialog never showed the helper's rate, so people committed
 *    to a booking without ever seeing a price;
 *  - onboarding step 3 rendered 12 hardcoded English category names that had
 *    drifted from the real 10-entry catalogue in model/ServiceConstants.js.
 */
sap.ui.define([
    "sap/ui/test/Opa5",
    "sap/ui/test/actions/Press",
    "helphub/model/ServiceConstants"
], function (Opa5, Press, ServiceConstants) {
    "use strict";

    var DASHBOARD_VIEW = "helphub.view.Dashboard";

    function findIn(oRoot, fnMatch) {
        var aHits = [];
        oRoot.findAggregatedObjects(true, function (oChild) {
            if (fnMatch(oChild)) { aHits.push(oChild); }
            return false;
        });
        return aHits;
    }

    Opa5.createPageObjects({
        onTheBookingDialog: {
            actions: {
                iPressBook: function () {
                    return this.waitFor({
                        controlType: "sap.m.Button",
                        searchOpenDialogs: true,
                        matchers: function (oBtn) {
                            return oBtn.getIcon() === "sap-icon://appointment-2" && oBtn.getVisible();
                        },
                        actions: new Press(),
                        errorMessage: "Book button not found in the profile dialog"
                    });
                },

                /**
                 * MockServer seeds helpado_onboarded so the dialog never blocks the other
                 * journeys; open it explicitly through the controller instead.
                 */
                iOpenOnboarding: function () {
                    return this.waitFor({
                        id: "bookingsList",
                        viewName: DASHBOARD_VIEW,
                        success: function (oCtrl) {
                            var oView = oCtrl;
                            while (oView && !oView.isA("sap.ui.core.mvc.View")) {
                                oView = oView.getParent();
                            }
                            var oController = oView.getController();
                            localStorage.removeItem("helpado_onboarded");
                            oController._checkOnboarding();
                            Opa5.assert.ok(true, "Onboarding dialog requested");
                        },
                        errorMessage: "Could not reach the Dashboard controller"
                    });
                },

                iPressOnboardingNext: function () {
                    return this.waitFor({
                        controlType: "sap.m.Dialog",
                        matchers: function (oDialog) { return oDialog.getId().indexOf("onboardingDialog") >= 0; },
                        success: function (aDialogs) {
                            var aBtns = aDialogs[0].getButtons().filter(function (b) { return b.getVisible(); });
                            // Last visible footer button is always Next / Get started.
                            aBtns[aBtns.length - 1].firePress();
                            Opa5.assert.ok(true, "Pressed the onboarding Next button");
                        },
                        errorMessage: "Onboarding dialog not open"
                    });
                },

                /**
                 * Onboarding is modal: leaving it open makes every later test fail
                 * with "hidden behind a blocking popup layer". Always finish with
                 * this, which also restores the flag MockServer seeds.
                 */
                iDismissOnboarding: function () {
                    return this.waitFor({
                        controlType: "sap.m.Dialog",
                        matchers: function (oDialog) { return oDialog.getId().indexOf("onboardingDialog") >= 0; },
                        success: function (aDialogs) {
                            aDialogs[0].close();
                            localStorage.setItem("helpado_onboarded", "1");
                            Opa5.assert.ok(true, "Onboarding dialog dismissed");
                        },
                        errorMessage: "Onboarding dialog not open"
                    });
                },

                iPressOnboardingBack: function () {
                    return this.waitFor({
                        controlType: "sap.m.Dialog",
                        matchers: function (oDialog) { return oDialog.getId().indexOf("onboardingDialog") >= 0; },
                        success: function (aDialogs) {
                            var aBack = aDialogs[0].getButtons().filter(function (b) {
                                return b.getVisible() && b.getType() === "Transparent";
                            });
                            Opa5.assert.ok(aBack.length === 1,
                                "Exactly one Transparent footer button visible (Back) beyond step 1");
                            aBack[0].firePress();
                        },
                        errorMessage: "Onboarding dialog not open"
                    });
                },

                /**
                 * Opens the Preferred Time clock popover the way the clock icon
                 * press does. (Not toggleOpen(): in 1.120 its argument means
                 * "is currently open", so toggleOpen(true) closes.)
                 */
                iOpenTheTimePicker: function () {
                    return this.waitFor({
                        id: "bookingTime",
                        viewName: DASHBOARD_VIEW,
                        success: function (oCtrl) {
                            oCtrl._openPicker();
                            Opa5.assert.ok(true, "Time picker popover requested");
                        },
                        errorMessage: "bookingTime control not found"
                    });
                },

                iLeaveTheStatusFilterOn: function (sStatus) {
                    return this.waitFor({
                        id: "dashboardPage",   // the schedule panel itself is hidden on other tabs
                        viewName: DASHBOARD_VIEW,
                        success: function (oPage) {
                            oPage.getModel("appData").setProperty("/bookingStatusFilter", sStatus);
                        },
                        errorMessage: "dashboardPage not found"
                    });
                },

                /** Book straight from a provider card on the Local Experts search page. */
                iPressBookOnTheFirstSearchResult: function () {
                    return this.waitFor({
                        controlType: "sap.m.Button",
                        viewName: DASHBOARD_VIEW,
                        matchers: function (oBtn) {
                            return oBtn.hasStyleClass("hhExpertBookBtn") && oBtn.getVisible();
                        },
                        actions: new Press(),
                        errorMessage: "No Book button on the search results"
                    });
                },

                /** Date is required; the picker itself is covered elsewhere. */
                iFillABookingDate: function () {
                    return this.waitFor({
                        id: "bookingDate",
                        viewName: DASHBOARD_VIEW,
                        success: function (oDP) {
                            oDP.getModel("appData").setProperty("/bookingForm/date", "2030-01-15");
                            Opa5.assert.ok(true, "Booking date set");
                        },
                        errorMessage: "bookingDate control not found"
                    });
                },

                iSendTheBookingRequest: function () {
                    return this.waitFor({
                        controlType: "sap.m.Dialog",
                        searchOpenDialogs: true,
                        matchers: function (oDlg) { return oDlg.getId().indexOf("bookingDialog") >= 0; },
                        success: function (aDialogs) {
                            // beginButton is re-parented into the dialog's footer toolbar,
                            // so ask the dialog for it rather than matching by parent.
                            var oSend = aDialogs[0].getBeginButton();
                            Opa5.assert.ok(oSend && oSend.getVisible(), "Send Booking Request button is present");
                            oSend.firePress();
                        },
                        errorMessage: "Booking dialog not open"
                    });
                },

                iConfirmTheBookingSentMessage: function () {
                    return this.waitFor({
                        controlType: "sap.m.Dialog",
                        searchOpenDialogs: true,
                        matchers: function (oDlg) {
                            return oDlg.getType() === "Message" && oDlg.getId().indexOf("__success") === 0;
                        },
                        success: function (aDialogs) {
                            var aBtns = aDialogs[0].getButtons();
                            Opa5.assert.ok(aBtns.length >= 1, "Booking-sent message has a close button");
                            aBtns[0].firePress();
                        },
                        errorMessage: "Booking Request Sent message did not appear"
                    });
                },

                iCloseTheTimePicker: function () {
                    return this.waitFor({
                        id: "bookingTime",
                        viewName: DASHBOARD_VIEW,
                        success: function (oCtrl) {
                            oCtrl._closePicker();
                        },
                        errorMessage: "bookingTime control not found"
                    });
                }
            },

            assertions: {
                /**
                 * The regression this guards: the dialog previously showed service,
                 * date, time and message but no price at all.
                 */
                iSeeTheHelperRate: function () {
                    return this.waitFor({
                        controlType: "sap.m.Dialog",
                        matchers: function (oDialog) { return oDialog.getId().indexOf("bookingDialog") >= 0; },
                        success: function (aDialogs) {
                            var aRate = findIn(aDialogs[0], function (c) {
                                return /bookingRate$/.test(c.getId());
                            });
                            Opa5.assert.ok(aRate.length >= 1,
                                "Booking dialog renders an ObjectStatus for the rate");
                            var sText = aRate[0].getText();
                            Opa5.assert.ok(!!sText,
                                "Rate field is not blank (got: '" + sText + "')");

                            var vRate = aDialogs[0].getModel("appData").getProperty("/selectedProfile/rate");
                            if (vRate) {
                                Opa5.assert.ok(
                                    sText.indexOf(String(vRate)) >= 0 && /\/hr$/.test(sText),
                                    "Rate shows the helper's actual rate with a per-hour suffix " +
                                    "(rate " + vRate + ", got '" + sText + "')");
                            }
                        },
                        errorMessage: "Booking dialog did not open"
                    });
                },

                /**
                 * Free-text time entry let people type anything ("3pm", "afternoon")
                 * straight into the database.
                 */
                iSeeATimePicker: function () {
                    return this.waitFor({
                        id: "bookingTime",
                        viewName: DASHBOARD_VIEW,
                        success: function (oCtrl) {
                            Opa5.assert.ok(oCtrl.isA("sap.m.TimePicker"),
                                "Preferred time is a TimePicker, not a free-text Input");
                        },
                        errorMessage: "bookingTime control not found"
                    });
                },

                /**
                 * The helpmate theme was exported against UI5 1.147, whose clock CSS
                 * shows the active face via .sapMTPCFadeIn/.sapMTPCDisplay. The app
                 * runs 1.120, which renders .sapMTPCActive instead — so the face
                 * stayed display:none and the popover was an empty box. 1.147 also
                 * moved .sapMTPClockCover (the hit area the JS measures for centre
                 * and ring radii) outside the dial, which shifted the ring maths.
                 * See themes/sap/m/themes/helpmate/README-ui5-version-patches.md.
                 *
                 * Checks the behaviour, not the CSS: the face has a height, and
                 * hit-testing the centre of "9" (outer ring) and "21" (inner ring)
                 * selects exactly those hours.
                 */
                iSeeAUsableClockFace: function () {
                    return this.waitFor({
                        id: "bookingTime",
                        viewName: DASHBOARD_VIEW,
                        check: function (oTP) {
                            // The clocks control is created lazily on first open
                            var oClocks = oTP._getClocks();
                            var oClock = oClocks && oClocks.getAggregation("_clocks")[0];
                            var oDom = oClock && oClock.getDomRef();
                            return !!oDom && oDom.classList.contains("sapMTPCActive") &&
                                   oDom.getBoundingClientRect().height > 0;
                        },
                        success: function (oTP) {
                            var oClock = oTP._getClocks().getAggregation("_clocks")[0];
                            var oDom   = oClock.getDomRef();
                            Opa5.assert.ok(oDom.getBoundingClientRect().height > 100,
                                "Hours clock face is rendered (height " +
                                Math.round(oDom.getBoundingClientRect().height) + "px), not display:none");

                            var oCover = oDom.querySelector(".sapMTPClockCover").getBoundingClientRect();
                            var oDial  = oDom.querySelector(".sapMTPCDial").getBoundingClientRect();
                            Opa5.assert.ok(
                                Math.abs(oCover.left - oDial.left) <= 1 && Math.abs(oCover.top - oDial.top) <= 1 &&
                                Math.abs(oCover.width - oDial.width) <= 1,
                                "Clock hit area sits exactly on the dial (cover " + Math.round(oCover.width) +
                                "px vs dial " + Math.round(oDial.width) + "px)");

                            oClock._calculateDimensions();
                            [9, 21].forEach(function (iHour) {
                                var oNum = oDom.querySelector("#" + oClock.getId() + "-" + iHour).getBoundingClientRect();
                                oClock._calculatePosition(oNum.left + oNum.width / 2, oNum.top + oNum.height / 2);
                                Opa5.assert.strictEqual(oClock._iSelectedValue, iHour,
                                    "Tapping the centre of \"" + iHour + "\" selects " + iHour +
                                    " (got " + oClock._iSelectedValue + ")");
                            });
                        },
                        errorMessage: "Hours clock face never became visible in the time picker popover"
                    });
                },

                /**
                 * After "Booking Request Sent" the code switched /currentTab to
                 * mySchedule, but the tab panels live on dashboardPage and the inner
                 * NavContainer was still on the Local Experts searchPage — so the
                 * user was left on the search results and never saw the booking.
                 */
                iAmOnMyScheduleAfterBooking: function () {
                    return this.waitFor({
                        id: "navContainer",
                        viewName: DASHBOARD_VIEW,
                        check: function (oNav) {
                            var oPage = oNav.getCurrentPage();
                            return !!oPage && oPage.getId().indexOf("dashboardPage") >= 0;
                        },
                        success: function (oNav) {
                            Opa5.assert.ok(true, "NavContainer is back on dashboardPage after booking");
                            Opa5.assert.strictEqual(
                                oNav.getModel("appData").getProperty("/currentTab"), "mySchedule",
                                "My Schedule tab is selected after booking");
                            Opa5.assert.strictEqual(
                                oNav.getModel("appData").getProperty("/bookingStatusFilter"), "all",
                                "Status filter is reset so the new booking is visible");
                        },
                        errorMessage: "Still on the search page after the booking was sent"
                    });
                },

                /**
                 * Step 3 must be driven by ServiceConstants (localised through i18n),
                 * not a second hardcoded English list that drifts from the catalogue.
                 */
                iSeeInterestChipsFromTheCatalogue: function () {
                    return this.waitFor({
                        controlType: "sap.m.Dialog",
                        matchers: function (oDialog) { return oDialog.getId().indexOf("onboardingDialog") >= 0; },
                        success: function (aDialogs) {
                            var aChips = findIn(aDialogs[0], function (c) {
                                return c.isA("sap.m.Button") && !!c.data("interestKey");
                            });
                            Opa5.assert.strictEqual(aChips.length, ServiceConstants.length,
                                "Onboarding shows exactly " + ServiceConstants.length +
                                " interest chips, one per catalogue category");

                            var aKeys = aChips.map(function (c) { return c.data("interestKey"); }).sort();
                            var aExpected = ServiceConstants.map(function (s) { return s.name; }).sort();
                            Opa5.assert.deepEqual(aKeys, aExpected,
                                "Chip keys are exactly the ServiceConstants category names");

                            var bAllLabelled = aChips.every(function (c) { return !!c.getText(); });
                            Opa5.assert.ok(bAllLabelled,
                                "Every chip has a label resolved from the i18n bundle");
                        },
                        errorMessage: "Onboarding dialog not open"
                    });
                },

                /**
                 * Safety used to hide behind a ⋯ overflow menu that opened an
                 * ActionSheet. Both are gone: the two actions are named links at the
                 * foot of the profile, each opening its own dialog in one tap.
                 */
                /**
                 * The four fact rows (Rate / Experience / Language / Location) used
                 * StandardListItem, which sizes its icon box but lets the glyph inherit
                 * the app line-height — on a phone at 1.3x font scale that clipped every
                 * one of them. It also let each glyph keep its own natural width, so the
                 * icons did not start on a common vertical line.
                 */
                iSeeAlignedFactIcons: function () {
                    return this.waitFor({
                        controlType: "sap.m.Dialog",
                        matchers: function (oDialog) { return oDialog.getId().indexOf("profileDialog") >= 0; },
                        success: function (aDialogs) {
                            var oList;
                            aDialogs[0].findAggregatedObjects(true, function (c) {
                                if (!oList && c.isA("sap.m.List")) { oList = c; }
                                return false;
                            });
                            Opa5.assert.ok(oList, "The facts list is present");

                            var aIcons = [];
                            oList.findAggregatedObjects(true, function (c) {
                                if (c.isA("sap.ui.core.Icon")) { aIcons.push(c); }
                                return false;
                            });
                            Opa5.assert.strictEqual(aIcons.length, 5, "Five fact icons render");

                            // A shared explicit width is what puts the glyphs on one line;
                            // without it each icon falls back to its own natural width.
                            var aWidths = aIcons.map(function (o) { return o.getWidth(); });
                            var aUnique = aWidths.filter(function (w, i) { return aWidths.indexOf(w) === i; });
                            Opa5.assert.strictEqual(aUnique.length, 1,
                                "All four icons share one box width (" + aWidths.join(", ") + ")");
                            Opa5.assert.ok(aUnique[0],
                                "That width is set explicitly rather than left to the glyph");

                            aIcons.forEach(function (oIcon) {
                                Opa5.assert.strictEqual(oIcon.getColor(), "#2E8B57",
                                    oIcon.getSrc() + " uses the brand green");
                            });

                            // The list used to run edge to edge while About/Reviews were
                            // inset, so nothing in the dialog lined up.
                            Opa5.assert.ok(oList.hasStyleClass("sapUiMediumMarginBeginEnd"),
                                "The list carries the same side margin as the About block");
                        },
                        errorMessage: "Profile dialog facts list not found"
                    });
                },

                /**
                 * The ratings were sap.m.RatingIndicators. That control sizes each star's
                 * slot from the unscaled iconSize while Android's WebView text zoom
                 * multiplies the glyph on top, so every star was clipped at its slot edge
                 * and overlapped its neighbour — 23px of glyph in a 21px slot, measured on
                 * device, at any iconSize. They are five plain Icons now.
                 */
                iSeeASizedProfileRating: function () {
                    return this.waitFor({
                        controlType: "sap.m.Dialog",
                        matchers: function (oDialog) { return oDialog.getId().indexOf("profileDialog") >= 0; },
                        success: function (aDialogs) {
                            var aStars = [];
                            var bRatingIndicator = false;
                            aDialogs[0].findAggregatedObjects(true, function (c) {
                                if (c.isA("sap.m.RatingIndicator")) { bRatingIndicator = true; }
                                if (c.isA("sap.ui.core.Icon") &&
                                    /favorite|unfavorite/.test(c.getSrc() || "")) { aStars.push(c); }
                                return false;
                            });

                            Opa5.assert.notOk(bRatingIndicator,
                                "No RatingIndicator remains — its stars clip under font scaling");
                            Opa5.assert.strictEqual(aStars.length % 5, 0,
                                "Stars come in rows of five (" + aStars.length + " found)");
                            Opa5.assert.ok(aStars.length >= 5, "The header rating renders five stars");

                            aStars.forEach(function (oStar) {
                                // No fixed width: a box in any unit is eventually overrun by
                                // the zoomed glyph and clips it. Unset, the star is as wide
                                // as it draws.
                                Opa5.assert.strictEqual(oStar.getWidth(), "",
                                    "Star has no fixed box width to clip against");
                                Opa5.assert.ok(oStar.getSize(),
                                    "Star glyph size is set rather than inherited");
                            });
                        },
                        errorMessage: "Profile dialog rating not found"
                    });
                },

                iSeeTwoDirectSafetyLinks: function () {
                    return this.waitFor({
                        controlType: "sap.m.Dialog",
                        matchers: function (oDialog) { return oDialog.getId().indexOf("profileDialog") >= 0; },
                        success: function (aDialogs) {
                            var oDialog = aDialogs[0];

                            var aOverflow = [];
                            var aSafety   = [];
                            oDialog.findAggregatedObjects(true, function (c) {
                                if (!c.isA || !c.isA("sap.m.Button")) { return false; }
                                if (c.getIcon() === "sap-icon://overflow") { aOverflow.push(c); }
                                var sText = c.getText();
                                // "Unblock" exists too, but only shows for a user I blocked;
                                // count what the reader sees, not every control in the tree.
                                if (sText && c.getVisible() && /report|block|melden|blockieren|bildir|engelle/i.test(sText)) {
                                    aSafety.push(c);
                                }
                                return false;
                            });

                            Opa5.assert.strictEqual(aOverflow.length, 0,
                                "No overflow (⋯) button remains on the profile");
                            Opa5.assert.strictEqual(aSafety.length, 2,
                                "Report and Block are two separate named links (found " +
                                aSafety.map(function (b) { return b.getText(); }).join(", ") + ")");

                            var bLabelled = aSafety.every(function (b) {
                                var t = b.getText();
                                return t && t !== "reportThisHelper" && t !== "blockThisHelper";
                            });
                            Opa5.assert.ok(bLabelled, "Both links resolve through the i18n bundle");
                            Opa5.assert.ok(aSafety.every(function (b) { return b.getType() === "Transparent"; }),
                                "Both stay muted, so they do not compete with Book and Message");
                        },
                        errorMessage: "Profile dialog not open"
                    });
                },

                iSeeOnlyTheRightProfileActions: function () {
                    return this.waitFor({
                        controlType: "sap.m.Dialog",
                        matchers: function (oDialog) { return oDialog.getId().indexOf("profileDialog") >= 0; },
                        success: function (aDialogs) {
                            var oDialog = aDialogs[0];
                            var oModel  = oDialog.getModel("appData");
                            var bOwn    = oModel.getProperty("/isOwnProfile");

                            var aRows = [];
                            oDialog.findAggregatedObjects(true, function (c) {
                                if (c.isA("sap.m.HBox")) {
                                    var sKids = c.getItems().map(function (i) {
                                        return i.getText ? i.getText() : "";
                                    }).filter(Boolean).join("/");
                                    if (sKids) { aRows.push({ kids: sKids, visible: c.getVisible() }); }
                                }
                                return false;
                            });

                            var oEdit  = aRows.filter(function (r) { return /Edit/i.test(r.kids); })[0];
                            var oOther = aRows.filter(function (r) { return /Book|Message/i.test(r.kids); })[0];
                            Opa5.assert.ok(oEdit && oOther, "Both action rows exist in the dialog");
                            Opa5.assert.ok(!(oEdit.visible && oOther.visible),
                                "Book/Message and Edit Profile are never both visible " +
                                "(edit=" + oEdit.visible + ", other=" + oOther.visible + ")");
                            Opa5.assert.strictEqual(oEdit.visible, !!bOwn,
                                "Edit Profile shows only on your own profile (isOwnProfile=" + bOwn + ")");
                        },
                        errorMessage: "Profile dialog not open"
                    });
                },

                iSeeOnboardingStep: function (iStep) {
                    return this.waitFor({
                        controlType: "sap.m.Dialog",
                        matchers: function (oDialog) { return oDialog.getId().indexOf("onboardingDialog") >= 0; },
                        success: function (aDialogs) {
                            var oModel = aDialogs[0].getModel("appData");
                            Opa5.assert.strictEqual(oModel.getProperty("/onboarding/step"), iStep,
                                "Onboarding is on step " + iStep);
                        },
                        errorMessage: "Onboarding dialog not open"
                    });
                },

                // Step 2's four rows led with sap.m.Avatar initials="1".."4". Avatar
                // accepts only LETTERS as initials, so all four fell back to the
                // default person glyph and the tour showed four identical icons.
                iSeeDistinctIconsOnTheHowItWorksRows: function () {
                    return this.waitFor({
                        controlType: "sap.ui.core.Icon",
                        matchers: function (oIcon) { return oIcon.hasStyleClass("hhTourStepIcon"); },
                        check: function (aIcons) { return aIcons.length === 4 && aIcons.every(function (i) { return !!i.getDomRef(); }); },
                        success: function (aIcons) {
                            var aSrc = aIcons.map(function (i) { return i.getSrc(); });
                            Opa5.assert.strictEqual(aSrc.length, 4, "four step icons");
                            Opa5.assert.strictEqual(new Set(aSrc).size, 4, "all four are different (" + aSrc.join(", ") + ")");
                            Opa5.assert.ok(aSrc.every(function (s) { return s.indexOf("person-placeholder") < 0; }), "none is the person fallback");
                            Opa5.assert.ok(findIn(aIcons[0].getParent().getParent().getParent(), function (c) { return c.isA("sap.m.Avatar"); }).length === 0,
                                "no Avatar left on the step rows");
                        },
                        errorMessage: "How-it-works step icons not rendered"
                    });
                }
            }
        }
    });
});
