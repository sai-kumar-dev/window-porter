const fs = require('fs');
let code = fs.readFileSync('tests/core.test.js', 'utf8');

if (!code.includes('Testing TXT import generator metadata')) {
  const testStr = `
try {
  console.log("Testing TXT import generator metadata...");
  const session = core.parseImportedFile("import.txt", "https://example.com", { version: "9.9.9", platform: "test" });
  assert.strictEqual(session.generator.version, "9.9.9", "Generator version should match injected");
  assert.strictEqual(session.generator.platform, "test", "Generator platform should match injected");
  assert.strictEqual(session.generator.source, "txt-import", "Generator source should remain txt-import");
} catch (e) {
  console.error("FAIL: TXT import generator metadata test");
  throw e;
}
`;
  code = code.replace(/console\.log\("\\[PASS\\] Core unit tests"\);/, testStr + '\nconsole.log("[PASS] Core unit tests");');
  fs.writeFileSync('tests/core.test.js', code);
}
