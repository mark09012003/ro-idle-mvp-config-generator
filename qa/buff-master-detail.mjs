import {chromium} from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.QA_BASE || "http://127.0.0.1:4173/studio-9k4m2x/";
const OUT = process.env.QA_OUT || path.resolve("evidence-buff");
const CHROME = process.env.QA_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
fs.mkdirSync(OUT, {recursive: true});

const results = [];
const errors = [];
const check = (name, ok, detail = "") => {
  results.push({name, ok, detail});
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const browser = await chromium.launch({executablePath: CHROME, headless: true});

async function openPage({width, height, mobile = false, colorScheme = "light"}) {
  const context = await browser.newContext({
    viewport: {width, height},
    deviceScaleFactor: mobile ? 2 : 1,
    isMobile: mobile,
    hasTouch: mobile,
    colorScheme,
  });
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(`${width}px page: ${error.message}`));
  page.on("console", message => {
    if (message.type() === "error" && !/favicon\.ico|Failed to load resource/.test(message.text())) {
      errors.push(`${width}px console: ${message.text()}`);
    }
  });
  await page.goto(`${BASE}?qa=buff-master-detail`, {waitUntil: "networkidle"});
  await page.waitForFunction(() => document.querySelectorAll("#extra-buffs .effect-row").length >= 80, null, {timeout: 20000});
  await page.click('[data-tab="buffs"]');
  await page.waitForTimeout(300);
  return {context, page};
}

async function geometry(page, selector) {
  return page.locator(selector).first().evaluate(el => {
    const r = el.getBoundingClientRect();
    return {x: r.x, y: r.y, width: r.width, height: r.height};
  });
}

// Desktop: persistent two-column inspector, stable list, and unchanged DPS settings shape.
const desktop = await openPage({width: 1440, height: 900});
const dp = desktop.page;
const row = dp.locator("#extra-buffs .effect-row").first();
const firstId = await row.getAttribute("data-effect");
const rowBefore = await geometry(dp, "#extra-buffs .effect-row");
const listBefore = await geometry(dp, "#extra-buffs");
const columns = await dp.locator(".buff-master-detail").evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length);
check("1440: fixed two-column master/detail", columns === 2, `${columns} columns`);
check("data: exactly 80 manual Buff entries remain", await dp.locator("#extra-buffs .effect-row").count() === 80);

await row.locator(".buff-select-button").focus();
await dp.keyboard.press("Enter");
check("keyboard: Enter selects the focused Buff", await row.locator(".buff-select-button").getAttribute("aria-pressed") === "true");
const rowAfter = await geometry(dp, "#extra-buffs .effect-row");
const listAfter = await geometry(dp, "#extra-buffs");
check("desktop: selecting a Buff does not insert inline settings", await row.locator(".effect-parameters").isHidden());
check("desktop: detail inspector stays visible", await dp.locator("#buff-inspector").isVisible());
check("desktop: selection causes no list geometry shift",
  Math.abs(rowAfter.height - rowBefore.height) < 1 &&
  Math.abs(rowAfter.y - rowBefore.y) < 1 &&
  Math.abs(listAfter.height - listBefore.height) < 1,
  `row ${rowBefore.height}px→${rowAfter.height}px; list ${listBefore.height}px→${listAfter.height}px`);
check("desktop: selection and activation are separate actions", !(await row.locator(".effect-toggle").isChecked()));

await dp.locator("#buff-inspector-toggle").click();
await dp.locator('#buff-inspector-parameters input[data-parameter="seconds"]').fill("45");
await dp.waitForTimeout(250);
const persisted = await dp.evaluate(() => JSON.parse(localStorage.getItem("ro-idle-studio-dps-settings-v1") || "null"));
const savedBuff = persisted?.extraBuffs?.find(item => item.id === firstId);
check("parameters: enabling reflects in the list and tab badge",
  await row.locator(".effect-toggle").isChecked() && (await dp.locator("#tab-badge-buffs").innerText()).trim() !== "");
check("storage: parameters save immediately in the existing localStorage contract",
  savedBuff?.params?.seconds === "45" && Array.isArray(persisted.extraBuffs),
  JSON.stringify(savedBuff ?? null));
await dp.locator('[data-buff-view="selected"]').click();
check("filter: selected-only view keeps enabled entries", await dp.locator("#extra-buffs .effect-row:not([hidden])").count() === 1);
await dp.locator('[data-buff-view="all"]').click();
await dp.locator("#buff-inspector-next").click();
check("desktop: next Buff switches the persistent inspector", await dp.locator("#buff-inspector-title").innerText() !== "選取一項 Buff");
await dp.screenshot({path: path.join(OUT, "buff-1440-light-master-detail.png"), fullPage: true});
await row.locator(".buff-select-button").click();
await dp.waitForTimeout(250);
await dp.reload({waitUntil: "networkidle"});
await dp.waitForFunction(() => document.querySelectorAll("#extra-buffs .effect-row").length >= 80, null, {timeout: 20000});
await dp.click('[data-tab="buffs"]');
check("storage: enabled Buff and parameters restore after reload",
  await dp.locator("#extra-buffs .effect-toggle:checked").count() === 1 &&
  await dp.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem("ro-idle-studio-dps-settings-v1") || "null");
    return saved?.extraBuffs?.length === 1 && saved.extraBuffs[0]?.params?.seconds === "45";
  }));
await desktop.context.close();

// Wide desktop, dark theme: same master/detail at 1920px with no horizontal overflow.
const wide = await openPage({width: 1920, height: 1080});
const wp = wide.page;
await wp.click("#theme-toggle");
await wp.locator("#extra-buffs .buff-select-button").first().click();
const wideLayout = await wp.evaluate(() => ({
  columns: getComputedStyle(document.querySelector(".buff-master-detail")).gridTemplateColumns.split(" ").length,
  overflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
  inspector: getComputedStyle(document.querySelector("#buff-inspector")).position,
  theme: document.documentElement.dataset.theme,
}));
check("1920 dark: two-column inspector without horizontal overflow",
  wideLayout.columns === 2 && wideLayout.overflow && wideLayout.theme === "dark",
  JSON.stringify(wideLayout));
await wp.screenshot({path: path.join(OUT, "buff-1920-dark-master-detail.png"), fullPage: true});
await wide.context.close();

// Phone: a fixed bottom sheet overlays the stable browse list and returns focus to its source.
const phone = await openPage({width: 390, height: 844, mobile: true});
const mp = phone.page;
const mobileRow = mp.locator("#extra-buffs .effect-row").first();
const mobileFirstId = await mobileRow.getAttribute("data-effect");
await mobileRow.scrollIntoViewIfNeeded();
await mp.waitForTimeout(100);
const mobileBefore = await geometry(mp, "#extra-buffs .effect-row");
await mobileRow.locator(".buff-select-button").tap();
const sheet = await mp.locator("#buff-inspector").evaluate(el => {
  const r = el.getBoundingClientRect();
  const style = getComputedStyle(el);
  return {
    position: style.position,
    bottom: Math.round(innerHeight - r.bottom),
    height: Math.round(r.height),
    viewport: innerHeight,
    visualViewport: Math.round(visualViewport?.height ?? 0),
    cssBottom: style.bottom,
    bodyTransform: getComputedStyle(document.body).transform,
    parent: el.parentElement?.tagName,
  };
});
const mobileAfter = await geometry(mp, "#extra-buffs .effect-row");
check("390: selection opens a fixed bottom sheet", await mp.locator("#buff-inspector").isVisible() && sheet.position === "fixed" && sheet.bottom <= 2,
  JSON.stringify(sheet));
check("390: the list does not move when the sheet opens",
  Math.abs(mobileAfter.y - mobileBefore.y) < 1 && Math.abs(mobileAfter.height - mobileBefore.height) < 1,
  `${mobileBefore.y}/${mobileBefore.height} → ${mobileAfter.y}/${mobileAfter.height}`);
check("390: sheet provides previous/next navigation",
  await mp.locator("#buff-inspector-prev").isVisible() && await mp.locator("#buff-inspector-next").isVisible());
await mp.locator("#buff-inspector-toggle").focus();
await mp.keyboard.press("Tab");
const tabWrappedForward = await mp.evaluate(() => document.activeElement?.id === "buff-inspector-prev");
await mp.keyboard.press("Shift+Tab");
const tabWrappedBackward = await mp.evaluate(() => document.activeElement?.id === "buff-inspector-toggle");
check("390: keyboard focus stays inside the open settings sheet", tabWrappedForward && tabWrappedBackward);
await mp.locator("#buff-inspector-next").tap();
const nextId = await mp.locator("#extra-buffs .effect-row.is-inspected").getAttribute("data-effect");
check("390: next Buff is reachable without closing the sheet", nextId !== mobileFirstId, `${mobileFirstId} → ${nextId}`);
await mp.screenshot({path: path.join(OUT, "buff-390-light-sheet.png"), fullPage: false});
await mp.locator("#buff-inspector-close").tap();
await mp.waitForTimeout(100);
const focusReturned = await mp.evaluate(id => {
  const active = document.activeElement?.closest(".effect-row");
  return {
    matches: active?.dataset.effect === id && document.activeElement?.classList.contains("buff-select-button"),
    activeClass: document.activeElement?.className,
    activeId: active?.dataset.effect,
  };
}, mobileFirstId);
check("390: closing returns focus to the original Buff", focusReturned.matches, JSON.stringify(focusReturned));
check("390: Buff layout has no horizontal overflow",
  await mp.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
await phone.context.close();

// Tablet dark: touch operation, sheet closure, and keyboard Escape.
const tablet = await openPage({width: 768, height: 1024, colorScheme: "dark"});
const tp = tablet.page;
await tp.locator("#extra-buffs .buff-select-button").first().click();
const tabletState = await tp.evaluate(() => ({
  columns: getComputedStyle(document.querySelector(".buff-master-detail")).gridTemplateColumns.split(" ").length,
  position: getComputedStyle(document.querySelector("#buff-inspector")).position,
  theme: document.querySelector("body").dataset.theme || document.documentElement.dataset.theme,
  overflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
}));
check("768 dark: single-column browse surface opens an accessible sheet",
  tabletState.columns === 1 && tabletState.position === "fixed" && tabletState.overflow,
  JSON.stringify(tabletState));
await tp.screenshot({path: path.join(OUT, "buff-768-dark-sheet.png"), fullPage: false});
await tp.keyboard.press("Escape");
await tp.waitForTimeout(100);
check("768: Escape closes the sheet and restores focus",
  await tp.locator("#buff-inspector").isHidden() &&
  await tp.evaluate(() => document.activeElement?.classList.contains("buff-select-button")));
await tablet.context.close();

check("runtime: no uncaught page or console errors", errors.length === 0, errors.join(" | "));
fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify({base: BASE, results, errors}, null, 2));
console.log(`\nSUMMARY ${results.filter(item => item.ok).length}/${results.length} passed`);
await browser.close();
if (results.some(item => !item.ok)) process.exitCode = 2;
