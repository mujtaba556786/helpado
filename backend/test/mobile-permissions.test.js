/**
 * Phone apps: why the app asks for the location and the camera, in every language.
 * Without these texts iOS never shows the question, and ends the app on "Take Photo".
 *   node --test backend/test/mobile-permissions.test.js
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('node:fs');
const path   = require('node:path');

const FRONTEND = path.join(__dirname, '../../frontend');
const read = (p) => fs.readFileSync(path.join(FRONTEND, p), 'utf8');
const KEYS = ['NSLocationWhenInUseUsageDescription', 'NSCameraUsageDescription'];

test('config.xml explains location and camera, and both copies are the same', () => {
    const xml = read('config.xml');
    for (const key of KEYS) {
        assert.match(xml, new RegExp(`target="\\*-Info\\.plist" parent="${key}">\\s*<string>[^<]{20,}</string>`), key);
    }
    assert.equal(read('mobile/config.xml'), xml);
});

test('every app language has its own text', () => {
    const xml = read('config.xml'), seen = new Set();
    for (const lang of ['en', 'de', 'tr', 'ar']) {
        assert.ok(xml.includes(`<resource-file src="res/ios/${lang}.lproj" target="${lang}.lproj" />`), `${lang} is part of the app`);
        const strings = read(`res/ios/${lang}.lproj/InfoPlist.strings`);
        assert.equal(read(`mobile/res/ios/${lang}.lproj/InfoPlist.strings`), strings, `${lang}: both copies are the same`);
        for (const key of KEYS) {
            const m = new RegExp(`^"${key}" = "([^"]{20,})";$`, 'm').exec(strings);
            assert.ok(m, `${lang}: ${key}`);
            assert.ok(!seen.has(m[1]), `${lang}: ${key} is translated`);
            seen.add(m[1]);
        }
    }
});

test('the location plugin is part of the app, and a phone without GPS can still install it', () => {
    assert.match(read('config.xml'), /cordova-plugin-geolocation"[^>]*>\s*<variable name="GPS_REQUIRED" value="false"/);
    const pkg = JSON.parse(read('mobile/package.json'));
    assert.equal(pkg.cordova.plugins['cordova-plugin-geolocation'].GPS_REQUIRED, 'false');
    assert.ok(pkg.devDependencies['cordova-plugin-geolocation']);
});

test('the iPhone build copies the texts into the language folders', () => {
    assert.match(read('config.xml'), /<hook type="after_prepare" src="hooks\/ios-languages\.js" \/>/);
    const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hh-ios-'));
    try {
        const run = () => require(path.join(FRONTEND, 'mobile/hooks/ios-languages.js'))({ opts: { projectRoot: root } });
        fs.cpSync(path.join(FRONTEND, 'mobile/res/ios'), path.join(root, 'res/ios'), { recursive: true });
        assert.doesNotThrow(run, 'no iPhone project: nothing to do');
        fs.mkdirSync(path.join(root, 'platforms/ios/Helpado/Resources/de.lproj'), { recursive: true });
        run();
        for (const lang of ['en', 'de', 'tr', 'ar']) {
            assert.equal(fs.readFileSync(path.join(root, `platforms/ios/Helpado/Resources/${lang}.lproj/InfoPlist.strings`), 'utf8'),
                read(`res/ios/${lang}.lproj/InfoPlist.strings`), lang);
        }
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

// webapp/Cordova.js is a stand-in for the browser. A Mac cannot tell it from the real cordova.js, so it
// replaced that in the Android app: no back key, no location, no push.
test('the browser stand-in for cordova.js stays out of the phone apps', () => {
    const cmd = JSON.parse(read('package.json')).scripts['cordova:prepare'];
    const copy = cmd.indexOf('cp -r dist mobile/www');
    for (const f of ['Cordova.js', 'Cordova.js.map', 'Cordova-dbg.js']) {
        assert.ok(cmd.indexOf(`mobile/www/${f}`) > copy && copy >= 0, f + ' is removed after the copy');
    }
});
