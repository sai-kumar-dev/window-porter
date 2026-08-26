const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const corePath = path.join(__dirname, "..", "core.js");
vm.runInThisContext(fs.readFileSync(corePath, "utf8"), { filename: corePath });

// Exact regression scenario
// Saved: W1 = A B C D, W2 = NEW_TAB
// Live: Current = NEW_TAB
const savedWindows = [
  { ordinal: 0, tabs: [{url:"https://a.com"}, {url:"https://b.com"}, {url:"https://c.com"}, {url:"https://d.com"}] },
  { ordinal: 1, tabs: [{url:"chrome://newtab/"}] }
];
const liveWindows = [
  { id: "win1", focused: true, tabs: [{id: 1, url:"about:newtab"}] }
];

const plan1 = WP_CORE.buildRestorePlan(savedWindows, liveWindows, "append-current", "reuse", "win1");

assert.strictEqual(plan1.windows.length, 2);
const w1Plan = plan1.windows[0];
const w2Plan = plan1.windows[1];

assert.strictEqual(w1Plan.targetId, "new");
assert.strictEqual(w2Plan.targetId, "win1");
assert.strictEqual(w1Plan.created, 4);
assert.strictEqual(w2Plan.reused, 1);
assert.strictEqual(w2Plan.created, 0);

// Order of saved windows
const savedWindowsOrder = [
  { ordinal: 0, tabs: [{url:"https://g.com"}, {url:"https://h.com"}] },
  { ordinal: 1, tabs: [{url:"https://a.com"}, {url:"https://b.com"}, {url:"https://c.com"}] }
];
const liveWindowsOrder = [
  { id: "win1", focused: true, tabs: [{id:1, url:"https://a.com"}, {id:2, url:"https://b.com"}, {id:3, url:"https://c.com"}] }
];
const planOrder = WP_CORE.buildRestorePlan(savedWindowsOrder, liveWindowsOrder, "append-current", "reuse", "win1");
assert.strictEqual(planOrder.windows[0].targetId, "new");
assert.strictEqual(planOrder.windows[1].targetId, "win1");

// Multi live windows
const savedWindowsMulti = [
  { ordinal: 0, tabs: [{url:"https://a.com"}, {url:"https://b.com"}, {url:"https://c.com"}] },
  { ordinal: 1, tabs: [{url:"https://x.com"}, {url:"https://y.com"}] }
];
const liveWindowsMulti = [
  { id: "l1", focused: true, tabs: [{id:1, url:"https://x.com"}, {id:2, url:"https://y.com"}] },
  { id: "l2", focused: false, tabs: [{id:3, url:"https://a.com"}, {id:4, url:"https://b.com"}] }
];
const planMulti = WP_CORE.buildRestorePlan(savedWindowsMulti, liveWindowsMulti, "append-current", "reuse", "l1");
assert.strictEqual(planMulti.windows[0].targetId, "new");
assert.strictEqual(planMulti.windows[1].targetId, "l1");

// No confident match
const savedWindowsNoMatch = [
  { ordinal: 0, tabs: [{url:"https://a.com"}, {url:"https://b.com"}, {url:"https://c.com"}] },
  { ordinal: 1, tabs: [{url:"https://d.com"}, {url:"https://e.com"}] }
];
const liveWindowsNoMatch = [
  { id: "win1", focused: true, tabs: [{id:1, url:"https://x.com"}, {id:2, url:"https://y.com"}, {id:3, url:"https://z.com"}] }
];
const planNoMatch = WP_CORE.buildRestorePlan(savedWindowsNoMatch, liveWindowsNoMatch, "append-current", "reuse", "win1");
assert.strictEqual(planNoMatch.windows[0].targetId, "new");
assert.strictEqual(planNoMatch.windows[0].lowConfidence, true);

// Ambiguous
const savedWindowsAmbiguous = [
  { ordinal: 0, tabs: [{url:"https://a.com"}, {url:"https://b.com"}] },
  { ordinal: 1, tabs: [{url:"https://a.com"}, {url:"https://c.com"}] }
];
const liveWindowsAmbiguous = [
  { id: "win1", focused: true, tabs: [{id:1, url:"https://a.com"}] }
];
const planAmbiguous = WP_CORE.buildRestorePlan(savedWindowsAmbiguous, liveWindowsAmbiguous, "append-current", "reuse", "win1");
assert.strictEqual(planAmbiguous.windows[0].ambiguous, true);
assert.strictEqual(planAmbiguous.windows[1].ambiguous, true);

// Duplicate policies
const savedWindowsDup = [{ ordinal: 0, tabs: [{url:"https://a.com"}, {url:"https://b.com"}] }];
const liveWindowsDup = [{ id: "win1", focused: true, tabs: [{id:1, url:"https://a.com"}] }];

const planCreateAll = WP_CORE.buildRestorePlan(savedWindowsDup, liveWindowsDup, "append-current", "create-all", "win1");
assert.strictEqual(planCreateAll.windows[0].created, 2);
assert.strictEqual(planCreateAll.windows[0].reused, 0);
assert.strictEqual(planCreateAll.windows[0].skipped, 0);

const planSkip = WP_CORE.buildRestorePlan(savedWindowsDup, liveWindowsDup, "append-current", "skip", "win1");
assert.strictEqual(planSkip.windows[0].created, 1);
assert.strictEqual(planSkip.windows[0].reused, 0);
assert.strictEqual(planSkip.windows[0].skipped, 1);

const planReuse = WP_CORE.buildRestorePlan(savedWindowsDup, liveWindowsDup, "append-current", "reuse", "win1");
assert.strictEqual(planReuse.windows[0].created, 1);
assert.strictEqual(planReuse.windows[0].reused, 1);
assert.strictEqual(planReuse.windows[0].skipped, 0);

// Duplicate multiplicity
const savedWindowsMult = [{ ordinal: 0, tabs: [{url:"https://a.com"}, {url:"https://a.com"}, {url:"https://b.com"}] }];
const liveWindowsMult = [{ id: "win1", focused: true, tabs: [{id:1, url:"https://a.com"}, {id:2, url:"https://b.com"}] }];
const planMult = WP_CORE.buildRestorePlan(savedWindowsMult, liveWindowsMult, "append-current", "reuse", "win1");
assert.strictEqual(planMult.windows[0].created, 1);
assert.strictEqual(planMult.windows[0].reused, 2);

console.log("Window Porter planner tests: PASS");
