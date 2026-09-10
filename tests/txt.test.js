const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const sandbox = { URL: URL, WP_CORE: {}, console: console, importScripts: () => {} };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'core.js'), 'utf8'), sandbox);

const WP_CORE = sandbox.WP_CORE;

// 1. One window
const txt1 = `# Window Porter URL List v2\n# wp-window:1\nhttps://a.com`;
const s1 = WP_CORE.sessionFromTxt(txt1);
assert.strictEqual(s1.scope, "current-window");
assert.strictEqual(s1.windows.length, 1);
assert.strictEqual(s1.windows[0].tabs.length, 1);

// 2. Multiple windows
const txt2 = `# Window Porter URL List v2\n# wp-window:1\nhttps://a.com\n# wp-window:2\nhttps://b.com`;
const s2 = WP_CORE.sessionFromTxt(txt2);
assert.strictEqual(s2.scope, "all-windows");
assert.strictEqual(s2.windows.length, 2);
assert.strictEqual(s2.windows[0].tabs[0].url, "https://a.com");
assert.strictEqual(s2.windows[1].tabs[0].url, "https://b.com");

// 3. Legacy TXT
const txt3 = `https://a.com\nhttps://b.com\nhttps://c.com`;
const s3 = WP_CORE.sessionFromTxt(txt3);
assert.strictEqual(s3.windows.length, 1);
assert.strictEqual(s3.windows[0].tabs.length, 3);

// 4. Generic comments & 5. Blank lines
const txt4 = `# Window Porter URL List v2\n\n# just a comment\n# wp-window:1\nhttps://a.com\n\n\n# another\nhttps://b.com`;
const s4 = WP_CORE.sessionFromTxt(txt4);
assert.strictEqual(s4.windows.length, 1);
assert.strictEqual(s4.windows[0].tabs.length, 2);
assert.strictEqual(s4.windows[0].tabs[1].url, "https://b.com");

// 6. Duplicate URLs
const txt6 = `# Window Porter URL List v2\n# wp-window:1\nhttps://a.com\nhttps://a.com`;
const s6 = WP_CORE.sessionFromTxt(txt6);
assert.strictEqual(s6.windows[0].tabs.length, 2);

// 7. Strict invalid window markers
const txt7 = `# Window Porter URL List v2\n# wp-window:\n# wp-window:abc\n# wp-window:0\n# wp-window:-1\nhttps://a.com`;
const s7 = WP_CORE.sessionFromTxt(txt7);
assert.strictEqual(s7.windows.length, 1);

// 8. BOM
const txt8 = "\uFEFF# Window Porter URL List v2\n# wp-window:1\nhttps://a.com";
const s8 = WP_CORE.sessionFromTxt(txt8.replace(/^\uFEFF/, '')); // My core.js parseImportedFile handles BOM, but sessionFromTxt assumes it's stripped. Actually parseImportedFile does text.replace(/^\uFEFF/, ''). Let's test parseImportedFile
const p8 = WP_CORE.parseImportedFile("a.urls.txt", txt8);
assert.strictEqual(p8.windows.length, 1);

// 9. Multi-window round trip
const s9 = WP_CORE.sessionFromTxt(WP_CORE.toTxt(s2));
assert.strictEqual(s9.windows.length, 2);
assert.strictEqual(s9.windows[0].tabs[0].url, "https://a.com");
assert.strictEqual(s9.windows[1].tabs[0].url, "https://b.com");

console.log("[PASS] TXT Strengthened Tests");
