const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

// Mock Chrome API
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
  }
};

const sandbox = {
  chrome: chromeMock,
  browser: chromeMock,
  api: chromeMock,
  WP_CORE: {
    FORMAT: "windowporter",
    FORMAT_VERSION: 1
  },
  importScripts: () => {},
  console: console,
  navigator: { userAgent: "Mozilla/5.0 Chrome/130.0" }
};
vm.createContext(sandbox);

const bgPath = path.join(__dirname, '..', 'background.js');
const bgCode = fs.readFileSync(bgPath, 'utf8');

try {
  vm.runInContext(bgCode, sandbox);
  console.log("[PASS] background.js parses and initializes with mocks");
} catch (e) {
  console.error("Failed to load background.js:", e);
  process.exit(1);
}
