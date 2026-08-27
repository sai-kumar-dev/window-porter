const fs = require('fs');

// 1. Fix popup.html
let html = fs.readFileSync('popup.html', 'utf8');

// Replace the literal \n before snapshotListContainer
html = html.replace(/\\n\s*<div id="snapshotListContainer"/, '<div id="snapshotListContainer"');

// Ensure restore Plan DOM exists
const restorePanelOld = `<button id="restoreBtn" class="primary-btn">Restore selection</button>`;
const restorePlanUI = `
      <div id="restorePlanPanel" class="hidden" style="margin: 10px 0; padding: 10px; border: 1px solid var(--border); border-radius: 4px; background: var(--panel-bg);">
        <div style="display:flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
          <h3 style="margin: 0; font-size: 1.1em;">Restore Plan</h3>
        </div>
        <div id="restorePlanSummary" style="font-size: 0.9em; margin-bottom: 10px;"></div>
        <div id="restorePlanWindows" style="display: flex; flex-direction: column; gap: 10px;"></div>
      </div>
      <button id="previewRestoreButton" class="secondary-btn">Preview restore</button>
      <button id="executeRestoreButton" class="primary-btn hidden">Restore selection</button>`;

if (html.includes(restorePanelOld)) {
  html = html.replace(restorePanelOld, restorePlanUI);
}
fs.writeFileSync('popup.html', html);


// 2. Rewrite popup.js entirely to remove WP_RESTORE and use preview/execute correctly
let js = fs.readFileSync('popup.js', 'utf8');

// The original restore logic
const originalRestoreLogicRegex = /restoreBtn\.addEventListener\("click", async \(\) => \{[\s\S]*?\}\);/;

const newRestoreLogic = `
let currentPlan = null;
const previewRestoreButton = document.getElementById("previewRestoreButton");
const executeRestoreButton = document.getElementById("executeRestoreButton");
const restorePlanPanel = document.getElementById("restorePlanPanel");
const restorePlanSummary = document.getElementById("restorePlanSummary");
const restorePlanWindows = document.getElementById("restorePlanWindows");

function invalidatePlan() {
  currentPlan = null;
  if (executeRestoreButton) executeRestoreButton.classList.add("hidden");
  if (previewRestoreButton) previewRestoreButton.classList.remove("hidden");
  if (restorePlanPanel && !restorePlanPanel.classList.contains("hidden")) {
    restorePlanSummary.innerHTML = '<span style="color: var(--danger);">Plan is outdated. Please preview again.</span>';
    restorePlanWindows.innerHTML = "";
  }
}

// Bind invalidation to all relevant state changes
restoreMode.addEventListener("change", () => {
  if (restoreMode.value === "replace-current") {
    const opts = duplicatePolicy.options;
    for (let i = 0; i < opts.length; i++) {
      if (opts[i].value === "skip") opts[i].disabled = true;
    }
    if (duplicatePolicy.value === "skip") duplicatePolicy.value = "reuse";
  } else if (restoreMode.value !== "new-window") {
    const opts = duplicatePolicy.options;
    for (let i = 0; i < opts.length; i++) {
      if (opts[i].value === "skip") opts[i].disabled = false;
    }
  }
  invalidatePlan();
});

duplicatePolicy.addEventListener("change", invalidatePlan);

// We must override setImportedSession or bind to the import completion to invalidate
// But we already have a clean state when importing. Let's just hook the preview button.

if (previewRestoreButton) {
  previewRestoreButton.addEventListener("click", async () => {
    const session = buildRestoreSession();
    if (!session) return;
    const mode = restoreMode.value;
    const policy = duplicatePolicy.value;
    const restoreGeom = typeof restoreGeometry !== "undefined" ? restoreGeometry.checked : false;
    
    previewRestoreButton.disabled = true;
    previewRestoreButton.textContent = "Previewing...";
    
    try {
      const response = await send({ type: "WP_PREVIEW_RESTORE", session, options: { mode, duplicatePolicy: policy, restoreGeometry: restoreGeom } });
      if (!response || !response.ok) throw new Error(response && response.error || "Failed to generate plan");
      
      currentPlan = response.plan;
      renderPlan(currentPlan);
      
      executeRestoreButton.classList.remove("hidden");
      previewRestoreButton.classList.add("hidden");
    } catch (err) {
      setStatus(err.message, "error");
    } finally {
      previewRestoreButton.disabled = false;
      previewRestoreButton.textContent = "Preview restore";
    }
  });
}

function renderPlan(plan) {
  if (!restorePlanPanel) return;
  restorePlanPanel.classList.remove("hidden");
  restorePlanSummary.innerHTML = \`Target mode: <strong>\${plan.mode}</strong> &middot; Duplicate policy: <strong>\${plan.duplicatePolicy}</strong>\`;
  
  let html = "";
  for (let i = 0; i < plan.windows.length; i++) {
    const w = plan.windows[i];
    let warningHtml = "";
    if (w.lowConfidence) warningHtml += '<span style="color: var(--danger); font-weight: bold;">Low confidence match</span><br/>';
    if (w.ambiguous) warningHtml += '<span style="color: var(--danger); font-weight: bold;">Ambiguous match</span><br/>';
    
    let targetSelect = \`<select class="plan-target-select" data-ordinal="\${w.savedWindowOrdinal}">
      <option value="new" \${w.targetId === "new" ? "selected" : ""}>New Window</option>
      <option value="\${plan.currentWindowId}" \${w.targetId === plan.currentWindowId ? "selected" : ""}>Current Window</option>
    </select>\`;
    
    html += \`<div style="padding: 10px; border: 1px solid var(--border); border-radius: 4px; background: var(--bg);">
      <h4 style="margin: 0 0 5px 0;">Saved Window \${w.savedWindowOrdinal + 1} (\${w.created + w.reused + w.skipped} tabs)</h4>
      <div style="font-size: 0.9em; margin-bottom: 5px;">
        Target: \${targetSelect}
        (Similarity: \${Math.round(w.score * 100)}%)
      </div>
      <div style="font-size: 0.9em;">
        Create: \${w.created} &middot; Reuse: \${w.reused} &middot; Skip: \${w.skipped}
      </div>
      \${warningHtml ? '<div style="margin-top: 5px; font-size: 0.85em;">' + warningHtml + '</div>' : ''}
    </div>\`;
  }
  
  restorePlanWindows.innerHTML = html;
  
  // Bind target overrides
  const selects = restorePlanWindows.querySelectorAll('.plan-target-select');
  selects.forEach(sel => {
     sel.addEventListener("change", (e) => {
        const ordinal = parseInt(e.target.getAttribute("data-ordinal"));
        const newTarget = e.target.value;
        const winPlan = currentPlan.windows.find(w => w.savedWindowOrdinal === ordinal);
        if (winPlan) {
           winPlan.targetId = newTarget;
           winPlan.targetType = newTarget === "new" ? "new" : "existing";
           // Re-preview recommended, but we just flag it
           invalidatePlan();
        }
     });
  });
}

if (executeRestoreButton) {
  executeRestoreButton.addEventListener("click", async () => {
    if (!currentPlan) return;
    const session = buildRestoreSession();
    if (!session) return;
    
    executeRestoreButton.disabled = true;
    executeRestoreButton.textContent = "Executing...";
    
    try {
      const response = await send({ type: "WP_EXECUTE_PLAN", session, plan: currentPlan, options: { mode: currentPlan.mode, duplicatePolicy: currentPlan.duplicatePolicy } });
      if (!response || !response.ok) {
        if (response && response.needsReplan) {
          invalidatePlan();
          throw new Error(response.error || "Browser state changed since this plan was generated. Review the refreshed plan before restoring.");
        }
        throw new Error(response && response.error || "Restore failed");
      }
      
      lastReport = {
        startedAt: currentPlan.generatedAt ? new Date(currentPlan.generatedAt).toLocaleString() : new Date().toLocaleString(),
        mode: response.mode || currentPlan.mode,
        created: response.created,
        reused: response.reused,
        skipped: response.skipped,
        warnings: response.warnings || [],
        windowMappings: response.windowMappings || []
      };
      
      reportPanel.classList.remove("hidden");
      reportSummary.textContent = \`Created: \${response.created}, Reused: \${response.reused}, Skipped: \${response.skipped}\`;
      
      let warningsHtml = "";
      if (response.warnings && response.warnings.length) {
        warningsHtml = response.warnings.map(w => \`<li>\${esc(w)}</li>\`).join("");
      }
      
      if (response.windowMappings && response.windowMappings.length) {
         warningsHtml += "<li>Mappings:<ul>";
         response.windowMappings.forEach(m => {
            warningsHtml += \`<li>Saved Window \${m.savedWindowOrdinal + 1} → \${m.targetType === "new" ? "New Window" : "Current Window"}</li>\`;
         });
         warningsHtml += "</ul></li>";
      }
      
      if (warningsHtml) {
        reportWarnings.classList.remove("hidden");
        reportWarnings.innerHTML = warningsHtml;
      } else {
        reportWarnings.classList.add("hidden");
      }
      
      setStatus("Restore completed.", "success");
      restoreOptions.classList.add("hidden");
      restorePlanPanel.classList.add("hidden");
      
    } catch (err) {
      setStatus(err.message, "error");
    } finally {
      executeRestoreButton.disabled = false;
      executeRestoreButton.textContent = "Restore selection";
    }
  });
}
`;

if (originalRestoreLogicRegex.test(js)) {
  js = js.replace(originalRestoreLogicRegex, newRestoreLogic);
}

// 3. Fix loadSafety restoring latest disabled bug
js = js.replace(/if \(count > 0\) \{/, 'if (count > 0) {\n      if (restoreLatest) restoreLatest.disabled = false;');
js = js.replace(/latestSafety\.textContent = "No safety snapshot yet\.";/, 'latestSafety.textContent = "No safety snapshot yet.";\n      if (restoreLatest) restoreLatest.disabled = true;');

// 4. Also, since selection change invalidates the plan, let's inject it into updateCounts
js = js.replace(/function updateCounts\(session\) \{/, 'function updateCounts(session) {\n  invalidatePlan();');

fs.writeFileSync('popup.js', js);
console.log("popup patches applied.");

// 5. Add popup-flow.test.js
const popupFlowTestCode = `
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
  const restoreMatch = popupJs.match(/type:\s*["']WP_RESTORE["']/g);
  assert.ok(!restoreMatch || restoreMatch.length === 0, 'WP_RESTORE must not be directly invoked in popup.js');

  // HTML must contain the exact new plan DOM
  assert.ok(popupHtml.includes('id="restorePlanPanel"'));
  assert.ok(popupHtml.includes('id="restorePlanWindows"'));
  assert.ok(popupHtml.includes('id="previewRestoreButton"'));
  assert.ok(popupHtml.includes('id="executeRestoreButton"'));

  console.log('[PASS] popup-flow test');
}

run();
`;
fs.writeFileSync('tests/popup-flow.test.js', popupFlowTestCode);

// 6. Update package.json to include popup-flow.test.js
let pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
if (!pkg.scripts.test.includes('node tests/popup-flow.test.js')) {
   pkg.scripts.test = pkg.scripts.test.replace('node tests/popup-contract.test.js', 'node tests/popup-contract.test.js && node tests/popup-flow.test.js');
   fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2));
}

console.log("All patches complete.");
