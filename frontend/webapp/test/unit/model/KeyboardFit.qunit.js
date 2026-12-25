sap.ui.define(["helphub/model/KeyboardFit"], function (KeyboardFit) {
    "use strict";

    QUnit.module("model/KeyboardFit — chat above the iPhone keyboard");

    function win(iInner, iVisible, iTop, fScale) {
        return { innerHeight: iInner, scrollY: 0, scrollTo: function () {}, visualViewport: { height: iVisible, offsetTop: iTop || 0, scale: fScale || 1, l: {},
            addEventListener: function (s, fn) { this.l[s] = fn; }, removeEventListener: function (s) { delete this.l[s]; } } };
    }

    QUnit.test("Only a keyboard counts", function (assert) {
        assert.deepEqual(KeyboardFit.area(win(800, 460, 180)), { top: 180, height: 460 }, "iPhone: the visible part");
        assert.strictEqual(KeyboardFit.area(win(800, 800)), null, "no keyboard");
        assert.strictEqual(KeyboardFit.area(win(460, 460)), null, "Android: the page itself is smaller");
        assert.strictEqual(KeyboardFit.area(win(800, 720)), null, "a browser bar");
        assert.strictEqual(KeyboardFit.area(win(800, 400, 0, 2)), null, "zoomed in by hand");
        assert.strictEqual(KeyboardFit.area({ innerHeight: 800 }), null, "old browser");
    });

    QUnit.test("The dialog follows the keyboard, and only while asked to", function (assert) {
        var oDom = document.createElement("div"), iCalls = 0, iScroll = 0, oWin = win(800, 800), bStretch = true;
        var oDialog = { getDomRef: function () { return oDom; }, getStretch: function () { return bStretch; }, addEventDelegate: function (d) { this.d = d; }, removeEventDelegate: function () { this.d = null; } };
        oWin.scrollTo = function (x, y) { iScroll++; oWin.scrollY = y; };
        var fnStop = KeyboardFit.follow(oDialog, function () { iCalls++; }, oWin), v = oWin.visualViewport;
        assert.notOk(oDom.hasAttribute("data-hhkeyboard"), "Nothing before the keyboard");

        v.height = 460; oWin.scrollY = 300; v.l.resize();
        assert.ok(oDom.hasAttribute("data-hhkeyboard"));
        assert.strictEqual(oDom.style.getPropertyValue("--hhVisibleHeight"), "460px");
        assert.deepEqual([iCalls, iScroll], [1, 1], "messages scrolled to the end, page pulled back down");
        v.l.scroll();
        assert.strictEqual(iCalls, 1, "Nothing new, nothing done: reading older messages is not interrupted");

        oDom.removeAttribute("data-hhkeyboard"); oDialog.d.onAfterRendering();
        assert.ok(oDom.hasAttribute("data-hhkeyboard"), "Set again after UI5 rendered the dialog");

        v.height = 800; v.l.resize();
        assert.notOk(oDom.hasAttribute("data-hhkeyboard"), "Full height again without the keyboard");

        bStretch = false; v.height = 460; v.l.resize();
        assert.notOk(oDom.hasAttribute("data-hhkeyboard"), "A window on a large screen is left alone");
        fnStop();
        assert.deepEqual([Object.keys(v.l).length, oDialog.d], [0, null], "Stops with the chat");
    });
});
