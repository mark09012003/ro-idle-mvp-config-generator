const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function loadSmart() {
  const modelCode = fs.readFileSync(path.join(__dirname, "..", "quick-config-model.js"), "utf8");
  const code = fs.readFileSync(path.join(__dirname, "..", "quick-config-smart.js"), "utf8");
  const storage = new Map();
  const sandbox = {
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
    },
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(modelCode, sandbox);
  vm.runInNewContext(code, sandbox);
  return { S: sandbox.QuickConfigSmart, M: sandbox.QuickConfigModel };
}

const { S, M } = loadSmart();

const sampleCatalogs = {
  maps: [
    {
      id: "gl_knt02",
      name: "克雷斯特漢姆古城 騎士團 2樓",
      region: "克雷斯特漢姆古城",
      monsters: [
        { id: 1219, name: "深淵騎士", kind: "normal" },
        { id: 1203, name: "弒神者", kind: "boss" },
      ],
    },
    {
      id: "gl_cas02",
      name: "克雷斯特漢姆古城 2樓",
      region: "克雷斯特漢姆古城",
      monsters: [{ id: 1283, name: "凱美拉", kind: "boss" }],
    },
    {
      id: "gl_chyard",
      name: "克雷斯特漢姆古城 地下公墓",
      region: "克雷斯特漢姆古城",
      monsters: [{ id: 1272, name: "黑暗之王", kind: "mvp" }],
    },
    {
      id: "prt_fild08",
      name: "普隆德拉原野 08",
      region: "普隆德拉",
      monsters: [{ id: 1002, name: "波利", kind: "normal" }],
    },
  ],
  skills: {
    AC_DOUBLE: "二連矢",
    SN_SIGHT: "狙殺瞄準",
    AL_HEAL: "治癒術",
    AL_TELEPORT: "瞬間移動",
    AC_OWL: "鶚梟之眼",
    AL_BLESSING: "天使之賜福",
  },
  items: [
    [504, "白色藥水", "hp"],
    [547, "白色纖細藥水", "hp"],
    [505, "藍色藥水", "sp"],
    [601, "蒼蠅翅膀", "consumable"],
    [656, "覺醒藥水", "buff"],
    [717, "藍色魔力礦石", "material"],
    [909, "傑勒比結晶", "material"],
    [984, "神之金屬", "material"],
    [1222, "大馬士革短劍", "equipment"],
    [1722, "貝利斯塔強弩", "equipment"],
    [1751, "銀箭矢", "ammo"],
    [2104, "圓盾", "equipment"],
    [4069, "紅蝙蝠卡片", "card"],
  ],
  monsters: [
    { id: 1002, name: "波利" },
    { id: 1203, name: "弒神者" },
    { id: 1219, name: "深淵騎士" },
    { id: 1283, name: "凱美拉" },
  ],
};
sampleCatalogs.mapById = new Map(sampleCatalogs.maps.map((m) => [m.id, m]));
sampleCatalogs.itemById = new Map(sampleCatalogs.items.map((it) => [it[0], { id: it[0], name: it[1], cat: it[2] }]));

test("scoreTextMatch supports exact, substring, fuzzy subsequence, and secondary fields", () => {
  assert.ok(S.scoreTextMatch("深淵騎士", "克雷斯特漢姆古城 騎士團 2樓", ["gl_knt02", "深淵騎士"]) > 0);
  assert.ok(S.scoreTextMatch("古2", "克雷斯特漢姆古城 2樓", ["gl_cas02"]) > 0);
  assert.ok(S.scoreTextMatch("knt2", "克雷斯特漢姆古城 騎士團 2樓", ["gl_knt02"]) > 0);
  assert.equal(S.scoreTextMatch("不存在的字", "克雷斯特漢姆古城 2樓", ["gl_cas02"]), 0);
});

test("buildMapOptions ranks current/lock/rotation/same-region MVP maps first", () => {
  const opts = S.buildMapOptions({
    catalogs: sampleCatalogs,
    snapshot: { currentMap: "gl_knt02", profiles: [{ name: "02", config: { lockMap: "gl_cas02" } }] },
    draft: { lockMap: "gl_knt02", mapRotation: { maps: [{ mapId: "gl_cas02", minutes: 10 }] } },
    recentIds: [],
  });
  assert.equal(opts[0].value, "gl_knt02");
  assert.equal(opts[0].recommended, true);
  assert.equal(opts[1].value, "gl_cas02");
  // Same-region MVP map gl_chyard beats unrelated prt_fild08
  const idxChyard = opts.findIndex((o) => o.value === "gl_chyard");
  const idxPrt = opts.findIndex((o) => o.value === "prt_fild08");
  assert.ok(idxChyard < idxPrt);
  assert.equal(opts[idxChyard].badge, "MVP");
});

test("inferSkillUse and buildSkillOptions prioritize unadded active learned skills and classify accurately", () => {
  assert.equal(S.inferSkillUse("AL_HEAL").use, "heal");
  assert.equal(S.inferSkillUse("SN_SIGHT").use, "buff");
  assert.equal(S.inferSkillUse("AL_TELEPORT").use, "escape");
  assert.equal(S.inferSkillUse("AC_DOUBLE").use, "attack");
  assert.equal(S.isPassiveSkill("AC_OWL"), true);

  const opts = S.buildSkillOptions({
    catalogs: sampleCatalogs,
    snapshot: { learnedSkills: { AC_DOUBLE: 10, SN_SIGHT: 10, AC_OWL: 10 } },
    draft: { skills: [{ skill: "AC_DOUBLE", lv: 10, use: "attack" }] },
  });
  // Unadded active learned skill (SN_SIGHT) should rank #1 ahead of already-added AC_DOUBLE and passive AC_OWL
  assert.equal(opts[0].value, "SN_SIGHT");
  assert.equal(opts[0].inferredUse, "buff");
  assert.equal(opts[1].value, "AC_DOUBLE");
  const idxOwl = opts.findIndex((o) => o.value === "AC_OWL");
  assert.ok(idxOwl > 1);
  assert.equal(opts[idxOwl].badge, "被動");
});

test("classifySkillCategory and groupSkillRulesByCategory group solo/ensemble songs, fields, endows, and attacks accurately", () => {
  assert.equal(S.classifySkillCategory("BA_POEMBRAGI").id, "solo_song");
  assert.equal(S.classifySkillCategory("DC_SERVICEFORYOU").id, "solo_song");
  assert.equal(S.classifySkillCategory("BD_ADAPTATION").id, "solo_song");
  assert.equal(S.classifySkillCategory("BD_DRUMBATTLEFIELD").id, "ensemble_song");
  assert.equal(S.classifySkillCategory("CG_MOONLIT").id, "ensemble_song");
  assert.equal(S.classifySkillCategory("SA_LANDPROTECTOR").id, "field");
  assert.equal(S.classifySkillCategory("SA_VOLCANO").id, "field");
  assert.equal(S.classifySkillCategory("PF_FOGWALL").id, "field");
  assert.equal(S.classifySkillCategory("SA_FLAMELAUNCHER").id, "endow");
  assert.equal(S.classifySkillCategory("PR_ASPERSIO").id, "endow");
  assert.equal(S.classifySkillCategory("AS_ENCHANTPOISON").id, "endow");
  assert.equal(S.classifySkillCategory("HT_ANKLESNARE").id, "trap");
  assert.equal(S.classifySkillCategory("SA_DISPELL").id, "debuff");
  assert.equal(S.classifySkillCategory("WZ_STORMGUST").id, "aoe_attack");
  assert.equal(S.classifySkillCategory("AC_DOUBLE").id, "attack");

  const rules = [
    { skill: "AC_DOUBLE", lv: 10, use: "attack" },
    { skill: "SA_FLAMELAUNCHER", lv: 5, use: "buff" },
    { skill: "SA_LANDPROTECTOR", lv: 5, use: "buff" },
    { skill: "BD_DRUMBATTLEFIELD", lv: 5, use: "buff" },
    { skill: "BA_POEMBRAGI", lv: 10, use: "buff" },
    { skill: "SA_VOLCANO", lv: 5, use: "buff" },
  ];
  const groups = S.groupSkillRulesByCategory(rules);
  assert.deepEqual(Array.from(groups, (g) => g.category.id), ["solo_song", "ensemble_song", "field", "endow", "attack"]);
  const fieldGroup = groups.find((g) => g.category.id === "field");
  assert.deepEqual(Array.from(fieldGroup.items, (x) => x.index), [2, 5]);

  const richCatalogs = {
    skills: {
      BA_POEMBRAGI: "布萊奇之詩",
      BD_DRUMBATTLEFIELD: "戰鼓震天",
      SA_LANDPROTECTOR: "地元素領域",
      SA_FLAMELAUNCHER: "火屬性附加",
    },
  };
  const skillOpts = S.buildSkillOptions({
    catalogs: richCatalogs,
    snapshot: { learnedSkills: { BA_POEMBRAGI: 10, BD_DRUMBATTLEFIELD: 5, SA_LANDPROTECTOR: 5, SA_FLAMELAUNCHER: 5 } },
    draft: { skills: [] },
  });
  const bragi = skillOpts.find((o) => o.value === "BA_POEMBRAGI");
  const lp = skillOpts.find((o) => o.value === "SA_LANDPROTECTOR");
  const endow = skillOpts.find((o) => o.value === "SA_FLAMELAUNCHER");
  assert.equal(bragi.category, "solo_song");
  assert.ok(bragi.tags.includes("cat:solo_song"));
  assert.equal(lp.groupLabel, "領域／障壁");
  assert.equal(endow.groupLabel, "屬性附加");
  assert.ok(S.scoreTextMatch("智者領域", lp.label, [lp.subtitle, ...lp.searchFields]) > 0);
  assert.ok(S.scoreTextMatch("附加", endow.label, [endow.subtitle, ...endow.searchFields]) > 0);
});

test("buildEquipOptions filters and prioritizes items matching requested equip slot", () => {
  const inventory = [
    { uid: 1, itemId: 547, refine: 0, cards: [], qty: 50 }, // potion
    { uid: 2, itemId: 1722, refine: 7, cards: [4069], qty: 1 }, // bow (weapon)
    { uid: 3, itemId: 1751, refine: 0, cards: [], qty: 1000 }, // silver arrow (ammo)
    { uid: 4, itemId: 2104, refine: 4, cards: [], qty: 1 }, // buckler (shield)
    { uid: 5, itemId: 1222, refine: 6, cards: [], qty: 1 }, // damascus dagger
  ];

  const weapons = S.buildEquipOptions({ slot: "weapon", inventory, catalogs: sampleCatalogs, job: "sniper" });
  assert.equal(weapons[0].value, ""); // keep "don't change" at top
  assert.equal(weapons[1].value, "2"); // +7 bow with card
  assert.equal(weapons[1].recommended, true);

  const ammos = S.buildEquipOptions({ slot: "ammo", inventory, catalogs: sampleCatalogs, job: "sniper" });
  assert.equal(ammos[1].value, "3");
  assert.equal(ammos[1].badge, "箭矢");

  // Assassin dual-wield should also recommend dagger for offhand shield slot
  const sinShields = S.buildEquipOptions({ slot: "shield", inventory, catalogs: sampleCatalogs, job: "assassin_cross" });
  const shieldUids = sinShields.filter((x) => x.recommended).map((x) => x.value);
  assert.ok(shieldUids.includes("4"));
  assert.ok(shieldUids.includes("5"));
});

test("recommendItemsForContext adapts to backpack contents and job", () => {
  const snap = {
    job: "sniper",
    inventory: [
      { uid: 1, itemId: 547, qty: 80 },
      { uid: 2, itemId: 909, qty: 35 },
      { uid: 3, itemId: 4069, qty: 1 },
    ],
  };
  const hpPicks = S.recommendItemsForContext({ mode: "hp", catalogs: sampleCatalogs, snapshot: snap });
  assert.equal(hpPicks[0].id, 547);
  assert.ok(hpPicks[0].reason.includes("80"));

  const sellPicks = S.recommendItemsForContext({ mode: "sell", catalogs: sampleCatalogs, snapshot: snap });
  assert.equal(sellPicks[0].id, 909);

  const storePicks = S.recommendItemsForContext({ mode: "store", catalogs: sampleCatalogs, snapshot: snap });
  assert.equal(storePicks[0].id, 4069);

  const buyPicks = S.recommendItemsForContext({ mode: "townBuy", catalogs: sampleCatalogs, snapshot: snap });
  assert.ok(buyPicks.some((p) => p.id === 1751)); // Silver Arrow for sniper
});

test("recordRecent and loadRecent persist MRU ordering", () => {
  S.recordRecent("map", "gl_knt02");
  S.recordRecent("map", "gl_cas02");
  S.recordRecent("map", "gl_knt02");
  assert.deepEqual([...S.loadRecent("map")], ["gl_knt02", "gl_cas02"]);
});

test("buildMapOptions filters closed maps by worldSwitches unless includeClosed or referenced", () => {
  M.setWorldMeta({
    stages: [
      { stage: 2, ep: "EP 1.5", title: "Stage 2", mapsPattern: "^gl_" },
      { stage: 7, ep: "EP 6.0", title: "Stage 7", mapsPattern: "^ama_" },
      { stage: 11, ep: "EP 10.2", title: "Stage 11", mapsPattern: "^lhz_" },
      { stage: 16, ep: "EP 11.3", title: "Stage 16", mapsPattern: "^abbey" },
    ],
    regionRules: [],
  });
  const maps = [
    { id: "gl_knt02", name: "古城騎士團 2樓", region: "克雷斯特漢姆古城", monsters: [{ id: 1219, name: "深淵騎士", kind: "normal" }] },
    { id: "ama_dun01", name: "天津町 榻榻米迷宮", region: "天津町", monsters: [] },
    { id: "lhz_dun02", name: "活體實驗研究所 2樓", region: "里希塔樂鎮", monsters: [{ id: 1658, name: "伊格尼西姆", kind: "mvp" }] },
    { id: "abbey01", name: "無名島修道院 1樓", region: "無名島", monsters: [] },
  ];
  const catalogs = { maps, mapById: new Map(maps.map((m) => [m.id, m])) };
  const sw7 = { stage: 7, mapRegions: {} };

  const openOnly = S.buildMapOptions({ catalogs, snapshot: {}, draft: { lockMap: "gl_knt02" }, worldSwitches: sw7, includeClosed: false });
  assert.deepEqual([...openOnly.map((o) => o.value)].sort(), ["ama_dun01", "gl_knt02"]);

  // If lockMap happens to be a closed map, keep it visible with "未開放" badge so user notices
  const withClosedLock = S.buildMapOptions({ catalogs, snapshot: {}, draft: { lockMap: "lhz_dun02" }, worldSwitches: sw7, includeClosed: false });
  const lhz = withClosedLock.find((o) => o.value === "lhz_dun02");
  assert.ok(lhz);
  assert.equal(lhz.badge, "未開放");
  assert.equal(withClosedLock.some((o) => o.value === "abbey01"), false);

  // includeClosed: true shows all maps and marks closed ones
  const allMaps = S.buildMapOptions({ catalogs, snapshot: {}, draft: { lockMap: "gl_knt02" }, worldSwitches: sw7, includeClosed: true });
  assert.equal(allMaps.length, 4);
  assert.equal(allMaps.find((o) => o.value === "abbey01").badge, "未開放");
});

test("abbey03 transformed MVP is searchable from cached Boss spawn without promoting its minion", () => {
  const monsters = [{ id: 1873, name: "詛咒蠅", kind: "boss" }];
  const maps = [{ id: "abbey03", name: "修道院 3F", monsters },
    { id: "other", name: "其他", monsters: [{ id: 1872, name: "詛咒蠅王的蒼蠅", kind: "normal" }] }];
  const catalogs = { maps, monsters: [...monsters, { id: 1874, name: "詛咒蠅王" }], mapById: new Map(maps.map(m => [m.id, m])) };
  const draft = { lockMap: "abbey03" };
  const options = S.buildMapOptions({ catalogs, draft, includeClosed: true });
  const abbey = options.find(o => o.value === "abbey03");
  assert.equal(abbey.badge, "MVP");
  assert.ok(abbey.tags.includes("mvp"));
  for (const name of ["詛咒蠅", "蒼蠅王", "詛咒蠅王"]) assert.ok(abbey.searchFields.includes(name));
  assert.ok(!options.find(o => o.value === "other").tags.includes("mvp"));
  for (const o of S.buildMonsterOptions({ catalogs, draft })) assert.equal(o.badge, "MVP");
  assert.equal(monsters[0].kind, "boss");
});
