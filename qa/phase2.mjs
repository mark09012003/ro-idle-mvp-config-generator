import {chromium} from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.QA_BASE || "http://127.0.0.1:4173/studio-9k4m2x/";
const OUT = process.env.QA_OUT || path.resolve("evidence-phase2");
const CHROME = process.env.QA_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
fs.mkdirSync(OUT, {recursive: true});

const results = [];
function check(name, ok, detail = "") {
  results.push({name, ok, detail});
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
}
const fmt = value => JSON.stringify(value);

const browser = await chromium.launch({executablePath: CHROME, headless: true});
const errors = {page: [], console: []};

async function newPage(context) {
  const page = await context.newPage();
  page.on("pageerror", error => errors.page.push(error.message));
  page.on("console", message => {
    if (message.type() !== "error") return;
    const loc = message.location?.()?.url || "";
    if (/favicon\.ico/.test(loc) || /Failed to load resource/.test(message.text())) return;
    errors.console.push(message.text());
  });
  return page;
}
async function ready(page) {
  await page.goto(BASE + "?qa=1", {waitUntil: "networkidle"});
  await page.waitForFunction(() => document.querySelectorAll("#stat-allocator .stat-row").length === 6, null, {timeout: 20000});
  await page.waitForTimeout(900);
}
async function shot(page, name, fullPage = true) {
  await page.screenshot({path: path.join(OUT, `${name}.png`), fullPage});
}
async function tab(page, id) {
  await page.click(`[data-tab="${id}"]`);
  await page.waitForTimeout(400);
}
async function overflow(page) {
  return page.evaluate(() => ({
    vw: document.documentElement.clientWidth,
    scrollW: document.documentElement.scrollWidth,
  }));
}

// ---------- 1440 light ----------
const dctx = await browser.newContext({viewport: {width: 1440, height: 900}, colorScheme: "light"});
const page = await newPage(dctx);
await ready(page);

const statShape = await page.evaluate(() => [...document.querySelectorAll("#stat-allocator .stat-row")].map(row => ({
  stat: row.dataset.stat,
  cells: [...row.querySelectorAll(".stat-cell")].map(cell => ({
    label: cell.querySelector(".stat-cell-label")?.textContent.trim(),
    value: cell.querySelector(".stat-cell-value")?.textContent.trim(),
    fontSize: parseFloat(getComputedStyle(cell.querySelector(".stat-cell-value")).fontSize),
  })),
  aria: row.getAttribute("aria-label"),
})));
check("stats: six stat rows render", statShape.length === 6, String(statShape.length));
check("stats: each row separates base/equip/final",
  statShape.every(row => row.cells.length === 3 && row.cells.map(c => c.label).join("/") === "基礎/裝備/最終"),
  fmt(statShape.map(row => row.cells.map(c => c.label))));
check("stats: every breakdown value is readable and non-empty",
  statShape.every(row => row.cells.every(c => c.value && c.fontSize >= 13)),
  fmt(statShape.map(row => row.cells.map(c => `${c.value}@${c.fontSize}px`))));
check("stats: row aria-label names base, equip and final",
  statShape.every(row => /基礎/.test(row.aria) && /裝備/.test(row.aria) && /最終/.test(row.aria)),
  statShape[0]?.aria);
const breakdownMath = await page.evaluate(() => window.__studioQa.statBreakdown());
check("stats: final = base + equipment when no buffs are active",
  breakdownMath.every(row => row.final === row.base + row.equip),
  fmt(breakdownMath));
check("stats: equipment contributes at least one stat on the default build",
  breakdownMath.some(row => row.equip !== 0),
  fmt(breakdownMath.map(row => `${row.stat}${row.equip >= 0 ? "+" : ""}${row.equip}`)));
await shot(page, "p2-01-desktop-light-stats");

// stat step still works with the new three-column row
const strBaseBefore = Number(await page.locator('#stat-allocator .stat-row[data-stat="str"]').getAttribute("data-base"));
await page.getByRole("button", {name: "STR 增加 1 點"}).click();
await page.waitForTimeout(1200);
const strBaseAfter = Number(await page.locator('#stat-allocator .stat-row[data-stat="str"]').getAttribute("data-base"));
check("stats: +1 updates the base column", strBaseAfter === strBaseBefore + 1, `${strBaseBefore} -> ${strBaseAfter}`);
await page.getByRole("button", {name: "STR 減少 1 點"}).click();
await page.waitForTimeout(700);

// ---------- gear: all slots, icons, placeholders ----------
await tab(page, "gear");
await page.waitForSelector("#gear-grid .gear-slot-card", {timeout: 15000});
const gearShape = await page.evaluate(() => [...document.querySelectorAll("#gear-grid .gear-slot-card")].map(card => {
  const icon = card.querySelector(".gear-slot-icon");
  const svg = icon?.querySelector("svg");
  const ir = icon?.getBoundingClientRect();
  const cr = card.getBoundingClientRect();
  return {
    slot: card.dataset.slot,
    icon: icon?.dataset.icon,
    label: icon?.getAttribute("aria-label"),
    empty: icon?.classList.contains("is-empty"),
    paths: svg?.querySelectorAll("path").length ?? 0,
    iconW: Math.round(ir?.width ?? 0),
    iconH: Math.round(ir?.height ?? 0),
    inside: Boolean(ir && ir.left >= cr.left - 1 && ir.right <= cr.right + 1 && ir.top >= cr.top - 1 && ir.bottom <= cr.bottom + 1),
  };
}));
check("gear: ten slots render", gearShape.length === 10, String(gearShape.length));
check("gear: every slot has an icon with drawn paths",
  gearShape.every(item => item.icon && item.icon !== "unknown" && item.paths > 0),
  fmt(gearShape.map(item => `${item.slot}:${item.icon}/${item.paths}`)));
check("gear: every icon stays inside its card and is at least 38px",
  gearShape.every(item => item.inside && item.iconW >= 38 && item.iconH >= 38),
  fmt(gearShape.map(item => `${item.slot}:${item.iconW}x${item.iconH}/${item.inside}`)));
check("gear: icons carry an item/slot aria-label (safe placeholder included)",
  gearShape.every(item => item.label && (/圖示/.test(item.label) || item.label.includes("，"))),
  fmt(gearShape.map(item => `${item.slot}:${item.label}`)));
check("gear: empty slots use a safe placeholder state",
  gearShape.filter(item => item.empty).length >= 1,
  `${gearShape.filter(item => item.empty).length} empty placeholders`);
const gearIds = gearShape.map(item => item.slot);
check("gear: all ten classic slot ids are covered exactly once",
  gearIds.length === 10 && new Set(gearIds).size === 10 &&
    ["weapon", "shield", "armor", "garment", "shoes", "headTop", "headMid", "headLow", "accessory1", "accessory2"].every(id => gearIds.includes(id)),
  gearIds.join(","));
await shot(page, "p2-02-desktop-light-gear");

const slotNames = await page.evaluate(() => [...document.querySelectorAll("#gear-grid .gear-slot-card")].map(card => ({
  slot: card.dataset.slot,
  name: card.querySelector(".gear-slot-top span")?.textContent.trim(),
})));
const slotAudit = [];
for (const {slot, name} of slotNames) {
  const card = page.locator(`#gear-grid .gear-slot-card[data-slot="${slot}"]`);
  await card.scrollIntoViewIfNeeded();
  await card.click();
  await page.waitForSelector("#slot-editor:not([hidden])", {timeout: 5000});
  const title = (await page.locator("#slot-editor-title").innerText()).trim();
  const choices = await page.locator("#slot-item-panel .slot-item-card").count();
  slotAudit.push({slot, name, title, choices});
  await page.keyboard.press("Escape");
  await page.waitForTimeout(120);
}
check("gear: all ten slots open their editor with item choices",
  slotAudit.length === 10 && slotAudit.every(item => item.choices > 0 && item.title.includes(item.name)),
  fmt(slotAudit));
await page.waitForSelector("#slot-editor", {state: "hidden"});

// immediate recalculation contract (130ms debounce + engine)
await page.locator('#gear-grid .gear-slot-card[data-slot="weapon"]').click();
await page.waitForSelector("#slot-editor:not([hidden])");
const previewBefore = await page.evaluate(() => window.__studioQa.lastPreviewAt);
const itemBefore = await page.locator("#slot-editor-current").innerText();
const t0 = Date.now();
await page.locator("#slot-item-panel .slot-item-card").first().click();
let recalcMs = null;
try {
  await page.waitForFunction(before => window.__studioQa.lastPreviewAt > before, previewBefore, {timeout: 3000});
  recalcMs = Date.now() - t0;
} catch {}
const itemAfter = await page.locator("#slot-editor-current").innerText();
check("gear: equipping refreshes the live preview", itemAfter !== itemBefore, `${itemBefore} => ${itemAfter}`);
check("gear: recalculation lands within the 130ms-debounce contract window", recalcMs !== null && recalcMs < 1500, `${recalcMs}ms`);
await shot(page, "p2-03-desktop-light-gear-editor", false);
await page.keyboard.press("Escape");

// one-click fill: real item names + icons for all available slots
await page.click("#gear-autofill-btn");
let filled = 0;
try {
  await page.waitForFunction(() => document.querySelectorAll("#gear-grid .gear-slot-card:not(:has(.gear-slot-icon.is-empty))").length >= 8, null, {timeout: 15000});
} catch {}
filled = await page.locator("#gear-grid .gear-slot-card:not(:has(.gear-slot-icon.is-empty))").count();
const blockedCount = await page.locator("#gear-grid .gear-slot-card.is-blocked").count();
const filledIcons = await page.evaluate(() => [...document.querySelectorAll("#gear-grid .gear-slot-card:not(:has(.gear-slot-icon.is-empty))")].map(card => ({
  slot: card.dataset.slot,
  icon: card.querySelector(".gear-slot-icon")?.dataset.icon,
  name: card.querySelector(".gear-slot-name")?.textContent.trim(),
})));
check("gear: one-click fill covers every legal slot", filled + blockedCount === 10, `${filled} filled + ${blockedCount} blocked`);
check("gear: accessory slots receive items from one-click fill",
  filledIcons.some(item => item.slot === "accessory1") && filledIcons.some(item => item.slot === "accessory2"),
  fmt(filledIcons.map(item => item.slot)));
check("gear: filled slots keep non-empty icons and item names",
  filledIcons.every(item => item.icon && item.name && !item.name.includes("無裝備")),
  fmt(filledIcons));
const filledBreakdown = await page.evaluate(() => window.__studioQa.statBreakdown());
check("gear: six-stat breakdown stays consistent after mass equip",
  filledBreakdown.length === 6 && filledBreakdown.every(row => row.final === row.base + row.equip),
  fmt(filledBreakdown));
await shot(page, "p2-04-desktop-light-gear-filled");

// fallback + weapon category mapping
const fallback = await page.evaluate(() => {
  const node = window.__studioQa.createGearSlotIcon("not-a-slot", null);
  return {key: node.dataset.icon, paths: node.querySelectorAll("path").length, empty: node.classList.contains("is-empty")};
});
check("gear: unknown slot falls back to the safe original glyph",
  fallback.key === "unknown" && fallback.paths > 0,
  fmt(fallback));
const weaponMap = await page.evaluate(() => {
  const cases = {
    "1hSword": "sword", "2hSword": "sword", dagger: "dagger", "1hAxe": "axe", "2hAxe": "axe",
    "1hSpear": "spear", "2hSpear": "spear", mace: "mace", bow: "bow", staff: "staff",
    "2hStaff": "staff", book: "book", knuckle: "knuckle", instrument: "instrument", whip: "whip", katar: "katar",
  };
  return Object.fromEntries(Object.entries(cases).map(([type, expected]) => [type, {
    expected, actual: window.__studioQa.gearIconKeyFor("weapon", {weaponType: type}),
  }]));
});
check("gear: all 16 weapon categories map to a distinct/safe glyph",
  Object.values(weaponMap).every(item => item.actual === item.expected),
  fmt(weaponMap));

// keyboard
await page.locator('#gear-grid .gear-slot-card[data-slot="headTop"]').focus();
await page.keyboard.press("Enter");
await page.waitForTimeout(300);
check("keyboard: Enter opens the equipment editor", await page.locator("#slot-editor").isVisible());
await page.keyboard.press("Escape");
await page.waitForTimeout(250);
check("keyboard: Escape closes the equipment editor", await page.locator("#slot-editor").isHidden());
await page.locator('#gear-grid .gear-slot-card[data-slot="armor"]').focus();
await page.keyboard.press(" ");
await page.waitForTimeout(300);
check("keyboard: Space opens the equipment editor", await page.locator("#slot-editor").isVisible());
await page.keyboard.press("Escape");
await page.waitForTimeout(200);

// ---------- 1440 dark ----------
await page.click("#theme-toggle");
await page.waitForTimeout(450);
check("dark: theme switches to dark", await page.evaluate(() => document.documentElement.dataset.theme === "dark"));
const darkContrast = await page.evaluate(() => {
  const parse = c => (c.match(/[\d.]+/g) || []).map(Number).slice(0, 3);
  const lum = rgb => {
    const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
  };
  const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  const cell = document.querySelector("#stat-allocator .stat-cell-final");
  const value = cell.querySelector(".stat-cell-value");
  const icon = document.querySelector("#gear-grid .gear-slot-icon");
  return {
    value: ratio(parse(getComputedStyle(value).color), parse(getComputedStyle(cell).backgroundColor)).toFixed(2),
    icon: ratio(parse(getComputedStyle(icon).color), parse(getComputedStyle(icon).backgroundColor)).toFixed(2),
  };
});
check("dark: stat values keep >= 4.5 contrast", Number(darkContrast.value) >= 4.5, fmt(darkContrast));
check("dark: equipment glyphs keep >= 3 contrast", Number(darkContrast.icon) >= 3, fmt(darkContrast));
await tab(page, "build");
await shot(page, "p2-05-desktop-dark-stats");
await tab(page, "gear");
await shot(page, "p2-06-desktop-dark-gear");

// ---------- regression smoke on the same desktop page ----------
await tab(page, "buffs");
check("regression: buff groups still render", (await page.locator("#extra-buffs .buff-group").count()) >= 5);
await tab(page, "skills");
check("regression: skill tree still renders", (await page.locator(".skill-node").count()) > 10);
await tab(page, "simulate");
await page.selectOption("#monster", "999999");
await page.click("#live-sim-run");
let dpsOk = false;
try {
  await page.waitForFunction(() => {
    const text = document.querySelector("#live-dps-val")?.textContent.trim();
    return Boolean(text && text !== "—" && text !== "0");
  }, null, {timeout: 30000});
  dpsOk = true;
} catch {}
check("regression: DPS simulation returns a value", dpsOk, await page.locator("#live-dps-val").innerText());
await tab(page, "tower");
check("regression: tower tab renders content", (await page.locator("#tab-tower").innerText()).length > 50);

// ---------- 390 mobile light / dark ----------
const mctx = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: "light"});
const mp = await newPage(mctx);
await ready(mp);
const mobileStats = await mp.evaluate(() => {
  const allocator = document.querySelector("#stat-allocator");
  const rows = [...allocator.querySelectorAll(".stat-row")];
  return {
    cols: getComputedStyle(allocator).gridTemplateColumns.split(" ").length,
    rows: rows.length,
    cellsFit: rows.every(row => [...row.querySelectorAll(".stat-cell")].every(cell => cell.scrollWidth <= cell.clientWidth + 1)),
    stepMin: Math.min(...[...allocator.querySelectorAll(".stat-step-btn")].map(button => button.getBoundingClientRect().height)),
    overflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
  };
});
check("mobile 390: no horizontal overflow", mobileStats.overflow, fmt(await overflow(mp)));
check("mobile 390: six stats in a single column", mobileStats.cols === 1 && mobileStats.rows === 6, fmt(mobileStats));
check("mobile 390: stat cells fit without clipping", mobileStats.cellsFit, fmt(mobileStats));
check("mobile 390: stat step controls stay >= 44px", mobileStats.stepMin >= 44, `${mobileStats.stepMin}px`);
const mStrBefore = Number(await mp.locator('#stat-allocator .stat-row[data-stat="str"]').getAttribute("data-base"));
await mp.getByRole("button", {name: "STR 增加 1 點"}).tap();
await mp.waitForTimeout(900);
const mStrAfter = Number(await mp.locator('#stat-allocator .stat-row[data-stat="str"]').getAttribute("data-base"));
check("mobile 390: touch step updates the base stat", mStrAfter === mStrBefore + 1, `${mStrBefore} -> ${mStrAfter}`);
await shot(mp, "p2-07-mobile-light-stats");
await tab(mp, "gear");
const mobileGear = await mp.evaluate(() => {
  const grid = document.querySelector("#gear-grid");
  const cards = [...grid.querySelectorAll(".gear-slot-card")];
  return {
    cols: getComputedStyle(grid).gridTemplateColumns.split(" ").length,
    icons: grid.querySelectorAll(".gear-slot-icon").length,
    cards: cards.length,
    minCardH: Math.min(...cards.map(card => card.getBoundingClientRect().height)),
    overflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
  };
});
check("mobile 390: gear uses a single readable column", mobileGear.cols === 1, String(mobileGear.cols));
check("mobile 390: ten gear icons remain visible", mobileGear.cards === 10 && mobileGear.icons === 10, fmt(mobileGear));
check("mobile 390: gear cards remain touch-sized", mobileGear.minCardH >= 44, `${mobileGear.minCardH}px`);
check("mobile 390: gear does not overflow", mobileGear.overflow, fmt(await overflow(mp)));
await shot(mp, "p2-08-mobile-light-gear");
await mp.locator('#gear-grid .gear-slot-card[data-slot="headTop"]').tap();
await mp.waitForTimeout(500);
check("mobile 390: tapping a slot opens the bottom sheet", await mp.locator("#slot-editor").isVisible());
await shot(mp, "p2-09-mobile-light-gear-sheet", false);
await mp.locator("#slot-editor-close").tap();
await mp.waitForTimeout(350);
check("mobile 390: close button dismisses the sheet", await mp.locator("#slot-editor").isHidden());
await mp.click("#theme-toggle");
await mp.waitForTimeout(450);
await shot(mp, "p2-10-mobile-dark-gear");
check("mobile 390 dark: no horizontal overflow", (await overflow(mp)).scrollW <= (await overflow(mp)).vw + 1, fmt(await overflow(mp)));

// ---------- 768 tablet light + dark ----------
const tctx = await browser.newContext({viewport: {width: 768, height: 1024}, colorScheme: "light"});
const tp = await newPage(tctx);
await ready(tp);
await tab(tp, "gear");
const tablet = await tp.evaluate(() => {
  const grid = document.querySelector("#gear-grid");
  return {
    cols: getComputedStyle(grid).gridTemplateColumns.split(" ").length,
    icons: grid.querySelectorAll(".gear-slot-icon").length,
    overflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
  };
});
check("tablet 768: gear reflows without overflow", tablet.overflow && tablet.cols >= 2, fmt(tablet));
check("tablet 768: ten icons render", tablet.icons === 10, String(tablet.icons));
await shot(tp, "p2-11-tablet-light-gear");
await tp.click("#theme-toggle");
await tp.waitForTimeout(400);
await tp.locator('#gear-grid .gear-slot-card[data-slot="weapon"]').click();
await tp.waitForTimeout(500);
check("tablet 768 dark: editor is a bottom sheet", await tp.locator("#slot-editor").evaluate(el => getComputedStyle(el).position) === "fixed");
await shot(tp, "p2-12-tablet-dark-gear-sheet", false);
await tp.keyboard.press("Escape");
await tp.waitForTimeout(250);
check("tablet 768 dark: Escape closes the sheet", await tp.locator("#slot-editor").isHidden());

check("desktop: no page errors", errors.page.length === 0, errors.page.join(" | "));
check("desktop: no unexpected console errors", errors.console.length === 0, errors.console.join(" | "));

const out = {base: BASE, chrome: CHROME, results, errors};
fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify(out, null, 2));
console.log(`\nSUMMARY ${results.filter(item => item.ok).length}/${results.length} passed`);
console.log(`errors: page=${errors.page.length} console=${errors.console.length}`);
await browser.close();
if (results.some(item => !item.ok)) process.exitCode = 2;
