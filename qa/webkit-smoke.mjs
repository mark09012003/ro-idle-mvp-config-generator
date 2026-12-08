import {webkit, devices} from "playwright";
import path from "node:path";
import fs from "node:fs";

const BASE = process.env.QA_BASE || "http://127.0.0.1:4173/studio-9k4m2x/";
const OUT = process.env.QA_OUT || path.resolve("evidence-webkit");
fs.mkdirSync(OUT, {recursive: true});
const results = [];
const check = (name, ok, detail = "") => {
  results.push({name, ok, detail});
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
};

const browser = await webkit.launch({headless: true});
const context = await browser.newContext({...devices["iPhone 13"]});
const page = await context.newPage();
const errors = [];
page.on("pageerror", e => errors.push(e.message));
page.on("console", m => {
  if (m.type() !== "error") return;
  const loc = m.location?.()?.url || "";
  if (/favicon\.ico/.test(loc)) return;
  errors.push(m.text());
});
await page.goto(BASE, {waitUntil: "networkidle"});
await page.waitForFunction(() => document.querySelectorAll("#stat-allocator .stat-row").length === 6, null, {timeout: 30000});
await page.waitForTimeout(700);
check("webkit-iphone: no page errors", errors.length === 0, errors.join(" | "));
check("webkit-iphone: no horizontal overflow", await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
check("webkit-iphone: stat allocator single column", await page.evaluate(() => getComputedStyle(document.querySelector("#stat-allocator")).gridTemplateColumns.split(" ").length === 1));
await page.screenshot({path: path.join(OUT, "01-iphone13-build.png"), fullPage: true});
await page.click('[data-tab="gear"]');
await page.waitForTimeout(700);
await page.locator("#gear-grid .gear-slot-card").first().click();
await page.waitForTimeout(600);
check("webkit-iphone: equipment bottom sheet opens", await page.locator("#slot-editor").isVisible());
check("webkit-iphone: equipment sheet is fixed", await page.locator("#slot-editor").evaluate(el => getComputedStyle(el).position === "fixed"));
await page.click("#slot-editor-close");
await page.waitForTimeout(300);
check("webkit-iphone: equipment sheet closes", await page.locator("#slot-editor").isHidden());
await page.click('[data-tab="buffs"]');
await page.waitForTimeout(600);
check("webkit-iphone: grouped buffs render", (await page.locator("#extra-buffs .buff-group").count()) === 5);
check("webkit-iphone: all 80 manual buffs render", (await page.locator("#extra-buffs .effect-row").count()) === 80);
check("webkit-iphone: selected tray reserves its space when empty",
  await page.locator("#buff-selected-tray").isVisible() &&
  (await page.locator("#buff-selected-count").innerText()).trim() === "0");
const mobileBuffRow = page.locator("#extra-buffs .effect-row").first();
await mobileBuffRow.locator(".buff-select-button").click();
check("webkit-iphone: selecting a buff opens the settings sheet", await page.locator("#buff-inspector").isVisible());
check("webkit-iphone: parameters stay out of the list", await mobileBuffRow.locator(".effect-parameters").isHidden());
await page.screenshot({path: path.join(OUT, "02-iphone13-buffs.png"), fullPage: false});
await page.click("#buff-inspector-toggle");
await page.waitForTimeout(450);
check("webkit-iphone: apply action updates the selection count",
  (await page.locator("#buff-selected-count").innerText()).trim() === "1");
await page.click("#buff-inspector-close");
await page.waitForTimeout(100);
check("webkit-iphone: closing returns focus to the selected list item",
  await page.evaluate(() => document.activeElement?.classList.contains("buff-select-button")));
await page.click("#theme-toggle");
await page.waitForTimeout(400);
check("webkit-iphone: dark theme applies", await page.evaluate(() => document.documentElement.dataset.theme === "dark"));
await page.screenshot({path: path.join(OUT, "03-iphone13-dark-buffs.png"), fullPage: false});

const dctx = await browser.newContext({viewport: {width: 1440, height: 900}, colorScheme: "light"});
const dp = await dctx.newPage();
const derr = [];
dp.on("pageerror", e => derr.push(e.message));
await dp.goto(BASE, {waitUntil: "networkidle"});
await dp.waitForFunction(() => document.querySelectorAll("#stat-allocator .stat-row").length === 6, null, {timeout: 30000});
await dp.waitForTimeout(600);
check("webkit-desktop: no page errors", derr.length === 0, derr.join(" | "));
check("webkit-desktop: no horizontal overflow", await dp.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
await dp.click('[data-tab="buffs"]');
await dp.waitForTimeout(600);
await dp.screenshot({path: path.join(OUT, "04-desktop-safari-buffs.png"), fullPage: true});

fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify({results, errors}, null, 2));
console.log(`SUMMARY ${results.filter(r => r.ok).length}/${results.length} passed`);
await browser.close();
if (results.some(r => !r.ok)) process.exitCode = 2;
