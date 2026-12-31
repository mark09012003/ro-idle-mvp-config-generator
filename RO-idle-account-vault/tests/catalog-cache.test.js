const test = require("node:test");
const assert = require("node:assert/strict");

const CC = require("../catalog-cache.js");

const SAMPLE_PACK_SRC = `
var e={version:1,items:[
  {id:501,name:\`Item501\`,weight:7,buy:50,sell:25,category:\`consumable\`,effect:{healHp:[45,65]}},
  {id:1010,name:\`Metal1\`,weight:10,buy:200,sell:100,category:\`material\`},
  {id:1011,name:\`Metal2\`,weight:10,buy:1000,sell:500,category:\`material\`},
  {id:1104,name:\`Blade\`,weight:70,buy:1000,sell:500,category:\`equipment\`,slots:[\`weapon\`],weaponType:\`1hSword\`,weaponLevel:1,equipLevel:2,jobs:\`swordman.knight\`.split(\`.\`),cardSlots:3,refineable:!0},
  {id:2101,name:\`Shield\`,weight:30,buy:500,sell:250,category:\`equipment\`,slots:[\`shield\`],equipLevel:1,jobs:\`all\`,cardSlots:0,refineable:!0},
  {id:1750,name:\`Arrow0\`,weight:.1,buy:1,sell:0,category:\`ammo\`},
  {id:4001,name:\`CardA\`,weight:1,buy:20,sell:10,category:\`card\`,noTrade:!0}
],monsters:[
  {id:1002,name:\`MobA\`,lv:1,behavior:\`passive\`,element:\`water\`,race:\`plant\`,size:\`medium\`,drops:[{itemId:501,rate:7e3}],card:{itemId:4001,rate:1}},
  {id:1304,name:\`MobExempt\`,lv:55,behavior:\`aggressive\`,element:\`poison\`,race:\`insect\`,size:\`large\`,drops:[]},
  {id:1115,name:\`BossA\`,lv:65,boss:\`mvp\`,behavior:\`aggressive\`,element:\`fire\`,race:\`brute\`,size:\`large\`,drops:[{itemId:1010,rate:2300}],mvpDrops:[{itemId:1011,rate:5e3}]}
],maps:[
  {id:\`town_a\`,name:\`TownA\`,type:\`town\`,spawns:[]},
  {id:\`gld_dun01\`,name:\`GuildDun1\`,type:\`dungeon\`,spawns:[{monsterId:1002,count:10},{monsterId:1304,count:5}],timed:[{monsterId:1115,count:1,respawnMs:288e5,varianceMs:6e5}]}
],skills:[
  {id:\`AL_BLESSING\`,name:\`SkillBless\`,kind:\`support\`,maxLv:10},
  {id:\`NPC_EARTHQUAKE\`,name:\`SkillEq\`,kind:\`attack\`,maxLv:10}
],shops:[
  {id:\`MetalNpc\`,town:\`town_a\`,name:\`ShopM\`,items:[{itemId:1010,price:200},{itemId:1011,price:1000},{itemId:1750,price:1}]}
],refine:JSON.parse(\`{"weapon":{"1":[{"rate":100,"price":50,"material":1010,"materialName":"Metal1"}]},"armor":[{"rate":100,"price":2000,"material":1011,"materialName":"Metal2"}]}\`),refineServices:{town_a:{npc:\`Smith\`,name:\`Smith\`}}};export{e as t};
`;

const SAMPLE_PET_SRC = `
var x={adrenaline:\`StatusAdr\`,aeterna:\`StatusAet\`};
var y={vitFood3:{id:\`vitFood3\`,name:\`BuffVit3\`,bonuses:{}}};
`;

const SAMPLE_GAMEPLAY_SRC = `
var O=[{name:\`RegionGuild\`,match:/^gld_dun/},{name:\`RegionTown\`,match:/^town_/}];
`;

test("CatalogCache hashMask matches playpq.com FNV-1a/Murmur format", () => {
  assert.match(CC.hashMask("item/501"), /^#[0-9A-Z]{7}$/);
  assert.equal(CC.hashMask("item/501"), "#0S0TTBY");
  assert.equal(CC.hashMask("monster/1002"), "#1R7OPHB");
  assert.equal(CC.hashMask("skill/AL_BLESSING"), "#1NNZ6X1");
  assert.equal(CC.hashMask("map/gld_dun01"), "#0KX7P68");
});

test("CatalogCache parses JS data literals without eval and builds unpatched hash-coded catalogs", () => {
  const pack = CC.parsePackAsset(SAMPLE_PACK_SRC);
  const petLabels = CC.parsePetStatusAndBuffLabels(SAMPLE_PET_SRC);
  const regionRules = CC.parseRegionRulesFromGameplay(SAMPLE_GAMEPLAY_SRC);

  assert.equal(pack.items.length, 7);
  assert.deepEqual(pack.items.find(x => x.id === 1104).jobs, ["swordman", "knight"]);
  assert.equal(pack.monsters.length, 3);
  assert.equal(pack.maps.length, 2);
  assert.equal(petLabels.statuses.adrenaline, "StatusAdr");
  assert.equal(petLabels.buffs.vitFood3, "BuffVit3");
  assert.equal(CC.regionOfMap("gld_dun01", regionRules), "RegionGuild");

  // Unpatched (no local resource pack) -> every name masked to #XXXXXXX hash code
  const unpatched = CC.buildAllCatalogs(pack, petLabels, new Set(), regionRules);
  assert.equal(unpatched.meta.patched, false);
  assert.deepEqual(unpatched.itemLabels.find(x => x[0] === 501), [501, CC.hashMask("item/501"), "hp"]);
  assert.equal(unpatched.monsterLabels["1002"], CC.hashMask("monster/1002"));
  assert.equal(unpatched.skillLabels["AL_BLESSING"], CC.hashMask("skill/AL_BLESSING"));
  assert.equal(unpatched.roCatalog[0].name, CC.hashMask("map/gld_dun01"));
  assert.equal(unpatched.roCatalog[0].region, CC.hashMask("region/RegionGuild"));
  assert.equal(unpatched.marketTowns.town_a, CC.hashMask("map/town_a"));
  assert.equal(unpatched.logEventLabels.statuses.adrenaline, CC.hashMask("status/adrenaline"));
  assert.equal(unpatched.toolsCatalog.steps["1"][0][1], CC.hashMask("item/1010"));
});

test("CatalogCache unlocks real names when local resource pack paths match and honors exempt sets", () => {
  const pack = CC.parsePackAsset(SAMPLE_PACK_SRC);
  const petLabels = CC.parsePetStatusAndBuffLabels(SAMPLE_PET_SRC);
  const regionRules = CC.parseRegionRulesFromGameplay(SAMPLE_GAMEPLAY_SRC);

  // Unlock all non-exempt assets (deliberately omit exempt monster 1304 and exempt skill NPC_EARTHQUAKE)
  const unlocked = new Set([
    "avatar/manifest.json",
    "client/item/501.png",
    "client/item/1010.png",
    "client/item/1011.png",
    "client/item/1104.png",
    "client/item/2101.png",
    "client/item/1750.png",
    "client/item/4001.png",
    "client/monster/1002.png",
    "client/monster/1115.png",
    "client/skill/AL_BLESSING.png",
    "client/backdrop/map/town_a.jpg",
    "client/backdrop/map/gld_dun01.jpg",
  ]);

  const patched = CC.buildAllCatalogs(pack, petLabels, unlocked, regionRules);
  assert.equal(patched.meta.patched, true);
  assert.equal(patched.meta.maskedItems, 0);
  assert.equal(patched.meta.maskedMonsters, 0); // exempt 1304 cleared
  assert.equal(patched.meta.maskedSkills, 0); // exempt NPC_EARTHQUAKE cleared
  assert.equal(patched.meta.maskedMaps, 0);

  assert.deepEqual(patched.itemLabels.find(x => x[0] === 501), [501, "Item501", "hp"]);
  assert.equal(patched.monsterLabels["1002"], "MobA");
  assert.equal(patched.monsterLabels["1304"], "MobExempt");
  assert.equal(patched.skillLabels["AL_BLESSING"], "SkillBless");
  assert.equal(patched.skillLabels["NPC_EARTHQUAKE"], "SkillEq");
  assert.equal(patched.roCatalog[0].name, "GuildDun1");
  assert.equal(patched.roCatalog[0].region, "RegionGuild");
  assert.equal(patched.marketTowns.town_a, "TownA");
  assert.equal(patched.logEventLabels.statuses.adrenaline, "StatusAdr");
  assert.equal(patched.logEventLabels.buffs.vitFood3, "BuffVit3");
  assert.equal(patched.logEventLabels.buffs.AL_BLESSING, "SkillBless");
  assert.equal(patched.marketSlots["1104"], 3);
  assert.equal(patched.dropCatalog.items["1104"][4], 3);
  assert.equal(patched.dropCatalog.items["2101"][4], 0);
  assert.equal(patched.toolsCatalog.weapon["1104"][0], "Blade");
  assert.equal(patched.toolsCatalog.metalShop.shop, "MetalNpc");
  assert.deepEqual(patched.mailItems.noTradeIds, [4001]);
  assert.deepEqual(patched.equipReq.items["1104"], [2, 0, "1hSword"]);
});

test("CatalogCache extracts asset filenames and watch manifest from index bundle", () => {
  const html = `<script type="module" src="/assets/index-DlIW6HJ1.js"></script>`;
  const idx = `import "./pack-nNYFNRc0.js"; import "./pet-Dg2NToCs.js"; import "./gameplay-BXmk44GE.js"; var ad={atlas:{size:100,offset:10,length:20,count:2,digest:\`abc\`}},ld=\`playpq-watch-v1\`;`;
  const names = CC.extractAssetFilenamesFromIndex(html, idx);
  assert.deepEqual(names, {
    indexFile: "index-DlIW6HJ1.js",
    packFile: "pack-nNYFNRc0.js",
    petFile: "pet-Dg2NToCs.js",
    gameplayFile: "gameplay-BXmk44GE.js",
  });
  const wm = CC.parseWatchManifestFromIndex(idx);
  assert.deepEqual(wm, { atlas: { size: 100, offset: 10, length: 20, count: 2, digest: "abc" } });
});

test("legacy drop rows resolve same-name axes by slots without overriding explicit zero", () => {
  const ctx = require("../item-context-menu.js");
  const items = {1351: ["巨斧", "equipment", 0, 0], 1352: ["巨斧", "equipment", 0, 0], 2101: ["盾", "equipment", 0, 0, 0]};
  CC.restoreDropSlots(items, {1351: 3, 1352: 4, 2101: 2});
  assert.equal(items[2101][4], 0);
  const index = ctx.buildItemLookupIndex([], {items});
  assert.equal(ctx.matchItemNameFromText("巨斧 [4] ×1", index).id, 1352);
  assert.equal(ctx.matchItemNameFromText("巨斧 [3] ×1", index).id, 1351);
  assert.equal(ctx.matchItemNameFromText("巨斧", index).variants.length, 2);
});

test("CatalogCache parses jobs, homunculi, and gameplay stages with resource-pack masking", () => {
  const gpSrc = `function ie(){return 8}var m={stage:ie(),mapRegions:{RegionA:!0,RegionB:!1}};var y=[{stage:1,date:\`2002-08\`,ep:\`EP 1.0\`,title:\`TitleA\`,sure:!0,maps:/^(town_a|fld_a)/},{stage:2,date:\`2002-12\`,ep:\`EP 1.5\`,title:\`TitleB\`,sure:!0,maps:/^fld_b/}];`;
  const stages = CC.parseContentStagesFromGameplay(gpSrc);
  assert.equal(stages.length, 2);
  assert.equal(stages[0].ep, "EP 1.0");
  assert.equal(stages[1].title, "TitleB");
  const sw = CC.parseWorldSwitchesFromGameplay(gpSrc);
  assert.equal(sw.mapRegions.RegionB, false);

  const pack = {
    items: [{ id: 601, name: "WingA", category: "consumable" }],
    monsters: [{ id: 1002, name: "MobA", lv: 1, drops: [] }],
    maps: [{ id: "fld_a", name: "MapA", spawns: [] }],
    jobs: [{ id: "whitesmith", name: "JobWS" }, { id: "lord_knight", name: "JobLK" }],
    skills: [{ id: "HLIF_HEAL", name: "HealSkill" }],
    homunculi: [{ id: 6001, key: "Lif", name: "HomunLif" }],
    shops: [],
    refine: {},
    refineServices: {},
  };
  const regionRules = [["RegionA", /^fld_a/], ["RegionB", /^fld_b/]];

  // Unpatched: jobs, homuns, stage titles, regions all masked
  const unpatched = CC.buildAllCatalogs(pack, { statuses: {}, buffs: {} }, new Set(), regionRules, stages, sw);
  assert.equal(unpatched.jobLabels.whitesmith, CC.hashMask("job/whitesmith"));
  assert.equal(unpatched.homunLabels.HLIF, CC.hashMask("homun/6001"));
  assert.equal(unpatched.worldMeta.stages[0].title, "");
  assert.equal(unpatched.worldMeta.stages[0].ep, "EP 1.0");
  assert.equal(unpatched.worldMeta.defaultSwitches.mapRegionsHashed[CC.hashMask("region/RegionB")], false);

  // Patched with avatar/manifest.json + map/skill/monster/item paths: all unlocked
  const unlocked = new Set([
    "avatar/manifest.json",
    "client/item/601.png",
    "client/monster/1002.png",
    "client/skill/HLIF_HEAL.png",
    "client/backdrop/map/fld_a.jpg",
  ]);
  const patched = CC.buildAllCatalogs(pack, { statuses: {}, buffs: {} }, unlocked, regionRules, stages, sw);
  assert.equal(patched.jobLabels.whitesmith, "JobWS");
  assert.equal(patched.homunLabels.HLIF, "HomunLif");
  assert.equal(patched.worldMeta.stages[0].title, "TitleA");
  assert.equal(patched.worldMeta.regionRules[0][0], "RegionA");
});

test("CatalogCache.buildAllCatalogs exposes monsterDetails and itemDetails for map/monster/item inspection", () => {
  const pack = {
    items: [
      { id: 4140, name: "深淵騎士卡片", category: "card", desc: "對首領階級增傷 25%", slotType: "weapon", weight: 1, sell: 10 },
      { id: 1128, name: "海東劍", category: "equipment", desc: "單手劍", atk: 115, def: 3, weaponLevel: 3, slots: ["weapon"], refineable: true, cardSlots: 2, equipLevel: 27, jobs: ["knight"], weight: 90, sell: 10000 },
    ],
    monsters: [
      {
        id: 1219,
        name: "深淵騎士",
        lv: 85,
        hp: 34500,
        atk: [900, 1200],
        def: 55,
        mdef: 20,
        element: "dark",
        elementLv: 4,
        race: "demihuman",
        size: "large",
        behavior: "aggressive",
        boss: "boss",
        range: 2,
        attackDelay: 900,
        walkSpeed: 150,
        baseExp: 12000,
        jobExp: 8000,
        stats: { str: 90, agi: 80, vit: 70, int: 40, dex: 110, luk: 30 },
        drops: [{ itemId: 1128, rate: 250 }],
        card: { itemId: 4140, rate: 1 },
      },
    ],
    maps: [{ id: "gl_knt02", name: "克雷斯特漢姆古城 2樓", spawns: [{ monsterId: 1219, count: 10 }] }],
    jobs: [{ id: "knight", name: "騎士" }],
    skills: [],
    shops: [],
    refine: {},
    refineServices: {},
  };
  const unlocked = new Set(["avatar/manifest.json", "client/item/4140.png", "client/item/1128.png", "client/monster/1219.png", "client/map/gl_knt02.png"]);
  const built = CC.buildAllCatalogs(pack, { statuses: {}, buffs: {} }, unlocked);

  assert.equal(built.monsterDetails["1219"][0], 34500); // hp
  assert.equal(built.monsterDetails["1219"][1], 900); // atkMin
  assert.equal(built.monsterDetails["1219"][2], 1200); // atkMax
  assert.equal(built.monsterDetails["1219"][5], 4); // elementLv
  assert.equal(built.monsterDetails["1219"][9], 85 + 110); // hit = lv + dex
  assert.equal(built.monsterDetails["1219"][10], 85 + 80); // flee = lv + agi

  assert.equal(built.itemDetails["4140"].slotType, "weapon");
  assert.match(built.itemDetails["4140"].desc, /25%/);
  assert.equal(built.itemDetails["1128"].atk, 115);
  assert.equal(built.itemDetails["1128"].wLv, 3);
  assert.equal(built.itemDetails["1128"].refineable, 1);
});

test("CatalogCache keeps generic statuses/buffs/homunculi unlocked when only supplemental new-job skills are missing, and resolves SLOT_TICKET_ID fallback", () => {
  const pack = {
    items: [
      { id: 900016, name: "健身房會員券", category: "etc" },
      { id: 900045, name: "角色欄位擴充券", category: "etc" },
    ],
    monsters: [{ id: 1002, name: "波利", lv: 1, drops: [] }],
    maps: [{ id: "prontera", name: "普隆德拉", type: "town", spawns: [] }],
    jobs: [{ id: "gunslinger", name: "神槍手" }],
    skills: [
      { id: "AL_BLESSING", name: "天使之賜福", kind: "support", maxLv: 10 },
      { id: "GS_RAPIDSHOWER", name: "五連擊", kind: "attack", maxLv: 10 },
    ],
    homunculi: [{ id: "lif", name: "麗芙" }],
    shops: [],
    refine: {},
    refineServices: {},
  };
  const petLabels = { statuses: { adrenaline: "速度激發" }, buffs: { vitFood3: "體力料理" } };
  // Base pack installed (has AL_BLESSING + GYM_PASS 900016 + avatar/manifest.json), but supplemental jobs pack NOT yet installed
  const unlocked = new Set([
    "avatar/manifest.json",
    "client/item/900016.png",
    "client/monster/1002.png",
    "client/skill/AL_BLESSING.png",
    "client/map/prontera.png",
  ]);
  const built = CC.buildAllCatalogs(pack, petLabels, unlocked);
  assert.equal(built.jobLabels.gunslinger, "神槍手");
  assert.equal(built.skillLabels.AL_BLESSING, "天使之賜福");
  assert.equal(built.skillLabels.GS_RAPIDSHOWER, CC.hashMask("skill/GS_RAPIDSHOWER"));
  assert.equal(built.logEventLabels.statuses.adrenaline, "速度激發");
  assert.equal(built.logEventLabels.buffs.vitFood3, "體力料理");
  assert.equal(built.homunLabels.lif, "麗芙");
  assert.equal(built.itemLabels.find((r) => r[0] === 900045)[1], "角色欄位擴充券");

  // Modulepreload fallback in extractAssetFilenamesFromIndex
  const htmlOnly = `<script type="module" src="/assets/index-AAA111.js"></script><link rel="modulepreload" href="/assets/pack-BBB222.js"><link rel="modulepreload" href="/assets/pet-CCC333.js"><link rel="modulepreload" href="/assets/gameplay-DDD444.js">`;
  assert.deepEqual(CC.extractAssetFilenamesFromIndex(htmlOnly, ""), {
    indexFile: "index-AAA111.js",
    packFile: "pack-BBB222.js",
    petFile: "pet-CCC333.js",
    gameplayFile: "gameplay-DDD444.js",
  });
});
