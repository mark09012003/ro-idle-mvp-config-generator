"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

globalThis.QuickConfigModel = require("../quick-config-model.js");
const M = globalThis.QuickConfigModel;
const Bag = require("../bag-item-config-enhancer.js");
const CatalogCache = require("../catalog-cache.js");

const SAMPLE_META = {
  "504": { n: "白色藥水", c: "consumable", u: ["hp"], s: 1, p: 1200 },
  "505": { n: "藍色藥水", c: "consumable", u: ["sp"], s: 1, p: 5000 },
  "607": { n: "天地樹果實", c: "consumable", u: ["hp", "sp"] },
  "657": { n: "菠色克藥水", c: "consumable", u: ["buff"], s: 1, p: 3000 },
  "656": { n: "覺醒藥水", c: "consumable", u: ["buff"], s: 1, p: 1500 },
  "1751": { n: "銀箭矢", c: "ammo", s: 1, p: 3 },
  "717": { n: "藍色魔力礦石", c: "etc", s: 1, p: 600 },
  "601": { n: "蒼蠅翅膀", c: "consumable", s: 1, p: 60 },
};

function makeSnapshot(configOverrides = {}) {
  return {
    character: { name: "測試神工匠", job: "whitesmith", baseLv: 99, jobLv: 70 },
    inventory: [
      { uid: 1, itemId: 657, qty: 3 },
      { uid: 2, itemId: 504, qty: 80 },
      { uid: 3, itemId: 607, qty: 5 },
      { uid: 4, itemId: 1751, qty: 1200 },
      { uid: 5, itemId: 717, qty: 50 },
    ],
    config: {
      hpPotion: { enabled: true, belowPercent: 50, items: [501, 504] },
      spPotion: { enabled: true, belowPercent: 25, items: [505] },
      buffPotion: { enabled: true, belowPercent: 0, items: [656, 657] },
      autoBuy: { potions: [], arrows: { enabled: false, qty: 500 }, quivers: [], quiverBelow: 0, gems: [], wings: false, glass: false },
      restock: [],
      townBuy: [{ itemId: 657, below: 1, qty: 3 }],
      autoSell: [607],
      autoDiscard: [],
      autoStorage: { enabled: true, abovePercent: 70, items: [1751] },
      ...configOverrides,
    },
    profiles: [
      { name: "01", config: {} },
    ],
    activeProfile: "01",
  };
}

test("resolveBagItemId resolves from image src or backpack item name", () => {
  const snap = makeSnapshot();
  assert.equal(Bag.resolveBagItemId({ imgSrc: "/assets/client/item/657.png", itemName: "菠色克藥水", snapshot: snap, itemSupplyMeta: SAMPLE_META }), 657);
  assert.equal(Bag.resolveBagItemId({ imgSrc: "", itemName: "銀箭矢", snapshot: snap, itemSupplyMeta: SAMPLE_META }), 1751);
  assert.equal(Bag.resolveBagItemId({ imgSrc: "", itemName: "藍色魔力礦石", snapshot: snap, itemSupplyMeta: SAMPLE_META }), 717);
});

test("readItemBagConfigState reads potion role, priority rank, and supply rules", () => {
  const snap = makeSnapshot();
  const st = Bag.readItemBagConfigState(snap, 657, SAMPLE_META["657"]);
  assert.equal(st.use, "buff");
  assert.equal(st.priorityRank, 2);
  assert.equal(st.useTownBuy, true);
  assert.equal(st.useRestock, false);
  assert.equal(st.below, 1);
  assert.equal(st.qty, 3);
  assert.deepEqual(st.allowedUses, ["buff"]);
});

test("buildBagItemConfigPlan reorders buffPotion priority to rank 1 and enables restock + townBuy", () => {
  const snap = makeSnapshot();
  const plan = Bag.buildBagItemConfigPlan(M, snap, 657, SAMPLE_META["657"], {
    use: "buff",
    priorityRank: 1,
    listEnabled: true,
    useRestock: true,
    useTownBuy: true,
    below: 2,
    qty: 5,
  });
  assert.equal(plan.ok, true);
  assert.equal(plan.changed, true);
  const cfg = plan.commands[0].config;
  assert.deepEqual(cfg.buffPotion.items, [657, 656]);
  assert.equal(cfg.buffPotion.enabled, true);
  assert.deepEqual(cfg.restock.find((r) => r.itemId === 657), { itemId: 657, below: 2, qty: 5 });
  assert.deepEqual(cfg.townBuy.find((r) => r.itemId === 657), { itemId: 657, below: 2, qty: 5 });
});

test("buildBagItemConfigPlan sets multi-use Yggdrasil Berry as SP potion rank 1 and cleans autoSell conflict", () => {
  const snap = makeSnapshot();
  const plan = Bag.buildBagItemConfigPlan(M, snap, 607, SAMPLE_META["607"], {
    use: "sp",
    priorityRank: 1,
    listEnabled: true,
    belowPercent: 35,
    useRestock: true,
    useTownBuy: true, // not shopBuyable -> ignored cleanly
    below: 5,
    qty: 20,
  });
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.cleanedConflicts, ["回城賣出"]);
  const cfg = plan.commands[0].config;
  assert.deepEqual(cfg.spPotion.items, [607, 505]);
  assert.equal(cfg.spPotion.belowPercent, 35);
  assert.equal(cfg.townBuy.some((r) => r.itemId === 607), false);
  assert.deepEqual(cfg.restock.find((r) => r.itemId === 607), { itemId: 607, below: 5, qty: 20 });
  assert.equal(cfg.autoSell.includes(607), false);
});

test("buildBagItemConfigPlan configures arrow supply, quiver packing, auto-open quiver, instant buy, and cleans autoStorage", () => {
  const snap = makeSnapshot();
  const plan = Bag.buildBagItemConfigPlan(M, snap, 1751, SAMPLE_META["1751"], {
    use: "none",
    useRestock: true,
    useTownBuy: true,
    below: 500,
    qty: 2000,
    packQuiver: true,
    packKeep: 300,
    autoOpenQuiver: true,
    quiverBelow: 200,
    autoBuyArrow: true,
    autoBuyArrowQty: 1000,
  });
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.cleanedConflicts, ["自動存倉"]);
  const cfg = plan.commands[0].config;
  assert.deepEqual(cfg.townBuy.find((r) => r.itemId === 1751), { itemId: 1751, below: 500, qty: 2000, pack: 300 });
  assert.deepEqual(cfg.restock.find((r) => r.itemId === 1751), { itemId: 1751, below: 500, qty: 2000 });
  assert.deepEqual(cfg.autoBuy.quivers, [1751]);
  assert.equal(cfg.autoBuy.quiverBelow, 200);
  assert.equal(cfg.autoBuy.arrows.enabled, true);
  assert.equal(cfg.autoBuy.arrows.itemId, 1751);
  assert.equal(cfg.autoBuy.arrows.qty, 1000);
  assert.equal(cfg.autoStorage.items.includes(1751), false);
  assert.equal(cfg.autoStorage.enabled, false);
});

test("buildBagItemConfigPlan configures instant gemstone autoBuy and validates below <= qty", () => {
  const snap = makeSnapshot();
  const bad = Bag.buildBagItemConfigPlan(M, snap, 717, SAMPLE_META["717"], {
    use: "none",
    useTownBuy: true,
    below: 100,
    qty: 50,
  });
  assert.equal(bad.ok, false);

  const ok = Bag.buildBagItemConfigPlan(M, snap, 717, SAMPLE_META["717"], {
    use: "none",
    useTownBuy: true,
    below: 20,
    qty: 100,
    instantGem: true,
    gemBelow: 15,
    gemUpTo: 80,
  });
  assert.equal(ok.ok, true);
  const cfg = ok.commands[0].config;
  assert.deepEqual(cfg.autoBuy.gems, [{ itemId: 717, below: 15, upTo: 80 }]);
});

test("CatalogCache.buildAllCatalogs generates itemSupplyMeta including healHpPercent & AL_HEAL", () => {
  const pack = {
    items: [
      { id: 504, name: "白色藥水", category: "consumable", buy: 1200, sell: 600, effect: { healHp: [325, 405] } },
      { id: 607, name: "天地樹果實", category: "consumable", buy: 5000, sell: 2500, effect: { healHpPercent: 100, healSpPercent: 100 } },
      { id: 657, name: "菠色克藥水", category: "consumable", buy: 3000, sell: 1500, effect: { buff: "berserk" } },
      { id: 12001, name: "治癒術卷軸", category: "consumable", buy: 0, sell: 10, effect: { castSkill: { skill: "AL_HEAL", lv: 5 } } },
      { id: 1751, name: "銀箭矢", category: "ammo", buy: 3, sell: 1 },
      { id: 1304, name: "大斧", category: "equipment", buy: 1000, sell: 500, cardSlots: 3 },
    ],
    shops: [{ id: "prt_tool", town: "prontera", name: "道具店", items: [{ itemId: 504, price: 1200 }, { itemId: 657, price: 3000 }, { itemId: 1751, price: 3 }] }],
    monsters: [],
    maps: [],
    jobs: [],
    skills: [],
    homunculi: [],
    pets: [],
    refine: {},
    refineServices: {},
  };
  const unlocked = new Set(["client/item/504.png", "client/item/607.png", "client/item/657.png", "client/item/12001.png", "client/item/1751.png"]);
  const cats = CatalogCache.buildAllCatalogs(pack, { statuses: {}, buffs: {} }, unlocked, [], [], null, []);
  assert.deepEqual(cats.itemSupplyMeta["504"], { n: "白色藥水", c: "consumable", u: ["hp"], s: 1, p: 1200 });
  assert.deepEqual(cats.itemSupplyMeta["607"], { n: "天地樹果實", c: "consumable", u: ["hp", "sp"] });
  assert.deepEqual(cats.itemSupplyMeta["657"], { n: "菠色克藥水", c: "consumable", u: ["buff"], s: 1, p: 3000 });
  assert.deepEqual(cats.itemSupplyMeta["12001"], { n: "治癒術卷軸", c: "consumable", u: ["hp"] });
  assert.deepEqual(cats.itemSupplyMeta["1751"], { n: "銀箭矢", c: "ammo", s: 1, p: 3 });
  assert.equal(cats.itemSupplyMeta["1304"], undefined);
});

test("extractCommandView unwraps playpq.com { view: { snapshot } } and legacy { snapshot } responses", () => {
  const snap = makeSnapshot();
  const fromView = Bag.extractCommandView({
    view: { characterId: 1, commandRevision: 12, backlogMs: 0, snapshot: snap },
  });
  assert.equal(fromView.snapshot, snap);
  assert.equal(fromView.view.commandRevision, 12);

  const fromLegacy = Bag.extractCommandView({ ok: true, snapshot: snap });
  assert.equal(fromLegacy.snapshot, snap);
  assert.equal(fromLegacy.view, null);

  const empty = Bag.extractCommandView({});
  assert.equal(empty.snapshot, null);
  assert.equal(empty.view, null);
});

test("classifyItemInfoButton and isBoilerplateHintText classify native item info controls without hiding warnings", () => {
  assert.equal(Bag.classifyItemInfoButton("使用"), "use");
  assert.equal(Bag.classifyItemInfoButton("裝備"), "equip");
  assert.equal(Bag.classifyItemInfoButton("裝備到左手"), "equipLeft");
  assert.equal(Bag.classifyItemInfoButton("卸下箭矢"), "unequip");
  assert.equal(Bag.classifyItemInfoButton("修理（5,000 Zeny）"), "repair");
  assert.equal(Bag.classifyItemInfoButton("★ 取消收藏"), "fav");
  assert.equal(Bag.classifyItemInfoButton("☆ 收藏"), "fav");
  assert.equal(Bag.classifyItemInfoButton("🔒 上鎖"), "lock");
  assert.equal(Bag.classifyItemInfoButton("🔓 解除上鎖"), "typeLock");
  assert.equal(Bag.classifyItemInfoButton("貼到聊天"), "paste");
  assert.equal(Bag.classifyItemInfoButton("賣給商店（60 Zeny）"), "sell");
  assert.equal(Bag.classifyItemInfoButton("丟棄"), "discard");

  assert.equal(Bag.isBoilerplateHintText("手動賣出只能在城鎮；掛機時用「回城賣」。"), true);
  assert.equal(Bag.isBoilerplateHintText("保護中（★ 收藏）：不能手動賣給商店或丟棄"), true);
  assert.equal(Bag.isBoilerplateHintText("等級不足（需要 Lv.85）"), false);
  assert.equal(Bag.isBoilerplateHintText("已加入存倉清單，但回城存倉目前沒有開啟"), false);
});

test("findConfigFocusTargets locates UI2/OpenKore item tab, collapsed group toggle, bag-view radio, and item row", () => {
  const mkBtn = (text, attrs = {}) => ({
    textContent: text,
    getAttribute: (k) => (k in attrs ? attrs[k] : null),
  });
  const navBtn = mkBtn("道具與補給", {});
  const expandBtn = mkBtn("▶ 道具設定（使用、補給、回城賣、存倉）", { "aria-expanded": "false" });
  const radio = { checked: false };
  const row509 = { textContent: "白色藥草" };
  const listEl = {
    querySelector: (sel) => (sel === '[data-item="509"]' ? row509 : null),
    querySelectorAll: () => [row509],
  };
  const doc = {
    querySelectorAll: (sel) => {
      if (sel.includes('nav[aria-label="設定分類"]')) return [mkBtn("基本", { "aria-current": "page" }), navBtn];
      if (sel.includes("fieldset.xp-group")) return [expandBtn];
      return [];
    },
    querySelector: (sel) => {
      if (sel === 'ul[aria-label="道具設定清單"]') return listEl;
      if (sel === '[role="radiogroup"][aria-label="道具設定顯示範圍"]') {
        return { querySelectorAll: () => [{ textContent: "加上背包與本圖掉落", querySelector: () => radio }] };
      }
      return null;
    },
  };

  const hit = Bag.findConfigFocusTargets(doc, { itemId: 509, itemName: "白色藥草" });
  assert.equal(hit.tabBtn, navBtn);
  assert.equal(hit.expandBtn, expandBtn);
  assert.equal(hit.bagViewRadio, radio);
  assert.equal(hit.targetRow, row509);
});
