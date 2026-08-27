const fs = require('fs');
let code = fs.readFileSync('tests/restore-integration.test.js', 'utf8');

// Second inverse test logic issue. "assert.strictEqual(createdWindows[0].url[0], undefined);" -> "assert.strictEqual(createdWindows[0].url, undefined);"
code = code.replace("assert.strictEqual(createdWindows[0].url[0], undefined);", "assert.strictEqual(createdWindows[0].url, undefined);");

fs.writeFileSync('tests/restore-integration.test.js', code);
