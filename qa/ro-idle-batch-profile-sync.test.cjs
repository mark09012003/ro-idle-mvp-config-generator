"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const readProjectFile = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const {
  applyBulkLootAction,
  upsertMonsterRule,
  ensureSingleMapOverride,
  getDropsForMaps,
  applyRotationLootPriority,
  compareVersions,
  SECTION_DEFS,
  FULL_CONFIG_SCHEMA,
  fullConfigDefault,
  appendFullConfigListItem,
  removeFullConfigListItem,
  moveFullConfigListItem,
  resolveConfigTarget,
  mergeConfigChanges,
  buildFullConfigSaveCommands,
} = require("../userscripts/ro-idle-batch-profile-sync.user.js");

test("存倉與賣出互斥", () => {
  const cfg = { autoStorage: { enabled: true, items: [1] }, autoSell: [2, 3] };
  applyBulkLootAction(cfg, [2], "storage");
  assert.deepEqual(cfg.autoStorage.items, [1, 2]);
  assert.deepEqual(cfg.autoSell, [3]);
  applyBulkLootAction(cfg, [1], "sell");
  assert.deepEqual(cfg.autoStorage.items, [2]);
  assert.deepEqual(cfg.autoSell, [3, 1]);
});

test("單圖設定會從共用地圖覆寫安全拆分", () => {
  const cfg = { mapOverrides: [{ maps: ["a", "b"], lootFilter: { mode: "except", items: [9] } }] };
  applyBulkLootAction(cfg, [10], "priority", "a");
  assert.deepEqual(cfg.mapOverrides[0].maps, ["b"]);
  assert.deepEqual(cfg.mapOverrides[1].maps, ["a"]);
  assert.deepEqual(cfg.mapOverrides[1].lootPriority.items, [10]);
  assert.equal(cfg.mapOverrides[0].lootPriority, undefined);
});

test("達到 12 組單圖覆寫上限時保留既有設定並提示", () => {
  const cfg = { mapOverrides: Array.from({ length: 12 }, (_, i) => ({ maps: [`m${i}`], lootFilter: { mode: "except", items: [i + 1] } })) };
  const before = JSON.stringify(cfg);
  assert.throws(() => ensureSingleMapOverride(cfg, "new-map"), /12 組上限/);
  assert.equal(JSON.stringify(cfg), before);
});

test("不撿會移除必撿與優先撿，清除後移除空覆寫", () => {
  const cfg = {};
  applyBulkLootAction(cfg, [100], "rarePickup", "map1");
  applyBulkLootAction(cfg, [100], "priority", "map1");
  applyBulkLootAction(cfg, [100], "skip", "map1");
  const ov = cfg.mapOverrides[0];
  assert.deepEqual(ov.rarePickup, []);
  assert.deepEqual(ov.lootPriority.items, []);
  assert.deepEqual(ov.lootFilter.items, [100]);
  applyBulkLootAction(cfg, [100], "clear", "map1");
  assert.equal(cfg.mapOverrides, undefined);
});

test("怪物控制可新增、更新與清除單圖規則", () => {
  const cfg = {};
  upsertMonsterRule(cfg, 1001, { action: "priority", escape: "sight", weight: 2 }, "map1");
  assert.deepEqual(cfg.mapOverrides[0].monsterRules[0], { monsterId: 1001, action: "priority", escape: "sight", weight: 2 });
  upsertMonsterRule(cfg, 1001, { action: "defend", escape: "" }, "map1");
  assert.deepEqual(cfg.mapOverrides[0].monsterRules[0], { monsterId: 1001, action: "defend", weight: 2 });
  upsertMonsterRule(cfg, 1001, null, "map1");
  assert.equal(cfg.mapOverrides, undefined);
});

test("巡迴地圖掉落物會跨圖合併並去重", () => {
  const catalog = {
    mapsById: new Map([
      ["a", { id: "a", name: "地圖 A", monsterIds: [1] }],
      ["b", { id: "b", name: "地圖 B", monsterIds: [2] }],
    ]),
    monstersById: new Map([
      [1, { name: "怪 A", drops: [[100, 500, 0], [200, 10, 1]] }],
      [2, { name: "怪 B", drops: [[100, 800, 0], [300, 20, 0]] }],
    ]),
    itemsById: new Map([
      [100, { id: 100, name: "共同掉落" }],
      [200, { id: 200, name: "卡片" }],
      [300, { id: 300, name: "其他" }],
    ]),
  };
  const drops = getDropsForMaps(catalog, ["a", "b", "a"]);
  assert.equal(drops.length, 3);
  const shared = drops.find((item) => item.id === 100);
  assert.equal(shared.maxRate, 800);
  assert.deepEqual(shared.sources, ["地圖 A／怪 A", "地圖 B／怪 B"]);
});

test("巡迴地圖會逐圖建立 mapOverrides 優先撿取", () => {
  const catalog = {
    mapsById: new Map([
      ["a", { id: "a", name: "地圖 A", monsterIds: [1] }],
      ["b", { id: "b", name: "地圖 B", monsterIds: [2] }],
    ]),
    monstersById: new Map([
      [1, { name: "怪 A", drops: [[100, 500, 0], [200, 10, 1]] }],
      [2, { name: "怪 B", drops: [[100, 800, 0], [300, 20, 0]] }],
    ]),
    itemsById: new Map([
      [100, { id: 100, name: "共同掉落" }],
      [200, { id: 200, name: "卡片" }],
      [300, { id: 300, name: "其他" }],
    ]),
  };
  const original = { mapRotation: { enabled: true, maps: [{ mapId: "a" }, { mapId: "b" }] } };
  const result = applyRotationLootPriority(original, catalog, ["a", "b"]);
  assert.equal(original.mapOverrides, undefined);
  assert.deepEqual(result.config.mapOverrides, [
    { maps: ["a"], lootPriority: { items: [100, 200] }, rarePickup: [200] },
    { maps: ["b"], lootPriority: { items: [100, 300] } },
  ]);
  assert.equal(result.rareDrops, 1);
});

test("精簡掉落目錄中的怪物掉落都有道具資料", () => {
  const html = readProjectFile("index.html");
  const extract = (id) => JSON.parse(
    html.match(new RegExp(`<script id="${id}" type="application/json">([\\s\\S]*?)</script>`))[1]
  );
  const sourceItems = extract("item-catalog");
  const catalog = JSON.parse(readProjectFile("userscripts/ro-drop-catalog.json"));
  for (const [monsterId, monster] of Object.entries(catalog.monsters)) {
    const missing = (monster[7] || []).map((drop) => drop[0]).filter((id) => !catalog.items[id]);
    assert.deepEqual(missing, [], `怪物 ${monsterId} 的掉落缺少道具資料`);
  }
  assert.deepEqual(sourceItems.map((item) => item[0]).filter((id) => !catalog.items[id]), []);
});

test("地圖掉落包含定時重生怪物", () => {
  const catalog = JSON.parse(readProjectFile("userscripts/ro-drop-catalog.json"));
  const map = catalog.maps.find((row) => row[0] === "odin_tem02");
  assert.deepEqual(map[2], [1753, 1752, 1762, 1761, 1693, 1754, 1755, 1765, 1079]);
  const uniqueDrops = new Set(map[2].flatMap((id) => (catalog.monsters[id]?.[7] || []).map((drop) => drop[0])));
  assert.equal(uniqueDrops.size, 34);
});

test("怪物控制保留捲動位置並以 radio 設定逃跑", () => {
  const source = readProjectFile("userscripts/ro-idle-batch-profile-sync.user.js");
  assert.match(source, /querySelectorAll\("\.rbs-body, \.rbs-scroll, \.rbs-table-scroll"\)/);
  assert.match(source, /type: "radio",\s*name: `rbs-escape-/);
  assert.doesNotMatch(source, /\["sight", "見面逃"\][\s\S]{0,250}createEl\("option"/);
});

test("捲動位置會在瀏覽器完成排版後再次還原", () => {
  const source = readProjectFile("userscripts/ro-idle-batch-profile-sync.user.js");
  assert.match(source, /requestAnimationFrame\(\(\) => \{\s*restoreScroll\(\);\s*requestAnimationFrame\(restoreScroll\)/);
  assert.match(source, /restoreToken !== scrollRestoreToken/);
});

test("版本比較能判斷較新、相同與較舊版本", () => {
  assert.equal(typeof compareVersions, "function");
  assert.ok(compareVersions("4.1.7", "4.1.6") > 0);
  assert.equal(compareVersions("4.1.7", "4.1.7"), 0);
  assert.ok(compareVersions("4.1.6", "4.1.7") < 0);
  assert.ok(compareVersions("4.2.0", "4.1.9") > 0);
  assert.equal(compareVersions("4.1", "4.1.0"), 0);
  assert.ok(compareVersions("4.1.10", "4.1.9") > 0);
});

test("每次進入遊戲都會立即檢查已發布腳本版本", () => {
  const source = readProjectFile("userscripts/ro-idle-batch-profile-sync.user.js");
  assert.match(source, /\/\/ @match\s+https:\/\/ro-idle\.app\/\*/);
  assert.match(source, /function mount\(\) \{\s*checkForScriptUpdate\(\);/);
  assert.match(source, /https:\/\/mark09012003\.github\.io\/ro-idle-mvp-config-generator\/userscripts\/ro-idle-batch-profile-sync\.user\.js/);
  assert.match(source, /\$\{SCRIPT_UPDATE_URL\}\?check=\$\{Date\.now\(\)\}/);
  assert.match(source, /GM_info\?\.script\?\.version/);
  assert.match(source, /const SCRIPT_VERSION = "4\.3\.0";/);
  assert.match(source, /\/\/ @version\s+4\.3\.0/);
  assert.match(source, /if \(document\.body\) mount\(\);/);
});

test("只有遠端版本較新時才顯示更新提示", () => {
  const source = readProjectFile("userscripts/ro-idle-batch-profile-sync.user.js");
  assert.match(source, /if \(latestVersion && compareVersions\(latestVersion, currentVersion\) > 0\) \{\s*showUpdateNotice\(currentVersion, latestVersion\);/);
  assert.match(source, /catch \{\s*\/\/ Update checks must never block or disturb the game\./);
  assert.match(source, /if \(document\.getElementById\(UPDATE_NOTICE_ID\)\) return;/);
  assert.match(source, /if \(updateCheckStarted\) return;/);
});

test("更新提示使用原生樣式並提供立即更新與稍後按鈕", () => {
  const source = readProjectFile("userscripts/ro-idle-batch-profile-sync.user.js");
  assert.match(source, /id: UPDATE_NOTICE_ID, class: "xp-window"/);
  assert.match(source, /class: "xp-btn primary"/);
  assert.match(source, /\["立即更新"\]/);
  assert.match(source, /\["稍後"\]/);
  assert.match(source, /有新版 \$\{latestVersion\}（目前 \$\{currentVersion\}）/);
  assert.match(source, /window\.open\(SCRIPT_UPDATE_URL, "_blank"\)/);
  assert.match(source, /onClick: \(\) => notice\.remove\(\)/);
  assert.doesNotMatch(source, /已自動安裝|已完成更新/);
});

test("完整設定可切換至所選已存配置內容", () => {
  const snapshot = {
    config: { lockMap: "current" },
    profiles: [{ name: "02", config: { lockMap: "saved", custom: { keep: true } } }],
  };
  const selected = resolveConfigTarget(snapshot, "profile:02");
  assert.equal(selected.isCurrent, false);
  assert.equal(selected.profileName, "02");
  assert.deepEqual(selected.config, { lockMap: "saved", custom: { keep: true } });
  assert.notEqual(selected.config, snapshot.profiles[0].config);
});

test("儲存非目前配置只送出 profileSave、不呼叫配置切換", () => {
  const snapshot = {
    config: { hpPotion: { enabled: false } },
    activeProfile: "01",
    profiles: [{ name: "02", config: { hpPotion: { enabled: false } } }],
  };
  const commands = buildFullConfigSaveCommands(
    snapshot,
    "profile:02",
    snapshot.profiles[0].config,
    { hpPotion: { enabled: true } }
  );
  assert.deepEqual(commands.map((command) => command.type), ["profileSave"]);
  assert.equal(commands[0].name, "02");
  assert.equal(commands.some((command) => command.type === "profileApply"), false);
});

test("儲存目前啟用的已存配置時同步更新目前角色", () => {
  const snapshot = {
    config: { lockMap: "old" },
    activeProfile: "01",
    profiles: [{ name: "01", config: { lockMap: "old" } }],
  };
  const commands = buildFullConfigSaveCommands(
    snapshot,
    "profile:01",
    snapshot.profiles[0].config,
    { lockMap: "new" }
  );
  assert.deepEqual(commands.map((command) => command.type), ["profileSave", "updateConfig"]);
  assert.equal(commands[0].name, "01");
  assert.deepEqual(commands[0].config, commands[1].config);
});

test("合併完整設定只套用修改路徑並保留未編輯欄位", () => {
  const merged = mergeConfigChanges(
    { hpPotion: { enabled: false, items: [501], cond: { hpBelow: 40 } }, unknown: { a: 1 } },
    { hpPotion: { enabled: true, items: [501], cond: { hpBelow: 40 } }, unknown: { a: 1 } },
    { hpPotion: { enabled: false, items: [777], cond: { hpBelow: 40, extra: true } }, unknown: { a: 2 }, concurrent: "kept" }
  );
  assert.deepEqual(merged, {
    hpPotion: { enabled: true, items: [777], cond: { hpBelow: 40, extra: true } },
    unknown: { a: 2 },
    concurrent: "kept",
  });
});

test("完整設定欄位涵蓋 ro-idle.app 前端已知的全部設定鍵", () => {
  const expected = [
    "skills", "duel", "hpPotion", "spPotion", "buffPotion", "cureItems", "recovery", "sit",
    "escape", "siegeThreshold", "autoReturnAfterWing", "lockMap", "mapRotation", "mapOverrides",
    "targets", "monsterRules", "lureCount", "equipRules", "autoLoot", "lootFilter", "lootPriority",
    "rarePickup", "autoStorage", "restock", "townBuy", "autoSell", "supplyWeightPercent", "autoRepair",
    "autoBuy", "autoIdentify", "macros", "partyAssist", "partyAssistNames", "partyAssistSkipEscape",
    "partySupport", "homun", "pet", "profileSwitch", "combat", "autoBerserk", "stopAtLv", "deathLimit",
    "stopOnNoIncome", "stopOnOverweight", "autoResumeAfterDeath", "statsAddAuto",
  ].sort();
  const actual = [...new Set(SECTION_DEFS.flatMap((section) =>
    section.children?.flatMap((child) => child.keys) || section.keys || []
  ))].sort();
  assert.deepEqual(actual, expected);
});

test("已知物件與清單使用欄位表單，不要求以 JSON 編輯", () => {
  for (const key of [
    "hpPotion", "restock", "townBuy", "skills", "escape", "mapRotation", "mapOverrides",
    "targets", "monsterRules", "equipRules", "macros", "partyAssist", "pet", "homun",
    "statsAddAuto", "stopOnNoIncome",
  ]) {
    assert.ok(FULL_CONFIG_SCHEMA[key], `${key} 應有已知欄位 schema`);
  }
  assert.equal(FULL_CONFIG_SCHEMA.hpPotion.type, "object");
  assert.equal(FULL_CONFIG_SCHEMA.duel.type, "object");
  assert.equal(FULL_CONFIG_SCHEMA.duel.fields.skills.type, "array");
  assert.equal(FULL_CONFIG_SCHEMA.mapRotation.fields.maps.type, "array");
  assert.equal(FULL_CONFIG_SCHEMA.mapOverrides.type, "array");
  assert.equal(FULL_CONFIG_SCHEMA.statsAddAuto.type, "object");
  const source = readProjectFile("userscripts/ro-idle-batch-profile-sync.user.js");
  assert.match(source, /function renderFullConfigSchemaNode/);
  assert.match(source, /schema\.type === "object"/);
  assert.match(source, /schema\.type === "array"/);
  assert.match(source, /function renderFullConfigAdvancedField/);
  assert.doesNotMatch(source, /function renderFullConfigField\(/);
  assert.match(source, /進階：未知設定欄位/);
});

test("完整設定表單的清單新增與刪除保留其餘資料", () => {
  const schema = FULL_CONFIG_SCHEMA.mapRotation.fields.maps.item;
  const first = fullConfigDefault(schema);
  const added = appendFullConfigListItem([first], schema);
  assert.equal(added.length, 2);
  assert.deepEqual(added[1], first);
  assert.deepEqual(removeFullConfigListItem(added, 0), [first]);
  assert.deepEqual(removeFullConfigListItem(added, 99), added);
  assert.deepEqual(moveFullConfigListItem(["first", "second"], 0, 1), ["second", "first"]);
  assert.deepEqual(moveFullConfigListItem(["first", "second"], 0, -1), ["first", "second"]);
});

test("助手直接開啟完整設定，三項快捷操作在編輯器內展開", async () => {
  const editor = createProfileEditorFixture();
  await editor.load();
  const modal = editor.render();
  const nodes = flattenNodes(modal);
  assert.equal(nodes.some((node) => node.role === "tab" || node.role === "tablist"), false);
  assert.ok(nodes.some((node) => node.children[0] === "儲存目前角色設定"));
  assert.ok(nodes.some((node) => node.children[0] === "配置清單"));
  const labels = ["掉落物強化管理", "怪物控制強化", "配置區塊批次套用"];
  for (const label of labels) {
    const findShortcut = (root) => flattenNodes(root).find((node) =>
      node.children[0] === label && node["aria-expanded"] !== undefined
    );
    assert.equal(findShortcut(editor.render())["aria-expanded"], "false");
    findShortcut(editor.render()).click();
    const expanded = editor.render();
    assert.equal(findShortcut(expanded)["aria-expanded"], "true");
    assert.ok(flattenNodes(expanded).some((node) => node["aria-label"] === label));
    assert.ok(flattenNodes(expanded).some((node) => node.children[0] === "配置清單"));
    findShortcut(expanded).click();
    assert.equal(findShortcut(editor.render())["aria-expanded"], "false");
  }
});

test("主介面表單可新增及刪除清單列", async () => {
  const editor = createProfileEditorFixture();
  await editor.load();
  editor.setFullConfigDraftPath("mapRotation", [], { maps: [{ mapId: "existing", extension: true }] });
  const list = () => flattenNodes(editor.render()).find((node) =>
    node.className?.includes("rbs-config-array")
  );
  flattenNodes(list()).find((node) => node.children[0] === "＋ 新增一列").click();
  assert.equal(editor.state.fullConfigDraft.mapRotation.maps.length, 2);
  flattenNodes(list()).filter((node) => node["aria-label"]?.startsWith("刪除")).at(-1).click();
  assert.equal(editor.state.fullConfigDraft.mapRotation.maps.length, 1);
  assert.equal(editor.state.fullConfigDraft.mapRotation.maps[0].extension, true);
});

test("批次快捷操作會把選取區塊寫入勾選的配置", async () => {
  const editor = createProfileEditorFixture();
  await editor.load();
  editor.state.keepBackup = false;
  editor.state.selectedLeaves.add("map.location");
  editor.state.selectedProfiles.add("01");
  const findButton = (label) => flattenNodes(editor.render()).find((node) => node.children[0] === label);
  findButton("配置區塊批次套用").click();
  await findButton("套用到已選配置（1 份）").click();
  assert.deepEqual(editor.commands, [{ type: "profileSave", name: "01", config: { lockMap: "live" } }]);
});

test("從主介面儲存未啟用及已啟用配置時使用正確指令", async () => {
  const editor = createProfileEditorFixture();
  await editor.load();
  const save = (name) => flattenNodes(editor.render()).find((node) => node.children[0] === `儲存配置 ${name}`).click();

  editor.button("01").click();
  editor.setFullConfigDraftPath("lockMap", [], "saved-map");
  await save("01");
  assert.deepEqual(editor.commands.map(({ type }) => type), ["profileSave"]);

  editor.button("03（已啟用）").click();
  editor.setFullConfigDraftPath("lockMap", [], "active-map");
  await save("03");
  assert.deepEqual(editor.commands.map(({ type }) => type), ["profileSave", "profileSave", "updateConfig"]);
  assert.equal(editor.commands[2].config.liveOnly, true);
});

function flattenNodes(root) {
  if (!root || typeof root !== "object") return [];
  return [root, ...root.children.flatMap(flattenNodes)];
}

function createProfileEditorFixture() {
  const commands = [];
  const alerts = [];
  const server = {
    character: { name: "測試角色" },
    config: { lockMap: "live", liveOnly: true },
    profiles: [
      { name: "備用", config: { lockMap: "backup" } },
      { name: "03", config: { lockMap: "third" } },
      { name: "01", config: { lockMap: "first" } },
    ],
    activeProfile: "03",
  };
  const source = readProjectFile("userscripts/ro-idle-batch-profile-sync.user.js");
  const fixtureBackdrop = { querySelector: () => null, querySelectorAll: () => [], replaceChildren(root) { this.root = root; } };
  const editor = require("node:vm").runInNewContext(source.replace(
    /  if \(document\.body\) mount\(\);\s+else window\.addEventListener[^\n]+/,
    '  backdropEl = fixtureBackdrop; return { state, renderModal, renderFullConfigEditor, fetchCharacterSnapshot, loadFullConfigTarget, setFullConfigDraftPath };'
  ), {
    fixtureBackdrop,
    requestAnimationFrame() {},
    document: {
      querySelectorAll: () => [],
      createElement: (tag) => ({
        children: [],
        querySelectorAll: () => [],
        append(child) { this.children.push(child); },
        get list() { return tag === "input" ? this.listId : undefined; },
        setAttribute(name, value) { this[name === "list" ? "listId" : name] = value; },
        addEventListener(name, handler) { this[name] = handler; },
      }),
      createTextNode: (text) => text,
    },
    window: { alert: (message) => alerts.push(message), confirm: () => true },
    fetch: async (_url, options) => {
      if (options.method !== "POST") {
        return { ok: true, json: async () => ({ snapshot: structuredClone(server) }) };
      }
      const { command } = JSON.parse(options.body);
      commands.push(command);
      const { type, name, config } = command;
      if (type === "profileSave") {
        server.profiles = [...server.profiles.filter((profile) => profile.name !== name), { name, config }];
      }
      if (type === "updateConfig") server.config = config;
      if (type === "profileApply") {
        server.activeProfile = name;
        server.config = server.profiles.find((profile) => profile.name === name).config;
      }
      if (type === "profileDelete") {
        server.profiles = server.profiles.filter((profile) => profile.name !== name);
        if (server.activeProfile === name) server.activeProfile = null;
      }
      return { ok: true, text: async () => "" };
    },
  });
  const sidebar = () => editor.renderFullConfigEditor().children[0];
  const targets = () => sidebar().children[1].children;
  const button = (label) => [...targets(), ...sidebar().children[2].children]
    .find((node) => node.children[0] === label);
  return {
    ...editor, commands, alerts, targets, button,
    render() {
      editor.state.open = true;
      editor.renderModal();
      return fixtureBackdrop.root;
    },
    async load() {
      editor.state.charId = "fixture";
      editor.state.snapshot = await editor.fetchCharacterSnapshot("fixture");
      editor.loadFullConfigTarget("current");
    },
  };
}

test("配置清單排序，點選只切換編輯目標，啟用只送 profileApply", async () => {
  const editor = createProfileEditorFixture();
  await editor.load();
  assert.deepEqual(Array.from(editor.targets(), (node) => node.children[0]), [
    "目前角色設定", "01", "03（已啟用）", "備用",
  ]);
  editor.button("01").click();
  assert.equal(editor.state.fullConfigDraft.lockMap, "first");
  assert.equal(editor.button("01")["aria-pressed"], "true");
  assert.equal(editor.state.snapshot.activeProfile, "03");
  assert.deepEqual(editor.commands, []);

  await editor.button("啟用").click();
  assert.deepEqual(editor.commands, [{ type: "profileApply", name: "01" }]);
  assert.equal(editor.state.snapshot.config.lockMap, "first");
  assert.equal(editor.button("01（已啟用）")["aria-pressed"], "true");
});

test("新增使用第一個空號，以草稿儲存並選取新配置", async () => {
  const editor = createProfileEditorFixture();
  await editor.load();
  editor.button("01").click();
  editor.setFullConfigDraftPath("lockMap", [], "draft");
  await editor.button("新增").click();
  assert.deepEqual(editor.commands, [{ type: "profileSave", name: "02", config: { lockMap: "draft" } }]);
  assert.equal(editor.button("02")["aria-pressed"], "true");
  assert.equal(editor.state.fullConfigDraft.lockMap, "draft");
  assert.equal(editor.state.snapshot.activeProfile, "03");
});

test("刪除只送所選配置名稱，刪除啟用配置後顯示目前角色狀態", async () => {
  const editor = createProfileEditorFixture();
  await editor.load();
  assert.ok(editor.button("刪除").disabled);
  await editor.button("刪除").click();
  assert.deepEqual(editor.commands, []);
  editor.button("03（已啟用）").click();
  await editor.button("刪除").click();
  assert.deepEqual(editor.commands, [{ type: "profileDelete", name: "03" }]);
  assert.equal(editor.button("03（已啟用）"), undefined);
  assert.equal(editor.button("目前角色設定（自訂）")["aria-pressed"], "true");
  assert.match(editor.state.statusText, /已刪除.*目前角色使用自訂設定/);
});

test("未儲存修改和無效輸入都會保留草稿並阻止切換", async () => {
  const editor = createProfileEditorFixture();
  await editor.load();
  editor.button("01").click();
  editor.setFullConfigDraftPath("lockMap", [], "draft");
  editor.button("03（已啟用）").click();
  await editor.button("啟用").click();
  await editor.button("刪除").click();
  assert.equal(editor.state.fullConfigTarget, "profile:01");
  assert.equal(editor.state.fullConfigDraft.lockMap, "draft");
  assert.equal(editor.alerts.length, 3);
  editor.setFullConfigDraftPath("lockMap", [], "first");
  editor.state.fullConfigPending.set("example", "{");
  editor.button("03（已啟用）").click();
  await editor.button("新增").click();
  assert.equal(editor.state.fullConfigTarget, "profile:01");
  assert.equal(editor.state.fullConfigPending.get("example"), "{");
  assert.equal(editor.alerts.length, 4);
  assert.deepEqual(editor.commands, []);
});
