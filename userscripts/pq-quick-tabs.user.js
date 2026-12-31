// ==UserScript==
// @name         PQ 精簡版八項捷徑
// @namespace    https://github.com/mark09012003/ro-idle-mvp-config-generator
// @version      1.44.82
// @description  保留原有捷徑，自動補到八項並保留全部功能。
// @match        https://playpq.com/*
// @run-at       document-idle
// @grant        none
// @noframes
// @downloadURL  https://raw.githubusercontent.com/mark09012003/ro-idle-mvp-config-generator/main/userscripts/pq-quick-tabs.user.js
// @updateURL    https://raw.githubusercontent.com/mark09012003/ro-idle-mvp-config-generator/main/userscripts/pq-quick-tabs.user.js
// ==/UserScript==

(() => {
  "use strict";
  const marker = "data-pq-eight-tabs";
  if (document.documentElement.hasAttribute(marker)) return;
  document.documentElement.setAttribute(marker, "");
  const selector = 'nav.pq-nav[aria-label="主選單"]';
  const order = ["商店與 NPC", "掛機設定", "隊伍", "查詢", "統計", "職業", "寵物", "公會"];
  const short = new Map([["商店與 NPC","商店"], ["分身面板","分身"], ["手推車與攤位","攤位"],
    ["輸出統計","輸出"], ["魔物終結塔","終結塔"]]);
  const label = node => node.textContent.trim();
  const items = dialog => [...dialog.querySelectorAll(".pq-results button.xp-menu-item")];
  const style = document.createElement("style");
  style.textContent = `
    .pq-focus nav.pq-nav[data-pq-expanded] { flex-wrap: wrap; min-width: 0; }
    .pq-focus nav.pq-nav[data-pq-expanded] > button { flex-shrink: 0; }
    .pq-focus nav.pq-nav[data-pq-expanded]:has(.pq-extra-tab[aria-pressed=true]) > button[aria-haspopup=dialog] {
      box-shadow: none; color: var(--title-text);
    }
  `;
  document.head.append(style);

  function update(nav) {
    const dialog = nav.nextElementSibling;
    const more = nav.querySelector('button[aria-haspopup="dialog"]');
    if (!more || !dialog?.matches('dialog[aria-label="全部功能"]')) return;
    // Directory search temporarily filters the native choices.
    if (dialog.querySelector('input[type="search"]')?.value) return;
    const available = new Map(items(dialog).map(b => [label(b), b]));
    const native = [...nav.querySelectorAll(":scope > button:not(.pq-extra-tab)")].filter(b => b !== more);
    const used = new Set(native.map(b => label(b.querySelector("span") || b)));
    const extra = [...nav.querySelectorAll(".pq-extra-tab")];
    const wanted = [];
    for (const name of new Set([...order, ...available.keys()])) {
      if (native.length + wanted.length >= 8) break;
      const caption = short.get(name) || name;
      if (used.has(caption) || !available.has(name)) continue;
      used.add(caption);
      wanted.push(name);
    }
    extra.slice(wanted.length).forEach(b => b.remove());
    wanted.forEach((name, i) => {
      let button = extra[i];
      if (!button) {
        button = document.createElement("button");
        button.type = "button";
        button.className = "pq-extra-tab";
        button.append(document.createElement("span"));
        button.addEventListener("click", () => {
          const target = items(nav.nextElementSibling).find(b => label(b) === button.title);
          target?.click();
        });
        nav.insertBefore(button, more);
      }
      if (button.title !== name) {
        button.title = name;
        button.firstElementChild.textContent = short.get(name) || name;
      }
      const pressed = available.get(name).getAttribute("aria-pressed") || "false";
      if (button.getAttribute("aria-pressed") !== pressed) button.setAttribute("aria-pressed", pressed);
    });
    nav.toggleAttribute("data-pq-expanded", wanted.length > 0);
  }

  const scan = () => document.querySelectorAll(selector).forEach(update);
  new MutationObserver(records => {
    if (records.some(r => (r.target.nodeType === 3 ? r.target.parentElement : r.target)?.closest(".pq-nav, .pq-directory") ||
      [...r.addedNodes].some(n => n.nodeType === 1 && (n.matches(".pq-nav, .pq-directory") || n.querySelector(selector))))) scan();
  }).observe(document.body, { subtree: true, childList: true, characterData: true,
    attributes: true, attributeFilter: ["aria-pressed", "open"] });
  scan();
})();
