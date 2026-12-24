/**
 * The same cases as backend/test/booking-rules.test.js: app and server must agree,
 * or the form promises a time the server then refuses.
 */
sap.ui.define(["helphub/model/BookingRules", "helphub/controller/mixins/TaskMixin", "helphub/controller/mixins/MapMixin"], function (Rules, TaskMixin, MapMixin) {
    "use strict";

    var NOW = { day: "2026-12-24", time: "14:09" };

    QUnit.module("BookingRules");

    QUnit.test("the clock is German time, whatever the device is set to", function (assert) {
        assert.deepEqual(Rules.berlinNow(new Date("2026-12-24T13:09:00Z")), { day: "2026-12-24", time: "14:09" }, "winter");
        assert.deepEqual(Rules.berlinNow(new Date("2026-07-01T12:09:00Z")), { day: "2026-07-01", time: "14:09" }, "summer");
        assert.deepEqual(Rules.berlinNow(new Date("2026-12-24T23:30:00Z")), { day: "2026-12-25", time: "00:30" }, "already tomorrow in Germany");
    });

    QUnit.test("a booking has started: future, just passed, no time, no day", function (assert) {
        [["2026-12-24", "13:56", true, "the reported case"], ["2026-12-24", "14:09", true, "this very minute"], ["2026-12-24", "14:10", false, "in a minute"],
         ["2026-12-24T00:00:00.000Z", "8:00", true, "as the API sends it, an hour without a leading zero"], ["2026-12-24", null, false, "no time: the whole day counts"],
         ["2026-12-23", "", true, "no time: over when its day ends"], ["2027-01-01", "00:10", false, "next year"], [null, "10:00", false, "no day set"]
        ].forEach(function (a) { assert.strictEqual(Rules.hasStarted(a[0], a[1], NOW), a[2], a[3]); });
    });

    QUnit.test("helper hours decide which day and time can be booked", function (assert) {
        var THU = "2026-12-24", SAT = "2026-12-26";
        [["weekdays,morning", THU, "09:00", true], ["weekdays,morning", THU, "12:00", false], ["weekdays,morning", SAT, "09:00", false], ["weekdays,morning", THU, "", true],
         ["weekends", THU, null, false], ["weekdays,weekends,evening", SAT, "18:00", true], ["evening", SAT, "18:00", true], ["night", THU, "02:00", true],
         ["all_day", SAT, "03:00", true], ["", SAT, "03:00", true], ["Available Now", SAT, "03:00", true]
        ].forEach(function (a) { assert.strictEqual(Rules.fitsHours(a[0], a[1], a[2]), a[3], a.join(" ")); });
    });

    QUnit.module("Browse tasks");

    QUnit.test("no overdue task, nothing beyond the distance, unknown places stay", function (assert) {
        function day(n) { return Rules.berlinNow(new Date(Date.now() + n * 86400000)).day; }
        function browse(oLoc, iKm) {
            var o = Object.assign({}, MapMixin, TaskMixin, { getModel: function () { return { getProperty: function (s) { return s === "/user/location" ? oLoc : 50; } }; } });
            return o._tasksToBrowse([
                { id: "near", status: "open", lat: 52.6, lng: 13.4, task_date: day(1) }, { id: "today", status: "open", lat: 52.5, lng: 13.4, task_date: day(0) },
                { id: "old", status: "open", lat: 52.5, lng: 13.4, task_date: day(-1) }, { id: "bonn", status: "open", lat: 50.7, lng: 7.1 },
                { id: "noplace", status: "open", lat: null, lng: null }
            ], iKm).map(function (t) { return t.id; }).join();
        }
        var BERLIN = { lat: 52.52, lng: 13.405 };
        assert.strictEqual(browse(BERLIN), "near,today,noplace", "50 km by default");
        assert.strictEqual(browse(BERLIN, 0), "near,today,bonn,noplace", "any distance");
        assert.strictEqual(browse(null), "near,today,bonn,noplace", "position unknown: nothing to compare");
    });
});
