sap.ui.define(["sap/ui/core/Core"], function (Core) {
    "use strict";

    var COUNTRIES = [
        { code: "AU", name: "Australia" },
        { code: "AT", name: "Austria" },
        { code: "CA", name: "Canada" },
        { code: "FR", name: "France" },
        { code: "DE", name: "Germany" },
        { code: "IN", name: "India" },
        { code: "NL", name: "Netherlands" },
        { code: "NZ", name: "New Zealand" },
        { code: "PK", name: "Pakistan" },
        { code: "ZA", name: "South Africa" },
        { code: "CH", name: "Switzerland" },
        { code: "AE", name: "United Arab Emirates" },
        { code: "GB", name: "United Kingdom" },
        { code: "US", name: "United States" }
    ];

    var STATES = {
        AU: ["Australian Capital Territory","New South Wales","Northern Territory","Queensland","South Australia","Tasmania","Victoria","Western Australia"],
        AT: ["Burgenland","Carinthia","Lower Austria","Salzburg","Styria","Tyrol","Upper Austria","Vienna","Vorarlberg"],
        CA: ["Alberta","British Columbia","Manitoba","New Brunswick","Newfoundland and Labrador","Northwest Territories","Nova Scotia","Nunavut","Ontario","Prince Edward Island","Quebec","Saskatchewan","Yukon"],
        FR: ["Auvergne-Rhône-Alpes","Bourgogne-Franche-Comté","Bretagne","Centre-Val de Loire","Corse","Grand Est","Hauts-de-France","Île-de-France","Normandie","Nouvelle-Aquitaine","Occitanie","Pays de la Loire","Provence-Alpes-Côte d'Azur"],
        DE: ["Baden-Württemberg","Bavaria","Berlin","Brandenburg","Bremen","Hamburg","Hesse","Lower Saxony","Mecklenburg-Vorpommern","North Rhine-Westphalia","Rhineland-Palatinate","Saarland","Saxony","Saxony-Anhalt","Schleswig-Holstein","Thuringia"],
        IN: ["Andhra Pradesh","Arunachal Pradesh","Assam","Bihar","Chhattisgarh","Goa","Gujarat","Haryana","Himachal Pradesh","Jharkhand","Karnataka","Kerala","Madhya Pradesh","Maharashtra","Manipur","Meghalaya","Mizoram","Nagaland","Odisha","Punjab","Rajasthan","Sikkim","Tamil Nadu","Telangana","Tripura","Uttar Pradesh","Uttarakhand","West Bengal","Delhi","Jammu and Kashmir","Ladakh","Puducherry"],
        NL: ["Drenthe","Flevoland","Friesland","Gelderland","Groningen","Limburg","North Brabant","North Holland","Overijssel","South Holland","Utrecht","Zeeland"],
        NZ: ["Auckland","Bay of Plenty","Canterbury","Gisborne","Hawke's Bay","Manawatu-Whanganui","Marlborough","Nelson","Northland","Otago","Southland","Taranaki","Tasman","Waikato","Wellington","West Coast"],
        PK: ["Azad Kashmir","Balochistan","Gilgit-Baltistan","Islamabad Capital Territory","Khyber Pakhtunkhwa","Punjab","Sindh"],
        ZA: ["Eastern Cape","Free State","Gauteng","KwaZulu-Natal","Limpopo","Mpumalanga","North West","Northern Cape","Western Cape"],
        CH: ["Aargau","Appenzell Ausserrhoden","Appenzell Innerrhoden","Basel-Landschaft","Basel-Stadt","Berne","Fribourg","Geneva","Glarus","Graubünden","Jura","Lucerne","Neuchâtel","Nidwalden","Obwalden","Schaffhausen","Schwyz","Solothurn","St. Gallen","Thurgau","Ticino","Uri","Valais","Vaud","Zug","Zürich"],
        AE: ["Abu Dhabi","Ajman","Dubai","Fujairah","Ras Al Khaimah","Sharjah","Umm Al Quwain"],
        GB: ["England","Northern Ireland","Scotland","Wales"],
        US: ["Alabama","Alaska","Arizona","Arkansas","California","Colorado","Connecticut","Delaware","Florida","Georgia","Hawaii","Idaho","Illinois","Indiana","Iowa","Kansas","Kentucky","Louisiana","Maine","Maryland","Massachusetts","Michigan","Minnesota","Mississippi","Missouri","Montana","Nebraska","Nevada","New Hampshire","New Jersey","New Mexico","New York","North Carolina","North Dakota","Ohio","Oklahoma","Oregon","Pennsylvania","Rhode Island","South Carolina","South Dakota","Tennessee","Texas","Utah","Vermont","Virginia","Washington","West Virginia","Wisconsin","Wyoming","District of Columbia"]
    };

    // ISO 3166-2 codes in the order of STATES: these names are translated (i18n state_DE_BY …).
    var STATE_CODES = {
        DE: "BW BY BE BB HB HH HE NI MV NW RP SL SN ST SH TH".split(" "),
        AT: "1 2 3 5 6 7 4 9 8".split(" "),
        CH: "AG AR AI BL BS BE FR GE GL GR JU LU NE NW OW SH SZ SO SG TG TI UR VS VD ZG ZH".split(" ")
    };

    // The four languages the app has texts for; everyone else reads English.
    function appLanguage() {
        var s = String(Core.getConfiguration().getLanguage()).slice(0, 2).toLowerCase();
        return ["de", "tr", "ar"].indexOf(s) < 0 ? "en" : s;
    }

    function byName(sLang) {
        return function (a, b) { return a.name.localeCompare(b.name, sLang); };
    }

    // Country names come with the browser. Very old ones do not have them: English stays.
    function countryNames(sLang) {
        try {
            var o = new Intl.DisplayNames([sLang], { type: "region" });
            return function (oCountry) { return o.of(oCountry.code) || oCountry.name; };
        } catch (e) {
            return function (oCountry) { return oCountry.name; };
        }
    }

    // Map browser locale to country code
    function detectCountryCode() {
        var lang = navigator.language || navigator.languages && navigator.languages[0] || "en-DE";
        var parts = lang.split("-");
        var code = parts.length > 1 ? parts[1].toUpperCase() : null;
        // Validate that code exists in our list
        if (code && STATES[code]) return code;
        // Fallback by language prefix
        var langMap = { de: "DE", fr: "FR", en: "GB", nl: "NL", it: "CH", ar: "AE" };
        return langMap[parts[0].toLowerCase()] || "DE";
    }

    return {
        /** [{ code, name }]: the code is saved, the name is only shown. */
        getCountries: function () {
            var sLang = appLanguage(), fnName = countryNames(sLang);
            return COUNTRIES.map(function (o) { return { code: o.code, name: fnName(o) }; }).sort(byName(sLang));
        },
        /** [{ key, name }]: the key (English) is saved and used to find the address, the name is only shown. */
        getStates: function (sCountry, oBundle) {
            var aCodes = STATE_CODES[sCountry];
            return (STATES[sCountry] || []).map(function (s, i) {
                return { key: s, name: aCodes ? oBundle.getText("state_" + sCountry + "_" + aCodes[i]) : s };
            }).sort(byName(appLanguage()));
        },
        detectCountryCode: detectCountryCode
    };
});
