// Studio Endless Tower per-member config editor modeled directly after ro-idle.app in-game UI:
// TowerSettingsPage + AutoSkillConfig (Attack list + Buff checklist + Heal checklist) + ConditionBlocks + EquipRuleTable

const ELEMENTS = [
  ["neutral", "無"], ["water", "水"], ["earth", "地"], ["fire", "火"], ["wind", "風"],
  ["poison", "毒"], ["holy", "聖"], ["dark", "暗"], ["ghost", "念"], ["undead", "不死"],
];
const ELEMENT_NAME = Object.fromEntries(ELEMENTS);

const RACES = [
  ["formless", "無形"], ["undead", "不死"], ["brute", "動物"], ["plant", "植物"], ["insect", "昆蟲"],
  ["fish", "魚貝"], ["demon", "惡魔"], ["demihuman", "人形"], ["angel", "天使"], ["dragon", "龍族"],
];
const RACE_NAME = Object.fromEntries(RACES);

const SIZES = [
  ["small", "小"], ["medium", "中"], ["large", "大"],
];
const SIZE_NAME = Object.fromEntries(SIZES);

const ELEMENT_LEVELS = [1, 2, 3, 4];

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

// Official HEAL_TOO from AutoSkillConfig.tsx
const HEAL_TOO = {
  AL_BLESSING: "（解詛咒、石化）",
  SA_DISPELL: "（對隊友解異常，最後手段）",
  MO_ABSORBSPIRITS: "（自己的氣彈換 SP）",
};

const AUTO_SKILL_MAX = 30;
const DEFAULT_PERCENT = { attack: 10, buff: 0, heal: 50 };

// In-game ConditionBlocks definitions (grouped identically to ConditionBlocks.tsx)
const COND_BLOCKS = [
  // 自己
  { key: "floors", label: "在塔的第幾樓", group: "自己", type: "floors" },
  { key: "hpAbove", label: "自己 HP 至少 (%)", group: "自己", type: "num", min: 0, max: 100, def: 50 },
  { key: "hpBelow", label: "自己 HP 低於 (%)", group: "自己", type: "num", min: 1, max: 100, def: 50 },
  { key: "spAbove", label: "自己 SP 至少 (%)", group: "自己", type: "num", min: 0, max: 100, def: 30 },
  { key: "spBelow", label: "自己 SP 低於 (%)", group: "自己", type: "num", min: 1, max: 100, def: 50 },
  { key: "selfHas", label: "自己有這些狀態", group: "自己", type: "selfStatus" },
  { key: "selfLacks", label: "自己沒有這些狀態", group: "自己", type: "selfStatus" },
  { key: "engaged", label: "交戰狀態", group: "自己", type: "bool", trueText: "交戰中", falseText: "非交戰", def: true },
  { key: "minIntervalSec", label: "兩次至少間隔 (秒)", group: "自己", type: "num", min: 1, max: 600, def: 5 },
  { key: "spheresAtLeast", label: "氣彈至少 (顆)", group: "自己", type: "num", min: 1, max: 5, def: 5 },
  { key: "spheresBelow", label: "氣彈少於 (顆)", group: "自己", type: "num", min: 1, max: 5, def: 5 },
  { key: "performingSec", label: "演奏已超過 (秒)", group: "自己", type: "num", min: 1, max: 3600, def: 4, hint: "獨奏輪唱：臨機應變需設 ≥ 3 秒（建議 4 秒；演奏前 3 秒不能中斷）" },
  // 隊友
  { key: "allyHas", label: "隊友身上有", group: "隊友", type: "allyStatus" },
  { key: "allyLacks", label: "隊友身上沒有（全員都沒有）", group: "隊友", type: "allyStatus", hint: "所有隊友都沒有才唱；歌舞殘留 20 秒內自動換下一首" },
  { key: "allyAnyLacks", label: "有隊友身上沒有（任一人沒有）", group: "隊友", type: "allyStatus", hint: "只要有一位隊友身上沒有就唱（適合臨機應變輪唱＋隊友復活立刻補歌）" },
  { key: "allyHpBelow", label: "有隊友 HP 低於 (%)", group: "隊友", type: "num", min: 1, max: 100, def: 50 },
  { key: "allyDead", label: "有隊友死亡", group: "隊友", type: "bool", trueText: "有隊友死亡", falseText: "全員存活", def: true },
  { key: "allyTargetHpBelow", label: "要給的隊友 HP 低於 (%)", group: "隊友", type: "num", min: 1, max: 100, def: 60 },
  { key: "allyTargetSpBelow", label: "要給的隊友 SP 低於 (%)", group: "隊友", type: "num", min: 1, max: 100, def: 30 },
  { key: "allyTargetHas", label: "要給的隊友有這些狀態", group: "隊友", type: "allyStatus" },
  { key: "allyTargetLacks", label: "要給的隊友沒有這些狀態", group: "隊友", type: "allyStatus" },
  { key: "partyAttackersMin", label: "打隊伍的怪至少 (隻)", group: "隊友", type: "num", min: 1, max: 30, def: 3 },
  { key: "partyAttackersMax", label: "打隊伍的怪最多 (隻)", group: "隊友", type: "num", min: 0, max: 30, def: 0 },
  { key: "allyTargetAttackersMin", label: "要給的隊友被圍攻至少 (隻)", group: "隊友", type: "num", min: 1, max: 20, def: 2 },
  // 正在打的怪
  { key: "monsters", label: "正在打的怪是這些怪物", group: "正在打的怪", type: "monsters" },
  { key: "elements", label: "正在打的怪屬性", group: "正在打的怪", type: "elements" },
  { key: "elementLevels", label: "正在打的怪屬性等級", group: "正在打的怪", type: "elementLevels" },
  { key: "races", label: "正在打的怪種族", group: "正在打的怪", type: "races" },
  { key: "sizes", label: "正在打的怪體型", group: "正在打的怪", type: "sizes" },
  { key: "boss", label: "正在打的怪階級", group: "正在打的怪", type: "bool", trueText: "只對 Boss／MVP", falseText: "只對一般怪", def: true },
  { key: "targetHpAbove", label: "目標 HP 至少 (%)", group: "正在打的怪", type: "num", min: 0, max: 100, def: 50 },
  { key: "targetHpBelow", label: "目標 HP 低於 (%)", group: "正在打的怪", type: "num", min: 1, max: 100, def: 30 },
  { key: "targetHas", label: "正在打的怪有這些狀態", group: "正在打的怪", type: "mobStatus" },
  { key: "targetLacks", label: "正在打的怪沒有這些狀態", group: "正在打的怪", type: "mobStatus" },
  { key: "targetOnAlly", label: "目標正在打隊友", group: "正在打的怪", type: "bool", trueText: "正在打隊友", falseText: "沒在打隊友", def: true },
  { key: "targetMisses", label: "對目標打空至少 (次)", group: "正在打的怪", type: "num", min: 1, max: 20, def: 3 },
  // 周圍
  { key: "minEnemies", label: "正在打我的怪至少 (隻)", group: "周圍", type: "num", min: 1, max: 20, def: 2 },
  { key: "maxEnemies", label: "正在打我的怪最多 (隻)", group: "周圍", type: "num", min: 0, max: 20, def: 0 },
];
const COND_BY_KEY = new Map(COND_BLOCKS.map(b => [b.key, b]));
const COND_GROUPS = ["自己", "隊友", "正在打的怪", "周圍"];

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k === "checked") { node.checked = Boolean(v); if (v) node.setAttribute("checked", ""); }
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

function migrateCondObj(cond) {
  if (!cond || typeof cond !== "object") return undefined;
  const next = structuredClone(cond);
  if (next.towerFloors && !next.floors) {
    next.floors = next.towerFloors;
    delete next.towerFloors;
  }
  if (next.cooldownSec !== undefined && next.minIntervalSec === undefined) {
    next.minIntervalSec = next.cooldownSec;
    delete next.cooldownSec;
  }
  return Object.keys(next).length ? next : undefined;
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

export function normalizeTowerSettingsSchema(raw, defaultLootItems = []) {
  const base = defaultEmptyTowerSettings(defaultLootItems);
  const filledFields = [];
  const errors = [];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    errors.push("設定根節點必須是 JSON 物件");
    return { settings: base, filledFields: [], errors };
  }
  const src = structuredClone(raw);
  const requiredDefaults = ["targetFirst", "sit", "equipRules", "buffPotion", "cureItems", "recovery", "hpPotion", "spPotion", "fountain", "loot"];
  for (const field of requiredDefaults) {
    if (src[field] === undefined || src[field] === null) filledFields.push(field);
  }
  const d = { ...base, ...src };
  if (src.skills !== undefined && !Array.isArray(src.skills)) {
    errors.push("欄位 skills 必須是陣列");
  }
  d.skills = Array.isArray(src.skills)
    ? src.skills.reduce((acc, rawRule, i) => {
        if (!rawRule || typeof rawRule !== "object") {
          errors.push(`skills[${i}] 不是有效物件`);
          return acc;
        }
        if (typeof rawRule.skill !== "string" || !rawRule.skill.trim()) {
          errors.push(`skills[${i}].skill 缺少技能代碼`);
          return acc;
        }
        const r = { ...rawRule };
        if (r.target === "ally") r.target = "allies";
        else if (r.target === "both" || r.target === "enemy") delete r.target;
        if (!["attack", "buff", "heal", "escape"].includes(r.use)) r.use = "buff";
        if (r.percent === undefined) r.percent = DEFAULT_PERCENT[r.use] ?? 0;
        const c = migrateCondObj(r.cond);
        if (c) r.cond = c; else delete r.cond;
        acc.push(r);
        return acc;
      }, [])
    : [];
  if (src.equipRules !== undefined && !Array.isArray(src.equipRules)) {
    errors.push("欄位 equipRules 必須是陣列");
  }
  d.equipRules = Array.isArray(src.equipRules)
    ? src.equipRules.reduce((acc, rawRule, i) => {
        if (!rawRule || typeof rawRule !== "object") {
          errors.push(`equipRules[${i}] 不是有效物件`);
          return acc;
        }
        const r = { ...rawRule };
        const c = migrateCondObj(r.cond);
        if (c) r.cond = c; else delete r.cond;
        acc.push(r);
        return acc;
      }, [])
    : [];
  if (Array.isArray(d.macros)) {
    d.macros = d.macros.map(m => ({ ...m, ...(migrateCondObj(m.cond) ? { cond: migrateCondObj(m.cond) } : { cond: undefined }) }));
  }
  d.targetFirst = Array.isArray(d.targetFirst) ? d.targetFirst.map(Number).filter(n => Number.isFinite(n) && n > 0) : [];
  d.cureItems = Array.isArray(d.cureItems) ? d.cureItems.map(Number).filter(n => Number.isFinite(n) && n > 0) : [];
  const normPot = (p, def) => {
    const o = { ...def, ...(p && typeof p === "object" ? p : {}) };
    o.enabled = Boolean(o.enabled);
    o.belowPercent = Number.isFinite(Number(o.belowPercent)) ? Math.max(0, Math.min(99, Number(o.belowPercent))) : def.belowPercent;
    o.items = Array.isArray(o.items) ? o.items.map(Number).filter(n => Number.isFinite(n) && n > 0) : [...def.items];
    const c = migrateCondObj(o.cond);
    if (c) o.cond = c; else delete o.cond;
    return o;
  };
  d.hpPotion = normPot(src.hpPotion, { enabled: false, belowPercent: 55, items: [547] });
  d.spPotion = normPot(src.spPotion, { enabled: false, belowPercent: 20, items: [505] });
  d.buffPotion = normPot(src.buffPotion, { enabled: false, belowPercent: 0, items: [] });
  const sitRaw = src.sit && typeof src.sit === "object" ? src.sit : {};
  const sitCond = migrateCondObj(sitRaw.cond);
  d.sit = {
    enabled: Boolean(sitRaw.enabled),
    hpBelow: Number.isFinite(Number(sitRaw.hpBelow)) ? Number(sitRaw.hpBelow) : 40,
    spBelow: Number.isFinite(Number(sitRaw.spBelow)) ? Number(sitRaw.spBelow) : 20,
    hpUntil: Number.isFinite(Number(sitRaw.hpUntil)) ? Number(sitRaw.hpUntil) : (Number.isFinite(Number(sitRaw.hpTo)) ? Number(sitRaw.hpTo) : 90),
    spUntil: Number.isFinite(Number(sitRaw.spUntil)) ? Number(sitRaw.spUntil) : (Number.isFinite(Number(sitRaw.spTo)) ? Number(sitRaw.spTo) : 90),
    ...(sitCond ? { cond: sitCond } : {}),
  };
  const recRaw = src.recovery && typeof src.recovery === "object" ? src.recovery : {};
  d.recovery = {
    order: recRaw.order === "skillFirst" ? "skillFirst" : "itemFirst",
    hysteresis: Number.isFinite(Number(recRaw.hysteresis)) ? Math.max(0, Math.min(50, Number(recRaw.hysteresis))) : 5,
  };
  d.fountain = {
    hpBelow: Number.isFinite(Number(src.fountain?.hpBelow)) ? Number(src.fountain.hpBelow) : 100,
    spBelow: Number.isFinite(Number(src.fountain?.spBelow)) ? Number(src.fountain.spBelow) : 100,
  };
  if (!d.loot || typeof d.loot !== "object") d.loot = base.loot;
  d.bossFirst = src.bossFirst !== false;
  d.partyAssist = src.partyAssist !== false;
  d.partySupport = src.partySupport !== false;
  d.skillOnly = Boolean(src.skillOnly);
  if (!["arrival", "exp", "loot"].includes(d.targetOrder)) d.targetOrder = "arrival";
  return { settings: d, filledFields, errors };
}

function normalizeDraft(raw, defaultLootItems = []) {
  return normalizeTowerSettingsSchema(raw, defaultLootItems).settings;
}

export function createTowerConfigEditor(ctx) {
  let activeMemberId = null;
  let draft = null;
  let savedSnapshotJson = "";
  let draftSupplies = null;
  let carryNotes = [];
  let inlineMsg = null;
  let showJsonImport = false;
  // Persistent "add attack skill" form state (matches AutoSkillConfig.tsx)
  let addingAtkSkill = "";
  let addingAtkMonster = "";
  let addingAtkLv = 1;
  let addingAtkRepeat = "continuous";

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

  function purposeOfSkill(skillObj, towerInfo) {
    const map = towerInfo?.skillPurposes;
    if (map && skillObj.id in map) return map[skillObj.id];
    if (["AL_HEAL", "PR_SANCTUARY", "ALL_RESURRECTION", "AM_POTIONPITCHER", "CR_SLIMPITCHER", "AL_CURE", "PR_STRECOVERY", "TF_DETOXIFY"].includes(skillObj.id)) return "heal";
    return skillObj.attack ? "attack" : "buff";
  }

  const EQUIP_SLOT_ORDER = [
    ["weapon", "武器"],
    ["shield", "副手／盾牌"],
    ["armor", "鎧甲"],
    ["garment", "披肩"],
    ["shoes", "鞋子"],
    ["headTop", "頭上"],
    ["headMid", "頭中"],
    ["headLow", "頭下"],
    ["accessory1", "飾品 1"],
    ["accessory2", "飾品 2"],
  ];
  const EQUIP_SLOT_LABEL = Object.fromEntries(EQUIP_SLOT_ORDER);
  const GEAR_OTHER_SLOTS = ["armor", "garment", "shoes", "headTop", "headMid", "headLow", "accessory1", "accessory2"];

  function gearSpecKey(spec) {
    if (!spec || !spec.itemId) return "";
    const ref = Math.max(0, Math.min(10, Number(spec.refine ?? 0)));
    const cards = (spec.cards ?? []).filter(c => Number(c) > 0).map(Number);
    return `${Number(spec.itemId)}:${ref}:${cards.join(",")}`;
  }

  function cleanGearSpec(spec) {
    if (!spec || !Number(spec.itemId)) return null;
    const itemId = Number(spec.itemId);
    const refine = Math.max(0, Math.min(10, Number(spec.refine ?? 0)));
    const cards = (spec.cards ?? []).filter(c => Number(c) > 0).map(Number);
    return {
      itemId,
      ...(refine > 0 ? { refine } : {}),
      ...(cards.length ? { cards } : {}),
    };
  }

  function formatGearSpecLabel(spec, { slotPrefix = false, slot = null } = {}) {
    if (!spec || !spec.itemId) return "";
    const name = ctx.getItemName?.(spec.itemId) || `#${spec.itemId}`;
    const ref = spec.refine > 0 ? `+${spec.refine} ` : "";
    const cards = (spec.cards ?? []).filter(c => Number(c) > 0).map(cid => ctx.getCardName?.(cid) || `#${cid}`);
    const cardStr = cards.length ? ` [${cards.join("、")}]` : "";
    const resolvedSlot = slot || ctx.getItemDef?.(spec.itemId)?.slots?.[0] || null;
    const prefix = slotPrefix && resolvedSlot && EQUIP_SLOT_LABEL[resolvedSlot] ? `${EQUIP_SLOT_LABEL[resolvedSlot]}：` : "";
    return `${prefix}${ref}${name}${cardStr}`;
  }

  function getMemberCurrentGearBySlot(member) {
    const out = {};
    const inv = member?.snapshot?.inventory ?? [];
    const eq = member?.snapshot?.equipment ?? {};
    const ov = member?.scenario?.equipOverrides ?? {};
    for (const [slot] of EQUIP_SLOT_ORDER) {
      if (Object.prototype.hasOwnProperty.call(ov, slot)) {
        const patch = ov[slot];
        if (patch && patch.itemId) out[slot] = cleanGearSpec(patch);
        continue;
      }
      const uid = eq[slot];
      if (uid == null) continue;
      const st = inv.find(i => i.uid === uid);
      if (st?.itemId) out[slot] = cleanGearSpec({ itemId: st.itemId, refine: st.refine ?? 0, cards: st.cards ?? [] });
    }
    return out;
  }

  function collectRecordedGearBySlot(member) {
    const rawMem = ctx.getSlotGearMemory?.() || {};
    const currentBySlot = getMemberCurrentGearBySlot(member);
    const bySlot = {};
    for (const [slot] of EQUIP_SLOT_ORDER) {
      const seen = new Set();
      const list = [];
      const push = (spec, meta = {}) => {
        const clean = cleanGearSpec(spec);
        if (!clean) return;
        const key = gearSpecKey(clean);
        if (!key || seen.has(key)) return;
        seen.add(key);
        list.push({ ...clean, key, ...meta });
      };
      // 1. Pinned / recorded entries from Studio Slot Memory
      const memEntries = slot === "accessory1" || slot === "accessory2"
        ? [...(rawMem.accessory1 || []), ...(rawMem.accessory2 || [])]
        : (rawMem[slot] || []);
      for (const m of memEntries) {
        if (m?.pinned) push(m, { pinned: true, source: "memory" });
      }
      // 2. Currently worn equipment on this Tower member (so user can always pick their default gear)
      if (currentBySlot[slot]) {
        push(currentBySlot[slot], { isCurrent: true, source: "current" });
      }
      // 3. Recent non-pinned entries from Studio Slot Memory
      for (const m of memEntries) {
        if (!m?.pinned) push(m, { pinned: false, source: "memory" });
      }
      bySlot[slot] = list;
    }
    return { bySlot, currentBySlot };
  }

  function bagEquipChoices(snapshot) {
    const out = [];
    const seen = new Set();
    for (const st of snapshot?.inventory ?? []) {
      if (!st || seen.has(st.uid)) continue;
      if (st.qty === 1 && st.itemId >= 1100 && st.itemId < 30000) {
        seen.add(st.uid);
        const def = ctx.getItemDef?.(st.itemId);
        const slots = Array.isArray(def?.slots) ? def.slots : [];
        const baseLabel = formatGearSpecLabel({ itemId: st.itemId, refine: st.refine ?? 0, cards: st.cards ?? [] });
        const label = `${baseLabel} (UID ${st.uid})`;
        out.push({ uid: st.uid, itemId: st.itemId, refine: st.refine ?? 0, cards: st.cards ?? [], slots, label });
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

  function buildMonsterGroupSelect(towerInfo, { placeholder, excludeIds = [], onPick, value = "" }) {
    const ex = new Set(excludeIds);
    const groups = towerInfo?.monsterGroups ?? [];
    return el("select", {
      class: "tower-mini-select",
      onChange: e => {
        const val = e.target.value;
        onPick(val ? Number(val) : null);
        if (!value) e.target.value = "";
      },
    }, [
      el("option", { value: "", selected: !value }, [placeholder]),
      ...groups.map(g => {
        const opts = g.monsters.filter(m => !ex.has(m.id));
        if (!opts.length) return null;
        return el("optgroup", { label: g.label }, opts.map(m =>
          el("option", { value: String(m.id), selected: String(value) === String(m.id) }, [`${m.name} Lv.${m.lv}${m.boss ? " ★" : ""}`]),
        ));
      }),
    ]);
  }

  function buildFloorQuickPicker(towerInfo, currentFloors, onUpdate) {
    const fOpts = towerInfo?.floorOptions;
    const input = el("input", {
      type: "text",
      class: "tower-floors-input",
      placeholder: "例 5, 76-99, 100",
      value: formatFloorsText(currentFloors),
      onChange: e => onUpdate(parseFloorsText(e.target.value)),
    });
    if (!fOpts) return el("span", { class: "tower-floor-picker" }, [input]);
    const quickSel = el("select", {
      class: "tower-mini-select tower-floor-quick",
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
      el("option", { value: "" }, ["＋ 選段／Boss樓層…"]),
      el("optgroup", { label: "整段樓層" }, (fOpts.groups ?? []).map(g =>
        el("option", { value: `${g.range[0]}-${g.range[1]}` }, [g.label]),
      )),
      el("optgroup", { label: "Boss／MVP 樓層" }, (fOpts.bosses ?? []).map(b =>
        el("option", { value: `${b.floor}-${b.floor}` }, [b.label]),
      )),
    ]);
    return el("span", { class: "tower-floor-picker" }, [input, quickSel]);
  }

  function statusLabelOf(id, towerInfo) {
    return towerInfo?.statusOptions?.statusLabels?.[id] || id;
  }

  function buildStatusSelect(towerInfo, { type, excludeIds = [], onPick }) {
    const ex = new Set(excludeIds);
    const opts = towerInfo?.statusOptions || {};
    if (type === "mobStatus") {
      const list = (opts.mobStatuses || []).filter(s => !ex.has(s.id));
      return el("select", {
        class: "tower-mini-select",
        onChange: e => {
          const val = e.target.value;
          e.target.value = "";
          if (val) onPick(val);
        },
      }, [
        el("option", { value: "" }, ["＋ 加入狀態…"]),
        ...list.map(s => el("option", { value: s.id }, [s.name])),
      ]);
    }
    const rawList = type === "selfStatus" ? (opts.selfStatuses || []) : (opts.allyStatuses || []);
    const groupOrder = type === "selfStatus"
      ? [["song", "歌舞效果"], ["skill", "輔助技能"], ["buff", "道具／其他增益"], ["ailment", "異常狀態"]]
      : [["song", "歌舞效果"], ["skill", "輔助技能"], ["buff", "道具／其他增益"]];
    return el("select", {
      class: "tower-mini-select",
      onChange: e => {
        const val = e.target.value;
        e.target.value = "";
        if (val) onPick(val);
      },
    }, [
      el("option", { value: "" }, ["＋ 加入狀態…"]),
      ...groupOrder.map(([gKey, gLabel]) => {
        const items = rawList.filter(s => s.group === gKey && !ex.has(s.id));
        if (!items.length) return null;
        return el("optgroup", { label: gLabel }, items.map(s => el("option", { value: s.id }, [s.name])));
      }),
    ]);
  }

  function summarizeCond(cond, monsterMap, excludeKeys = [], towerInfo = null) {
    if (!cond || typeof cond !== "object") return [];
    const ex = new Set(["refreshBeforeSec", "or", ...excludeKeys]);
    const parts = [];
    for (const [k, v] of Object.entries(cond)) {
      if (ex.has(k) || v === undefined || v === null || (Array.isArray(v) && !v.length)) continue;
      const def = COND_BY_KEY.get(k);
      if (k === "floors") parts.push(`第 ${formatFloorsText(v)} 樓`);
      else if (k === "monsters") parts.push(`怪物：${v.map(id => monsterMap.get(id)?.name ?? `#${id}`).join("、")}`);
      else if (k === "elements") parts.push(`屬性：${v.map(e => ELEMENT_NAME[e] ?? e).join("、")}`);
      else if (k === "elementLevels") parts.push(`屬等：${v.join("、")}`);
      else if (k === "races") parts.push(`種族：${v.map(r => RACE_NAME[r] ?? r).join("、")}`);
      else if (k === "sizes") parts.push(`體型：${v.map(s => SIZE_NAME[s] ?? s).join("、")}`);
      else if (def?.type === "allyStatus" || def?.type === "selfStatus" || def?.type === "mobStatus") {
        const shortLabel = def.label.replace(/（[^）]*）/, "");
        parts.push(`${shortLabel}：${v.map(id => statusLabelOf(id, towerInfo)).join("、")}`);
      } else if (def?.type === "bool") parts.push(v ? def.trueText : def.falseText);
      else if (def) parts.push(`${def.label.replace(/\s*\([^)]*\)/, "")} ${v}`);
      else parts.push(`${k}=${Array.isArray(v) ? v.join(",") : v}`);
    }
    return parts;
  }

  /** In-game style collapsible ConditionBlocks editor (matches ConditionBlocks.tsx) */
  function buildConditionBlocksEditor({ cond, onChange, towerInfo, monsterMap, verb = "施放", excludeKeys = [] }) {
    const exSet = new Set(["refreshBeforeSec", "or", ...excludeKeys]);
    const cur = cond ? structuredClone(cond) : {};
    const activeKeys = Object.keys(cur).filter(k => !exSet.has(k) && cur[k] != null);

    const summary = el("summary", { class: "tower-cblocks-summary" });
    const updateSummary = () => {
      const parts = summarizeCond(cur, monsterMap, excludeKeys, towerInfo);
      summary.textContent = parts.length
        ? `條件（全部成立才${verb}）：${parts.join(" · ")}`
        : "條件（沒設）";
      details.classList.toggle("has-cond", parts.length > 0);
    };
    const refreshBlocks = () => {
      const replacement = buildConditionBlocksEditor({ cond: cur, onChange, towerInfo, monsterMap, verb, excludeKeys });
      replacement.open = details.open;
      details.replaceWith(replacement);
    };
    const emit = () => {
      const cleaned = {};
      for (const [k, v] of Object.entries(cur)) {
        if (k === "refreshBeforeSec" || excludeKeys.includes(k)) continue;
        if (v === undefined || v === null || (Array.isArray(v) && !v.length)) continue;
        cleaned[k] = v;
      }
      onChange(Object.keys(cleaned).length ? cleaned : undefined);
    };

    const setKey = (k, v, rerender = false) => {
      if (v === undefined || v === "") delete cur[k];
      else cur[k] = v;
      emit();
      if (rerender) refreshBlocks();
      else updateSummary();
    };

    const renderBlock = key => {
      const def = COND_BY_KEY.get(key);
      const val = cur[key];
      let control = null;
      if (!def) {
        control = el("span", { class: "hint" }, [JSON.stringify(val)]);
      } else if (def.type === "floors") {
        control = buildFloorQuickPicker(towerInfo, val, v => setKey(key, v, false));
      } else if (def.type === "num") {
        control = el("input", {
          type: "number", min: String(def.min ?? 0), max: String(def.max ?? 999),
          class: "tower-xs-num", value: String(val ?? def.def ?? 0),
          onChange: e => setKey(key, e.target.value === "" ? undefined : Number(e.target.value), false),
        });
      } else if (def.type === "bool") {
        control = el("select", {
          class: "tower-mini-select",
          onChange: e => setKey(key, e.target.value === "1", false),
        }, [
          el("option", { value: "1", selected: val === true }, [def.trueText]),
          el("option", { value: "0", selected: val === false }, [def.falseText]),
        ]);
      } else if (def.type === "monsters") {
        const list = Array.isArray(val) ? val : [];
        control = el("span", { class: "tower-inline-field" }, [
          ...list.map(mid => el("span", { class: "tower-tag-chip" }, [
            monsterMap.get(mid)?.name ?? `#${mid}`,
            el("button", { type: "button", class: "tower-tag-x", onClick: () => setKey(key, list.filter(x => x !== mid), true) }, ["×"]),
          ])),
          buildMonsterGroupSelect(towerInfo, {
            placeholder: "＋ 選怪…",
            excludeIds: list,
            onPick: mid => { if (mid) setKey(key, [...list, mid], true); },
          }),
        ]);
      } else if (def.type === "elements" || def.type === "races" || def.type === "sizes") {
        const pairs = def.type === "elements" ? ELEMENTS : (def.type === "races" ? RACES : SIZES);
        const list = Array.isArray(val) ? val : [];
        control = el("span", { class: "tower-check-strip" }, pairs.map(([v, label]) =>
          el("label", { class: "check-chip" }, [
            el("input", {
              type: "checkbox", checked: list.includes(v),
              onChange: e => {
                const next = e.target.checked ? [...new Set([...list, v])] : list.filter(x => x !== v);
                setKey(key, next, true);
              },
            }),
            label,
          ]),
        ));
      } else if (def.type === "allyStatus" || def.type === "selfStatus" || def.type === "mobStatus") {
        const list = Array.isArray(val) ? val : [];
        control = el("span", { class: "tower-inline-field" }, [
          ...list.map(sid => el("span", { class: "tower-tag-chip" }, [
            statusLabelOf(sid, towerInfo),
            el("button", { type: "button", class: "tower-tag-x", onClick: () => setKey(key, list.filter(x => x !== sid), true) }, ["×"]),
          ])),
          buildStatusSelect(towerInfo, {
            type: def.type,
            excludeIds: list,
            onPick: sid => { if (sid) setKey(key, [...list, sid], true); },
          }),
        ]);
      } else if (def.type === "elementLevels") {
        const list = Array.isArray(val) ? val : [];
        control = el("span", { class: "tower-check-strip" }, ELEMENT_LEVELS.map(lv =>
          el("label", { class: "check-chip" }, [
            el("input", {
              type: "checkbox", checked: list.includes(lv),
              onChange: e => {
                const next = e.target.checked ? [...new Set([...list, lv])].sort((a, b) => a - b) : list.filter(x => x !== lv);
                setKey(key, next, true);
              },
            }),
            `Lv.${lv}`,
          ]),
        ));
      }

      return el("div", { class: "tower-cblock-row" }, [
        el("span", { class: "tower-cblock-label", title: def?.hint || "" }, [def ? def.label : key]),
        control,
        el("button", {
          type: "button", class: "btn btn-sm btn-ghost tower-cblock-del", title: "移除此條件",
          onClick: () => setKey(key, undefined, true),
        }, ["✕"]),
        def?.hint ? el("span", { class: "hint", style: "flex-basis:100%;font-size:11px;margin-top:2px" }, [def.hint]) : null,
      ]);
    };

    const availDefs = COND_BLOCKS.filter(b => !exSet.has(b.key) && !activeKeys.includes(b.key));
    const addSelect = availDefs.length
      ? el("select", {
          class: "tower-mini-select",
          onChange: e => {
            const k = e.target.value;
            e.target.value = "";
            if (!k) return;
            const def = COND_BY_KEY.get(k);
            let initVal;
            if (def.type === "floors") initVal = [[1, 101]];
            else if (def.type === "num" || def.type === "bool") initVal = def.def;
            else initVal = [];
            details.open = true;
            setKey(k, initVal, true);
          },
        }, [
          el("option", { value: "" }, ["＋ 新增條件…"]),
          ...COND_GROUPS.map(g => {
            const items = availDefs.filter(b => b.group === g);
            if (!items.length) return null;
            return el("optgroup", { label: g }, items.map(b => el("option", { value: b.key }, [b.label])));
          }),
        ])
      : null;

    const details = el("details", { class: "tower-cblocks" }, [
      summary,
      el("div", { class: "tower-cblocks-body" }, [
        ...activeKeys.map(renderBlock),
        el("div", { class: "tower-cblocks-add" }, [
          addSelect,
          activeKeys.length
            ? el("button", {
                type: "button", class: "btn btn-sm btn-ghost",
                onClick: () => {
                  for (const k of activeKeys) delete cur[k];
                  emit();
                  refreshBlocks();
                },
              }, ["清除全部條件"])
            : null,
        ]),
      ]),
    ]);
    updateSummary();
    return details;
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
    addingAtkSkill = "";
    addingAtkMonster = "";
    addingAtkLv = 1;
    addingAtkRepeat = "continuous";
    draftSupplies = structuredClone(member.supplies || {});
    await ctx.ensureEquipmentCatalog?.(member.snapshot);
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

  function currentLootMode(loot) {
    if (!loot?.auto) return "off";
    if (!loot.filter) return "all";
    if (loot.filter.mode === "only") {
      if (!loot.filter.items?.length) return "rare";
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
    const learnedById = new Map(learned.map(s => [s.id, s]));
    const bagEquips = bagEquipChoices(member.snapshot);
    const heldItemIds = new Set((member.snapshot?.inventory ?? []).map(s => s.itemId));
    const teammates = ctx.getParty().filter(m => m.id !== member.id).map(m => m.name);
    const supportScope = towerInfo.supportScope || {};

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

    // Reusable multi-select teammate picker (matches AllyPicker in AutoSkillConfig.tsx)
    const buildAllyMultiPicker = (selectedNames, onChange, labelText = "給哪些隊友（不勾＝全部）：") => {
      const chosen = Array.isArray(selectedNames) ? selectedNames.filter(Boolean) : [];
      const allChoices = [...new Set([...teammates, ...chosen])];
      const addInput = el("input", {
        type: "text", class: "tower-id-input", placeholder: "手動加隊友",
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
            type: "checkbox", checked: chosen.includes(tName),
            onChange: e => {
              const next = e.target.checked
                ? [...new Set([...chosen, tName])]
                : chosen.filter(n => n !== tName);
              onChange(next);
            },
          }),
          teammates.includes(tName) ? tName : `${tName}（不在隊伍）`,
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

    // ─── Top Card: 塔的設定：<角色名> ───
    const jsonImportBox = showJsonImport
      ? el("div", { class: "tower-json-import-box" }, [
          el("textarea", {
            id: "tower-cfg-json-input", rows: "4",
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
                  const { settings: norm, filledFields, errors } = normalizeTowerSettingsSchema(obj, defaultLootItems);
                  if (errors.length) {
                    inlineMsg = { ok: false, text: `JSON 欄位錯誤：${errors.slice(0, 3).join("；")}` };
                    render();
                    return;
                  }
                  try { localStorage.setItem(`ro-idle-tower-cfg-bak-${member.id}`, raw); } catch {}
                  draft = norm;
                  showJsonImport = false;
                  const fillNote = filledFields.length ? `（已自動補齊預設欄位：${filledFields.join("、")}）` : "";
                  inlineMsg = { ok: true, text: `已匯入 JSON${fillNote}（尚未儲存）。` };
                  render();
                } catch (err) {
                  inlineMsg = { ok: false, text: `JSON 格式錯誤：${err.message}` };
                  render();
                }
              },
            }, ["載入 JSON"]),
            el("button", { class: "btn btn-sm btn-ghost", type: "button", onClick: () => { showJsonImport = false; render(); } }, ["取消"]),
          ]),
        ])
      : null;

    const carryNotesBox = carryNotes.length
      ? el("div", { class: "tower-carry-notes", role: "note" }, [
          el("strong", {}, ["這些沒有帶過來（或帶過來了但塔裡不會用）："]),
          el("ul", {}, carryNotes.map(n => el("li", {}, [n]))),
          el("button", { class: "btn btn-sm btn-ghost", type: "button", onClick: () => { carryNotes = []; render(); } }, ["知道了"]),
        ])
      : null;

    const header = el("div", { class: "tower-cfg-top" }, [
      el("div", { class: "panel-head tower-cfg-head" }, [
        el("div", {}, [
          el("h2", {}, [`塔的設定：${member.name}`]),
          el("p", { class: "hint" }, [
            `${ctx.getJobName(member.snapshot.character.job)} Lv.${member.snapshot.character.baseLv}/${member.snapshot.character.jobLv} · 和掛機設定分開；${hasSaved ? "這是你存過的塔設定。" : "還沒存過，下面是預設配置。"}`,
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
                inlineMsg = { ok: true, text: "已依職業產生建議規則（還沒儲存）。" };
                render();
              } catch (err) {
                inlineMsg = { ok: false, text: err.message || String(err) };
                render();
              }
            },
          }, ["自動產生建議規則"]),
          el("button", { class: "btn btn-sm btn-outline", type: "button", onClick: () => { showJsonImport = !showJsonImport; render(); } }, ["匯入 JSON"]),
          el("button", {
            class: "btn btn-sm btn-outline", type: "button",
            onClick: async () => {
              try {
                await navigator.clipboard.writeText(JSON.stringify(draft, null, 2));
                inlineMsg = { ok: true, text: `已複製「${member.name}」的塔設定 JSON。` };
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
              // Keep quick-bar supplies in 100% sync with towerSettings (single source of truth)
              draftSupplies = {
                ...(draftSupplies || {}),
                hpPotionId: draft.hpPotion?.enabled ? (draft.hpPotion.items?.[0] ?? 0) : 0,
                hpBelow: draft.hpPotion?.belowPercent ?? 55,
                spPotionId: draft.spPotion?.enabled ? (draft.spPotion.items?.[0] ?? 0) : 0,
                spBelow: draft.spPotion?.belowPercent ?? 20,
                bossFirst: draft.bossFirst !== false,
                partyAssist: draft.partyAssist !== false,
                partySupport: draft.partySupport !== false,
                skillOnly: Boolean(draft.skillOnly),
                autoResurrect: draft.skills.some(s => s.skill === "ALL_RESURRECTION" && s.use === "heal" && s.enabled !== false),
              };
              ctx.saveMemberTowerSettings(member.id, structuredClone(draft), structuredClone(draftSupplies));
              savedSnapshotJson = JSON.stringify(draft);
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
    ]);

    // ─── Card 1: 打怪順序與撤退 ───
    const targetOrderSection = el("section", { class: "tower-cfg-card" }, [
      el("h3", {}, ["打怪順序與撤退"]),
      el("label", { class: "check-chip" }, [
        el("input", {
          type: "checkbox", checked: draft.bossFirst !== false,
          onChange: e => { draft.bossFirst = e.target.checked; draftSupplies.bossFirst = e.target.checked; },
        }),
        "每層的 Boss、MVP 先打",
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
          onPick: id => { if (id) { draft.targetFirst = [...(draft.targetFirst || []), id]; render(); } },
        }),
      ]),
    ]);

    // ─── Card 2: 怪物控制（不打這隻、被打才還手） ───
    const monRules = Array.isArray(draft.monsters) ? draft.monsters : [];
    const setMonRules = next => {
      if (next.length) draft.monsters = next; else delete draft.monsters;
      render();
    };
    const monsterControlSection = el("section", { class: "tower-cfg-card" }, [
      el("h3", {}, [`怪物控制（不打這隻、被打才還手）${monRules.length ? `（${monRules.length}）` : ""}`]),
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
              flText ? el("p", { class: "hint tower-warn-text" }, [`${flText}要打倒牠才能上樓，全隊都不打會卡住。`]) : null,
            ]);
          }))
        : null,
      el("div", { class: "tower-cfg-subrow" }, [
        buildMonsterGroupSelect(towerInfo, {
          placeholder: "＋ 加入怪物（不打／被打才還手）…",
          excludeIds: monRules.map(r => r.monsterId),
          onPick: id => { if (id) setMonRules([...monRules, { monsterId: id, action: "ignore" }]); },
        }),
      ]),
    ]);

    // ─── Card 3: 藥水、坐下、泉水 ───
    const namesText = items => (items?.length ? items.map(itemLabel).join("、") : "（沒有）");
    const hasCondOnPotions = Boolean(draft.hpPotion.cond || draft.spPotion.cond || draft.buffPotion.cond || draft.sit.cond);
    const potionSection = el("section", { class: "tower-cfg-card" }, [
      el("h3", {}, ["藥水、坐下、泉水"]),
      el("div", { class: "tower-potion-lines" }, [
        el("div", { class: "tower-potion-row" }, [
          el("label", { class: "check-chip" }, [
            el("input", { type: "checkbox", checked: Boolean(draft.hpPotion.enabled), onChange: e => { draft.hpPotion.enabled = e.target.checked; } }),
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
            "（補帶",
            el("input", {
              type: "number", min: "0", max: "2000", class: "tower-xs-num",
              value: String(draftSupplies.hpPotionQty ?? 50),
              onChange: e => { draftSupplies.hpPotionQty = Math.max(0, Number(e.target.value) || 0); },
            }),
            "）",
          ]),
        ]),
        el("div", { class: "tower-potion-row" }, [
          el("label", { class: "check-chip" }, [
            el("input", { type: "checkbox", checked: Boolean(draft.spPotion.enabled), onChange: e => { draft.spPotion.enabled = e.target.checked; } }),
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
            "（補帶",
            el("input", {
              type: "number", min: "0", max: "2000", class: "tower-xs-num",
              value: String(draftSupplies.spPotionQty ?? 25),
              onChange: e => { draftSupplies.spPotionQty = Math.max(0, Number(e.target.value) || 0); },
            }),
            "）",
          ]),
        ]),
        el("div", { class: "tower-potion-row" }, [
          el("label", { class: "check-chip" }, [
            el("input", { type: "checkbox", checked: Boolean(draft.buffPotion.enabled), onChange: e => { draft.buffPotion.enabled = e.target.checked; } }),
            `增益藥水效果不在身上時就喝：${namesText(draft.buffPotion.items)}`,
          ]),
        ]),
        el("div", { class: "tower-potion-row" }, [
          el("label", { class: "check-chip" }, [
            el("input", { type: "checkbox", checked: Boolean(draft.sit.enabled), onChange: e => { draft.sit.enabled = e.target.checked; } }),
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
            el("div", { class: "tower-cond-block" }, [
              el("div", { class: "tower-cond-title" }, ["喝 HP 藥水"]),
              buildConditionBlocksEditor({ cond: draft.hpPotion.cond, onChange: c => { draft.hpPotion.cond = c; }, towerInfo, monsterMap, verb: "喝 HP 藥水" }),
            ]),
            el("div", { class: "tower-cond-block" }, [
              el("div", { class: "tower-cond-title" }, ["喝 SP 藥水"]),
              buildConditionBlocksEditor({ cond: draft.spPotion.cond, onChange: c => { draft.spPotion.cond = c; }, towerInfo, monsterMap, verb: "喝 SP 藥水" }),
            ]),
            el("div", { class: "tower-cond-block" }, [
              el("div", { class: "tower-cond-title" }, ["用增益藥水"]),
              buildConditionBlocksEditor({ cond: draft.buffPotion.cond, onChange: c => { draft.buffPotion.cond = c; }, towerInfo, monsterMap, verb: "用增益藥水" }),
            ]),
            el("div", { class: "tower-cond-block" }, [
              el("div", { class: "tower-cond-title" }, ["坐下"]),
              buildConditionBlocksEditor({ cond: draft.sit.cond, onChange: c => { draft.sit.cond = c; }, towerInfo, monsterMap, verb: "坐下" }),
            ]),
          ]),
        ]),
      ]),
    ]);

    // ─── Card 4: 藥水清單與回復 ───
    const renderOrderedItemList = (label, key, catalogList, onSyncSupply) => {
      const list = draft[key].items || [];
      const avail = catalogList.filter(p => !list.includes(p.id));
      return el("div", { class: "tower-cfg-subrow" }, [
        el("span", { class: "tower-list-label" }, [`${label}：`]),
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
              ...avail.map(p => el("option", { value: String(p.id) }, [`${p.name}${heldItemIds.has(p.id) ? "（身上有）" : ""}`])),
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
        el("span", {}, ["；回升"]),
        el("input", {
          type: "number", min: "0", max: "50", class: "tower-xs-num",
          value: String(draft.recovery.hysteresis ?? 5),
          onChange: e => { draft.recovery.hysteresis = Math.max(0, Math.min(50, Number(e.target.value) || 0)); },
        }),
        el("span", {}, ["% 再重啟"]),
      ]),
      hasAutoBerserkSkill
        ? el("label", { class: "check-chip" }, [
            el("input", { type: "checkbox", checked: draft.autoBerserk !== false, onChange: e => { draft.autoBerserk = e.target.checked; } }),
            "狂暴狀態：HP 25% 以下自動進入",
          ])
        : null,
    ]);

    // ─── Card 5: 撿東西 ───
    const lMode = currentLootMode(draft.loot);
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
        lootRadio("default", "卡片、稀有掉落與塔限定道具（預設）"),
        lootRadio("rare", "只撿卡片與稀有掉落"),
        lootRadio("idle", "照掛機設定的撿取清單"),
        lootRadio("all", "全部都撿"),
        lootRadio("off", "不撿"),
      ]),
    ]);

    // ─── Card 6: 解異常狀態道具與箭矢筒 ───
    const ownQuivers = draft.quivers !== undefined || draft.quiverBelow !== undefined;
    const activeQuivers = draft.quivers ?? member.snapshot?.config?.autoBuy?.quivers ?? [];
    const activeQuiverBelow = draft.quiverBelow ?? member.snapshot?.config?.autoBuy?.quiverBelow ?? 100;
    const quiverSection = quiverList.length
      ? el("details", { class: "tower-cfg-subdetails", open: ownQuivers }, [
          el("summary", {}, [`箭矢筒（箭矢少了就打開）${activeQuivers.length ? `（已勾 ${activeQuivers.length} 種）` : ""}`]),
          el("div", { class: "tower-cfg-details-body" }, [
            el("div", { class: "tower-cfg-subrow" }, [
              el("span", {}, ["少於"]),
              el("input", {
                type: "number", min: "0", max: "5000", class: "tower-id-input",
                value: String(activeQuiverBelow),
                onChange: e => {
                  draft.quivers = [...activeQuivers];
                  draft.quiverBelow = Math.max(0, Number(e.target.value) || 0);
                },
              }),
              el("span", {}, ["支就打開"]),
              ownQuivers
                ? el("button", { class: "btn btn-sm btn-ghost", type: "button", onClick: () => { delete draft.quivers; delete draft.quiverBelow; render(); } }, ["改回照掛機"])
                : null,
            ]),
            el("div", { class: "tower-check-strip" }, quiverList.map(q =>
              el("label", { class: "check-chip" }, [
                el("input", {
                  type: "checkbox", checked: activeQuivers.includes(q.arrowId),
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
          ]),
        ])
      : null;

    const cureSection = el("section", { class: "tower-cfg-card" }, [
      el("h3", {}, ["解異常狀態道具與箭矢筒"]),
      el("div", { class: "tower-check-strip" }, cureList.slice(0, 8).map(c =>
        el("label", { class: "check-chip" }, [
          el("input", {
            type: "checkbox", checked: (draft.cureItems || []).includes(c.id),
            onChange: e => {
              const set = new Set(draft.cureItems || []);
              if (e.target.checked) set.add(c.id); else set.delete(c.id);
              draft.cureItems = [...set];
            },
          }),
          `${c.name}${heldItemIds.has(c.id) ? "（有）" : ""}`,
        ]),
      )),
      quiverSection,
    ]);

    // ─── Section: 掛機技能 (exact in-game AutoSkillConfig layout!) ───
    const fullSkills = draft.skills.length >= AUTO_SKILL_MAX;
    const indicesOfUse = use => draft.skills.map((s, i) => (s.use === use ? i : -1)).filter(i => i >= 0);
    const moveSkillSameUse = (idx, dir) => {
      const same = indicesOfUse(draft.skills[idx].use);
      const pos = same.indexOf(idx);
      const swapPos = pos + dir;
      if (swapPos < 0 || swapPos >= same.length) return;
      const j = same[swapPos];
      [draft.skills[idx], draft.skills[j]] = [draft.skills[j], draft.skills[idx]];
      render();
    };

    const renderSkillRow = (idx, { ordered = false }) => {
      const rule = draft.skills[idx];
      const skInfo = learnedById.get(rule.skill);
      const maxLv = skInfo?.maxLv ?? Math.max(10, rule.lv || 1);
      const skName = skInfo?.name || rule.skill;
      const scope = supportScope[rule.skill] || null;
      const normTarget = rule.target === "self" ? "self" : (rule.target === "allies" ? "allies" : "");

      const songMeta = towerInfo?.songs?.[rule.skill] || null;
      let scopeControl = null;
      if (rule.use === "buff" || rule.use === "heal") {
        if (songMeta) {
          scopeControl = el("span", { class: "pill pill-accent" }, [
            songMeta.ensemble ? "合奏（雙人演奏）" : songMeta.enemy ? "獨奏（範圍對怪）" : "獨奏（隊友生效）",
          ]);
        } else if (rule.skill === "BD_ADAPTATION") {
          scopeControl = el("span", { class: "pill pill-soft" }, ["結束目前演奏"]);
        } else if (rule.skill === "BD_ENCORE") {
          scopeControl = el("span", { class: "pill pill-soft" }, ["重放上一首歌"]);
        } else if (!scope) {
          scopeControl = el("span", { class: "pill pill-soft" }, ["僅限自己"]);
        } else if (scope === "party") {
          scopeControl = el("span", { class: "pill pill-accent" }, ["全隊生效"]);
        } else if (scope === "others") {
          scopeControl = el("span", { class: "pill pill-accent" }, ["只對隊友"]);
        } else if (rule.use === "buff" && scope === "single") {
          const targetOpts = rule.skill === "PR_SUFFRAGIUM"
            ? [["", "只對隊友"], ["self", "只對自己"]]
            : rule.skill === "AS_ENCHANTPOISON"
              ? [["", "只對自己"], ["allies", "只對隊友"]]
              : [["", "自己優先，再給隊友"], ["allies", "只對隊友"], ["self", "只對自己"]];
          scopeControl = el("label", { class: "tower-inline-field" }, [
            "給誰",
            el("select", {
              class: "tower-mini-select",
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
            }, targetOpts.map(([v, label]) => el("option", { value: v, selected: normTarget === v }, [label]))),
          ]);
        }
      }

      const showAllyLv = rule.use === "buff" && Boolean(scope) && normTarget !== "self"
        && !(rule.skill === "AS_ENCHANTPOISON" && normTarget !== "allies");
      const showAllyPicker = (rule.use === "buff" || rule.use === "heal")
        && (scope === "single" || scope === "others")
        && normTarget !== "self"
        && !(rule.skill === "AS_ENCHANTPOISON" && normTarget !== "allies");
      const curAllyNames = rule.allyNames ?? (rule.allyName ? [rule.allyName] : []);

      // Threshold inline input matching AutoSkillConfig.tsx
      let thresholdEl = null;
      if (rule.use === "attack") {
        thresholdEl = el("label", { class: "tower-inline-field" }, [
          "SP ≥",
          el("input", {
            type: "number", min: "0", max: "100", class: "tower-xs-num",
            value: String(rule.percent ?? 10),
            onChange: e => { rule.percent = Math.max(0, Math.min(100, Number(e.target.value) || 0)); },
          }),
          "%",
        ]);
      } else if (rule.use === "heal") {
        thresholdEl = el("label", { class: "tower-inline-field" }, [
          rule.skill === "MO_ABSORBSPIRITS" ? "SP <" : "HP <",
          el("input", {
            type: "number", min: "1", max: "100", class: "tower-xs-num",
            value: String(rule.percent ?? 50),
            onChange: e => { rule.percent = Math.max(1, Math.min(100, Number(e.target.value) || 50)); },
          }),
          "%",
        ]);
      } else if (rule.use === "buff" && rule.skill !== "BD_ADAPTATION" && rule.skill !== "BD_ENCORE") {
        thresholdEl = el("label", { class: "tower-inline-field", title: "效果剩不到這麼多秒就提早補放；0 = 消失後才補" }, [
          "剩",
          el("input", {
            type: "number", min: "0", max: "600", class: "tower-xs-num",
            value: String(rule.cond?.refreshBeforeSec ?? 0),
            onChange: e => {
              const v = Math.max(0, Number(e.target.value) || 0);
              rule.cond = { ...(rule.cond || {}) };
              if (v > 0) rule.cond.refreshBeforeSec = v;
              else delete rule.cond.refreshBeforeSec;
              if (!Object.keys(rule.cond).length) delete rule.cond;
            },
          }),
          "秒補放",
        ]);
      }

      const selfSpEl = rule.use !== "attack"
        ? el("label", { class: "tower-inline-field", title: "自己 SP 至少此比例才放（留空不限）" }, [
            "自己 SP ≥",
            el("input", {
              type: "number", min: "0", max: "100", class: "tower-xs-num", placeholder: "0",
              value: rule.cond?.spAbove != null ? String(rule.cond.spAbove) : "",
              onChange: e => {
                rule.cond = { ...(rule.cond || {}) };
                if (e.target.value !== "") rule.cond.spAbove = Number(e.target.value);
                else delete rule.cond.spAbove;
                if (!Object.keys(rule.cond).length) delete rule.cond;
              },
            }),
            "%",
          ])
        : null;

      const sameOrder = ordered ? indicesOfUse(rule.use) : [];
      const orderPos = ordered ? sameOrder.indexOf(idx) : -1;

      return el("div", { class: `tower-sk-item${rule.enabled === false ? " is-disabled" : ""}` }, [
        el("div", { class: "tower-rule-main" }, [
          el("input", {
            type: "checkbox", checked: rule.enabled !== false, title: "啟用此規則",
            onChange: e => { rule.enabled = e.target.checked; render(); },
          }),
          el("strong", { class: "tower-sk-name" }, [skName]),
          el("label", { class: "tower-inline-field" }, [
            "Lv",
            el("input", {
              type: "number", min: "1", max: String(maxLv), class: "tower-xs-num",
              value: String(rule.lv ?? maxLv),
              onChange: e => { rule.lv = Math.max(1, Math.min(maxLv, Number(e.target.value) || 1)); },
            }),
          ]),
          scopeControl,
          showAllyLv
            ? el("label", { class: "tower-inline-field" }, [
                scope === "party" ? "全隊Lv" : "隊友Lv",
                el("select", {
                  class: "tower-mini-select",
                  onChange: e => {
                    if (e.target.value === "") delete rule.allyLv;
                    else rule.allyLv = Number(e.target.value);
                  },
                }, [
                  el("option", { value: "", selected: rule.allyLv == null }, [`沿用 Lv ${rule.lv}`]),
                  ...Array.from({ length: maxLv }, (_, k) =>
                    el("option", { value: String(k + 1), selected: rule.allyLv === k + 1 }, [`Lv ${k + 1}`]),
                  ),
                ]),
              ])
            : null,
          thresholdEl,
          selfSpEl,
          rule.use === "attack"
            ? el("select", {
                class: "tower-mini-select",
                onChange: e => {
                  if (e.target.value === "once") rule.repeat = "once";
                  else delete rule.repeat;
                  render();
                },
              }, [
                el("option", { value: "continuous", selected: rule.repeat !== "once" }, ["持續施放"]),
                el("option", { value: "once", selected: rule.repeat === "once" }, ["每隻怪只放一次"]),
              ])
            : null,
          rule.use === "attack" && rule.repeat !== "once"
            ? el("label", { class: "tower-inline-field", title: "同一隻怪最多嘗試施放幾次（留空不限）" }, [
                "最多試",
                el("input", {
                  type: "number", min: "1", max: "99", class: "tower-xs-num", placeholder: "不限",
                  value: rule.maxAttempts != null ? String(rule.maxAttempts) : "",
                  onChange: e => {
                    if (e.target.value) rule.maxAttempts = Math.max(1, Number(e.target.value));
                    else delete rule.maxAttempts;
                  },
                }),
                "次",
              ])
            : null,
          el("div", { class: "tower-rule-ops" }, [
            ordered
              ? el("button", { class: "btn btn-sm btn-ghost", type: "button", disabled: orderPos <= 0, onClick: () => moveSkillSameUse(idx, -1) }, ["▲"])
              : null,
            ordered
              ? el("button", { class: "btn btn-sm btn-ghost", type: "button", disabled: orderPos >= sameOrder.length - 1, onClick: () => moveSkillSameUse(idx, 1) }, ["▼"])
              : null,
            el("button", {
              class: "btn btn-sm btn-danger-ghost", type: "button", title: "移除規則",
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
        buildConditionBlocksEditor({
          cond: rule.cond,
          onChange: nextCond => {
            const preserved = {};
            if (rule.cond?.refreshBeforeSec != null) preserved.refreshBeforeSec = rule.cond.refreshBeforeSec;
            if (rule.use !== "attack" && rule.cond?.spAbove != null) preserved.spAbove = rule.cond.spAbove;
            const merged = { ...preserved, ...(nextCond || {}) };
            if (Object.keys(merged).length) rule.cond = merged;
            else delete rule.cond;
          },
          towerInfo,
          monsterMap,
          verb: "施放",
          excludeKeys: rule.use === "attack" ? [] : ["spAbove"],
        }),
      ]);
    };

    // Sub-section 1: 攻擊技能（依順序）+ 新增攻擊技能列
    const atkIndices = indicesOfUse("attack");
    const attackLearned = learned.filter(s => purposeOfSkill(s, towerInfo) === "attack" || s.attack);
    const attackSubsection = el("div", { class: "tower-sk-sub tower-sk-attack" }, [
      el("h4", {}, ["攻擊技能（依順序）"]),
      atkIndices.length
        ? el("div", { class: "tower-sk-list" }, atkIndices.map(i => renderSkillRow(i, { ordered: true })))
        : el("p", { class: "hint" }, [draft.skillOnly ? "只用技能模式必須加入並啟用攻擊技能。" : "沒有選擇：只用普通攻擊。"]),
      el("div", { class: "tower-sk-addbar" }, [
        el("span", { class: "hint" }, ["對"]),
        buildMonsterGroupSelect(towerInfo, {
          placeholder: "所有怪物（通用設定）",
          value: addingAtkMonster,
          onPick: id => { addingAtkMonster = id ? String(id) : ""; },
        }),
        el("select", {
          class: "tower-mini-select",
          onChange: e => {
            addingAtkSkill = e.target.value;
            addingAtkLv = learnedById.get(addingAtkSkill)?.maxLv ?? 1;
            render();
          },
        }, [
          el("option", { value: "", selected: !addingAtkSkill }, ["— 選擇攻擊技能 —"]),
          ...attackLearned.map(s => el("option", { value: s.id, selected: addingAtkSkill === s.id }, [`${s.name} (Lv.${s.maxLv})`])),
        ]),
        el("label", { class: "tower-inline-field" }, [
          "Lv",
          el("input", {
            type: "number", min: "1", max: String(learnedById.get(addingAtkSkill)?.maxLv ?? 10),
            class: "tower-xs-num", disabled: !addingAtkSkill,
            value: String(addingAtkLv),
            onChange: e => { addingAtkLv = Math.max(1, Number(e.target.value) || 1); },
          }),
        ]),
        el("select", {
          class: "tower-mini-select",
          onChange: e => { addingAtkRepeat = e.target.value; },
        }, [
          el("option", { value: "continuous", selected: addingAtkRepeat !== "once" }, ["持續施放"]),
          el("option", { value: "once", selected: addingAtkRepeat === "once" }, ["每隻怪只放一次"]),
        ]),
        el("button", {
          type: "button", class: "btn btn-sm btn-primary",
          disabled: !addingAtkSkill || fullSkills,
          onClick: () => {
            if (!addingAtkSkill || fullSkills) return;
            const maxL = learnedById.get(addingAtkSkill)?.maxLv ?? 10;
            draft.skills.push({
              skill: addingAtkSkill,
              lv: Math.max(1, Math.min(maxL, addingAtkLv || maxL)),
              use: "attack",
              percent: DEFAULT_PERCENT.attack,
              ...(addingAtkRepeat === "once" ? { repeat: "once" } : {}),
              ...(addingAtkMonster ? { cond: { monsters: [Number(addingAtkMonster)] } } : {}),
              enabled: true,
            });
            addingAtkSkill = "";
            addingAtkMonster = "";
            render();
          },
        }, ["＋ 新增規則"]),
      ]),
    ]);

    // Helper banner for Bard/Dancer solo + ensemble song rotation (獨奏／合奏輪唱)
    const songsMeta = towerInfo?.songs || {};
    const isSoloBuffSong = id => {
      const sm = songsMeta[id];
      return Boolean(sm && !sm.ensemble && !sm.enemy);
    };
    const isEnsembleBuffSong = id => {
      const sm = songsMeta[id];
      return Boolean(sm && sm.ensemble && !sm.enemy);
    };
    const isContinuousEnsemble = id => {
      const sm = songsMeta[id];
      return Boolean(sm && sm.ensemble && sm.enemy);
    };
    const isRotatableBuffSong = id => isSoloBuffSong(id) || isEnsembleBuffSong(id);
    const learnedBuffSongs = learned.filter(s => isRotatableBuffSong(s.id));
    const enabledSoloSongRules = draft.skills.filter(r => r.use === "buff" && r.enabled !== false && isSoloBuffSong(r.skill));
    const enabledEnsembleBuffRules = draft.skills.filter(r => r.use === "buff" && r.enabled !== false && isEnsembleBuffSong(r.skill));
    const enabledContinuousEnsembleRules = draft.skills.filter(r => r.use === "buff" && r.enabled !== false && isContinuousEnsemble(r.skill));
    const enabledBuffSongRules = [...enabledEnsembleBuffRules, ...enabledSoloSongRules];

    const buildSoloRotationBanner = () => {
      const hasAnyEnsembleEnabled = enabledEnsembleBuffRules.length > 0 || enabledContinuousEnsembleRules.length > 0;
      if (learnedBuffSongs.length < 2 && enabledBuffSongRules.length < 2 && !hasAnyEnsembleEnabled) return null;

      const adaptRule = draft.skills.find(r => r.use === "buff" && r.enabled !== false && r.skill === "BD_ADAPTATION");
      const adaptSec = Number(adaptRule?.cond?.performingSec ?? 0);
      const hasAdaptLearned = (member.snapshot?.character?.skills?.BD_ADAPTATION ?? 0) > 0;

      // Ensemble trap #1: non-performers ensembles (齊格弗里德/戰鼓/觸媒/尼貝隆根) using allyAnyLacks will ALWAYS trigger
      // because the ensemble partner never receives the buff -> infinite loop hogging both performers!
      const ensemblesWithAnyLacksTrap = enabledEnsembleBuffRules.filter(r => {
        const sm = songsMeta[r.skill];
        const anyLacks = Array.isArray(r.cond?.allyAnyLacks) ? r.cond.allyAnyLacks : [];
        return !sm?.performers && anyLacks.includes(r.skill);
      });
      const ensemblesMissingLacks = enabledEnsembleBuffRules.filter(r => {
        const sm = songsMeta[r.skill];
        const lacks = Array.isArray(r.cond?.allyLacks) ? r.cond.allyLacks : [];
        const anyLacks = Array.isArray(r.cond?.allyAnyLacks) ? r.cond.allyAnyLacks : [];
        if (sm?.performers) return !lacks.includes(r.skill) && !anyLacks.includes(r.skill);
        return !lacks.includes(r.skill);
      });
      const solosMissingCond = enabledSoloSongRules.filter(r => {
        const lacks = Array.isArray(r.cond?.allyLacks) ? r.cond.allyLacks : [];
        const anyLacks = Array.isArray(r.cond?.allyAnyLacks) ? r.cond.allyAnyLacks : [];
        return !lacks.includes(r.skill) && !anyLacks.includes(r.skill);
      });

      // Ensemble trap #2: check party prerequisites (opposite partner exists, partner learned the skill, >= 3 members, and partner leader conflict)
      const partnerWarnings = [];
      const myJob = member.snapshot?.character?.job || "";
      const isBardClass = j => j === "bard" || j === "clown";
      const isDancerClass = j => j === "dancer" || j === "gypsy";
      const wantPartner = isBardClass(myJob) ? isDancerClass : (isDancerClass(myJob) ? isBardClass : null);
      const allParty = ctx.getParty();
      const oppositePartners = wantPartner
        ? allParty.filter(m => m && m.id !== member.id && wantPartner(m.snapshot?.character?.job || ""))
        : [];
      const allEnabledEnsembles = [...enabledEnsembleBuffRules, ...enabledContinuousEnsembleRules];
      if (allEnabledEnsembles.length) {
        if (wantPartner && !oppositePartners.length) {
          const needRole = isBardClass(myJob) ? "舞孃／冷豔舞姬" : "吟遊詩人／搞笑藝人";
          partnerWarnings.push(`目前隊伍裡沒有同隊的「${needRole}」，合奏無法發動！`);
        } else if (oppositePartners.length) {
          for (const r of allEnabledEnsembles) {
            const learnedByPartner = oppositePartners.some(p => (p.snapshot?.character?.skills?.[r.skill] ?? 0) > 0);
            if (!learnedByPartner) {
              const sName = learnedById.get(r.skill)?.name || statusLabelOf(r.skill, towerInfo);
              const pNames = oppositePartners.map(p => p.name).join("、");
              partnerWarnings.push(`搭檔「${pNames}」尚未在技能配點學習合奏「${sName}」，合奏無法發動！（搭檔只需點出該合奏技能即可自動跟唱，不需在搭檔掛機設定勾選）`);
            }
          }
        }
        const needThird = enabledEnsembleBuffRules.filter(r => !songsMeta[r.skill]?.performers);
        if (needThird.length && allParty.length < 3) {
          const sNames = needThird.map(r => learnedById.get(r.skill)?.name || statusLabelOf(r.skill, towerInfo)).join("、");
          partnerWarnings.push(`目前隊伍僅 ${allParty.length} 人：合奏「${sNames}」不給兩位演奏者自己，需至少 3 人（有第 3 位隊友）才會發動！`);
        }
      }
      for (const mate of allParty) {
        if (!mate || mate.id === member.id) continue;
        const mSkills = Array.isArray(mate.towerSettings?.skills) ? mate.towerSettings.skills : [];
        const mateEnsembles = mSkills.filter(r => r.use === "buff" && r.enabled !== false && songsMeta[r.skill]?.ensemble);
        if (!mateEnsembles.length) continue;
        const mateAdapt = mSkills.find(r => r.use === "buff" && r.enabled !== false && r.skill === "BD_ADAPTATION");
        const mateAdaptSec = Number(mateAdapt?.cond?.performingSec ?? 0);
        const mateEnsNames = mateEnsembles.map(r => statusLabelOf(r.skill, towerInfo)).join("、");
        if (!mateAdapt || mateAdaptSec < 3) {
          partnerWarnings.push(
            `隊友「${mate.name}」有勾選合奏（${mateEnsNames}）但未設定「臨機應變（演奏已超過 ≥ 3 秒）」！若由對方先發起合奏，本角色會變成搭檔（合奏由搭檔決定）無法中斷而整段獨佔；請改為只讓其中一人勾選合奏規則，或兩人都套用輪唱設定。`,
          );
        } else if (enabledEnsembleBuffRules.some(r => mateEnsembles.some(me => me.skill === r.skill))) {
          partnerWarnings.push(
            `隊友「${mate.name}」也勾選了相同合奏（${mateEnsNames}）。合奏只需「主導者一方」勾選規則，搭檔只要有學技能就會自動加入，避免兩邊搶著發起合奏。`,
          );
        }
      }
      if (adaptRule && adaptSec >= 3 && enabledBuffSongRules.length >= 2 && enabledBuffSongRules.length * (adaptSec + 1) > 20) {
        partnerWarnings.push(
          `目前共 ${enabledBuffSongRules.length} 首輪唱 × 臨機應變 ${adaptSec} 秒已超過 20 秒殘留期，最後一首唱完前第一首可能先中斷；建議將臨機應變改為 3～4 秒（最多可穩定重疊 4 首）。`,
        );
      }

      // Ensemble trap #3: continuous/enemy ensembles (月光水車/海羅默德/洛奇/永遠的混沌/搖籃曲) have no 20s party buff linger
      const continuousWarnings = [];
      if (enabledContinuousEnsembleRules.length && (enabledBuffSongRules.length > 0 || adaptRule)) {
        const contNames = enabledContinuousEnsembleRules.map(r => learnedById.get(r.skill)?.name || r.skill).join("、");
        continuousWarnings.push(
          `「${contNames}」屬於持續型／對怪合奏，沒有 20 秒殘留效果（中斷就立刻消失）。若未加「樓層／Boss」條件，會和輪唱衝突或一直被臨機應變中斷。`,
        );
      }

      const needsRotation = enabledBuffSongRules.length >= 2 || enabledEnsembleBuffRules.length >= 1;
      const partySupportOff = draft.partySupport === false;

      if (!needsRotation) {
        if (!continuousWarnings.length && !partnerWarnings.length) {
          return el("div", { class: "tower-carry-notes", role: "note" }, [
            el("strong", {}, ["♪ 歌舞輪唱提示："]),
            el("span", {}, [
              "若要輪唱多首獨奏或搭配合奏（不死神齊格弗里德／戰鼓震天等），勾選對應歌舞後即可在此一鍵套用輪唱條件（合奏會自動使用「隊友身上沒有」避免搭檔沒吃到而無限獨佔）。",
            ]),
          ]);
        }
        return el("div", { class: "tower-carry-notes", role: "note" }, [
          el("strong", {}, ["♪ 合奏提醒："]),
          el("ul", {}, [...partnerWarnings, ...continuousWarnings].map(w => el("li", {}, [w]))),
        ]);
      }

      const songNames = enabledBuffSongRules.map(r => learnedById.get(r.skill)?.name || r.skill).join(" → ");
      const missingReasons = [];
      if (!hasAdaptLearned && !adaptRule) missingReasons.push("角色尚未學會「臨機應變」Lv.1（無法中斷目前演奏，會一直獨佔到時間結束）");
      else if (!adaptRule) missingReasons.push("尚未啟用「臨機應變」（沒有中斷機制，合奏／獨奏會一直獨佔無法輪唱）");
      else if (adaptSec < 3) missingReasons.push(`「臨機應變」需設條件「演奏已超過 ≥ 3 秒」（目前 ${adaptSec || "未設"}；前 3 秒引擎禁止中斷）`);

      if (ensemblesWithAnyLacksTrap.length) {
        const trapNames = ensemblesWithAnyLacksTrap.map(r => learnedById.get(r.skill)?.name || r.skill).join("、");
        missingReasons.push(`⚠ 合奏「${trapNames}」不可用「有隊友身上沒有（allyAnyLacks）」：合奏搭檔身上永遠不會有該效果，會導致中斷後立刻重唱並獨佔兩人！請改用「隊友身上沒有（allyLacks）」`);
      }
      if (ensemblesMissingLacks.length) {
        const missEns = ensemblesMissingLacks.map(r => learnedById.get(r.skill)?.name || r.skill).join("、");
        missingReasons.push(`合奏「${missEns}」尚未設「隊友身上沒有（allyLacks）」，中斷後會立刻重唱合奏並獨佔兩人`);
      }
      if (solosMissingCond.length) {
        const missSolo = solosMissingCond.map(r => learnedById.get(r.skill)?.name || r.skill).join("、");
        missingReasons.push(`獨奏「${missSolo}」尚未設「有隊友身上沒有」或「隊友身上沒有」，中斷後只會重唱第一首`);
      }
      if (partySupportOff) missingReasons.push("未勾選「幫隊友補血、加狀態」（歌舞只對隊友生效）");

      const isSelfReady = missingReasons.length === 0;
      if (isSelfReady && !partnerWarnings.length && !continuousWarnings.length) {
        return el("div", { class: "tower-cfg-msg is-ok", role: "status" }, [
          `♪ 歌舞輪唱已就緒（${songNames}；臨機應變 ${adaptSec} 秒中斷，殘留 20 秒疊加）`,
        ]);
      }

      const allNotices = [...missingReasons, ...partnerWarnings, ...continuousWarnings];
      return el("div", { class: "tower-carry-notes", role: "note" }, [
        el("strong", {}, [
          isSelfReady
            ? `♪ 本角色輪唱已就緒（${songNames}），但請注意以下合奏衝突：`
            : `♪ 偵測到歌舞輪唱設定不完整（合奏或第一首歌會一直獨佔）：`,
        ]),
        el("ul", {}, allNotices.map(r => el("li", {}, [r]))),
        !isSelfReady && hasAdaptLearned
          ? el("button", {
              type: "button",
              class: "btn btn-sm btn-primary",
              onClick: () => {
                draft.partySupport = true;
                draftSupplies.partySupport = true;
                const existingAdapt = draft.skills.find(r => r.use === "buff" && r.skill === "BD_ADAPTATION");
                if (existingAdapt) {
                  existingAdapt.enabled = true;
                  existingAdapt.lv = Math.max(1, existingAdapt.lv || 1);
                  const prevSec = Number(existingAdapt.cond?.performingSec ?? 0);
                  existingAdapt.cond = { ...(existingAdapt.cond || {}), performingSec: prevSec >= 3 ? prevSec : 4 };
                } else if (draft.skills.length < AUTO_SKILL_MAX) {
                  draft.skills.unshift({
                    skill: "BD_ADAPTATION",
                    lv: 1,
                    use: "buff",
                    percent: 0,
                    cond: { performingSec: 4 },
                    enabled: true,
                  });
                }
                // For ensembles: MUST use allyLacks (and strip allyAnyLacks self-id trap!)
                for (const r of enabledEnsembleBuffRules) {
                  const nextCond = { ...(r.cond || {}) };
                  if (Array.isArray(nextCond.allyAnyLacks)) {
                    const filtered = nextCond.allyAnyLacks.filter(x => x !== r.skill);
                    if (filtered.length) nextCond.allyAnyLacks = filtered;
                    else delete nextCond.allyAnyLacks;
                  }
                  const lacks = Array.isArray(nextCond.allyLacks) ? nextCond.allyLacks : [];
                  if (!lacks.includes(r.skill)) nextCond.allyLacks = [...lacks, r.skill];
                  r.cond = nextCond;
                }
                // For solo songs: use allyAnyLacks if neither allyLacks nor allyAnyLacks is set
                for (const r of enabledSoloSongRules) {
                  const lacks = Array.isArray(r.cond?.allyLacks) ? r.cond.allyLacks : [];
                  const anyLacks = Array.isArray(r.cond?.allyAnyLacks) ? r.cond.allyAnyLacks : [];
                  if (!lacks.includes(r.skill) && !anyLacks.includes(r.skill)) {
                    r.cond = { ...(r.cond || {}), allyAnyLacks: [...anyLacks, r.skill] };
                  }
                }
                // Ensure continuous/enemy ensembles sit AFTER rotatable buff songs so buff songs get cast first
                const contSet = new Set(enabledContinuousEnsembleRules);
                if (contSet.size) {
                  draft.skills = [
                    ...draft.skills.filter(r => !contSet.has(r)),
                    ...draft.skills.filter(r => contSet.has(r)),
                  ];
                }
                inlineMsg = {
                  ok: true,
                  text: `已一鍵套用歌舞輪唱條件（${songNames}；臨機應變 4 秒＋合奏設「隊友身上沒有」／獨奏設「有隊友身上沒有」），記得按「儲存」。`,
                };
                render();
              },
            }, ["♪ 一鍵套用歌舞輪唱（臨機應變 4 秒＋合奏／獨奏自動切換）"])
          : (!isSelfReady ? el("span", { class: "hint" }, ["請先到角色技能配點學習「臨機應變」Lv.1，即可中斷並輪唱。"]) : null),
      ]);
    };

    // Sub-section 2 & 3: 輔助與設置技能（勾選清單）｜ 回復技能（勾選清單）
    const renderCheckSkillSection = (use, title, hintText) => {
      const candidates = learned.filter(s => purposeOfSkill(s, towerInfo) === use || (use === "heal" && s.id in HEAL_TOO));
      // Include any already-configured skill rules of this `use` even if not in learned list
      const extraIds = [...new Set(draft.skills.filter(r => r.use === use && !candidates.some(c => c.id === r.skill)).map(r => r.skill))];
      const allCand = [
        ...candidates,
        ...extraIds.map(id => ({ id, name: id, maxLv: 10 })),
      ];

      return el("div", { class: "tower-sk-sub" }, [
        el("h4", {}, [title]),
        el("p", { class: "hint" }, [hintText]),
        use === "buff" ? buildSoloRotationBanner() : null,
        allCand.length
          ? el("div", { class: "tower-sk-checklist" }, allCand.map(s => {
              const idxs = draft.skills.map((r, i) => (r.skill === s.id && r.use === use ? i : -1)).filter(i => i >= 0);
              if (!idxs.length) {
                return el("div", { class: "tower-sk-unchecked" }, [
                  el("label", { class: "check-chip" }, [
                    el("input", {
                      type: "checkbox", checked: false, disabled: fullSkills,
                      onChange: () => {
                        const newRule = {
                          skill: s.id,
                          lv: s.maxLv,
                          use,
                          percent: DEFAULT_PERCENT[use],
                          enabled: true,
                        };
                        // If rotation mode (BD_ADAPTATION with performingSec >= 3) is already active,
                        // auto-populate the right condition for newly checked buff songs (ensemble -> allyLacks, solo -> allyAnyLacks)
                        if (use === "buff") {
                          const activeAdapt = draft.skills.find(r => r.use === "buff" && r.enabled !== false && r.skill === "BD_ADAPTATION" && Number(r.cond?.performingSec ?? 0) >= 3);
                          if (activeAdapt) {
                            if (isEnsembleBuffSong(s.id)) newRule.cond = { allyLacks: [s.id] };
                            else if (isSoloBuffSong(s.id)) newRule.cond = { allyAnyLacks: [s.id] };
                          }
                        }
                        draft.skills.push(newRule);
                        render();
                      },
                    }),
                    `${s.name}${use === "heal" && HEAL_TOO[s.id] ? HEAL_TOO[s.id] : ""}`,
                  ]),
                ]);
              }
              const canAddMore = use === "buff" && supportScope[s.id] === "single" && !fullSkills;
              const isSongRow = use === "buff" && Boolean(songsMeta[s.id]);
              return el("div", { class: "tower-sk-checked-group" }, [
                ...idxs.map(i => renderSkillRow(i, { ordered: isSongRow })),
                canAddMore
                  ? el("button", {
                      type: "button", class: "btn btn-sm btn-ghost tower-sk-more-btn",
                      onClick: () => {
                        const same = idxs.map(i => draft.skills[i]);
                        const nextTarget = s.id === "PR_SUFFRAGIUM"
                          ? (same.some(r => r.target === "self") ? undefined : "self")
                          : "allies";
                        draft.skills.push({
                          skill: s.id,
                          lv: s.maxLv,
                          use: "buff",
                          percent: 0,
                          ...(nextTarget ? { target: nextTarget } : {}),
                          enabled: true,
                        });
                        render();
                      },
                    }, [`＋ 再加一條 ${s.name} 規則（給不同對象）`])
                  : null,
              ]);
            }))
          : el("p", { class: "hint" }, ["沒有已學會的技能。"]),
      ]);
    };

    const skillsSection = el("section", { class: "tower-cfg-card tower-cfg-wide" }, [
      el("div", { class: "tower-cfg-section-head" }, [
        el("h3", {}, [`掛機技能（已設定 ${draft.skills.length} / ${AUTO_SKILL_MAX} 筆）`]),
        el("div", { class: "tower-cfg-subrow" }, [
          el("label", { class: "check-chip" }, [
            el("input", { type: "checkbox", checked: Boolean(draft.skillOnly), onChange: e => { draft.skillOnly = e.target.checked; draftSupplies.skillOnly = e.target.checked; render(); } }),
            "只用技能（不普攻）",
          ]),
          el("label", { class: "check-chip" }, [
            el("input", { type: "checkbox", checked: draft.partyAssist !== false, onChange: e => { draft.partyAssist = e.target.checked; draftSupplies.partyAssist = e.target.checked; render(); } }),
            "協助隊友打同一隻",
          ]),
          el("label", { class: "check-chip" }, [
            el("input", { type: "checkbox", checked: draft.partySupport !== false, onChange: e => { draft.partySupport = e.target.checked; draftSupplies.partySupport = e.target.checked; } }),
            "幫隊友補血、加狀態",
          ]),
        ]),
      ]),
      draft.partyAssist !== false && teammates.length
        ? buildAllyMultiPicker(draft.partyAssistNames || [], next => {
            if (next.length) draft.partyAssistNames = next;
            else delete draft.partyAssistNames;
            render();
          }, "只幫這些隊友打（不勾＝全部）：")
        : null,
      attackSubsection,
      el("div", { class: "tower-sk-2col" }, [
        renderCheckSkillSection("buff", "輔助與設置技能（自動維持）", "勾選即可啟用；效果快結束或消失時自動補放。"),
        renderCheckSkillSection("heal", "回復技能", "HP 低於門檻時自動補血或解異常（支援組隊隊友）。"),
      ]),
    ]);

    // ─── Section: 自動換裝 (matches EquipRuleTable.tsx + Studio Recorded Gear & Loadouts) ───
    const { bySlot: recordedBySlot, currentBySlot } = collectRecordedGearBySlot(member);
    const savedLoadouts = ctx.getSavedGearLoadouts?.() || [];
    const bagByUid = new Map(bagEquips.map(b => [b.uid, b]));
    const bagMatchesSlot = (b, slot) => {
      if (!b.slots?.length) return true;
      if (slot === "weapon") return b.slots.includes("weapon");
      if (slot === "shield") return b.slots.includes("shield") || b.slots.includes("weapon");
      return !b.slots.includes("weapon") && !b.slots.includes("shield");
    };
    const recordCurrentMemberGear = () => {
      let count = 0;
      for (const [slot, spec] of Object.entries(currentBySlot)) {
        if (!spec?.itemId) continue;
        if (ctx.recordSlotGear?.(slot, spec, { pin: true })) count++;
      }
      inlineMsg = count > 0
        ? `已將「${member.name}」目前穿戴的 ${count} 件裝備（含精煉與卡片）加入記錄裝備！`
        : `目前穿戴的裝備都已在記錄裝備中，或尚未載入裝備資料庫。`;
      render();
    };
    const addDefaultCurrentGearRule = () => {
      const nextRule = { enabled: true };
      if (currentBySlot.weapon) nextRule.weaponItem = cleanGearSpec(currentBySlot.weapon);
      if (currentBySlot.shield) nextRule.shieldItem = cleanGearSpec(currentBySlot.shield);
      const otherItems = [];
      for (const slot of GEAR_OTHER_SLOTS) {
        if (currentBySlot[slot]) otherItems.push(cleanGearSpec(currentBySlot[slot]));
      }
      if (otherItems.length) nextRule.gearItems = otherItems;
      const curAmmo = member.scenario?.ammoItemId || (() => {
        const uid = member.snapshot?.equipment?.ammo;
        return uid != null ? member.snapshot?.inventory?.find(i => i.uid === uid)?.itemId : undefined;
      })();
      if (curAmmo) nextRule.ammoId = curAmmo;
      draft.equipRules.push(nextRule);
      inlineMsg = `已將「${member.name}」目前的整套配裝加入最下方作為平常裝備規則。`;
      render();
    };

    const toggleArrVal = (arr, v) => (arr?.includes(v) ? arr.filter(x => x !== v) : [...(arr ?? []), v]);
    const equipRows = draft.equipRules.map((rule, idx) => {
      const noCond = !rule.whileSitting && !rule.monsters?.length && !rule.elements?.length && !rule.elementLevels?.length && !rule.races?.length && !rule.sizes?.length;

      const buildWeaponOrShieldSelect = (slot, uidProp, itemProp, placeholder) => {
        const recList = recordedBySlot[slot] || [];
        const bagList = bagEquips.filter(b => bagMatchesSlot(b, slot));
        const curItemKey = rule[itemProp]?.itemId ? `rec:${gearSpecKey(rule[itemProp])}` : "";
        const curUidKey = !curItemKey && rule[uidProp] ? `uid:${rule[uidProp]}` : "";
        const curVal = curItemKey || curUidKey;
        const recKeyMap = new Map(recList.map(r => [`rec:${r.key}`, r]));
        const hasCustomItem = Boolean(curItemKey && !recKeyMap.has(curItemKey));

        return el("select", {
          class: "tower-mini-select",
          onChange: e => {
            const val = e.target.value;
            if (!val) {
              delete rule[uidProp];
              delete rule[itemProp];
            } else if (val.startsWith("rec:")) {
              const picked = recKeyMap.get(val);
              if (picked) {
                rule[itemProp] = cleanGearSpec(picked);
                delete rule[uidProp];
              }
            } else if (val.startsWith("uid:")) {
              const uid = Number(val.slice(4));
              if (uid > 0) {
                rule[uidProp] = uid;
                delete rule[itemProp];
              }
            }
            render();
          },
        }, [
          el("option", { value: "", selected: !curVal }, [placeholder]),
          hasCustomItem
            ? el("option", { value: curItemKey, selected: true }, [`指定：${formatGearSpecLabel(rule[itemProp])}`])
            : null,
          recList.length
            ? el("optgroup", { label: "★ 記錄裝備／身上裝備（含精煉與插卡）" }, recList.map(r => {
                const tag = r.pinned ? "★ " : (r.isCurrent ? "目前：" : "");
                return el("option", { value: `rec:${r.key}`, selected: curVal === `rec:${r.key}` }, [
                  `${tag}${formatGearSpecLabel(r)}`,
                ]);
              }))
            : null,
          bagList.length
            ? el("optgroup", { label: "背包現有裝備" }, bagList.map(b =>
                el("option", { value: `uid:${b.uid}`, selected: curVal === `uid:${b.uid}` }, [b.label]),
              ))
            : null,
        ]);
      };

      const ruleGearItems = Array.isArray(rule.gearItems) ? rule.gearItems : [];
      const ruleGearUids = Array.isArray(rule.gear) ? rule.gear : [];
      const otherBagList = bagEquips.filter(b => bagMatchesSlot(b, "other"));

      const addOtherGearSelect = () => {
        const recOptionMap = new Map();
        const slotGroups = [];
        for (const slot of GEAR_OTHER_SLOTS) {
          if (slot === "accessory2") continue; // accessory1 already merges accessory1 & accessory2 memory
          const list = recordedBySlot[slot] || [];
          if (!list.length) continue;
          const groupLabel = slot === "accessory1" ? "★ 記錄：飾品" : `★ 記錄：${EQUIP_SLOT_LABEL[slot]}`;
          const opts = list.map(r => {
            const val = `rec:${slot}:${r.key}`;
            recOptionMap.set(val, { slot, spec: cleanGearSpec(r) });
            const tag = r.pinned ? "★ " : (r.isCurrent ? "目前：" : "");
            return el("option", { value: val }, [`${tag}${formatGearSpecLabel(r)}`]);
          });
          slotGroups.push(el("optgroup", { label: groupLabel }, opts));
        }
        if (otherBagList.length) {
          slotGroups.push(el("optgroup", { label: "背包防具／頭飾／飾品" }, otherBagList.map(b =>
            el("option", { value: `uid:${b.uid}` }, [b.label]),
          )));
        }
        return el("select", {
          class: "tower-mini-select",
          onChange: e => {
            const val = e.target.value;
            e.target.value = "";
            if (!val) return;
            if (val.startsWith("rec:")) {
              const entry = recOptionMap.get(val);
              if (!entry?.spec) return;
              const next = [...ruleGearItems];
              const isAcc = entry.slot === "accessory1" || entry.slot === "accessory2";
              const newKey = gearSpecKey(entry.spec);
              if (next.some(x => gearSpecKey(x) === newKey)) return;
              // Replace previous piece in same non-accessory slot so rule stays clean
              const filtered = isAcc
                ? next
                : next.filter(x => (ctx.getItemDef?.(x.itemId)?.slots?.[0] || "") !== entry.slot);
              filtered.push(entry.spec);
              rule.gearItems = filtered;
              render();
            } else if (val.startsWith("uid:")) {
              const uid = Number(val.slice(4));
              if (uid > 0 && !ruleGearUids.includes(uid)) {
                rule.gear = [...ruleGearUids, uid];
                render();
              }
            }
          },
        }, [
          el("option", { value: "" }, ["＋ 加入防具／飾品（記錄或背包）…"]),
          ...slotGroups,
        ]);
      };

      const applyLoadoutSelect = savedLoadouts.length
        ? el("select", {
            class: "tower-mini-select",
            onChange: e => {
              const lid = e.target.value;
              e.target.value = "";
              const lo = savedLoadouts.find(x => x.id === lid);
              if (!lo?.overrides) return;
              const nextGearItems = [];
              for (const [slot, patch] of Object.entries(lo.overrides)) {
                if (!patch?.itemId) continue;
                const clean = cleanGearSpec(patch);
                if (!clean) continue;
                if (slot === "weapon") { rule.weaponItem = clean; delete rule.weapon; }
                else if (slot === "shield") { rule.shieldItem = clean; delete rule.shield; }
                else nextGearItems.push(clean);
              }
              if (nextGearItems.length) {
                rule.gearItems = nextGearItems;
                delete rule.gear;
              }
              inlineMsg = `已將裝備組「${lo.name}」套用至第 ${idx + 1} 條換裝規則。`;
              render();
            },
          }, [
            el("option", { value: "" }, ["＋ 套用已存裝備組…"]),
            ...savedLoadouts.map(lo => el("option", { value: lo.id }, [lo.name])),
          ])
        : null;

      return el("div", { class: `tower-rule-row${rule.enabled === false ? " is-disabled" : ""}` }, [
        el("div", { class: "tower-rule-main" }, [
          el("strong", {}, [`第 ${idx + 1} 條`]),
          el("label", { class: "check-chip" }, [
            el("input", { type: "checkbox", checked: rule.enabled !== false, onChange: e => { rule.enabled = e.target.checked; render(); } }),
            "啟用",
          ]),
          el("label", { class: "check-chip" }, [
            el("input", { type: "checkbox", checked: Boolean(rule.whileSitting), onChange: e => { if (e.target.checked) rule.whileSitting = true; else delete rule.whileSitting; render(); } }),
            "坐下時",
          ]),
          el("span", { class: "hint" }, [rule.whileSitting ? "（坐下時套用，不看怪物）" : (noCond ? "（無條件：所有怪物／預設裝備）" : "")]),
          el("div", { class: "tower-rule-ops" }, [
            el("button", { class: "btn btn-sm btn-ghost", type: "button", disabled: idx === 0, onClick: () => { [draft.equipRules[idx - 1], draft.equipRules[idx]] = [draft.equipRules[idx], draft.equipRules[idx - 1]]; render(); } }, ["▲"]),
            el("button", { class: "btn btn-sm btn-ghost", type: "button", disabled: idx === draft.equipRules.length - 1, onClick: () => { [draft.equipRules[idx + 1], draft.equipRules[idx]] = [draft.equipRules[idx], draft.equipRules[idx + 1]]; render(); } }, ["▼"]),
            el("button", { class: "btn btn-sm btn-danger-ghost", type: "button", onClick: () => { draft.equipRules.splice(idx, 1); render(); } }, ["✕"]),
          ]),
        ]),
        !rule.whileSitting
          ? el("div", { class: "tower-eq-conds" }, [
              el("div", { class: "tower-cfg-subrow" }, [
                el("span", { class: "hint" }, ["怪物："]),
                ...(rule.monsters || []).map(mid => el("span", { class: "tower-tag-chip" }, [
                  monsterMap.get(mid)?.name ?? `#${mid}`,
                  el("button", { type: "button", class: "tower-tag-x", onClick: () => { rule.monsters = rule.monsters.filter(x => x !== mid); if (!rule.monsters.length) delete rule.monsters; render(); } }, ["×"]),
                ])),
                buildMonsterGroupSelect(towerInfo, {
                  placeholder: "＋ 怪物…",
                  excludeIds: rule.monsters || [],
                  onPick: mid => { if (mid) { rule.monsters = [...(rule.monsters || []), mid]; render(); } },
                }),
              ]),
              el("div", { class: "tower-check-strip" }, [
                el("span", { class: "hint" }, ["屬性："]),
                ...ELEMENTS.map(([v, label]) => el("label", { class: "check-chip" }, [
                  el("input", {
                    type: "checkbox", checked: Boolean(rule.elements?.includes(v)),
                    onChange: () => {
                      const next = toggleArrVal(rule.elements, v);
                      if (next.length) rule.elements = next; else delete rule.elements;
                      render();
                    },
                  }),
                  label,
                ])),
                el("span", { class: "hint" }, ["｜屬等："]),
                ...ELEMENT_LEVELS.map(lv => el("label", { class: "check-chip" }, [
                  el("input", {
                    type: "checkbox", checked: Boolean(rule.elementLevels?.includes(lv)),
                    onChange: () => {
                      const next = toggleArrVal(rule.elementLevels, lv).sort((a, b) => a - b);
                      if (next.length) rule.elementLevels = next; else delete rule.elementLevels;
                      render();
                    },
                  }),
                  String(lv),
                ])),
              ]),
              el("div", { class: "tower-check-strip" }, [
                el("span", { class: "hint" }, ["種族："]),
                ...RACES.map(([v, label]) => el("label", { class: "check-chip" }, [
                  el("input", {
                    type: "checkbox", checked: Boolean(rule.races?.includes(v)),
                    onChange: () => {
                      const next = toggleArrVal(rule.races, v);
                      if (next.length) rule.races = next; else delete rule.races;
                      render();
                    },
                  }),
                  label,
                ])),
                el("span", { class: "hint" }, ["｜體型："]),
                ...SIZES.map(([v, label]) => el("label", { class: "check-chip" }, [
                  el("input", {
                    type: "checkbox", checked: Boolean(rule.sizes?.includes(v)),
                    onChange: () => {
                      const next = toggleArrVal(rule.sizes, v);
                      if (next.length) rule.sizes = next; else delete rule.sizes;
                      render();
                    },
                  }),
                  label,
                ])),
              ]),
            ])
          : null,
        el("div", { class: "tower-rule-conds" }, [
          el("label", { class: "tower-inline-field" }, [
            "箭矢",
            el("select", {
              class: "tower-mini-select",
              onChange: e => {
                const id = Number(e.target.value);
                if (id > 0) rule.ammoId = id;
                else { delete rule.ammoId; delete rule.ammo; }
              },
            }, [
              el("option", { value: "", selected: !rule.ammoId }, ["不換"]),
              ...arrowList.map(a => el("option", { value: String(a.id), selected: rule.ammoId === a.id }, [a.name])),
            ]),
          ]),
          el("label", { class: "tower-inline-field" }, ["武器", buildWeaponOrShieldSelect("weapon", "weapon", "weaponItem", "不換")]),
          el("label", { class: "tower-inline-field" }, ["副手", buildWeaponOrShieldSelect("shield", "shield", "shieldItem", "不換")]),
          applyLoadoutSelect,
          el("label", { class: "tower-inline-field" }, [
            "手輸武器ID",
            el("input", {
              type: "number", min: "0", class: "tower-id-input", placeholder: "例 1720",
              value: rule.weaponItem?.itemId ? String(rule.weaponItem.itemId) : "",
              onChange: e => {
                const id = Number(e.target.value);
                if (id > 0) {
                  rule.weaponItem = { itemId: id, refine: rule.weaponItem?.refine ?? 7, ...(rule.weaponItem?.cards?.length ? { cards: rule.weaponItem.cards } : {}) };
                  delete rule.weapon;
                } else delete rule.weaponItem;
                render();
              },
            }),
            "+",
            el("input", {
              type: "number", min: "0", max: "10", class: "tower-xs-num",
              value: String(rule.weaponItem?.refine ?? 7),
              onChange: e => {
                if (rule.weaponItem) rule.weaponItem.refine = Math.max(0, Math.min(10, Number(e.target.value) || 0));
              },
            }),
            rule.weaponItem?.itemId
              ? el("button", {
                  type: "button", class: "btn btn-sm btn-ghost", title: "把這把武器加入記錄裝備（之後可直接下拉選取）",
                  onClick: () => {
                    ctx.recordSlotGear?.("weapon", rule.weaponItem, { pin: true });
                    inlineMsg = `已將「${formatGearSpecLabel(rule.weaponItem)}」加入武器記錄裝備。`;
                    render();
                  },
                }, ["★ 記錄"])
              : null,
          ]),
        ]),
        el("div", { class: "tower-cfg-subrow" }, [
          el("span", { class: "hint" }, ["其他部位："]),
          ...ruleGearItems.map((spec, gIdx) => el("span", { class: "tower-tag-chip" }, [
            formatGearSpecLabel(spec, { slotPrefix: true }),
            el("button", {
              type: "button", class: "tower-tag-x",
              onClick: () => {
                rule.gearItems = ruleGearItems.filter((_, k) => k !== gIdx);
                if (!rule.gearItems.length) delete rule.gearItems;
                render();
              },
            }, ["×"]),
          ])),
          ...ruleGearUids.map(uid => {
            const b = bagByUid.get(uid);
            const txt = b ? formatGearSpecLabel(b, { slotPrefix: true }) : `裝備 UID ${uid}`;
            return el("span", { class: "tower-tag-chip" }, [
              txt,
              el("button", {
                type: "button", class: "tower-tag-x",
                onClick: () => {
                  rule.gear = ruleGearUids.filter(x => x !== uid);
                  if (!rule.gear.length) delete rule.gear;
                  render();
                },
              }, ["×"]),
            ]);
          }),
          addOtherGearSelect(),
        ]),
        buildConditionBlocksEditor({
          cond: rule.cond,
          onChange: c => { if (c) rule.cond = c; else delete rule.cond; },
          towerInfo,
          monsterMap,
          verb: "換裝",
        }),
      ]);
    });

    const addQuickArrowRule = (elements, ammoId) => {
      draft.equipRules.push({ enabled: true, elements, ammoId });
      render();
    };
    const equipSection = el("details", { class: "tower-cfg-details", open: draft.equipRules.length > 0 }, [
      el("summary", { class: "tower-cfg-summary" }, [`換裝規則（換武器、盾牌、箭矢、防具與記錄裝備）${draft.equipRules.length ? `（${draft.equipRules.length} 條）` : ""}`]),
      el("div", { class: "tower-cfg-details-body" }, [
        el("p", { class: "hint" }, ["一次只會套用第一條符合的規則；在「裝備」分頁按 ★ 收藏的裝備、已存裝備組，或點下方「★ 記錄此角色目前裝備」後，都可直接在此選用（含精煉與插卡）。"]),
        el("div", { class: "btn-row" }, [
          el("button", { class: "btn btn-sm btn-outline", type: "button", onClick: () => { draft.equipRules.push({ enabled: true }); render(); } }, ["＋ 新增換裝規則"]),
          el("button", { class: "btn btn-sm btn-primary", type: "button", title: "把此角色身上所有部位（含精煉與卡片）存進記錄裝備，方便在各條換裝規則下拉選擇", onClick: recordCurrentMemberGear }, ["★ 記錄此角色目前裝備"]),
          el("button", { class: "btn btn-sm btn-outline", type: "button", title: "新增一條無條件規則並自動填入此角色目前的整套裝備，放在最底下當打完特定怪後的平常裝", onClick: addDefaultCurrentGearRule }, ["＋ 新增目前配裝為平常裝"]),
          el("button", { class: "btn btn-sm btn-ghost", type: "button", onClick: () => addQuickArrowRule(["fire"], 1754) }, ["＋ 火屬換水箭"]),
          el("button", { class: "btn btn-sm btn-ghost", type: "button", onClick: () => addQuickArrowRule(["wind"], 1756) }, ["＋ 風屬換地箭"]),
          el("button", { class: "btn btn-sm btn-ghost", type: "button", onClick: () => addQuickArrowRule(["dark", "undead", "ghost"], 1751) }, ["＋ 暗/不死/念換銀箭"]),
          el("button", { class: "btn btn-sm btn-ghost", type: "button", onClick: () => { draft.equipRules.push({ enabled: true, ammoId: 1750 }); render(); } }, ["＋ 預設換回一般箭矢"]),
        ]),
        equipRows.length
          ? el("div", { class: "tower-rule-list" }, equipRows)
          : el("p", { class: "hint" }, ["尚無換裝規則。"]),
      ]),
    ]);

    // ─── Section: 事件巨集 ───
    const macros = Array.isArray(draft.macros) ? draft.macros : [];
    const setMacros = next => {
      if (next.length) draft.macros = next; else delete draft.macros;
      render();
    };
    const macroRows = macros.map((m, idx) => {
      const steps = Array.isArray(m.steps) ? m.steps : [];
      return el("div", { class: `tower-rule-row${m.enabled === false ? " is-disabled" : ""}` }, [
        el("div", { class: "tower-rule-main" }, [
          el("span", { class: "tower-rule-idx" }, [`#${idx + 1}`]),
          el("input", { type: "checkbox", checked: m.enabled !== false, onChange: e => { m.enabled = e.target.checked; render(); } }),
          el("input", {
            type: "text", class: "tower-floors-input", placeholder: "巨集名稱",
            value: m.name || "", onChange: e => { m.name = e.target.value; },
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
            el("button", { class: "btn btn-sm btn-danger-ghost", type: "button", onClick: () => setMacros(macros.filter((_, i) => i !== idx)) }, ["✕"]),
          ]),
        ]),
        buildConditionBlocksEditor({
          cond: m.cond,
          onChange: c => { if (c) m.cond = c; else delete m.cond; },
          towerInfo,
          monsterMap,
          verb: "執行巨集",
        }),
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
              onChange: e => { st.skill = e.target.value; st.lv = learnedById.get(st.skill)?.maxLv || 1; },
            }, [
              ...learned.map(s => el("option", { value: s.id, selected: st.skill === s.id }, [`${s.name} Lv.${s.maxLv}`])),
              ...(st.skill && !learnedById.has(st.skill) ? [el("option", { value: st.skill, selected: true }, [st.skill])] : []),
            ]) : null,
            st.do === "skill" ? el("select", {
              class: "tower-mini-select",
              onChange: e => { st.target = e.target.value; if (st.target !== "ally") delete st.allyNames; render(); },
            }, [
              el("option", { value: "self", selected: (st.target || "self") === "self" }, ["對自己"]),
              el("option", { value: "ally", selected: st.target === "ally" }, ["對隊友"]),
              el("option", { value: "enemy", selected: st.target === "enemy" }, ["對敵人"]),
            ]) : null,
            st.do === "skill" && st.target === "ally"
              ? buildAllyMultiPicker(st.allyNames || [], next => { if (next.length) st.allyNames = next; else delete st.allyNames; render(); }, "指定隊友：")
              : null,
            st.do === "item" ? el("input", { type: "number", min: "1", class: "tower-id-input", placeholder: "道具ID", value: String(st.itemId ?? ""), onChange: e => { st.itemId = Number(e.target.value) || 0; } }) : null,
            st.do === "equip" ? el("input", { type: "number", min: "1", class: "tower-id-input", placeholder: "裝備UID", value: String(st.uid ?? ""), onChange: e => { st.uid = Number(e.target.value) || 0; } }) : null,
            st.do === "unequip" ? el("select", { class: "tower-mini-select", onChange: e => { st.slot = e.target.value; } }, UNEQUIP_SLOT_OPTIONS.map(([v, label]) => el("option", { value: v, selected: st.slot === v }, [label]))) : null,
            st.do === "wait" ? el("input", { type: "number", min: "0.1", max: "60", step: "0.5", class: "tower-xs-num", value: String(st.sec ?? 1), onChange: e => { st.sec = Math.max(0.1, Number(e.target.value) || 1); } }) : null,
            st.do === "log" ? el("input", { type: "text", class: "tower-floors-input", placeholder: "紀錄文字", value: st.text || "", onChange: e => { st.text = e.target.value; } }) : null,
            el("button", { class: "btn btn-sm btn-ghost", type: "button", onClick: () => { steps.splice(sIdx, 1); render(); } }, ["✕"]),
          ])),
          el("button", { class: "btn btn-sm btn-ghost", type: "button", onClick: () => { steps.push({ do: "item", itemId: 547 }); m.steps = steps; render(); } }, ["＋ 新增步驟"]),
        ]),
      ]);
    });

    const macroSection = el("details", { class: "tower-cfg-details", open: macros.length > 0 }, [
      el("summary", { class: "tower-cfg-summary" }, [`事件巨集（塔裡可用步驟）${macros.length ? `（${macros.length} 條）` : ""}`]),
      el("div", { class: "tower-cfg-details-body" }, [
        el("div", { class: "btn-row" }, [
          el("button", { class: "btn btn-sm btn-outline", type: "button", onClick: () => setMacros([...macros, { name: `巨集 ${macros.length + 1}`, enabled: true, cooldownSec: 15, cond: {}, steps: [{ do: "item", itemId: 547 }] }]) }, ["＋ 新增事件巨集"]),
        ]),
        macroRows.length
          ? el("div", { class: "tower-rule-list" }, macroRows)
          : el("p", { class: "hint" }, ["條件成立時依序執行動作（放技能、用道具、換裝、卸下、等待、紀錄）。"]),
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
