/**
 * AllJourneys.js — entry point for the OPA5 integration-test suite.
 *
 * Loaded by opaTests.qunit.html via data-sap-ui-oninit.
 * Every journey module is listed here; adding a new one only requires
 * an extra entry in the dependency array below.
 *
 * Journey coverage:
 *  DashboardJourney     — original smoke tests (activity strip, CTA, hero badge, badges, tab)
 *  ServiceTilesJourney  — service grid render, hero badge, header controls, tile spot-checks
 *  SearchJourney        — tile press → results page, Sponsored/PRO badges, map toggle, search field
 *  ScheduleJourney      — bookings list, all 5 status badges, 6 filter chips, profile dialog rating, filter interactions
 *  TasksJourney         — Browse/My Tasks toggle, feed list, OPEN badge, search, category filter, dialog
 *  MessagesJourney      — conversations list, unread badge, DM chat dialog
 *  NotificationsJourney — bell, dialog, items, Mark-all-read, filter chips
 *  NavigationJourney    — tab cycle, tile→search, back-nav, NavContainer page existence
 *  AboutJourney         — Settings tab hero, legal/support list items, version, made-in text
 *  BookingJourney       — booking dialog rate + TimePicker, onboarding chips + Back button
 *  PolishJourney        — nav contrast, empty message/saved states, profile availability
 *  LoginJourney         — brand logo, subtitle, neighbourhood scene, Sign In contrast
 *  HelpFaqJourney       — real FAQ content, settings section labels not duplicated
 *  HeaderJourney        — header items centred on the bar, equal targets and gaps
 *  BottomNavJourney     — one selected tab, even widths, readable labels both states
 *  RatingJourney        — tappable star icons write /newRating, empty submit refused, compact dialog
 *  PopoverJourney       — popover arrows centred on their opener (theme param), rating dialog initial focus
 *  SessionJourney       — saved session survives network errors and 5xx; only a 401/403 logs out
 *  CategoryIconJourney  — SVG and glyph category icons: one size and colour in every picker
 *  LiveSiteJourney      — helper count wording, no stars without reviews, GPS never sent, own initials
 *  HomeJourney          — home: search box to category or name, next booking, open tasks nearby
 *  EmptyStatesJourney   — saved helpers survive a reload; every empty screen offers one next step
 *  AvailabilityJourney  — paused helpers, hours in the booking form, expired requests, Browse near you
 *  MobileUsabilityJourney — text sizes, 44px tap areas, one scroll area per page
 *  FinishingTouchesJourney — home search empties itself, booking form layout, chat header, deleted messages and users
 *  PhoneAppJourney      — Android back key, chat above the iPhone keyboard, when location is asked for
 *  FirstStepsJourney — a name instead of the email, a city for helpers, applying, reviewing
 *  BookingAndTaskChangesJourney — cancel or message from a confirmed booking, another day for a task
 *  ConsistentLookJourney — welcome steps, settings, booking form, brand green, 24-hour clock
 *  SelectDropdownJourney — short lists open as a dropdown at their field on phones, not full screen
 *  RegionNamesJourney — country and state are shown in the app language, the saved values stay the same
 *  AccessibilityJourney — narrow window by keyboard, names of fields, what is selected, price beside the stars
 *  LayoutJourney        — phone: nothing cut off, all tiles visible; desktop: side menu, map beside list, windowed dialogs
 */
sap.ui.define([
    "sap/ui/test/Opa5",
    "helphub/test/integration/journeys/DashboardJourney",
    "helphub/test/integration/journeys/ServiceTilesJourney",
    "helphub/test/integration/journeys/SearchJourney",
    "helphub/test/integration/journeys/ScheduleJourney",
    "helphub/test/integration/journeys/TasksJourney",
    "helphub/test/integration/journeys/MessagesJourney",
    "helphub/test/integration/journeys/NotificationsJourney",
    "helphub/test/integration/journeys/NavigationJourney",
    "helphub/test/integration/journeys/AboutJourney",
    "helphub/test/integration/journeys/BookingJourney",
    "helphub/test/integration/journeys/PolishJourney",
    "helphub/test/integration/journeys/LoginJourney",
    "helphub/test/integration/journeys/HelpFaqJourney",
    "helphub/test/integration/journeys/HeaderJourney",
    "helphub/test/integration/journeys/BottomNavJourney",
    "helphub/test/integration/journeys/LocationNoteJourney",
    "helphub/test/integration/journeys/RatingJourney",
    "helphub/test/integration/journeys/PopoverJourney",
    "helphub/test/integration/journeys/SessionJourney",
    "helphub/test/integration/journeys/CategoryIconJourney",
    "helphub/test/integration/journeys/FeedbackJourney",
    "helphub/test/integration/journeys/ModerationJourney",
    "helphub/test/integration/journeys/ChatEditJourney",
    "helphub/test/integration/journeys/BlockJourney",
    "helphub/test/integration/journeys/LiveSiteJourney",
    "helphub/test/integration/journeys/LayoutJourney",
    "helphub/test/integration/journeys/AvailabilityJourney",
    "helphub/test/integration/journeys/MobileUsabilityJourney",
    "helphub/test/integration/journeys/FinishingTouchesJourney",
    "helphub/test/integration/journeys/PhoneAppJourney",
    "helphub/test/integration/journeys/LargeTextJourney",
    "helphub/test/integration/journeys/FormsAndFocusJourney",
    "helphub/test/integration/journeys/SelectDropdownJourney",
    "helphub/test/integration/journeys/RegionNamesJourney",
    "helphub/test/integration/journeys/AccessibilityJourney",
    "helphub/test/integration/journeys/BookingAndTaskChangesJourney",
    "helphub/test/integration/journeys/FirstStepsJourney",
    "helphub/test/integration/journeys/ConsistentLookJourney",
    "helphub/test/integration/journeys/HomeJourney",
    "helphub/test/integration/journeys/EmptyStatesJourney"
], function (Opa5) {
    "use strict";

    // UI5 1.120 (the version the app ships with — see ui5.yaml) has a bug in
    // sap.m.Popover: its override of the popup's close() reads `that.oPopup`
    // after exit() has nulled it, so destroying an *open* popover leaves a
    // stale auto-close handler that throws "Cannot read properties of null
    // (reading 'getOpenState')" into whatever test runs next. 1.147 fixed it
    // (uses `this.getOpenState()`), which is why this never showed while the
    // proxy served the unpinned latest. The app never destroys an open popover;
    // teardown does, on every test that left one open. Close them first.
    (function () {
        var fnTeardown = Opa5.prototype.iTeardownMyUIComponent;
        Opa5.prototype.iTeardownMyUIComponent = function () {
            var that = this;
            this.waitFor({
                success: function () {
                    var oWin = Opa5.getWindow(), oCore = oWin.sap.ui.getCore();
                    Array.prototype.forEach.call(
                        oWin.document.querySelectorAll(".sapMPopover, .sapMDialog"),
                        function (el) {
                            var oCtrl = oCore.byId(el.id);
                            if (oCtrl && oCtrl.isOpen && oCtrl.isOpen() && oCtrl.close) { oCtrl.close(); }
                        });
                }
            });
            this.waitFor({
                check: function () {
                    var oWin = Opa5.getWindow();
                    return !Array.prototype.some.call(
                        oWin.document.querySelectorAll(".sapMPopover, .sapMDialog"),
                        function (el) { return el.getBoundingClientRect().width > 0; });
                },
                errorMessage: "A popover or dialog stayed open into teardown"
            });
            return fnTeardown.apply(that, arguments);
        };
    })();

    QUnit.start();
});
