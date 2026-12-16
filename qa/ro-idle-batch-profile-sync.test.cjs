"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const readProjectFile = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const {
  applyBulkLootAction,
  removeOffMapPickup,
  upsertMonsterRule,
  ensureSingleMapOverride,
  getDropsForMaps,
  applyRotationRarePickup,
  compareVersions,
  normalizeRotationMinutes,
  ensureMapRotation,
  normalizeRotationMapEntry,
  getRotationMapIds,
  syncLockMapFromRotation,
  ROTATION_MAX_MAPS,
  getRotationSegments,
  buildRotationChain,
  SECTION_DEFS,
  FULL_CONFIG_SCHEMA,
  fullConfigDefault,
  appendFullConfigListItem,
  removeFullConfigListItem,
  moveFullConfigListItem,
  resolveConfigTarget,
  mergeConfigChanges,
  buildFullConfigSaveCommands,
  summarizeConfigForOverview,
  collectAccountProfileStats,
  buildMultiCharacterSyncPlan,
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
  applyBulkLootAction(cfg, [10], "priority", "a", new Set([10]));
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
  const dropIds = new Set([100]);
  applyBulkLootAction(cfg, [100], "rarePickup", "map1", dropIds);
  applyBulkLootAction(cfg, [100], "priority", "map1", dropIds);
  applyBulkLootAction(cfg, [100], "skip", "map1", dropIds);
  const ov = cfg.mapOverrides[0];
  assert.deepEqual(ov.rarePickup, []);
  assert.deepEqual(ov.lootPriority.items, []);
  assert.deepEqual(ov.lootFilter.items, [100]);
  applyBulkLootAction(cfg, [100], "clear", "map1");
  assert.equal(cfg.mapOverrides, undefined);
});

test("巡迴與全部道具來源批次必撿只使用本圖掉落，舊資料不佔用 50 格", () => {
  const local = Array.from({ length: 42 }, (_, i) => i + 100);
  const foreign = Array.from({ length: 50 }, (_, i) => i + 200);
  const catalog = {
    mapsById: new Map([
      ["a", { name: "地圖 A", monsterIds: [1] }],
      ["b", { name: "地圖 B", monsterIds: [2] }],
    ]),
    monstersById: new Map([
      [1, { name: "怪 A", drops: local.map((id) => [id, 100, 0]) }],
      [2, { name: "怪 B", drops: foreign.map((id) => [id, 200, 0]) }],
    ]),
    itemsById: new Map([...foreign, ...local, 301].map((id) => [id, { id }])),
  };
  const dropIds = new Set(getDropsForMaps(catalog, ["a"]).map((item) => item.id));
  const sources = [
    getDropsForMaps(catalog, ["b", "a"]).map((item) => item.id),
    [...catalog.itemsById.keys()],
  ];
  for (const ids of sources) {
    const cfg = { rarePickup: [301], mapOverrides: [{ maps: ["a"], rarePickup: foreign }] };
    const result = applyBulkLootAction(cfg, ids, "rarePickup", "a", dropIds);
    assert.equal(result.note, "");
    assert.deepEqual(cfg.mapOverrides[0].rarePickup, local);
    assert.deepEqual(cfg.rarePickup, [301]);
  }
});

test("單圖優先撿與不撿只寫入本圖道具，無交集時不建立覆寫", () => {
  const cfg = {};
  const dropIds = new Set([100]);
  assert.equal(applyBulkLootAction(cfg, [200], "skip", "a", dropIds).changed, 0);
  assert.deepEqual(cfg, {});
  applyBulkLootAction(cfg, [200, 100], "priority", "a", dropIds);
  assert.deepEqual(cfg.mapOverrides[0].lootPriority.items, [100]);
  applyBulkLootAction(cfg, [200, 100], "skip", "a", dropIds);
  assert.deepEqual(cfg.mapOverrides[0].lootPriority.items, []);
  assert.deepEqual(cfg.mapOverrides[0].lootFilter.items, [100]);
});

test("清除非本圖必撿與優先撿，保留共用覆寫的其他地圖與全域設定", () => {
  const shared = { maps: ["a", "b"], rarePickup: [100, 200], lootPriority: { rare: true, items: [200] } };
  const cfg = { rarePickup: [200], mapOverrides: [shared] };
  assert.equal(removeOffMapPickup(cfg, "a", new Set([100])), 2);
  assert.deepEqual(cfg.mapOverrides, [
    { maps: ["b"], rarePickup: [100, 200], lootPriority: { rare: true, items: [200] } },
    { maps: ["a"], rarePickup: [100], lootPriority: { rare: true, items: [] } },
  ]);
  assert.deepEqual(cfg.rarePickup, [200]);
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
  const original = {
    mapRotation: { enabled: true, maps: [{ mapId: "a" }, { mapId: "b" }] },
    rarePickup: [300],
    mapOverrides: [{ maps: ["a", "b"], rarePickup: [100, 300] }],
  };
  const result = applyRotationRarePickup(original, catalog, ["a", "b"], () => {
    assert.fail("未超限時不應要求確認");
  });
  assert.deepEqual(original.mapOverrides, [{ maps: ["a", "b"], rarePickup: [100, 300] }]);
  assert.deepEqual(result.config.rarePickup, [300]);
  assert.deepEqual(result.config.mapOverrides, [
    { maps: ["b"], rarePickup: [100, 300] },
    { maps: ["a"], rarePickup: [100, 200] },
  ]);
  assert.equal(result.mapCount, 2);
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

test("怪物控制保留捲動位置並以 xp-btn 按鈕組設定逃生", () => {
  const source = readProjectFile("userscripts/ro-idle-batch-profile-sync.user.js");
  assert.match(source, /querySelectorAll\("\.rbs-body, \.rbs-scroll, \.rbs-table-scroll"\)/);
  assert.match(source, /const ESCAPE_BTNS = \[/);
  assert.match(source, /\["", "不逃"\],\s*\["sight", "見面逃"\],\s*\["attacked", "被打逃"\],\s*\["afterTarget", "打完再逃"\],/);
  assert.match(source, /"aria-pressed": curEscape === v \? "true" : "false"/);
  assert.doesNotMatch(source, /type: "radio",\s*name: `rbs-escape-/);
  assert.doesNotMatch(source, /createEl\("th",[^)]*\["順序"\]\)/);
  assert.doesNotMatch(source, /title: "提高優先順序"/);
  assert.doesNotMatch(source, /\["sight", "見面逃"\][\s\S]{0,250}createEl\("option"/);
});

test("清單選取無左側色條，分頁以 xp-btn 選中態呈現", () => {
  const source = readProjectFile("userscripts/ro-idle-batch-profile-sync.user.js");
  assert.doesNotMatch(source, /\.rbs-config-targets > \[aria-selected="true"\][^{]*\{[^}]*box-shadow:\s*inset 3px/);
  assert.doesNotMatch(source, /\.rbs-leaf-list li\[role="option"\]\[aria-selected="true"\][^{]*\{[^}]*box-shadow:\s*inset 3px/);
  assert.doesNotMatch(source, /\.rbs-tool-tabs > \[aria-selected="true"\][^{]*\{[^}]*border-bottom:\s*2px solid var\(--accent/);
  assert.doesNotMatch(source, /\.rbs-batch-tabs > \[aria-selected="true"\][^{]*\{[^}]*border-bottom:\s*2px solid var\(--accent/);
  assert.match(source, /"aria-pressed": String\(selected\)/);
  assert.match(source, /class: "rbs-tool-tabs"/);
  assert.match(source, /class: "rbs-batch-tabs"/);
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
  assert.match(source, /\/\/ @match\s+https:\/\/playpq\.com\/\*/);
  assert.match(source, /function mount\(\) \{\s*checkForScriptUpdate\(\);/);
  assert.match(source, /https:\/\/mark09012003\.github\.io\/ro-idle-mvp-config-generator\/userscripts\/ro-idle-batch-profile-sync\.user\.js/);
  assert.match(source, /\$\{SCRIPT_UPDATE_URL\}\?check=\$\{Date\.now\(\)\}/);
  assert.match(source, /GM_info\?\.script\?\.version/);
  assert.equal(
    source.match(/const SCRIPT_VERSION = "(\d+\.\d+\.\d+)";/)?.[1],
    source.match(/^\/\/ @version\s+(\d+\.\d+\.\d+)$/m)?.[1]
  );
  assert.match(source, /^\/\/ @version\s+\d+\.\d+\.\d+$/m);
  assert.match(source, /if \(document\.body\) mount\(\);/);
});

test("只有遠端版本較新時才顯示更新提示", () => {
  const source = readProjectFile("userscripts/ro-idle-batch-profile-sync.user.js");
  assert.match(source, /if \(latestVersion && compareVersions\(latestVersion, currentVersion\) > 0\) \{\s*showUpdateNotice\(currentVersion, latestVersion\);/);
  assert.match(source, /catch \{\s*\/\/ Update checks must never block or disturb the game\./);
  assert.match(source, /if \(document\.getElementById\(UPDATE_NOTICE_ID\)\) return;/);
  assert.match(source, /if \(updateCheckStarted\) return;/);
});

test("更新提示使用原生樣式並提供立即更新、重新整理與稍後按鈕", () => {
  const source = readProjectFile("userscripts/ro-idle-batch-profile-sync.user.js");
  assert.match(source, /id: UPDATE_NOTICE_ID, class: "xp-window"/);
  assert.match(source, /class: "xp-btn primary"/);
  assert.match(source, /\["立即更新"\]/);
  assert.match(source, /class: "xp-btn",\s*onClick: \(\) => location\.reload\(\),\s*\}, \["重新整理"\]\)/);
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

test("主視窗以非 xp-btn 清單選擇配置，右側只呈現所選工具分頁", async () => {
  const editor = createProfileEditorFixture();
  await editor.load();
  const nodes = () => flattenNodes(editor.render());
  const tabs = () => nodes().filter((node) => node.role === "tab");
  const panel = () => nodes().find((node) => node.role === "tabpanel");
  assert.deepEqual(tabs().map((node) => node.children[0]), ["掉落物管理", "怪物控制", "巡迴", "全角色"]);
  assert.ok(editor.targets().every((node) => !node.className?.includes("xp-btn")));
  assert.equal(tabs()[0]["aria-selected"], "true");
  assert.equal(tabs()[0]["aria-pressed"], "true");
  assert.equal(panel()["aria-labelledby"], "rbs-tab-loot");
  assert.ok(nodes().some((node) => node.children[0] === "套用到目前角色"));
  assert.ok(!nodes().some((node) => /rbs-config-(group|advanced)/.test(node.className || "")));
  assert.ok(!nodes().some((node) => node.children[0] === "區塊配置／批次套用"));

  tabs()[1].click();
  assert.equal(tabs()[0]["aria-selected"], "false");
  assert.equal(tabs()[0]["aria-pressed"], "false");
  assert.equal(tabs()[1]["aria-selected"], "true");
  assert.equal(tabs()[1]["aria-pressed"], "true");
  assert.equal(panel()["aria-labelledby"], "rbs-tab-monsters");
  assert.equal(nodes().filter((node) => node.role === "tabpanel").length, 1);

  nodes().find((node) => node.children[0] === "區塊配置…").click();
  assert.equal(editor.render().role, "dialog");
  assert.ok(nodes().some((node) => node.children[0] === "區塊配置／批次套用"));
  assert.ok(!nodes().some((node) => node.children[0] === "配置清單"));
  const batchTabs = () => nodes().filter((node) => node.role === "tab" && String(node.id || "").startsWith("rbs-batch-tab-"));
  assert.deepEqual(batchTabs().map((node) => node.children[0]), ["編輯區塊", "批次套用"]);
  assert.equal(batchTabs()[0]["aria-selected"], "true");
  assert.equal(batchTabs()[0]["aria-pressed"], "true");
  assert.ok(nodes().some((node) => node.children[0] === "選擇區塊"));
  assert.ok(nodes().some((node) => /rbs-config-(object|array|row|advanced)/.test(node.className || "")));
  batchTabs()[1].click();
  assert.equal(batchTabs()[1]["aria-selected"], "true");
  assert.equal(batchTabs()[1]["aria-pressed"], "true");
  assert.ok(nodes().some((node) => String(node.children[0] || "").startsWith("1. 要覆寫的區塊")));
  assert.ok(!nodes().some((node) => node.children[0] === "選擇區塊"));
  nodes().find((node) => node.children[0] === "返回設定").click();
  assert.equal(panel()["aria-labelledby"], "rbs-tab-monsters");

  tabs()[2].click();
  assert.equal(tabs()[2]["aria-selected"], "true");
  assert.equal(tabs()[2]["aria-pressed"], "true");
  assert.equal(panel()["aria-labelledby"], "rbs-tab-rotation");
  assert.equal(nodes().filter((node) => node.role === "tabpanel").length, 1);
});
test("區塊配置視窗可選區塊並用 schema 表單編輯後儲存", async () => {
  const editor = createProfileEditorFixture();
  await editor.load();
  const find = (predicate) => flattenNodes(editor.render()).find(predicate);
  find((node) => node.children[0] === "區塊配置…").click();
  assert.equal(editor.state.batchPanel, "edit");
  assert.equal(editor.state.editLeafId, "items.autoStorage");
  const leafOption = (label) => flattenNodes(editor.render()).find((node) =>
    node.role === "option" && node.children[0] === label);
  leafOption("HP 藥水").click();
  assert.equal(editor.state.editLeafId, "recovery.hpPotion");
  assert.ok(flattenNodes(editor.render()).some((node) =>
    typeof node.children[0] === "string" && node.children[0].includes("編輯「HP 藥水」")));
  editor.setFullConfigDraftPath("hpPotion", [], { enabled: true, items: [501], cond: { hpBelow: 35 } });
  await find((node) => node.children[0] === "套用到目前角色").click();
  assert.equal(editor.commands[0].type, "updateConfig");
  assert.deepEqual(editor.commands[0].config.hpPotion, { enabled: true, items: [501], cond: { hpBelow: 35 } });
});

test("切換分頁保留角色草稿，各分頁也可還原個別捲動位置", async () => {
  const editor = createProfileEditorFixture();
  await editor.load();
  const find = (predicate) => flattenNodes(editor.render()).find(predicate);
  const setScroll = (top) => {
    find((node) => node.className === "rbs-body").scrollTop = top;
  };
  setScroll(120);
  editor.state.toolDraft.priorityLoot = [7];
  find((node) => node.id === "rbs-tab-monsters").click();
  setScroll(55);
  find((node) => node.id === "rbs-tab-loot").click();
  assert.equal(find((node) => node.className === "rbs-body").scrollTop, 120);
  assert.deepEqual(editor.state.toolDraft.priorityLoot, [7]);
  await find((node) => node.children[0] === "套用到目前角色").click();
  assert.deepEqual(editor.commands[0].config.priorityLoot, [7]);
  find((node) => node.id === "rbs-tab-monsters").click();
  assert.equal(find((node) => node.className === "rbs-body").scrollTop, 55);
});

test("批次快捷操作會把選取區塊寫入勾選的配置", async () => {
  const editor = createProfileEditorFixture();
  await editor.load();
  editor.state.keepBackup = false;
  editor.state.selectedLeaves.add("map.location");
  editor.state.selectedProfiles.add("01");
  const findButton = (label) => flattenNodes(editor.render()).find((node) => node.children[0] === label);
  findButton("區塊配置…").click();
  findButton("批次套用").click();
  assert.equal(editor.state.batchPanel, "batch");
  await findButton("套用到已選配置（1 份）").click();
  assert.deepEqual(editor.commands, [{ type: "profileSave", name: "01", config: { lockMap: "live" } }]);
});

test("從主介面儲存未啟用及已啟用配置時使用正確指令", async () => {
  const editor = createProfileEditorFixture();
  await editor.load();
  const save = (name) => flattenNodes(editor.render()).find((node) => node.children[0] === `儲存配置 ${name}`).click();

  editor.button("01").click();
  editor.state.toolDraft.lockMap = "saved-map";
  await save("01");
  assert.deepEqual(editor.commands.map(({ type }) => type), ["profileSave"]);

  editor.button("03（已啟用）").click();
  editor.state.toolDraft.lockMap = "active-map";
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
  const fixtureBackdrop = {
    querySelector: () => null,
    querySelectorAll: (selector) => selector.startsWith(".rbs-body")
      ? flattenNodes(fixtureBackdrop.root).filter((node) =>
        /(?:^| )(rbs-body|rbs-scroll|rbs-table-scroll)(?: |$)/.test(node.className || ""))
      : [],
    replaceChildren(root) { this.root = root; },
  };
  const attachedEntries = [];
  const legends = [{
    textContent: "藥水與補給",
    children: [],
    querySelector(selector) {
      const value = selector.match(/data-rbs-embed="([^"]+)"/)?.[1];
      return this.children.find((child) => child.attributes?.["data-rbs-embed"] === value) || null;
    },
    appendChild(child) { this.children.push(child); },
  }];
  const toolbar = {
    querySelector: () => attachedEntries[0],
    querySelectorAll: () => toolbarButtons,
  };
  const apply = { textContent: "套用設定", parentElement: toolbar, disabled: true };
  const reset = {
    textContent: "還原",
    insertAdjacentElement(position, entry) { attachedEntries.push({ position, entry }); },
  };
  const toolbarButtons = [apply];
  const editor = require("node:vm").runInNewContext(source.replace(
    /  if \(document\.body\) mount\(\);\s+else window\.addEventListener[^\n]+/,
    '  backdropEl = fixtureBackdrop; return { state, renderModal, renderFullConfigEditor, embedIntoGameDom, openModal, fetchCharacterSnapshot, loadFullConfigTarget, setFullConfigDraftPath };'
  ), {
    fixtureBackdrop,
    requestAnimationFrame() {},
    document: {
      querySelectorAll: (selector) => selector === "button.xp-btn"
        ? toolbarButtons
        : selector === "fieldset.xp-group > legend.legend" ? legends : [],
      createElement: (tag) => ({
        tag,
        tabIndex: -1,
        children: [],
        scrollTop: 0,
        scrollLeft: 0,
        querySelectorAll: () => [],
        append(child) { this.children.push(child); },
        get list() { return tag === "input" ? this.listId : undefined; },
        attributes: {},
        setAttribute(name, value) {
          if (name === "list") this.listId = value;
          else this[name] = value;
          this.attributes[name] = value;
        },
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
    ...editor, commands, alerts, targets, button, attachedEntries, toolbarButtons, reset, legends,
    render() {
      editor.state.open = true;
      editor.renderModal();
      return fixtureBackdrop.root;
    },
    async load() {
      editor.state.charId = "fixture";
      editor.state.snapshot = await editor.fetchCharacterSnapshot("fixture");
      editor.state.draftConfig = structuredClone(editor.state.snapshot.config);
      editor.loadFullConfigTarget("current");
    },
  };
}

test("主視窗使用固定高度，內容區可獨立捲動", () => {
  const source = readProjectFile("userscripts/ro-idle-batch-profile-sync.user.js");
  assert.match(source, /\.rbs-win\s*\{[^}]*\sheight: 100%;[^}]*flex-direction: column;/);
  assert.match(source, /\.rbs-config-layout\s*\{[^}]*grid-template-rows: minmax\(0, 1fr\);[^}]*flex: 1;[^}]*min-height: 0;/);
  assert.match(source, /\.rbs-config-list, \.rbs-table-panel\s*\{[^}]*min-height: 0;[^}]*flex: 1;/);
  assert.match(source, /\.rbs-table-scroll\s*\{[^}]*flex: 1;[^}]*max-height: none;[^}]*overflow: auto;/);
  assert.match(source, /\.rbs-body\s*\{[^}]*overflow-y: auto;[^}]*min-height: 0;/);
});

test("配置以清單列呈現並支援鍵盤選取", async () => {
  const editor = createProfileEditorFixture();
  await editor.load();
  const list = editor.renderFullConfigEditor().children[0].children[1];
  assert.equal(list.tag, "ul");
  assert.equal(list.role, "listbox");
  assert.ok(list.children.every((row) => row.tag === "li" && row.role === "option" && !row.className));
  assert.deepEqual(Array.from(list.children, (row) => row.tabIndex), [0, -1, -1, -1]);
  list.children[0].keydown({ key: "ArrowDown", preventDefault() {} });
  assert.equal(editor.state.fullConfigTarget, "profile:01");
  assert.equal(editor.button("01")["aria-selected"], "true");
});

test("助手入口只在還原旁插入一次", () => {
  const editor = createProfileEditorFixture();
  editor.embedIntoGameDom();
  assert.equal(editor.attachedEntries.length, 0);
  editor.toolbarButtons.push(editor.reset);
  editor.embedIntoGameDom();
  editor.embedIntoGameDom();
  assert.equal(editor.attachedEntries.length, 1);
  const [{ position, entry }] = editor.attachedEntries;
  assert.equal(position, "afterend");
  assert.equal(entry.children[0], "掛機配置強化助手…");
  const source = readProjectFile("userscripts/ro-idle-batch-profile-sync.user.js");
  assert.match(source, /"data-rbs-embed": "toolbar"/);
  assert.doesNotMatch(source, /"data-rbs-embed": "profilebar"/);
});

test("原生區塊標題提供批次套用連結並預選該區塊", () => {
  const editor = createProfileEditorFixture();
  editor.embedIntoGameDom();
  const links = editor.legends[0].children;
  assert.equal(links.length, 1);
  editor.embedIntoGameDom();
  assert.equal(links.length, 1);
  assert.equal(links[0].children[0], "[套用到其他配置]");
  assert.equal(links[0].className, "rbs-legend-link");

  let prevented = false;
  let stopped = false;
  links[0].click({ preventDefault() { prevented = true; }, stopPropagation() { stopped = true; } });
  assert.equal(prevented, true);
  assert.equal(stopped, true);
  assert.equal(editor.state.batchOpen, true);
  assert.equal(editor.state.batchPanel, "batch");
  assert.deepEqual(Array.from(editor.state.selectedLeaves), [
    "recovery.hpPotion", "recovery.spPotion", "recovery.buffPotion", "recovery.cureItems",
    "recovery.recovery", "items.restock", "items.townBuy",
  ]);
  assert.equal(editor.state.triggerLabel, "藥水與補給");
});

test("配置清單排序，點選只切換編輯目標，啟用只送 profileApply", async () => {
  const editor = createProfileEditorFixture();
  await editor.load();
  assert.deepEqual(Array.from(editor.targets(), (node) => node.children[0]), [
    "目前角色設定", "01", "03（已啟用）", "備用",
  ]);
  editor.button("01").click();
  assert.equal(editor.state.fullConfigDraft.lockMap, "first");
  assert.equal(editor.button("01")["aria-selected"], "true");
  assert.equal(editor.state.snapshot.activeProfile, "03");
  assert.deepEqual(editor.commands, []);

  await editor.button("啟用").click();
  assert.deepEqual(editor.commands, [{ type: "profileApply", name: "01" }]);
  assert.equal(editor.state.snapshot.config.lockMap, "first");
  assert.equal(editor.button("01（已啟用）")["aria-selected"], "true");
});

test("新增使用第一個空號，以草稿儲存並選取新配置", async () => {
  const editor = createProfileEditorFixture();
  await editor.load();
  editor.button("01").click();
  editor.setFullConfigDraftPath("lockMap", [], "draft");
  await editor.button("新增").click();
  assert.deepEqual(editor.commands, [{ type: "profileSave", name: "02", config: { lockMap: "draft" } }]);
  assert.equal(editor.button("02")["aria-selected"], "true");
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
  assert.equal(editor.button("目前角色設定（自訂）")["aria-selected"], "true");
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

test("掛機技能上方可勾選同步配置，套用只複製選定區塊", async () => {
  const editor = createProfileEditorFixture();
  await editor.load();
  editor.state.keepBackup = false;
  const findNode = (predicate) => flattenNodes(editor.render()).find(predicate);
  findNode((node) => node.tag === "button" && node.children[0] === "區塊配置…").click();
  findNode((node) => node.role === "option" && node.children[0] === "掛機技能").click();

  const form = findNode((node) => node.className === "rbs-leaf-form");
  const [heading, sync, fields] = form.children;
  assert.match(heading.children[0], /編輯「掛機技能」/);
  assert.match(sync.children[0].children[0], /^同時同步到其他已存配置/);
  assert.ok(fields);

  const target = flattenNodes(sync).find((node) => node.tag === "label" && node.children[1] === "01");
  target.children[0].change({ target: { checked: true } });
  const skills = [{ skill: "fixture-skill", lv: 1 }];
  editor.setFullConfigDraftPath("skills", [], skills);
  const apply = findNode((node) => node.tag === "button" && node.children[0] === "套用到目前角色＋1 份配置");
  assert.ok(apply && !apply.disabled);
  await apply.click();

  assert.deepEqual(editor.commands, [
    { type: "updateConfig", config: { lockMap: "live", liveOnly: true, skills } },
    { type: "profileSave", name: "01", config: { lockMap: "first", skills } },
  ]);
});

test("目前角色沒有已存配置時仍顯示同步區塊", async () => {
  const editor = createProfileEditorFixture();
  await editor.load();
  editor.state.snapshot.profiles = [];
  const nodes = () => flattenNodes(editor.render());
  nodes().find((node) => node.tag === "button" && node.children[0] === "區塊配置…").click();

  const form = nodes().find((node) => node.className === "rbs-leaf-form");
  const sync = form.children[1];
  assert.match(sync.children[0].children[0], /^同時同步到其他已存配置/);
  assert.equal(sync.children[1].children[0], "目前沒有已存配置。");
});

test("巡迴必撿超過 50 種時整批確認，確認後各圖取掉落率最高的 50 種", () => {
  const ids = Array.from({ length: 52 }, (_, i) => i + 1);
  const drops = ids.map((id) => [id, id <= 3 ? 1 : id, 0]);
  const catalog = {
    mapsById: new Map([
      ["a", { name: "地圖 A", monsterIds: [1] }],
      ["b", { name: "地圖 B", monsterIds: [2] }],
      ["c", { name: "地圖 C", monsterIds: [3] }],
    ]),
    monstersById: new Map([
      [1, { name: "A", drops }],
      [2, { name: "B", drops: drops.slice(0, 51) }],
      [3, { name: "C", drops: drops.slice(0, 50) }],
    ]),
    itemsById: new Map(ids.map((id) => [id, { id }])),
  };
  const original = { mapOverrides: [{ maps: ["a"], rarePickup: [2], lootPriority: { items: [8] } }] };
  const before = structuredClone(original);
  let prompts = 0;
  const checkMessage = (message) => {
    prompts += 1;
    assert.match(message, /地圖 A（a）：52 種/);
    assert.match(message, /地圖 B（b）：51 種/);
    assert.doesNotMatch(message, /地圖 C/);
  };

  assert.equal(applyRotationRarePickup(original, catalog, ["a", "b", "c"], (message) => {
    checkMessage(message);
    return false;
  }), null);
  const result = applyRotationRarePickup(original, catalog, ["a", "b", "c"], (message) => {
    checkMessage(message);
    return true;
  });
  assert.equal(prompts, 2);
  assert.deepEqual(original, before);
  const [a, b, c] = result.config.mapOverrides;
  assert.deepEqual(a.rarePickup, [...ids.slice(3).reverse(), 1]);
  assert.deepEqual(a.lootPriority, { items: [8] });
  assert.deepEqual(b.rarePickup, [...ids.slice(3, 51).reverse(), 1, 2]);
  assert.equal(c.rarePickup.length, 50);
  assert.equal(result.truncatedMaps, 2);
  assert.equal(applyRotationRarePickup(original, catalog, ["c"], () => {
    assert.fail("剛好達到上限時不應要求確認");
  }).mapCount, 1);
});

test("巡迴 helper 正規化分鐘、啟用結構並同步 lockMap", () => {
  assert.equal(ROTATION_MAX_MAPS, 12);
  assert.equal(normalizeRotationMinutes(15), 15);
  assert.equal(normalizeRotationMinutes(0, 10), 10);
  assert.equal(normalizeRotationMinutes(999, 10), 10);
  assert.deepEqual(normalizeRotationMapEntry("pay_fild01", 20), { mapId: "pay_fild01", minutes: 20 });
  assert.deepEqual(normalizeRotationMapEntry({ mapId: "gef_fild00", minutes: 7 }, 10), {
    mapId: "gef_fild00",
    minutes: 7,
  });
  const cfg = {};
  const rotation = ensureMapRotation(cfg);
  rotation.enabled = true;
  rotation.maps = [{ mapId: "a", minutes: 12 }, { mapId: "b", minutes: 8 }];
  assert.deepEqual(getRotationMapIds(cfg), ["a", "b"]);
  syncLockMapFromRotation(cfg);
  assert.equal(cfg.lockMap, "a");
});

test("巡迴分頁可編輯 mapRotation 並經儲存套用寫入草稿", async () => {
  const editor = createProfileEditorFixture();
  await editor.load();
  editor.state.catalog = {
    mapsById: new Map([
      ["pay_fild01", { id: "pay_fild01", name: "斐揚南部", monsterIds: [45] }],
      ["gef_fild00", { id: "gef_fild00", name: "吉芬原野", monsterIds: [] }],
      ["moc_fild01", { id: "moc_fild01", name: "蘇克拉特沙漠", monsterIds: [] }],
    ]),
    mapsList: [
      { id: "pay_fild01", name: "斐揚南部", monsterIds: [] },
      { id: "gef_fild00", name: "吉芬原野", monsterIds: [] },
      { id: "moc_fild01", name: "蘇克拉特沙漠", monsterIds: [] },
    ],
    monstersById: new Map([[45, { id: 45, name: "測試怪物", boss: 0 }]]),
    itemsById: new Map(),
    itemsList: [],
  };
  const find = (predicate) => flattenNodes(editor.render()).find(predicate);
  find((node) => node.id === "rbs-tab-rotation").click();
  assert.equal(editor.state.toolTab, "rotation");
  assert.ok(find((node) => node.tag === "label" && node.children[1] === "啟用地圖輪替"));
  assert.ok(find((node) => node.children[0] === "套用到全部站點"));
  assert.ok(find((node) => node.children[0] === "加入"));
  assert.equal(find((node) => node.children[0] === "巡迴各圖全設必撿"), undefined);
  assert.equal(find((node) => node.tag === "label" && String(node.children[1] || "").includes("打倒 MVP")), undefined);
  assert.doesNotMatch(
    readProjectFile("userscripts/ro-idle-batch-profile-sync.user.js"),
    /三種模式\.zip|JSON 下載/
  );

  editor.state.toolDraft.mapRotation = {
    enabled: true,
    maps: [
      { mapId: "pay_fild01", minutes: 10 },
      { mapId: "gef_fild00", minutes: 15 },
    ],
  };
  syncLockMapFromRotation(editor.state.toolDraft);
  assert.equal(editor.state.toolDraft.lockMap, "pay_fild01");
  find((node) => node.tag === "label" && node.children[1] === "測試怪物")
    .children[0].change({ target: { checked: true } });
  await find((node) => node.children[0] === "套用到目前角色").click();
  assert.equal(editor.commands.length, 1);
  assert.equal(editor.commands[0].type, "updateConfig");
  assert.deepEqual(editor.commands[0].config.mapRotation, {
    enabled: true,
    maps: [
      { mapId: "pay_fild01", minutes: 10 },
      { mapId: "gef_fild00", minutes: 15 },
    ],
  });
  assert.equal(editor.commands[0].config.lockMap, "pay_fild01");
  assert.deepEqual(editor.commands[0].config.mapOverrides, [
    { maps: ["pay_fild01"], targets: { whitelist: [45] } },
  ]);
});

test("串接配置預留交接站，重試可沿用已儲存的同名段落", () => {
  const maps = Array.from({ length: 13 }, (_, i) => ({ mapId: `m${i}`, minutes: i + 1 }));
  const config = {
    mapRotation: { enabled: true, maps },
    mapOverrides: [{ maps: ["m0", "m11", "m12"], lootPriority: { items: [7] } }],
    macros: [{ name: "補給", steps: [{ do: "stop" }] }],
  };
  const targets = new Map([["m11", [12]]]);
  assert.equal(getRotationSegments(maps.slice(0, 12)).length, 1);
  const [first, second, apply] = buildRotationChain(config, targets, []);
  assert.deepEqual(first.config.mapRotation.maps, maps.slice(0, 12));
  assert.deepEqual(second.config.mapRotation.maps, [...maps.slice(11), { mapId: "m0", minutes: 5 }]);
  assert.equal(first.config.lockMap, "m0");
  assert.equal(second.config.lockMap, "m11");
  assert.deepEqual(first.config.macros[0].cond, { maps: ["m11"] });
  assert.deepEqual(first.config.macros[0].steps, [{ do: "profile", name: second.name }]);
  assert.deepEqual(second.config.macros[0].steps, [{ do: "profile", name: first.name }]);
  assert.deepEqual(second.config.macros[1], config.macros[0]);
  for (const command of [first, second]) {
    const override = command.config.mapOverrides.find(({ maps }) => maps.includes("m11"));
    assert.deepEqual(override, { maps: ["m11"], lootPriority: { items: [7] }, targets: { whitelist: [12] } });
  }
  assert.equal(config.mapOverrides.length, 1);
  assert.deepEqual(apply, { type: "profileApply", name: first.name });
  assert.deepEqual(buildRotationChain(config, targets, [first]), [second, apply]);
  assert.notEqual(buildRotationChain(config, targets, [{ name: first.name, config: {} }])[0].name, first.name);
  const full = Array.from({ length: 9 }, (_, index) => ({ name: String(index), config: {} }));
  assert.throws(() => buildRotationChain(config, targets, full), /需要 2 個空配置欄位/);
});

test("巡迴分頁可篩選 MVP／BOSS、勾怪、排序並儲存啟用多段巡迴", async () => {
  const editor = createProfileEditorFixture();
  await editor.load();
  const mapsList = Array.from({ length: 13 }, (_, i) => ({
    id: `map${i}`, name: `地圖 ${i}`, monsterIds: [i + 1],
  }));
  editor.state.catalog = {
    mapsList,
    mapsById: new Map(mapsList.map((map) => [map.id, map])),
    monstersById: new Map(mapsList.map((_, i) => [
      i + 1, { id: i + 1, name: `怪物 ${i}`, boss: i === 0 ? 2 : i === 1 ? 1 : 0 },
    ])),
  };
  const find = (predicate) => flattenNodes(editor.render()).find(predicate);
  const button = (label) => find((node) => node.tag === "button" && node.children[0] === label);
  find((node) => node.id === "rbs-tab-rotation").click();
  const filter = () => find((node) => node["aria-label"] === "依出沒怪物篩選地圖");
  filter().change({ target: { value: "2" } });
  button("加入").click();
  filter().change({ target: { value: "1" } });
  button("加入").click();
  assert.deepEqual(JSON.parse(JSON.stringify(getRotationMapIds(editor.state.toolDraft))), ["map0", "map1"]);
  filter().change({ target: { value: "all" } });
  for (let i = 2; i < mapsList.length; i++) button("加入").click();
  find((node) => node.children[0] === "▲" && !node.disabled).click();
  find((node) => node.tag === "label" && node.children[1] === "怪物 0（MVP）")
    .children[0].change({ target: { checked: true } });
  find((node) => node.tag === "label" && node.children[1] === "啟用地圖輪替")
    .children[0].change({ target: { checked: true } });
  assert.ok(find((node) => node.children[0] === "第 2／2 段"));
  await button("儲存並啟用串接巡迴").click();
  const [first, second, apply] = editor.commands;
  assert.deepEqual(editor.commands.map(({ type }) => type), ["profileSave", "profileSave", "profileApply"]);
  assert.equal(first.config.lockMap, "map1");
  assert.deepEqual(first.config.mapOverrides, [{ maps: ["map0"], targets: { whitelist: [1] } }]);
  assert.equal(second.config.mapRotation.maps[0].mapId, first.config.mapRotation.maps.at(-1).mapId);
  assert.equal(apply.name, first.name);
  assert.equal(editor.state.snapshot.activeProfile, first.name);
});

test("原生地圖輪替區塊提供巡迴快捷入口", () => {
  const editor = createProfileEditorFixture();
  editor.legends.length = 0;
  editor.legends.push({
    textContent: "地圖輪替",
    children: [],
    querySelector(selector) {
      const value = selector.match(/data-rbs-embed="([^"]+)"/)?.[1];
      return this.children.find((child) => child.attributes?.["data-rbs-embed"] === value) || null;
    },
    appendChild(child) { this.children.push(child); },
  });
  editor.embedIntoGameDom();
  assert.equal(editor.legends[0].children[0].children[0], "[強化地圖巡迴]");
  assert.equal(editor.legends[0].children[1].children[0], "[套用到其他配置]");
  editor.state.open = false;
  editor.legends[0].children[0].click({ preventDefault() {}, stopPropagation() {} });
  assert.equal(editor.state.toolTab, "rotation");
  assert.equal(editor.state.batchOpen, false);
  assert.equal(editor.state.open, true);
});

test("全角色摘要與跨角色配置統計可正確彙整輪替、規則與配置數量", () => {
  const catalog = {
    mapsById: new Map([
      ["pay_fild01", { name: "斐揚南部" }],
      ["gef_dun01", { name: "吉芬地下 1F" }],
    ]),
  };
  const singleSummary = summarizeConfigForOverview({
    lockMap: "pay_fild01",
    autoStorage: { items: [1, 2] },
    autoSell: [3],
    rarePickup: [4, 5, 6],
    lootPriority: { items: [7] },
    skipLoot: { items: [8, 9] },
    monsterRules: [{ monsterId: 10, action: "priority" }],
    mapOverrides: [{ maps: ["pay_fild01"] }],
  }, catalog);
  assert.equal(singleSummary.mapLabel, "斐揚南部 (pay_fild01)");
  assert.equal(singleSummary.rotationEnabled, false);
  assert.equal(singleSummary.storageCount, 2);
  assert.equal(singleSummary.rareCount, 3);
  assert.equal(singleSummary.monsterRuleCount, 1);

  const rotSummary = summarizeConfigForOverview({
    mapRotation: { enabled: true, maps: [{ mapId: "gef_dun01", minutes: 10 }, { mapId: "pay_fild01", minutes: 15 }] },
  }, catalog);
  assert.equal(rotSummary.mapLabel, "輪替 2 圖：吉芬地下 1F (gef_dun01)…");
  assert.equal(rotSummary.rotationCount, 2);

  const snaps = new Map([
    ["c1", { profiles: [{ name: "02" }, { name: "01" }] }],
    ["c2", { profiles: [{ name: "01" }, { name: "備用" }] }],
    ["c3", { profiles: [] }],
  ]);
  assert.deepEqual(collectAccountProfileStats(snaps, ["c1", "c2", "c3"]), [
    { name: "01", count: 2, total: 3 },
    { name: "02", count: 1, total: 3 },
    { name: "備用", count: 1, total: 3 },
  ]);
});

test("跨角色同步計畫支援四種寫入範圍並保留目標角色既有技能", () => {
  const sourceConfig = {
    lockMap: "mvp_map",
    autoStorage: { enabled: true, items: [607] },
    skills: [{ skill: "sniper_skill", lv: 10 }],
  };
  const targetA = {
    charId: "a",
    charName: "角色A",
    snapshot: {
      character: { id: "a", name: "角色A" },
      config: { lockMap: "old_a", autoStorage: { enabled: false, items: [] }, skills: [{ skill: "priest_heal", lv: 10 }] },
      profiles: [{ name: "01", config: { lockMap: "p1_a", skills: [{ skill: "priest_heal", lv: 10 }] } }],
      activeProfile: "01",
    },
  };
  const targetB = {
    charId: "b",
    charName: "角色B",
    snapshot: {
      character: { id: "b", name: "角色B" },
      config: { lockMap: "old_b", skills: [{ skill: "knight_bash", lv: 10 }] },
      profiles: [],
      activeProfile: null,
    },
  };

  // current only: preserves target skills, updates only autoStorage
  const currentPlans = buildMultiCharacterSyncPlan({
    sourceConfig,
    targetSnapshots: [targetA, targetB],
    leafIds: ["items.autoStorage"],
    scope: "current",
  });
  assert.equal(currentPlans[0].commands.length, 1);
  assert.equal(currentPlans[0].commands[0].type, "updateConfig");
  assert.deepEqual(currentPlans[0].commands[0].config.autoStorage, { enabled: true, items: [607] });
  assert.deepEqual(currentPlans[0].commands[0].config.skills, [{ skill: "priest_heal", lv: 10 }]);

  // all_profiles: skips character without saved profiles
  const allProfilesPlans = buildMultiCharacterSyncPlan({
    sourceConfig,
    targetSnapshots: [targetA, targetB],
    leafIds: ["map.location"],
    scope: "all_profiles",
  });
  assert.deepEqual(allProfilesPlans[0].commands.map((c) => c.type), ["profileSave"]);
  assert.equal(allProfilesPlans[0].commands[0].config.lockMap, "mvp_map");
  assert.equal(allProfilesPlans[1].skippedReason, "沒有已存配置");

  // named_profile: creates new profile on targetB based on targetB's current config, and applies when requested
  const namedPlans = buildMultiCharacterSyncPlan({
    sourceConfig,
    targetSnapshots: [targetA, targetB],
    leafIds: ["items.autoStorage"],
    scope: "named_profile",
    profileName: "02",
    applyAfterSave: true,
  });
  assert.deepEqual(namedPlans[1].commands.map((c) => c.type), ["profileSave", "profileApply"]);
  assert.equal(namedPlans[1].commands[0].name, "02");
  assert.deepEqual(namedPlans[1].commands[0].config.skills, [{ skill: "knight_bash", lv: 10 }]);
  assert.deepEqual(namedPlans[1].commands[0].config.autoStorage, { enabled: true, items: [607] });

  // 10-profile limit check
  const fullTarget = {
    charId: "full",
    charName: "滿格角色",
    snapshot: {
      character: { id: "full", name: "滿格角色" },
      config: {},
      profiles: Array.from({ length: 10 }, (_, i) => ({ name: String(i + 1).padStart(2, "0"), config: {} })),
      activeProfile: "01",
    },
  };
  const fullPlans = buildMultiCharacterSyncPlan({
    sourceConfig,
    targetSnapshots: [fullTarget],
    leafIds: ["items.autoStorage"],
    scope: "named_profile",
    profileName: "新配置",
  });
  assert.match(fullPlans[0].skippedReason, /已達上限/);
});

test("全角色分頁可一次檢視同帳號所有角色並執行批次切換與跨角色同步", async () => {
  const recorded = [];
  const db = new Map([
    ["c1", {
      character: { id: "c1", name: "神射手A", job: "sniper", baseLv: 99 },
      config: { lockMap: "map_a", autoStorage: { enabled: true, items: [999] }, skills: [{ skill: "ds", lv: 10 }] },
      profiles: [
        { name: "01", config: { lockMap: "map_a1", skills: [{ skill: "ds", lv: 10 }] } },
        { name: "02", config: { lockMap: "map_a2", skills: [{ skill: "ds", lv: 10 }] } },
      ],
      activeProfile: "01",
    }],
    ["c2", {
      character: { id: "c2", name: "神官B", job: "high_priest", baseLv: 95 },
      config: { lockMap: "map_b", autoStorage: { enabled: false, items: [] }, skills: [{ skill: "heal", lv: 10 }] },
      profiles: [
        { name: "01", config: { lockMap: "map_b1", skills: [{ skill: "heal", lv: 10 }] } },
      ],
      activeProfile: null,
    }],
    ["c3", {
      character: { id: "c3", name: "十字軍C", job: "paladin", baseLv: 90 },
      config: { lockMap: "map_c", skills: [{ skill: "gc", lv: 10 }] },
      profiles: [],
      activeProfile: null,
    }],
  ]);

  const source = readProjectFile("userscripts/ro-idle-batch-profile-sync.user.js");
  const fixtureBackdrop = {
    querySelector: () => null,
    querySelectorAll: () => [],
    replaceChildren(root) { this.root = root; },
  };
  const vm = require("node:vm").runInNewContext(source.replace(
    /  if \(document\.body\) mount\(\);\s+else window\.addEventListener[^\n]+/,
    '  backdropEl = fixtureBackdrop; return { state, renderModal, loadAllData, loadAccountSnapshots, selectToolTab, executeSingleCharacterProfileApply, executeBatchCharacterProfileApply, executeMultiCharacterSync, switchToCharacterFromOverview };'
  ), {
    fixtureBackdrop,
    requestAnimationFrame() {},
    setTimeout: (fn) => { fn(); return 0; },
    document: {
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: (tag) => ({
        tag,
        tabIndex: -1,
        children: [],
        scrollTop: 0,
        scrollLeft: 0,
        querySelectorAll: () => [],
        append(child) { this.children.push(child); },
        attributes: {},
        setAttribute(name, value) { this[name] = value; this.attributes[name] = value; },
        addEventListener(name, handler) { this[name] = handler; },
      }),
      createTextNode: (text) => text,
    },
    window: { alert() {}, confirm: () => true },
    fetch: async (url, options = {}) => {
      if (url === "/api/characters") {
        return {
          ok: true,
          json: async () => ({ characters: [...db.values()].map((s) => s.character) }),
        };
      }
      const match = String(url).match(/\/api\/characters\/([^/?]+)/);
      const id = decodeURIComponent(match[1]);
      const entry = db.get(id);
      if (options.method !== "POST") {
        return { ok: true, json: async () => ({ snapshot: structuredClone(entry) }) };
      }
      const { command } = JSON.parse(options.body);
      recorded.push({ charId: id, command });
      if (command.type === "updateConfig") entry.config = structuredClone(command.config);
      if (command.type === "profileSave") {
        entry.profiles = [...entry.profiles.filter((p) => p.name !== command.name), { name: command.name, config: structuredClone(command.config) }];
      }
      if (command.type === "profileApply") {
        const hit = entry.profiles.find((p) => p.name === command.name);
        entry.activeProfile = command.name;
        entry.config = structuredClone(hit.config);
      }
      return { ok: true, text: async () => "" };
    },
  });

  vm.state.catalog = { mapsList: [], mapsById: new Map(), monstersById: new Map(), itemsById: new Map(), itemsList: [] };
  vm.state.keepBackup = false;
  vm.state.open = true;
  await vm.loadAllData("c1", false);

  // Switch to 全角色 tab and load all characters
  vm.selectToolTab("characters");
  await vm.loadAccountSnapshots();
  assert.equal(vm.state.accountSnapshots.size, 3);

  const nodes = () => flattenNodes(fixtureBackdrop.root);
  assert.ok(nodes().some((n) => n.children[0] === "神射手A"));
  assert.ok(nodes().some((n) => n.children[0] === "神官B"));
  assert.ok(nodes().some((n) => n.children[0] === "十字軍C"));

  // Expand 神官B to inspect its profiles
  const viewButtons = nodes().filter((n) => n.tag === "button" && n.children[0] === "檢視");
  assert.equal(viewButtons.length, 3);
  viewButtons[1].click();
  assert.equal(vm.state.accountExpandedId, "c2");
  assert.ok(nodes().some((n) => typeof n.children[0] === "string" && n.children[0].includes("「神官B」所有配置明細")));

  // Select other characters (c2, c3) and batch switch to profile "01"
  nodes().find((n) => n.tag === "button" && n.children[0] === "只選其他角色").click();
  assert.deepEqual([...vm.state.accountSelectedIds], ["c2", "c3"]);
  vm.state.accountApplyProfileName = "01";
  await vm.executeBatchCharacterProfileApply();
  assert.deepEqual(recorded, [{ charId: "c2", command: { type: "profileApply", name: "01" } }]);
  assert.match(vm.state.statusText, /略過無此配置：十字軍C/);

  // Sync only autoStorage from c1 to c2 & c3 (preserving their own skills)
  recorded.length = 0;
  vm.state.accountSyncLeaves = new Set(["items.autoStorage"]);
  vm.state.accountSyncScope = "current";
  const syncBtn = nodes().find((n) => n.tag === "button" && n.children[0] === "同步設定到已選角色（2 隻）");
  assert.ok(syncBtn && !syncBtn.disabled);
  await syncBtn.click();
  assert.equal(recorded.length, 2);
  assert.equal(recorded[0].charId, "c2");
  assert.deepEqual(recorded[0].command.config.autoStorage, { enabled: true, items: [999] });
  assert.deepEqual(recorded[0].command.config.skills, [{ skill: "heal", lv: 10 }]);
  assert.equal(recorded[1].charId, "c3");
  assert.deepEqual(recorded[1].command.config.autoStorage, { enabled: true, items: [999] });
  assert.deepEqual(recorded[1].command.config.skills, [{ skill: "gc", lv: 10 }]);

  // Jump to edit 神官B profile 01 directly from overview
  await vm.switchToCharacterFromOverview("c2", "profile:01", "loot");
  assert.equal(vm.state.charId, "c2");
  assert.equal(vm.state.fullConfigTarget, "profile:01");
  assert.equal(vm.state.toolTab, "loot");
});
