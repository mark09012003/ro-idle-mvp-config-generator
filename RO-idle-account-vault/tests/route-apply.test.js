const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const zlib = require("node:zlib");

const RouteApply = require("../route-apply.js");

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { name, content, deflate = true } of entries) {
    const nameBytes = Buffer.from(name, "utf8");
    const rawBytes = Buffer.from(content, "utf8");
    const compBytes = deflate ? zlib.deflateRawSync(rawBytes) : rawBytes;
    const method = deflate ? 8 : 0;
    const crc = crc32(rawBytes);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compBytes.length, 18);
    localHeader.writeUInt32LE(rawBytes.length, 22);
    localHeader.writeUInt16LE(nameBytes.length, 26);
    localParts.push(localHeader, nameBytes, compBytes);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compBytes.length, 20);
    centralHeader.writeUInt32LE(rawBytes.length, 24);
    centralHeader.writeUInt16LE(nameBytes.length, 28);
    centralHeader.writeUInt32LE(offset, 42);
    centralParts.push(centralHeader, nameBytes);

    offset += localHeader.length + nameBytes.length + compBytes.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

function makeProfile(name, mapId, overrides = {}) {
  const hasPartyAssist = Object.prototype.hasOwnProperty.call(overrides, "partyAssist");
  const partyFields = hasPartyAssist
    ? (overrides.partyAssist === undefined ? {} : { partyAssist: overrides.partyAssist })
    : { partyAssist: true, partyAssistSkipEscape: true };
  return {
    format: "ro-idle-autoconfig",
    version: 1,
    name,
    job: "",
    sections: overrides.sections || ["map", "macros", "party"],
    config: {
      lockMap: mapId,
      targets: { priority: "arrival", minLv: 1, maxLv: 99, avoidAggressive: false, whitelist: [1087], blacklist: [] },
      monsterRules: [{ monsterId: 1087, action: "priority" }],
      macros: overrides.macros || [{ cond: [{ noBuff: "AL_INCAGI" }], steps: [{ do: "map", mapId }] }],
      ...partyFields,
      ...(overrides.extraConfig || {}),
    },
  };
}

test("unzipEntries + parseRoutePackage parses 3-mode UTF-8 ZIP (deflate + stored + junk)", async () => {
  const zip = buildZip([
    { name: "帶隊角色/02.ro-idle.json", content: JSON.stringify(makeProfile("02", "gef_dun02")), deflate: true },
    { name: "帶隊角色/01.ro-idle.json", content: JSON.stringify(makeProfile("01", "gef_fild10")), deflate: false },
    {
      name: "輔助角色/01.ro-idle.json",
      content: JSON.stringify(makeProfile("01", "gef_fild10", {
        sections: ["map", "macros"],
        partyAssist: undefined,
        macros: [{ cond: [{ partyBelow: 3 }], steps: [{ do: "map", mapId: "gef_dun02" }] }],
      })),
      deflate: true,
    },
    {
      name: "協助角色/01.ro-idle.json",
      content: JSON.stringify(makeProfile("01", "gef_fild10", {
        macros: [{ cond: [{ partyBelow: 3 }], steps: [{ do: "map", mapId: "gef_dun02" }] }],
      })),
      deflate: true,
    },
    { name: "__MACOSX/帶隊角色/._01.ro-idle.json", content: "junk", deflate: false },
  ]);

  const files = await RouteApply.unzipEntries(zip);
  assert.equal(files.length, 4);

  const pack = await RouteApply.parseRoutePackage(files, "RO-idle_MVP_route_三種模式.zip");
  assert.equal(pack.kind, "multi");
  assert.deepEqual(pack.roles.output.map((e) => e.name), ["01", "02"]);
  assert.deepEqual(pack.roles.support.map((e) => e.name), ["01"]);
  assert.deepEqual(pack.roles.assist.map((e) => e.name), ["01"]);
  assert.equal(pack.summary.roleCounts.output, 2);
  assert.ok(pack.batchId.length >= 16);
});

test("parseRoutePackage handles single-mode ZIP and detects role", async () => {
  const zip = buildZip([
    {
      name: "01.ro-idle.json",
      content: JSON.stringify(makeProfile("01", "gef_fild10", {
        sections: ["map", "macros"],
        partyAssist: undefined,
        macros: [{ cond: [{ partyBelow: 3 }], steps: [{ do: "map", mapId: "gef_dun02" }] }],
      })),
      deflate: true,
    },
    {
      name: "02.ro-idle.json",
      content: JSON.stringify(makeProfile("02", "gef_dun02", {
        sections: ["map", "macros"],
        partyAssist: undefined,
        macros: [{ cond: [{ partyBelow: 3 }], steps: [{ do: "profile", name: "01" }] }],
      })),
      deflate: true,
    },
  ]);

  const files = await RouteApply.unzipEntries(zip);
  const pack = await RouteApply.parseRoutePackage(files, "RO-idle_MVP_route.zip");
  assert.equal(pack.kind, "single");
  assert.equal(pack.detectedSingleRole, "support");
  assert.deepEqual(pack.roles.single.map((e) => e.name), ["01", "02"]);
});

test("mergeAutoconfigOntoBase preserves existing skills, recovery, equip, homun, pet, and partySupport", () => {
  const baseConfig = {
    lockMap: "prt_fild08",
    skills: [{ skill: "WS_CARTTERMINATION", lv: 10 }],
    hpPotion: { enabled: true, belowPercent: 60, items: [504] },
    escape: { lowHp: { action: "fly", belowPercent: 25 } },
    equipRules: [{ monsterId: 1087, weapon: "uid-1" }],
    homun: { feedBelow: 30, restWhenStarving: true },
    pet: { autoFeed: true, feedBelow: 40 },
    partyAssist: false,
    partySupport: true,
    partyAssistNames: ["隊友A"],
    targets: { priority: "nearest", minLv: 10, maxLv: 80, avoidAggressive: true, whitelist: [1002], blacklist: [1007], extraFutureFlag: true },
    macros: [{ cond: [], steps: [] }],
  };

  const leaderProfile = makeProfile("01", "gef_fild10");
  const merged = RouteApply.mergeAutoconfigOntoBase(baseConfig, leaderProfile);

  assert.equal(merged.lockMap, "gef_fild10");
  assert.equal(merged.partyAssist, true);
  assert.equal(merged.partyAssistSkipEscape, true);
  assert.deepEqual(merged.skills, baseConfig.skills);
  assert.deepEqual(merged.hpPotion, baseConfig.hpPotion);
  assert.deepEqual(merged.escape, baseConfig.escape);
  assert.deepEqual(merged.equipRules, baseConfig.equipRules);
  assert.deepEqual(merged.homun, baseConfig.homun);
  assert.deepEqual(merged.pet, baseConfig.pet);
  assert.equal(merged.partySupport, true);
  assert.deepEqual(merged.partyAssistNames, ["隊友A"]);
  assert.equal(merged.targets.extraFutureFlag, true);
  assert.deepEqual(merged.targets.whitelist, [1087]);

  // Support profile without "party" section must NOT change partyAssist
  const supportProfile = makeProfile("01", "gef_fild10", { sections: ["map", "macros"], partyAssist: true });
  const mergedSupport = RouteApply.mergeAutoconfigOntoBase(baseConfig, supportProfile);
  assert.equal(mergedSupport.partyAssist, false);
});

test("planProfileOperations cleans stale numeric profiles and enforces 10-slot limit safely", () => {
  const existing = [
    { name: "練功" },
    { name: "買水" },
    { name: "01" },
    { name: "02" },
    { name: "03" },
    { name: "04" },
    { name: "05" },
    { name: "06" },
    { name: "07" },
    { name: "08" },
  ];
  const incoming = ["01", "02", "03", "04"].map((name) => ({ name, profile: makeProfile(name, "gef_fild10") }));

  const plan = RouteApply.planProfileOperations(existing, incoming, { cleanExtraNumeric: true });
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.toDelete, ["05", "06", "07", "08"]);
  assert.deepEqual(plan.keptExisting, ["練功", "買水"]);
  assert.equal(plan.applyName, "01");
  assert.equal(plan.finalCount, 6);

  // Overflow guard: 8 personal profiles + 4 incoming = 12 > 10
  const crowded = Array.from({ length: 8 }, (_, i) => ({ name: `個人${i + 1}` }));
  const overflow = RouteApply.planProfileOperations(crowded, incoming, { cleanExtraNumeric: true });
  assert.equal(overflow.ok, false);
  assert.match(overflow.error, /10 份上限/);

  // Non-numeric incoming profile should NOT delete existing numeric profiles
  const singleCustom = [{ name: "單圖設定", profile: makeProfile("單圖設定", "gef_fild10") }];
  const customPlan = RouteApply.planProfileOperations([{ name: "01" }, { name: "02" }], singleCustom, { cleanExtraNumeric: true });
  assert.equal(customPlan.ok, true);
  assert.deepEqual(customPlan.toDelete, []);
  assert.equal(customPlan.applyName, "單圖設定");
});

test("parseRoutePackage works with real ZIP bytes from index.html fflate if present", async () => {
  const indexHtmlPath = path.resolve(__dirname, "../../index.html");
  if (!fs.existsSync(indexHtmlPath)) return;
  const html = fs.readFileSync(indexHtmlPath, "utf8");
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const fflateCode = scripts.find((code) => code.includes("fflate") && code.includes("zipSync"));
  assert.ok(fflateCode, "fflate script block present in index.html");
  const vm = require("node:vm");
  const ctx = { globalThis: {} };
  vm.runInNewContext(fflateCode, ctx);
  const fflate = ctx.fflate || ctx.globalThis.fflate;
  assert.ok(fflate && typeof fflate.zipSync === "function");

  const zipBytes = fflate.zipSync({
    "帶隊角色/01.ro-idle.json": fflate.strToU8(JSON.stringify(makeProfile("01", "gef_fild10"), null, 2)),
    "帶隊角色/02.ro-idle.json": fflate.strToU8(JSON.stringify(makeProfile("02", "gef_dun02"), null, 2)),
    "輔助角色/01.ro-idle.json": fflate.strToU8(JSON.stringify(makeProfile("01", "gef_fild10", { sections: ["map", "macros"], partyAssist: undefined }), null, 2)),
    "協助角色/01.ro-idle.json": fflate.strToU8(JSON.stringify(makeProfile("01", "gef_fild10"), null, 2)),
  });

  const files = await RouteApply.unzipEntries(zipBytes);
  const pack = await RouteApply.parseRoutePackage(files, "RO-idle_MVP_route_三種模式.zip");
  assert.equal(pack.kind, "multi");
  assert.equal(pack.roles.output.length, 2);
  assert.equal(pack.roles.support.length, 1);
  assert.equal(pack.roles.assist.length, 1);
  assert.equal(pack.summary.isOfficialRotation, false);
  assert.equal(pack.summary.rotationMapCount, 0);
  assert.equal(RouteApply.describePackSummary(pack), "帶隊 2 份 · 輔助 1 份 · 協助 1 份");
});

test("official mapRotation profiles merge mapRotation, detect leader role, and collect rotation maps", async () => {
  const rotationProfile = makeProfile("01", "gef_fild10", {
    macros: [],
    extraConfig: {
      mapRotation: {
        enabled: true,
        maps: [
          { mapId: "gef_fild10", minutes: 10 },
          { mapId: "moc_fild15", minutes: 15 },
        ],
        bossWaitMin: 10,
        leaveAfterMvp: true,
      },
    },
  });

  const pack = await RouteApply.parseRoutePackage(
    [{ path: "01.ro-idle.json", text: JSON.stringify(rotationProfile) }],
    "01.ro-idle.json"
  );
  assert.equal(pack.kind, "single");
  assert.equal(pack.detectedSingleRole, "output");
  assert.deepEqual(pack.summary.sampleMaps, ["gef_fild10", "moc_fild15"]);
  assert.equal(pack.summary.isOfficialRotation, true);
  assert.equal(pack.summary.rotationMapCount, 2);
  assert.equal(RouteApply.describePackSummary(pack), "官方輪替（2 張圖）· 單一模式 1 份（偵測為帶隊角色）");

  const multiOfficialPack = await RouteApply.parseRoutePackage([
    { path: "帶隊角色/01.ro-idle.json", text: JSON.stringify(rotationProfile) },
    { path: "協助角色/01.ro-idle.json", text: JSON.stringify(makeProfile("01", "gef_fild10", { macros: [], extraConfig: { mapRotation: { enabled: false, maps: [] } } })) },
  ], "RO-idle_mapRotation_三種模式.zip");
  assert.equal(multiOfficialPack.summary.isOfficialRotation, true);
  assert.equal(multiOfficialPack.summary.rotationMapCount, 2);
  assert.equal(RouteApply.describePackSummary(multiOfficialPack), "官方輪替（2 張圖）· 帶隊 1 份 · 協助 1 份");

  const baseConfig = {
    lockMap: "prt_fild08",
    skills: [{ skill: "WS_CARTTERMINATION", lv: 10 }],
    macros: [{ name: "old-move", cond: {}, steps: [{ do: "map", mapId: "prt_fild08" }] }],
  };
  const merged = RouteApply.mergeAutoconfigOntoBase(baseConfig, rotationProfile);
  assert.equal(merged.lockMap, "gef_fild10");
  assert.deepEqual(merged.mapRotation, rotationProfile.config.mapRotation);
  assert.deepEqual(merged.macros, []);
  assert.deepEqual(merged.skills, baseConfig.skills);

  // Chained multi-profile official rotation follower (assist) detection
  const assistP1 = makeProfile("01", "gef_fild10", {
    macros: [{ name: "輪替交接_02", cooldownSec: 5, cond: { maps: ["pay_dun04"], engaged: false }, steps: [{ do: "profile", name: "02" }] }],
    extraConfig: { mapRotation: { enabled: false, maps: [] } },
  });
  const assistP2 = makeProfile("02", "pay_dun04", {
    macros: [{ name: "輪替交接_01", cooldownSec: 5, cond: { maps: ["gef_fild10"], engaged: false }, steps: [{ do: "profile", name: "01" }] }],
    extraConfig: { mapRotation: { enabled: false, maps: [] } },
  });
  const assistPack = await RouteApply.parseRoutePackage([
    { path: "01.ro-idle.json", text: JSON.stringify(assistP1) },
    { path: "02.ro-idle.json", text: JSON.stringify(assistP2) },
  ], "RO-idle_mapRotation.zip");
  assert.equal(assistPack.kind, "single");
  assert.equal(assistPack.detectedSingleRole, "assist");
  assert.equal(assistPack.roles.single.length, 2);
});

test("mergeAutoconfigOntoBase performs granular escape merge and preserves untouched items when only lootPriority is exported", () => {
  const baseConfig = {
    lockMap: "prt_fild08",
    autoSell: [909, 914],
    autoStorage: { enabled: true, abovePercent: 70, items: [969] },
    escape: {
      lowHp: { action: "fly", belowPercent: 30 },
      siege: "none",
      danger: "fly",
      noTarget: "fly",
      conds: {
        lowHp: { hpBelow: 30 },
        siege: { hpBelow: 80 },
      },
    },
  };

  const incoming = makeProfile("01", "gef_fild10", {
    sections: ["map", "macros", "party", "escape", "items"],
    extraConfig: {
      escape: {
        siege: "fly",
        conds: { siege: { notNearMonsters: [1087, 1038] } },
      },
      lootPriority: { rare: true, items: [607] },
    },
  });

  const merged = RouteApply.mergeAutoconfigOntoBase(baseConfig, incoming);
  assert.deepEqual(merged.escape.lowHp, { action: "fly", belowPercent: 30 });
  assert.equal(merged.escape.danger, "fly");
  assert.equal(merged.escape.noTarget, "fly");
  assert.equal(merged.escape.siege, "fly");
  assert.deepEqual(merged.escape.conds.lowHp, { hpBelow: 30 });
  assert.deepEqual(merged.escape.conds.siege, { hpBelow: 80, notNearMonsters: [1087, 1038] });
  assert.deepEqual(merged.lootPriority, { rare: true, items: [607] });
  assert.deepEqual(merged.autoSell, [909, 914]);
  assert.deepEqual(merged.autoStorage, { enabled: true, abovePercent: 70, items: [969] });

  // Existing butterfly siege preference is preserved
  const baseButterfly = { ...baseConfig, escape: { ...baseConfig.escape, siege: "butterfly" } };
  const mergedButterfly = RouteApply.mergeAutoconfigOntoBase(baseButterfly, incoming);
  assert.equal(mergedButterfly.escape.siege, "butterfly");
  assert.deepEqual(mergedButterfly.escape.conds.siege.notNearMonsters, [1087, 1038]);
});

test("mergeAutoconfigOntoBase preserves per-character autoStorage settings and supports mapOverrides", () => {
  const baseConfig = {
    lockMap: "prt_fild08",
    autoStorage: {
      enabled: true,
      abovePercent: 49,
      onReturn: true,
      items: [504, 601, 969],
      keep: { 601: 50, 969: 5 },
    },
    mapOverrides: [{ maps: ["prt_fild08"], targets: { priority: "nearest" } }],
  };

  const incoming = makeProfile("01", "gef_fild10", {
    sections: ["map", "macros", "party", "items"],
    extraConfig: {
      autoStorage: {
        enabled: false,
        abovePercent: 70,
        items: [601, 984, 985],
        keep: { 601: 10, 984: 2 },
      },
      mapOverrides: [{ maps: ["gef_fild10"], lureCount: 3 }],
    },
  });

  const merged = RouteApply.mergeAutoconfigOntoBase(baseConfig, incoming);
  assert.equal(merged.autoStorage.enabled, true);
  assert.equal(merged.autoStorage.abovePercent, 49);
  assert.equal(merged.autoStorage.onReturn, true);
  assert.deepEqual(merged.autoStorage.items, [601, 984, 985]);
  assert.deepEqual(merged.autoStorage.keep, { 601: 50, 984: 2 });
  assert.deepEqual(merged.mapOverrides, [{ maps: ["gef_fild10"], lureCount: 3 }]);

  // Character with autoStorage intentionally disabled keeps enabled: false and unchecked onReturn
  const baseDisabled = {
    ...baseConfig,
    autoStorage: { enabled: false, abovePercent: 60, items: [969] },
  };
  const incomingEnabled = makeProfile("01", "gef_fild10", {
    sections: ["map", "items"],
    extraConfig: {
      autoStorage: { enabled: true, abovePercent: 70, onReturn: true, items: [969, 984] },
    },
  });
  const mergedDisabled = RouteApply.mergeAutoconfigOntoBase(baseDisabled, incomingEnabled);
  assert.equal(mergedDisabled.autoStorage.enabled, false);
  assert.equal(mergedDisabled.autoStorage.abovePercent, 60);
  assert.equal(mergedDisabled.autoStorage.onReturn, undefined);
  assert.deepEqual(mergedDisabled.autoStorage.items, [969, 984]);

  // Brand-new character without autoStorage uses incoming autoStorage directly
  const mergedNew = RouteApply.mergeAutoconfigOntoBase({ lockMap: "prt_fild08" }, incomingEnabled);
  assert.deepEqual(mergedNew.autoStorage, incomingEnabled.config.autoStorage);
});

test("mergeAutoconfigOntoBase supports autoDiscard and lootRule under items section", () => {
  const baseConfig = {
    lockMap: "prt_fild08",
    autoSell: [909],
  };
  const incoming = makeProfile("01", "prt_fild08", {
    sections: ["items"],
    extraConfig: {
      autoDiscard: [909, 914],
      lootRule: { minZenyPerWeight: 50, skipTypes: ["weapon"] },
    },
  });
  const merged = RouteApply.mergeAutoconfigOntoBase(baseConfig, incoming);
  assert.deepEqual(merged.autoDiscard, [909, 914]);
  assert.deepEqual(merged.lootRule, { minZenyPerWeight: 50, skipTypes: ["weapon"] });
  assert.deepEqual(merged.autoSell, [909]);
});
