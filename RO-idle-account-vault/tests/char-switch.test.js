const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const sidepanelSrc = fs.readFileSync(path.join(__dirname, "..", "sidepanel.js"), "utf8");

function extractFunction(src, name) {
  const start = src.indexOf(`async function ${name}(`);
  assert.ok(start >= 0, `Could not find async function ${name}`);
  const braceStart = src.indexOf("{", start);
  let depth = 0;
  for (let i = braceStart; i < src.length; i += 1) {
    if (src[i] === "{") depth += 1;
    else if (src[i] === "}") {
      depth -= 1;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`Unclosed function ${name}`);
}

const enterSavedCharacterSrc = extractFunction(sidepanelSrc, "enterSavedCharacter");

function compileStandalone(documentMock) {
  const context = vm.createContext({
    document: documentMock,
    setTimeout: (fn) => { fn(); return 1; },
    clearTimeout: () => {},
    Date: { now: (() => { let t = 1000; return () => { t += 50; return t; }; })() },
  });
  const fn = vm.runInContext(`(${enterSavedCharacterSrc})`, context);
  return async (name) => ({ ...(await fn(name)) });
}

function makeTextNode(val) {
  return { nodeType: 3, nodeValue: val };
}

function makeEl({
  tag = "div",
  text = "",
  attrs = {},
  childNodes = null,
  disabled = false,
  hidden = false,
  onClick = null,
  selectors = {},
  selectorAll = {},
  visible = true,
} = {}) {
  const node = {
    tagName: tag.toUpperCase(),
    textContent: text,
    disabled,
    hidden,
    childNodes: childNodes || (text ? [makeTextNode(text)] : []),
    getAttribute: (k) => (k in attrs ? attrs[k] : null),
    closest: (sel) => (sel === "[hidden]" && node.hidden ? node : null),
    getClientRects: () => (visible ? [{ width: 10, height: 10 }] : []),
    querySelector: (sel) => selectors[sel] || null,
    querySelectorAll: (sel) => selectorAll[sel] || [],
    click: () => {
      node._clicked = (node._clicked || 0) + 1;
      if (onClick) onClick(node);
    },
    _clicked: 0,
  };
  return node;
}

function makeSelectList(entries) {
  const lis = entries.map((entry) => {
    const boldNodes = [makeTextNode(entry.name)];
    if (entry.running) boldNodes.push({ nodeType: 1, textContent: "（掛機中）" });
    const boldEl = makeEl({ tag: "div", text: entry.name + (entry.running ? "（掛機中）" : ""), childNodes: boldNodes });
    const primaryBtn = entry.noButton
      ? null
      : makeEl({
          tag: "button",
          text: entry.buttonText || "進入",
          disabled: Boolean(entry.disabled),
          onClick: entry.onEnter,
        });
    const moveBtn = entry.useMoveLabel
      ? makeEl({ tag: "button", attrs: { "aria-label": `把「${entry.name}」往上移` } })
      : null;
    const li = makeEl({
      tag: "li",
      selectors: {
        ".font-bold": entry.hideBold ? null : boldEl,
        'button[aria-label^="把「"]': moveBtn,
        "button.xp-btn.primary": primaryBtn,
      },
    });
    li._primaryBtn = primaryBtn;
    return li;
  });
  const list = makeEl({
    tag: "ul",
    attrs: { "aria-label": "角色列表" },
    selectorAll: { ":scope > li": lis },
  });
  list._lis = lis;
  return list;
}

function makeDoc(stateFn) {
  return {
    querySelector: (sel) => (stateFn().querySelector ? stateFn().querySelector(sel) : null),
    querySelectorAll: (sel) => (stateFn().querySelectorAll ? stateFn().querySelectorAll(sel) : []),
  };
}

test("sidepanel removes old manual-only character switching stubs", () => {
  assert.equal(sidepanelSrc.includes("請在遊戲頁面自行點擊換角色及選擇角色。"), false);
  assert.equal(sidepanelSrc.includes("請在遊戲中自行選角"), false);
  assert.equal(sidepanelSrc.includes("async function openCharacterSelect()"), false);
  assert.equal(sidepanelSrc.includes("async function openSelectOnPage()"), false);
  assert.equal(sidepanelSrc.includes("async function enterOnPage()"), false);
});

test("character select matches exact name, ignores running badge, and handles casino button", async () => {
  const list = makeSelectList([
    { name: "騎士", running: true },
    { name: "騎士領主", running: true, buttonText: "進遊樂場" },
  ]);
  const doc = makeDoc(() => ({
    querySelector: (sel) => (sel === 'ul[aria-label="角色列表"]' ? list : null),
    querySelectorAll: () => [],
  }));
  const fn = compileStandalone(doc);
  const res = await fn("騎士領主");
  assert.deepEqual(res, { ok: true, switched: true, name: "騎士領主" });
  assert.equal(list._lis[0]._primaryBtn._clicked, 0);
  assert.equal(list._lis[1]._primaryBtn._clicked, 1);
});

test("disabled character on select screen returns clear error", async () => {
  const list = makeSelectList([{ name: "異常角色", disabled: true }]);
  const doc = makeDoc(() => ({
    querySelector: (sel) => (sel === 'ul[aria-label="角色列表"]' ? list : null),
    querySelectorAll: () => [],
  }));
  const fn = compileStandalone(doc);
  const res = await fn("異常角色");
  assert.equal(res.ok, false);
  assert.match(res.reason, /無法進入/);
});

test("already playing detection works for Classic, UI2 desktop, and UI2 narrow", async () => {
  // Classic UI caption
  const classicDoc = makeDoc(() => ({
    querySelector: () => null,
    querySelectorAll: (sel) =>
      sel === ".xp-title .caption" ? [makeEl({ text: "P文字冒險Q - [P大神官Q]" })] : [],
  }));
  assert.deepEqual(await compileStandalone(classicDoc)("P大神官Q"), {
    ok: true,
    alreadyPlaying: true,
    name: "P大神官Q",
  });

  // UI2 desktop avatar aria-label
  const ui2DesktopDoc = makeDoc(() => ({
    querySelector: (sel) =>
      sel === ".ui2-avatar [aria-label]" ? makeEl({ attrs: { "aria-label": "P神射手Q 的形象" } }) : null,
    querySelectorAll: () => [],
  }));
  assert.deepEqual(await compileStandalone(ui2DesktopDoc)("P神射手Q"), {
    ok: true,
    alreadyPlaying: true,
    name: "P神射手Q",
  });

  // UI2 narrow button with rebirth badge span excluded
  const ui2NarrowBold = makeEl({
    tag: "b",
    text: "★P鐵匠Q",
    childNodes: [{ nodeType: 1, textContent: "★" }, makeTextNode("P鐵匠Q")],
  });
  const ui2NarrowDoc = makeDoc(() => ({
    querySelector: (sel) =>
      sel === '.ui2-mstatus button[aria-label="打開完整狀態"] b' ? ui2NarrowBold : null,
    querySelectorAll: () => [],
  }));
  assert.deepEqual(await compileStandalone(ui2NarrowDoc)("P鐵匠Q"), {
    ok: true,
    alreadyPlaying: true,
    name: "P鐵匠Q",
  });

  // Casino screen (.cz-brand-sub)
  const casinoDoc = makeDoc(() => ({
    querySelector: (sel) => (sel === ".cz-brand-sub" ? makeEl({ text: "P娛樂角Q" }) : null),
    querySelectorAll: () => [],
  }));
  assert.deepEqual(await compileStandalone(casinoDoc)("P娛樂角Q"), {
    ok: true,
    alreadyPlaying: true,
    name: "P娛樂角Q",
  });

  // Classic UI with dynamic/unpatched window title prefix
  const altClassicDoc = makeDoc(() => ({
    querySelector: () => null,
    querySelectorAll: (sel) =>
      sel === ".xp-title .caption" ? [makeEl({ text: "MyTitle - [P測試角Q] #JOB0001 Lv.99 / Job 70" })] : [],
  }));
  assert.deepEqual(await compileStandalone(altClassicDoc)("P測試角Q"), {
    ok: true,
    alreadyPlaying: true,
    name: "P測試角Q",
  });
});

test("switching from in-game clicks 換角色 then enters target character", async () => {
  let screen = "game";
  const list = makeSelectList([
    { name: "範例騎士", running: true },
    { name: "範例神官", running: true },
  ]);
  const leaveBtn = makeEl({
    tag: "button",
    text: "換角色",
    onClick: () => { screen = "select"; },
  });
  const doc = makeDoc(() => ({
    querySelector: (sel) => (screen === "select" && sel === 'ul[aria-label="角色列表"]' ? list : null),
    querySelectorAll: (sel) => {
      if (screen === "game" && sel === ".xp-title .caption") return [makeEl({ text: "P文字冒險Q - [範例騎士]" })];
      if (screen === "game" && sel === "button") return [leaveBtn];
      return [];
    },
  }));
  const fn = compileStandalone(doc);
  const res = await fn("範例神官");
  assert.deepEqual(res, { ok: true, switched: true, name: "範例神官" });
  assert.equal(leaveBtn._clicked, 1);
  assert.equal(list._lis[1]._primaryBtn._clicked, 1);
});

test("switching from UI2 narrow opens 說明, clicks 回到角色選擇, then enters target", async () => {
  let screen = "narrow";
  const list = makeSelectList([
    { name: "範例騎士", running: true },
    { name: "範例神官", running: true },
  ]);
  const helpBtn = makeEl({
    tag: "button",
    attrs: { "aria-label": "說明", "aria-pressed": "false" },
    onClick: () => { screen = "help"; },
  });
  const backBtn = makeEl({
    tag: "button",
    text: "回到角色選擇",
    onClick: () => { screen = "select"; },
  });
  const doc = makeDoc(() => ({
    querySelector: (sel) => {
      if (screen === "select" && sel === 'ul[aria-label="角色列表"]') return list;
      if (screen === "narrow" && sel === ".ui2-narrow") return makeEl({});
      if (screen === "narrow" && sel === 'button[aria-label="說明"]') return helpBtn;
      if (screen === "narrow" && sel === '.ui2-mstatus button[aria-label="打開完整狀態"] b') {
        return makeEl({ tag: "b", text: "範例騎士" });
      }
      return null;
    },
    querySelectorAll: (sel) => {
      if (screen === "help" && sel === "button") return [backBtn];
      return [];
    },
  }));
  const fn = compileStandalone(doc);
  const res = await fn("範例神官");
  assert.deepEqual(res, { ok: true, switched: true, name: "範例神官" });
  assert.equal(helpBtn._clicked, 1);
  assert.equal(backBtn._clicked, 1);
  assert.equal(list._lis[1]._primaryBtn._clicked, 1);
});

test("enterSavedCharacter handles empty target name and fallback move aria-label", async () => {
  const list = makeSelectList([
    { name: "後備角色", hideBold: true, useMoveLabel: true },
  ]);
  const doc = makeDoc(() => ({
    querySelector: (sel) => (sel === 'ul[aria-label="角色列表"]' ? list : null),
    querySelectorAll: () => [],
  }));
  const fn = compileStandalone(doc);
  const emptyRes = await fn("   ");
  assert.equal(emptyRes.ok, false);
  const okRes = await fn("後備角色");
  assert.deepEqual(okRes, { ok: true, switched: true, name: "後備角色" });
  assert.equal(list._lis[0]._primaryBtn._clicked, 1);
});

test("enterSavedCharacter detects logged-out login screen and missing character for fast-path fallback", async () => {
  const loginDoc = makeDoc(() => ({
    querySelector: (sel) => (sel === 'input[type="password"]' ? makeEl({ tag: "input" }) : null),
    querySelectorAll: () => [],
  }));
  const loginRes = await compileStandalone(loginDoc)("騎士");
  assert.equal(loginRes.ok, false);
  assert.equal(loginRes.loggedOut, true);

  const otherList = makeSelectList([{ name: "別帳號角色" }]);
  const missDoc = makeDoc(() => ({
    querySelector: (sel) => (sel === 'ul[aria-label="角色列表"]' ? otherList : null),
    querySelectorAll: () => [],
  }));
  const missRes = await compileStandalone(missDoc)("騎士");
  assert.equal(missRes.ok, false);
  assert.equal(missRes.notFound, true);
});

test("Studio passes a complete selected snapshot through its gzip fragment only", async () => {
  const inventory = Array.from({length: 220}, (_, uid) => ({uid, itemId: 1201, cards: [4001]}));
  const snapshot = {character: {name: "騎士", id: 42}, inventory, equipment: {}, config: {}, boostMs: {str: 60000}, pet: {name: "波利"}};
  const calls = [];
  const context = {
    fetch: async url => {
      calls.push(url);
      return Response.json(url.startsWith("/api/tower/") ? {settings: {floor: 8}} :
        {snapshot: {...snapshot, privateField: "omit"}, account: "omit"});
    },
    AbortSignal, CompressionStream, Blob, Response, btoa,
  };
  const read = vm.runInNewContext(`(${extractFunction(sidepanelSrc, "readGameCharacterConfigInTab")})`, context);
  const data = await read("42", "騎士", true);
  assert.equal(data.ok, true, data.error);
  assert.match(data.studioHash, /^#gz=/);
  const json = require("node:zlib").gunzipSync(Buffer.from(data.studioHash.slice(4), "base64"));
  assert.deepEqual(JSON.parse(json), {...snapshot, towerSettings: {floor: 8}});
  assert.deepEqual(calls, ["/api/characters/42?deferCatchup=1", "/api/tower/settings/42"]);
  assert.equal((await read("42", "別人", true)).ok, false);
  assert.equal((await read("99", "騎士", true)).ok, false);
  context.fetch = async url => url.startsWith("/api/tower/") ? new Response(null, {status: 404}) : Response.json({snapshot});
  const fallback = await read("42", "騎士", true);
  assert.ok(fallback.studioHash && fallback.towerMissing);
  assert.equal((await read("42", "騎士")).studioHash, undefined);
});
