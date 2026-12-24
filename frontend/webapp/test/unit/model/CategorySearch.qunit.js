sap.ui.define([
    "helphub/model/CategorySearch",
    "helphub/model/ServiceConstants"
], function (CategorySearch, ServiceConstants) {
    "use strict";

    var DE = { Cleaning: "Reinigung", Gardening: "Gartenarbeit", "Elder Care": "Seniorenhilfe", "Pet Care": "Tierpflege", Moving: "Umzug", Transport: "Lieferungen & Boteng\u00e4nge" };
    var aServices = ServiceConstants.map(function (s) { return { name: s.name, label: DE[s.name] || s.name }; });
    function find(s) { var o = CategorySearch.find(s, aServices); return o && o.name; }

    QUnit.module("CategorySearch");

    QUnit.test("everyday words lead to the category, in every app language", function (assert) {
        [["putzen", "Cleaning"], ["Fenster putzen", "Cleaning"], ["Rein", "Cleaning"], ["UMZUG", "Moving"], ["Babysitter", "Nanny"],
         ["Hund ausf\u00fchren", "Pet Care"], ["dog", "Pet Care"], ["K\u00fcche", "Cooking"], ["Boteng\u00e4nge", "Transport"], ["Nachhilfe Mathe", "Tutoring"],
         ["temizlik", "Cleaning"], ["bah\u00e7e", "Gardening"], ["\u062a\u0646\u0638\u064a\u0641", "Cleaning"]
        ].forEach(function (a) { assert.strictEqual(find(a[0]), a[1], a[0]); });
    });

    QUnit.test("names, unclear and very short input are no category", function (assert) {
        ["Lisa", "Tierney Opalka", "Catherine", "care", "", "  ", "a", "xyz", null].forEach(function (s) { assert.strictEqual(find(s), null, String(s)); });
    });

    QUnit.test("every category except the catch-all can be found by its own name", function (assert) {
        ServiceConstants.forEach(function (s) { if (s.name !== "Other") { assert.strictEqual(find(s.name), s.name, s.name); } });
    });
});
