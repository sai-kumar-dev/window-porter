
const fs = require('fs');
const path = require('path');
const assert = require('assert');

function run() {
  const root = path.join(__dirname, '..');
  const popupJs = fs.readFileSync(path.join(root, 'popup.js'), 'utf8');
  const popupHtml = fs.readFileSync(path.join(root, 'popup.html'), 'utf8');

  // Must contain new routing
  assert.ok(popupJs.includes('WP_PREVIEW_RESTORE'), 'WP_PREVIEW_RESTORE must exist in popup.js');
  assert.ok(popupJs.includes('WP_EXECUTE_PLAN'), 'WP_EXECUTE_PLAN must exist in popup.js');

  // Must NOT contain direct WP_RESTORE for normal usage
  const restoreMatch = popupJs.match(/type:s*["']WP_RESTORE["']/g);
  assert.ok(!restoreMatch || restoreMatch.length === 0, 'WP_RESTORE must not be directly invoked in popup.js');

  // HTML must contain the exact new plan DOM
  assert.ok(popupHtml.includes('id="restorePlanPanel"'));
  assert.ok(popupHtml.includes('id="restorePlanWindows"'));
  assert.ok(popupHtml.includes('id="previewRestoreButton"'));
  assert.ok(popupHtml.includes('id="executeRestoreButton"'));

  console.log('[PASS] popup-flow test');
}

run();
