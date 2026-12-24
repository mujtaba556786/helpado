/**
 * The seven hand-drawn category icons (img/*.svg) sit next to SAP icon-font
 * glyphs on the dashboard tiles and must read as the same set:
 *
 *   - same whitespace: SAP glyphs fill 88-100% of their em box, so each SVG's
 *     ink must fill 85-100% of its viewBox in its larger dimension and be
 *     centred (they used to fill 62-90% and sit low, so a 26px SVG could look
 *     smaller than a 20px glyph — or bigger, depending on the drawing);
 *   - same colour: the brand green #1c7449, like .fiSvcIcon;
 *   - same style: outlines of one line width, nothing filled. Hover turns every
 *     painted pixel white, so a filled shape would lose its details.
 *
 * Measured on a canvas, the same way the dashboard renders them.
 */
sap.ui.define([], function () {
    "use strict";

    var ICONS = ["cleaning", "gardening", "eldercare", "nanny", "pet", "groceries", "other"];
    var N = 128;

    QUnit.module("img/*.svg — category icons match SAP glyph metrics");

    function inkBounds(oCtx) {
        var d = oCtx.getImageData(0, 0, N, N).data, x0 = N, y0 = N, x1 = -1, y1 = -1, x, y;
        for (y = 0; y < N; y++) {
            for (x = 0; x < N; x++) {
                if (d[(y * N + x) * 4 + 3] > 40) {
                    if (x < x0) { x0 = x; } if (x > x1) { x1 = x; }
                    if (y < y0) { y0 = y; } if (y > y1) { y1 = y; }
                }
            }
        }
        return { w: (x1 - x0 + 1) / N, h: (y1 - y0 + 1) / N, cx: (x0 + x1) / 2 / N, cy: (y0 + y1) / 2 / N };
    }

    ICONS.forEach(function (sName) {
        QUnit.test(sName + ".svg fills its box like a SAP glyph, centred, mostly open", function (assert) {
            var done = assert.async();
            var oImg = new Image();
            oImg.onload = function () {
                var oCanvas = document.createElement("canvas");
                oCanvas.width = oCanvas.height = N;
                var oCtx = oCanvas.getContext("2d");
                oCtx.drawImage(oImg, 0, 0, N, N);
                var o = inkBounds(oCtx);
                var fFill = Math.max(o.w, o.h);
                assert.ok(fFill >= 0.85 && fFill <= 1.0,
                    "ink fills " + Math.round(fFill * 100) + "% of the box in its larger dimension (SAP glyphs: 88-100%)");
                assert.ok(Math.abs(o.cx - 0.5) <= 0.06 && Math.abs(o.cy - 0.5) <= 0.06,
                    "ink is centred (centre at " + o.cx.toFixed(2) + ", " + o.cy.toFixed(2) + ")");
                done();
            };
            oImg.onerror = function () { assert.ok(false, "could not load img/" + sName + ".svg"); done(); };
            oImg.src = "../../img/" + sName + ".svg";
        });

        QUnit.test(sName + ".svg is an outline in the brand green, as thick as the others", function (assert) {
            return fetch("../../img/" + sName + ".svg").then(function (r) { return r.text(); }).then(function (sSvg) {
                var oSvg = new DOMParser().parseFromString(sSvg, "image/svg+xml").documentElement, oG = oSvg.querySelector("g");
                assert.strictEqual(oG.getAttribute("fill"), "none", "nothing is filled");
                assert.strictEqual(oSvg.querySelectorAll("g [fill], g [stroke], mask").length, 0, "and no part is an exception");
                assert.strictEqual(oG.getAttribute("stroke"), "#1c7449", "brand green");
                var aBox = oSvg.getAttribute("viewBox").split(" ").map(Number), fLine = oG.getAttribute("stroke-width") / aBox[2];
                assert.strictEqual(aBox[2], aBox[3], "viewBox is square");
                assert.ok(fLine > 0.085 && fLine < 0.1, "line width " + (fLine * 100).toFixed(1) + "% of the box (SAP glyphs: about 9-10%)");
            });
        });
    });
});
