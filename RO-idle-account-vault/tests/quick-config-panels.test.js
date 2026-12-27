const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const M = require("../quick-config-model.js");

test("expanded profile macro renders step choices using the panel item catalog", () => {
  const sandbox = { QuickConfigModel: M };
  vm.runInNewContext(fs.readFileSync(require.resolve("../quick-config-panels.js"), "utf8"), sandbox);
  const choices = [];
  const el = () => ({ append() {}, replaceChildren() {}, addEventListener() {} });
  const panels = sandbox.QuickConfigPanels.buildMacrosAndProfilesTab({
    el, makeCheckboxRow: el, makeNumInput: el,
    makeSelect(options) { choices.push(...options); return el(); },
    catalogs: { itemById: new Map([[601, { name: "Fly Wing" }]]) },
    qstate: {
      draft: M.ensureDraftShape({ macros: [{ name: "handoff", steps: [{ do: "profile", name: "02" }] }] }),
      snapshot: { profiles: [{ name: "02" }] },
      openDetails: { macro_0: true },
    },
  });
  assert.equal(panels.length, 3);
  assert.ok(choices.some(([id, label]) => id === "fly" && label === "Fly Wing"));
  assert.ok(choices.some(([id, label]) => id === "butterfly" && label === M.MACRO_STEP_DEFS.find(s => s.do === id).label));
});
