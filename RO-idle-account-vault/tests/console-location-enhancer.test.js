const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../console-location-enhancer.js");

test("formatCompactMinutes formats minutes and hours concisely", () => {
  assert.equal(L.formatCompactMinutes(1), "1分");
  assert.equal(L.formatCompactMinutes(45), "45分");
  assert.equal(L.formatCompactMinutes(60), "1h");
  assert.equal(L.formatCompactMinutes(142), "2h22m");
  assert.equal(L.formatCompactMinutes(269), "4h29m");
});

test("parseMvpStatusLine & summarizeMapMvpEntries classify alive, respawn, unknown, and none accurately", () => {
  const alive = L.parseMvpStatusLine("MVP 活著（死靈騎士）");
  assert.equal(alive.state, "alive");
  assert.deepEqual(alive.names, ["死靈騎士"]);

  const multiGroup = L.parseMvpStatusLine("MVP 活著（暗●十字刺客；2 隻輪流出現：暗●十字刺客、暗●騎士領主）");
  assert.equal(multiGroup.state, "alive");
  assert.deepEqual(multiGroup.names, ["暗●十字刺客"]);

  const respawn = L.parseMvpStatusLine("MVP 重生中，還有約 142 分鐘（塔奧群卡）");
  assert.equal(respawn.state, "respawn");
  assert.equal(respawn.mins, 142);
  assert.deepEqual(respawn.names, ["塔奧群卡"]);

  const unknown = L.parseMvpStatusLine("MVP 還沒開始計時：隊伍第一次到這張圖後才開始重生倒數（巴風特）");
  assert.equal(unknown.state, "unknown");
  assert.deepEqual(unknown.names, ["巴風特"]);

  const none = L.parseMvpStatusLine("這張圖沒有 MVP");
  assert.equal(none.state, "none");

  const sAlive = L.summarizeMapMvpEntries(["MVP 活著（死靈騎士）"]);
  assert.equal(sAlive.state, "alive");
  assert.equal(sAlive.pillText, "● 死靈騎士");

  const sRespawn = L.summarizeMapMvpEntries(["MVP 重生中，還有約 142 分鐘（塔奧群卡）"]);
  assert.equal(sRespawn.state, "respawn");
  assert.equal(sRespawn.pillText, "2h22m · 塔奧群卡");

  const sMixed = L.summarizeMapMvpEntries([
    "MVP 重生中，還有約 90 分鐘（蜂后）",
    "MVP 活著（巴風特）",
  ]);
  assert.equal(sMixed.state, "alive");
  assert.equal(sMixed.pillText, "● 巴風特");
  assert.equal(sMixed.aliveCount, 1);
  assert.equal(sMixed.respawnCount, 1);

  const sNone = L.summarizeMapMvpEntries(["這張圖沒有 MVP"]);
  assert.equal(sNone.state, "none");
  assert.equal(sNone.pillText, "—");
});

test("buildWarpMemoViewModel maps slots, current-map flag, dead guard, and blue gemstone count", () => {
  const snap = {
    mapId: "nif_fild02",
    activity: "hunting",
    warpMemo: [null, "moc_pryd04", "nif_fild02"],
    character: { skills: { AL_WARP: 4 } },
    inventory: [
      { uid: 1, itemId: 717, qty: 12 },
      { uid: 2, itemId: 717, qty: 8 },
      { uid: 3, itemId: 504, qty: 50 },
    ],
  };
  const vm = L.buildWarpMemoViewModel(snap, (id) => ({
    nif_fild02: "尼芙菲姆 鬼峽谷",
    moc_pryd04: "夢羅克金字塔 地下 2樓",
  }[id] || id));
  assert.equal(vm.lv, 4);
  assert.equal(vm.slotCount, 3);
  assert.equal(vm.gems, 20);
  assert.equal(vm.slots[0].mapId, null);
  assert.equal(vm.slots[0].canWarp, false);
  assert.equal(vm.slots[1].mapId, "moc_pryd04");
  assert.equal(vm.slots[1].canWarp, true);
  assert.equal(vm.slots[1].isHere, false);
  assert.equal(vm.slots[2].mapId, "nif_fild02");
  assert.equal(vm.slots[2].isHere, true);
  assert.equal(vm.slots[2].canWarp, false);

  // Dead character cannot warp
  const deadVm = L.buildWarpMemoViewModel({ ...snap, activity: "dead" });
  assert.equal(deadVm.slots[1].canWarp, false);

  // Without AL_WARP returns null
  assert.equal(L.buildWarpMemoViewModel({ ...snap, character: { skills: {} } }), null);
});

test("parseBuffLine extracts concise name, kind, and remaining time from native buff lines", () => {
  assert.deepEqual(L.parseBuffLine("▲ 覺醒藥水（藥水，剩 24 分 10 秒）"), {
    name: "覺醒藥水",
    kind: "藥水",
    remain: "24分10秒",
    raw: "▲ 覺醒藥水（藥水，剩 24 分 10 秒）",
  });
  assert.deepEqual(L.parseBuffLine("▲ 掉寶率 +50%（掉寶率倍增糖，剩 18 分 的掛機時間）"), {
    name: "掉寶率 +50%",
    kind: "掉寶率倍增糖",
    remain: "18分",
    raw: "▲ 掉寶率 +50%（掉寶率倍增糖，剩 18 分 的掛機時間）",
  });
  assert.equal(
    L.parseBuffLine("▲ 演奏中：布萊奇之詩（效果給同圖的隊友，自己沒有）（歌舞，剩 1 分 20 秒）").name,
    "演奏中：布萊奇之詩"
  );
  assert.equal(L.parseBuffLine("（沒有）"), null);
});

test("buildMapPickerCatalog, computeMapWarpFee, and filterMapPickerEntries handle towns, MVPs, warp fees, and monster search", () => {
  const catalog = L.buildMapPickerCatalog({
    marketTowns: { prontera: "普隆德拉", morocc: "夢羅克" },
    roCatalog: [
      {
        id: "prt_fild08",
        name: "普隆德拉南門",
        region: "普隆德拉",
        monsters: [{ id: 1002, name: "波利", kind: "normal" }],
      },
      {
        id: "prt_maze03",
        name: "普隆德拉迷宮森林 3樓",
        region: "普隆德拉",
        monsters: [
          { id: 1039, name: "巴風特", kind: "mvp" },
          { id: 1101, name: "小巴風特", kind: "normal" },
        ],
      },
    ],
    monsterMeta: {
      1002: ["波利", 1, 0, ""],
      1039: ["巴風特", 81, 1, "mvp"],
      1101: ["小巴風特", 57, 1, ""],
    },
    mapDrops: {
      prt_maze03: [[4147, 1, 1], [984, 500, 0]],
    },
    itemLabels: [
      [4147, "巴風特卡片", "card"],
      [984, "神之金屬", "material"],
    ],
  });

  assert.equal(catalog.length, 4);
  const maze = catalog.find((m) => m.id === "prt_maze03");
  const south = catalog.find((m) => m.id === "prt_fild08");
  const prt = catalog.find((m) => m.id === "prontera");
  const moc = catalog.find((m) => m.id === "morocc");

  assert.equal(maze.hasMvp, true);
  assert.equal(maze.feeLv, 57); // excludes MVP Lv.81 per warpFee.ts!
  assert.equal(maze.drops[0].name, "巴風特卡片");
  assert.equal(maze.drops[0].isCard, true);

  // Warp fee calculation: Lv 99 character with saveMap = prontera & memo = prt_maze03 + Blue Gems
  const snap99 = {
    saveMap: "prontera",
    activity: "hunting",
    warpMemo: ["prt_maze03", null, null],
    character: { baseLv: 99, zeny: 2000, skills: { AL_WARP: 4 } },
    inventory: [{ itemId: 717, qty: 10 }],
    config: { autoWarpPortal: true },
  };
  assert.equal(L.computeMapWarpFee(prt, snap99).fee, 0); // saveMap is free
  assert.equal(L.computeMapWarpFee(moc, snap99).fee, 1000); // other town is 1000z
  assert.equal(L.computeMapWarpFee(south, snap99).fee, 0); // map Lv <= 30 is free
  const mazeFee = L.computeMapWarpFee(maze, snap99);
  assert.equal(mazeFee.fee, Math.floor(57 * 57 * 1.5) + 57 * 10); // 5443z
  assert.equal(mazeFee.portalReady, true);
  assert.equal(mazeFee.shortZeny, 0); // portal ready -> no zeny shortfall!

  // Without gems, zeny 2000 < 5443 -> shortZeny > 0
  const noGemFee = L.computeMapWarpFee(maze, { ...snap99, inventory: [] });
  assert.equal(noGemFee.portalReady, false);
  assert.equal(noGemFee.shortZeny, mazeFee.fee - 2000);

  // Base Lv <= 50 is always free
  assert.equal(L.computeMapWarpFee(maze, { ...snap99, character: { baseLv: 50, zeny: 0, skills: {} } }).fee, 0);

  // Filtering by monster name ("巴風特") and tab ("mvp", "town")
  assert.deepEqual(L.filterMapPickerEntries(catalog, { query: "巴風特" }).map((m) => m.id), ["prt_maze03"]);
  assert.deepEqual(L.filterMapPickerEntries(catalog, { tab: "mvp" }).map((m) => m.id), ["prt_maze03"]);
  assert.deepEqual(L.filterMapPickerEntries(catalog, { tab: "town" }).map((m) => m.id).sort(), ["morocc", "prontera"]);

  // Reverse search maps by dropped item name & rank by highest drop rate
  const dropSearchCatalog = L.buildMapPickerCatalog({
    roCatalog: [
      { id: "map_low", name: "低掉率圖", region: "A", monsters: [{ id: 1002, name: "波利", kind: "normal" }] },
      { id: "map_high", name: "高掉率圖", region: "A", monsters: [{ id: 1002, name: "波利", kind: "normal" }] },
    ],
    mapDrops: {
      map_low: [[984, 150, 0]],
      map_high: [[984, 800, 0], [4147, 1, 1]],
    },
    itemLabels: [
      [984, "神之金屬", "material"],
      [4147, "巴風特卡片", "card"],
    ],
  });
  const byOridecon = L.filterMapPickerEntries(dropSearchCatalog, { query: "神之金屬" });
  assert.deepEqual(byOridecon.map((m) => m.id), ["map_high", "map_low"]);
  assert.equal(L.findMatchedDrops(byOridecon[0], "神之金屬")[0].rate, 800);
  assert.deepEqual(L.filterMapPickerEntries(dropSearchCatalog, { query: "巴風特卡片" }).map((m) => m.id), ["map_high"]);
});

test("buildMapPickerCatalog sorts towns outward from Prontera, hunting regions low-to-high starting from Prontera, and maps numerically within each region", () => {
  const ordered = L.buildMapPickerCatalog({
    marketTowns: {
      rachel: "拉赫",
      morocc: "夢羅克",
      prontera: "普隆德拉",
      izlude: "依斯魯得島",
      payon: "斐揚",
    },
    roCatalog: [
      { id: "man_fild02", name: "魔怒克原野 02", region: "魔怒克", monsters: [{ id: 2001, name: "高階怪", lv: 110, kind: "normal" }] },
      { id: "man_fild01", name: "魔怒克原野 01", region: "魔怒克", monsters: [{ id: 2001, name: "高階怪", lv: 110, kind: "normal" }] },
      { id: "prt_sewb4", name: "地下水道 4樓", region: "普隆德拉", monsters: [{ id: 1004, name: "黃金蟲", lv: 56, kind: "normal" }] },
      { id: "prt_fild10", name: "普隆德拉原野 10", region: "普隆德拉", monsters: [{ id: 1003, name: "中階怪", lv: 26, kind: "normal" }] },
      { id: "prt_fild02", name: "普隆德拉原野 02", region: "普隆德拉", monsters: [{ id: 1002, name: "低階怪", lv: 12, kind: "normal" }] },
      { id: "prt_sewb1", name: "地下水道 1樓", region: "普隆德拉", monsters: [{ id: 1001, name: "盜蟲", lv: 11, kind: "normal" }] },
      { id: "gl_knt02", name: "古城騎士團 2樓", region: "克雷斯特漢姆古城", monsters: [{ id: 1502, name: "深淵", lv: 79, kind: "normal" }] },
      { id: "glast_01", name: "克雷斯特漢姆古城", region: "克雷斯特漢姆古城", monsters: [{ id: 1501, name: "古城怪", lv: 48, kind: "normal" }] },
      { id: "gl_knt01", name: "古城騎士團 1樓", region: "克雷斯特漢姆古城", monsters: [{ id: 1502, name: "深淵", lv: 79, kind: "normal" }] },
      { id: "pay_dun00", name: "斐揚洞穴 1樓", region: "斐揚", monsters: [{ id: 1102, name: "殭屍", lv: 18, kind: "normal" }] },
      { id: "pay_fild01", name: "斐揚森林 01", region: "斐揚", monsters: [{ id: 1101, name: "波利", lv: 4, kind: "normal" }] },
    ],
  });

  // 1. Towns first, ordered outward from Prontera
  assert.deepEqual(
    ordered.filter((m) => m.isTown).map((m) => m.id),
    ["prontera", "izlude", "payon", "morocc", "rachel"]
  );

  // 2. Hunting regions: Prontera first, then low-to-high level outward (斐揚 -> 古城 -> 魔怒克)
  const huntRegions = [];
  for (const m of ordered.filter((x) => !x.isTown)) {
    if (huntRegions[huntRegions.length - 1] !== m.region) huntRegions.push(m.region);
  }
  assert.deepEqual(huntRegions, ["普隆德拉", "斐揚", "克雷斯特漢姆古城", "魔怒克"]);

  // 3. Within each region: fields before dungeons, sorted numerically by map ID
  assert.deepEqual(
    ordered.filter((m) => m.region === "普隆德拉").map((m) => m.id),
    ["prt_fild02", "prt_fild10", "prt_sewb1", "prt_sewb4"]
  );
  assert.deepEqual(
    ordered.filter((m) => m.region === "斐揚").map((m) => m.id),
    ["pay_fild01", "pay_dun00"]
  );
  assert.deepEqual(
    ordered.filter((m) => m.region === "克雷斯特漢姆古城").map((m) => m.id),
    ["glast_01", "gl_knt01", "gl_knt02"]
  );
  assert.deepEqual(
    ordered.filter((m) => m.region === "魔怒克").map((m) => m.id),
    ["man_fild01", "man_fild02"]
  );
});

test("collectMapThumbEntriesFromPack and resolveMapThumbCandidate prioritize minimap over scene backdrop and combine base + watch packs", async () => {
  const pngA = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
  const jpgB = new Uint8Array([255, 216, 255, 4, 5, 6]);
  const watchPng = new Uint8Array([137, 80, 78, 71, 9, 8, 7]);
  const watchArchive = new Blob([new Uint8Array([0, 0, 0, 0]), watchPng, jpgB]);

  const entries = L.collectMapThumbEntriesFromPack({
    baseRecord: {
      enabled: true,
      files: new Map([
        ["client/map/gl_knt02.png", new Blob([pngA], { type: "image/png" })],
        ["client/backdrop/map/gl_knt02.jpg", new Blob([jpgB], { type: "image/jpeg" })],
        ["client/backdrop/map/prt_maze03.jpg", { type: "image/jpeg", bytes: jpgB.buffer }],
        ["client/item/501.png", new Blob([pngA], { type: "image/png" })],
        ["client/ui/titlebar_mid.png", new Blob([pngA], { type: "image/png" })],
      ]),
    },
    watchEntries: [
      {
        group: "atlas",
        archive: watchArchive,
        indexTable: {
          "client/map/gl_knt02.png": [4, watchPng.length], // should NOT override base pack
          "client/map/nif_fild02.png": [4, watchPng.length],
          "client/backdrop/map/moc_pryd04.jpg": [4 + watchPng.length, jpgB.length],
          "client/monster/1002.png": [4, watchPng.length],
          "client/audio/bgm01.mp3": [0, 4], // ignored non-UI asset path
        },
      },
    ],
  });

  // Map, monster, and item images are indexed; unrelated UI/audio assets are ignored
  assert.equal(entries.has("client/item/501.png"), true);
  assert.equal(entries.has("client/monster/1002.png"), true);
  assert.equal(entries.has("client/ui/titlebar_mid.png"), false);
  assert.equal(entries.has("client/audio/bgm01.mp3"), false);

  const lookup = (p) => entries.get(p)?.() || null;

  // 1. Both minimap and backdrop exist -> prefer minimap from base pack (not overridden by watch pack)
  const gl = L.resolveMapThumbCandidate("gl_knt02", lookup);
  assert.equal(gl.isScene, false);
  assert.equal(gl.path, "client/map/gl_knt02.png");
  assert.deepEqual(new Uint8Array(await gl.blob.arrayBuffer()), pngA);

  // 2. Only scene backdrop exists -> fallback to backdrop with isScene = true
  const maze = L.resolveMapThumbCandidate("prt_maze03", lookup);
  assert.equal(maze.isScene, true);
  assert.equal(maze.path, "client/backdrop/map/prt_maze03.jpg");
  assert.deepEqual(new Uint8Array(await maze.blob.arrayBuffer()), jpgB);

  // 3. Watch pack (atlas) minimap & backdrop slices resolve cleanly
  const nif = L.resolveMapThumbCandidate("nif_fild02", lookup);
  assert.equal(nif.isScene, false);
  assert.deepEqual(new Uint8Array(await nif.blob.arrayBuffer()), watchPng);

  const moc = L.resolveMapThumbCandidate("moc_pryd04", lookup);
  assert.equal(moc.isScene, true);
  assert.deepEqual(new Uint8Array(await moc.blob.arrayBuffer()), jpgB);

  // 4. Missing map returns null
  assert.equal(L.resolveMapThumbCandidate("prontera", lookup), null);
});

test("classifyRotationStatus keeps short timer in header pill and moves long teammate status to banner", () => {
  const shortTimer = L.classifyRotationStatus("這張還剩 不到 1 分，下一張 夢羅克金字塔 地下 2樓");
  assert.equal(shortTimer.pillText, "剩 不到 1 分");
  assert.equal(shortTimer.bannerText, "");
  assert.equal(shortTimer.isWarn, false);

  const teammate = L.classifyRotationStatus("跟著隊長 P大神官Q 的地圖輪替");
  assert.equal(teammate.pillText, "");
  assert.equal(teammate.bannerText, "跟著隊長 P大神官Q 的地圖輪替");
  assert.equal(teammate.isWarn, false);

  const paused = L.classifyRotationStatus("已暫停（跟著隊長 P大神官Q 的地圖輪替）");
  assert.equal(paused.pillText, "");
  assert.equal(paused.isWarn, true);

  // Alive-only filter button MUST stay visible while active even if aliveTotal drops to 0 or equals total
  assert.equal(L.shouldShowAliveFilterButton({ mvpOpen: true, mvpAliveOnly: true, aliveTotal: 0, total: 12 }), true);
  assert.equal(L.shouldShowAliveFilterButton({ mvpOpen: true, mvpAliveOnly: true, aliveTotal: 12, total: 12 }), true);
  assert.equal(L.shouldShowAliveFilterButton({ mvpOpen: true, mvpAliveOnly: false, aliveTotal: 0, total: 12 }), false);
  assert.equal(L.shouldShowAliveFilterButton({ mvpOpen: true, mvpAliveOnly: false, aliveTotal: 3, total: 12 }), true);
  assert.equal(L.shouldShowAliveFilterButton({ mvpOpen: false, mvpAliveOnly: true, aliveTotal: 0, total: 12 }), false);
});

test("buildMonsterDetailModel and buildItemDetailModel assemble stats, element weaknesses, drops, and reverse sources", () => {
  const catalogs = {
    roCatalog: [
      {
        id: "prt_maze03",
        name: "普隆德拉迷宮森林 3樓",
        region: "普隆德拉",
        monsters: [{ id: 1039, name: "巴風特", kind: "mvp", respawn: [7200, 600] }],
      },
    ],
    dropCatalog: {
      monsters: {
        1039: ["巴風特", 81, 2, 1, "dark", "demon", "large", [[4147, 1, 1], [1466, 200, 0], [984, 5000, 2]]],
      },
      items: {
        4147: ["巴風特卡片", "card", 10, 1, 0],
        1466: ["新月槍", "equipment", 10, 250, 1],
        984: ["神之金屬", "material", 500, 20, 0],
      },
    },
    monsterDetails: {
      1039: [668000, 3220, 4040, 35, 45, 3, 107250, 37895, 53625, 201, 233, 2, 768, 100, 0, [110, 152, 85, 85, 120, 95]],
    },
    itemDetails: {
      4147: { desc: "命中 -10，普通攻擊擴散 3x3 格", slotType: "weapon" },
      1466: { desc: "雙手矛，對惡魔系增傷", atk: 180, wLv: 4, slots: ["weapon"], refineable: 1 },
    },
    equipReq: {
      jobSets: [["knight", "crusader"]],
      items: { 1466: [48, 0, "2hSpear"] },
    },
    jobLabels: { knight: "騎士", crusader: "十字軍" },
  };

  const mob = L.buildMonsterDetailModel(1039, catalogs);
  assert.equal(mob.name, "巴風特");
  assert.equal(mob.kind, "mvp");
  assert.equal(mob.hp, 668000);
  assert.equal(mob.elementLabel, "暗");
  assert.equal(mob.elementLv, 3);
  assert.equal(mob.elementMods.find((e) => e.element === "holy").pct, 175); // Dark 3 weak to Holy 175%
  assert.equal(mob.drops.length, 2);
  assert.equal(mob.drops[0].isCard, true);
  assert.equal(mob.drops[0].rateText, "0.01%");
  assert.equal(mob.mvpDrops.length, 1);
  assert.equal(mob.mvpDrops[0].rateText, "50%");
  assert.equal(mob.maps[0].id, "prt_maze03");
  assert.match(mob.maps[0].respawnText, /2 小時/);

  const card = L.buildItemDetailModel(4147, catalogs);
  assert.equal(card.categoryLabel, "卡片");
  assert.equal(card.slotTypeLabel, "武器");
  assert.match(card.desc, /3x3/);
  assert.equal(card.sources.length, 1);
  assert.equal(card.sources[0].monsterId, 1039);
  assert.equal(card.sources[0].maps[0].id, "prt_maze03");

  const spear = L.buildItemDetailModel(1466, catalogs);
  assert.equal(spear.atk, 180);
  assert.equal(spear.cardSlots, 1);
  assert.equal(spear.weaponTypeLabel, "雙手矛");
  assert.equal(spear.jobsLabel, "騎士、十字軍");
});
