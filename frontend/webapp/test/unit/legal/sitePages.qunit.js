/**
 * Marketing pages (site/index.html = /welcome, site/sicherheit.html = /sicherheit).
 *
 * Owner's rules for anything public, decided 2026-09-17, encoded so they cannot
 * creep back in through a copy edit:
 *   - no competitor is named (compare against "große Portale" generically)
 *   - no city or district (the Kiez-first rollout is an internal tactic)
 *   - no promise that depends on the founder's time ("persönlich angeschrieben",
 *     WhatsApp support) — the page must stay true at 10 users and at 10,000
 *   - trustClaims.qunit.js separately bans "geprüft/verifiziert/Experten"
 * Plus the plumbing: every app link goes through __APP_URL__ (replaced by
 * SiteService), all four languages are offered, and nothing is loaded from a
 * third-party host.
 */
sap.ui.define([], function () {
    "use strict";

    var BASE  = "../../";
    var PAGES = ["site/index.html", "site/sicherheit.html"];

    var BANNED = [
        [/betreut|helpling|myhammer|nebenan\.de|taskrabbit|care\.com|kleinanzeigen/i, "competitor name"],
        [/Neuk(ö|oe)lln|Berlin|Wedding|Kreuzberg|نويكولن|برلين|فيدينغ/, "city or district"],
        [/pers(ö|oe)nlich angeschrieben|contacted personally|(vom|from the) (Gr(ü|ue)nder|founder)|kurucu|المؤسس/i, "founder-time promise"],
        [/WhatsApp[- ]?(Support|support|desteği)|واتساب من/i, "WhatsApp support promise"],
        [/helphub-production|railway\.app/i, "hard-coded app host (must be __APP_URL__)"],
        [/https:\/\/fonts\.googleapis|cdnjs|jsdelivr|unpkg/i, "third-party asset host"]
    ];

    function load(sFile) {
        return fetch(BASE + sFile).then(function (r) {
            if (!r.ok) { throw new Error(sFile + " → HTTP " + r.status); }
            return r.text();
        });
    }

    QUnit.module("site pages — owner's rules for public copy");

    PAGES.forEach(function (sFile) {
        QUnit.test(sFile + " breaks none of the public-copy rules", function (assert) {
            var done = assert.async();
            load(sFile).then(function (sText) {
                BANNED.forEach(function (aRule) {
                    var m = sText.match(aRule[0]);
                    assert.ok(!m, sFile + ": no " + aRule[1] + (m ? " (found: \"" + m[0] + "\")" : ""));
                });
                ["de", "tr", "ar", "en"].forEach(function (sLang) {
                    assert.ok(new RegExp('data-lang="' + sLang + '"').test(sText), sFile + " offers " + sLang.toUpperCase());
                });
                assert.ok(/href="\/legal\/imprint\.html"/.test(sText), sFile + " links the Impressum");
                done();
            }).catch(function (e) { assert.ok(false, String(e)); done(); });
        });
    });

    QUnit.test("site/index.html links to the app only through the __APP_URL__ token", function (assert) {
        var done = assert.async();
        load("site/index.html").then(function (sText) {
            var aAppLinks = sText.match(/href="__APP_URL__\//g) || [];
            assert.ok(aAppLinks.length >= 5, "hero, benefits and closing buttons use the token (" + aAppLinks.length + ")");
            assert.ok(!/href="__APP_URL__\/"[^>]*data-t=/.test(sText),
                "buttons go to /index.html: \"/\" would show a new visitor this same page again");
            assert.ok(/href="\/sicherheit"/.test(sText), "the safety block links to /sicherheit");
            assert.ok(!/\/img\/neighbourhood\.svg|<svg[^>]*viewBox="0 0 900 320"/.test(sText),
                "the hero shows the product, not the illustration");
            var m = sText.match(/<img src="(\/site\/img\/[^"]+)"/);
            assert.ok(m, "the hero carries a picture");
            return fetch(BASE + m[1].replace(/^\//, "")).then(function (r) {
                assert.ok(r.ok, m[1] + " is served (HTTP " + r.status + ")");
                done();
            });
        }).catch(function (e) { assert.ok(false, String(e)); done(); });
    });

    // Owner's call (2026-09-17): app-first messaging. The CTAs read "Ich brauche
    // Hilfe" / "Ich möchte helfen", the last section is "Hol dir die App" with the
    // store badges — never "start in the browser / ohne Installation".
    QUnit.test("site/index.html follows the browser language and stays app-first", function (assert) {
        var done = assert.async();
        load("site/index.html").then(function (sText) {
            assert.ok(/navigator\.language/.test(sText), "default language comes from the browser");
            assert.ok(!/ohne Installation|no install|im Browser (öffnen|oder)|in the browser/i.test(sText), "no browser-first wording");
            assert.ok(/data-t="ctaNeed">Ich brauche Hilfe</.test(sText), "primary CTA is 'Ich brauche Hilfe'");
            assert.ok(!/<section id="compare">/.test(sText), "no comparison table any more");
            assert.ok(/<a class="store soon"[^>]*>[\s\S]*?Google Play/.test(sText) && /App Store/.test(sText), "store badges present (marked coming)");
            done();
        }).catch(function (e) { assert.ok(false, String(e)); done(); });
    });

    // ── The page itself, opened in a frame ─────────────────────────────────────
    var KEYS = ["helpado_lang", "helpado_landing_lang"], LANGS = ["de", "en", "tr", "ar"], oKept, oFrame;

    function open(sHash) {
        oFrame = document.createElement("iframe");
        oFrame.style.cssText = "width:390px;height:844px;position:absolute;left:-9999px";
        return new Promise(function (resolve) {
            oFrame.onload = function () { resolve(oFrame.contentDocument); };
            oFrame.src = BASE + "site/index.html?t=" + Date.now() + (sHash || "");
            document.body.appendChild(oFrame);
        });
    }
    function click(oDoc, sId) { oDoc.getElementById(sId).click(); }

    QUnit.module("landing page — languages, benefits switch, app hand-over", {
        beforeEach: function () {
            oKept = {};
            KEYS.forEach(function (k) { oKept[k] = localStorage.getItem(k); localStorage.removeItem(k); });
        },
        afterEach: function () {
            KEYS.forEach(function (k) {
                if (oKept[k] === null) { localStorage.removeItem(k); } else { localStorage.setItem(k, oKept[k]); }
            });
            oFrame.remove();
        }
    });

    QUnit.test("every text, picture description and screenshot changes with the language", function (assert) {
        // The same in every language, or in two of them, on purpose.
        var SAME = /^(kicker|q1)$/;
        return open().then(function (oDoc) {
            var mSeen = {}, aShots = [];
            LANGS.forEach(function (sLang) {
                click(oDoc, "lang-" + sLang);
                assert.strictEqual(oDoc.documentElement.lang, sLang, sLang + ": page language set");
                assert.strictEqual(oDoc.documentElement.dir, sLang === "ar" ? "rtl" : "ltr", sLang + ": reading direction");
                var aEmpty = [];
                oDoc.querySelectorAll("[data-t]").forEach(function (el) {
                    var k = el.getAttribute("data-t"), t = el.textContent.trim();
                    if (!t || t === "undefined") { aEmpty.push(k); }
                    (mSeen[k] = mSeen[k] || {})[sLang] = t;
                });
                assert.deepEqual(aEmpty, [], sLang + ": no empty text");
                assert.ok(oDoc.querySelector("[data-alt]").alt.length > 5, sLang + ": hero picture is described");
                oDoc.querySelectorAll("[data-shot]").forEach(function (el) {
                    assert.ok(el.getAttribute("src").endsWith("-" + sLang + ".webp"), el.getAttribute("src") + " is the " + sLang + " screenshot");
                    aShots.push(el.getAttribute("src"));
                });
            });
            var aUntranslated = Object.keys(mSeen).filter(function (k) {
                return !SAME.test(k) && LANGS.slice(1).some(function (l) { return mSeen[k][l] === mSeen[k].de; });
            });
            assert.deepEqual(aUntranslated, [], "no German left over in another language");
            return Promise.all(aShots.map(function (sSrc) {
                return fetch(BASE + sSrc.replace(/^\//, "")).then(function (o) { return o.ok ? null : sSrc; });
            }));
        }).then(function (aMissing) {
            assert.deepEqual(aMissing.filter(Boolean), [], "every screenshot file exists");
        });
    });

    QUnit.test("the switch shows the customer or the helper reasons, never both", function (assert) {
        return open().then(function (oDoc) {
            click(oDoc, "lang-de");
            var need = oDoc.getElementById("why-need"), help = oDoc.getElementById("why-help"), cta = oDoc.getElementById("why-cta");
            assert.ok(!need.hidden && help.hidden, "starts with the reasons for people who need help");
            assert.strictEqual(need.querySelectorAll("article").length, 5, "five reasons");
            assert.strictEqual(cta.textContent, "Ich brauche Hilfe");
            click(oDoc, "tab-help");
            assert.ok(need.hidden && !help.hidden, "switched to the helper reasons");
            assert.strictEqual(help.querySelectorAll("article").length, 5, "five reasons");
            assert.strictEqual(oDoc.getElementById("tab-help").getAttribute("aria-selected"), "true");
            assert.strictEqual(cta.textContent, "Ich möchte helfen", "the button follows the switch");
            click(oDoc, "lang-en");
            assert.ok(need.hidden && !help.hidden, "changing the language keeps the chosen side");
            assert.strictEqual(cta.textContent, "I want to help");
        });
    });

    QUnit.test("#helfen opens the helper side directly", function (assert) {
        return open("#helfen").then(function (oDoc) {
            assert.notOk(oDoc.getElementById("why-help").hidden, "helper reasons are open");
        });
    });

    QUnit.test("a picked language is the one the app opens in; a guess is not stored", function (assert) {
        return open().then(function (oDoc) {
            assert.strictEqual(localStorage.getItem("helpado_lang"), null, "just looking stores nothing");
            click(oDoc, "lang-tr");
            assert.strictEqual(localStorage.getItem("helpado_lang"), "tr", "the app's own setting is written");
            oFrame.remove();
            return open();
        }).then(function (oDoc) {
            assert.strictEqual(oDoc.documentElement.lang, "tr", "and the page remembers it");
        });
    });

    QUnit.test("fits a small phone without scrolling sideways, in every language", function (assert) {
        return open().then(function (oDoc) {
            [320, 390, 768].forEach(function (w) {
                oFrame.style.width = w + "px";
                LANGS.forEach(function (sLang) {
                    click(oDoc, "lang-" + sLang);
                    assert.ok(oDoc.documentElement.scrollWidth <= w, w + "px " + sLang + ": " + oDoc.documentElement.scrollWidth);
                });
            });
        });
    });

    QUnit.test("says nothing the app or the Terms contradict", function (assert) {
        return Promise.all([load("site/index.html"), load("legal/terms.html")]).then(function (a) {
            assert.ok(/We do not currently charge platform fees/.test(a[1]), "Terms: currently no fees");
            assert.ok(/data-t="proof1">Derzeit ohne Gebühren</.test(a[0]), "page: 'derzeit', never free for good");
            assert.notOk(/bewertet ihr euch gegenseitig|you rate each other|birbinizi değerlendir/.test(a[0]), "only customers can review");
            assert.notOk(/Keine kostenlose Plattform|No free platform/.test(a[0]), "no claim about other platforms");
            assert.ok(/mit KI erstellt/.test(a[0]) && /Beispieldaten/.test(a[0]), "the picture and the example data are labelled");
        });
    });

    QUnit.test("site/index.html: skip link in every language, icons hidden from screen readers", function (assert) {
        return load("site/index.html").then(function (sText) {
            var oDoc = new DOMParser().parseFromString(sText, "text/html"), oSkip = oDoc.body.firstElementChild;
            assert.ok(oSkip.matches("a.skip") && oDoc.querySelector(oSkip.getAttribute("href")).matches("main[tabindex='-1']"), "first element, leads to the main area");
            assert.strictEqual((sText.match(/^ +skip: "/gm) || []).length, 3, "translated (German is in the page)");
            var aSvg = sText.match(/<svg[^>]*>/g);
            assert.ok(aSvg.length > 10 && aSvg.every(function (t) { return /aria-hidden="true"/.test(t); }), aSvg.length + " icons hidden");
        });
    });
});
