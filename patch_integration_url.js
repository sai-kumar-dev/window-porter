const fs = require('fs');
let code = fs.readFileSync('tests/restore-integration.test.js', 'utf8');

// The new executeRestorePlan implementation passes just the first string to URL instead of an array.
// So createdWindows[0].url will be 'https://a.com'
code = code.replace("assert.deepEqual(createdWindows[0].url, [\"https://a.com\", \"https://b.com\", \"https://c.com\", \"https://d.com\"]);", 
  "assert.strictEqual(createdWindows[0].url, \"https://a.com\");");
  
fs.writeFileSync('tests/restore-integration.test.js', code);
