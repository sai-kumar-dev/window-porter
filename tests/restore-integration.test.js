const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

let createdTabs = [];
let removedTabs = [];
let createdWindows = [];
let updatedTabs = [];

const chromeMock = {
  runtime: {
    onMessage: { addListener: () => {} },
    onStartup: { addListener: () => {} },
    onInstalled: { addListener: () => {} },
    getManifest: () => ({ version: "0.3.4" })
  },
  commands: {
    onCommand: { addListener: () => {} }
  },
  storage: {
    local: { get: async () => ({}), set: async () => {} }
  },
  alarms: {
    clear: async () => {},
    create: async () => {}
  },
  windows: {
    getCurrent: async () => ({ id: "win1", state: "normal", tabs: [{ id: 1, url: "about:newtab" }] }),
    getAll: async () => ([{ id: "win1", state: "normal", tabs: [{ id: 1, url: "about:newtab" }] }]),
    create: async (opts) => {
      const winId = "win_new_" + createdWindows.length;
      createdWindows.push({ ...opts, id: winId });
      return { id: winId };
    },
    update: async () => {}
  },
  tabs: {
    query: async ({ windowId }) => {
      if (windowId === "win1") return [{ id: 1, url: "about:newtab" }];
      return [];
    },
    create: async (opts) => {
      const tabId = "tab_new_" + createdTabs.length;
      createdTabs.push({ ...opts, id: tabId });
      return { id: tabId };
    },
    update: async (tabId, opts) => {
      updatedTabs.push({ id: tabId, ...opts });
    },
    remove: async (tabIds) => {
      removedTabs.push(...(Array.isArray(tabIds) ? tabIds : [tabIds]));
    }
  }
};

const sandbox = {
  chrome: chromeMock, URL: URL,
  browser: chromeMock,
  api: chromeMock,
  WP_CORE: {}, // To be populated by core.js
  importScripts: () => {},
  console: console,
  navigator: { userAgent: "Mozilla/5.0 Chrome/130.0" }
};
vm.createContext(sandbox);

const corePath = path.join(__dirname, '..', 'core.js');
const coreCode = fs.readFileSync(corePath, 'utf8');
vm.runInContext(coreCode, sandbox);

const bgPath = path.join(__dirname, '..', 'background.js');
const bgCode = fs.readFileSync(bgPath, 'utf8') + '\nglobalThis.previewRestore = previewRestore; globalThis.executeRestorePlan = executeRestorePlan;';

vm.runInContext(bgCode, sandbox);
sandbox.previewRestore = sandbox.previewRestore || sandbox.globalThis.previewRestore;
sandbox.executeRestorePlan = sandbox.executeRestorePlan || sandbox.globalThis.executeRestorePlan;


async function runTest() {
  const session = {
    windows: [
      { ordinal: 0, tabs: [{url:"https://a.com"}, {url:"https://b.com"}, {url:"https://c.com"}, {url:"https://d.com"}] },
      { ordinal: 1, tabs: [{url:"chrome://newtab/"}] }
    ]
  };

  const previewRes = await sandbox.previewRestore(session, { mode: "append-current", duplicatePolicy: "reuse" });
  assert.strictEqual(previewRes.ok, true);
  
  const plan = previewRes.plan; console.log(JSON.stringify(plan, null, 2));
  assert.strictEqual(plan.windows.length, 2);
  assert.strictEqual(plan.windows[0].targetId, "new");
  assert.strictEqual(plan.windows[1].targetId, "win1");
  
  const execRes = await sandbox.executeRestorePlan(session, plan, { mode: "append-current", duplicatePolicy: "reuse" });
  assert.strictEqual(execRes.ok, true);
  assert.strictEqual(execRes.created, 4);
  assert.strictEqual(execRes.reused, 1);
  
  assert.strictEqual(createdWindows.length, 1);
  assert.deepEqual(createdWindows[0].url, ["https://a.com", "https://b.com", "https://c.com", "https://d.com"]);
  
  assert.strictEqual(createdTabs.length, 0); // They are created via windows.create
  assert.strictEqual(removedTabs.length, 0);
  
  console.log("[PASS] 4+1 Integration Test");
  
  // Inverse test
  // Live: A B C D
  // Saved: W1 (A B C D), W2 (NEW_TAB)
  createdWindows = []; createdTabs = []; removedTabs = []; updatedTabs = [];
  sandbox.api.windows.getCurrent = async () => ({ id: "win1", state: "normal", tabs: [{id:1, url:"https://a.com"},{id:2, url:"https://b.com"},{id:3, url:"https://c.com"},{id:4, url:"https://d.com"}] });
  sandbox.api.windows.getAll = async () => ([{ id: "win1", state: "normal", tabs: [{id:1, url:"https://a.com"},{id:2, url:"https://b.com"},{id:3, url:"https://c.com"},{id:4, url:"https://d.com"}] }]);
  sandbox.api.tabs.query = async ({ windowId }) => ([{id:1, url:"https://a.com"},{id:2, url:"https://b.com"},{id:3, url:"https://c.com"},{id:4, url:"https://d.com"}]);
  
  const previewRes2 = await sandbox.previewRestore(session, { mode: "append-current", duplicatePolicy: "reuse" });
  assert.strictEqual(previewRes2.plan.windows[0].targetId, "win1");
  assert.strictEqual(previewRes2.plan.windows[1].targetId, "new");
  
  const execRes2 = await sandbox.executeRestorePlan(session, previewRes2.plan, { mode: "append-current", duplicatePolicy: "reuse" });
  assert.strictEqual(execRes2.ok, true);
  assert.strictEqual(execRes2.created, 1);
  assert.strictEqual(execRes2.reused, 4);
  
  assert.strictEqual(createdWindows.length, 1);
  assert.strictEqual(createdWindows[0].url[0], undefined); // target-native new tab
  
  console.log("[PASS] Inverse 4+1 Integration Test");
}

runTest().catch(e => {
  console.error(e);
  process.exit(1);
});
