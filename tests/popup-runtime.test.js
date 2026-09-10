const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

function run() {
  const popupJsCode = fs.readFileSync(path.join(__dirname, '..', 'popup.js'), 'utf8');
  const popupHtml = fs.readFileSync(path.join(__dirname, '..', 'popup.html'), 'utf8');

  // Parse IDs from HTML to populate mock DOM
  const idRegex = /\bid="([^"]+)"/g;
  let match;
  const mockElements = {};
  
  while ((match = idRegex.exec(popupHtml)) !== null) {
    const id = match[1];
    mockElements[id] = {
      id,
      checked: false,
      value: "",
      disabled: false,
      textContent: "",
      innerHTML: "",
      classList: {
        add: () => {},
        remove: () => {},
        contains: () => false
      },
      addEventListener: function(evt, cb) {
         if (!this.listeners) this.listeners = {};
         if (!this.listeners[evt]) this.listeners[evt] = [];
         this.listeners[evt].push(cb);
      },
      querySelectorAll: () => [],
      options: [ {value: "reuse"}, {value: "skip"}, {value: "create-all"} ]
    };
  }

  const sandbox = {
    document: {
      querySelector: (sel) => {
         if (sel === 'input[name="restoreMode"]:checked') {
            return { value: 'new-window' };
         }
         return null;
      },
      getElementById: (id) => mockElements[id] || null,
      querySelectorAll: (sel) => {
        if (sel === 'input[name="restoreMode"]') {
           return [
             Object.assign({ value: "new-window" }, mockElements["restoreMode-new"] || { addEventListener: () => {} }),
             Object.assign({ value: "append-current" }, mockElements["restoreMode-append"] || { addEventListener: () => {} }),
             Object.assign({ value: "replace-current" }, mockElements["restoreMode-replace"] || { addEventListener: () => {} })
           ];
        }
        return [];
      }
    },
    $: (id) => mockElements[id] || null,
    selectedValue: () => "new-window",
    console: { log: console.log, error: console.error },
   setStatus: (msg, type) => console.log("SET STATUS CALLED:", msg, type),
    chrome: { runtime: { sendMessage: (msg) => {
       sandbox.lastMessage = msg;
       if (msg.type === "WP_PREVIEW_RESTORE") {
         return Promise.resolve({ ok: true, plan: { mode: "new-window", duplicatePolicy: "reuse", windows: [] } });
       } else if (msg.type === "WP_EXECUTE_PLAN") {
         return Promise.resolve({ ok: true, report: { createdTabs: 1 } });
       } else {
         return Promise.resolve({ ok: true });
       }
     } } },
    send: async (msg) => {
      sandbox.lastMessage = msg;
      if (msg.type === "WP_PREVIEW_RESTORE") {
        return { ok: true, plan: { mode: "new-window", duplicatePolicy: "reuse", windows: [] } };
      }
      if (msg.type === "WP_EXECUTE_PLAN") {
        return { ok: true, report: { createdTabs: 1 } };
      }
      return { ok: true };
    },
    window: { addEventListener: () => {} },
    setTimeout: setTimeout,
    setInterval: setInterval,
    clearTimeout: clearTimeout,
    clearInterval: clearInterval,
    File: class {},
    FileReader: class {},
    Blob: class {},
    URL: { createObjectURL: () => "", revokeObjectURL: () => {} }
  };
  
  // Provide mock for missing elements that popup might expect unconditionally
  // The popup expects to find elements like validateBtn, duplicatePolicy, etc.
  for (const id of ["statusMsg", "validateBtn", "duplicatePolicy", "restoreMode", "safetyEnabled", "safetyInterval", "safetyKeep", "snapshotNow", "latestSafety", "restoreLatest", "exportReport", "reportPanel", "reportSummary", "reportWarnings", "previewRestoreButton", "executeRestoreButton", "restorePlanPanel", "restorePlanSummary", "restorePlanWindows", "refreshRestorePlan"]) {
      if (!mockElements[id]) mockElements[id] = { id, addEventListener: () => {}, classList: { add:()=>{}, remove:()=>{}, contains:()=>false }, options: [] };
  }

  vm.createContext(sandbox);

  // Evaluate the code
  vm.runInContext(popupJsCode, sandbox);
   // Setup state properly
   mockElements['restoreSelectionToggle'].checked = false;
   vm.runInContext('importedSession = { windows: [{ tabs: [{}] }] };', sandbox);
    
  
  // Test 1: preview click
  assert.ok(mockElements["previewRestoreButton"].listeners, "Preview button should have listeners");
  assert.ok(mockElements["previewRestoreButton"].listeners["click"].length > 0, "Preview button should have click listener");
  
  const previewCb = mockElements["previewRestoreButton"].listeners["click"][0];
  
  // mock buildRestoreSession
  sandbox.buildRestoreSession = sandbox.sessionForCurrentRestoreSelection; // if any
  if (!sandbox.sessionForCurrentRestoreSelection) {
     // Inject mock into sandbox using evaluated setter
   vm.runInContext('importedSession = { windows: [{ tabs: [{}] }] };', sandbox);
   // Mock importedSession variable if it exists
   
   sandbox.validation = { counts: { tabs: 1, windows: 1 } };
  }

  // trigger preview
  previewCb().then(() => {
    console.log("Status Message:", mockElements["statusMsg"] ? mockElements["statusMsg"].textContent : "NOT FOUND");
    assert.strictEqual(sandbox.lastMessage.type, "WP_PREVIEW_RESTORE");
    
    // trigger execute
    const executeCb = mockElements["executeRestoreButton"].listeners["click"][0];
    console.log("Current Plan:", vm.runInContext('currentPlan', sandbox));
   return executeCb();
  }).then(() => {
    if (mockElements["statusMsg"] && mockElements["statusMsg"].classList.contains("error")) {
       console.log("Popup Error:", mockElements["statusMsg"].textContent);
    }
    assert.strictEqual(sandbox.lastMessage.type, "WP_EXECUTE_PLAN");
    console.log("[PASS] popup-runtime test");
  }).catch(e => {
    console.error(e);
    process.exit(1);
  });
}

run();
