/**
 * OPA5 Journey — using the app without a mouse and with a screen reader.
 * A computer at 200% zoom has a narrow window. It gets the phone layout, but has to keep
 * the arrow keys, Enter and the Tab loop of windows.
 */
sap.ui.define([
    "sap/ui/test/opaQunit",
    "sap/ui/test/Opa5",
    "sap/ui/Device",
    "sap/ui/qunit/QUnitUtils",
    "helphub/test/integration/pages/DashboardPage",
    "helphub/test/mockserver/MockServer"
], function (opaTest, Opa5, Device, QUnitUtils, DashboardPage, MockServer) {
    "use strict";

    var VIEW = "helphub.view.Dashboard", oWidth, bPhone, bDesktop, oModel;

    QUnit.module("Keyboard and screen reader", {
        before: function () { MockServer.start(); },
        beforeEach: function () {
            bPhone = Device.system.phone; bDesktop = Device.system.desktop;
            Device.system.phone = false; Device.system.desktop = true;
            oWidth = Object.getOwnPropertyDescriptor(window, "innerWidth");
            Object.defineProperty(window, "innerWidth", { value: 640, configurable: true });
        },
        afterEach: function () {
            Object.defineProperty(window, "innerWidth", oWidth);
            Device.system.phone = bPhone; Device.system.desktop = bDesktop;
        },
        after: function () { MockServer.stop(); }
    });

    function start(Given) { Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } }); }
    function ctrl(o) { while (!o.getController) { o = o.getParent(); } return o.getController(); }
    function run(When, fn) { When.waitFor({ id: "dashboardPage", viewName: VIEW, success: function (o) { fn(ctrl(o)); } }); }
    // A test window in the background gets no focus events from the browser.
    function focus(oDom) {
        oDom.focus();
        if (!document.hasFocus()) { QUnitUtils.triggerEvent("focusin", oDom); }
    }
    function dialog(Then, sId, fn) {
        Then.waitFor({
            controlType: "sap.m.Dialog", searchOpenDialogs: true,
            matchers: function (o) { return o.getId().endsWith(sId) && o.oPopup.getOpenState() === "OPEN"; },
            success: function (a) { fn(a[0]); }, errorMessage: sId + " did not open"
        });
    }
    // Down to the next entry with the arrow key (if there is one), then Enter.
    function openByKeyboard(When, Then, fnList, sDialog) {
        When.waitFor({
            controlType: "sap.m.List", viewName: VIEW,
            matchers: function (o) { return fnList(o) && o.getItems().length > 0; },
            success: function (a) {
                var aItems = a[0].getItems();
                focus(aItems[0].getDomRef());
                Opa5.assert.strictEqual(document.activeElement, aItems[0].getDomRef(), "The first entry takes the focus");
                if (aItems.length > 1) {
                    QUnitUtils.triggerKeydown(document.activeElement, "ARROW_DOWN");
                    Opa5.assert.ok(document.activeElement === aItems[1].getDomRef(), "Arrow down goes to the second");
                }
                QUnitUtils.triggerKeydown(document.activeElement, "ENTER");
            },
            errorMessage: "No list with entries for " + sDialog
        });
        dialog(Then, sDialog, function (o) { Opa5.assert.ok(true, "Enter opens " + sDialog); o.close(); });
    }

    opaTest("Narrow window: tasks, conversations and helpers open with the keyboard", function (Given, When, Then) {
        start(Given);
        run(When, function () { Opa5.assert.ok(Device.system.phone && Device.system.desktop, "Phone layout, still a computer"); });
        openByKeyboard(When, Then, function (o) { return o.getId().endsWith("homeTaskList"); }, "taskDetailDialog");
        run(When, function (c) { c.getModel("appData").setProperty("/currentTab", "messages"); oModel = c.getModel("appData"); oModel.setProperty("/dmWide", false); oModel.setProperty("/conversations", []); c._loadConversations(); });
        When.waitFor({ check: function () { return oModel.getProperty("/conversations").length > 0; }, success: function () { Opa5.assert.ok(true, "Conversations loaded"); } });
        openByKeyboard(When, Then, function (o) { return o.getItems()[0] && o.getItems()[0].hasStyleClass("hhMsgItem"); }, "dmChatDialog");
        run(When, function (c) { c._navigateToResults({ name: "Cleaning", label: "Cleaning" }); });
        openByKeyboard(When, Then, function (o) { return o.getItems()[0] && o.getItems()[0].hasStyleClass("hhExpertCardItem"); }, "profileDialog");
        Then.iTeardownMyUIComponent();
    });

    opaTest("Narrow window: Tab goes from the last button of 'Post a task' to the first field, which has a name", function (Given, When, Then) {
        start(Given);
        run(When, function (c) { c.onOpenPostTask(); });
        dialog(Then, "postTaskDialog", function (o) {
            var oDom = o.getDomRef();
            // The browser moves on to this invisible end mark after the last button.
            focus(document.getElementById(o.getId() + "-lastfe"));
            Opa5.assert.ok(document.activeElement.id.endsWith("taskTitle-inner"), "Back at the first field: " + document.activeElement.id);
            var aFields = Array.from(oDom.querySelectorAll("input:not([aria-hidden=true]), textarea, [role=combobox]")).filter(function (e) { return e.tabIndex >= 0; });
            var aBad = aFields.filter(function (e) { return !(e.labels && e.labels.length) && !e.getAttribute("aria-labelledby"); });
            Opa5.assert.ok(aFields.length >= 6, aFields.length + " fields");
            Opa5.assert.deepEqual(aBad.map(function (e) { return e.id; }), [], "All of them have a label");
            o.close();
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("The open menu entry and the chosen hours are announced", function (Given, When, Then) {
        function current(sTab) {
            Then.waitFor({
                controlType: "sap.m.Button", viewName: VIEW,
                matchers: function (o) { return o.hasStyleClass("hhNavBtn") && o.getDomRef() && o.getDomRef().getAttribute("aria-current") === "page"; },
                check: function (a) { return a.length === 1 && a[0].data("tab") === sTab; },
                success: function () { Opa5.assert.ok(true, "Only " + sTab + " is the current page"); },
                errorMessage: sTab + " is not the only current entry"
            });
        }
        start(Given);
        current("findHelp");
        run(When, function (c) { c.getModel("appData").setProperty("/currentTab", "tasks"); });
        current("tasks");
        run(When, function (c) { c.onEditProfile(); });
        Then.waitFor({ id: "acceptsBookingsSwitch", viewName: VIEW, success: function (o) {
            o.setState(true);
            var oTrack = o.getDomRef().querySelector(".sapMSwt"), oText = oTrack.querySelector(".sapMSwtTextOn");
            oTrack.style.transition = "none"; oText.style.transition = "none";
            Opa5.assert.strictEqual(getComputedStyle(oTrack).backgroundColor, "rgb(28, 116, 73)", "The switch is dark green");
            Opa5.assert.strictEqual(getComputedStyle(oText).color, "rgb(28, 116, 73)", "and so is its text");
        } });
        var bBefore;
        When.waitFor({
            controlType: "sap.m.ToggleButton", viewName: VIEW, matchers: function (o) { return o.data("availKey") === "evening"; },
            success: function (a) {
                bBefore = a[0].getPressed();
                Opa5.assert.strictEqual(a[0].getDomRef().getAttribute("aria-pressed"), String(bBefore), "Evening: pressed is " + bBefore);
                a[0].$().trigger("tap");
            }
        });
        Then.waitFor({
            controlType: "sap.m.ToggleButton", viewName: VIEW,
            matchers: function (o) { return o.data("availKey") === "evening" && o.getPressed() !== bBefore; },
            success: function (a) {
                Opa5.assert.strictEqual(a[0].getDomRef().getAttribute("aria-pressed"), String(!bBefore), "After a press it is " + !bBefore);
                Opa5.assert.strictEqual(a[0].getModel("appData").getProperty("/user/availabilityFlags/evening"), !bBefore, "and saved with the profile");
            },
            errorMessage: "The press changed nothing"
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("The rating stars are buttons with a name", function (Given, When, Then) {
        start(Given);
        run(When, function (c) { c.onOpenRatingDialog(); });
        dialog(Then, "ratingDialog", function (o) {
            var aStars = Array.from(o.getDomRef().querySelectorAll("[id$=newRatingStars] .sapUiIcon"));
            Opa5.assert.strictEqual(aStars.length, 5, "Five stars");
            aStars.forEach(function (e, i) {
                Opa5.assert.ok(e.getAttribute("role") === "button" && e.tabIndex === 0 && (e.getAttribute("aria-label") || "").endsWith(": " + (i + 1) + " / 5"), e.getAttribute("aria-label"));
            });
            o.close();
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("The price never covers the stars, however narrow the card", function (Given, When, Then) {
        start(Given);
        run(When, function (c) { c._navigateToResults({ name: "Cleaning", label: "Cleaning" }); });
        Then.waitFor({
            controlType: "sap.m.CustomListItem", viewName: VIEW,
            matchers: function (o) { return o.hasStyleClass("hhExpertCardItem") && o.$().find(".sapMRI").is(":visible"); },
            success: function (a) {
                [220, 248, 320, 600].forEach(function (iWidth) {
                    a.forEach(function (o) {
                        var oCard = o.getDomRef().querySelector(".hhExpertCard");
                        oCard.style.width = iWidth + "px";
                        var m = oCard.querySelector(".hhExpertMeta .hhExpertDist").getBoundingClientRect(), p = oCard.querySelector(".hhExpertPriceBox").getBoundingClientRect(), n = oCard.querySelector(".hhExpertName").getBoundingClientRect();
                        var bBeside = m.right <= p.left || p.right <= m.left, bBelow = m.bottom <= p.top;
                        Opa5.assert.ok(bBeside || bBelow, iWidth + "px: " + (bBelow ? "price below" : "price beside"));
                        Opa5.assert.ok(n.width > 40 && p.right <= oCard.getBoundingClientRect().right, "name and price are on the card");
                        oCard.style.width = "";
                    });
                });
            },
            errorMessage: "No helper with stars"
        });
        Then.iTeardownMyUIComponent();
    });
});
