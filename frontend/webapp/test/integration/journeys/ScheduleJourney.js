/**
 * OPA5 Journey — My Schedule tab (bookings list and status filters).
 *
 * Scenarios covered:
 *  1. My Schedule tab shows the bookings list control
 *  2. Bookings list is populated (has items from mock data)
 *  3. Status filter popover lists all 6 options (all / pending / confirmed / completed / declined / cancelled)
 *  4. Confirmed booking shows a "Success" state badge
 *  5. Pending booking shows a "Warning" state badge
 *  6. Completed booking shows a "None" state badge (grey/neutral)
 *  7. Declined booking shows an "Error" state badge
 *  5. Opening the provider profile dialog shows a numeric rating (not 'No rating')
 *  6. Pressing "confirmed" filter chip limits list to confirmed bookings only
 *  7. Pressing "pending" filter chip limits list to pending bookings only
 *  8. Clearing the active filter chip restores the full list (excluding cancelled)
 */
sap.ui.define([
    "sap/ui/test/opaQunit",
    "sap/ui/test/Opa5",
    "helphub/test/integration/pages/DashboardPage",
    "helphub/test/integration/pages/SchedulePage",
    "helphub/test/mockserver/MockServer"
], function (opaTest, Opa5, DashboardPage, SchedulePage, MockServer) {
    "use strict";

    QUnit.module("My Schedule — bookings list and filters", {
        before: function () { MockServer.start(); },
        after:  function () { MockServer.stop(); }
    });

    // ── 1 & 2. Basic list rendering ───────────────────────────────────────

    opaTest("My Schedule tab shows the bookings list control", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("mySchedule");

        Then.onTheSchedulePage.iSeeBookingsList();
        Then.iTeardownMyUIComponent();
    });

    opaTest("Bookings list is populated with items from mock data", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("mySchedule");

        Then.onTheSchedulePage.iSeeBookingsListFilled();
        Then.iTeardownMyUIComponent();
    });

    opaTest("Each booking card names the other party, never the viewer", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("mySchedule");

        Then.onTheSchedulePage.iSeeTheOtherPartyOnEachCard();
        Then.iTeardownMyUIComponent();
    });

    // A booking copies the helper's category list, stored as the raw API keys
    // joined by commas. The card title rendered that string as-is:
    // "Transport,Cleaning" — no space, and English in every locale.
    opaTest("A booking for several categories reads 'Transport, Cleaning', localised", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("mySchedule");

        Then.waitFor({
            controlType: "sap.m.Title",
            viewName: "helphub.view.Dashboard",
            matchers: function (oTitle) {
                var oCtx = oTitle.getBindingContext("appData");
                return !!oCtx && oCtx.getProperty("id") === "B4";
            },
            success: function (aTitles) {
                var sText = aTitles[0].getText();
                var oBundle = aTitles[0].getModel("i18n").getResourceBundle();
                var sWant = oBundle.getText("serviceTransport") + ", " + oBundle.getText("serviceCleaning");
                Opa5.assert.strictEqual(sText, sWant, "card title is '" + sWant + "' (stored as 'Transport,Cleaning')");
                Opa5.assert.ok(sText.indexOf(",C") < 0 && sText.indexOf(",T") < 0, "no comma without a following space");
            },
            errorMessage: "Booking B4's card title was not rendered"
        });
        Then.iTeardownMyUIComponent();
    });

    // ── 3. Filter chips ───────────────────────────────────────────────────

    opaTest("The status filter popover lists all 6 status options", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("mySchedule");

        Then.onTheSchedulePage.iSeeAllStatusFilterOptions();
        Then.iTeardownMyUIComponent();
    });

    opaTest("Every status filter option has its own icon", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("mySchedule");

        Then.onTheSchedulePage.iSeeEveryStatusIconIsDistinct();
        Then.iTeardownMyUIComponent();
    });

    // ── 4. Booking status badges ──────────────────────────────────────────

    opaTest("Confirmed booking shows an ObjectStatus with state 'Success'", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("mySchedule");

        Then.onTheSchedulePage.iSeeBookingStatusBadge("confirmed", "Success");
        Then.iTeardownMyUIComponent();
    });

    opaTest("Pending booking shows an ObjectStatus with state 'Warning'", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("mySchedule");

        Then.onTheSchedulePage.iSeeBookingStatusBadge("pending", "Warning");
        Then.iTeardownMyUIComponent();
    });

    opaTest("Completed booking shows an ObjectStatus with state 'None'", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("mySchedule");

        Then.onTheSchedulePage.iSeeBookingStatusBadge("completed", "None");
        Then.iTeardownMyUIComponent();
    });

    opaTest("Declined booking shows an ObjectStatus with state 'Error'", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("mySchedule");

        Then.onTheSchedulePage.iSeeBookingStatusBadge("declined", "Error");
        Then.iTeardownMyUIComponent();
    });

    // ── 5. Provider profile dialog shows a rating ─────────────────────────

    opaTest("Pressing Profile on a booking card opens profile dialog with a numeric rating", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("mySchedule");
        When.onTheSchedulePage.iPressViewProfileButton();

        Then.onTheSchedulePage.iSeeProfileDialogWithRating();
        Then.iTeardownMyUIComponent();
    });

    // ── 6. Filter interactions ────────────────────────────────────────────

    opaTest("Pressing 'confirmed' filter chip shows only confirmed bookings", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("mySchedule");
        When.onTheSchedulePage.iPressBookingFilter("confirmed");

        // After filtering, list should still be filled (we have B1 confirmed)
        Then.onTheSchedulePage.iSeeBookingsListFilled();

        // And the list should only contain confirmed status badges
        Then.waitFor({
            id: "bookingsList",
            viewName: "helphub.view.Dashboard",
            success: function (oList) {
                var aItems = oList.getItems().filter(function (i) { return !i.isA("sap.m.GroupHeaderListItem"); });
                // Read the status off the binding context, not the badge text: the
                // badge now shows a translated label ("Confirmed"), while the filter
                // works on the raw value. Asserting on the label would tie this test
                // to the English bundle.
                var bAllConfirmed = aItems.every(function (oItem) {
                    var oCtx = oItem.getBindingContext("appData");
                    return !!oCtx && oCtx.getObject().status === "confirmed";
                });
                Opa5.assert.ok(bAllConfirmed,
                    "After 'confirmed' filter all visible bookings have status 'confirmed'");
            },
            errorMessage: "Bookings list not found for filter verification"
        });

        Then.iTeardownMyUIComponent();
    });

    // The active chip reads "Status: Pending ✕" — the ✕ promises a tap clears
    // the filter, but the tap reopened the menu instead.
    opaTest("Tapping the active status chip clears the filter instead of reopening the menu", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("mySchedule");
        When.onTheSchedulePage.iPressBookingFilter("pending");
        Then.waitFor({
            id: "bookingStatusBtn", viewName: "helphub.view.Dashboard",
            check: function (oBtn) { return oBtn.getModel("appData").getProperty("/bookingStatusFilter") === "pending"; },
            success: function () { Opa5.assert.ok(true, "Pending filter is active"); }
        });

        When.onTheSchedulePage.iOpenBookingStatusMenu();   // the same button — now a "clear" tap

        Then.waitFor({
            id: "bookingStatusBtn", viewName: "helphub.view.Dashboard",
            check: function (oBtn) { return oBtn.getModel("appData").getProperty("/bookingStatusFilter") === "all"; },
            success: function (oBtn) {
                Opa5.assert.ok(true, "Filter is back to 'all'");
                var aOpen = sap.ui.core.Element.registry.filter(function (e) {
                    return e.isA("sap.m.Popover") && e.isOpen && e.isOpen();
                });
                Opa5.assert.strictEqual(aOpen.length, 0, "No status popover was opened by the clearing tap");
                Opa5.assert.strictEqual(oBtn.getType(), "Default", "Chip is back to its neutral look");
            },
            errorMessage: "Tapping the active chip did not clear the status filter"
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Pressing 'pending' filter chip shows only pending bookings", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("mySchedule");
        When.onTheSchedulePage.iPressBookingFilter("pending");

        Then.onTheSchedulePage.iSeeBookingsListFilled();

        Then.waitFor({
            id: "bookingsList",
            viewName: "helphub.view.Dashboard",
            success: function (oList) {
                var aItems = oList.getItems().filter(function (i) { return !i.isA("sap.m.GroupHeaderListItem"); });
                // Read the status off the binding context, not the badge text: the
                // badge now shows a translated label ("Confirmed"), while the filter
                // works on the raw value. Asserting on the label would tie this test
                // to the English bundle.
                var bAllPending = aItems.every(function (oItem) {
                    var oCtx = oItem.getBindingContext("appData");
                    return !!oCtx && oCtx.getObject().status === "pending";
                });
                Opa5.assert.ok(bAllPending,
                    "After 'pending' filter all visible bookings have status 'pending'");
            },
            errorMessage: "Bookings list not found after pending filter"
        });

        Then.iTeardownMyUIComponent();
    });

    opaTest("Clearing the filter chip restores the full (non-cancelled) list", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("mySchedule");
        When.onTheSchedulePage.iPressBookingFilter("confirmed"); // narrow first
        // The active chip ("Status: Confirmed ✕") clears on tap; the popover's
        // "All" entry is only reachable from the neutral state.
        When.onTheSchedulePage.iOpenBookingStatusMenu();         // then reset

        // With 4 non-cancelled bookings in mock data (B1–B4), list should show 4 items
        Then.waitFor({
            id: "bookingsList",
            viewName: "helphub.view.Dashboard",
            success: function (oList) {
                Opa5.assert.ok(oList.getItems().filter(function (i) { return !i.isA("sap.m.GroupHeaderListItem"); }).length >= 4,
                    "After reset to 'all', at least 4 bookings visible (cancelled hidden by default)");
            },
            errorMessage: "Bookings list not found for 'all' filter verification"
        });

        Then.iTeardownMyUIComponent();
    });

    // ── Mark as completed ─────────────────────────────────────────────────
    // Reviews require a completed booking, and nothing used to move a booking
    // into that state, so this action is what makes reviewing possible at all.
    // It must appear only on the customer's own confirmed booking whose date has
    // passed — B1 (confirmed, 2025-06-20) qualifies; B2 (pending) must not.

    opaTest("Confirmed past booking offers 'Mark as completed'", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("mySchedule");

        Then.waitFor({
            controlType: "sap.m.Button",
            viewName: "helphub.view.Dashboard",
            matchers: function (oBtn) {
                if (!oBtn.getText || oBtn.getText() !== "Mark as completed") return false;
                // getVisible() is the control's own flag — a button inside a hidden
                // parent still reports true. Check it is actually rendered.
                var oDom = oBtn.getDomRef();
                return !!oDom && oDom.offsetParent !== null;
            },
            success: function (aButtons) {
                var aStatuses = aButtons.map(function (b) {
                    var oCtx = b.getBindingContext("appData");
                    return oCtx && oCtx.getObject() ? oCtx.getObject().status : "?";
                });
                Opa5.assert.ok(aButtons.length > 0, "'Mark as completed' is offered");
                Opa5.assert.ok(
                    aStatuses.every(function (s) { return s === "confirmed"; }),
                    "only on confirmed bookings (got: " + aStatuses.join(", ") + ")"
                );
            },
            errorMessage: "'Mark as completed' was not offered on any confirmed past booking"
        });

        Then.iTeardownMyUIComponent();
    });

    // ── Groups, dates and actions ─────────────────────────────────────────
    // Past and upcoming bookings were mixed by the day they were made, dates had
    // no weekday, and every action took a line of its own.

    opaTest("Upcoming bookings come first, past ones look past, and each date reads clearly", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });
        When.onTheDashboard.iPressNavTab("mySchedule");
        Then.waitFor({
            id: "bookingsList", viewName: "helphub.view.Dashboard",
            matchers: function (oList) { return oList.getItems().length > 0 && !!oList.getItems()[0].getDomRef(); },
            success: function (oList) {
                var aSeen = oList.getItems().map(function (i) {
                    return i.isA("sap.m.GroupHeaderListItem") ? i.getTitle() : i.getBindingContext("appData").getProperty("id");
                });
                Opa5.assert.deepEqual(aSeen, ["Upcoming", "B8", "B7", "Past and closed", "B6", "B2", "B1", "B4", "B3"],
                    "Next appointment first, then the most recent past one");
                var card = function (sId) {
                    return oList.getItems().filter(function (i) { var c = i.getBindingContext("appData"); return c && c.getProperty("id") === sId; })[0];
                };
                var when = function (sId) { return card(sId).getDomRef().querySelector(".hhBookingWhen .sapMText").textContent; };
                Opa5.assert.strictEqual(when("B8"), "Tomorrow, 16:00", "Tomorrow is named");
                Opa5.assert.ok(/^Fri, (20 Jun|Jun 20,) 2025, 10:00$/.test(when("B1")), "Weekday, date, year, time: " + when("B1"));
                var chip = function (sId) { return getComputedStyle(card(sId).getDomRef().querySelector(".hhStatusChip")).backgroundColor; };
                Opa5.assert.strictEqual(chip("B7"), "rgb(227, 243, 234)", "Confirmed and ahead is green");
                var status = function (sId) { return card(sId).getDomRef().querySelector(".hhStatusChip .sapMObjStatusText").textContent; };
                Opa5.assert.strictEqual(status("B2"), "Expired - no reply", "A request nobody answered in time");
                Opa5.assert.strictEqual(status("B8"), "Pending", "One that can still be answered");
                Opa5.assert.strictEqual(chip("B2"), "rgb(238, 241, 240)", "Expired is grey, not a warning");
                Opa5.assert.strictEqual(chip("B1"), "rgb(238, 241, 240)", "Confirmed but over is grey");
            },
            errorMessage: "Bookings were not rendered"
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("A card's buttons share one row, and a helper is not sent to their own profile", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });
        When.onTheDashboard.iPressNavTab("mySchedule");
        Then.waitFor({
            id: "bookingsList", viewName: "helphub.view.Dashboard",
            matchers: function (oList) { return oList.getItems().length > 0 && !!oList.getItems()[0].getDomRef(); },
            success: function (oList) {
                var buttons = function (sId) {
                    var oItem = oList.getItems().filter(function (i) { var c = i.getBindingContext("appData"); return c && c.getProperty("id") === sId; })[0];
                    return Array.prototype.slice.call(oItem.getDomRef().querySelectorAll(".sapMBtn"));
                };
                var texts = function (sId) { return buttons(sId).map(function (b) { return b.textContent; }); };
                Opa5.assert.deepEqual(texts("B8"), ["Accept", "Decline"], "A request I received: accept or decline, no Profile");
                Opa5.assert.deepEqual(texts("B2"), ["Find other helpers", "Profile"], "A request I made that nobody answered in time");
                Opa5.assert.deepEqual(texts("B1"), ["Mark as completed", "Message", "Profile"], "A confirmed one that is over");
                // The test runner draws the app at half the width of a phone window,
                // narrower than any phone; there the buttons may wrap.
                if (oList.getDomRef().getBoundingClientRect().width < 340) { return; }
                ["B8", "B2", "B1"].forEach(function (sId) {
                    var aRects = buttons(sId).map(function (b) { return b.getBoundingClientRect(); });
                    Opa5.assert.ok(Math.abs(aRects[0].top - aRects[1].top) < 2 && aRects[1].right <= window.innerWidth, sId + ": both buttons in one row, on screen");
                });
            },
            errorMessage: "Bookings were not rendered"
        });
        Then.iTeardownMyUIComponent();
    });
});
