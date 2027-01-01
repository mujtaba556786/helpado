/**
 * Browser/device storage keys, and the one-time move off the pre-rebrand names.
 *
 * Keys used to be a mix of helpmate_*, helphub_* and hh* from the HelpMate and
 * HelpHub eras. They are all helpado_* now. migrate() copies each legacy value
 * to its new key (unless the new key is already set) and deletes the legacy
 * key, so nobody is signed out and no favourites or language choice is lost.
 * It is idempotent and safe to run on every boot.
 */
sap.ui.define([], function () {
    "use strict";

    var KEYS = {
        ACCESS_TOKEN:    "helpado_access_token",
        REFRESH_TOKEN:   "helpado_refresh_token",
        USER_ID:         "helpado_user_id",
        LANG:            "helpado_lang",
        ONBOARDED:       "helpado_onboarded",
        START_HELPING:   "helpado_start_helping",
        PINNED_CONVOS:   "helpado_pinned_convos",
        FAVORITES:       "helpado_favorites",
        INTERESTS:       "helpado_interests",
        RECENTLY_VIEWED: "helpado_recently_viewed"
    };

    // new key → legacy key
    var LEGACY = {
        helpado_access_token:    "helpmate_token",
        helpado_refresh_token:   "helphub_refresh_token",
        helpado_user_id:         "helpmate_user_id",
        helpado_lang:            "helpmate_lang",
        helpado_onboarded:       "hhOnboarded",
        helpado_pinned_convos:   "helpmate_pinned_convos",
        helpado_favorites:       "hhFavorites",
        helpado_interests:       "hhInterests",
        helpado_recently_viewed: "hhRecentlyViewed"
    };

    /** Synchronous Storage (localStorage). Returns how many keys were moved. */
    function migrate(oStorage) {
        var iMoved = 0;
        if (!oStorage) { return 0; }
        Object.keys(LEGACY).forEach(function (sNew) {
            var sOld = LEGACY[sNew];
            var vOld;
            try { vOld = oStorage.getItem(sOld); } catch (e) { return; }
            if (vOld === null || vOld === undefined) { return; }
            try {
                if (oStorage.getItem(sNew) === null) { oStorage.setItem(sNew, vOld); iMoved++; }
                oStorage.removeItem(sOld);
            } catch (e) { /* storage full or blocked: keep the legacy key */ }
        });
        return iMoved;
    }

    return { KEYS: KEYS, LEGACY: LEGACY, migrate: migrate };
});
