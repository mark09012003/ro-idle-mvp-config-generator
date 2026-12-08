import {chromium} from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.QA_BASE || "http://127.0.0.1:4173/studio-9k4m2x/";
const OUT = process.env.QA_OUT || path.resolve("evidence-gear-refine/studio");
const CHROME = process.env.QA_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
fs.mkdirSync(OUT, {recursive: true});

const results = [];
function check(name, ok, detail = "") {
  results.push({name, ok, detail});
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
}
const fmt = value => typeof value === "string" ? value : JSON.stringify(value);

const browser = await chromium.launch({executablePath: CHROME, headless: true});

async function newPage(viewport, colorScheme = "light", mobile = false) {
  const context = await browser.newContext({viewport, colorScheme, hasTouch: mobile, isMobile: mobile});
  const page = await context.newPage();
  const errors = {page: [], console: []};
  page.on("pageerror", error => errors.page.push(error.message));
  page.on("console", message => {
    if (message.type() !== "error") return;
    if (/favicon\.ico/.test(message.location?.()?.url || "")) return;
    errors.console.push(message.text());
  });
  await page.goto(BASE + "?qa=1", {waitUntil: "networkidle"});
  await page.waitForFunction(() => document.querySelectorAll("#stat-allocator .stat-row").length === 6, null, {timeout: 25000});
  await page.waitForTimeout(900);
  return {page, context, errors};
}

async function openBuffs(page) {
  await page.click('[data-tab="buffs"]');
  await page.waitForTimeout(500);
}
async function openGear(page) {
  await page.click('[data-tab="gear"]');
  await page.waitForSelector("#gear-grid .gear-slot-card", {timeout: 15000});
  await page.waitForTimeout(600);
}
const shot = (page, name, fullPage = false) => page.screenshot({path: path.join(OUT, `${name}.png`), fullPage});

const buffGeometry = page => page.evaluate(() => {
  const host = document.querySelector("#extra-buffs");
  const rows = [...host.querySelectorAll(".buff-row")];
  const box = el => {
    const r = el.getBoundingClientRect();
    return [Math.round(r.left + scrollX), Math.round(r.top + scrollY), Math.round(r.width), Math.round(r.height)];
  };
  return {
    hostH: Math.round(host.getBoundingClientRect().height),
    first: rows.slice(0, 8).map(box),
    detail: box(document.querySelector("#buff-detail")),
  };
});

const gearCardGeometry = page => page.evaluate(() => [...document.querySelectorAll("#gear-grid .gear-slot-card")].map(card => {
  const r = card.getBoundingClientRect();
  return [card.dataset.slot, Math.round(r.left + scrollX), Math.round(r.top + scrollY), Math.round(r.width), Math.round(r.height)];
}));

const pageMetrics = page => page.evaluate(() => ({
  vw: innerWidth,
  scrollW: document.documentElement.scrollWidth,
  scrollH: document.documentElement.scrollHeight,
}));

// ===================== 1440 light: buff filters and detail =====================
{
  const {page, context, errors} = await newPage({width: 1440, height: 900}, "light");
  await openBuffs(page);

  const groups = await page.evaluate(() => [...document.querySelectorAll(".buff-filter-bar .filter-group")].map(group => {
    const label = group.querySelector(".filter-group-label")?.textContent.trim();
    const buttons = [...group.querySelectorAll(".segment")];
    const rects = buttons.map(button => button.getBoundingClientRect());
    return {
      label,
      count: buttons.length,
      texts: buttons.map(button => button.textContent.trim()),
      active: buttons.filter(button => button.getAttribute("aria-pressed") === "true").map(button => button.textContent.trim()),
      heights: rects.map(rect => Math.round(rect.height)),
      tops: [...new Set(rects.map(rect => Math.round(rect.top)))],
    };
  }));
  check("1440 light: three labelled filter groups (來源／類型／顯示)",
    groups.length === 3 && groups.map(group => group.label).join(",") === "來源,類型,顯示", fmt(groups.map(group => group.label)));
  check("1440 light: source/type/view option counts are 3/6/2",
    groups.map(group => group.count).join(",") === "3,6,2", fmt(groups.map(group => group.count)));
  check("1440 light: type options use compact labels 屬性／藥水",
    groups[1].texts.includes("屬性") && groups[1].texts.includes("藥水"), fmt(groups[1].texts));
  check("1440 light: each segmented group has one selected option",
    groups.every(group => group.active.length === 1), fmt(groups.map(group => group.active)));
  check("1440 light: segment heights are uniform inside every group",
    groups.every(group => Math.max(...group.heights) - Math.min(...group.heights) <= 1),
    fmt(groups.map(group => group.heights)));
  check("1440 light: no legacy scattered pills remain in the filter bar",
    (await page.locator(".buff-filter-bar .pill").count()) === 0);
  check("1440 light: filter bar aligns in at most two rows",
    new Set(groups.map(group => group.tops[0])).size <= 2,
    fmt(groups.map(group => group.tops[0])));

  const activeContrast = await page.evaluate(() => {
    const parse = color => (color.match(/[\d.]+/g) || []).map(Number).slice(0, 3);
    const lum = rgb => {
      const channel = value => {
        const v = value / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
    };
    const button = document.querySelector(".buff-filter-bar .segment.is-active");
    const style = getComputedStyle(button);
    const a = lum(parse(style.backgroundColor));
    const b = lum(parse(style.color));
    return {ratio: Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100, color: style.color, bg: style.backgroundColor};
  });
  check("1440 light: selected segment contrast is >= 4.5:1", activeContrast.ratio >= 4.5, fmt(activeContrast));

  await page.click('[data-buff-cat="skill"]');
  await page.waitForTimeout(350);
  const skillOnly = await page.evaluate(() => {
    const rows = [...document.querySelectorAll("#extra-buffs .effect-row:not([hidden])")];
    return {count: rows.length, ok: rows.every(row => row.dataset.category === "skill")};
  });
  check("1440 light: 類型 segmented control filters to skills", skillOnly.count > 0 && skillOnly.ok, fmt(skillOnly));
  await page.click('[data-buff-cat="all"]');
  await page.click('[data-buff-src="self"]');
  await page.waitForTimeout(300);
  const selfOnly = await page.evaluate(() => {
    const rows = [...document.querySelectorAll("#extra-buffs .effect-row:not([hidden])")];
    return {count: rows.length, ok: rows.every(row => row.dataset.sourceGroup === "self")};
  });
  check("1440 light: 來源 segmented control filters to self buffs", selfOnly.count > 0 && selfOnly.ok, fmt(selfOnly));
  await page.click('[data-buff-src="all"]');
  await page.waitForTimeout(250);

  check("1440 light: prev/next Buff controls are completely removed",
    (await page.locator("#buff-detail-prev, #buff-detail-next").count()) === 0 &&
    !(await page.locator("body").innerText()).includes("上一個") &&
    !(await page.locator("body").innerText()).includes("下一個"));
  check("1440 light: no 4/80 position indicator remains", !/^\d+\s*\/\s*\d+$/.test((await page.locator("#buff-detail").innerText()).trim()));

  const g0 = await buffGeometry(page);
  await page.locator("#extra-buffs .buff-card-select").first().click();
  await page.waitForTimeout(350);
  const g1 = await buffGeometry(page);
  check("1440 light: selecting a Buff does not move the master list or detail pane",
    JSON.stringify({hostH: g0.hostH, first: g0.first, detail: g0.detail.slice(0, 3)}) ===
    JSON.stringify({hostH: g1.hostH, first: g1.first, detail: g1.detail.slice(0, 3)}),
    fmt({before: g0.hostH, after: g1.hostH}));

  const actionBar = await page.evaluate(() => {
    const bar = document.querySelector("#buff-detail-actions");
    const ids = [...bar.querySelectorAll("button")].map(button => button.id);
    const rect = bar.getBoundingClientRect();
    const buttons = [...bar.querySelectorAll("button:not([hidden])")].map(button => {
      const r = button.getBoundingClientRect();
      return {id: button.id, top: Math.round(r.top), bottom: Math.round(r.bottom)};
    });
    return {ids, barTop: Math.round(rect.top), barBottom: Math.round(rect.bottom), buttons};
  });
  check("1440 light: primary, disable and close share one bottom action bar",
    ["buff-detail-apply", "buff-detail-disable", "buff-detail-close"].every(id => actionBar.ids.includes(id)) &&
    actionBar.buttons.some(button => button.id === "buff-detail-apply") &&
    actionBar.buttons.every(button => button.bottom <= actionBar.barBottom + 1),
    fmt(actionBar));
  check("1440 light: close stays hidden on desktop", await page.locator("#buff-detail-close").isHidden());

  const formCard = await page.evaluate(() => {
    const card = document.querySelector("#buff-detail-fields");
    const cardStyle = getComputedStyle(card);
    const fieldset = card.querySelector(".effect-parameters");
    const fieldsetStyle = getComputedStyle(fieldset);
    const inputs = [...card.querySelectorAll("input[data-parameter]")].slice(0, 2).map(input => {
      const r = input.getBoundingClientRect();
      return {left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top)};
    });
    return {
      border: cardStyle.borderTopWidth,
      padding: cardStyle.paddingTop,
      fieldsetBorder: fieldsetStyle.borderTopWidth,
      fieldsetBg: fieldsetStyle.backgroundColor,
      gap: inputs.length === 2 ? Math.round(Math.abs(inputs[0].left - inputs[1].left)) : 0,
      inputs,
    };
  });
  check("1440 light: Buff parameters live in one continuous form card",
    formCard.border !== "0px" && formCard.padding !== "0px" && formCard.fieldsetBorder === "0px", fmt(formCard));
  check("1440 light: adjacent parameter controls are compact, not far-apart squares",
    formCard.inputs.length === 2 && formCard.inputs[0].top === formCard.inputs[1].top && formCard.inputs[1].left - formCard.inputs[0].right <= 16,
    fmt(formCard.inputs));

  await page.click("#buff-detail-apply");
  await page.waitForTimeout(450);
  check("1440 light: apply enables the Buff", (await page.locator("#buff-detail-state").innerText()).trim() === "已啟用");
  check("1440 light: disable control appears while enabled", await page.locator("#buff-detail-disable").isVisible());
  check("1440 light: primary and disable sit together in the same action bar", await page.evaluate(() => {
    const bar = document.querySelector("#buff-detail-actions").getBoundingClientRect();
    const apply = document.querySelector("#buff-detail-apply").getBoundingClientRect();
    const disable = document.querySelector("#buff-detail-disable").getBoundingClientRect();
    const inside = rect => rect.top >= bar.top - 1 && rect.bottom <= bar.bottom + 1;
    return inside(apply) && inside(disable) && Math.abs(apply.top - disable.top) <= 2;
  }));
  check("1440 light: primary label becomes 套用參數", (await page.locator("#buff-detail-apply").innerText()).trim() === "套用參數");

  await page.click("#buff-detail-disable");
  await page.waitForTimeout(400);
  check("1440 light: disable control turns the Buff off",
    (await page.locator("#buff-detail-state").innerText()).trim() === "停用" && await page.locator("#buff-detail-disable").isHidden());
  check("1440 light: primary label returns to 啟用並套用", (await page.locator("#buff-detail-apply").innerText()).trim() === "啟用並套用");

  await page.click("#buff-detail-apply");
  await page.waitForTimeout(400);
  await page.fill('#buff-detail-fields input[data-parameter="seconds"]', "45");
  await page.waitForTimeout(800);
  check("1440 light: editing duration updates the row summary",
    (await page.locator("#extra-buffs .buff-card").first().innerText()).includes("45 秒"));
  const savedBuff = await page.evaluate(() => {
    const raw = localStorage.getItem("ro-idle-studio-dps-settings-v1");
    return raw ? JSON.parse(raw).extraBuffs : null;
  });
  check("1440 light: localStorage keeps the extraBuffs id/params contract",
    Array.isArray(savedBuff) && savedBuff.length === 1 && typeof savedBuff[0].id === "string" && savedBuff[0].params.seconds === "45",
    fmt(savedBuff));
  check("1440 light: save feedback confirms immediate persistence",
    (await page.locator("#buff-detail-save-status").innerText()).includes("即時儲存"));
  await shot(page, "01-1440-light-buff-detail");

  await page.click('[data-buff-view="selected"]');
  await page.waitForTimeout(300);
  check("1440 light: 顯示→已選 keeps only the enabled Buff",
    (await page.locator("#extra-buffs .effect-row:not([hidden])").count()) === 1);
  await page.click('[data-buff-view="all"]');
  await page.waitForTimeout(250);

  // keyboard: focus a row and activate it with Enter
  const keyboardRow = page.locator("#extra-buffs .buff-card-select").nth(3);
  await keyboardRow.focus();
  check("1440 light: Buff rows accept keyboard focus",
    await page.evaluate(() => document.activeElement?.classList.contains("buff-card-select")));
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  check("1440 light: Enter selects the focused Buff",
    await page.locator("#extra-buffs .buff-card").nth(3).evaluate(el => el.classList.contains("is-selected")));

  await shot(page, "02-1440-light-buff-filters");

  // ===================== 1440 dark =====================
  await page.click("#theme-toggle");
  await page.waitForTimeout(450);
  check("1440 dark: explicit dark theme applies", await page.evaluate(() => document.documentElement.dataset.theme === "dark"));
  const darkFilter = await page.evaluate(() => {
    const parse = color => (color.match(/[\d.]+/g) || []).map(Number).slice(0, 3);
    const lum = rgb => {
      const channel = value => { const v = value / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
    };
    const button = document.querySelector(".buff-filter-bar .segment.is-active");
    const style = getComputedStyle(button);
    const a = lum(parse(style.backgroundColor));
    const b = lum(parse(style.color));
    return {ratio: Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100, bg: style.backgroundColor, color: style.color};
  });
  check("1440 dark: selected segment keeps >= 4.5:1 contrast", darkFilter.ratio >= 4.5, fmt(darkFilter));
  check("1440 dark: form card and action bar stay themed", await page.evaluate(() => {
    const card = getComputedStyle(document.querySelector("#buff-detail-fields"));
    const bar = getComputedStyle(document.querySelector("#buff-detail-actions"));
    return card.backgroundColor !== "rgba(0, 0, 0, 0)" && bar.backgroundColor !== "rgba(0, 0, 0, 0)";
  }));
  await shot(page, "03-1440-dark-buff-detail");

  check("1440: no page errors during Buff interaction", errors.page.length === 0, errors.page.join(" | "));
  check("1440: no unexpected console errors", errors.console.length === 0, errors.console.join(" | "));

  // DPS still works with the buff enabled
  await page.click('[data-tab="simulate"]');
  await page.waitForTimeout(700);
  await page.click("#live-sim-run");
  let dps = "—";
  try {
    await page.waitForFunction(() => {
      const text = document.querySelector("#live-dps-val")?.textContent.trim();
      return Boolean(text && text !== "—" && text !== "0");
    }, null, {timeout: 30000});
    dps = (await page.locator("#live-dps-val").innerText()).trim();
  } catch {}
  check("1440: DPS still returns a value with the Buff enabled", dps !== "—" && dps !== "0", dps);
  await context.close();
}

// ===================== 390 phone light/dark =====================
for (const dark of [false, true]) {
  const {page, context, errors} = await newPage({width: 390, height: 844}, dark ? "dark" : "light", true);
  const prefix = dark ? "390 dark" : "390 light";
  await openBuffs(page);
  const mobileFilters = await page.evaluate(() => {
    const groups = [...document.querySelectorAll(".buff-filter-bar .filter-group")].map(group => {
      const label = group.querySelector(".filter-group-label")?.textContent.trim();
      const buttons = [...group.querySelectorAll(".segment")];
      return {
        label,
        texts: buttons.map(button => button.textContent.trim()),
        heights: buttons.map(button => Math.round(button.getBoundingClientRect().height)),
        top: Math.round(group.getBoundingClientRect().top),
        width: Math.round(group.getBoundingClientRect().width),
      };
    });
    const bar = document.querySelector(".buff-filter-bar").getBoundingClientRect();
    return {groups, barW: Math.round(bar.width), vw: innerWidth};
  });
  check(`${prefix}: three labels remain visible on phone`,
    mobileFilters.groups.map(group => group.label).join(",") === "來源,類型,顯示", fmt(mobileFilters.groups.map(group => group.label)));
  check(`${prefix}: segments keep >= 40px touch height`,
    mobileFilters.groups.every(group => Math.min(...group.heights) >= 40), fmt(mobileFilters.groups.map(group => group.heights)));
  check(`${prefix}: filter groups stack without page overflow`,
    mobileFilters.groups.every(group => group.width <= mobileFilters.barW + 1) &&
    mobileFilters.groups.every((group, index) => index === 0 || group.top > mobileFilters.groups[index - 1].top),
    fmt(mobileFilters.groups.map(group => ({top: group.top, width: group.width}))));

  const metrics = await pageMetrics(page);
  check(`${prefix}: Buff page has no horizontal overflow`, metrics.scrollW <= metrics.vw + 1, fmt(metrics));

  await page.locator("#extra-buffs .buff-card-select").first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  const m0 = await buffGeometry(page);
  await page.locator("#extra-buffs .buff-card-select").first().tap();
  await page.waitForTimeout(450);
  const sheet = await page.locator("#buff-detail").evaluate(el => {
    const r = el.getBoundingClientRect();
    return {fixed: getComputedStyle(el).position === "fixed", left: Math.round(r.left), right: Math.round(r.right), vw: innerWidth};
  });
  check(`${prefix}: tapping a Buff opens the full-width bottom sheet`,
    sheet.fixed && Math.abs(sheet.left) <= 1 && Math.abs(sheet.right - sheet.vw) <= 1, fmt(sheet));
  check(`${prefix}: close button is in the bottom action bar`, await page.locator("#buff-detail-actions #buff-detail-close").isVisible());
  check(`${prefix}: no prev/next controls exist in the sheet`,
    (await page.locator("#buff-detail-prev, #buff-detail-next").count()) === 0);
  const m1 = await buffGeometry(page);
  check(`${prefix}: opening the sheet does not shift the master list`,
    JSON.stringify({hostH: m0.hostH, first: m0.first}) ===
    JSON.stringify({hostH: m1.hostH, first: m1.first}),
    fmt({before: m0.hostH, after: m1.hostH}));
  await shot(page, dark ? "06-390-dark-buff-sheet" : "04-390-light-buff-sheet");
  await page.locator("#buff-detail-actions #buff-detail-close").tap();
  await page.waitForTimeout(300);
  check(`${prefix}: closing the sheet returns to the list and restores focus`,
    await page.locator("#buff-detail").isHidden() &&
    (await page.evaluate(() => document.activeElement?.className ?? "")).includes("buff-card-select"));

  await openGear(page);
  const mobileGear = await page.evaluate(() => {
    const grid = document.querySelector("#gear-grid");
    const left = document.querySelector("#gear-col-left").getBoundingClientRect();
    const center = document.querySelector("#gear-center").getBoundingClientRect();
    const right = document.querySelector("#gear-col-right").getBoundingClientRect();
    return {
      cols: getComputedStyle(grid).gridTemplateColumns.split(" ").length,
      cards: document.querySelectorAll("#gear-grid .gear-slot-card").length,
      leftTop: Math.round(left.top),
      centerTop: Math.round(center.top),
      rightTop: Math.round(right.top),
      leftW: Math.round(left.width),
      centerW: Math.round(center.width),
    };
  });
  check(`${prefix}: gear is one readable column (summary → left → right)`,
    mobileGear.cols === 1 && mobileGear.cards === 10 && mobileGear.centerTop < mobileGear.leftTop && mobileGear.leftTop < mobileGear.rightTop,
    fmt(mobileGear));
  check(`${prefix}: 14-stat table stays in the phone layout`, await page.evaluate(() => {
    const cells = [...document.querySelectorAll("#gear-stat-panel .gear-stat-cell")];
    return cells.length === 14 && cells.every(cell => cell.getBoundingClientRect().width > 60);
  }));
  check(`${prefix}: gear page has no horizontal overflow`, (await pageMetrics(page)).scrollW <= 390 + 1);
  if (dark) {
    const darkColors = await page.evaluate(() => ({
      theme: document.documentElement.dataset.theme || "system",
      bg: getComputedStyle(document.body).backgroundColor,
      panel: getComputedStyle(document.querySelector("#gear-stat-panel")).backgroundColor,
      text: getComputedStyle(document.querySelector(".gear-stat-value")).color,
    }));
    check("390 dark: system dark palette is applied to the gear page",
      darkColors.bg === "rgb(15, 22, 33)" && darkColors.panel !== darkColors.bg, fmt(darkColors));
  }
  await shot(page, dark ? "07-390-dark-gear" : "05-390-light-gear");
  check(`${prefix}: no page errors`, errors.page.length === 0, errors.page.join(" | "));
  await context.close();
}

// ===================== 768 tablet =====================
{
  const {page, context, errors} = await newPage({width: 768, height: 1024}, "light", true);
  await openGear(page);
  const tablet = await page.evaluate(() => {
    const grid = document.querySelector("#gear-grid");
    const left = document.querySelector("#gear-col-left").getBoundingClientRect();
    const center = document.querySelector("#gear-center").getBoundingClientRect();
    const right = document.querySelector("#gear-col-right").getBoundingClientRect();
    return {
      cols: getComputedStyle(grid).gridTemplateColumns.split(" ").length,
      cards: document.querySelectorAll("#gear-grid .gear-slot-card").length,
      centerTop: Math.round(center.top),
      leftTop: Math.round(left.top),
      centerW: Math.round(center.width),
      leftW: Math.round(left.width),
      rightW: Math.round(right.width),
      overflow: document.documentElement.scrollWidth <= innerWidth + 1,
    };
  });
  check("768: gear uses two slot columns below a centered summary",
    tablet.cols === 2 && tablet.cards === 10 && tablet.centerTop < tablet.leftTop && tablet.centerW > tablet.leftW * 1.5 && tablet.overflow,
    fmt(tablet));
  check("768: 14-stat table renders", (await page.locator("#gear-stat-panel .gear-stat-cell").count()) === 14);
  await shot(page, "08-768-gear");
  check("768: no page errors", errors.page.length === 0, errors.page.join(" | "));
  await context.close();
}

// ===================== 1920 wide =====================
{
  const {page, context, errors} = await newPage({width: 1920, height: 1080}, "light");
  await openGear(page);
  const wide = await page.evaluate(() => {
    const left = document.querySelector("#gear-col-left").getBoundingClientRect();
    const center = document.querySelector("#gear-center").getBoundingClientRect();
    const right = document.querySelector("#gear-col-right").getBoundingClientRect();
    return {
      cols: getComputedStyle(document.querySelector("#gear-grid")).gridTemplateColumns.split(" ").length,
      leftX: Math.round(left.left), centerX: Math.round(center.left), rightX: Math.round(right.left),
      leftTop: Math.round(left.top), centerTop: Math.round(center.top), rightTop: Math.round(right.top),
      overflow: document.documentElement.scrollWidth <= innerWidth + 1,
    };
  });
  check("1920: left column → center summary → right column stays side by side",
    wide.cols === 3 && wide.leftX < wide.centerX && wide.centerX < wide.rightX &&
    Math.max(wide.leftTop, wide.centerTop, wide.rightTop) - Math.min(wide.leftTop, wide.centerTop, wide.rightTop) <= 2 &&
    wide.overflow,
    fmt(wide));
  await shot(page, "09-1920-gear");
  check("1920: no page errors", errors.page.length === 0, errors.page.join(" | "));
  await context.close();
}

// ===================== Gear rows and inline card management =====================
{
  const {page, context, errors} = await newPage({width: 1440, height: 1100}, "light");
  await openGear(page);
  await page.click("#gear-autofill-btn");
  await page.waitForFunction(() => document.querySelectorAll("#gear-grid .gear-slot-card:not(:has(.gear-slot-icon.is-empty))").length >= 8, null, {timeout: 20000});
  await page.waitForTimeout(900);

  const rows = await page.evaluate(() => [...document.querySelectorAll("#gear-grid .gear-slot-card")].map(card => ({
    slot: card.dataset.slot,
    icon: Boolean(card.querySelector(".gear-slot-icon svg")),
    name: card.querySelector(".gear-slot-name")?.textContent.trim(),
    cta: Boolean(card.querySelector(".gear-slot-cta")),
    remove: Boolean(card.querySelector(".gear-slot-remove")),
  })));
  const filledRows = rows.filter(row => row.remove);
  check("gear rows: every slot keeps an icon, name and change CTA",
    rows.length === 10 && rows.every(row => row.icon && row.name && row.cta), fmt(rows));
  check("gear rows: every filled row exposes a direct 卸下 control",
    filledRows.length >= 8 && rows.filter(row => !/無裝備/.test(row.name || "") && !/佔用/.test(row.name || "")).every(row => row.remove),
    `${filledRows.length} filled`);
  check("gear stats: all 14 requested values are present",
    (await page.locator("#gear-stat-panel .gear-stat-label").allInnerTexts()).join(",") ===
    "STR,AGI,VIT,INT,DEX,LUK,ATK,MATK,HIT,CRIT,DEF,MDEF,FLEE,ASPD");
  const statValues = await page.locator("#gear-stat-panel .gear-stat-value").allInnerTexts();
  check("gear stats: values are populated after autofill",
    statValues.length === 14 && statValues.every(value => value.trim().length > 0) && statValues[6].includes("+"),
    fmt(statValues));

  const itemWithCards = await page.evaluate(() => [...document.querySelectorAll("#gear-grid .gear-slot-card")]
    .map(card => ({slot: card.dataset.slot, name: card.querySelector(".gear-slot-name")?.textContent.trim()}))
    .find(item => /\[\d+\]/.test(item.name || "")));
  check("card flow: autofill produced an item with card slots", Boolean(itemWithCards), fmt(itemWithCards));

  await page.locator(`#gear-grid .gear-slot-card[data-slot="${itemWithCards.slot}"]`).click();
  await page.waitForSelector("#slot-editor:not([hidden])");
  await page.waitForTimeout(400);
  const gBefore = await gearCardGeometry(page);
  const cardBlock = await page.evaluate(() => ({
    visible: !document.querySelector("#slot-cards-block").hidden,
    sockets: document.querySelectorAll("#slot-cards-list .card-slot-card").length,
    states: [...document.querySelectorAll(".card-slot-state")].map(el => el.textContent.trim()),
    count: document.querySelector("#slot-card-count")?.textContent.trim(),
  }));
  check("card flow: card-slot block lists every socket with empty/filled state",
    cardBlock.visible && cardBlock.sockets >= 1 && cardBlock.states.every(state => state === "空插槽" || state === "已插卡"),
    fmt(cardBlock));
  check("card flow: no legacy card dropdown remains",
    (await page.locator("#slot-cards-list select").count()) === 0 &&
    (await page.locator("#slot-card-search").count()) === 0);

  const firstSocket = page.locator("#slot-cards-list .card-slot-card").first();
  await firstSocket.getByRole("button", {name: /插入卡片|更換卡片/}).click();
  await page.waitForTimeout(300);
  const picker = await page.evaluate(() => {
    const pickerEl = document.querySelector("#slot-cards-list .card-picker");
    const socket = pickerEl?.closest(".card-slot-card");
    return {
      inline: Boolean(pickerEl && socket),
      index: socket?.dataset.cardIndex,
      options: [...document.querySelectorAll("#slot-cards-list .card-option")].map(option => ({
        id: Number(option.dataset.cardId), text: option.innerText.trim(),
      })),
    };
  });
  const compatible = await page.evaluate(slot => window.__studioQa.compatibleCardIds(slot), itemWithCards.slot);
  check("card flow: picker opens inside the same socket",
    picker.inline && picker.index === "0", fmt(picker));
  check("card flow: picker defaults to compatible cards only",
    picker.options.length > 0 && picker.options.every(option => compatible.includes(option.id)),
    `${picker.options.length} options / ${compatible.length} compatible`);
  check("card flow: card options include an effect summary",
    picker.options.every(option => option.text.length > 2));

  const beforeCount = picker.options.length;
  await page.fill(".card-picker-search", "ATK");
  await page.waitForTimeout(300);
  const filteredOptions = await page.locator("#slot-cards-list .card-option").count();
  check("card flow: card search narrows the compatible list",
    filteredOptions > 0 && filteredOptions <= beforeCount, `${beforeCount} -> ${filteredOptions}`);

  const chosen = await page.evaluate(() => {
    const option = document.querySelector("#slot-cards-list .card-option");
    return {id: Number(option.dataset.cardId), name: option.querySelector(".card-option-name")?.textContent.trim()};
  });
  const previewBefore = await page.evaluate(() => window.__studioQa.lastPreviewAt);
  const previewStart = Date.now();
  await page.locator("#slot-cards-list .card-option").first().click();
  let recalcMs = null;
  try {
    await page.waitForFunction(before => window.__studioQa.lastPreviewAt > before, previewBefore, {timeout: 5000});
    recalcMs = Date.now() - previewStart;
  } catch {}
  await page.waitForTimeout(300);
  const afterInsert = await page.evaluate(slot => ({
    state: document.querySelector(".card-slot-card .card-slot-state")?.textContent.trim(),
    name: document.querySelector(".card-slot-card .card-slot-name")?.textContent.trim(),
    picker: document.querySelectorAll("#slot-cards-list .card-picker").length,
    editor: !document.querySelector("#slot-editor").hidden,
    overrides: window.__studioQa.equipOverrides(),
  }), itemWithCards.slot);
  check("card flow: choosing a card fills that socket and stays in the same slot",
    afterInsert.state === "已插卡" && afterInsert.name === chosen.name && afterInsert.picker === 0 && afterInsert.editor,
    fmt({chosen, afterInsert: {...afterInsert, overrides: undefined}}));
  check("card flow: chosen card is written into the equipOverrides contract",
    Array.isArray(afterInsert.overrides[itemWithCards.slot]?.cards) &&
    afterInsert.overrides[itemWithCards.slot].cards.includes(chosen.id),
    fmt(afterInsert.overrides[itemWithCards.slot]));
  check("card flow: inserting a card refreshes the live preview within the recalc window",
    recalcMs !== null && recalcMs < 1500, `${recalcMs}ms`);
  const gAfter = await gearCardGeometry(page);
  check("card flow: card change does not shift the equipment grid",
    JSON.stringify(gBefore) === JSON.stringify(gAfter), fmt(gAfter.slice(0, 3)));
  await page.locator("#slot-editor").screenshot({path: path.join(OUT, "10-1440-card-inline.png")}).catch(() => {});

  // replace
  await page.locator("#slot-cards-list .card-slot-card").first().getByRole("button", {name: "更換卡片"}).click();
  await page.waitForTimeout(250);
  const replaceId = await page.evaluate(previous => {
    const option = [...document.querySelectorAll("#slot-cards-list .card-option")]
      .find(el => Number(el.dataset.cardId) !== previous);
    return option ? Number(option.dataset.cardId) : null;
  }, chosen.id);
  if (replaceId) {
    await page.locator(`#slot-cards-list .card-option[data-card-id="${replaceId}"]`).click();
    await page.waitForTimeout(600);
    const replaced = await page.evaluate(slot => ({
      cards: window.__studioQa.equipOverrides()[slot]?.cards,
      name: document.querySelector(".card-slot-card .card-slot-name")?.textContent.trim(),
      picker: document.querySelectorAll("#slot-cards-list .card-picker").length,
    }), itemWithCards.slot);
    check("card flow: replace swaps the card in place without leaving the slot",
      Array.isArray(replaced.cards) && replaced.cards.length === 1 && replaced.cards[0] === replaceId && replaced.picker === 0,
      fmt(replaced));
  } else {
    check("card flow: replace swaps the card in place without leaving the slot", false, "no alternative card");
  }

  // remove
  await page.locator("#slot-cards-list .card-slot-card").first().getByRole("button", {name: "移除"}).click();
  await page.waitForTimeout(600);
  const removed = await page.evaluate(slot => ({
    state: document.querySelector(".card-slot-card .card-slot-state")?.textContent.trim(),
    cards: window.__studioQa.equipOverrides()[slot]?.cards ?? [],
    editor: !document.querySelector("#slot-editor").hidden,
  }), itemWithCards.slot);
  check("card flow: one-click remove clears the socket and stays in the slot",
    removed.state === "空插槽" && removed.cards.length === 0 && removed.editor, fmt(removed));

  // insert again for the DPS check
  await page.locator("#slot-cards-list .card-slot-card").first().getByRole("button", {name: "插入卡片"}).click();
  await page.waitForTimeout(250);
  await page.locator("#slot-cards-list .card-option").first().click();
  await page.waitForTimeout(500);
  await page.keyboard.press("Escape");
  await page.click('[data-tab="simulate"]');
  await page.waitForTimeout(800);
  await page.click("#live-sim-run");
  let dps = "—";
  try {
    await page.waitForFunction(() => {
      const text = document.querySelector("#live-dps-val")?.textContent.trim();
      return Boolean(text && text !== "—" && text !== "0");
    }, null, {timeout: 30000});
    dps = (await page.locator("#live-dps-val").innerText()).trim();
  } catch {}
  check("card flow: DPS still returns a value after card insertion", dps !== "—" && dps !== "0", dps);

  await page.click('[data-tab="gear"]');
  await page.waitForTimeout(700);
  const directRemoved = await page.evaluate(() => {
    const card = [...document.querySelectorAll("#gear-grid .gear-slot-card")].find(item => item.querySelector(".gear-slot-remove"));
    if (!card) return null;
    card.querySelector(".gear-slot-remove").click();
    return card.dataset.slot;
  });
  await page.waitForTimeout(600);
  const afterDirect = await page.evaluate(slot => ({
    empty: !document.querySelector(`#gear-grid .gear-slot-card[data-slot="${slot}"] .gear-slot-remove`),
    slot: document.querySelector(`#gear-grid .gear-slot-card[data-slot="${slot}"] .gear-slot-name`)?.textContent.trim(),
  }), directRemoved);
  check("gear rows: 卸下 removes the equipped item directly from the list",
    Boolean(directRemoved) && afterDirect.empty && /無裝備|佔用/.test(afterDirect.slot || ""), fmt(afterDirect));

  check("card flow: no page errors", errors.page.length === 0, errors.page.join(" | "));
  check("card flow: no unexpected console errors", errors.console.length === 0, errors.console.join(" | "));
  await context.close();
}

await browser.close();
const passed = results.filter(result => result.ok).length;
const failed = results.filter(result => !result.ok);
fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify({
  base: BASE, chrome: CHROME, passed, total: results.length, failed: failed.map(result => result.name), results,
}, null, 2));
console.log(`\nSUMMARY ${passed}/${results.length} passed`);
if (failed.length) {
  console.log("FAILED: " + failed.map(result => result.name).join(" | "));
  process.exitCode = 2;
}
