sap.ui.define(["helphub/model/KeyboardUse"], function (KeyboardUse) {
    "use strict";

    QUnit.module("model/KeyboardUse — focus frames on phones");

    QUnit.test("Only the Tab key brings the frames, a touch hides them", function (assert) {
        var oDoc = document.implementation.createHTMLDocument("t"), iAdded = 0;
        var fnAdd = oDoc.addEventListener;
        oDoc.addEventListener = function () { iAdded++; return fnAdd.apply(oDoc, arguments); };
        function key(s) { oDoc.dispatchEvent(new KeyboardEvent("keydown", { key: s })); }
        function shown() { return oDoc.documentElement.classList.contains("hhKeyboardUse"); }

        KeyboardUse.follow(oDoc);
        assert.notOk(shown(), "Not at the start");
        key("Enter"); key("a");
        assert.notOk(shown(), "Typing and signing in with Enter do not count");
        key("Tab");
        assert.ok(shown(), "Tab");
        oDoc.dispatchEvent(new Event("pointerdown"));
        assert.notOk(shown(), "Touched");
        KeyboardUse.follow(oDoc);
        assert.strictEqual(iAdded, 2, "Following twice adds nothing");
    });
});
