/**
 * Runs after "cordova prepare" (config.xml). <resource-file> puts the language folders
 * into the iPhone project, but leaves them empty: Cordova does not copy what is in a folder.
 */
const fs = require('fs');
const path = require('path');

module.exports = function (context) {
    const root = context.opts.projectRoot;
    const from = path.join(root, 'res/ios');
    const to   = path.join(root, 'platforms/ios/Helpado/Resources');
    if (!fs.existsSync(to)) { return; }   // Android only
    fs.readdirSync(from).filter((dir) => dir.endsWith('.lproj')).forEach((dir) => {
        fs.cpSync(path.join(from, dir), path.join(to, dir), { recursive: true });
    });
};
