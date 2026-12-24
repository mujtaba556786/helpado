/**
 * OPA5 Journey — readable text, reachable buttons, one scroll area per page.
 * Runs in both sizes; what only applies to phones checks the window width.
 */
sap.ui.define([
    "sap/ui/test/opaQunit",
    "sap/ui/test/Opa5",
    "helphub/test/integration/pages/DashboardPage",
    "helphub/test/mockserver/MockServer"
], function (opaTest, Opa5, DashboardPage, MockServer) {
    "use strict";

    var VIEW = "helphub.view.Dashboard";

    QUnit.module("Phone usability — text, tap areas, scrolling", {
        before: function () { MockServer.start(); },
        afterEach: function () { MockServer.clearOverrides(); },
        after: function () { MockServer.stop(); }
    });

    function each(oRoot, fn) { Array.prototype.forEach.call(oRoot.querySelectorAll("*"), fn); }
    function shown(e) { var r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== "hidden"; }
    function phone() { return window.innerWidth < 600; }
    function ctrl(o) { while (!o.getController) { o = o.getParent(); } return o.getController(); }
    function page() { return document.querySelector("[id$='dashboardPage']"); }

    /** Text below 12px, fields below 16px on phones, and more than one vertical scroll area. */
    function inspect(oRoot, sWhere) {
        var aSmall = [], aFields = [], aScroll = [];
        each(oRoot, function (e) {
            if (!shown(e) || (e.closest && e.closest(".sapUiInvisibleText,.sapUiPseudoInvisibleText"))) { return; }
            var c = getComputedStyle(e), f = parseFloat(c.fontSize);
            if (f < 12 && Array.prototype.some.call(e.childNodes, function (n) { return n.nodeType === 3 && n.textContent.trim(); })) { aSmall.push(e.textContent.trim() + " " + f); }
            if (f < 16 && (/^(INPUT|TEXTAREA)$/.test(e.tagName) && !/checkbox|radio|file/.test(e.type) || e.classList.contains("sapMSltLabel"))) { aFields.push(e.id + " " + f); }
            if (/auto|scroll/.test(c.overflowY) && e.scrollHeight > e.clientHeight + 1 && e.clientHeight > 40 && e.tagName !== "TEXTAREA") { aScroll.push(e.id || e.className); }
        });
        Opa5.assert.deepEqual(aSmall, [], sWhere + ": no text below 12px");
        if (phone()) { Opa5.assert.deepEqual(aFields, [], sWhere + ": fields have 16px, so an iPhone does not zoom in"); }
        return aScroll;
    }
    function start(Given) { Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } }); }
    function manyTasks() {
        var a = [];
        for (var i = 0; i < 20; i++) { a.push({ id: "T" + i, poster_id: i % 2 ? "x" : "U_TEST_001", poster_name: "Max", title: "Task " + i, category: "Cleaning", status: "open", lat: 52.52, lng: 13.4, created_at: "2026-01-01T10:00:00Z" }); }
        MockServer.override("/api/tasks?", function () { return MockServer.respond({ success: true, tasks: a }); });
        return a;
    }

    opaTest("Home: readable text, and 44px to tap for the profile picture and Show all", function (Given, When, Then) {
        manyTasks();
        start(Given);
        Then.waitFor({
            id: "homeAllTasksLink", viewName: VIEW,
            success: function (oLink) {
                Opa5.assert.ok(inspect(page(), "Home").length <= 1, "Home has at most one scroll area");
                var r = oLink.getDomRef().getBoundingClientRect();
                Opa5.assert.ok(r.width >= 44 && r.height >= 44, "Show all: " + Math.round(r.width) + " x " + Math.round(r.height));
                Opa5.assert.ok(r.height < 60, "on one line");
            }, errorMessage: "No Show all link"
        });
        Then.waitFor({
            id: "headerAvatar", viewName: VIEW,
            success: function (oAvatar) {
                var e = oAvatar.getDomRef(), r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
                Opa5.assert.strictEqual(Math.round(r.width), 32, "The picture itself keeps its size");
                [[0, -21], [0, 21], [-21, 0], [21, 0]].forEach(function (d) {
                    var hit = document.elementFromPoint(x + d[0], y + d[1]);
                    Opa5.assert.ok(hit === e || e.contains(hit), "A tap 21px off its middle still counts: " + d);
                });
            }
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("The menu labels fit in every language on a 360px phone", function (Given, When, Then) {
        var mWidth = null, M = 76;   // 360px: a 67px tab plus 4px of the gap on either side
        start(Given);
        Then.waitFor({
            id: "dashboardPage", viewName: VIEW,
            check: function (oPage) {
                mWidth = {};
                var eLabel = oPage.getDomRef().querySelector(".hhNavBtn .sapMBtnContent"), c = getComputedStyle(eLabel);
                ["en", "de", "tr", "ar"].forEach(function (sLang) {
                    var x = new XMLHttpRequest();   // fetch is answered by the mock server here
                    x.open("GET", sap.ui.require.toUrl("helphub/i18n/i18n_" + sLang + ".properties"), false); x.send();
                    ["findHelp", "tasks", "messages", "mySchedule", "saved"].forEach(function (k) {
                        var m = new RegExp("^" + k + "\\s*=\\s*(.*)$", "m").exec(x.responseText), e = document.createElement("span");
                        e.textContent = m ? m[1].trim().replace(/\\u([0-9a-fA-F]{4})/g, function (_, h) { return String.fromCharCode(parseInt(h, 16)); }) : "MISSING KEY " + k;
                        e.style.cssText = "position:absolute;white-space:nowrap;font:600 " + (phone() ? c.fontSize : "12px") + " " + c.fontFamily;
                        document.body.appendChild(e);
                        mWidth[sLang + " " + e.textContent] = e.getBoundingClientRect().width;
                        e.remove();
                    });
                });
                return true;
            },
            success: function () {
                Opa5.assert.strictEqual(Object.keys(mWidth).length, 20, "5 labels in 4 languages");
                Object.keys(mWidth).forEach(function (k) { Opa5.assert.ok(mWidth[k] <= M, k + ": " + Math.round(mWidth[k]) + "px"); });
            }, errorMessage: "Labels could not be read"
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Tasks: one scroll area, the tabs stay on top, each list keeps its place", function (Given, When, Then) {
        manyTasks();
        start(Given);
        When.onTheDashboard.iPressNavTab("tasks");
        function area() { return document.querySelector("[id$='tasksScroll']"); }
        function mode(sMode, sList, fn) {
            When.waitFor({ controlType: "sap.m.Button", viewName: VIEW, matchers: function (b) { return b.hasStyleClass("hhUTab") && b.data("mode") === sMode; }, success: function (a) { a[0].firePress(); } });
            Then.waitFor({ id: sList, viewName: VIEW, check: function (l) { return l.getItems().length > 9 && fn(); }, success: function () { Opa5.assert.ok(true, sMode + " is where it should be: " + area().scrollTop); }, errorMessage: sMode + " lost its place" });
        }
        Then.waitFor({
            id: "taskFeedList", viewName: VIEW, check: function (l) { return l.getItems().length === 20 && !!l.getItems()[19].getDomRef(); },
            success: function () {
                var a = inspect(page(), "Tasks");
                Opa5.assert.strictEqual(a.length, 1, "Exactly one scroll area: " + a);
                Opa5.assert.ok(/tasksScroll$/.test(a[0]), "and it is the tab itself");
                area().scrollTop = 400;
                var bar = document.querySelector(".hhTasksTopBar").getBoundingClientRect(), hit = document.elementFromPoint(bar.left + bar.width / 2, bar.top + 20);
                Opa5.assert.ok(Math.abs(bar.top - area().getBoundingClientRect().top) < 30 && !hit.closest(".hhTaskCard"), "Tabs and New stay in reach, the cards go under them");
            }, errorMessage: "The tasks did not load"
        });
        mode("mine", "myTasksList", function () { return area().scrollTop === 0; });
        mode("browse", "taskFeedList", function () { return Math.abs(area().scrollTop - 400) < 2; });
        When.onTheDashboard.iPressNavTab("mySchedule");
        Then.waitFor({ id: "bookingsList", viewName: VIEW, success: function () { inspect(page(), "Schedule"); } });
        When.onTheDashboard.iPressNavTab("tasks");
        Then.waitFor({ id: "taskFeedList", viewName: VIEW, check: function () { return !!area() && Math.abs(area().scrollTop - 400) < 2; },
            success: function () { Opa5.assert.ok(true, "Also after a visit to another tab"); }, errorMessage: "The tab forgot its place" });
        When.onTheDashboard.iPressNavTab("messages");
        Then.waitFor({ id: "dashboardPage", viewName: VIEW, check: function (p) { return !!p.getDomRef().querySelector(".hhMsgItem"); }, success: function () { inspect(page(), "Messages"); }, errorMessage: "No conversations" });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Search filters and forms: 16px fields whose text is not cut off", function (Given, When, Then) {
        start(Given);
        When.waitFor({ id: "dashboardPage", viewName: VIEW, success: function (p) { ctrl(p)._navigateToResults({ name: "Cleaning", label: "Cleaning" }); } });
        Then.waitFor({
            id: "distanceSelect", viewName: VIEW, check: function (o) { return shown(o.getDomRef()); },
            success: function (o) {
                inspect(document.querySelector("[id$='searchPage']"), "Results");
                Array.prototype.forEach.call(document.querySelectorAll(".hhFilterRow .sapMSltLabel"), function (e) {
                    Opa5.assert.ok(e.scrollWidth <= e.clientWidth + 1, e.textContent.trim() + " is not cut off");
                });
                var eArea = document.querySelector("[id$='searchPage-cont']");
                Opa5.assert.ok(eArea.scrollWidth <= eArea.clientWidth + 1, "Nothing sticks out: " + eArea.scrollWidth + " in " + eArea.clientWidth);
                ctrl(o).onEditProfile();
            }, errorMessage: "No filters"
        });
        Then.waitFor({
            id: "acceptsBookingsSwitch", viewName: VIEW,
            success: function () { Opa5.assert.ok(inspect(document.querySelector("[id$='editPage']"), "My profile").length <= 1, "My profile has one scroll area"); }, errorMessage: "No profile form"
        });
        Then.iTeardownMyUIComponent();
    });
});
