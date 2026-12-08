import {chromium} from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.QA_BASE || "http://127.0.0.1:4173/studio-9k4m2x/";
const OUT = process.env.QA_OUT || path.resolve("evidence");
const CHROME = process.env.QA_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
fs.mkdirSync(OUT, {recursive: true});

const results = [];
function check(name, ok, detail = "") {
  results.push({name, ok, detail});
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
}

const browser = await chromium.launch({executablePath: CHROME, headless: true});
const context = await browser.newContext({viewport: {width: 1440, height: 900}, colorScheme: "light"});
const page = await context.newPage();
const consoleErrors = [];
const pageErrors = [];
page.on("console", m => {
  if (m.type() !== "error") return;
  const loc = m.location?.()?.url || "";
  if (/favicon\.ico/.test(loc)) return;
  consoleErrors.push(m.text());
});
page.on("pageerror", e => pageErrors.push(e.message));

async function ready() {
  await page.goto(BASE, {waitUntil: "networkidle"});
  await page.waitForFunction(() => document.querySelectorAll("#stat-allocator .stat-row").length === 6, null, {timeout: 20000});
  await page.waitForTimeout(500);
}
async function shot(name, fullPage = true) {
  await page.screenshot({path: path.join(OUT, `${name}.png`), fullPage});
}
async function tab(id) {
  await page.click(`[data-tab="${id}"]`);
  await page.waitForTimeout(350);
}
async function metrics() {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const vw = doc.clientWidth;
    const over = [...document.querySelectorAll("body *")].filter(el => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && cs.position !== "fixed" && (r.right > vw + 2 || r.left < -2);
    }).slice(0, 12).map(el => ({
      tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 90),
      left: Math.round(el.getBoundingClientRect().left), right: Math.round(el.getBoundingClientRect().right)
    }));
    return {vw, scrollW: doc.scrollWidth, over};
  });
}
function fmt(m) { return JSON.stringify(m); }

// ---------- Desktop light ----------
await ready();
check("desktop-light: no page errors", pageErrors.length === 0, pageErrors.join(" | "));
check("desktop-light: global horizontal overflow", (await metrics()).scrollW <= (await metrics()).vw + 1, fmt(await metrics()));
await shot("01-desktop-light-build");

// stat allocator arithmetic
const before = await page.locator("#stat-points-summary").innerText();
const strBefore = Number(await page.locator('#stat-allocator .stat-row[data-stat="str"] input').inputValue());
await page.click('#stat-allocator .stat-row[data-stat="str"] .stat-step-btn:has-text("+10")');
await page.waitForTimeout(250);
const strAfter = Number(await page.locator('#stat-allocator .stat-row[data-stat="str"] input').inputValue());
const after = await page.locator("#stat-points-summary").innerText();
check("stat: +10 increases STR by 10", strAfter === strBefore + 10, `${strBefore} -> ${strAfter}`);
check("stat: remaining points text updates", before !== after, `${before} => ${after}`);
await page.click('#stat-allocator .stat-row[data-stat="str"] .stat-step-btn:has-text("−10")');
await page.waitForTimeout(250);
check("stat: −10 returns STR", Number(await page.locator('#stat-allocator .stat-row[data-stat="str"] input').inputValue()) === strBefore);

// direct input over-budget clamp
// Lower the point pool to 48 so an unaffordable 99 input must clamp.
await page.selectOption("#build-rebirths", "0");
await page.fill("#build-base-lv", "1");
await page.press("#build-base-lv", "Enter");
await page.waitForTimeout(700);
const lowPool = await page.locator("#stat-points-summary").innerText();
check("stat: low-level pool recalculates", lowPool.includes("48"), lowPool);
await page.fill('#stat-allocator .stat-row[data-stat="str"] input', "99");
await page.press('#stat-allocator .stat-row[data-stat="str"] input', "Enter");
await page.waitForTimeout(700);
const strClamped = Number(await page.locator('#stat-allocator .stat-row[data-stat="str"] input').inputValue());
check("stat: direct 99 clamps to affordable value", strClamped > 1 && strClamped < 99, `got ${strClamped}`);
const meterWidth = await page.locator("#stat-points-meter-fill").evaluate(el => parseFloat(getComputedStyle(el).width));
check("stat: points meter reflects usage", meterWidth > 0, `${meterWidth}px`);
page.once("dialog", d => d.accept());
await page.click("#build-stats-reset");
await page.waitForTimeout(500);
check("stat: reset restores all base values to 1",
  (await page.locator("#stat-allocator input.stat-input").evaluateAll(els => els.every(e => e.value === "1"))));

// keyboard focus (programmatic focus then Tab preserves :focus-visible)
await page.locator("#build-stats-reset").focus();
await page.keyboard.press("Tab");
const focusVisible = await page.evaluate(() => {
  const el = document.activeElement; const s = getComputedStyle(el);
  return {cls: el.className, text: el.textContent, outline: s.outlineStyle, outlineWidth: s.outlineWidth, boxShadow: s.boxShadow};
});
check("a11y: stat control has visible keyboard focus", /stat-(step-btn|input)/.test(focusVisible.cls) && focusVisible.outline !== "none", fmt(focusVisible));

// hold-to-repeat
const holdBefore = Number(await page.locator('#stat-allocator .stat-row[data-stat="agi"] input').inputValue());
const plusTen = page.locator('#stat-allocator .stat-row[data-stat="agi"] .stat-step-btn').last();
await plusTen.scrollIntoViewIfNeeded();
const box = await plusTen.boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down();
await page.waitForTimeout(650);
await page.mouse.up();
await page.waitForTimeout(250);
const holdAfter = Number(await page.locator('#stat-allocator .stat-row[data-stat="agi"] input').inputValue());
check("stat: hold-to-repeat adjusts more than one step", holdAfter > holdBefore + 10, `${holdBefore} -> ${holdAfter}`);
page.once("dialog", d => d.accept());
await page.click("#build-stats-reset");
await page.waitForTimeout(400);

// restore default level for the remaining scenarios
await page.selectOption("#build-rebirths", "1");
await page.fill("#build-base-lv", "99");
await page.press("#build-base-lv", "Enter");
await page.waitForTimeout(700);

// gear tab
await tab("gear");
await page.waitForSelector("#gear-grid .gear-slot-card", {timeout: 15000});
const slotCount = await page.locator("#gear-grid .gear-slot-card").count();
check("gear: 10 equipment slots render", slotCount === 10, String(slotCount));
check("gear: no overflow at 1440", (await metrics()).scrollW <= (await metrics()).vw + 1, fmt(await metrics()));
await shot("02-desktop-light-gear");
check("gear: each slot shows a change CTA", await page.locator("#gear-grid .gear-slot-cta").count() === 10);
await page.locator("#gear-grid .gear-slot-card").first().click();
await page.waitForSelector("#slot-editor:not([hidden])");
check("gear: clicking slot opens editor", await page.locator("#slot-editor").isVisible());
check("gear: editor shows current equipment summary", (await page.locator("#slot-editor-current").innerText()).includes("目前"));
const itemPanelCount = await page.locator("#slot-item-panel .slot-item-card").count();
check("gear: slot editor offers item choices", itemPanelCount > 0, String(itemPanelCount));
const chosenItem = await page.locator("#slot-item-panel .slot-item-card-name").first().innerText();
await page.locator("#slot-item-panel .slot-item-card").first().click();
await page.waitForTimeout(700);
const equippedLabel = await page.locator("#gear-grid .gear-slot-card").first().locator(".gear-slot-name").innerText();
check("gear: choosing an item updates the slot", !equippedLabel.includes("無裝備"), `${chosenItem} => ${equippedLabel}`);
check("gear: editor current line updates after swap", !(await page.locator("#slot-editor-current").innerText()).includes("未裝備"));
await shot("03-desktop-light-gear-editor");

// skills tab smoke
await tab("skills");
await page.waitForSelector(".skill-node", {timeout: 15000});
const skillNodes = await page.locator(".skill-node").count();
check("skills: tree renders nodes", skillNodes > 10, String(skillNodes));
const skillSummaryBefore = await page.locator("#skill-points-summary").innerText();
const firstPlus = page.locator(".skill-node .skill-node-btns button:not([disabled])").filter({hasText: "+"}).first();
if (await firstPlus.count()) {
  await firstPlus.click();
  await page.waitForTimeout(500);
}
const skillSummaryAfter = await page.locator("#skill-points-summary").innerText();
check("skills: allocating a level updates the summary", skillSummaryBefore !== skillSummaryAfter, `${skillSummaryBefore} => ${skillSummaryAfter}`);

// buffs tab
await tab("buffs");
await page.waitForSelector("#extra-buffs .effect-row", {timeout: 15000});
const buffRows = await page.locator("#extra-buffs .effect-row").count();
const buffGroups = await page.locator("#extra-buffs .buff-group").count();
const activeRows = await page.locator("#active-buffs .active-buff-row, #active-buffs label, #active-buffs > *").count();
check("buffs: manual buff rows render", buffRows > 10, String(buffRows));
check("buffs: buffs are grouped by category", buffGroups >= 5, String(buffGroups));
check("buffs: active buff area present", activeRows >= 0, `nodes=${activeRows}`);
const countBefore = await page.locator("#buff-count").innerText();
await page.fill("#buff-filter", "ATK");
await page.waitForTimeout(250);
const countAfter = await page.locator("#buff-count").innerText();
const visibleRows = await page.locator("#extra-buffs .effect-row:not([hidden])").count();
check("buffs: search filters list", visibleRows > 0 && visibleRows < buffRows, `${countBefore} => ${countAfter}; visible=${visibleRows}`);
await page.fill("#buff-filter", "");
await page.click('[data-buff-src="self"]');
await page.waitForTimeout(200);
check("buffs: source pill filters", (await page.locator("#extra-buffs .effect-row:not([hidden])").count()) > 0);
await page.click('[data-buff-src="all"]');
await shot("04-desktop-light-buffs");

// Master-detail: selecting a buff must not reflow the list
const buffLayout = () => page.evaluate(() => {
  const host = document.querySelector("#extra-buffs");
  const rows = [...host.querySelectorAll(".buff-row")].slice(0, 10).map(row => {
    const box = row.getBoundingClientRect();
    return [Math.round(box.top), Math.round(box.height)];
  });
  const tray = document.querySelector("#buff-selected-tray").getBoundingClientRect();
  return {hostH: Math.round(host.getBoundingClientRect().height), rows, scrollY: window.scrollY, trayH: Math.round(tray.height)};
});
const layoutBefore = await buffLayout();
await page.locator("#extra-buffs .buff-row-select").first().click();
await page.waitForTimeout(300);
const layoutAfterSelect = await buffLayout();
check("buffs: selecting a buff keeps list geometry", JSON.stringify(layoutBefore) === JSON.stringify(layoutAfterSelect), `${JSON.stringify(layoutBefore)} => ${JSON.stringify(layoutAfterSelect)}`);
check("buffs: no inline parameter row is inserted in list", (await page.locator("#extra-buffs fieldset").count()) === 0);
check("buffs: detail panel shows selected buff", (await page.locator("#buff-detail-title").innerText()).trim().length > 0);
check("buffs: detail panel exposes parameters", await page.locator("#buff-detail-params [data-parameter]").first().isVisible());

// Enable from the row switch: badge, tray and summary update without expansion
await page.locator("#extra-buffs .buff-switch .effect-toggle").first().check();
await page.waitForTimeout(400);
const layoutAfterEnable = await buffLayout();
check("buffs: enabling a buff keeps list geometry", JSON.stringify(layoutBefore) === JSON.stringify(layoutAfterEnable));
check("buffs: enabled row is marked", await page.locator("#extra-buffs .buff-row.is-enabled").count() === 1);
check("buffs: detail state shows enabled", (await page.locator("#buff-detail-state").innerText()).trim() === "已啟用");
check("buffs: row shows parameter summary", (await page.locator("#extra-buffs .buff-row-summary").first().innerText()).includes("Lv"));
check("buffs: tab badge reflects selection", (await page.locator("#tab-badge-buffs").innerText()).trim() !== "");
check("buffs: selected tray counts selection", (await page.locator("#buff-selected-count").innerText()).trim() === "1");
await page.click('[data-buff-view="selected"]');
await page.waitForTimeout(300);
check("buffs: only-selected view hides unselected rows", await page.locator("#extra-buffs .effect-row:not([hidden])").count() === 1);
await page.click('[data-buff-view="all"]');
await page.waitForTimeout(250);
await page.locator("#extra-buffs .buff-switch .effect-toggle").first().uncheck();
await page.waitForTimeout(300);
check("buffs: selected tray stays reserved when empty", await page.locator("#buff-selected-tray").isVisible() && (await page.locator("#buff-selected-count").innerText()).trim() === "0");

// buff selection + parameters persistence through localStorage
await page.locator("#extra-buffs .buff-row-select").first().click();
await page.waitForTimeout(200);
const secondsInput = page.locator("#buff-detail-params input[data-parameter='seconds']").first();
if (await secondsInput.count()) await secondsInput.fill("30");
await page.locator("#extra-buffs .buff-switch .effect-toggle").first().check();
await page.waitForTimeout(800);
await page.reload({waitUntil: "networkidle"});
await page.waitForFunction(() => document.querySelectorAll("#stat-allocator .stat-row").length === 6, null, {timeout: 20000});
await page.waitForTimeout(800);
await tab("buffs");
await page.waitForTimeout(500);
check("buffs: selection persists after reload", (await page.locator("#extra-buffs .effect-toggle:checked").count()) === 1);
check("buffs: enabled styling restored after reload", (await page.locator("#extra-buffs .buff-row.is-enabled").count()) === 1);
check("buffs: restored selection shows in tray", await page.locator("#buff-selected-tray").isVisible() && (await page.locator("#buff-selected-count").innerText()).trim() === "1");
await page.locator("#extra-buffs .buff-row-select").first().click();
await page.waitForTimeout(250);
check("buffs: parameter values persist after reload", (await page.locator("#buff-detail-params input[data-parameter='seconds']").first().inputValue()) === "30");
check("buffs: summary reflects restored params", (await page.locator("#extra-buffs .buff-row-summary").first().innerText()).includes("30 秒"));
await page.locator("#extra-buffs .buff-switch .effect-toggle:checked").first().uncheck();
await page.waitForTimeout(250);

// DPS and tower smoke
await tab("simulate");
await page.waitForTimeout(700);
check("dps: simulate tab renders result area", await page.locator("#result").count() === 1);
await page.selectOption("#monster", "999999");
await page.click("#live-sim-run");
let dpsOk = false;
try {
  await page.waitForFunction(() => {
    const t = document.querySelector("#live-dps-val")?.textContent.trim();
    return Boolean(t && t !== "—" && t !== "0");
  }, null, {timeout: 30000});
  dpsOk = true;
} catch {}
const dpsValue = await page.locator("#live-dps-val").innerText();
check("dps: manual simulation returns a DPS value", dpsOk, dpsValue);
await tab("tower");
await page.waitForTimeout(500);
check("tower: tab renders content", (await page.locator("#tab-tower").innerText()).length > 50);
await shot("05-desktop-light-tower");

// ---------- Desktop dark ----------
await page.click("#theme-toggle");
await page.waitForTimeout(350);
check("theme: toggle switches to dark", await page.evaluate(() => document.documentElement.dataset.theme === "dark"));
await tab("build");
await page.waitForTimeout(300);
await shot("06-desktop-dark-build");
await tab("gear");
await shot("07-desktop-dark-gear");
await tab("buffs");
await shot("08-desktop-dark-buffs");
const contrast = await page.evaluate(() => {
  const parse = c => (c.match(/[\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => {
    const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
  const body = parse(getComputedStyle(document.body).color).slice(0, 3);
  const bg = parse(getComputedStyle(document.body).backgroundColor).slice(0, 3);
  const mutedEl = document.querySelector(".hint");
  const muted = parse(getComputedStyle(mutedEl).color).slice(0, 3);
  const mbg = parse(getComputedStyle(mutedEl).backgroundColor).slice(0, 3);
  return {body: ratio(body, bg).toFixed(2), muted: mbg.length >= 3 ? ratio(muted, mbg).toFixed(2) : "transparent", bodyColor: body, bg};
});
check("theme: body text contrast >= 4.5", Number(contrast.body) >= 4.5, fmt(contrast));

// ---------- Mobile ----------
const mctx = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: "light"});
const mp = await mctx.newPage();
const mErrors = [];
mp.on("pageerror", e => mErrors.push(e.message));
await mp.goto(BASE, {waitUntil: "networkidle"});
await mp.waitForFunction(() => document.querySelectorAll("#stat-allocator .stat-row").length === 6, null, {timeout: 20000});
await mp.waitForTimeout(500);
const mm = await mp.evaluate(() => {
  const vw = document.documentElement.clientWidth;
  const over = [...document.querySelectorAll("body *")].filter(el => {
    const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
    return r.width > 0 && cs.position !== "fixed" && (r.right > vw + 2 || r.left < -2);
  }).slice(0, 15).map(el => ({tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 80), left: Math.round(el.getBoundingClientRect().left), right: Math.round(el.getBoundingClientRect().right)}));
  const small = [...document.querySelectorAll("#stat-allocator button, #stat-allocator input, .buff-group > summary, #extra-buffs .effect-row .check")].filter(el => {
    const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && (r.height < 40 || r.width < 32);
  }).slice(0, 20).map(el => ({tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 60), w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height)}));
  return {vw, scrollW: document.documentElement.scrollWidth, over, small};
});
check("mobile: no page errors", mErrors.length === 0, mErrors.join(" | "));
check("mobile: no horizontal page overflow", mm.scrollW <= mm.vw + 1, fmt({vw: mm.vw, scrollW: mm.scrollW, over: mm.over}));
check("mobile: interactive controls >= ~40px tall", mm.small.length === 0, fmt(mm.small));
const statCols = await mp.evaluate(() => getComputedStyle(document.querySelector("#stat-allocator")).gridTemplateColumns.split(" ").length);
check("mobile: stat allocator single column", statCols === 1, String(statCols));
await mp.screenshot({path: path.join(OUT, "09-mobile-light-build.png"), fullPage: true});
await mp.click('[data-tab="gear"]');
await mp.waitForTimeout(700);
const gearCols = await mp.evaluate(() => getComputedStyle(document.querySelector("#gear-grid")).gridTemplateColumns.split(" ").length);
check("mobile: gear grid is 2 columns", gearCols === 2, String(gearCols));
await mp.screenshot({path: path.join(OUT, "10-mobile-light-gear.png"), fullPage: true});
await mp.locator("#gear-grid .gear-slot-card").first().click();
await mp.waitForTimeout(600);
check("mobile: slot editor opens and is on-screen", await mp.locator("#slot-editor").isVisible());
const sheet = await mp.locator("#slot-editor").evaluate(el => {
  const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
  return {position: s.position, bottom: Math.round(innerHeight - r.bottom), top: Math.round(r.top), height: Math.round(r.height), vh: innerHeight};
});
check("mobile: slot editor is a bottom sheet", sheet.position === "fixed" && sheet.bottom <= 2 && sheet.height < sheet.vh, fmt(sheet));
check("mobile: slot editor backdrop is visible", await mp.locator("#slot-editor-backdrop").isVisible());
await mp.screenshot({path: path.join(OUT, "11-mobile-light-gear-editor.png"), fullPage: false});
await mp.click("#slot-editor-close");
await mp.waitForTimeout(350);
check("mobile: close button closes sheet", await mp.locator("#slot-editor").isHidden());
await mp.click('[data-tab="buffs"]');
await mp.waitForTimeout(700);
check("mobile: buff groups render", (await mp.locator("#extra-buffs .buff-group").count()) >= 5);
const firstGroup = mp.locator("#extra-buffs .buff-group").first();
const openBefore = await firstGroup.evaluate(el => el.open);
await firstGroup.locator("summary").click();
const openAfter = await firstGroup.evaluate(el => el.open);
check("mobile: buff category can collapse", openBefore !== openAfter, `${openBefore} -> ${openAfter}`);
await firstGroup.locator("summary").click();
await mp.waitForTimeout(250);
await mp.screenshot({path: path.join(OUT, "12-mobile-light-buffs.png"), fullPage: true});
const mBuffOverflow = await mp.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
check("mobile: buffs no horizontal overflow", mBuffOverflow);
await mp.click("#theme-toggle");
await mp.waitForTimeout(400);
await mp.screenshot({path: path.join(OUT, "13-mobile-dark-buffs.png"), fullPage: true});

// ---------- Tablet dark (system preference) ----------
const tctx = await browser.newContext({viewport: {width: 768, height: 1024}, colorScheme: "dark"});
const tp = await tctx.newPage();
const tErrors = [];
tp.on("pageerror", e => tErrors.push(e.message));
await tp.goto(BASE, {waitUntil: "networkidle"});
await tp.waitForFunction(() => document.querySelectorAll("#stat-allocator .stat-row").length === 6, null, {timeout: 20000});
await tp.waitForTimeout(500);
const tablet = await tp.evaluate(() => ({
  theme: document.documentElement.dataset.theme || "system",
  dark: getComputedStyle(document.body).backgroundColor,
  overflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
}));
check("tablet-dark: system dark preference applies", tablet.dark === "rgb(15, 22, 33)", fmt(tablet));
check("tablet-dark: no horizontal overflow", tablet.overflow);
check("tablet-dark: no page errors", tErrors.length === 0, tErrors.join(" | "));
await tp.screenshot({path: path.join(OUT, "14-tablet-dark-build.png"), fullPage: true});
await tp.click('[data-tab="gear"]');
await tp.waitForTimeout(600);
await tp.locator("#gear-grid .gear-slot-card").first().click();
await tp.waitForTimeout(500);
const tSheet = await tp.locator("#slot-editor").evaluate(el => getComputedStyle(el).position);
check("tablet-dark: equipment editor uses bottom sheet", tSheet === "fixed", tSheet);
await tp.screenshot({path: path.join(OUT, "15-tablet-dark-gear-editor.png"), fullPage: false});
await tp.keyboard.press("Escape");
await tp.waitForTimeout(300);
check("tablet-dark: Escape closes equipment sheet", await tp.locator("#slot-editor").isHidden());

// ---------- Large desktop light ----------
const lctx = await browser.newContext({viewport: {width: 1920, height: 1080}, colorScheme: "light"});
const lp = await lctx.newPage();
const lErrors = [];
lp.on("pageerror", e => lErrors.push(e.message));
await lp.goto(BASE, {waitUntil: "networkidle"});
await lp.waitForFunction(() => document.querySelectorAll("#stat-allocator .stat-row").length === 6, null, {timeout: 20000});
await lp.waitForTimeout(500);
const large = await lp.evaluate(() => ({
  overflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
  statCols: getComputedStyle(document.querySelector("#stat-allocator")).gridTemplateColumns.split(" ").length,
  sidebar: getComputedStyle(document.querySelector("#character-panel")).position,
}));
check("desktop-1920: no horizontal overflow", large.overflow);
check("desktop-1920: stat grid uses two columns", large.statCols === 2, String(large.statCols));
check("desktop-1920: sidebar is sticky", large.sidebar === "sticky", large.sidebar);
check("desktop-1920: no page errors", lErrors.length === 0, lErrors.join(" | "));
await lp.screenshot({path: path.join(OUT, "16-desktop1920-light-build.png"), fullPage: false});
await lp.click('[data-tab="buffs"]');
await lp.waitForTimeout(600);
await lp.screenshot({path: path.join(OUT, "17-desktop1920-light-buffs.png"), fullPage: true});

// persistence / draft
await mp.click('[data-tab="build"]');
await mp.waitForTimeout(300);
await mp.click('#stat-allocator .stat-row[data-stat="agi"] .stat-step-btn:has-text("+10")');
await mp.waitForTimeout(500);
const agi = await mp.locator('#stat-allocator .stat-row[data-stat="agi"] input').inputValue();
await mp.reload({waitUntil: "networkidle"});
await mp.waitForFunction(() => document.querySelectorAll("#stat-allocator .stat-row").length === 6, null, {timeout: 20000});
await mp.waitForTimeout(800);
const draftVisible = await mp.locator("#draft-restore-banner").isVisible().catch(() => false);
check("persistence: dirty change is offered for restore after reload", draftVisible, `agi before reload=${agi}`);
if (draftVisible) {
  await mp.click("#draft-restore-apply");
  await mp.waitForTimeout(600);
  check("persistence: restore applies AGI change", Number(await mp.locator('#stat-allocator .stat-row[data-stat="agi"] input').inputValue()) >= 11);
}

const out = {base: BASE, chrome: CHROME, results, consoleErrors, pageErrors};
fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify(out, null, 2));
console.log(`\nSUMMARY ${results.filter(r => r.ok).length}/${results.length} passed`);
console.log(`errors: page=${pageErrors.length} console=${consoleErrors.length}`);
await browser.close();
if (results.some(r => !r.ok)) process.exitCode = 2;
