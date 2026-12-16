/*global QUnit */
sap.ui.define(["helphub/config"], function (Config) {
    "use strict";

    var loc = function (protocol, host) { return { protocol: protocol, host: host }; };

    QUnit.module("config — where the API is and how the app signs in");

    QUnit.test("the web app on helpado.de uses its own origin and cookie sign-in", function (assert) {
        assert.ok(Config.servedByApi(loc("https:", "helpado.de")), "helpado.de");
        assert.ok(Config.servedByApi(loc("https:", "www.helpado.de")), "www.helpado.de");
        assert.ok(Config.servedByApi(loc("https:", "helphub-production.up.railway.app")), "old Railway address");
        assert.ok(Config.servedByApi(loc("http:", "localhost:3100")), "local backend serving the app");
    });

    QUnit.test("the mobile app and local UI5 development keep Bearer tokens", function (assert) {
        assert.notOk(Config.servedByApi(loc("http:", "localhost")), "Cordova Android WebView");
        assert.notOk(Config.servedByApi(loc("app:", "localhost")), "Cordova iOS WKWebView");
        assert.notOk(Config.servedByApi(loc("file:", "")), "file://");
        assert.notOk(Config.servedByApi(loc("http:", "localhost:8080")), "ui5 serve");
        assert.notOk(Config.servedByApi(loc("https:", "evil.example")), "any other host");
        assert.notOk(Config.servedByApi(null), "no location");
    });

    QUnit.test("this test page (ui5 serve) runs in Bearer mode against the remote API", function (assert) {
        assert.strictEqual(Config.AUTH_MODE, "bearer");
        assert.strictEqual(Config.API_BASE, "https://helphub-production.up.railway.app");
    });
});
