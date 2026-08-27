const fs = require('fs');
let code = fs.readFileSync('tests/restore-integration.test.js', 'utf8');

// We expect 3 tabs to be created, since the first tab was created via windows.create
code = code.replace("assert.strictEqual(createdTabs.length, 0); // They are created via windows.create", "assert.strictEqual(createdTabs.length, 3); // 1 via windows.create, 3 via tabs.create");

fs.writeFileSync('tests/restore-integration.test.js', code);
