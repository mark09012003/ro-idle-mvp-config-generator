"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const AC = require("../autoconfig-enhancer.js");

test("searchConfigCards matches Chinese labels, OpenKore keys, and multi-token queries", () => {
  const r1 = AC.searchConfigCards("lockMap");
  assert.equal(r1[0].id, "lockMap");
  assert.equal(r1[0].tab, "overview");

  const r2 = AC.searchConfigCards("autoStorage");
  assert.equal(r2[0].id, "autoStorage");
  assert.equal(r2[0].tab, "loot");

  const r3 = AC.searchConfigCards("喝水 順位");
  assert.equal(r3[0].id, "potions");
  assert.equal(r3[0].tab, "survival");

  const r4 = AC.searchConfigCards("mon_control");
  assert.equal(r4[0].id, "monsterRules");
  assert.equal(r4[0].tab, "monsters");

  assert.deepEqual(AC.searchConfigCards(""), []);
});

test("paginateList handles 2500-item autoStorage lists with fast filtering and clamping", () => {
  const big = Array.from({ length: 2500 }, (_, i) => 501 + i);
  const nameOf = (id) => (id === 984 ? "神之金屬" : `道具${id}`);

  const p1 = AC.paginateList(big, { page: 1, pageSize: 50, nameOf });
  assert.equal(p1.total, 2500);
  assert.equal(p1.totalPages, 50);
  assert.equal(p1.slice.length, 50);
  assert.equal(p1.slice[0], 501);

  const pClamped = AC.paginateList(big, { page: 999, pageSize: 50, nameOf });
  assert.equal(pClamped.page, 50);
  assert.equal(pClamped.slice[pClamped.slice.length - 1], 3000);

  const hit = AC.paginateList(big, { query: "神之金屬", page: 1, pageSize: 50, nameOf });
  assert.equal(hit.filteredTotal, 1);
  assert.deepEqual(hit.slice, [984]);
});

test("summarizeCard formats concise summaries for overview, survival, loot, and phase 2-3 cards", () => {
  const draft = {
    lockMap: "gl_chyard",
    mapRotation: { enabled: true, maps: [{ mapId: "gl_chyard", minutes: 20 }, { mapId: "nif_fild02", minutes: 30 }], skipMvpDown: true },
    combat: { skillOnly: true },
    autoBerserk: true,
    hpPotion: { enabled: true, belowPercent: 55, items: [504, 547] },
    spPotion: { enabled: false, belowPercent: 25, items: [] },
    buffPotion: { enabled: true, items: [656] },
    cureItems: [506, 525],
    gearRules: { meals: [12043, 12033] },
    sit: { enabled: true, hpBelow: 40, hpUntil: 90, spBelow: 20, spUntil: 80 },
    escape: { lowHp: { action: "fly", belowPercent: 25 }, avoidMvp: true },
    autoStorage: { enabled: true, abovePercent: 70, onReturn: true, items: [984, 985] },
    autoSell: [7053],
    rarePickup: [4001],
    autoLoot: true,
    monsterRules: [{ monsterId: 1117 }],
    mapOverrides: [{ maps: ["gl_chyard"] }],
    skills: [{ skill: "KN_BOWLINGBASH" }],
    equipRules: [],
    macros: [{ name: "m1" }],
  };
  const h = {
    mapName: (id) => ({ gl_chyard: "古城墓地", nif_fild02: "鬼峽谷" }[id] || id),
    itemName: (id) => ({ 504: "白色藥水", 547: "纖細白水" }[id] || `#${id}`),
  };

  assert.equal(AC.summarizeCard("lockMap", draft, h), "目前：古城墓地");
  assert.match(AC.summarizeCard("mapRotation", draft, h), /2 張地圖.*跳過已死王/);
  assert.match(AC.summarizeCard("potions", draft, h), /HP<55% \(白色藥水→纖細白水\)/);
  assert.equal(AC.summarizeCard("cureMeals", draft, h), "解異常 2 種 · 料理／箱子 2 種");
  assert.match(AC.summarizeCard("autoStorage", draft, h), /負重 ≥70% 存倉 · 回城順便存 · 2 項/);
  assert.match(AC.summarizeCard("mapOverrides", draft, h), /1 \/ 12 張單圖覆寫/);
});

test("filterPickerItems and filterMapEntries support map drops, bag items, potion uses, and drop-item map lookup", () => {
  const catalogs = {
    dropCatalog: {
      maps: [
        ["gl_chyard", "古城墓地", [1117, 1272]],
        ["prt_fild08", "普隆德拉南門", [1002]],
      ],
      monsters: {
        "1117": ["邪骸浪人", 65, 0, 0, 0, 0, 0, [[984, 50], [4001, 1]]],
        "1272": ["黑暗之王", 80, 1, 0, 0, 0, 0, [[985, 100]]],
        "1002": ["波利", 1, 0, 0, 0, 0, 0, [[909, 7000]]],
      },
      items: {
        "504": ["白色藥水", "consumable", 600, 15, 0],
        "909": ["傑勒比結晶", "etc", 3, 1, 0],
        "984": ["神之金屬", "material", 500, 20, 0],
        "985": ["鋁", "material", 500, 20, 0],
        "4001": ["波利卡片", "card", 10, 1, 0],
      },
    },
    itemSupplyMeta: {
      "504": { n: "白色藥水", c: "consumable", u: ["hp"], s: 1 },
      "505": { n: "藍色藥水", c: "consumable", u: ["sp"], s: 0 },
    },
  };
  const snap = { mapId: "gl_chyard", inventory: [{ uid: 1, itemId: 504, qty: 20 }] };
  const draft = { lockMap: "gl_chyard", mapRotation: { maps: [] } };

  const mapDrops = AC.filterPickerItems(catalogs, snap, draft, { source: "map" });
  assert.deepEqual(mapDrops.map((x) => x.id), [984, 985, 4001]);

  const bagItems = AC.filterPickerItems(catalogs, snap, draft, { source: "bag" });
  assert.deepEqual(bagItems.map((x) => x.id), [504]);

  const spPots = AC.filterPickerItems(catalogs, snap, draft, { source: "all", category: "sp" });
  assert.deepEqual(spPots.map((x) => x.id), [505]);

  // Reverse drop search for "鋁" finds gl_chyard
  const byDrop = AC.filterMapEntries(catalogs, "鋁");
  assert.equal(byDrop.length, 1);
  assert.equal(byDrop[0].id, "gl_chyard");
  assert.equal(byDrop[0].hasMvp, true);
  assert.equal(byDrop[0].dropMatch, true);

  // MVP-only filter excludes prt_fild08
  const mvps = AC.filterMapEntries(catalogs, "", { mvpOnly: true });
  assert.deepEqual(mvps.map((m) => m.id), ["gl_chyard"]);
});

test("findAutoConfigPageRoot detects AutoConfig outer grid and native HS checkup bar cleanly", () => {
  const mkEl = (tag, attrs = {}, children = [], textContent = "") => {
    const node = {
      tagName: tag.toUpperCase(),
      className: attrs.className || "",
      attrs,
      children,
      parentElement: null,
      textContent,
      hasAttribute: (k) => k in attrs,
      closest: () => null,
      querySelector: (sel) => {
        for (const c of children) {
          if (sel.includes('aria-label="設定分類"') && c.attrs?.["aria-label"] === "設定分類") return c;
          const deep = c.querySelector?.(sel);
          if (deep) return deep;
        }
        return null;
      },
      querySelectorAll: (sel) => {
        const out = [];
        for (const c of children) {
          if (sel === "button" && c.tagName === "BUTTON") out.push(c);
          if (c.querySelectorAll) out.push(...c.querySelectorAll(sel));
        }
        return out;
      },
    };
    for (const c of children) c.parentElement = node;
    return node;
  };

  const checkupBtn = mkEl("button", {}, [], "設定健檢");
  const reportBtn = mkEl("button", {}, [], "回報卡住");
  const hsBar = mkEl("div", { className: "grid gap-1" }, [reportBtn, checkupBtn]);
  const nav = mkEl("nav", { "aria-label": "設定分類" }, []);
  const body = mkEl("div", {}, [nav]);
  const outer = mkEl("div", { className: "grid gap-2" }, [hsBar, body]);

  const found = AC.findAutoConfigPageRoot({
    querySelector: (sel) => (sel.includes("設定分類") ? nav : null),
    querySelectorAll: () => [reportBtn, checkupBtn],
  });
  assert.strictEqual(found?.container, outer);
  assert.strictEqual(found?.nativeHsEl, hsBar);
});
