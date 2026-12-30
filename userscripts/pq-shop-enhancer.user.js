// ==UserScript==
// @name         PQ 城鎮商店與 NPC 導覽
// @namespace    https://github.com/mark09012003/ro-idle-mvp-config-generator
// @version      1.44.25
// @description  依分類切換商人與 NPC，支援購買數量加減及商品說明收合。
// @match        https://playpq.com/*
// @run-at       document-idle
// @grant        none
// @noframes
// @downloadURL  https://raw.githubusercontent.com/mark09012003/ro-idle-mvp-config-generator/main/userscripts/pq-shop-enhancer.user.js
// @updateURL    https://raw.githubusercontent.com/mark09012003/ro-idle-mvp-config-generator/main/userscripts/pq-shop-enhancer.user.js
// ==/UserScript==

(() => {
  if (document.documentElement.hasAttribute("data-pq-shop-mounted")) return;
  const style = document.createElement("style");
  style.textContent = "[data-pq-store-hidden], .pq-store[hidden] { display: none !important; }\nfieldset.pq-store {\n  min-width: 0;\n  margin: 0;\n  padding: 6px 8px 9px;\n  color: var(--text, inherit);\n  font-size: 12px;\n}\n.pq-store-bar { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }\n.pq-store-title { overflow-wrap: anywhere; }\n.pq-store-bar .pq-store-link:last-child { margin-left: auto; }\n.pq-store-category { margin: 7px 0 3px; font-weight: bold; color: var(--text-dim, inherit); }\n.pq-store-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(132px, 100%), 1fr)); gap: 4px; }\n.pq-store .pq-store-merchant {\n  min-width: 0;\n  min-height: 30px;\n  height: auto;\n  white-space: normal;\n  overflow-wrap: anywhere;\n  text-align: left;\n  justify-content: flex-start;\n}\n.pq-store-merchant::before { content: \"▸ \"; }\n\nnav.pq-store-native-hidden { display: none !important; }\n.pq-store-wide {\n  display: grid !important;\n  grid-template-columns: 176px minmax(0, 1fr);\n  grid-template-rows: repeat(5, max-content);\n  gap: 0 8px;\n  align-items: start;\n  align-content: start;\n  box-sizing: border-box;\n  max-height: var(--pq-height, 85dvh);\n  overflow: auto;\n  padding-block: 0;\n}\n.pq-store-wide > :not(.pq-store) { grid-column: 2; min-width: 0; }\n.pq-store-wide > .pq-store {\n  grid-column: 1;\n  grid-row: 1 / -1;\n  position: sticky;\n  top: 0;\n  max-height: var(--pq-height, 85dvh);\n  overflow: auto;\n  overscroll-behavior: contain;\n  box-sizing: border-box;\n  padding-top: 0;\n}\n.pq-store-wide:has(> .pq-shop-balance) {\n  grid-template-rows: auto minmax(0, 1fr);\n  height: var(--pq-height, 85dvh);\n  overflow: hidden;\n}\n.pq-store-wide > p.pq-shop-balance { grid-area: 1 / 1 / 2 / -1; }\n.pq-store-wide:has(> .pq-shop-balance) > :is(.pq-store, fieldset.xp-group) {\n  grid-row: 2;\n  position: relative;\n  top: auto;\n  min-height: 0;\n  max-height: none;\n  align-self: stretch;\n  overflow: auto;\n  overscroll-behavior: contain;\n}\n.pq-store-wide > fieldset.xp-group:not(.pq-store) > legend.legend { top: 0 !important; }\n.pq-shop-balance .pq-shop-original { float: right; margin-inline-start: 8px; }\n.pq-store-wide .pq-store-grid { grid-template-columns: minmax(0, 1fr); }\n.pq-store-wide .pq-store-bar { margin-bottom: 6px; }\n.pq-store-wide .pq-store-merchant[aria-current=\"page\"] { font-weight: bold; }\n\n/* Keep the original balance and active shop caption visible while scrolling. */\n.pq-shop-balance {\n  position: sticky;\n  top: 0;\n  z-index: 6;\n  background: var(--face, #fff);\n  padding-block: 5px;\n  margin: 0;\n}\n.pq-shop-layout > fieldset.xp-group:not(.pq-store) > legend.legend {\n  position: sticky;\n  top: var(--pq-shop-offset, 0px);\n  z-index: 5;\n}\n\n.pq-shop-folded { display: none !important; }\n.pq-shop-layout .pq-shop-name { cursor: pointer; }\n.pq-shop-layout .pq-shop-name:is(:hover, :focus-visible) { text-decoration: underline dotted; text-underline-offset: 3px; }\n.pq-shop-layout .pq-shop-name .whitespace-pre-line { cursor: text; display: flow-root; }\n.pq-shop-layout table:has(.pq-buy-count) th:last-child { width: 270px; }\n.pq-shop-layout :is(td, div):has(> .pq-buy-count) {\n  white-space: nowrap;\n  vertical-align: middle;\n  text-align: right;\n  padding-block: 4px;\n}\n.pq-shop-layout :is(td, div):has(> .pq-buy-count) > div {\n  white-space: normal;\n  margin-top: 2px;\n  line-height: 1.35;\n}\n.pq-shop-layout button.xp-btn.pq-buy-step,\n.pq-shop-layout input.pq-buy-count,\n.pq-shop-layout .pq-buy-step + button.xp-btn {\n  box-sizing: border-box;\n  height: 24px;\n  min-height: 24px;\n  line-height: 1.2;\n  vertical-align: middle;\n  margin: 0;\n  padding: 0 3px;\n  font-size: 12px;\n  font-variant-numeric: tabular-nums;\n}\n.pq-shop-layout button.xp-btn.pq-buy-step {\n  width: 24px;\n  min-width: 24px;\n  font-size: 13px;\n  line-height: 1;\n}\n.pq-shop-layout input.pq-buy-count {\n  width: 48px;\n  margin-inline: 4px;\n  text-align: center;\n  appearance: textfield;\n}\n.pq-shop-layout .pq-buy-step + button.xp-btn {\n  margin-left: 8px;\n  min-width: 24px;\n  width: max-content;\n  white-space: nowrap;\n  padding-inline: 5px;\n  font-weight: normal;\n}\n.pq-buy-count::-webkit-inner-spin-button,\n.pq-buy-count::-webkit-outer-spin-button { appearance: none; margin: 0; }\n@media (max-width: 639px) {\n  .pq-shop-layout table:has(.pq-buy-count) th:last-child { width: auto; }\n}\n\n/* 手機短螢幕／橫向模式：解除固定視窗高度鎖定，避免商單區被壓扁 */\n@media (max-height: 560px), (max-width: 639px) {\n  .pq-store-wide,\n  .pq-store-wide:has(> .pq-shop-balance) {\n    height: auto !important;\n    max-height: none !important;\n    overflow: visible !important;\n  }\n  .pq-store-wide > .pq-store,\n  .pq-store-wide:has(> .pq-shop-balance) > :is(.pq-store, fieldset.xp-group) {\n    position: static;\n    max-height: none;\n    overflow: visible;\n  }\n  .pq-shop-balance {\n    padding-block: 3px;\n  }\n  .pq-shop-layout tr:has(> td:nth-child(4):last-child > .pq-buy-count) {\n    padding: 7px 8px;\n    gap: 4px 8px;\n  }\n}\n\n/* Keep native item and checkout nodes so React owns all prices and actions. */\n.pq-shop-layout table:has(tr > td:nth-child(4):last-child > .pq-buy-count) {\n  /* The native legend floats. Its clearing sibling is hidden in town shops. */\n  clear: both;\n  display: block;\n  width: 100%;\n}\n.pq-shop-layout table:has(tr > td:nth-child(4):last-child > .pq-buy-count) > thead {\n  position: absolute;\n  clip-path: inset(50%);\n  width: 1px;\n  overflow: hidden;\n}\n.pq-shop-layout tbody:has(tr > td:nth-child(4):last-child > .pq-buy-count) {\n  display: grid;\n  grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr));\n  gap: 8px;\n  padding-block: 3px 8px;\n}\n.pq-shop-layout tr:has(> td:nth-child(4):last-child > .pq-buy-count) {\n  display: grid;\n  grid-template-columns: 1fr auto;\n  grid-template-rows: 1fr auto auto;\n  gap: 6px 12px;\n  padding: 10px 12px;\n  background: var(--face-2, #f5f7fa);\n  border: 1px solid var(--edge-mid, #b6becb);\n  border-radius: 5px;\n  font-variant-numeric: tabular-nums;\n  font-size: 12px;\n  min-width: 0;\n}\n.pq-shop-layout tr:has(> td:nth-child(4):last-child > .pq-buy-count):is(:hover,:focus-within) {\n  border-color: var(--edge-dark, #7084a1);\n}\n.pq-shop-layout tr:has(> td:nth-child(4):last-child > .pq-buy-count) > td {\n  width: auto;\n  padding: 0;\n  border: none;\n  background: transparent;\n  text-align: left;\n  white-space: normal;\n  overflow-wrap: anywhere;\n  color: var(--text, inherit);\n}\n.pq-shop-layout tr:has(> td:nth-child(4):last-child > .pq-buy-count) > td:first-child {\n  grid-column: 1 / -1;\n  font-size: 12px;\n  font-weight: bold;\n}\n.pq-shop-layout td:first-child .whitespace-pre-line {\n  clear: both;\n  font-size: 12px;\n  font-weight: normal;\n  line-height: 1.6;\n  padding-top: 6px;\n}\n.pq-shop-layout tr:has(> td > .pq-buy-count) > td[data-pq-label]::before {\n  content: attr(data-pq-label);\n  color: var(--text-dim, #68758b);\n  margin-right: 6px;\n  font-size: 12px;\n}\n.pq-shop-layout tr:has(> td:nth-child(4):last-child > .pq-buy-count) > td:last-child {\n  grid-column: 1 / -1;\n  display: flex;\n  align-items: center;\n  flex-wrap: wrap;\n  gap: 4px;\n  padding-top: 8px;\n  border-top: 1px solid var(--edge-mid, #b6becb);\n}\n.pq-shop-layout td:nth-child(4):last-child input.pq-buy-count { margin: 0; }\n.pq-shop-layout td:nth-child(4):last-child .pq-buy-step + button.xp-btn {\n  flex: 0 0 auto;\n  margin-left: 4px;\n  color: var(--title-text, inherit);\n  background: linear-gradient(var(--title-1, #e3ebf6),var(--title-3, #c6d5e7));\n}\n.pq-shop-layout td:nth-child(4):last-child .pq-buy-step + button.xp-btn:enabled:hover {\n  filter: brightness(1.15);\n}\n.pq-shop-layout td:nth-child(4):last-child:has(> .pq-buy-count) > div {\n  flex-basis: 100%;\n  font-size: 12px;\n  color: var(--text-dim, #68758b);\n}\n.pq-shop-layout tbody:has(.pq-buy-count) > tr:not(:has(.pq-buy-count)) { grid-column: 1 / -1; }\n\n.pq-shop-layout div:has(> p.whitespace-pre-line):has(> div > .pq-buy-count) {\n  padding: 10px;\n  background: var(--face-2, #f5f7fa);\n  border: 1px solid var(--edge-mid, #b6becb);\n  border-radius: 5px;\n}\n.pq-shop-layout div:has(> .pq-buy-count) {\n  display: flex;\n  align-items: center;\n  flex-wrap: wrap;\n  gap: 4px;\n}\n.pq-shop-layout div:has(> .pq-buy-count) > div { flex-basis: 100%; }\n.pq-shop-layout div > .pq-buy-step + button.xp-btn { flex: 0 0 auto; }\n\n.pq-shop-view { display: inline-flex; gap: 2px; vertical-align: middle; }\n.pq-shop-balance .pq-shop-view { float: right; }\n.pq-shop-view .pq-view-option { font-size: 12px; padding-inline: 8px; }\n.pq-shop-view .pq-view-option[aria-pressed=\"true\"] { font-weight: bold; }\n.pq-shop-balance::after { content: \"\"; display: block; clear: both; }\n\n.pq-shop-compact table:has(td:nth-child(4) > .pq-buy-count) { container-type: inline-size; }\n.pq-shop-layout.pq-shop-compact tbody:has(tr > td:nth-child(4):last-child > .pq-buy-count) {\n  grid-template-columns: minmax(0, 1fr);\n  gap: 0;\n}\n.pq-shop-layout.pq-shop-compact tr:has(> td:nth-child(4):last-child > .pq-buy-count) {\n  padding: 6px 8px;\n  border: 0;\n  border-bottom: 1px solid var(--edge-mid, #b6becb);\n  border-radius: 0;\n  gap: 4px 10px;\n  align-items: center;\n}\n.pq-shop-compact tbody tr:nth-child(even):has(.pq-buy-count) { background: var(--face, #fff); }\n.pq-shop-compact tbody tr:has(.pq-buy-count):is(:hover,:focus-within) { background: var(--face-dark, #eef3fa); }\n@container (min-width: 560px) {\n  .pq-shop-layout.pq-shop-compact tr:has(> td:nth-child(4):last-child > .pq-buy-count) {\n    grid-template-columns: minmax(0, 1fr) auto 270px;\n    grid-template-rows: auto auto;\n  }\n  .pq-shop-layout.pq-shop-compact tr:has(> td:nth-child(4):last-child > .pq-buy-count) > td:first-child {\n    grid-column: 1 / 3;\n  }\n  .pq-shop-layout.pq-shop-compact tr:has(> td:nth-child(4):last-child > .pq-buy-count) > td:last-child {\n    grid-area: 1 / 3 / 3 / 4;\n    border: none;\n    padding: 0;\n    justify-content: flex-end;\n    text-align: right;\n  }\n}";
  document.head.append(style);
})();

(() => {
  "use strict";
  // DOM marker is shared across the extension and Tampermonkey isolated worlds.
  const page = document.documentElement;
  if (page.hasAttribute("data-pq-shop-mounted")) return;
  page.setAttribute("data-pq-shop-mounted", "1");
  const mounts = new Map();
  const text = node => (node?.textContent || "").trim();
  const title = node => text(node.querySelector(":scope > legend")).replace(/^[▶▼]\s*/, "");
  const group = '[aria-label="選擇商店"]';
  const fields = root => [...root.querySelectorAll(":scope > fieldset.xp-group:not(.pq-store)")];
  const make = (tag, label, cls) => {
    const node = document.createElement(tag);
    node.className = cls;
    node.textContent = label;
    return node;
  };
  function button(label, action, cls = "pq-store-link") {
    const node = make("button", label, "xp-btn small " + cls);
    node.type = "button";
    node.addEventListener("click", action);
    return node;
  }

  // The first match determines both the group and the order within it.
  const sections = [
    ["常用", [/^通用商店$/, /^城鎮商店/]],
    ["道具與補給", [/^道具商人/, /魔法道具/, /道具|藥水|卷軸|新手/]],
    ["彈藥與投擲", [/箭矢|彈藥/, /墓地商人|毒刃|投擲/]],
    ["武器", [/^武器商人/, /單手武器/, /雙手武器/, /武器|法杖|Axe Dealer|書商/i]],
    ["防具與飾品", [/防具/, /口罩|修女|金先生的商店/, /珠寶|飾品/]],
    ["精煉與製作", [/精煉|忽克連/, /頭飾製作/, /鍊金|煉金|鍛造/, /鐵匠|礦工|金屬|材料/]],
    ["食材與料理", [/牛奶/, /水果/, /蔬菜/, /肉販/, /果汁|料理/]],
    ["寵物與坐騎", [/寵物/, /飼養員|騎乘|獵鷹/]],
    ["角色服務", [/重置/, /健身房|教練/]],
    ["兌換與抽獎", [/換裝備|Kachua/i, /轉蛋|抽獎|（斐揚）/]],
    ["禮品與雜貨", [/花少女|花婦人/, /禮品|紀念品/, /娃娃|玩具/, /收購/]],
    ["其他商店", []],
    ["其他 NPC", []],
  ];
  const sortNames = new Intl.Collator("zh-Hant", { numeric: true, sensitivity: "base" });
  function groupMerchants(entries) {
    const groups = new Map(sections.map(([label]) => [label, []]));
    for (const entry of entries) {
      let category = entry.category === "NPC 服務" ? "其他 NPC" : "其他商店";
      let rank = 0;
      for (const [label, rules] of sections) {
        const index = rules.findIndex(rule => rule.test(entry.label));
        if (index < 0) continue;
        category = label;
        rank = index;
        break;
      }
      groups.get(category).push({ entry, rank });
    }
    return [...groups].filter(([, rows]) => rows.length).map(([label, rows]) => [
      label, rows.sort((a, b) => a.rank - b.rank || sortNames.compare(a.entry.label, b.entry.label)).map(row => row.entry),
    ]);
  }

  // Only use the game's own store selectors. Never clone product or purchase controls.
  function describe(root, kind) {
    const panels = fields(root);
    const town = kind === "town" ? root : panels.find(p => /^城鎮商店(?:：|$)/.test(title(p)));
    const selector = town?.querySelector(group);
    const stores = [...(selector?.querySelectorAll("button[aria-pressed]") || [])];
    const entries = [];
    const add = (category, label, panel, tab = null) => {
      if (label) entries.push({ category, label, panel, tab, key: category + ":" + label + ":" + entries.length });
    };
    if (kind === "square") {
      const nav = root.parentElement.previousElementSibling;
      for (const tab of nav.querySelectorAll("button")) {
        const name = text(tab);
        add("市集", name, root, name === "通用商店" ? null : tab);
      }
    } else if (kind !== "town") {
      for (const panel of panels) {
        const name = title(panel);
        if (panel === town || !name) continue;
        add(name === "通用商店" ? "日常補給" : "NPC 服務", name.replace(/^城鎮 NPC[：:]\s*/, ""), panel);
      }
    }
    if (town) {
      for (const tab of stores) add("城鎮商店", text(tab), town, tab);
      if (!stores.length) add("城鎮商店", title(town) || "城鎮商店", town);
    }
    return { entries, panels, town, selector };
  }

  function clearTownSearch(town) {
    const input = town?.querySelector('input[type="search"]');
    if (!input?.value) return;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function mount(root, kind) {
    const menu = make("fieldset", "", "xp-group pq-store");
    menu.setAttribute("aria-label", "商店導覽");
    const state = { menu, kind, current: "", original: false, signature: "", hidden: new Set() };
    state.nav = kind === "classic" ? null : root.parentElement.previousElementSibling;
    const container = state.nav?.parentElement || root;
    state.wide = container.clientWidth >= 720;
    state.resize = new ResizeObserver(([entry]) => {
      const wide = entry.contentRect.width >= 720;
      if (wide === state.wide || mounts.get(root) !== state) return;
      state.wide = wide;
      update(root, kind);
    });
    state.resize.observe(container);
    mounts.set(root, state);
    root.prepend(menu);
    return state;
  }

  function reveal(state) {
    for (const node of state.hidden) node.removeAttribute("data-pq-store-hidden");
    state.hidden.clear();
  }

  function update(root, kind, focus = false) {
    const state = mounts.get(root) || mount(root, kind);
    const { menu } = state;
    if (menu.parentNode !== root) root.prepend(menu);
    const { entries, panels, town, selector } = describe(root, kind);
    const wide = state.wide && !state.original && entries.length > 0;
    let current = entries.find(e => e.key === state.current);
    if (!current && !state.original && (!state.browsing || wide)) {
      current = entries.find(e => e.label === "通用商店") ||
        entries.find(e => e.tab?.getAttribute("aria-pressed") === "true") || entries[0];
      current?.panel.querySelector(':scope > legend button[aria-expanded="false"]')?.click();
    }
    state.current = current?.key || "";
    root.classList.toggle("pq-store-wide", wide);
    state.nav?.classList.toggle("pq-store-native-hidden", wide);
    const hidden = new Set();
    if (!state.original && entries.length) {
      const targets = kind === "square" ? [...root.children].filter(n => n !== menu) : kind === "town" ? [...root.children].filter(n => n !== menu && n !== root.querySelector(":scope > p:first-of-type")) : panels;
      for (const panel of targets) {
        if (!current || (kind !== "town" && kind !== "square" && current.panel !== panel)) hidden.add(panel);
      }
      if (current?.tab && selector) {
        hidden.add(selector);
        const search = town.querySelector('input[type="search"]')?.closest("label");
        if (search) hidden.add(search);
      }
    }
    for (const node of state.hidden) if (!hidden.has(node)) node.removeAttribute("data-pq-store-hidden");
    for (const node of hidden) if (!node.hasAttribute("data-pq-store-hidden")) node.setAttribute("data-pq-store-hidden", "");
    state.hidden = hidden;
    const signature = JSON.stringify([entries.map(e => e.key), wide ? null : state.current, state.original, wide, town && kind === "classic" ? title(town) : ""]);

    if (wide && state.current !== state.lastShop) {
      root.scrollTop = 0;
      if (current?.panel) current.panel.scrollTop = 0;
    }
    if (signature === state.signature) {
      if (wide && state.lastShop !== state.current) {
        const previous = state.links.get(state.lastShop);
        previous?.classList.remove("primary");
        previous?.removeAttribute("aria-current");
        const next = state.links.get(state.current);
        next?.classList.add("primary");
        next?.setAttribute("aria-current", "page");
        state.lastShop = state.current;
      }
      return;
    }
    state.signature = signature;
    state.links = new Map();
    state.lastShop = state.current;
    const previousScroll = menu.scrollTop;
    state.action?.remove();
    state.action = null;
    menu.replaceChildren();
    menu.hidden = !entries.length;
    if (!entries.length) return;
    const reset = () => {
      if (kind === "town" || state.original) clearTownSearch(describe(root, kind).town);
      state.current = "";
      state.browsing = true;
      state.original = false;
      update(root, kind, true);
    };
    const bar = make("div", "", "pq-store-bar");
    menu.append(make("legend", "城鎮商店導覽", "legend"), bar);
    if (state.original) {
      bar.append(button("返回 NPC 選單", reset));
    } else if (current && !wide) {
      bar.append(button("‹ 選擇其他店家", reset), make("strong", current.label === "通用商店" ? "通用商人" : current.label, "pq-store-title"));
    } else {
      const townName = kind === "classic" && town ? title(town).split("：")[1] :
        kind === "town" ? text(root.querySelector(":scope > p:first-of-type")) : "";
      const heading = townName || (kind === "npc" ? "NPC 服務" : "城鎮廣場");
      bar.append(make("strong", heading, "pq-store-title"));
      state.action = button("原版列表", () => {
        state.original = true;
        update(root, kind, true);
      });
      placeOriginal(state, state.balance);
      const list = make("div", "", "pq-store-list");
      if (wide && state.nav && kind !== "square") {
        const categories = make("div", "", "pq-store-grid");
        for (const tab of state.nav.querySelectorAll("button")) {
          const link = button(text(tab) === "通用商店" ? "通用商人" : text(tab), () => tab.click(), "pq-store-merchant");
          if (tab.getAttribute("aria-current") === "page") link.classList.add("primary");
          categories.append(link);
        }
        menu.append(categories);
      }
      menu.append(list);
      const enter = entry => {
        const live = describe(root, kind).entries.find(e => e.key === entry.key);
        if (!live) return reset();
        if (kind === "square" && live.tab) return live.tab.click();
        state.browsing = false;
        state.current = live.key;
        const expand = live.panel.querySelector(':scope > legend button[aria-expanded="false"]');
        if (expand) expand.click();
        if (live.tab) {
          clearTownSearch(live.panel);
          live.tab.click();
        }
        update(root, kind, true);
      };
        const groups = kind === "square" ? [["市集", entries]] : groupMerchants(entries);
        for (const [category, matches] of groups) {
          const grid = make("div", "", "pq-store-grid");
          if (kind !== "square") {
            list.append(make("div", category + "（" + matches.length + "）", "pq-store-category"));
            grid.setAttribute("role", "group");
            grid.setAttribute("aria-label", category);
          }
          list.append(grid);
          for (const entry of matches) {
            const merchant = button(entry.label === "通用商店" ? "通用商人" : entry.label, () => enter(entry), "pq-store-merchant");
            if (entry.key === current?.key) {
              merchant.classList.add("primary");
              merchant.setAttribute("aria-current", "page");
            }
            state.links.set(entry.key, merchant);
            grid.append(merchant);
          }
        }
    }
    placeView(root, state, state.balance);
    if (wide) menu.scrollTop = previousScroll;
    if (focus) {
      (menu.querySelector('[aria-current="page"]') || menu.querySelector("button"))?.focus({ preventScroll: true });
      menu.scrollIntoView({ block: "nearest" });
    }
  }

  const quantitySelector = 'input[type="number"][aria-label$="購買數量"]';
  const steppers = new Map();

  function placeOriginal(state, balance) {
    if (!state.action) return;
    const pinned = Boolean(balance && state.wide);
    const target = pinned ? balance : state.menu.querySelector(".pq-store-bar");
    state.action.classList.toggle("pq-shop-original", pinned);
    if (state.action.parentNode !== target) {
      if (pinned) target.prepend(state.action);
      else target.append(state.action);
    }
  }

  const viewKey = "pq-shop-view";
  let compact = false;
  try { compact = localStorage.getItem(viewKey) === "list"; } catch {}

  function placeView(root, state, balance) {
    if (!state.view) {
      const view = make("span", "", "pq-shop-view");
      view.setAttribute("role", "group");
      view.setAttribute("aria-label", "商品瀏覽");
      for (const [label, list] of [["清單", true], ["列表", false]]) {
        const option = button(label, () => {
          compact = list;
          try { localStorage.setItem(viewKey, list ? "list" : "cards"); } catch {}
          for (const entry of mounts.values()) entry.renderView?.();
        }, "pq-view-option");
        option.title = list ? "清單：每列一件商品" : "列表：商品卡片";
        view.append(option);
      }
      state.view = view;
      state.renderView = () => {
        root.classList.toggle("pq-shop-compact", compact);
        [...view.children].forEach((option, i) => {
          const active = compact === (i === 0);
          option.setAttribute("aria-pressed", String(active));
          option.classList.toggle("primary", active);
        });
      };
      state.renderView();
    }
    const target = balance || state.menu.querySelector(".pq-store-bar");
    if (target && state.view.parentNode !== target) {
      if (balance && state.action?.parentNode === balance) state.action.after(state.view);
      else if (balance) balance.prepend(state.view);
      else target.append(state.view);
    }
  }

  function pinHeaders(root, state) {
    const area = state.nav ? state.nav.parentElement.parentElement : root;
    const balance = [...area.children].find(n => n.tagName === "P" && /持有\s*Zeny/i.test(text(n)));
    placeOriginal(state, balance);
    placeView(root, state, balance);
    if (!state.bounds) {
      state.fit = () => {
        let bottom = window.innerHeight;
        for (let el = root.parentElement; el && el !== document.body; el = el.parentElement) {
          if (/auto|scroll|hidden|clip/.test(getComputedStyle(el).overflowY)) {
            bottom = Math.min(bottom, el.getBoundingClientRect().top + el.clientHeight);
          }
        }
        const height = Math.max(180, Math.floor(bottom - root.getBoundingClientRect().top - 10));
        root.style.setProperty("--pq-height", height + "px");
      };
      state.bounds = new ResizeObserver(state.fit);
      state.bounds.observe(root.parentElement);
      window.addEventListener("resize", state.fit);
    }
    state.fit();
    if (state.balance !== balance) {
      state.balance?.classList.remove("pq-shop-balance");
      state.headerResize?.disconnect();
      state.balance = balance;
      if (balance) {
        balance.classList.add("pq-shop-balance");
        state.headerResize = new ResizeObserver(() => {
          root.style.setProperty("--pq-shop-offset", balance.getBoundingClientRect().height + "px");
        });
        state.headerResize.observe(balance);
      } else root.style.removeProperty("--pq-shop-offset");
    }
    root.classList.add("pq-shop-layout");
  }

  function attachDescription(input) {
    const row = input.closest("tr");
    const desc = row ? row.cells[0]?.querySelector("div.whitespace-pre-line") :
      input.parentElement.parentElement?.querySelector(":scope > p.whitespace-pre-line");
    if (!desc || !text(desc)) return null;
    const name = row ? row.cells[0] : desc.previousElementSibling;
    if (!name || name.matches("button, a, input, select")) return null;
    const oldTab = name.getAttribute("tabindex");
    const oldExpanded = name.getAttribute("aria-expanded");
    const toggle = event => {
      if (desc.contains(event.target) || event.target.closest("a, button, input, select, textarea, [role=button]")) return;
      if (event.type === "keydown") {
        if (event.target !== name || event.repeat || !["Enter", " "].includes(event.key)) return;
        event.preventDefault();
      } else if (!window.getSelection()?.isCollapsed) return;
      const folded = desc.classList.toggle("pq-shop-folded");
      name.setAttribute("aria-expanded", String(!folded));
    };
    name.tabIndex = 0;
    name.classList.add("pq-shop-name");
    name.setAttribute("aria-expanded", "false");
    desc.classList.add("pq-shop-folded");
    name.addEventListener("click", toggle);
    name.addEventListener("keydown", toggle);
    return () => {
      name.removeEventListener("click", toggle);
      name.removeEventListener("keydown", toggle);
      name.classList.remove("pq-shop-name");
      desc.classList.remove("pq-shop-folded");
      for (const [attr, value] of [["tabindex", oldTab], ["aria-expanded", oldExpanded]]) {
        if (value === null) name.removeAttribute(attr);
        else name.setAttribute(attr, value);
      }
    };
  }

  function syncQuantities() {
    for (const [input, pair] of steppers) {
      if (input.isConnected && mounts.has(pair.root) && input.matches(quantitySelector) &&
          input.previousElementSibling === pair.minus && input.nextElementSibling === pair.plus) {
        pair.refresh();
        continue;
      }
      for (const cell of pair.labels) delete cell.dataset.pqLabel;
      pair.detail?.();
      pair.minus.remove();
      pair.plus.remove();
      input.removeEventListener("input", pair.refresh);
      input.classList.remove("pq-buy-count");
      steppers.delete(input);
    }
    for (const root of mounts.keys()) {
      for (const input of root.querySelectorAll(quantitySelector)) {
        if (steppers.has(input)) continue;
        const min = () => Number(input.min || 1);
        const max = () => Number(input.max || 30000);
        const change = delta => {
          if (input.disabled || input.readOnly || !input.isConnected) return;
          const value = Number.isFinite(input.valueAsNumber) ? Math.floor(input.valueAsNumber) + delta : min();
          const next = Math.min(max(), Math.max(min(), value));
          // Use the native setter so the game's controlled input updates its total and weight.
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, String(next));
          input.dispatchEvent(new Event("input", { bubbles: true }));
          refresh();
        };
        const minus = button("−", () => change(-1), "pq-buy-step");
        const plus = button("+", () => change(1), "pq-buy-step");
        function refresh() {
          const locked = input.disabled || input.readOnly;
          const label = input.getAttribute("aria-label");
          minus.setAttribute("aria-label", "減少" + label);
          plus.setAttribute("aria-label", "增加" + label);
          minus.disabled = locked || input.valueAsNumber <= min();
          plus.disabled = locked || input.valueAsNumber >= max();
        }
        input.classList.add("pq-buy-count");
        input.before(minus);
        input.after(plus);
        input.addEventListener("input", refresh);
        const row = input.closest("tr");
        const labels = row?.cells.length === 4 && row.cells[3] === input.parentElement ?
          [row.cells[1], row.cells[2]] : [];
        labels.forEach((cell, i) => {
          cell.dataset.pqLabel = text(row.closest("table").tHead?.rows[0]?.cells[i + 1]) || ["單價", "持有"][i];
        });
        steppers.set(input, { root, labels, minus, plus, refresh, detail: attachDescription(input) });
        refresh();
      }
    }
  }

  function scan() {
    const roots = new Map();
    for (const legend of document.querySelectorAll("fieldset.xp-group > legend")) {
      const panel = legend.parentElement;
      if (title(panel) !== "通用商店") continue;
      const root = panel.parentElement;
      if (fields(root).some(p => /^城鎮商店(?:：|$)/.test(title(p)))) roots.set(root, "classic");
    }
    for (const nav of document.querySelectorAll('nav[aria-label="設定分類"]')) {
      const tabs = [...nav.querySelectorAll("button")];
      if (!["通用商店", "城鎮商店", "NPC 服務"].every(name => tabs.some(b => text(b) === name))) continue;
      const active = text(nav.querySelector('[aria-current="page"]'));
      const root = nav.nextElementSibling?.firstElementChild;
      if (!root || root.tagName !== "DIV") continue;
      if (active === "通用商店") roots.set(root, "square");
      if (active === "NPC 服務" && fields(root).length) roots.set(root, "npc");
      if (active === "城鎮商店" && root.querySelector('input[type="search"][placeholder="品名或道具 ID"]')) roots.set(root, "town");
    }
    for (const [root, state] of mounts) {
      if (roots.get(root) === state.kind) continue;
      state.resize.disconnect();
      state.bounds?.disconnect();
      window.removeEventListener("resize", state.fit);
      state.action?.remove();
      root.style.removeProperty("--pq-height");
      state.headerResize?.disconnect();
      state.balance?.classList.remove("pq-shop-balance");
      state.view?.remove();
      root.classList.remove("pq-shop-layout", "pq-shop-compact");
      root.style.removeProperty("--pq-shop-offset");
      state.nav?.classList.remove("pq-store-native-hidden");
      root.classList.remove("pq-store-wide");
      reveal(state);
      state.menu.remove();
      mounts.delete(root);
    }
    for (const [root, kind] of roots) {
      update(root, kind);
      pinHeaders(root, mounts.get(root));
    }
    syncQuantities();
  }
  // MutationObserver batches a render's edits before paint. A timer here
  // exposes the game's unstyled rows and expanded descriptions for several frames.
  const observer = new MutationObserver(records => {
    const relevant = records.some(r => {
      if (r.target.closest?.(".pq-store")) return false;
      if (r.target.closest?.(".pq-shop-layout") || r.target.closest?.('nav[aria-label="設定分類"]')) return true;
      if (r.type !== "childList") return false;
      if (r.target.previousElementSibling?.matches('nav[aria-label="設定分類"]')) return true;
      if (r.target.closest?.(".pq-shop-balance") && [...r.removedNodes].some(n =>
          n.matches?.(".pq-shop-original,.pq-shop-view"))) return true;
      if (mounts.size && [...mounts.keys()].some(root => !root.isConnected)) return true;
      return [...r.addedNodes].some(node => node.nodeType === 1 &&
        (node.matches("nav,fieldset,legend") || node.querySelector("nav,fieldset,legend")));
    });
    if (relevant) scan();
  });
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-current", "aria-expanded"] });
  scan();
})();
