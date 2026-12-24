/**
 * CategorySearch — which category does a typed word mean?
 *
 * People type "putzen" or "babysitter", not the category's name. The words are
 * kept in all app languages at once, because someone with the app in English
 * may still type "Umzug".
 */
sap.ui.define([], function () {
    "use strict";

    // name in ServiceConstants -> beginnings of words, lower case, no accents
    var WORDS = {
        "Cleaning":   "clean putz reinig fenster hausputz housekeep maid window temizl cam تنظيف نظاف",
        "Gardening":  "garden garten rasen hecke unkraut lawn mow hedge plant bahce cim bitki حديق عشب",
        "Handyman":   "handwerk heimwerk handy repar repair regal mobelaufbau aufbau montage assembl bohren drill lampe paint streichen tamir usta montaj boya صيان تصليح تركيب",
        "Elder Care": "senior elder alter grandm grandp oma opa yasli مسن كبار",
        "Nanny":      "nanny babysit kinder tagesmutter child kids bebek cocuk bakici اطفال أطفال حضان",
        "Pet Care":   "pet hund katze haustier tiere tierpfl tiersitt gassi dog cat evcil kopek kedi حيوان كلب قط",
        "Transport":  "deliver liefer boten transport kurier courier errand abhol pickup teslimat kargo kurye توصيل نقل",
        "Groceries":  "grocer einkauf lebensmittel supermarkt shopping market alisveris بقال تسوق",
        "Cooking":    "cook koch essen meal kuche chef yemek asci طبخ طه",
        "Moving":     "moving umzug umzieh mobelpack schleppen tasin nakliyat انتقال أثاث",
        "Tutoring":   "tutor nachhilfe lernen unterricht mathe homework hausaufgabe lesson ders ozel درس دروس تعليم"
    };

    function normalise(s) {
        return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\u0131/g, "i");
    }
    function split(s) { return normalise(s).split(/[^\p{L}\p{N}]+/u).filter(function (w) { return w.length >= 2; }); }

    return {
        /**
         * @param {string} sQuery what was typed
         * @param {object[]} aServices [{name, label}]
         * @returns {object|null} the one matching service; null if none or more than one fits equally
         */
        find: function (sQuery, aServices) {
            var aTyped = split(sQuery).filter(function (w) { return w.length >= 3; });
            var aHits = (aServices || []).map(function (oSvc) {
                var aLabel = split(oSvc.label + " " + oSvc.name), aWords = split(WORDS[oSvc.name]);
                return { svc: oSvc, n: aTyped.filter(function (w) {
                    return aLabel.some(function (t) { return t.indexOf(w) === 0; }) ||
                           aWords.some(function (t) { return w.indexOf(t) === 0 && (t.length > 3 || w.length <= t.length + 1); });
                }).length };
            }).filter(function (o) { return o.n > 0; }).sort(function (a, b) { return b.n - a.n; });
            return aHits.length && (aHits.length === 1 || aHits[0].n > aHits[1].n) ? aHits[0].svc : null;
        }
    };
});
