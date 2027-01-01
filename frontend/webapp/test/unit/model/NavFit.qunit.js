sap.ui.define(["helphub/model/NavFit"], function (NavFit) {
    "use strict";

    QUnit.module("model/NavFit");

    function row(aText, iWidth) {
        var o = document.createElement("div");
        o.style.cssText = "display:flex;width:" + iWidth + "px;font-family:monospace";
        o.innerHTML = aText.map(function (s) {
            return "<span class='sapMBtnContent' style='flex:1 1 0;min-width:0;overflow:hidden;white-space:nowrap;font-size:calc(20px * var(--hhNavFit, 1))'>" + s + "</span>";
        }).join("");
        document.getElementById("qunit-fixture").appendChild(o);
        return o;
    }
    function cut(o) { return Array.prototype.filter.call(o.children, function (e) { return e.scrollWidth > e.clientWidth; }).length; }

    QUnit.test("labels that fit keep their size", function (assert) {
        var o = row(["One", "Two"], 400);
        assert.strictEqual(NavFit.fit(o), 1);
        assert.strictEqual(o.style.getPropertyValue("--hhNavFit"), "");
    });

    QUnit.test("one long label makes all of them smaller, until it fits; later they grow back", function (assert) {
        var o = row(["One", "Kaydedilenler"], 240);
        assert.strictEqual(cut(o), 1, "cut off before");
        var f = NavFit.fit(o);
        assert.ok(f < 1 && f >= 0.6, "scale " + f);
        assert.strictEqual(cut(o), 0, "whole now");
        o.style.width = "500px";
        assert.strictEqual(NavFit.fit(o), 1, "more room: normal size");
    });

    QUnit.test("never smaller than 60 %, and a menu that is not shown is left alone", function (assert) {
        assert.strictEqual(NavFit.fit(row(["A very long label indeed", "b"], 60)), 0.6);
        assert.strictEqual(NavFit.fit(null), 1);
        assert.strictEqual(NavFit.fit(document.createElement("div")), 1);
    });
});
