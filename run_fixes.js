const fs = require('fs');

// 1. Remove pr_body.txt
if (fs.existsSync('pr_body.txt')) fs.unlinkSync('pr_body.txt');

// 2. Update package.json
let pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
pkg.scripts.test = "node tests/core.test.js && node tests/txt.test.js && node tests/popup-contract.test.js && node tests/restore-planner.test.js && node tests/background-contract.test.js && node tests/restore-integration.test.js && node --check core.js && node --check background.js && node --check popup.js && node --check blocked.js";
fs.writeFileSync('package.json', JSON.stringify(pkg, null, 2));

// 3. Fix popup.html literal \n
let html = fs.readFileSync('popup.html', 'utf8');
html = html.replace(/\\n\s*<div id="snapshotListContainer"/, '<div id="snapshotListContainer"');
fs.writeFileSync('popup.html', html);

// 4. Inject safe executeRestorePlan and previewRestore into background.js
let bg = fs.readFileSync('background.js', 'utf8');

const bgRepl = `async function previewRestore(session, options) {
  const currentWin = await api.windows.getCurrent({ populate: true });
  const allWins = await api.windows.getAll({ populate: true });
  const liveWindows = allWins.map(w => ({
    id: w.id, state: w.state, focused: w.id === currentWin.id,
    tabs: (w.tabs || []).map(t => ({ id: t.id, url: t.url, title: t.title, pinned: t.pinned, active: t.active, groupId: t.groupId, mutedInfo: t.mutedInfo }))
  }));
  const plan = WP_CORE.buildRestorePlan(session.windows, liveWindows, options.mode, options.duplicatePolicy, currentWin.id);
  return { ok: true, plan };
}

async function executeRestorePlan(session, plan, options) {
  const warnings = [];
  let createdTotal = 0, reusedTotal = 0, skippedTotal = 0;
  
  const currentWin = await api.windows.getCurrent({ populate: true });
  const allWins = await api.windows.getAll({ populate: true });
  const liveWindows = allWins.map(w => ({
    id: w.id, state: w.state, focused: w.id === currentWin.id,
    tabs: (w.tabs || []).map(t => ({ id: t.id, url: t.url, title: t.title, pinned: t.pinned, active: t.active, groupId: t.groupId, mutedInfo: t.mutedInfo }))
  }));
  
  let signatureStr = "";
  for (const w of liveWindows) {
     signatureStr += w.id + ":";
     for (const t of w.tabs || []) signatureStr += t.id + "," + t.url + ";";
     signatureStr += "|";
  }
  
  if (plan.liveSignature !== signatureStr) {
     return { ok: false, needsReplan: true, error: "Browser state changed since this restore plan was generated. Review the refreshed plan before restoring." };
  }

  const windowMappings = [];
  
  for (const winPlan of plan.windows) {
    const savedWin = (session.windows || []).find(w => w.ordinal === winPlan.savedWindowOrdinal);
    if (!savedWin) continue;
    
    let targetId = winPlan.targetId;
    let existingTabs = [];
    let winCreated = 0, winReused = 0, winSkipped = 0;
    
    // Group mapping: saved groupId -> { title, color, tabIds: [] }
    const groupReconstruction = {};
    for (const st of savedWin.tabs || []) {
       if (st.groupId && savedWin.groups) {
          const gMeta = savedWin.groups.find(g => g.id === st.groupId);
          if (gMeta && !groupReconstruction[st.groupId]) {
             groupReconstruction[st.groupId] = { meta: gMeta, liveIds: [] };
          }
       }
    }
    
    if (winPlan.targetType === "new") {
      let firstTabUrl = undefined;
      let firstTabAction = winPlan.tabActions.find(a => a.action === "create");
      if (firstTabAction) {
          const urlClass = WP_CORE.classifyUrl(firstTabAction.savedTab.url).class;
          if (urlClass !== "NEW_TAB") firstTabUrl = firstTabAction.savedTab.url;
      }
      
      const createdWin = await api.windows.create({
        url: firstTabUrl,
        state: savedWin.state === "minimized" || savedWin.state === "maximized" || savedWin.state === "fullscreen" ? savedWin.state : "normal"
      });
      targetId = createdWin.id;
      
      let createdTabsSoFar = await api.tabs.query({ windowId: targetId });
      let firstTabLiveId = createdTabsSoFar[0] ? createdTabsSoFar[0].id : null;
      
      let firstTabProcessed = false;
      
      for (const action of winPlan.tabActions) {
         if (action.action === "create") {
            let liveId = null;
            if (!firstTabProcessed) {
               firstTabProcessed = true;
               liveId = firstTabLiveId;
               winCreated++;
            } else {
               const urlClass = WP_CORE.classifyUrl(action.savedTab.url).class;
               try {
                 const createOpts = { windowId: targetId };
                 if (urlClass !== "NEW_TAB") createOpts.url = action.savedTab.url;
                 const newT = await api.tabs.create(createOpts);
                 liveId = newT.id;
                 winCreated++;
               } catch (e) {
                 warnings.push("Failed to create a tab.");
               }
            }
            if (liveId) {
               const st = action.savedTab;
               if (st.pinned || st.active || (st.mutedInfo && st.mutedInfo.muted)) {
                  const updateOpts = {};
                  if (st.pinned) updateOpts.pinned = true;
                  if (st.active) updateOpts.active = true;
                  if (st.mutedInfo && st.mutedInfo.muted) updateOpts.muted = true;
                  await api.tabs.update(liveId, updateOpts);
               }
               if (st.groupId && groupReconstruction[st.groupId]) {
                  groupReconstruction[st.groupId].liveIds.push(liveId);
               }
            }
         }
      }
    } else {
      existingTabs = await api.tabs.query({ windowId: targetId });
      const tabsToRemove = [];
      const reusedIds = new Set();
      let creationFailed = false;
      let newlyCreatedIds = [];
      
      // CREATE BEFORE DELETE (Phase 1)
      for (const action of winPlan.tabActions) {
        if (action.action === "reuse") {
          reusedIds.add(action.liveTabId);
          winReused++;
          const st = action.savedTab;
          
          // Reconcile Pin (bidirectional) and Mute
          const liveT = existingTabs.find(t => t.id === action.liveTabId);
          const updateOpts = {};
          if (liveT && liveT.pinned !== !!st.pinned) updateOpts.pinned = !!st.pinned;
          if (liveT && st.mutedInfo && st.mutedInfo.muted && !liveT.mutedInfo?.muted) updateOpts.muted = true;
          if (liveT && st.active) updateOpts.active = true;
          if (Object.keys(updateOpts).length > 0) {
             await api.tabs.update(action.liveTabId, updateOpts);
          }
          if (st.groupId && groupReconstruction[st.groupId]) {
             groupReconstruction[st.groupId].liveIds.push(action.liveTabId);
          }
        } else if (action.action === "create") {
          const urlClass = WP_CORE.classifyUrl(action.savedTab.url).class;
          try {
            const createOpts = { windowId: targetId };
            if (urlClass !== "NEW_TAB") createOpts.url = action.savedTab.url;
            const newT = await api.tabs.create(createOpts);
            winCreated++;
            newlyCreatedIds.push(newT.id);
            const st = action.savedTab;
            const updateOpts = {};
            if (st.pinned) updateOpts.pinned = true;
            if (st.active) updateOpts.active = true;
            if (st.mutedInfo && st.mutedInfo.muted) updateOpts.muted = true;
            if (Object.keys(updateOpts).length > 0) await api.tabs.update(newT.id, updateOpts);
            if (st.groupId && groupReconstruction[st.groupId]) {
               groupReconstruction[st.groupId].liveIds.push(newT.id);
            }
          } catch (e) {
            creationFailed = true;
            warnings.push("Failed to create a required tab during Replace phase 1. Aborting destruction.");
          }
        } else if (action.action === "skip") {
          winSkipped++;
        }
      }
      
      // Phase 2: Destructive (only if create successful and replace-current)
      if (plan.mode === "replace-current") {
        if (!creationFailed) {
          for (const t of existingTabs) {
            if (!reusedIds.has(t.id)) tabsToRemove.push(t.id);
          }
          if (tabsToRemove.length > 0) {
            try {
              await api.tabs.remove(tabsToRemove);
            } catch (e) {
              warnings.push("Failed to remove some old tabs during replace.");
            }
          }
        } else {
           warnings.push("Replace destructive phase aborted due to prior creation failure.");
        }
      }
    }
    
    // Process groups if api.tabs.group exists
    if (api.tabs.group) {
       for (const gid of Object.keys(groupReconstruction)) {
          const gData = groupReconstruction[gid];
          if (gData.liveIds.length > 0) {
             try {
               const newGroupId = await api.tabs.group({ tabIds: gData.liveIds, createProperties: { windowId: targetId } });
               if (api.tabGroups && api.tabGroups.update && gData.meta) {
                  await api.tabGroups.update(newGroupId, { title: gData.meta.title || "", color: gData.meta.color || "grey" });
               }
             } catch(e) { warnings.push("Group reconstruction failed for a group."); }
          }
       }
    }
    
    createdTotal += winCreated;
    reusedTotal += winReused;
    skippedTotal += winSkipped;
    windowMappings.push({
      savedWindowOrdinal: winPlan.savedWindowOrdinal,
      target: targetId,
      score: winPlan.score,
      created: winCreated,
      reused: winReused,
      skipped: winSkipped,
      targetType: winPlan.targetType
    });
  }
  
  return { ok: true, created: createdTotal, reused: reusedTotal, skipped: skippedTotal, warnings, windowMappings, mode: plan.mode };
}`;

// Remove old executeRestorePlan and previewRestore and old restoreSession if needed.
bg = bg.replace(/async function previewRestore[\s\S]*?(?=async function restoreSession)/, bgRepl + '\n\n');
bg = bg.replace(/case "WP_RESTORE":[\s\S]*?(?=case "WP_PREVIEW_RESTORE":)/, '');
bg = bg.replace('case "WP_RESTORE": return restoreSession(message.session, message.options || {});', '');
fs.writeFileSync('background.js', bg);

// 5. Inject proper popup.js integration
let pjs = fs.readFileSync('popup.js', 'utf8');

// Replace everything related to preview/execute and WP_RESTORE
const pjsRepl = `
let currentPlan = null;
const previewRestoreButton = $("previewRestoreButton");
const executeRestoreButton = $("executeRestoreButton");
const restorePlanPanel = $("restorePlanPanel");
const restorePlanSummary = $("restorePlanSummary");
const restorePlanWindows = $("restorePlanWindows");
const refreshRestorePlan = $("refreshRestorePlan");

function invalidatePlan() {
  currentPlan = null;
  executeRestoreButton.classList.add("hidden");
  previewRestoreButton.classList.remove("hidden");
  if (!restorePlanPanel.classList.contains("hidden")) {
    restorePlanSummary.innerHTML = '<span style="color: var(--danger);">Plan is outdated. Please refresh.</span>';
    restorePlanWindows.innerHTML = "";
  }
}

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

async function previewRestore() {
  const session = buildRestoreSession();
  if (!session) return;
  const mode = restoreMode.value;
  const policy = duplicatePolicy.value;
  
  previewRestoreButton.disabled = true;
  previewRestoreButton.textContent = "Previewing...";
  
  try {
    const response = await send({ type: "WP_PREVIEW_RESTORE", session, options: { mode, duplicatePolicy: policy } });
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
}

function renderPlan(plan) {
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

if (previewRestoreButton) previewRestoreButton.addEventListener("click", previewRestore);
if (refreshRestorePlan) refreshRestorePlan.addEventListener("click", previewRestore);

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
        startedAt: new Date(currentPlan.generatedAt).toLocaleString(),
        mode: response.mode,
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

pjs = pjs.replace(/let currentPlan = null;[\s\S]*?(?=async function restoreSession)/, pjsRepl + '\n\n');
fs.writeFileSync('popup.js', pjs);

