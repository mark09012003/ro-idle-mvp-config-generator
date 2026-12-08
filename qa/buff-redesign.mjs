import {chromium} from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.QA_BASE || "http://127.0.0.1:4173/studio-9k4m2x/";
const OUT = process.env.QA_OUT || path.resolve("evidence-buff-redesign");
const CHROME = process.env.QA_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
fs.mkdirSync(OUT, {recursive: true});

const results = [];
function check(name, ok, detail = "") {
  results.push({name, ok, detail});
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
}

const browser = await chromium.launch({executablePath: CHROME, headless: true});

async function newPage(viewport, colorScheme = "light", mobile = false) {
  const context = await browser.newContext({
    viewport,
    colorScheme,
    hasTouch: mobile,
    isMobile: mobile,
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (message.type() !== "error") return;
    const loc = message.location?.()?.url || "";
    if (/favicon\.ico/.test(loc) || /Failed to load resource/.test(message.text())) return;
    errors.push(message.text());
  });
  await page.goto(BASE + "?qa=1", {waitUntil: "networkidle"});
  await page.waitForFunction(() => document.querySelectorAll("#stat-allocator .stat-row").length === 6, null, {timeout: 20000});
  await page.waitForTimeout(750);
  return {page, errors, context};
}

async function openBuffs(page) {
  await page.click('[data-tab="buffs"]');
  await page.waitForTimeout(450);
}

const geometry = page => page.evaluate(() => {
  const host = document.querySelector("#extra-buffs");
  const rows = [...host.querySelectorAll(".buff-row")];
  const pick = (list, from, count) => list.slice(from, from + count).map(row => {
    const box = row.getBoundingClientRect();
    return [Math.round(box.left), Math.round(box.top), Math.round(box.width), Math.round(box.height)];
  });
  const detail = document.querySelector("#buff-detail").getBoundingClientRect();
  return {
    hostH: Math.round(host.getBoundingClientRect().height),
    first: pick(rows, 0, 10),
    middle: pick(rows, 30, 10),
    last: pick(rows, rows.length - 10, 10),
    scrollY: window.scrollY,
    docH: document.documentElement.scrollHeight,
    detail: [Math.round(detail.left), Math.round(detail.top), Math.round(detail.width), Math.round(detail.height)],
  };
});

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ============ Desktop 1440 ============
const {page, errors} = await newPage({width: 1440, height: 900});
await openBuffs(page);
check("1440-light: no page errors after load", errors.length === 0, errors.join(" | "));
check("1440-light: 80 buffs in 5 categories", (await page.locator("#extra-buffs .buff-row").count()) === 80 && (await page.locator("#extra-buffs .buff-group").count()) === 5);
const detailVisible = await page.locator("#buff-detail").isVisible();
const detailPos = await page.locator("#buff-detail").evaluate(el => {
  const box = el.getBoundingClientRect();
  const list = document.querySelector(".buff-master").getBoundingClientRect();
  return {x: box.left, listRight: list.right, width: box.width, position: getComputedStyle(el).position};
});
check("1440-light: detail viewer is visible and docked right of the list", detailVisible && detailPos.x >= detailPos.listRight - 1 && detailPos.width >= 340, JSON.stringify(detailPos));
check("1440-light: empty state explains the interaction", await page.locator("#buff-detail-empty").isVisible());

const g0 = await geometry(page);
await page.locator("#extra-buffs .buff-row-select").nth(3).click();
await page.waitForTimeout(300);
const g1 = await geometry(page);
check("1440-light: selecting a buff does not move or resize list rows", same({hostH: g0.hostH, first: g0.first, middle: g0.middle, last: g0.last, scrollY: g0.scrollY}, {hostH: g1.hostH, first: g1.first, middle: g1.middle, last: g1.last, scrollY: g1.scrollY}));
check("1440-light: no fieldset is inserted inside the list", (await page.locator("#extra-buffs fieldset").count()) === 0);
const rowName = await page.locator("#extra-buffs .buff-row").nth(3).locator(".buff-row-name").innerText();
check("1440-light: detail title matches the selected row", (await page.locator("#buff-detail-title").innerText()).trim() === rowName.trim(), rowName);
check("1440-light: category and source are labelled", (await page.locator("#buff-detail-cat").innerText()).trim().length > 0 && (await page.locator("#buff-detail-source").innerText()).includes("來源"));
check("1440-light: detail exposes at least level and duration", (await page.locator("#buff-detail-params [data-parameter='level']").count()) === 1 && (await page.locator("#buff-detail-params [data-parameter='seconds']").count()) === 1);

await page.locator("#extra-buffs .buff-row").nth(3).locator(".buff-switch input").check();
await page.waitForTimeout(350);
const g2 = await geometry(page);
check("1440-light: enabling a buff keeps list geometry", same({hostH: g1.hostH, first: g1.first, middle: g1.middle, last: g1.last}, {hostH: g2.hostH, first: g2.first, middle: g2.middle, last: g2.last}));
check("1440-light: enabled row is visually marked", await page.locator("#extra-buffs .buff-row").nth(3).evaluate(el => el.classList.contains("is-enabled")));
check("1440-light: detail state flips to enabled", (await page.locator("#buff-detail-state").innerText()).trim() === "已啟用");
check("1440-light: row shows a parameter summary", (await page.locator("#extra-buffs .buff-row").nth(3).locator(".buff-row-summary").innerText()).includes("Lv"));
check("1440-light: tray counts the enabled buff", (await page.locator("#buff-selected-count").innerText()).trim() === "1");
check("1440-light: tray stays in place", await page.locator("#buff-selected-tray").isVisible());

// Parameter edit -> immediate summary + localStorage contract
const seconds = page.locator("#buff-detail-params input[data-parameter='seconds']");
await seconds.fill("45");
await page.waitForTimeout(800);
check("1440-light: editing a parameter updates the row summary", (await page.locator("#extra-buffs .buff-row").nth(3).locator(".buff-row-summary").innerText()).includes("45 秒"));
const saved = await page.evaluate(() => {
  const raw = localStorage.getItem("ro-idle-studio-dps-settings-v1");
  if (!raw) return null;
  const data = JSON.parse(raw);
  return data.extraBuffs;
});
check("1440-light: localStorage keeps id/params contract", Array.isArray(saved) && saved.length === 1 && typeof saved[0].id === "string" && saved[0].params.seconds === "45", JSON.stringify(saved));

// Quick switch to the next buff
const nextName = await page.locator("#extra-buffs .buff-row").nth(4).locator(".buff-row-name").innerText();
await page.locator("#buff-detail-next").click();
await page.waitForTimeout(250);
check("1440-light: next button switches the detail viewer", (await page.locator("#buff-detail-title").innerText()).trim() === nextName.trim(), nextName);
check("1440-light: next button updates the position indicator", (await page.locator("#buff-detail-index").innerText()).includes("/"));
check("1440-light: switching buff keeps the list stable", (await geometry(page)).first.every((row, i) => same(row, g2.first[i])));

// Keyboard: ArrowDown moves list focus, Enter selects
await page.locator("#extra-buffs .buff-row-select").first().focus();
await page.keyboard.press("ArrowDown");
await page.waitForTimeout(150);
const focusMoved = await page.evaluate(() => document.activeElement?.classList.contains("buff-row-select"));
await page.keyboard.press("Enter");
await page.waitForTimeout(250);
check("1440-light: arrow keys move focus between buffs", focusMoved);
check("1440-light: Enter selects the focused buff", (await page.locator("#extra-buffs .buff-row").nth(1).evaluate(el => el.classList.contains("is-selected"))));

// Filters still work and do not break the viewer
await page.fill("#buff-filter", "ATK");
await page.waitForTimeout(250);
check("1440-light: search filters rows", (await page.locator("#extra-buffs .effect-row:not([hidden])").count()) > 0 && (await page.locator("#extra-buffs .effect-row:not([hidden])").count()) < 80);
await page.fill("#buff-filter", "");
await page.click('[data-buff-src="party"]');
await page.waitForTimeout(200);
check("1440-light: source filter works", (await page.locator("#extra-buffs .effect-row:not([hidden])").count()) > 0);
await page.click('[data-buff-src="all"]');
await page.click('[data-buff-view="selected"]');
await page.waitForTimeout(250);
check("1440-light: only-selected view keeps the enabled row", (await page.locator("#extra-buffs .effect-row:not([hidden])").count()) === 1);
await page.click('[data-buff-view="all"]');
await page.waitForTimeout(150);

// Song buffs expose performer stats in the same viewer
const songRow = page.locator('#extra-buffs .buff-group[data-category="song"] .buff-row-select').first();
if (await songRow.count()) {
  await songRow.click();
  await page.waitForTimeout(250);
  check("1440-light: song viewer exposes performer stats", (await page.locator("#buff-detail-params [data-parameter]").count()) >= 4);
  check("1440-light: song summary includes performer values", (await page.locator("#extra-buffs .buff-group[data-category='song'] .buff-row-summary").first().innerText()).length > 0);
}

// Category tools still collapse and expand groups
await page.click("#buff-groups-collapse");
await page.waitForTimeout(150);
const collapsed = await page.locator("#extra-buffs .buff-group[open]").count();
await page.click("#buff-groups-expand");
await page.waitForTimeout(150);
const expanded = await page.locator("#extra-buffs .buff-group[open]").count();
check("1440-light: collapse/expand-all still works", collapsed === 0 && expanded === 5, `${collapsed} -> ${expanded}`);

await page.locator("#extra-buffs .buff-row").nth(3).locator(".buff-row-select").click();
await page.waitForTimeout(250);
await page.screenshot({path: path.join(OUT, "01-1440-light-buff-master-detail.png"), fullPage: false});

// Monster statuses keep their original inline parameter behavior
await page.click('[data-tab="simulate"]');
await page.waitForTimeout(500);
const statusToggle = page.locator("#monster-statuses .effect-toggle").first();
if (await statusToggle.count()) {
  await page.locator("details:has(#monster-statuses)").first().evaluate(el => { el.open = true; });
  await page.waitForTimeout(200);
  await statusToggle.check();
  await page.waitForTimeout(250);
  check("monster status: inline parameters still reveal", await page.locator("#monster-statuses .effect-row fieldset").first().isVisible());
  await statusToggle.uncheck();
  await page.waitForTimeout(200);
}

// DPS still calculates with the enabled buff
await page.click('[data-tab="buffs"]');
await page.waitForTimeout(300);
await page.click('[data-tab="simulate"]');
await page.waitForTimeout(600);
await page.selectOption("#monster", "999999");
await page.click("#live-sim-run");
let dps = "—";
try {
  await page.waitForFunction(() => {
    const text = document.querySelector("#live-dps-val")?.textContent.trim();
    return Boolean(text && text !== "—" && text !== "0");
  }, null, {timeout: 30000});
  dps = await page.locator("#live-dps-val").innerText();
} catch {}
check("1440-light: DPS still returns a value with buffs enabled", dps !== "—" && dps !== "0", dps);

// Reload persistence
await page.reload({waitUntil: "networkidle"});
await page.waitForFunction(() => document.querySelectorAll("#stat-allocator .stat-row").length === 6, null, {timeout: 20000});
await page.waitForTimeout(700);
await openBuffs(page);
check("1440-light: enabled buff persists after reload", (await page.locator("#extra-buffs .effect-toggle:checked").count()) === 1 && (await page.locator("#buff-selected-count").innerText()).trim() === "1");
await page.locator("#extra-buffs .buff-row-select").nth(3).click();
await page.waitForTimeout(250);
check("1440-light: parameter persists after reload", (await page.locator("#buff-detail-params input[data-parameter='seconds']").inputValue()) === "45");

// Dark theme
await page.click("#theme-toggle");
await page.waitForTimeout(400);
check("1440-dark: dark theme applies", await page.evaluate(() => document.documentElement.dataset.theme === "dark"));
await page.locator("#extra-buffs .buff-row-select").nth(5).click();
await page.waitForTimeout(250);
const darkContrast = await page.evaluate(() => {
  const detail = getComputedStyle(document.querySelector("#buff-detail"));
  const title = getComputedStyle(document.querySelector("#buff-detail-title"));
  return {bg: detail.backgroundColor, color: title.color};
});
check("1440-dark: detail panel keeps theme colors", darkContrast.bg !== "rgba(0, 0, 0, 0)" && darkContrast.color !== darkContrast.bg, JSON.stringify(darkContrast));
await page.screenshot({path: path.join(OUT, "02-1440-dark-buff-master-detail.png"), fullPage: false});

// ============ 768 tablet ============
{
  const {page: tp, errors: te} = await newPage({width: 768, height: 1024}, "light", true);
  await openBuffs(tp);
  check("768: no page errors", te.length === 0, te.join(" | "));
  check("768: no horizontal overflow", await tp.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
  await tp.locator("#extra-buffs .buff-row-select").first().scrollIntoViewIfNeeded();
  await tp.waitForTimeout(200);
  const t0 = await geometry(tp);
  await tp.locator("#extra-buffs .buff-row-select").first().click();
  await tp.waitForTimeout(350);
  check("768: tap opens the bottom sheet", await tp.locator("#buff-detail").evaluate(el => el.classList.contains("is-open") && getComputedStyle(el).position === "fixed"));
  check("768: sheet shows parameters", await tp.locator("#buff-detail-params [data-parameter]").first().isVisible());
  const t1 = await geometry(tp);
  check("768: opening the sheet does not move the list", same({hostH: t0.hostH, first: t0.first, scrollY: t0.scrollY}, {hostH: t1.hostH, first: t1.first, scrollY: t1.scrollY}));
  await tp.locator("#buff-detail-toggle").click();
  await tp.waitForTimeout(350);
  check("768: applying from the sheet enables the buff", (await tp.locator("#buff-detail-state").innerText()).trim() === "已啟用");
  await tp.screenshot({path: path.join(OUT, "03-768-sheet.png"), fullPage: false});
  await tp.click("#buff-detail-close");
  await tp.waitForTimeout(250);
  check("768: close returns focus to the row", (await tp.evaluate(() => document.activeElement?.className ?? "")).includes("buff-row-select"));
  check("768: tray retains the applied buff", (await tp.locator("#buff-selected-count").innerText()).trim() === "1");
  check("768: backdrop is removed after closing", await tp.locator("#buff-detail-backdrop").isHidden());
  await tp.context().close();
}

// ============ 390 phone ============
{
  const {page: mp, errors: me} = await newPage({width: 390, height: 844}, "light", true);
  await openBuffs(mp);
  check("390: no page errors", me.length === 0, me.join(" | "));
  check("390: no horizontal overflow", await mp.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
  await mp.locator("#extra-buffs .buff-row-select").first().scrollIntoViewIfNeeded();
  await mp.waitForTimeout(200);
  const m0 = await geometry(mp);
  await mp.locator("#extra-buffs .buff-row-select").first().click();
  await mp.waitForTimeout(350);
  check("390: buff row opens a full-width bottom sheet", await mp.locator("#buff-detail").evaluate(el => {
    const box = el.getBoundingClientRect();
    return el.classList.contains("is-open") && Math.abs(box.left) < 1 && Math.abs(box.right - window.innerWidth) < 1;
  }));
  const m1 = await geometry(mp);
  check("390: sheet does not shift the list", same({hostH: m0.hostH, first: m0.first, scrollY: m0.scrollY}, {hostH: m1.hostH, first: m1.first, scrollY: m1.scrollY}));
  await mp.locator("#buff-detail-params input[data-parameter='seconds']").fill("60");
  await mp.locator("#buff-detail-toggle").click();
  await mp.waitForTimeout(300);
  check("390: quick switch to next buff stays in the sheet", await mp.locator("#buff-detail-next").isVisible());
  await mp.locator("#buff-detail-next").click();
  await mp.waitForTimeout(250);
  check("390: next buff loads without closing the sheet", await mp.locator("#buff-detail").evaluate(el => el.classList.contains("is-open")));
  await mp.screenshot({path: path.join(OUT, "04-390-sheet.png"), fullPage: false});
  await mp.keyboard.press("Escape");
  await mp.waitForTimeout(250);
  check("390: Escape closes the sheet and restores focus", !(await mp.locator("#buff-detail").evaluate(el => el.classList.contains("is-open"))) && (await mp.evaluate(() => document.activeElement?.className ?? "")).includes("buff-row-select"));
  await mp.screenshot({path: path.join(OUT, "05-390-list.png"), fullPage: false});
  await mp.context().close();
}

// ============ 1920 wide ============
{
  const {page: wp, errors: we} = await newPage({width: 1920, height: 1080}, "light");
  await openBuffs(wp);
  check("1920: no page errors", we.length === 0, we.join(" | "));
  check("1920: no horizontal overflow", await wp.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
  const wide = await wp.evaluate(() => {
    const list = document.querySelector(".buff-master").getBoundingClientRect();
    const detail = document.querySelector("#buff-detail").getBoundingClientRect();
    return {listW: Math.round(list.width), detailW: Math.round(detail.width), detailRight: Math.round(detail.right), vw: window.innerWidth};
  });
  check("1920: detail keeps a readable width without overlap", wide.detailW >= 340 && wide.detailRight <= wide.vw, JSON.stringify(wide));
  const w0 = await geometry(wp);
  await wp.locator("#extra-buffs .buff-row-select").nth(20).click();
  await wp.waitForTimeout(300);
  const w1 = await geometry(wp);
  check("1920: selection keeps the wide list stable", same({hostH: w0.hostH, first: w0.first, middle: w0.middle, last: w0.last}, {hostH: w1.hostH, first: w1.first, middle: w1.middle, last: w1.last}));
  await wp.screenshot({path: path.join(OUT, "06-1920-light-buff-master-detail.png"), fullPage: false});
  await wp.context().close();
}

await browser.close();
const passed = results.filter(r => r.ok).length;
const failed = results.filter(r => !r.ok);
fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify({passed, total: results.length, failed: failed.map(f => f.name), results}, null, 2));
console.log(`\n${passed}/${results.length} checks passed`);
if (failed.length) {
  console.log("FAILED: " + failed.map(f => f.name).join(" | "));
  process.exitCode = 1;
}
