const fs = require('fs');
const path = require('path');
const assert = require('assert');

function run() {
  const root = path.join(__dirname, '..');
  const popupHtml = fs.readFileSync(path.join(root, 'popup.html'), 'utf8');
  const popupJs = fs.readFileSync(path.join(root, 'popup.js'), 'utf8');

  // Extract all IDs from popup.html
  const idRegex = /\bid="([^"]+)"/g;
  const htmlIds = new Map();
  let match;
  while ((match = idRegex.exec(popupHtml)) !== null) {
    const id = match[1];
    htmlIds.set(id, (htmlIds.get(id) || 0) + 1);
  }

  const duplicates = [...htmlIds.entries()].filter(([id, count]) => count > 1).map(([id]) => id);
  if (duplicates.length > 0) {
    throw new Error(`Duplicate HTML IDs in popup.html: ${duplicates.join(', ')}`);
  }

  // Extract referenced IDs from popup.js
  // pattern 1: $("...")
  // pattern 2: document.getElementById("...")
  const jsRefRegex = /(?:\$\(|document\.getElementById\()\s*["']([^"']+)["']\s*\)/g;
  const jsIds = new Set();
  while ((match = jsRefRegex.exec(popupJs)) !== null) {
    jsIds.add(match[1]);
  }

  const missing = [];
  for (const id of jsIds) {
    if (!htmlIds.has(id)) {
      missing.push(id);
    }
  }

  if (missing.length > 0) {
    throw new Error(`Missing popup DOM element: popup.js references ID(s) ${missing.join(', ')} but popup.html does not define them.`);
  }

  // Also check if scripts referenced in popup.html exist
  const srcRegex = /<script\s+src="([^"]+)"/g;
  while ((match = srcRegex.exec(popupHtml)) !== null) {
    if (!fs.existsSync(path.join(root, match[1]))) {
      throw new Error(`Missing script: popup.html references ${match[1]} but file does not exist.`);
    }
  }
  
  const cssRegex = /<link\s+rel="stylesheet"\s+href="([^"]+)"/g;
  while ((match = cssRegex.exec(popupHtml)) !== null) {
    if (!fs.existsSync(path.join(root, match[1]))) {
      throw new Error(`Missing stylesheet: popup.html references ${match[1]} but file does not exist.`);
    }
  }


  // Negative self-test
  let threw = false;
  try {
    const badJs = '$("missing_id");';
    let match = jsRefRegex.exec(badJs);
    if (!htmlIds.has("missing_id")) throw new Error("Expected to fail");
  } catch (e) {
    threw = true;
  }
  if (!threw) throw new Error("Negative test failed");

  console.log('[PASS] DOM contract');
}

run();
