/**
 * OPA5 Journey — Tasks tab (Browse feed, My Tasks, search, category filter, post task).
 *
 * Scenarios covered:
 *  1.  Tasks tab shows the Browse toggle and My Tasks toggle buttons
 *  2.  Tasks tab shows a Post Task button
 *  3.  Browse view shows the task feed list populated
 *  4.  The feed lists open tasks only
 *  5.  Task search field is present
 *  6.  Task category filter button is present
 *  7.  Switching to My Tasks view shows the myTasksList control
 *  8.  My Tasks list is populated (mock data has a task posted by U_TEST_001)
 *  9.  Switching back to Browse view shows the task feed list again
 * 10.  Post Task dialog opens when pressing the CTA  (dialog is detectable)
 * 11.  Cards: price, wrapped title, overdue last, closed tasks are not "overdue"
 * 12.  Task details: one title, buttons in view, Assign picks the right helper
 * 13.  Post form: Today/Tomorrow, no preselected category, message + refreshed list
 */
sap.ui.define([
    "sap/ui/test/opaQunit",
    "sap/ui/test/Opa5",
    "sap/ui/test/actions/Press",
    "helphub/test/integration/pages/DashboardPage",
    "helphub/test/integration/pages/TasksPage",
    "helphub/test/mockserver/MockServer"
], function (opaTest, Opa5, Press, DashboardPage, TasksPage, MockServer) {
    "use strict";

    QUnit.module("Tasks tab — feed, my tasks, search, post", {
        before: function () { MockServer.start(); },
        after:  function () { MockServer.stop(); }
    });

    // ── 1. Toggle buttons ─────────────────────────────────────────────────

    opaTest("Tasks tab shows Browse and My Tasks toggle buttons", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("tasks");

        Then.onTheTasksPage.iBrowseToggleIsVisible();
        Then.onTheTasksPage.iMyTasksToggleIsVisible();
        Then.iTeardownMyUIComponent();
    });

    // ── 2. Post Task CTA ──────────────────────────────────────────────────

    opaTest("Tasks tab shows a Post Task CTA button", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("tasks");

        Then.onTheTasksPage.iSeePostTaskButton();
        Then.iTeardownMyUIComponent();
    });

    // ── 3. Task feed list ─────────────────────────────────────────────────

    opaTest("Browse view shows the task feed list with items", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("tasks");

        Then.onTheTasksPage.iSeeTaskFeedListFilled();
        Then.iTeardownMyUIComponent();
    });

    // ── 4. Open tasks only ──────────────────────────────────────────────

    opaTest("The task feed lists open tasks only", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("tasks");

        Then.onTheTasksPage.iSeeOnlyOpenTasks();
        Then.iTeardownMyUIComponent();
    });

    // ── 5. Search field ───────────────────────────────────────────────────

    opaTest("Task search field is present in Browse view", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("tasks");

        Then.onTheTasksPage.iSeeTaskSearchField();
        Then.iTeardownMyUIComponent();
    });

    // ── 6. Category filter button ─────────────────────────────────────────

    opaTest("Task category filter button is present", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("tasks");

        Then.onTheTasksPage.iSeeTaskCategoryFilterButton();
        Then.iTeardownMyUIComponent();
    });

    // ── 7 & 8. My Tasks view ──────────────────────────────────────────────

    opaTest("Switching to My Tasks view shows the myTasksList control", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("tasks");
        When.onTheTasksPage.iPressToggle("mine");

        Then.onTheTasksPage.iSeeMyTasksList();
        Then.iTeardownMyUIComponent();
    });

    opaTest("My Tasks list is populated for the logged-in user", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("tasks");
        When.onTheTasksPage.iPressToggle("mine");

        Then.onTheTasksPage.iSeeMyTasksListFilled();
        Then.iTeardownMyUIComponent();
    });

    // ── 9. Toggle back to Browse ──────────────────────────────────────────

    opaTest("Switching back from My Tasks to Browse re-shows task feed", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("tasks");
        When.onTheTasksPage.iPressToggle("mine");
        When.onTheTasksPage.iPressToggle("browse");

        Then.onTheTasksPage.iSeeTaskFeedList();
        Then.iTeardownMyUIComponent();
    });

    // ── 10. Post Task dialog ──────────────────────────────────────────────

    opaTest("Pressing Post Task opens the PostTask dialog", function (Given, When, Then) {
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });

        When.onTheDashboard.iPressNavTab("tasks");
        When.onTheTasksPage.iPressPostTask();

        Then.waitFor({
            controlType: "sap.m.Dialog",
            success: function (aDialogs) {
                var bOpen = aDialogs.some(function (d) { return d.isOpen(); });
                Opa5.assert.ok(bOpen, "A dialog (Post Task) is open after pressing the CTA");
            },
            errorMessage: "Post Task dialog did not open"
        });

        Then.iTeardownMyUIComponent();
    });

    // ── 11 to 13. Cards, details, form ────────────────────────────────────

    var VIEW = "helphub.view.Dashboard";

    function day(iDays) {
        var d = new Date();
        d.setDate(d.getDate() + iDays);
        return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    }
    function task(sId, o) {
        return Object.assign({ id: sId, poster_id: "U_TEST_001", poster_name: "Julia Tester", title: sId, category: "Cleaning", budget: 60,
            status: "open", task_date: null, location: "Berlin", application_count: 2, created_at: new Date().toISOString() }, o);
    }
    function itemIds(oList) { return oList.getItems().map(function (i) { return i.getBindingContext("appData").getProperty("id"); }); }

    opaTest("Cards: price in view, long titles wrap, overdue last, closed tasks are not overdue", function (Given, When, Then) {
        var aTasks = [
            task("CLOSED", { status: "completed", task_date: day(-9) }),
            task("LATE", { task_date: day(-2) }),
            task("NEXT", { task_date: day(1), budget: 35.5, title: "Help with a move including a van and carrying heavy furniture up to the fourth floor" })
        ];
        MockServer.override("/api/tasks?", function () { return MockServer.respond({ success: true, tasks: aTasks }); });
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });
        When.onTheDashboard.iPressNavTab("tasks");
        When.onTheTasksPage.iPressToggle("mine");
        Then.waitFor({
            id: "myTasksList", viewName: VIEW,
            check: function (l) { return itemIds(l).join() === "NEXT,LATE,CLOSED" && !!l.getItems()[2].getDomRef(); },
            success: function (l) {
                var aDom = l.getItems().map(function (i) { return i.getDomRef(); });
                Opa5.assert.ok(/Tomorrow/.test(aDom[0].textContent) && /35\.50/.test(aDom[0].textContent), "Next task: " + aDom[0].textContent);
                Opa5.assert.ok(/Overdue/.test(aDom[1].textContent), "The missed one says Overdue");
                Opa5.assert.ok(!/Overdue/.test(aDom[2].textContent) && /Closed/.test(aDom[2].textContent), "The closed one does not: " + aDom[2].textContent);
                aDom.forEach(function (el) {
                    var c = el.querySelector(".hhTaskCard").getBoundingClientRect(), p = el.querySelector(".hhTaskPrice").getBoundingClientRect(),
                        t = el.querySelector(".hhTaskTitle").getBoundingClientRect(), a = el.querySelector(".hhTaskIcon").getBoundingClientRect();
                    Opa5.assert.ok(p.right <= c.right && t.right <= p.left && a.right <= t.left && a.width > 0, "Icon, title and price stand side by side inside the card");
                });
            },
            errorMessage: "My tasks are not in the expected order"
        });
        Then.waitFor({ success: function () { MockServer.clearOverrides(); } });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Task details: one title, buttons in view, Assign picks the right helper", function (Given, When, Then) {
        var aAssigned = [];
        var oTask = task("OWN", { title: "Clean windows", description: new Array(80).join("Inside and outside. ") });
        MockServer.override("/api/tasks?", function () { return MockServer.respond({ success: true, tasks: [oTask] }); });
        MockServer.override("/api/tasks/OWN", function (url, options) {
            if (/assign/.test(url)) { aAssigned.push(JSON.parse(options.body).provider_id); return MockServer.respond({ success: true }); }
            return MockServer.respond({ success: true, task: oTask, applications: [
                { id: 1, provider_id: "H1", provider_name: "First Helper", provider_rating: 4.5, message: "Free on Saturday" },
                { id: 2, provider_id: "H2", provider_name: "Second Helper", provider_rating: 0, message: "" }] });
        });
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });
        When.onTheDashboard.iPressNavTab("tasks");
        When.onTheTasksPage.iPressToggle("mine");
        When.waitFor({
            id: "myTasksList", viewName: VIEW, check: function (l) { return itemIds(l).join() === "OWN"; },
            success: function (l) { l.getItems()[0].firePress(); }
        });
        Then.waitFor({
            id: "taskDetailDialog", viewName: VIEW,
            check: function (d) { return d.isOpen() && d.getDomRef().querySelectorAll(".hhTaskApplicantActions").length === 2; },
            success: function (d) {
                var oDom = d.getDomRef(), n = oDom.textContent.split("Clean windows").length - 1;
                Opa5.assert.strictEqual(n, 1, "The task title appears once");
                var oDel = oDom.querySelector(".sapMDialogFooter .sapMBtn").getBoundingClientRect();
                Opa5.assert.ok(oDel.height > 0 && oDel.bottom <= Math.min(window.innerHeight, oDom.getBoundingClientRect().bottom) + 1, "The button is in view despite a long description");
                Opa5.assert.ok(!oDom.contains(document.activeElement) || !document.activeElement.closest(".sapMBtn"), "No button is framed on opening");
                d.findAggregatedObjects(true, function (o) { return o.isA("sap.m.Button") && o.getText() === "Assign"; })[1].firePress();
            },
            errorMessage: "Task details with two applicants did not open"
        });
        Then.waitFor({
            id: "taskDetailDialog", viewName: VIEW, visible: false,
            check: function (d) { return !d.isOpen(); },
            success: function () { Opa5.assert.deepEqual(aAssigned, ["H2"], "The second helper was assigned"); MockServer.clearOverrides(); },
            errorMessage: "Details did not close after assigning"
        });
        Then.iTeardownMyUIComponent();
    });

    opaTest("Post form: Today and Tomorrow, no preselected category, then a message and a fresh list", function (Given, When, Then) {
        var aPosted = [], iLoads = 0, iBefore;
        MockServer.override("/api/tasks", function (url, options) {
            if (options && options.method === "POST") { aPosted.push(JSON.parse(options.body)); return MockServer.respond({ success: true, taskId: "NEW" }); }
            iLoads++;
            return MockServer.respond({ success: true, tasks: [] });
        });
        Given.iStartMyUIComponent({ componentConfig: { name: "helphub", manifest: true } });
        When.onTheDashboard.iPressNavTab("tasks");
        When.onTheTasksPage.iPressPostTask();
        When.waitFor({
            id: "taskCategorySelect", viewName: VIEW,
            success: function (oSelect) {
                var oModel = oSelect.getModel("appData");
                Opa5.assert.strictEqual(oModel.getProperty("/taskForm/category"), "", "No category is chosen for the user");
                oModel.setProperty("/taskForm/title", "Walk the dog");
                oModel.setProperty("/taskForm/category", "Pet Care");
            }
        });
        When.waitFor({ id: "taskTodayBtn", viewName: VIEW, actions: new Press() });
        Then.waitFor({ id: "taskDate", viewName: VIEW, success: function (o) {
            Opa5.assert.strictEqual(o.getValue(), day(0), "Today fills the date");
            Opa5.assert.ok(o.getMinDate() && o.getMinDate() <= new Date() && day(0) === [o.getMinDate().getFullYear(), String(o.getMinDate().getMonth() + 1).padStart(2, "0"), String(o.getMinDate().getDate()).padStart(2, "0")].join("-"), "Past days cannot be picked");
        } });
        When.waitFor({ id: "taskTomorrowBtn", viewName: VIEW, actions: new Press() });
        Then.waitFor({ id: ["taskTodayBtn", "taskTomorrowBtn", "taskDate"], viewName: VIEW, success: function (a) {
            Opa5.assert.deepEqual([a[0].getPressed(), a[1].getPressed(), a[2].getValue()], [false, true, day(1)], "Tomorrow replaces it, and only Tomorrow is lit");
            iBefore = iLoads;
        } });
        When.waitFor({ id: "taskPublishBtn", viewName: VIEW, actions: new Press() });
        Then.waitFor({
            id: "postTaskDialog", viewName: VIEW, visible: false,
            check: function (d) { return !d.isOpen() && iLoads >= iBefore + 2 && !!document.querySelector(".sapMMessageToast"); },
            success: function () {
                Opa5.assert.strictEqual(aPosted.length, 1, "Posted once");
                Opa5.assert.strictEqual(aPosted[0].task_date, day(1), "with tomorrow's date");
                Opa5.assert.ok(true, "A message appears and both lists reload");
                MockServer.clearOverrides();
            },
            errorMessage: "No message or no reload after posting"
        });
        Then.iTeardownMyUIComponent();
    });
});
