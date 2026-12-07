// Studio Endless Tower per-member config editor aligned with ro-idle.app in-game TowerSettingsPage

const ELEMENT_OPTIONS = [
  ["", "不限屬性"],
  ["fire", "火"], ["water", "水"], ["wind", "風"], ["earth", "地"],
  ["holy", "聖"], ["dark", "暗"], ["ghost", "念"], ["undead", "不死"],
  ["poison", "毒"], ["neutral", "無"],
];

const RACE_OPTIONS = [
  ["", "不限種族"],
  ["demon", "惡魔"], ["undead", "不死"], ["dragon", "龍族"], ["angel", "天使"],
  ["demihuman", "人形"], ["brute", "動物"], ["formless", "無形"],
  ["insect", "昆蟲"], ["fish", "魚貝"], ["plant", "植物"],
];

const SIZE_OPTIONS = [
  ["", "不限體型"],
  ["small", "小型"], ["medium", "中型"], ["large", "大型"],
];

const ORDER_OPTIONS = [
  ["arrival", "最先遇到的"],
  ["exp", "經驗多的"],
  ["loot", "掉寶好的"],
];

const MONSTER_ACTION_OPTIONS = [
  ["ignore", "不打這隻"],
  ["defend", "被打才還手"],
];

const MACRO_STEP_OPTIONS = [
  ["skill", "放技能"],
  ["item", "用道具"],
  ["equip", "換裝（UID）"],
  ["unequip", "卸下部位"],
  ["wait", "等待（秒）"],
  ["log", "在紀錄顯示"],
];

const UNEQUIP_SLOT_OPTIONS = [
  ["weapon", "武器"], ["shield", "盾牌"], ["ammo", "箭矢"],
  ["armor", "鎧甲"], ["garment", "披肩"], ["shoes", "鞋子"],
  ["headTop", "頭上"], ["headMid", "頭中"], ["headLow", "頭下"],
  ["accessory1", "飾品 1"], ["accessory2", "飾品 2"],
];

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) node.setAttribute(k, "");
    else node.setAttribute(k, String(v));
  }
  for (const child of Array.isArray(children) ? children : [children]) {
    if (child == null || child === false) continue;
    node.append(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return node;
}

/** Parse "5, 10, 76-99, 101" into [[5,5],[10,10],[76,99],[101,101]] */
export function parseFloorsText(text) {
  const raw = String(text ?? "").trim();
  if (!raw) return undefined;
  const out = [];
  for (const part of raw.split(/[,，、\s]+/).filter(Boolean)) {
    const m = /^(\d+)(?:\s*[-~～]\s*(\d+))?$/.exec(part);
    if (!m) continue;
    let a = Math.max(1, Math.min(101, Number(m[1])));
    let b = m[2] != null ? Math.max(1, Math.min(101, Number(m[2]))) : a;
    if (a > b) [a, b] = [b, a];
    if (!out.some(([x, y]) => x === a && y === b)) out.push([a, b]);
  }
  return out.length ? out.slice(0, 10) : undefined;
}

export function formatFloorsText(floors) {
  if (!Array.isArray(floors) || !floors.length) return "";
  return floors.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(", ");
}

function appendFloorRange(current, range) {
  const list = Array.isArray(current) ? current.map(r => [...r]) : [];
  if (!list.some(([x, y]) => x === range[0] && y === range[1])) {
    list.push([range[0], range[1]]);
  }
  return list.slice(0, 10);
}

function defaultEmptyTowerSettings(defaultLootItems = []) {
  return {
    skills: [],
    skillOnly: false,
    hpPotion: { enabled: true, belowPercent: 55, items: [547] },
    spPotion: { enabled: true, belowPercent: 20, items: [505] },
    buffPotion: { enabled: false, belowPercent: 0, items: [] },
    cureItems: [],
    recovery: { order: "itemFirst", hysteresis: 5 },
    sit: { enabled: false, hpBelow: 40, spBelow: 20, hpUntil: 90, spUntil: 90 },
    partyAssist: true,
    partySupport: true,
    equipRules: [],
    loot: defaultLootItems.length
      ? { auto: true, filter: { mode: "only", items: [...defaultLootItems] } }
      : { auto: true },
    targetFirst: [],
    bossFirst: true,
    targetOrder: "arrival",
    fountain: { hpBelow: 100, spBelow: 100 },
  };
}

function normalizeDraft(raw, defaultLootItems = []) {
  const base = defaultEmptyTowerSettings(defaultLootItems);
  const d = { ...base, ...structuredClone(raw || {}) };
  d.skills = Array.isArray(d.skills)
    ? d.skills.map(rawRule => {
        const r = { ...rawRule };
        if (r.target === "ally") r.target = "allies";
        else if (r.target === "both" || r.target === "enemy") delete r.target;
        if (r.percent === undefined) r.percent = r.use === "heal" ? 75 : (r.use === "attack" ? 10 : 0);
        if (r.cond && r.cond.cooldownSec !== undefined && r.cond.minIntervalSec === undefined) {
          r.cond = { ...r.cond, minIntervalSec: r.cond.cooldownSec };
          delete r.cond.cooldownSec;
        }
        return r;
      })
    : [];
  d.equipRules = Array.isArray(d.equipRules) ? d.equipRules : [];
  d.targetFirst = Array.isArray(d.targetFirst) ? d.targetFirst : [];
  d.cureItems = Array.isArray(d.cureItems) ? d.cureItems : [];
  d.hpPotion = { enabled: false, belowPercent: 55, items: [547], ...(d.hpPotion || {}) };
  d.spPotion = { enabled: false, belowPercent: 20, items: [505], ...(d.spPotion || {}) };
  d.buffPotion = { enabled: false, belowPercent: 0, items: [], ...(d.buffPotion || {}) };
  const sitRaw = d.sit || {};
  d.sit = {
    enabled: Boolean(sitRaw.enabled),
    hpBelow: sitRaw.hpBelow ?? 40,
    spBelow: sitRaw.spBelow ?? 20,
    hpUntil: sitRaw.hpUntil ?? sitRaw.hpTo ?? 90,
    spUntil: sitRaw.spUntil ?? sitRaw.spTo ?? 90,
    ...(sitRaw.cond ? { cond: structuredClone(sitRaw.cond) } : {}),
  };
  const recRaw = d.recovery || {};
  d.recovery = {
    order: recRaw.order === "skillFirst" ? "skillFirst" : "itemFirst",
    hysteresis: Number.isFinite(Number(recRaw.hysteresis)) ? Math.max(0, Math.min(50, Number(recRaw.hysteresis))) : 5,
  };
  d.fountain = { hpBelow: 100, spBelow: 100, ...(d.fountain || {}) };
  if (!d.loot || typeof d.loot !== "object") d.loot = base.loot;
  return d;
}

export function createTowerConfigEditor(ctx) {
  let activeMemberId = null;
  let draft = null;
  let savedSnapshotJson = "";
  let draftSupplies = null;
  let carryNotes = [];
  let inlineMsg = null;
  let showJsonImport = false;

  function learnedSkillsFor(snapshot) {
    const bInfo = ctx.getBuilderInfo();
    const learned = { ...(snapshot?.character?.skills ?? {}) };
    const copy = snapshot?.character?.plagiarized;
    if (copy?.skill && copy.lv > 0) {
      learned[copy.skill] = Math.max(learned[copy.skill] ?? 0, Math.min(copy.lv, learned.RG_PLAGIARISM ?? 0));
    }
    const meta = new Map();
    for (const j of bInfo?.jobs ?? []) {
      for (const s of j.skillTree ?? []) {
        if (!meta.has(s.id)) meta.set(s.id, { name: s.name, kind: s.kind, attack: s.attack });
      }
    }
    for (const s of bInfo?.copyableSkills ?? []) {
      if (!meta.has(s.id)) meta.set(s.id, { name: s.name, kind: "active", attack: s.attack });
    }
    const out = [];
    for (const [id, lv] of Object.entries(learned)) {
      if (lv <= 0) continue;
      const m = meta.get(id);
      if (m?.kind === "passive") continue;
      out.push({ id, name: m?.name || id, maxLv: lv, attack: Boolean(m?.attack) });
    }
    out.sort((a, b) => a.name.localeCompare(b.name, "zh-TW"));
    return out;
  }

  function guessSkillUse(skillId, learnedList) {
    if (["AL_HEAL", "PR_SANCTUARY", "ALL_RESURRECTION", "AM_POTIONPITCHER", "CR_SLIMPITCHER"].includes(skillId)) return "heal";
    const found = learnedList.find(s => s.id === skillId);
    return found?.attack ? "attack" : "buff";
  }

  function bagEquipChoices(snapshot) {
    const out = [];
    const seen = new Set();
    for (const st of snapshot?.inventory ?? []) {
      if (!st || seen.has(st.uid)) continue;
      if (st.qty === 1 && st.itemId >= 1100 && st.itemId < 30000) {
        seen.add(st.uid);
        const label = `${st.refine ? `+${st.refine} ` : ""}#${st.itemId}${st.cards?.length ? ` [${st.cards.length}卡]` : ""} (UID ${st.uid})`;
        out.push({ uid: st.uid, itemId: st.itemId, label });
      }
    }
    return out;
  }

  function buildMonsterLookup(towerInfo) {
    const map = new Map();
    for (const g of towerInfo?.monsterGroups ?? []) {
      for (const m of g.monsters ?? []) map.set(m.id, m);
    }
    return map;
  }

  function buildItemNameLookup(towerInfo) {
    const map = new Map();
    for (const list of [towerInfo?.hpPotions, towerInfo?.spPotions, towerInfo?.buffPotions, towerInfo?.cureItems, towerInfo?.arrows]) {
      for (const it of list ?? []) map.set(it.id, it.name);
    }
    for (const q of towerInfo?.quivers ?? []) {
      map.set(q.arrowId, q.arrowName);
      map.set(q.quiverId, q.quiverName);
    }
    return map;
  }

  function buildMonsterGroupSelect(towerInfo, { placeholder, excludeIds = [], onPick }) {
    const ex = new Set(excludeIds);
    const groups = towerInfo?.monsterGroups ?? [];
    const sel = el("select", {
      class: "tower-mini-select",
      onChange: e => {
        const id = Number(e.target.value);
        if (id > 0) {
          onPick(id);
          e.target.value = "";
        }
      },
    }, [
      el("option", { value: "" }, [placeholder]),
      ...groups.map(g => {
        const opts = g.monsters.filter(m => !ex.has(m.id));
        if (!opts.length) return null;
        return el("optgroup", { label: g.label }, opts.map(m =>
          el("option", { value: String(m.id) }, [`${m.name} Lv.${m.lv}${m.boss ? " ★" : ""}`]),
        ));
      }),
    ]);
    return sel;
  }

  function buildFloorQuickPicker(towerInfo, currentFloors, onUpdate) {
    const fOpts = towerInfo?.floorOptions;
    const input = el("input", {
      type: "text",
      class: "tower-floors-input",
      placeholder: "例 5, 76-99, 100",
      value: formatFloorsText(currentFloors),
      title: "在塔的第幾樓（可用逗號與區間，例：5, 10, 76-99, 101）",
      onChange: e => onUpdate(parseFloorsText(e.target.value)),
    });
    if (!fOpts) return el("span", { class: "tower-floor-picker" }, [input]);
    const quickSel = el("select", {
      class: "tower-mini-select tower-floor-quick",
      title: "快選樓層段或 Boss 樓層",
      onChange: e => {
        const val = e.target.value;
        e.target.value = "";
        if (!val) return;
        const [a, b] = val.split("-").map(Number);
        if (!Number.isFinite(a)) return;
        const next = appendFloorRange(parseFloorsText(input.value), [a, Number.isFinite(b) ? b : a]);
        input.value = formatFloorsText(next);
        onUpdate(next);
      },
    }, [
      el("option", { value: "" }, ["＋ 快選樓層…"]),
      el("optgroup", { label: "整段樓層" }, (fOpts.groups ?? []).map(g =>
        el("option", { value: `${g.range[0]}-${g.range[1]}` }, [g.label]),
      )),
      el("optgroup", { label: "Boss／MVP 樓層" }, (fOpts.bosses ?? []).map(b =>
        el("option", { value: `${b.floor}-${b.floor}` }, [b.label]),
      )),
    ]);
    return el("span", { class: "tower-floor-picker" }, [input, quickSel]);
  }

  /** Compact condition-block editor matching in-game TowerCond (for potions, sit, macros) */
  function buildCompactCondRow(label, condObj, onChange, towerInfo) {
    const c = condObj ? structuredClone(condObj) : {};
    const updateField = (k, v) => {
      if (v === undefined || v === "" || v === false || (Array.isArray(v) && !v.length)) delete c[k];
      else c[k] = v;
      onChange(Object.keys(c).length ? { ...c } : undefined);
    };
    return el("div", { class: "tower-cond-block" }, [
      el("div", { class: "tower-cond-title" }, [label]),
      el("div", { class: "tower-rule-conds" }, [
        el("label", { class: "tower-inline-field" }, [
          "在塔的樓層",
          buildFloorQuickPicker(towerInfo, c.towerFloors, v => updateField("towerFloors", v)),
        ]),
        el("label", { class: "check-chip" }, [
          el("input", {
            type: "checkbox", checked: c.boss === true,
            onChange: e => updateField("boss", e.target.checked ? true : undefined),
          }),
          "對象是 Boss",
        ]),
        el("label", { class: "check-chip" }, [
          el("input", {
            type: "checkbox", checked: c.allyDead === true,
            onChange: e => updateField("allyDead", e.target.checked ? true : undefined),
          }),
          "有隊友倒下",
        ]),
        el("label", { class: "tower-inline-field" }, [
          "自己HP<",
          el("input", {
            type: "number", min: "1", max: "100", class: "tower-xs-num", placeholder: "—",
            value: c.hpBelow != null ? String(c.hpBelow) : "",
            onChange: e => updateField("hpBelow", e.target.value ? Number(e.target.value) : undefined),
          }),
          "%",
        ]),
        el("label", { class: "tower-inline-field" }, [
          "自己SP<",
          el("input", {
            type: "number", min: "1", max: "100", class: "tower-xs-num", placeholder: "—",
            value: c.spBelow != null ? String(c.spBelow) : "",
            onChange: e => updateField("spBelow", e.target.value ? Number(e.target.value) : undefined),
          }),
          "%",
        ]),
        el("label", { class: "tower-inline-field" }, [
          "被圍攻≥",
          el("input", {
            type: "number", min: "1", max: "20", class: "tower-xs-num", placeholder: "—",
            value: c.minEnemies != null ? String(c.minEnemies) : "",
            onChange: e => updateField("minEnemies", e.target.value ? Number(e.target.value) : undefined),
          }),
          "隻",
        ]),
        Object.keys(c).length
          ? el("button", {
              class: "btn btn-sm btn-ghost", type: "button",
              onClick: () => { onChange(undefined); render(); },
            }, ["清除條件"])
          : null,
      ]),
    ]);
  }

  function close() {
    activeMemberId = null;
    draft = null;
    draftSupplies = null;
    carryNotes = [];
    inlineMsg = null;
    showJsonImport = false;
    const host = ctx.$("tower-config-editor");
    if (host) {
      host.hidden = true;
      host.replaceChildren();
    }
  }

  async function open(member) {
    activeMemberId = member.id;
    carryNotes = [];
    inlineMsg = null;
    showJsonImport = false;
    draftSupplies = structuredClone(member.supplies || {});
    const defaultLoot = ctx.getTowerInfo()?.defaultLootItems || [];
    if (member.towerSettings) {
      draft = normalizeDraft(member.towerSettings, defaultLoot);
    } else {
      try {
        const suggested = await ctx.suggestSettings(member.snapshot);
        draft = normalizeDraft(suggested, defaultLoot);
      } catch {
        draft = defaultEmptyTowerSettings(defaultLoot);
      }
    }
    savedSnapshotJson = JSON.stringify(draft);
    render();
    ctx.$("tower-config-editor")?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
  }

  function currentLootMode(loot, defaultLootItems) {
    if (!loot?.auto) return "off";
    if (!loot.filter) return "all";
    if (loot.filter.mode === "only") {
      if (!loot.filter.items?.length) return "rare";
      if (defaultLootItems.length && loot.filter.items.length === defaultLootItems.length) return "default";
      return "default";
    }
    return "idle";
  }

  function render() {
    const host = ctx.$("tower-config-editor");
    if (!host) return;
    const member = activeMemberId ? ctx.getMember(activeMemberId) : null;
    if (!member || !draft) {
      host.hidden = true;
      host.replaceChildren();
      return;
    }
    host.hidden = false;

    const towerInfo = ctx.getTowerInfo() || {};
    const defaultLootItems = towerInfo.defaultLootItems || [];
    const monsterMap = buildMonsterLookup(towerInfo);
    const itemNames = buildItemNameLookup(towerInfo);
    const itemLabel = id => itemNames.get(id) || `#${id}`;
    const learned = learnedSkillsFor(member.snapshot);
    const bagEquips = bagEquipChoices(member.snapshot);
    const heldItemIds = new Set((member.snapshot?.inventory ?? []).map(s => s.itemId));
    const teammates = ctx.getParty().filter(m => m.id !== member.id).map(m => m.name);
    const hpPots = towerInfo.hpPotions || [{ id: 547, name: "白色纖細藥水" }, { id: 504, name: "白色藥水" }, { id: 607, name: "天地樹果實" }];
    const spPots = towerInfo.spPotions || [{ id: 505, name: "藍色藥水" }, { id: 526, name: "蜂王乳" }, { id: 607, name: "天地樹果實" }];
    const buffPots = towerInfo.buffPotions || [
      { id: 645, name: "集中藥水" }, { id: 656, name: "覺醒藥水" }, { id: 657, name: "菠色克藥水" },
      { id: 12118, name: "火抵抗藥" }, { id: 12119, name: "水抵抗藥" }, { id: 12120, name: "地抵抗藥" }, { id: 12121, name: "風抵抗藥" },
    ];
    const cureList = towerInfo.cureItems || [{ id: 506, name: "綠色藥水" }, { id: 525, name: "萬能藥" }];
    const arrowList = towerInfo.arrows || [
      { id: 1751, name: "銀箭矢" }, { id: 1752, name: "火箭矢" }, { id: 1754, name: "水靈箭矢" },
      { id: 1755, name: "風靈箭矢" }, { id: 1756, name: "地靈箭矢" }, { id: 1757, name: "無形箭矢" },
      { id: 1765, name: "神之金屬箭矢" }, { id: 1767, name: "影子箭矢" }, { id: 1750, name: "箭矢" },
    ];
    const quiverList = towerInfo.quivers || [];

    const hasSaved = Boolean(member.towerSettings);
    const isDirty = JSON.stringify(draft) !== savedSnapshotJson;

    // ─── Top Card: 塔的設定：<角色名> (matches TowerSettingsPage header) ───
    const jsonImportBox = showJsonImport
      ? el("div", { class: "tower-json-import-box" }, [
          el("textarea", {
            id: "tower-cfg-json-input",
            rows: "4",
            placeholder: "貼上從遊戲匯出或複製的塔設定 JSON（TowerMemberSettings 格式）…",
          }),
          el("div", { class: "btn-row" }, [
            el("button", {
              class: "btn btn-sm btn-primary", type: "button",
              onClick: () => {
                const raw = host.querySelector("#tower-cfg-json-input")?.value?.trim();
                if (!raw) return;
                try {
                  const parsed = JSON.parse(raw);
                  const obj = parsed?.settings && typeof parsed.settings === "object" ? parsed.settings : parsed;
                  draft = normalizeDraft(obj, defaultLootItems);
                  showJsonImport = false;
                  inlineMsg = { ok: true, text: "已匯入 JSON（尚未儲存，請確認後點「儲存」）。" };
                  render();
                } catch (err) {
                  inlineMsg = { ok: false, text: `JSON 格式錯誤：${err.message}` };
                  render();
                }
              },
            }, ["載入 JSON"]),
            el("button", {
              class: "btn btn-sm btn-ghost", type: "button",
              onClick: () => { showJsonImport = false; render(); },
            }, ["取消"]),
          ]),
        ])
      : null;

    const carryNotesBox = carryNotes.length
      ? el("div", { class: "tower-carry-notes", role: "note" }, [
          el("strong", {}, ["這些沒有帶過來（或帶過來了但塔裡不會用）："]),
          el("ul", {}, carryNotes.map(n => el("li", {}, [n]))),
          el("button", {
            class: "btn btn-sm btn-ghost", type: "button",
            onClick: () => { carryNotes = []; render(); },
          }, ["知道了"]),
        ])
      : null;

    const header = el("div", { class: "tower-cfg-top" }, [
      el("div", { class: "panel-head tower-cfg-head" }, [
        el("div", {}, [
          el("h2", {}, [`塔的設定：${member.name}`]),
          el("p", { class: "hint" }, [
            `職業：${ctx.getJobName(member.snapshot.character.job)} Lv.${member.snapshot.character.baseLv}/${member.snapshot.character.jobLv} · 和掛機設定分開；${hasSaved ? "這是你存過的塔設定。" : "還沒存過，下面是系統帶出的預設。"}`,
          ]),
        ]),
        el("div", { class: "btn-row" }, [
          el("button", {
            class: "btn btn-sm btn-outline", type: "button",
            onClick: async () => {
              try {
                const copied = await ctx.copyFromIdle(member.snapshot);
                draft = normalizeDraft(copied.settings, defaultLootItems);
                carryNotes = Array.isArray(copied.notes) ? copied.notes : [];
                inlineMsg = { ok: true, text: "已從掛機設定複製（還沒儲存）。" };
                render();
              } catch (err) {
                inlineMsg = { ok: false, text: err.message || String(err) };
                render();
              }
            },
          }, ["從掛機設定複製"]),
          el("button", {
            class: "btn btn-sm btn-outline", type: "button",
            onClick: async () => {
              try {
                const sug = await ctx.suggestSettings(member.snapshot);
                draft = normalizeDraft({ ...sug, equipRules: draft.equipRules || [] }, defaultLootItems);
                carryNotes = [];
                inlineMsg = { ok: true, text: "已依職業技能產生建議規則（還沒儲存）。" };
                render();
              } catch (err) {
                inlineMsg = { ok: false, text: err.message || String(err) };
                render();
              }
            },
          }, ["自動產生建議規則"]),
          el("button", {
            class: "btn btn-sm btn-outline", type: "button",
            onClick: () => { showJsonImport = !showJsonImport; render(); },
          }, ["匯入 JSON"]),
          el("button", {
            class: "btn btn-sm btn-outline", type: "button",
            onClick: async () => {
              try {
                await navigator.clipboard.writeText(JSON.stringify(draft, null, 2));
                inlineMsg = { ok: true, text: `已複製「${member.name}」的塔設定 JSON（與遊戲格式相容）。` };
                render();
              } catch {
                inlineMsg = { ok: false, text: "無法自動複製到剪貼簿。" };
                render();
              }
            },
          }, ["複製 JSON"]),
          el("button", {
            class: "btn btn-sm btn-primary", type: "button",
            onClick: () => {
              ctx.saveMemberTowerSettings(member.id, structuredClone(draft), structuredClone(draftSupplies));
              savedSnapshotJson = JSON.stringify(draft);
              inlineMsg = { ok: true, text: "已儲存，下次模擬即套用。" };
              close();
            },
          }, ["儲存"]),
          isDirty
            ? el("button", {
                class: "btn btn-sm btn-ghost", type: "button",
                onClick: () => {
                  draft = normalizeDraft(JSON.parse(savedSnapshotJson), defaultLootItems);
                  inlineMsg = { ok: true, text: "已放棄修改。" };
                  render();
                },
              }, ["放棄修改"])
            : null,
          el("button", { class: "btn btn-sm btn-ghost", type: "button", onClick: close }, ["關閉"]),
        ]),
      ]),
      inlineMsg ? el("div", { class: `tower-cfg-msg ${inlineMsg.ok ? "is-ok" : "is-err"}`, role: "status" }, [inlineMsg.text]) : null,
      carryNotesBox,
      jsonImportBox,
      el("p", { class: "hint" }, ["塔裡沒有掛機地圖、選怪過濾、逃生、回城補給：不能用蒼蠅翅膀和瞬間移動，箭矢與藥水不會補貨。"]),
    ]);

    // ─── Section 1: 打怪順序與撤退 (matches TowerSettingsPage Group 2) ───
    const targetOrderSection = el("section", { class: "tower-cfg-card" }, [
      el("h3", {}, ["打怪順序與撤退"]),
      el("label", { class: "check-chip" }, [
        el("input", {
          type: "checkbox", checked: draft.bossFirst !== false,
          onChange: e => { draft.bossFirst = e.target.checked; draftSupplies.bossFirst = e.target.checked; },
        }),
        "每層的 Boss、MVP 先打（預設；不先打的話，會召喚的 Boss 讓全隊一直打手下）",
      ]),
      el("div", { class: "tower-cfg-subrow" }, [
        el("label", { class: "tower-inline-field" }, [
          "其他的先打",
          el("select", {
            class: "tower-mini-select",
            onChange: e => { draft.targetOrder = e.target.value; },
          }, ORDER_OPTIONS.map(([v, label]) =>
            el("option", { value: v, selected: (draft.targetOrder || "arrival") === v }, [label]),
          )),
        ]),
      ]),
      el("div", { class: "tower-cfg-subrow" }, [
        el("span", { class: "hint" }, ["最先打："]),
        ...(draft.targetFirst || []).map(id => {
          const m = monsterMap.get(id);
          return el("span", { class: "tower-tag-chip" }, [
            m ? `${m.name} Lv.${m.lv}` : `#${id}`,
            el("button", {
              type: "button", class: "tower-tag-x",
              onClick: () => { draft.targetFirst = draft.targetFirst.filter(x => x !== id); render(); },
            }, ["×"]),
          ]);
        }),
        buildMonsterGroupSelect(towerInfo, {
          placeholder: "＋ 最先打…",
          excludeIds: draft.targetFirst || [],
          onPick: id => { draft.targetFirst = [...(draft.targetFirst || []), id]; render(); },
        }),
      ]),
      el("p", { class: "hint" }, ["「最先打」可依樓層分組加入塔裡的怪物；撤退（打完第幾層、至少幾人存活）為整隊設定，在上方模擬設定區調整。"]),
    ]);

    // ─── Section 2: 怪物控制（不打這隻、被打才還手） (matches TowerMonsterControl) ───
    const monRules = Array.isArray(draft.monsters) ? draft.monsters : [];
    const setMonRules = next => {
      if (next.length) draft.monsters = next;
      else delete draft.monsters;
      render();
    };
    const monsterControlSection = el("section", { class: "tower-cfg-card" }, [
      el("h3", {}, [`怪物控制（不打這隻、被打才還手）${monRules.length ? `（${monRules.length} 條）` : ""}`]),
      monRules.length
        ? el("div", { class: "tower-rule-list" }, monRules.map(r => {
            const m = monsterMap.get(r.monsterId);
            const flText = m?.floors?.length ? `第 ${m.floors.join("、")} 樓` : "";
            return el("div", { class: "tower-rule-row" }, [
              el("div", { class: "tower-rule-main" }, [
                el("strong", {}, [m ? `${m.name} Lv.${m.lv}` : `#${r.monsterId}`]),
                el("select", {
                  class: "tower-mini-select",
                  onChange: e => setMonRules(monRules.map(x => (x.monsterId === r.monsterId ? { ...x, action: e.target.value } : x))),
                }, MONSTER_ACTION_OPTIONS.map(([v, label]) =>
                  el("option", { value: v, selected: r.action === v }, [label]),
                )),
                el("button", {
                  class: "btn btn-sm btn-danger-ghost", type: "button",
                  onClick: () => setMonRules(monRules.filter(x => x.monsterId !== r.monsterId)),
                }, ["✕"]),
              ]),
              flText
                ? el("p", { class: "hint tower-warn-text" }, [`${flText}要打倒牠才能上樓：隊友會打就沒事，全隊都不打那一層會卡住。`])
                : null,
            ]);
          }))
        : null,
      el("div", { class: "tower-cfg-subrow" }, [
        buildMonsterGroupSelect(towerInfo, {
          placeholder: "＋ 加入怪物（先設成不打這隻，可再改）…",
          excludeIds: monRules.map(r => r.monsterId),
          onPick: id => setMonRules([...monRules, { monsterId: id, action: "ignore" }]),
        }),
      ]),
      el("p", { class: "hint" }, ["「不打這隻」：不去找牠、被打也不還手、不幫隊友打。「被打才還手」：不主動找牠，牠打你才還手。"]),
    ]);

    // ─── Section 3: 撿東西 (matches TowerSettingsPage Group 4) ───
    const lMode = currentLootMode(draft.loot, defaultLootItems);
    const setLootMode = mode => {
      if (mode === "off") draft.loot = { auto: false };
      else if (mode === "all") draft.loot = { auto: true };
      else if (mode === "rare") draft.loot = { auto: true, filter: { mode: "only", items: [] } };
      else if (mode === "default") draft.loot = { auto: true, filter: { mode: "only", items: [...defaultLootItems] } };
      else if (mode === "idle") {
        const idleFilter = member.snapshot?.config?.lootFilter;
        draft.loot = { auto: true, ...(idleFilter ? { filter: structuredClone(idleFilter) } : {}) };
      }
      render();
    };
    const lootRadio = (val, label) => el("label", { class: "check-chip" }, [
      el("input", { type: "radio", name: `tower-loot-${member.id}`, checked: lMode === val, onChange: () => setLootMode(val) }),
      label,
    ]);
    const lootSection = el("section", { class: "tower-cfg-card" }, [
      el("h3", {}, ["撿東西"]),
      el("div", { class: "tower-radio-col" }, [
        lootRadio("default", "卡片、稀有掉落與只在塔裡拿得到的道具（塔的預設）"),
        lootRadio("rare", "只撿卡片與稀有掉落"),
        lootRadio("idle", "照掛機設定的撿取清單"),
        lootRadio("all", "全部都撿"),
        lootRadio("off", "不撿"),
      ]),
      el("p", { class: "hint" }, ["塔裡不能回城賣，背包到 90% 負重就不能攻擊（照原版）；模擬器戰鬥時會略過地面撿物動畫，此設定完整保留供匯出回遊戲使用。"]),
    ]);

    // ─── Section 4: 換裝規則（換武器、盾牌、箭矢、其他裝備） (matches TowerEquipGroup) ───
    const equipRows = draft.equipRules.map((rule, idx) => {
      const cond = rule.cond || {};
      const setCond = (k, v) => {
        rule.cond = { ...(rule.cond || {}) };
        if (v === undefined || v === "" || v === false || (Array.isArray(v) && !v.length)) delete rule.cond[k];
        else rule.cond[k] = v;
        if (!Object.keys(rule.cond).length) delete rule.cond;
      };
      const elemSel = el("select", {
        class: "tower-mini-select",
        onChange: e => {
          if (e.target.value) rule.elements = [e.target.value];
          else delete rule.elements;
        },
      }, ELEMENT_OPTIONS.map(([v, label]) =>
        el("option", { value: v, selected: (rule.elements?.[0] || "") === v }, [label]),
      ));
      const raceSel = el("select", {
        class: "tower-mini-select",
        onChange: e => {
          if (e.target.value) rule.races = [e.target.value];
          else delete rule.races;
        },
      }, RACE_OPTIONS.map(([v, label]) =>
        el("option", { value: v, selected: (rule.races?.[0] || "") === v }, [label]),
      ));
      const sizeSel = el("select", {
        class: "tower-mini-select",
        onChange: e => {
          if (e.target.value) rule.sizes = [e.target.value];
          else delete rule.sizes;
        },
      }, SIZE_OPTIONS.map(([v, label]) =>
        el("option", { value: v, selected: (rule.sizes?.[0] || "") === v }, [label]),
      ));
      const arrowSel = el("select", {
        class: "tower-mini-select",
        onChange: e => {
          const id = Number(e.target.value);
          if (id > 0) rule.ammoId = id;
          else { delete rule.ammoId; delete rule.ammo; }
        },
      }, [
        el("option", { value: "", selected: !rule.ammoId }, ["不換箭矢"]),
        ...arrowList.map(a => el("option", { value: String(a.id), selected: rule.ammoId === a.id }, [a.name])),
      ]);
      const bagSelect = (prop, placeholder) => el("select", {
        class: "tower-mini-select",
        onChange: e => {
          const uid = Number(e.target.value);
          if (uid > 0) {
            rule[prop] = uid;
            if (prop === "weapon") delete rule.weaponItem;
            if (prop === "shield") delete rule.shieldItem;
          } else {
            delete rule[prop];
          }
        },
      }, [
        el("option", { value: "", selected: !rule[prop] }, [placeholder]),
        ...bagEquips.map(b => el("option", { value: String(b.uid), selected: rule[prop] === b.uid }, [b.label])),
      ]);

      return el("div", { class: `tower-rule-row${rule.enabled === false ? " is-disabled" : ""}` }, [
        el("div", { class: "tower-rule-main" }, [
          el("span", { class: "tower-rule-idx" }, [`#${idx + 1}`]),
          el("input", {
            type: "checkbox", checked: rule.enabled !== false, title: "啟用此換裝規則",
            onChange: e => { rule.enabled = e.target.checked; render(); },
          }),
          el("label", { class: "check-chip" }, [
            el("input", {
              type: "checkbox", checked: Boolean(rule.whileSitting),
              onChange: e => { if (e.target.checked) rule.whileSitting = true; else delete rule.whileSitting; render(); },
            }),
            "坐下時換裝",
          ]),
          el("label", { class: "tower-inline-field" }, [
            "樓層",
            buildFloorQuickPicker(towerInfo, cond.towerFloors, v => setCond("towerFloors", v)),
          ]),
          el("label", { class: "check-chip" }, [
            el("input", {
              type: "checkbox", checked: cond.boss === true,
              onChange: e => setCond("boss", e.target.checked ? true : undefined),
            }),
            "只對Boss",
          ]),
          elemSel,
          raceSel,
          sizeSel,
          el("div", { class: "tower-rule-ops" }, [
            el("button", {
              class: "btn btn-sm btn-ghost", type: "button", disabled: idx === 0,
              onClick: () => { [draft.equipRules[idx - 1], draft.equipRules[idx]] = [draft.equipRules[idx], draft.equipRules[idx - 1]]; render(); },
            }, ["↑"]),
            el("button", {
              class: "btn btn-sm btn-ghost", type: "button", disabled: idx === draft.equipRules.length - 1,
              onClick: () => { [draft.equipRules[idx + 1], draft.equipRules[idx]] = [draft.equipRules[idx], draft.equipRules[idx + 1]]; render(); },
            }, ["↓"]),
            el("button", {
              class: "btn btn-sm btn-danger-ghost", type: "button",
              onClick: () => { draft.equipRules.splice(idx, 1); render(); },
            }, ["✕"]),
          ]),
        ]),
        el("div", { class: "tower-rule-conds" }, [
          el("span", { class: "hint" }, ["指定怪："]),
          ...(rule.monsters || []).map(mid => {
            const m = monsterMap.get(mid);
            return el("span", { class: "tower-tag-chip" }, [
              m ? m.name : `#${mid}`,
              el("button", {
                type: "button", class: "tower-tag-x",
                onClick: () => {
                  rule.monsters = rule.monsters.filter(x => x !== mid);
                  if (!rule.monsters.length) delete rule.monsters;
                  render();
                },
              }, ["×"]),
            ]);
          }),
          buildMonsterGroupSelect(towerInfo, {
            placeholder: "＋ 限定怪物…",
            excludeIds: rule.monsters || [],
            onPick: mid => { rule.monsters = [...(rule.monsters || []), mid]; render(); },
          }),
          el("label", { class: "tower-inline-field" }, ["換箭矢", arrowSel]),
          bagEquips.length ? el("label", { class: "tower-inline-field" }, ["武器", bagSelect("weapon", "不換武器")]) : null,
          bagEquips.length ? el("label", { class: "tower-inline-field" }, ["盾牌", bagSelect("shield", "不換盾牌")]) : null,
          el("label", { class: "tower-inline-field" }, [
            "或指定武器ID",
            el("input", {
              type: "number", min: "0", class: "tower-id-input", placeholder: "例 1720",
              value: rule.weaponItem?.itemId ? String(rule.weaponItem.itemId) : "",
              onChange: e => {
                const id = Number(e.target.value);
                if (id > 0) {
                  rule.weaponItem = { itemId: id, refine: rule.weaponItem?.refine ?? 7 };
                  delete rule.weapon;
                } else delete rule.weaponItem;
              },
            }),
          ]),
          el("label", { class: "tower-inline-field" }, [
            "+",
            el("input", {
              type: "number", min: "0", max: "10", class: "tower-xs-num",
              value: String(rule.weaponItem?.refine ?? 7),
              onChange: e => {
                if (rule.weaponItem) rule.weaponItem.refine = Math.max(0, Math.min(10, Number(e.target.value) || 0));
              },
            }),
          ]),
        ]),
      ]);
    });

    const addQuickArrowRule = (elements, ammoId) => {
      draft.equipRules.push({ enabled: true, elements, ammoId });
      render();
    };
    const equipSection = el("details", { class: "tower-cfg-details", open: draft.equipRules.length > 0 }, [
      el("summary", { class: "tower-cfg-summary" }, [`換裝規則（換武器、盾牌、箭矢、其他裝備）${draft.equipRules.length ? `（${draft.equipRules.length} 條）` : ""}`]),
      el("div", { class: "tower-cfg-details-body" }, [
        el("div", { class: "btn-row" }, [
          el("button", { class: "btn btn-sm btn-outline", type: "button", onClick: () => { draft.equipRules.push({ enabled: true }); render(); } }, ["＋ 新增換裝規則"]),
          el("button", { class: "btn btn-sm btn-ghost", type: "button", onClick: () => addQuickArrowRule(["fire"], 1754) }, ["＋ 火屬換水箭"]),
          el("button", { class: "btn btn-sm btn-ghost", type: "button", onClick: () => addQuickArrowRule(["wind"], 1756) }, ["＋ 風屬換地箭"]),
          el("button", { class: "btn btn-sm btn-ghost", type: "button", onClick: () => addQuickArrowRule(["dark", "undead", "ghost"], 1751) }, ["＋ 暗/不死/念換銀箭"]),
          el("button", { class: "btn btn-sm btn-ghost", type: "button", onClick: () => { draft.equipRules.push({ enabled: true, ammoId: 1750 }); render(); } }, ["＋ 預設換回一般箭矢"]),
        ]),
        equipRows.length
          ? el("div", { class: "tower-rule-list" }, equipRows)
          : el("p", { class: "hint" }, ["尚無換裝規則。怪物清單為塔裡會出現的怪（照樓層分組），屬性、種族、體型條件和掛機相同。"]),
      ]),
    ]);

    // ─── Section 5: 藥水、坐下、泉水 (matches TowerSettingsPage PotionGroup + TowerRecoverMore) ───
    const namesText = items => (items?.length ? items.map(itemLabel).join("、") : "（沒有）");
    const hasCondOnPotions = Boolean(draft.hpPotion.cond || draft.spPotion.cond || draft.buffPotion.cond || draft.sit.cond);
    const potionSection = el("section", { class: "tower-cfg-card" }, [
      el("h3", {}, ["藥水、坐下、泉水"]),
      el("div", { class: "tower-potion-lines" }, [
        el("div", { class: "tower-potion-row" }, [
          el("label", { class: "check-chip" }, [
            el("input", {
              type: "checkbox", checked: Boolean(draft.hpPotion.enabled),
              onChange: e => { draft.hpPotion.enabled = e.target.checked; },
            }),
            "HP 低於",
          ]),
          el("input", {
            type: "number", min: "1", max: "99", class: "tower-xs-num",
            value: String(draft.hpPotion.belowPercent ?? 55),
            onChange: e => {
              const v = Math.max(1, Math.min(99, Number(e.target.value) || 55));
              draft.hpPotion.belowPercent = v;
              draftSupplies.hpBelow = v;
            },
          }),
          el("span", {}, [`% 喝：${namesText(draft.hpPotion.items)}`]),
          el("label", { class: "tower-inline-field tower-sim-qty" }, [
            "（模擬補帶",
            el("input", {
              type: "number", min: "0", max: "2000", class: "tower-xs-num",
              value: String(draftSupplies.hpPotionQty ?? 50),
              onChange: e => { draftSupplies.hpPotionQty = Math.max(0, Number(e.target.value) || 0); },
            }),
            "瓶）",
          ]),
        ]),
        el("div", { class: "tower-potion-row" }, [
          el("label", { class: "check-chip" }, [
            el("input", {
              type: "checkbox", checked: Boolean(draft.spPotion.enabled),
              onChange: e => { draft.spPotion.enabled = e.target.checked; },
            }),
            "SP 低於",
          ]),
          el("input", {
            type: "number", min: "1", max: "99", class: "tower-xs-num",
            value: String(draft.spPotion.belowPercent ?? 20),
            onChange: e => {
              const v = Math.max(1, Math.min(99, Number(e.target.value) || 20));
              draft.spPotion.belowPercent = v;
              draftSupplies.spBelow = v;
            },
          }),
          el("span", {}, [`% 喝：${namesText(draft.spPotion.items)}`]),
          el("label", { class: "tower-inline-field tower-sim-qty" }, [
            "（模擬補帶",
            el("input", {
              type: "number", min: "0", max: "2000", class: "tower-xs-num",
              value: String(draftSupplies.spPotionQty ?? 25),
              onChange: e => { draftSupplies.spPotionQty = Math.max(0, Number(e.target.value) || 0); },
            }),
            "瓶）",
          ]),
        ]),
        el("div", { class: "tower-potion-row" }, [
          el("label", { class: "check-chip" }, [
            el("input", {
              type: "checkbox", checked: Boolean(draft.buffPotion.enabled),
              onChange: e => { draft.buffPotion.enabled = e.target.checked; },
            }),
            `增益藥水效果不在身上時就喝：${namesText(draft.buffPotion.items)}`,
          ]),
        ]),
        el("div", { class: "tower-potion-row" }, [
          el("label", { class: "check-chip" }, [
            el("input", {
              type: "checkbox", checked: Boolean(draft.sit.enabled),
              onChange: e => { draft.sit.enabled = e.target.checked; },
            }),
            "無怪時 HP <",
          ]),
          el("input", {
            type: "number", min: "0", max: "99", class: "tower-xs-num",
            value: String(draft.sit.hpBelow ?? 40),
            onChange: e => { draft.sit.hpBelow = Math.max(0, Math.min(99, Number(e.target.value) || 0)); },
          }),
          el("span", {}, ["% 或 SP <"]),
          el("input", {
            type: "number", min: "0", max: "99", class: "tower-xs-num",
            value: String(draft.sit.spBelow ?? 20),
            onChange: e => { draft.sit.spBelow = Math.max(0, Math.min(99, Number(e.target.value) || 0)); },
          }),
          el("span", {}, ["% 坐下，回到 HP"]),
          el("input", {
            type: "number", min: "1", max: "100", class: "tower-xs-num",
            value: String(draft.sit.hpUntil ?? 90),
            onChange: e => { draft.sit.hpUntil = Math.max(1, Math.min(100, Number(e.target.value) || 90)); },
          }),
          el("span", {}, ["%／SP"]),
          el("input", {
            type: "number", min: "0", max: "100", class: "tower-xs-num",
            value: String(draft.sit.spUntil ?? 90),
            onChange: e => { draft.sit.spUntil = Math.max(0, Math.min(100, Number(e.target.value) || 90)); },
          }),
          el("span", {}, ["% 站起"]),
        ]),
        el("div", { class: "tower-potion-row" }, [
          el("span", {}, ["101 樓泉水：HP <"]),
          el("input", {
            type: "number", min: "0", max: "100", class: "tower-xs-num",
            value: String(draft.fountain.hpBelow ?? 100),
            onChange: e => { draft.fountain.hpBelow = Math.max(0, Math.min(100, Number(e.target.value) || 0)); },
          }),
          el("span", {}, ["% 或 SP <"]),
          el("input", {
            type: "number", min: "0", max: "100", class: "tower-xs-num",
            value: String(draft.fountain.spBelow ?? 100),
            onChange: e => { draft.fountain.spBelow = Math.max(0, Math.min(100, Number(e.target.value) || 0)); },
          }),
          el("span", {}, ["% 就喝（100 = 一定喝）"]),
        ]),
        el("details", { class: "tower-cfg-subdetails", open: hasCondOnPotions }, [
          el("summary", {}, ["喝藥水、坐下的條件（例如只在第 85 樓、隊友倒下時才喝）"]),
          el("div", { class: "tower-cfg-details-body" }, [
            buildCompactCondRow("喝 HP 藥水", draft.hpPotion.cond, c => { draft.hpPotion.cond = c; }, towerInfo),
            buildCompactCondRow("喝 SP 藥水", draft.spPotion.cond, c => { draft.spPotion.cond = c; }, towerInfo),
            buildCompactCondRow("用增益藥水", draft.buffPotion.cond, c => { draft.buffPotion.cond = c; }, towerInfo),
            buildCompactCondRow("坐下", draft.sit.cond, c => { draft.sit.cond = c; }, towerInfo),
          ]),
        ]),
      ]),
    ]);

    // ─── Section 6: 藥水清單與回復 (matches TowerSupplyGroup) ───
    const renderOrderedItemList = (label, key, catalogList, onSyncSupply) => {
      const list = draft[key].items || [];
      const avail = catalogList.filter(p => !list.includes(p.id));
      return el("div", { class: "tower-cfg-subrow" }, [
        el("span", { class: "tower-list-label" }, [`${label}（依序）：`]),
        ...list.map(id => el("button", {
          type: "button", class: "btn btn-sm btn-outline",
          onClick: () => {
            draft[key].items = list.filter(x => x !== id);
            onSyncSupply?.(draft[key].items);
            render();
          },
        }, [`${itemLabel(id)} ✕`])),
        !list.length ? el("span", { class: "hint" }, ["（沒有）"]) : null,
        avail.length
          ? el("select", {
              class: "tower-mini-select",
              onChange: e => {
                const id = Number(e.target.value);
                if (!id) return;
                draft[key].items = [...list, id];
                if (key === "buffPotion") draft[key].enabled = true;
                onSyncSupply?.(draft[key].items);
                render();
              },
            }, [
              el("option", { value: "" }, [`＋ 加入${label}…`]),
              ...avail.map(p => el("option", { value: String(p.id) }, [
                `${p.name}${heldItemIds.has(p.id) ? "（身上有）" : ""}`,
              ])),
            ])
          : null,
      ]);
    };

    const hasAutoBerserkSkill = (member.snapshot?.character?.skills?.SM_AUTOBERSERK ?? 0) > 0 || draft.autoBerserk !== undefined;
    const supplySection = el("section", { class: "tower-cfg-card" }, [
      el("h3", {}, ["藥水清單與回復"]),
      renderOrderedItemList("HP 藥水", "hpPotion", hpPots, items => { if (items[0]) draftSupplies.hpPotionId = items[0]; }),
      renderOrderedItemList("SP 藥水", "spPotion", spPots, items => { if (items[0]) draftSupplies.spPotionId = items[0]; }),
      renderOrderedItemList("增益藥水", "buffPotion", buffPots),
      el("div", { class: "tower-cfg-subrow" }, [
        el("span", {}, ["先用"]),
        el("select", {
          class: "tower-mini-select",
          onChange: e => { draft.recovery.order = e.target.value; },
        }, [
          el("option", { value: "itemFirst", selected: draft.recovery.order !== "skillFirst" }, ["藥水"]),
          el("option", { value: "skillFirst", selected: draft.recovery.order === "skillFirst" }, ["回復技能"]),
        ]),
        el("span", {}, ["；喝過後要回升"]),
        el("input", {
          type: "number", min: "0", max: "50", class: "tower-xs-num",
          value: String(draft.recovery.hysteresis ?? 5),
          onChange: e => { draft.recovery.hysteresis = Math.max(0, Math.min(50, Number(e.target.value) || 0)); },
        }),
        el("span", {}, ["個百分點才算重來（重新啟用差值）"]),
      ]),
      hasAutoBerserkSkill
        ? el("label", { class: "check-chip" }, [
            el("input", {
              type: "checkbox", checked: draft.autoBerserk !== false,
              onChange: e => { draft.autoBerserk = e.target.checked; },
            }),
            "狂暴狀態：HP 25% 以下自動進入（關閉＝不使用）",
          ])
        : null,
    ]);

    // ─── Section 7: 箭矢筒（箭矢少了就打開） (matches TowerQuivers) ───
    const ownQuivers = draft.quivers !== undefined || draft.quiverBelow !== undefined;
    const activeQuivers = draft.quivers ?? member.snapshot?.config?.autoBuy?.quivers ?? [];
    const activeQuiverBelow = draft.quiverBelow ?? member.snapshot?.config?.autoBuy?.quiverBelow ?? 100;
    const quiverSection = quiverList.length
      ? el("details", { class: "tower-cfg-details", open: ownQuivers }, [
          el("summary", { class: "tower-cfg-summary" }, [`箭矢筒（箭矢少了就打開）${activeQuivers.length ? `（已勾 ${activeQuivers.length} 種）` : ""}`]),
          el("div", { class: "tower-cfg-details-body" }, [
            el("div", { class: "tower-cfg-subrow" }, [
              el("span", {}, ["同種箭矢少於"]),
              el("input", {
                type: "number", min: "0", max: "5000", class: "tower-id-input",
                value: String(activeQuiverBelow),
                onChange: e => {
                  draft.quivers = [...activeQuivers];
                  draft.quiverBelow = Math.max(0, Number(e.target.value) || 0);
                },
              }),
              el("span", {}, ["支就打開身上的箭矢筒"]),
              ownQuivers
                ? el("button", {
                    class: "btn btn-sm btn-ghost", type: "button",
                    onClick: () => { delete draft.quivers; delete draft.quiverBelow; render(); },
                  }, ["改回照掛機設定"])
                : null,
            ]),
            el("div", { class: "tower-cfg-subrow" }, quiverList.map(q =>
              el("label", { class: "check-chip" }, [
                el("input", {
                  type: "checkbox",
                  checked: activeQuivers.includes(q.arrowId),
                  onChange: e => {
                    const set = new Set(activeQuivers);
                    if (e.target.checked) set.add(q.arrowId); else set.delete(q.arrowId);
                    draft.quivers = [...set];
                    draft.quiverBelow = activeQuiverBelow;
                    render();
                  },
                }),
                q.quiverName,
              ]),
            )),
            el("p", { class: "hint" }, [ownQuivers ? "這是塔自己的設定，只打開身上帶的箭矢筒。" : "還沒設：塔裡照掛機設定的箭矢筒打開（勾選後變成塔自己的設定）。"]),
          ]),
        ])
      : null;

    // ─── Section 8: 技能 (matches TowerSettingsPage Group 8 + TowerAssistNames + AutoSkillConfig) ───
    const buildAllyMultiPicker = (selectedNames, onChange, labelText = "給哪些隊友（不勾＝全部）：") => {
      const chosen = Array.isArray(selectedNames) ? selectedNames.filter(Boolean) : [];
      const allChoices = [...new Set([...teammates, ...chosen])];
      const addInput = el("input", {
        type: "text",
        class: "tower-id-input",
        placeholder: "手動加隊友名",
        onKeydown: e => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          const name = e.target.value.trim();
          if (!name) return;
          e.target.value = "";
          if (!chosen.includes(name)) onChange([...chosen, name]);
        },
      });
      return el("div", { class: "tower-ally-picker" }, [
        el("span", { class: "hint" }, [labelText]),
        ...allChoices.map(tName => el("label", { class: "check-chip" }, [
          el("input", {
            type: "checkbox",
            checked: chosen.includes(tName),
            onChange: e => {
              const next = e.target.checked
                ? [...new Set([...chosen, tName])]
                : chosen.filter(n => n !== tName);
              onChange(next);
            },
          }),
          teammates.includes(tName) ? tName : `${tName}（未在隊伍）`,
        ])),
        addInput,
        el("button", {
          type: "button", class: "btn btn-sm btn-ghost",
          onClick: () => {
            const name = addInput.value.trim();
            if (!name) return;
            addInput.value = "";
            if (!chosen.includes(name)) onChange([...chosen, name]);
          },
        }, ["＋"]),
      ]);
    };

    const skillRows = draft.skills.map((rule, idx) => {
      const cond = rule.cond || {};
      const setCond = (k, v) => {
        rule.cond = { ...(rule.cond || {}) };
        if (v === undefined || v === "" || v === false || (Array.isArray(v) && !v.length)) delete rule.cond[k];
        else rule.cond[k] = v;
        if (!Object.keys(rule.cond).length) delete rule.cond;
      };
      const skInfo = learned.find(s => s.id === rule.skill);
      const maxLv = skInfo?.maxLv ?? Math.max(10, rule.lv || 1);
      const supportScope = towerInfo.supportScope || {};
      const scope = supportScope[rule.skill] || null; // 'single' | 'party' | 'others' | null (self-only)

      const sanitizeSkillTargetFields = () => {
        const sc = supportScope[rule.skill] || null;
        if (rule.use === "attack" || !sc) {
          delete rule.target;
          delete rule.allyNames;
          delete rule.allyName;
          delete rule.allyLv;
        } else if (sc === "party") {
          delete rule.target;
          delete rule.allyNames;
          delete rule.allyName;
        } else if (sc === "others") {
          delete rule.target;
        }
      };

      const skillSel = el("select", {
        class: "tower-mini-select",
        onChange: e => {
          rule.skill = e.target.value;
          const info = learned.find(s => s.id === rule.skill);
          rule.lv = info?.maxLv ?? 1;
          rule.use = guessSkillUse(rule.skill, learned);
          rule.percent = rule.use === "heal" ? 75 : (rule.use === "attack" ? 10 : 0);
          delete rule.target;
          sanitizeSkillTargetFields();
          render();
        },
      }, [
        ...learned.map(s => el("option", { value: s.id, selected: s.id === rule.skill }, [`${s.name} (Lv.${s.maxLv})`])),
        ...(rule.skill && !learned.some(s => s.id === rule.skill)
          ? [el("option", { value: rule.skill, selected: true }, [rule.skill])]
          : []),
      ]);

      const lvInput = el("input", {
        type: "number", min: "1", max: String(maxLv), value: String(rule.lv ?? maxLv),
        class: "tower-xs-num", title: "施放等級",
        onChange: e => { rule.lv = Math.max(1, Math.min(maxLv, Number(e.target.value) || 1)); },
      });

      const useSel = el("select", {
        class: "tower-mini-select",
        onChange: e => {
          rule.use = e.target.value;
          if (rule.use === "attack") {
            rule.percent = rule.percent || 10;
          } else if (rule.use === "heal") {
            rule.percent = rule.percent || 75;
          }
          sanitizeSkillTargetFields();
          render();
        },
      }, [
        el("option", { value: "attack", selected: rule.use === "attack" }, ["攻擊"]),
        el("option", { value: "buff", selected: rule.use === "buff" }, ["增益／輔助"]),
        el("option", { value: "heal", selected: rule.use === "heal" }, ["治療／復活"]),
      ]);

      // Exact official AutoSkillConfig target / scope rules:
      // - !scope -> self-only (no target select, no ally picker, no allyLv)
      // - scope === 'party' -> party-wide (allyLv = 全隊施放 Lv, no target select, no ally picker)
      // - scope === 'others' -> allies only (ally picker, no target select)
      // - scope === 'single' -> target select (with special defaults for PR_SUFFRAGIUM & AS_ENCHANTPOISON) + ally picker when targeting allies
      const normTarget = rule.target === "self" ? "self" : (rule.target === "allies" ? "allies" : "");
      let targetControl = null;
      if (rule.use === "buff" || rule.use === "heal") {
        if (!scope) {
          targetControl = el("span", { class: "pill pill-soft", title: "此技能只能對自己施放" }, ["僅限自己"]);
        } else if (scope === "party") {
          targetControl = el("span", { class: "pill pill-accent", title: "全隊技能：施放時同時套用整隊（含自己）" }, ["全隊生效"]);
        } else if (scope === "others") {
          targetControl = el("span", { class: "pill pill-accent", title: "此技能只對隊友施放" }, ["只對隊友"]);
        } else if (rule.use === "buff" && scope === "single") {
          const targetOpts = rule.skill === "PR_SUFFRAGIUM"
            ? [["", "給誰：只對隊友"], ["self", "給誰：只對自己"]]
            : rule.skill === "AS_ENCHANTPOISON"
              ? [["", "給誰：只對自己"], ["allies", "給誰：只對隊友"]]
              : [["", "給誰：自己優先，再給隊友"], ["allies", "給誰：只對隊友"], ["self", "給誰：只對自己"]];
          targetControl = el("select", {
            class: "tower-mini-select",
            title: "輔助施放對象（同遊戲內「給誰」設定）",
            onChange: e => {
              const v = e.target.value;
              if (v === "self" || v === "allies") rule.target = v;
              else delete rule.target;
              if (v === "self" || (rule.skill === "AS_ENCHANTPOISON" && v !== "allies")) {
                delete rule.allyNames;
                delete rule.allyName;
              }
              render();
            },
          }, targetOpts.map(([v, label]) => el("option", { value: v, selected: normTarget === v }, [label])));
        }
      }

      const showAllyLv = rule.use === "buff" && Boolean(scope) && normTarget !== "self"
        && !(rule.skill === "AS_ENCHANTPOISON" && normTarget !== "allies");
      const showAllyPicker = (rule.use === "buff" || rule.use === "heal")
        && (scope === "single" || scope === "others")
        && normTarget !== "self"
        && !(rule.skill === "AS_ENCHANTPOISON" && normTarget !== "allies");
      const curAllyNames = rule.allyNames ?? (rule.allyName ? [rule.allyName] : []);

      const elemSel = el("select", {
        class: "tower-mini-select",
        onChange: e => setCond("elements", e.target.value ? [e.target.value] : undefined),
      }, ELEMENT_OPTIONS.map(([v, label]) =>
        el("option", { value: v, selected: (cond.elements?.[0] || "") === v }, [label]),
      ));

      const raceSel = el("select", {
        class: "tower-mini-select",
        onChange: e => setCond("races", e.target.value ? [e.target.value] : undefined),
      }, RACE_OPTIONS.map(([v, label]) =>
        el("option", { value: v, selected: (cond.races?.[0] || "") === v }, [label]),
      ));

      const sizeSel = el("select", {
        class: "tower-mini-select",
        onChange: e => setCond("sizes", e.target.value ? [e.target.value] : undefined),
      }, SIZE_OPTIONS.map(([v, label]) =>
        el("option", { value: v, selected: (cond.sizes?.[0] || "") === v }, [label]),
      ));

      return el("div", { class: `tower-rule-row${rule.enabled === false ? " is-disabled" : ""}` }, [
        el("div", { class: "tower-rule-main" }, [
          el("span", { class: "tower-rule-idx" }, [`#${idx + 1}`]),
          el("input", {
            type: "checkbox", checked: rule.enabled !== false, title: "啟用此技能規則",
            onChange: e => { rule.enabled = e.target.checked; render(); },
          }),
          skillSel,
          el("span", { class: "hint" }, ["Lv"]),
          lvInput,
          useSel,
          targetControl,
          showAllyLv ? el("label", {
            class: "tower-inline-field",
            title: scope === "party" ? "有同圖隊友時全隊（含自己）用的等級，留空＝沿用前面 Lv" : "施放給隊友時的等級，留空＝沿用前面 Lv",
          }, [
            scope === "party" ? "全隊Lv" : "隊友Lv",
            el("input", {
              type: "number", min: "1", max: String(maxLv), class: "tower-xs-num",
              placeholder: String(rule.lv ?? maxLv),
              value: rule.allyLv != null ? String(rule.allyLv) : "",
              onChange: e => {
                const n = Number(e.target.value);
                if (n >= 1) rule.allyLv = Math.min(maxLv, n);
                else delete rule.allyLv;
              },
            }),
          ]) : null,
          rule.use === "attack" ? el("select", {
            class: "tower-mini-select",
            title: "每隻怪施放頻率",
            onChange: e => {
              if (e.target.value === "once") rule.repeat = "once";
              else delete rule.repeat;
            },
          }, [
            el("option", { value: "continuous", selected: rule.repeat !== "once" }, ["持續施放"]),
            el("option", { value: "once", selected: rule.repeat === "once" }, ["每隻怪只放一次"]),
          ]) : null,
          el("div", { class: "tower-rule-ops" }, [
            rule.use === "buff" && scope === "single"
              ? el("button", {
                  class: "btn btn-sm btn-ghost", type: "button", title: "再加一條同技能規則（分別設定自己與特定隊友）",
                  onClick: () => {
                    const nextTarget = rule.skill === "PR_SUFFRAGIUM"
                      ? (normTarget === "self" ? undefined : "self")
                      : "allies";
                    draft.skills.splice(idx + 1, 0, {
                      skill: rule.skill,
                      lv: rule.lv,
                      use: "buff",
                      percent: 0,
                      ...(nextTarget ? { target: nextTarget } : {}),
                      enabled: true,
                    });
                    render();
                  },
                }, ["＋分開給對象"])
              : null,
            el("button", {
              class: "btn btn-sm btn-ghost", type: "button", disabled: idx === 0, title: "提高優先度",
              onClick: () => { [draft.skills[idx - 1], draft.skills[idx]] = [draft.skills[idx], draft.skills[idx - 1]]; render(); },
            }, ["↑"]),
            el("button", {
              class: "btn btn-sm btn-ghost", type: "button", disabled: idx === draft.skills.length - 1, title: "降低優先度",
              onClick: () => { [draft.skills[idx + 1], draft.skills[idx]] = [draft.skills[idx], draft.skills[idx + 1]]; render(); },
            }, ["↓"]),
            el("button", {
              class: "btn btn-sm btn-danger-ghost", type: "button", title: "刪除",
              onClick: () => { draft.skills.splice(idx, 1); render(); },
            }, ["✕"]),
          ]),
        ]),
        showAllyPicker
          ? buildAllyMultiPicker(curAllyNames, next => {
              if (next.length) rule.allyNames = next;
              else delete rule.allyNames;
              delete rule.allyName;
              render();
            })
          : null,
        el("div", { class: "tower-rule-conds" }, [
          el("label", { class: "tower-inline-field" }, [
            "樓層",
            buildFloorQuickPicker(towerInfo, cond.towerFloors, v => setCond("towerFloors", v)),
          ]),
          rule.use === "attack" ? el("label", { class: "check-chip" }, [
            el("input", {
              type: "checkbox", checked: cond.boss === true,
              onChange: e => setCond("boss", e.target.checked ? true : undefined),
            }),
            "只打Boss",
          ]) : null,
          rule.use === "attack" ? elemSel : null,
          rule.use === "attack" ? raceSel : null,
          rule.use === "attack" ? sizeSel : null,
          rule.use === "attack" ? el("label", { class: "tower-inline-field" }, [
            "圍攻≥",
            el("input", {
              type: "number", min: "1", max: "20", class: "tower-xs-num", placeholder: "1",
              value: cond.minEnemies != null ? String(cond.minEnemies) : "",
              onChange: e => setCond("minEnemies", e.target.value ? Number(e.target.value) : undefined),
            }),
            "隻",
          ]) : null,
          rule.use === "heal" ? el("label", { class: "tower-inline-field" }, [
            rule.skill === "MO_ABSORBSPIRITS" ? "SP<" : "對象HP<",
            el("input", {
              type: "number", min: "1", max: "100", class: "tower-xs-num", placeholder: "75",
              value: String(rule.percent ?? 75),
              onChange: e => { rule.percent = Math.max(1, Math.min(100, Number(e.target.value) || 75)); },
            }),
            "%",
          ]) : null,
          rule.use === "attack" ? el("label", { class: "tower-inline-field" }, [
            "SP≥",
            el("input", {
              type: "number", min: "0", max: "100", class: "tower-xs-num", placeholder: "10",
              value: String(rule.percent ?? 10),
              onChange: e => { rule.percent = Math.max(0, Math.min(100, Number(e.target.value) || 0)); },
            }),
            "%",
          ]) : el("label", { class: "tower-inline-field" }, [
            "自己SP≥",
            el("input", {
              type: "number", min: "0", max: "100", class: "tower-xs-num", placeholder: "0",
              value: cond.spAbove != null ? String(cond.spAbove) : "",
              onChange: e => setCond("spAbove", e.target.value ? Number(e.target.value) : undefined),
            }),
            "%",
          ]),
          el("label", { class: "tower-inline-field" }, [
            "間隔",
            el("input", {
              type: "number", min: "0", max: "600", class: "tower-xs-num", placeholder: "0",
              value: cond.minIntervalSec != null ? String(cond.minIntervalSec) : "",
              onChange: e => setCond("minIntervalSec", e.target.value ? Number(e.target.value) : undefined),
            }),
            "秒",
          ]),
          rule.use === "buff" ? el("label", { class: "tower-inline-field" }, [
            "剩餘<",
            el("input", {
              type: "number", min: "0", max: "300", class: "tower-xs-num", placeholder: "0",
              value: cond.refreshBeforeSec != null ? String(cond.refreshBeforeSec) : "",
              title: "Buff 剩餘時間少於幾秒就提早補放（0 = 消失後才補）",
              onChange: e => setCond("refreshBeforeSec", e.target.value ? Number(e.target.value) : undefined),
            }),
            "秒補放",
          ]) : null,
          rule.use === "buff" ? el("label", { class: "check-chip" }, [
            el("input", {
              type: "checkbox", checked: cond.engaged === true,
              onChange: e => setCond("engaged", e.target.checked ? true : undefined),
            }),
            "交戰中才放",
          ]) : null,
          rule.use === "attack" ? buildMonsterGroupSelect(towerInfo, {
            placeholder: "＋ 限定怪物…",
            excludeIds: cond.monsters || [],
            onPick: mid => { setCond("monsters", [...(cond.monsters || []), mid]); render(); },
          }) : null,
          ...(cond.monsters || []).map(mid => {
            const m = monsterMap.get(mid);
            return el("span", { class: "tower-tag-chip" }, [
              m ? m.name : `#${mid}`,
              el("button", {
                type: "button", class: "tower-tag-x",
                onClick: () => {
                  const next = (cond.monsters || []).filter(x => x !== mid);
                  setCond("monsters", next.length ? next : undefined);
                  render();
                },
              }, ["×"]),
            ]);
          }),
        ]),
      ]);
    });

    const skillsSection = el("section", { class: "tower-cfg-card tower-cfg-wide" }, [
      el("div", { class: "tower-cfg-section-head" }, [
        el("h3", {}, [`技能（${draft.skills.length} 條，由上往下優先判定）`]),
        el("button", {
          class: "btn btn-sm btn-outline", type: "button",
          disabled: !learned.length,
          onClick: () => {
            const first = learned.find(s => s.attack) || learned[0];
            if (!first) return;
            const use = guessSkillUse(first.id, learned);
            draft.skills.push({
              skill: first.id,
              lv: first.maxLv,
              use,
              percent: use === "heal" ? 75 : (use === "attack" ? 10 : 0),
              enabled: true,
            });
            render();
          },
        }, ["＋ 新增技能規則"]),
      ]),
      el("div", { class: "tower-cfg-subrow" }, [
        el("label", { class: "check-chip" }, [
          el("input", {
            type: "checkbox", checked: Boolean(draft.skillOnly),
            onChange: e => { draft.skillOnly = e.target.checked; draftSupplies.skillOnly = e.target.checked; },
          }),
          "只用技能（不普通攻擊；放不出技能時原地回復）",
        ]),
        el("label", { class: "check-chip" }, [
          el("input", {
            type: "checkbox", checked: draft.partyAssist !== false,
            onChange: e => { draft.partyAssist = e.target.checked; draftSupplies.partyAssist = e.target.checked; render(); },
          }),
          "協助隊友打同一隻",
        ]),
        el("label", { class: "check-chip" }, [
          el("input", {
            type: "checkbox", checked: draft.partySupport !== false,
            onChange: e => { draft.partySupport = e.target.checked; draftSupplies.partySupport = e.target.checked; },
          }),
          "幫隊友補血、加狀態",
        ]),
      ]),
      draft.partyAssist !== false && teammates.length
        ? el("div", { class: "tower-cfg-subrow tower-indent" }, [
            el("span", { class: "hint" }, ["只幫這些隊友打（都不勾 = 幫全部）："]),
            ...teammates.map(tName => el("label", { class: "check-chip" }, [
              el("input", {
                type: "checkbox",
                checked: (draft.partyAssistNames || []).includes(tName),
                onChange: e => {
                  const set = new Set(draft.partyAssistNames || []);
                  if (e.target.checked) set.add(tName); else set.delete(tName);
                  const arr = [...set];
                  if (arr.length) draft.partyAssistNames = arr;
                  else delete draft.partyAssistNames;
                },
              }),
              tName,
            ])),
          ])
        : null,
      skillRows.length
        ? el("div", { class: "tower-rule-list" }, skillRows)
        : el("p", { class: "hint" }, ["尚未設定技能規則（將純普攻；可點「自動產生建議規則」或「從掛機設定複製」一鍵帶入）。"]),
    ]);

    // ─── Section 9: 解異常狀態道具 (matches CureItemsConfig) ───
    const cureSection = el("section", { class: "tower-cfg-card" }, [
      el("h3", {}, ["解異常狀態道具與箭矢筒"]),
      el("div", { class: "tower-cfg-subrow" }, [
        ...cureList.slice(0, 8).map(c => el("label", { class: "check-chip" }, [
          el("input", {
            type: "checkbox",
            checked: (draft.cureItems || []).includes(c.id),
            onChange: e => {
              const set = new Set(draft.cureItems || []);
              if (e.target.checked) set.add(c.id); else set.delete(c.id);
              draft.cureItems = [...set];
            },
          }),
          `${c.name}${heldItemIds.has(c.id) ? "（身上有）" : ""}`,
        ])),
      ]),
      quiverSection,
    ]);

    // ─── Section 10: 事件巨集 (matches TowerMacros / TOWER_MACRO_STEPS) ───
    const macros = Array.isArray(draft.macros) ? draft.macros : [];
    const setMacros = next => {
      if (next.length) draft.macros = next;
      else delete draft.macros;
      render();
    };
    const macroRows = macros.map((m, idx) => {
      const steps = Array.isArray(m.steps) ? m.steps : [];
      return el("div", { class: `tower-rule-row${m.enabled === false ? " is-disabled" : ""}` }, [
        el("div", { class: "tower-rule-main" }, [
          el("span", { class: "tower-rule-idx" }, [`#${idx + 1}`]),
          el("input", {
            type: "checkbox", checked: m.enabled !== false,
            onChange: e => { m.enabled = e.target.checked; render(); },
          }),
          el("input", {
            type: "text", class: "tower-floors-input", placeholder: "巨集名稱（例：85F 開藥）",
            value: m.name || "",
            onChange: e => { m.name = e.target.value; },
          }),
          el("label", { class: "tower-inline-field" }, [
            "冷卻",
            el("input", {
              type: "number", min: "0", max: "3600", class: "tower-xs-num",
              value: String(m.cooldownSec ?? 10),
              onChange: e => { m.cooldownSec = Math.max(0, Number(e.target.value) || 0); },
            }),
            "秒",
          ]),
          el("div", { class: "tower-rule-ops" }, [
            el("button", {
              class: "btn btn-sm btn-danger-ghost", type: "button",
              onClick: () => setMacros(macros.filter((_, i) => i !== idx)),
            }, ["✕"]),
          ]),
        ]),
        buildCompactCondRow("觸發條件", m.cond, c => { m.cond = c; }, towerInfo),
        el("div", { class: "tower-macro-steps" }, [
          ...steps.map((st, sIdx) => el("div", { class: "tower-rule-conds" }, [
            el("span", { class: "hint" }, [`步驟 ${sIdx + 1}`]),
            el("select", {
              class: "tower-mini-select",
              onChange: e => {
                const nextDo = e.target.value;
                if (nextDo === "skill") steps[sIdx] = { do: "skill", skill: learned[0]?.id || "AL_BLESSING", lv: learned[0]?.maxLv || 1, target: "self" };
                else if (nextDo === "item") steps[sIdx] = { do: "item", itemId: 547 };
                else if (nextDo === "equip") steps[sIdx] = { do: "equip", uid: bagEquips[0]?.uid || 0 };
                else if (nextDo === "unequip") steps[sIdx] = { do: "unequip", slot: "shield" };
                else if (nextDo === "wait") steps[sIdx] = { do: "wait", sec: 1 };
                else steps[sIdx] = { do: "log", text: "" };
                render();
              },
            }, MACRO_STEP_OPTIONS.map(([v, label]) => el("option", { value: v, selected: st.do === v }, [label]))),
            st.do === "skill" ? el("select", {
              class: "tower-mini-select",
              onChange: e => { st.skill = e.target.value; st.lv = learned.find(s => s.id === st.skill)?.maxLv || 1; },
            }, [
              ...learned.map(s => el("option", { value: s.id, selected: st.skill === s.id }, [`${s.name} Lv.${s.maxLv}`])),
              ...(st.skill && !learned.some(s => s.id === st.skill) ? [el("option", { value: st.skill, selected: true }, [st.skill])] : []),
            ]) : null,
            st.do === "skill" ? el("select", {
              class: "tower-mini-select",
              onChange: e => {
                st.target = e.target.value;
                if (st.target !== "ally") delete st.allyNames;
                render();
              },
            }, [
              el("option", { value: "self", selected: (st.target || "self") === "self" }, ["對自己"]),
              el("option", { value: "ally", selected: st.target === "ally" }, ["對隊友"]),
              el("option", { value: "enemy", selected: st.target === "enemy" }, ["對敵人"]),
            ]) : null,
            st.do === "skill" && st.target === "ally"
              ? buildAllyMultiPicker(st.allyNames || [], next => {
                  if (next.length) st.allyNames = next;
                  else delete st.allyNames;
                  render();
                }, "指定隊友：")
              : null,
            st.do === "item" ? el("input", {
              type: "number", min: "1", class: "tower-id-input", placeholder: "道具ID",
              value: String(st.itemId ?? ""),
              onChange: e => { st.itemId = Number(e.target.value) || 0; },
            }) : null,
            st.do === "equip" ? el("input", {
              type: "number", min: "1", class: "tower-id-input", placeholder: "裝備UID",
              value: String(st.uid ?? ""),
              onChange: e => { st.uid = Number(e.target.value) || 0; },
            }) : null,
            st.do === "unequip" ? el("select", {
              class: "tower-mini-select",
              onChange: e => { st.slot = e.target.value; },
            }, UNEQUIP_SLOT_OPTIONS.map(([v, label]) => el("option", { value: v, selected: st.slot === v }, [label]))) : null,
            st.do === "wait" ? el("input", {
              type: "number", min: "0.1", max: "60", step: "0.5", class: "tower-xs-num",
              value: String(st.sec ?? 1),
              onChange: e => { st.sec = Math.max(0.1, Number(e.target.value) || 1); },
            }) : null,
            st.do === "log" ? el("input", {
              type: "text", class: "tower-floors-input", placeholder: "紀錄文字",
              value: st.text || "",
              onChange: e => { st.text = e.target.value; },
            }) : null,
            el("button", {
              class: "btn btn-sm btn-ghost", type: "button",
              onClick: () => { steps.splice(sIdx, 1); render(); },
            }, ["✕"]),
          ])),
          el("button", {
            class: "btn btn-sm btn-ghost", type: "button",
            onClick: () => {
              steps.push({ do: "item", itemId: 547 });
              m.steps = steps;
              render();
            },
          }, ["＋ 新增步驟"]),
        ]),
      ]);
    });

    const macroSection = el("details", { class: "tower-cfg-details", open: macros.length > 0 }, [
      el("summary", { class: "tower-cfg-summary" }, [`事件巨集（塔裡可用步驟）${macros.length ? `（${macros.length} 條）` : ""}`]),
      el("div", { class: "tower-cfg-details-body" }, [
        el("div", { class: "btn-row" }, [
          el("button", {
            class: "btn btn-sm btn-outline", type: "button",
            onClick: () => setMacros([...macros, { name: `巨集 ${macros.length + 1}`, enabled: true, cooldownSec: 15, cond: {}, steps: [{ do: "item", itemId: 547 }] }]),
          }, ["＋ 新增事件巨集"]),
        ]),
        macroRows.length
          ? el("div", { class: "tower-rule-list" }, macroRows)
          : el("p", { class: "hint" }, ["條件成立時依序執行動作（放技能、用道具、換裝、卸下、等待、紀錄；不能用翅膀／瞬移／回城）。按「從掛機設定複製」會自動帶入塔裡可用的巨集。"]),
      ]),
    ]);

    const footer = el("div", { class: "tower-cfg-footer" }, [
      el("button", {
        class: "btn btn-primary", type: "button",
        onClick: () => {
          ctx.saveMemberTowerSettings(member.id, structuredClone(draft), structuredClone(draftSupplies));
          savedSnapshotJson = JSON.stringify(draft);
          close();
        },
      }, [`✓ 儲存並套用至「${member.name}」`]),
      el("button", { class: "btn btn-ghost", type: "button", onClick: close }, ["取消"]),
    ]);

    const cardsGrid = el("div", { class: "tower-cfg-grid" }, [
      targetOrderSection,
      monsterControlSection,
      potionSection,
      supplySection,
      lootSection,
      cureSection,
    ]);

    host.replaceChildren(
      header,
      cardsGrid,
      skillsSection,
      equipSection,
      macroSection,
      footer,
    );
  }

  return { open, close, isOpenFor: id => activeMemberId === id };
}
