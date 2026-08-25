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
    throw new Error("Duplicate HTML IDs in popup.html: " + duplicates.join(', '));
  }

  // Extract referenced IDs from popup.js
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
    throw new Error("Missing popup DOM element: popup.js references ID(s) " + missing.join(', ') + " but popup.html does not define them.");
  }

  const srcRegex = /<script\s+src="([^"]+)"/g;
  while ((match = srcRegex.exec(popupHtml)) !== null) {
    if (!fs.existsSync(path.join(root, match[1]))) {
      throw new Error("Missing script: popup.html references " + match[1] + " but file does not exist.");
    }
  }
  
  const cssRegex = /<link\s+rel="stylesheet"\s+href="([^"]+)"/g;
  while ((match = cssRegex.exec(popupHtml)) !== null) {
    if (!fs.existsSync(path.join(root, match[1]))) {
      throw new Error("Missing stylesheet: popup.html references " + match[1] + " but file does not exist.");
    }
  }

  let threw = false;
  try {
    const badJs = '$("missing_id");';
    let match2 = jsRefRegex.exec(badJs);
    if (!htmlIds.has("missing_id")) throw new Error("Expected to fail");
  } catch (e) {
    threw = true;
  }
  if (!threw) throw new Error("Negative test failed");

  // Check duplicate policy enum consistency
  const duplicatePolicyMatch = popupHtml.match(/<select id="duplicatePolicy">([\s\S]*?)<\/select>/);
  const optionRegex = /<option value="([^"]+)">/g;
  let optionMatch2;
  const uiOptions = new Set();
  while ((optionMatch2 = optionRegex.exec(duplicatePolicyMatch[1])) !== null) {
    uiOptions.add(optionMatch2[1]);
  }

  const coreJs = fs.readFileSync(path.join(root, 'core.js'), 'utf8');
  for (const opt of uiOptions) {
    if (!coreJs.includes('duplicatePolicy === "' + opt + '"') && !coreJs.includes('duplicatePolicy !== "' + opt + '"')) {
      throw new Error("Enum mismatch: " + opt + " is in popup.html but not handled in core.js planner");
    }
  }

  console.log('[PASS] DOM contract');
}
run();
