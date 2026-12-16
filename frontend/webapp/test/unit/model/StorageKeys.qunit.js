/**
 * StorageKeys.migrate — pre-rebrand keys move to helpado_* without signing
 * anyone out or dropping their favourites.
 */
sap.ui.define(["helphub/model/StorageKeys"], function (StorageKeys) {
    "use strict";

    function fakeStorage(o) {
        var m = Object.assign({}, o);
        return {
            getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
            setItem: function (k, v) { m[k] = String(v); },
            removeItem: function (k) { delete m[k]; },
            dump: function () { return m; }
        };
    }

    QUnit.module("model/StorageKeys — legacy key migration");

    QUnit.test("every legacy key moves to its helpado_* name and the legacy key is removed", function (assert) {
        var oLegacy = {};
        Object.keys(StorageKeys.LEGACY).forEach(function (sNew) { oLegacy[StorageKeys.LEGACY[sNew]] = "v:" + sNew; });
        var st = fakeStorage(oLegacy);
        assert.strictEqual(StorageKeys.migrate(st), Object.keys(StorageKeys.LEGACY).length, "all moved");
        var m = st.dump();
        Object.keys(StorageKeys.LEGACY).forEach(function (sNew) {
            assert.strictEqual(m[sNew], "v:" + sNew, sNew + " carries the old value");
            assert.notOk(StorageKeys.LEGACY[sNew] in m, StorageKeys.LEGACY[sNew] + " removed");
        });
    });

    QUnit.test("a session from the HelpMate/HelpHub era stays signed in", function (assert) {
        var st = fakeStorage({ helpmate_token: "acc", helphub_refresh_token: "ref", helpmate_user_id: "U1" });
        StorageKeys.migrate(st);
        assert.deepEqual(st.dump(), { helpado_access_token: "acc", helpado_refresh_token: "ref", helpado_user_id: "U1" });
    });

    QUnit.test("an existing new key wins over a stale legacy one; running twice is a no-op", function (assert) {
        var st = fakeStorage({ helpado_access_token: "new", helpmate_token: "old" });
        StorageKeys.migrate(st);
        assert.deepEqual(st.dump(), { helpado_access_token: "new" });
        assert.strictEqual(StorageKeys.migrate(st), 0);
    });

    QUnit.test("no key in KEYS still uses a pre-rebrand prefix", function (assert) {
        Object.keys(StorageKeys.KEYS).forEach(function (k) {
            assert.ok(/^helpado_/.test(StorageKeys.KEYS[k]), StorageKeys.KEYS[k]);
        });
    });
});
