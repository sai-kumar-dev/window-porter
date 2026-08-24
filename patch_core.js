const fs = require('fs');
let code = fs.readFileSync('core.js', 'utf8');

code = code.replace(
  'function sessionFromTxt(text, name = "Imported URLs") {',
  'function sessionFromTxt(text, name = "Imported URLs", generator = {}) {'
);

code = code.replace(
  '      generator: {\n        name: "Window Porter",\n        version: "0.3.0",\n        source: "txt-import"\n      },',
  '      generator: Object.assign({\n        name: "Window Porter",\n        version: "unknown",\n        source: "txt-import"\n      }, generator),'
);

code = code.replace(
  'function parseImportedFile(filename, text) {',
  'function parseImportedFile(filename, text, generator = {}) {'
);

code = code.replace(
  'return sessionFromTxt(text, cleanFilenamePart(filename.replace(/\\.txt$/i, "")));',
  'return sessionFromTxt(text, cleanFilenamePart(filename.replace(/\\.txt$/i, "")), generator);'
);

fs.writeFileSync('core.js', code);
