import {createEngineClient, buildDpsDiagnostics, readSupportOptions, applySupportOptions, syncSupportOptionVisibility, renderSupportResult, SITE_ASSET_VERSION} from "../shared/engine-client.js?v=pq-664808f3e-1";

const $ = id => document.getElementById(id);
const ASSET_VER = SITE_ASSET_VERSION;
const DUMMY_MONSTER_ID = 999999;
const DUMMY_PRESETS = {
  zero: {def: 0, vit: 0, mdef: 0, int: 0, lv: 99, agi: 1, luk: 0, element: "neutral", elementLv: 1, race: "formless", size: "medium", boss: false},
  midboss: {def: 40, vit: 60, mdef: 25, int: 50, lv: 99, agi: 60, luk: 30, element: "neutral", elementLv: 1, race: "demon", size: "large", boss: true},
  highboss: {def: 60, vit: 80, mdef: 35, int: 70, lv: 99, agi: 80, luk: 40, element: "neutral", elementLv: 1, race: "demon", size: "large", boss: true},
  mdef: {def: 20, vit: 40, mdef: 60, int: 120, lv: 99, agi: 50, luk: 20, element: "neutral", elementLv: 1, race: "demihuman", size: "medium", boss: true},
};
const host = "https://playpq.com";
const gameTab = new URL(location.href).searchParams.get("gameTab");
const isExtension = Boolean(globalThis.chrome?.scripting && gameTab);
const SAVED_STORAGE_KEY = "ro-idle-dps-imported-only-v1";
const THEME_STORAGE_KEY = "ro-idle-dps-theme";
const DPS_COMPARE_STORAGE_KEY = "ro-idle-dps-compare-v1";
const DPS_AUTOSIM_STORAGE_KEY = "ro-idle-dps-autosim-v1";
const number = new Intl.NumberFormat("zh-TW", {maximumFractionDigits: 2});
const format = value => Number.isFinite(value) ? number.format(value) : "—";
const seconds = ms => `${format(ms / 1000)} 秒`;

const element = {
  neutral:"無", water:"水", earth:"地", fire:"火", wind:"風",
  poison:"毒", holy:"聖", dark:"暗", ghost:"念", undead:"不死",
};
const race = {
  formless:"無形", undead:"不死", brute:"動物", plant:"植物", insect:"昆蟲", fish:"魚貝",
  demon:"惡魔", demihuman:"人形", angel:"天使", dragon:"龍",
};
const size = {small:"小型", medium:"中型", large:"大型"};
const ELEMENT_BUFF_IDS = new Set([
  "PR_ASPERSIO", "AS_ENCHANTPOISON", "SA_FLAMELAUNCHER", "SA_FROSTWEAPON",
  "SA_LIGHTNINGLOADER", "SA_SEISMICWEAPON", "itemEndowFire", "itemEndowWater", "itemEndowEarth", "itemEndowWind",
]);
const ITEM_BUFF_PREFIXES = ["atkPotion", "matkPotion", "speedup", "aspdPotion", "poisonBottleAspd", "resist", "strFood", "agiFood", "vitFood", "intFood", "dexFood", "lukFood"];

let worker, snapshot;
let currentEquipOverrides = {};
let currentRebirths;
let currentFirstJobLv = 50;
let scenario, targets = [], skills = [], supportSkillList = [], sequence = 0;
let jobMap = new Map();
let savedCharacters = [];
let activeSavedKey = "";
let activeTab = "simulate";
let buffCategoryFilter = "all";
let lastPreview = null;
let lastSimContext = null;
let simRequestSeq = 0;
let autoSimTimer = null;
let simDirty = true;
let externalLoadStarted = false;
let snapshotLoadSeq = 0;
let compareRecords = [];
let compareBaselineId = null;
let compareNextId = 1;
(() => {
  try {
    const raw = JSON.parse(localStorage.getItem(DPS_COMPARE_STORAGE_KEY) || "null");
    if (raw && Array.isArray(raw.records)) {
      compareRecords = raw.records.filter(r => r && typeof r.id === "number" && typeof r.dps === "number");
      compareBaselineId = typeof raw.baselineId === "number" ? raw.baselineId : (compareRecords[0]?.id ?? null);
      compareNextId = compareRecords.reduce((m, r) => Math.max(m, r.id), 0) + 1;
    }
  } catch {}
})();
let useDirectEngine = false;
let directEnginePromise = null;
let targetsPromise = null;
let builderPromise = null;
const requests = new Map();

// =========================================================================
// Shared Engine Worker Client (4-2)
// =========================================================================

const engineClient = createEngineClient({
  workerUrl: `worker.js?v=${ASSET_VER}`,
  engineUrl: `./engine.js?v=${ASSET_VER}`,
  getSnapshot: () => snapshot,
});

function engine(action, options) {
  return engineClient.call(action, options);
}

function ensureTargets() {
  if (targets.length) return Promise.resolve(targets);
  if (!targetsPromise) {
    targetsPromise = engine("targets")
      .then(list => { targets = list; return list; })
      .catch(error => { targetsPromise = null; throw error; });
  }
  return targetsPromise;
}

function ensureJobNames() {
  if (jobMap.size) return Promise.resolve(jobMap);
  if (!builderPromise) {
    builderPromise = engine("builder")
      .then(info => {
        jobMap = new Map((info.jobs ?? []).map(j => [j.id, j]));
        return jobMap;
      })
      .catch(error => { builderPromise = null; throw error; });
  }
  return builderPromise;
}

// =========================================================================
// Snapshot Storage & Bookmarklet Import (Game Only, No JSON Import)
// =========================================================================

function normalizeSnapshot(raw) {
  const s = raw?.snapshot?.character ? raw.snapshot : raw;
  if (!s || typeof s !== "object" || !s.character?.name || !s.config || !Array.isArray(s.inventory) || !s.equipment) {
    throw new Error("角色快照格式不完整，請重新由 playpq.com 遊戲分頁透過書籤傳送。");
  }
  const {character, inventory, equipment, buffs, ailments, cart, config, mapId, heldItems, pet, boostMs} = s;
  return {character, inventory, equipment, buffs, ailments, cart, config, mapId, heldItems, pet, boostMs};
}

function charStorageKey(snap) {
  return `import::${snap.character.name}::${snap.character.job ?? ""}`;
}

function loadSavedList() {
  try {
    const raw = localStorage.getItem(SAVED_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(e => e?.key && e?.snapshot?.character?.name) : [];
  } catch {
    return [];
  }
}

function persistSavedList() {
  try {
    localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(savedCharacters));
  } catch {}
}

function cleanEquipOverrides(ov = currentEquipOverrides) {
  if (!ov || typeof ov !== "object") return undefined;
  const out = {};
  for (const [slot, patch] of Object.entries(ov)) {
    if (!patch || typeof patch !== "object") continue;
    if (patch.itemId === null) out[slot] = {itemId: null};
    else if (Number.isFinite(Number(patch.itemId)) && Number(patch.itemId) > 0) {
      out[slot] = {
        itemId: Number(patch.itemId),
        refine: Math.max(0, Math.min(10, Math.trunc(Number(patch.refine ?? 0)))),
        cards: Array.isArray(patch.cards) ? patch.cards.map(Number).filter(n => Number.isFinite(n) && n > 0) : [],
      };
    }
  }
  return Object.keys(out).length ? out : undefined;
}

function readEffectsRaw(container) {
  return [...($(container)?.children ?? [])]
    .filter(row => row.querySelector(".effect-toggle")?.checked)
    .map(row => {
      const params = Object.fromEntries(
        [...row.querySelectorAll("[data-parameter]")].map(input => [input.dataset.parameter, input.value])
      );
      return {id: row.dataset.effect, params};
    });
}

function applyEffectsRaw(container, entries) {
  if (!Array.isArray(entries) || !$(container)) return;
  const map = new Map(entries.filter(e => e?.id).map(e => [e.id, e.params ?? {}]));
  for (const row of $(container).children) {
    const cb = row.querySelector(".effect-toggle");
    const fs = row.querySelector(".effect-parameters, .effect-settings");
    if (!cb || !fs) continue;
    const params = map.get(row.dataset.effect);
    if (params) {
      cb.checked = true;
      fs.hidden = fs.disabled = false;
      for (const input of row.querySelectorAll("[data-parameter]")) {
        const val = params[input.dataset.parameter];
        if (val !== undefined && val !== null && val !== "") {
          input.value = String(val);
          clampEffectParamInput(input, {commit: true});
        }
      }
      row._syncAeternaFields?.();
    } else {
      cb.checked = false;
      fs.hidden = fs.disabled = true;
      row._syncAeternaFields?.();
    }
  }
}

function collectDpsSettings() {
  return {
    monsterId: $("monster")?.value ?? "",
    mode: $("mode")?.value ?? "auto",
    skill: $("skill")?.value ?? "",
    skillLevel: $("skill-level")?.value ?? "",
    supportSkill: $("support-skill")?.value ?? "",
    supportSkillLevel: $("support-skill-level")?.value ?? "",
    supportOptions: readSupportOptions($),
    seconds: $("seconds")?.value ?? "60",
    ammoItemId: $("ammo-choice")?.value ?? "",
    mobDefense: Boolean($("mob-defense")?.checked),
    counterattack: Boolean($("counterattack")?.checked),
    noSummons: Boolean($("no-summons")?.checked),
    invincible: Boolean($("invincible")?.checked),
    infiniteSp: Boolean($("infinite-sp")?.checked),
    keepAllBuffs: Boolean($("keep-all-buffs")?.checked),
    overrideCrit: $("override-crit")?.value ?? "",
    overrideAspd: $("override-aspd")?.value ?? "",
    overrideHit: $("override-hit")?.value ?? "",
    overrideAllSkillsCrit: Boolean($("override-all-skills-crit")?.checked),
    keepActiveBuffs: Boolean($("keep-active-buffs")?.checked),
    autoBuffs: Boolean($("auto-buffs")?.checked),
    quickActiveBuffs: Boolean($("quick-active-buffs")?.checked),
    activeBuffIndices: [...($("active-buffs")?.querySelectorAll("input:checked") ?? [])].map(i => Number(i.value)),
    soulChange: {
      enabled: Boolean($("soul-change")?.checked),
      trigger: $("soul-change-trigger")?.value ?? "interval",
      interval: $("soul-change-interval")?.value ?? "10",
      threshold: $("soul-change-threshold")?.value ?? "30",
      dex: $("soul-change-dex")?.value ?? "80",
      hp: $("soul-change-hp")?.value ?? "5000",
      sp: $("soul-change-sp")?.value ?? "1000",
      minSp: $("soul-change-min-sp")?.value ?? "500",
      healAmount: $("soul-change-heal-amount")?.value ?? "1000",
      healInterval: $("soul-change-heal-interval")?.value ?? "5",
    },
    extraBuffs: readEffectsRaw("extra-buffs"),
    monsterStatuses: readEffectsRaw("monster-statuses"),
    dummy: readDummyConfig(),
  };
}

function restoreDpsSettings(saved) {
  if (!saved || typeof saved !== "object") return;
  if (saved.dummy && typeof saved.dummy === "object") applyDummyForm(saved.dummy);
  if (saved.monsterId && [...($("monster")?.options ?? [])].some(o => o.value === String(saved.monsterId))) {
    $("monster").value = String(saved.monsterId);
    updateMonsterPreview();
  }
  if (saved.seconds && [...($("seconds")?.options ?? [])].some(o => o.value === String(saved.seconds))) {
    $("seconds").value = String(saved.seconds);
  }
  if (saved.ammoItemId && [...($("ammo-choice")?.options ?? [])].some(o => o.value === String(saved.ammoItemId))) {
    $("ammo-choice").value = String(saved.ammoItemId);
  }
  if (saved.mode && [...($("mode")?.options ?? [])].some(o => o.value === saved.mode && !o.disabled)) {
    $("mode").value = saved.mode;
  }
  if (saved.skill && skills.some(s => s.id === saved.skill)) {
    $("skill").value = saved.skill;
    fillLevels();
    if (saved.skillLevel && [...($("skill-level")?.options ?? [])].some(o => o.value === String(saved.skillLevel))) {
      $("skill-level").value = String(saved.skillLevel);
    }
  }
  if (saved.supportSkill && supportSkillList.some(s => s.id === saved.supportSkill)) {
    $("support-skill").value = saved.supportSkill;
    fillSupportLevels();
    if (saved.supportSkillLevel && [...($("support-skill-level")?.options ?? [])].some(o => o.value === String(saved.supportSkillLevel))) {
      $("support-skill-level").value = String(saved.supportSkillLevel);
    }
  }
  if (saved.supportOptions) applySupportOptions($, saved.supportOptions);
  syncModeFields();
  updateSkillPrereqHint();
  if (typeof saved.mobDefense === "boolean" && $("mob-defense")) $("mob-defense").checked = saved.mobDefense;
  if (typeof saved.counterattack === "boolean" && $("counterattack")) $("counterattack").checked = saved.counterattack;
  if (typeof saved.noSummons === "boolean" && $("no-summons")) $("no-summons").checked = saved.noSummons;
  if (typeof saved.infiniteSp === "boolean" && $("infinite-sp")) $("infinite-sp").checked = saved.infiniteSp;
  if (typeof saved.keepAllBuffs === "boolean" && $("keep-all-buffs")) $("keep-all-buffs").checked = saved.keepAllBuffs;
  if (saved.overrideCrit !== undefined && $("override-crit")) $("override-crit").value = String(saved.overrideCrit);
  if (saved.overrideAspd !== undefined && $("override-aspd")) $("override-aspd").value = String(saved.overrideAspd);
  if (saved.overrideHit !== undefined && $("override-hit")) $("override-hit").value = String(saved.overrideHit);
  if (typeof saved.overrideAllSkillsCrit === "boolean" && $("override-all-skills-crit")) $("override-all-skills-crit").checked = saved.overrideAllSkillsCrit;
  if (typeof saved.invincible === "boolean" && $("invincible")) {
    $("invincible").checked = saved.invincible;
    if (saved.invincible && $("counterattack")) $("counterattack").checked = true;
  }
  if (typeof saved.keepActiveBuffs === "boolean" && $("keep-active-buffs")) $("keep-active-buffs").checked = saved.keepActiveBuffs;
  if (typeof saved.autoBuffs === "boolean" && $("auto-buffs")) $("auto-buffs").checked = saved.autoBuffs;
  if (saved.soulChange && typeof saved.soulChange === "object") {
    const sc = saved.soulChange;
    if (typeof sc.enabled === "boolean" && $("soul-change")) $("soul-change").checked = sc.enabled;
    if ((sc.trigger === "interval" || sc.trigger === "threshold") && $("soul-change-trigger")) $("soul-change-trigger").value = sc.trigger;
    for (const [id, val] of [
      ["soul-change-interval", sc.interval], ["soul-change-threshold", sc.threshold],
      ["soul-change-dex", sc.dex], ["soul-change-hp", sc.hp], ["soul-change-sp", sc.sp],
      ["soul-change-min-sp", sc.minSp], ["soul-change-heal-amount", sc.healAmount], ["soul-change-heal-interval", sc.healInterval],
    ]) {
      if (val !== undefined && $(id)) $(id).value = String(val);
    }
    if ($("soul-change-fields") && $("soul-change")) {
      $("soul-change-fields").hidden = $("soul-change-fields").disabled = !$("soul-change").checked;
    }
  }
  if (Array.isArray(saved.activeBuffIndices) && $("active-buffs")) {
    const set = new Set(saved.activeBuffIndices.map(Number));
    for (const box of $("active-buffs").querySelectorAll('input[type="checkbox"]')) {
      box.checked = set.has(Number(box.value));
    }
    syncActiveBuffControls();
  }
  if (Array.isArray(saved.extraBuffs)) {
    applyEffectsRaw("extra-buffs", saved.extraBuffs);
    filterEffects("buff");
  }
  if (Array.isArray(saved.monsterStatuses)) {
    applyEffectsRaw("monster-statuses", saved.monsterStatuses);
    filterEffects("status");
  }
  updateBuffTabBadge();
  updateMonsterPreview();
  updateAdvancedSimBadge();
}

function upsertSavedCharacter(snap, {overrides = currentEquipOverrides, rebirths = currentRebirths, firstJobLv = currentFirstJobLv, simPreset = null} = {}) {
  const key = charStorageKey(snap);
  const jobDef = jobMap.get(snap.character.job);
  const entry = {
    key,
    name: snap.character.name,
    baseLv: snap.character.baseLv,
    jobLv: snap.character.jobLv,
    job: snap.character.job ?? "",
    jobName: jobDef?.name ?? snap.character.job ?? "",
    rebirths,
    firstJobLv,
    equipOverrides: cleanEquipOverrides(overrides) ?? {},
    simPreset: simPreset ? structuredClone(simPreset) : collectDpsSettings(),
    savedAt: Date.now(),
    snapshot: structuredClone(snap),
  };
  savedCharacters = [entry, ...savedCharacters.filter(item => item.key !== key)].slice(0, 20);
  activeSavedKey = key;
  persistSavedList();
  renderSavedBar();
  return entry;
}

function formatTimeShort(ts) {
  const d = new Date(ts);
  const pad = n => String(n).padStart(2, "0");
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function renderSavedBar() {
  if (isExtension) return;
  const sel = $("saved-character");
  if (!sel) return;
  if (!savedCharacters.length) {
    $("char-bar").hidden = true;
    return;
  }
  $("char-bar").hidden = false;
  sel.replaceChildren(...savedCharacters.map(entry => {
    const jName = entry.jobName || jobMap.get(entry.job)?.name || entry.job;
    return new Option(
      `${entry.name} · ${jName} · Lv ${entry.baseLv}/${entry.jobLv} · ${formatTimeShort(entry.savedAt)}`,
      entry.key
    );
  }));
  if (savedCharacters.some(entry => entry.key === activeSavedKey)) {
    sel.value = activeSavedKey;
    $("delete-saved").disabled = false;
  } else {
    $("delete-saved").disabled = true;
  }
}

function asciiEscape(str) {
  return str.replace(/[^\x20-\x7e]/g, ch => `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

function isIosOrSafariBrowser() {
  const ua = navigator.userAgent || "";
  const isIos = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isSafari = /Safari/i.test(ua) && !/Chrome|Chromium|Edg|CriOS|FxiOS/i.test(ua);
  const isMobile = isIos || /Android|Mobile/i.test(ua);
  return {isIos, isSafari, isMobile};
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {}
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:-9999px;left:-9999px;opacity:0";
    document.body.append(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

function buildBookmarklet(targetUrl) {
  const code = `(async()=>{const U=${JSON.stringify(targetUrl)},C="locked",W="ro_idle_dps_locked";if(location.origin!=="https://playpq.com"){alert("請先切換到 https://playpq.com 遊戲分頁再執行此書籤。");return;}const mob=/iPhone|iPad|iPod|Android|Mobile/i.test(navigator.userAgent)||(/Safari/i.test(navigator.userAgent)&&!/Chrome|Chromium|Edg/i.test(navigator.userAgent));const box=document.getElementById("__ro_dps_bmk")||document.body.appendChild(Object.assign(document.createElement("div"),{id:"__ro_dps_bmk"}));box.style.cssText="position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:2147483647;background:#111827;color:#f8fafc;padding:12px 16px;border-radius:12px;font:14px/1.4 system-ui,sans-serif;box-shadow:0 10px 28px rgba(0,0,0,.38);max-width:92vw;text-align:center";const say=t=>{box.textContent=t;};say("正在讀取角色資料…");const w=!mob?window.open(U+"#waiting",W):null;try{const g=async p=>{const r=await fetch(p,{credentials:"same-origin"});if(!r.ok)throw new Error("HTTP "+r.status);return r.json();};const {characters}=await g("/api/characters");if(!characters?.length)throw new Error("找不到角色，請確認已登入遊戲。");const c=[...document.querySelectorAll(".xp-title .caption")].map(n=>n.textContent.trim().match(/^(?:RO放置仙境|北歐神話[:：]諾倫放置|P文字冒險Q) - \\[(.+)\\] .+ Lv\\.\\d+ \\/ Job \\d+$/)?.[1]).find(Boolean);const m=document.querySelector('.ui2-avatar + div > b:first-child, .ui2-mstatus button[aria-label="打開完整狀態"] > b:first-child');const mt=m&&[...m.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join("").trim();const cur=c||mt;const hit=cur?characters.filter(x=>x.name===cur):[];let t=hit.length===1?hit[0]:characters.length===1?characters[0]:null;if(!t){try{window.focus();}catch{}t=await new Promise(res=>{box.innerHTML="";const h=document.createElement("div");h.textContent="請點選要匯入的角色：";h.style.cssText="font-weight:700;margin-bottom:8px";box.append(h);for(const ch of characters){const b=document.createElement("button");b.textContent=ch.name+" (Lv."+(ch.baseLv??"?")+")";b.style.cssText="display:block;width:100%;margin:5px 0;padding:8px 12px;border:1px solid #334155;border-radius:8px;background:#1e293b;color:#fff;font:inherit;cursor:pointer";b.onclick=()=>res(ch);box.append(b);}const x=document.createElement("button");x.textContent="取消";x.style.cssText="margin-top:6px;padding:6px 12px;border:0;border-radius:6px;background:transparent;color:#94a3b8;font:inherit;cursor:pointer";x.onclick=()=>res(null);box.append(x);});if(!t){w?.close();box.remove();return;}}say("正在讀取「"+t.name+"」快照…");const v=await g("/api/characters/"+t.id+"?deferCatchup=1");const s=v.snapshot;if(!s?.character)throw new Error("角色快照不完整。");const snap={character:s.character,inventory:s.inventory,equipment:s.equipment,buffs:s.buffs,ailments:s.ailments,cart:s.cart,config:s.config,mapId:s.mapId,heldItems:s.heldItems,pet:s.pet,boostMs:s.boostMs};const toB64=u8=>{let bin="";for(let i=0;i<u8.length;i+=4096)bin+=String.fromCharCode(...u8.subarray(i,i+4096));return btoa(bin).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/,"");};const enc=async obj=>{const u8=new TextEncoder().encode(JSON.stringify(obj));if(typeof CompressionStream==="function"&&typeof Blob==="function"){try{const gzP=new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();const b=new Uint8Array(await Promise.race([gzP,new Promise((_,rj)=>setTimeout(()=>rj(new Error("timeout")),2500))]));return "#gz="+toB64(b);}catch{}}return "#b64="+toB64(u8);};const trim=sp=>{const eq=new Set(Object.values(sp.equipment||{}).filter(Boolean));const cfgStr=JSON.stringify(sp.config||{});return {...sp,inventory:(sp.inventory||[]).filter(it=>eq.has(it.uid)||it.refine||it.cards?.length||cfgStr.includes(String(it.itemId)))};};const o=new URL(U).origin;let ok=false;if(!mob&&w&&!w.closed){const onM=e=>{if(e.origin!==o)return;if(e.data?.type==="ro-dps-ready"&&e.data?.channel===C)w?.postMessage({type:"ro-dps-snapshot",channel:C,snapshot:snap},o);if(e.data?.type==="ro-dps-ack"&&e.data?.channel===C){ok=true;removeEventListener("message",onM);}};addEventListener("message",onM);w.postMessage({type:"ro-dps-snapshot",channel:C,snapshot:snap},o);for(let i=0;i<25&&!ok;i++){await new Promise(r=>setTimeout(r,200));if(!ok&&!w.closed)w.postMessage({type:"ro-dps-snapshot",channel:C,snapshot:snap},o);}removeEventListener("message",onM);}if(ok){try{w.focus();}catch{}say("已傳送「"+t.name+"」到試算頁！");setTimeout(()=>box.remove(),3000);return;}say("正在打包「"+t.name+"」快照…");let h=await enc(snap);if(h.length>24000)h=await enc(trim(snap));const dest=U+h;const showJump=msg=>{box.innerHTML="";const d=document.createElement("div");d.textContent=msg;d.style.cssText="font-weight:700;margin-bottom:8px";const a=document.createElement("a");a.href=dest;if(!mob){a.target=W;a.rel="noopener";}a.textContent="點此立即開啟試算頁";a.style.cssText="display:inline-block;margin:4px;padding:9px 14px;border-radius:8px;background:#2563eb;color:#fff;text-decoration:none;font-weight:700";const cp=document.createElement("button");cp.textContent="複製連結";cp.style.cssText="margin:4px;padding:9px 12px;border:1px solid #475569;border-radius:8px;background:#1e293b;color:#fff;font:inherit;cursor:pointer";cp.onclick=async()=>{try{await navigator.clipboard.writeText(dest);cp.textContent="已複製";}catch{prompt("請複製連結：",dest);}};const cl=document.createElement("button");cl.textContent="關閉";cl.style.cssText="margin:4px;padding:9px 10px;border:0;border-radius:8px;background:transparent;color:#94a3b8;font:inherit;cursor:pointer";cl.onclick=()=>box.remove();box.append(d,a,cp,cl);};if(mob){showJump("已取得「"+t.name+"」（"+(h.length/1024).toFixed(1)+" KB），正在跳轉…");location.href=dest;return;}if(w&&!w.closed&&h.length<60000){w.location.href=dest;try{w.focus();}catch{}showJump("已傳送「"+t.name+"」，若未切換分頁請點下方：");setTimeout(()=>{if(document.body.contains(box))box.remove();},6000);return;}if(h.length<60000){showJump("已取得「"+t.name+"」，請點下方開啟：");return;}box.remove();alert("角色資料過大，請確認未封鎖彈出視窗後重試。");}catch(e){box.remove();alert("讀取角色失敗："+(e?.message||e));}})();`;
  return `javascript:${asciiEscape(code)}`;
}

async function encodeSnapshotHash(payload) {
  const toB64 = u8 => {
    let bin = "";
    for (let i = 0; i < u8.length; i += 4096) bin += String.fromCharCode(...u8.subarray(i, i + 4096));
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  };
  const encodeRaw = async obj => {
    const u8 = new TextEncoder().encode(JSON.stringify(obj));
    if (typeof CompressionStream === "function" && typeof Blob === "function") {
      try {
        const b = new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
        return "#gz=" + toB64(b);
      } catch {}
    }
    return "#b64=" + toB64(u8);
  };
  let h = await encodeRaw(payload);
  const snapTarget = payload?.roDpsBuild && payload?.snapshot ? payload.snapshot : payload;
  if (h.length > 24000 && Array.isArray(snapTarget?.inventory)) {
    const eq = new Set(Object.values(snapTarget.equipment || {}).filter(Boolean));
    const cfgStr = JSON.stringify(snapTarget.config || {});
    const trimmedSnap = {
      ...snapTarget,
      inventory: snapTarget.inventory.filter(it => eq.has(it.uid) || it.refine || it.cards?.length || cfgStr.includes(String(it.itemId))),
    };
    const trimmed = payload?.roDpsBuild ? {...payload, snapshot: trimmedSnap} : trimmedSnap;
    h = await encodeRaw(trimmed);
  }
  return h;
}

function normalizeImportedBuild(parsed) {
  if (parsed?.roDpsBuild && parsed?.snapshot) {
    return {
      isBuild: true,
      snapshot: normalizeSnapshot(parsed.snapshot),
      equipOverrides: cleanEquipOverrides(parsed.equipOverrides) ?? {},
      rebirths: parsed.rebirths,
      firstJobLv: parsed.firstJobLv ?? 50,
      simPreset: parsed.simPreset && typeof parsed.simPreset === "object" ? parsed.simPreset : null,
    };
  }
  return {
    isBuild: false,
    snapshot: normalizeSnapshot(parsed),
    equipOverrides: {},
    rebirths: undefined,
    firstJobLv: 50,
    simPreset: null,
  };
}

async function decodeHashPayload(rawInput) {
  const str = String(rawInput ?? "").trim();
  const idx = str.search(/#(gz|b64)=/);
  if (idx < 0) return null;
  const hash = str.slice(idx);
  const isGz = hash.startsWith("#gz=");
  const b64 = hash.slice(isGz ? 4 : 5).replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - b64.length % 4) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  let text;
  if (isGz) {
    if (typeof DecompressionStream !== "function") {
      throw new Error("此瀏覽器不支援解壓縮書籤資料，請更新至較新版本（iOS 16.4+）。");
    }
    text = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
  } else {
    text = new TextDecoder().decode(bytes);
  }
  return normalizeImportedBuild(JSON.parse(text));
}

async function decodeHashSnapshot() {
  const hash = location.hash;
  if (!hash || hash === "#waiting") return null;
  const snap = await decodeHashPayload(hash);
  if (snap) history.replaceState(null, "", location.pathname + location.search);
  return snap;
}

async function readCharacterFromExtension() {
  const id = Number(gameTab);
  if (!gameTab || !/^\d+$/.test(gameTab) || !Number.isSafeInteger(id)) {
    throw new Error("請從 Chrome 工具列開啟單怪 DPS 試算。");
  }
  let tab;
  try { tab = await chrome.tabs.get(id); }
  catch { throw new Error("原本的遊戲分頁已關閉，請到遊戲分頁重新開啟 DPS 試算。"); }
  if (!tab?.url || new URL(tab.url).origin !== host || new URL(tab.url).pathname.startsWith("/info")) {
    throw new Error("請先到 playpq.com 進入角色，再開啟擴充。");
  }
  const [reply] = await chrome.scripting.executeScript({
    target:{tabId:tab.id},
    func: async allowedOrigin => {
      try {
        if (location.origin !== allowedOrigin) throw new Error("請回到遊戲分頁。");
        function currentName() {
          const classic = [...document.querySelectorAll(".xp-title .caption")]
            .map(node => node.textContent.trim().match(/^(?:RO放置仙境|北歐神話[:：]諾倫放置|P文字冒險Q) - \[(.+)\] .+ Lv\.\d+ \/ Job \d+$/)?.[1])
            .find(Boolean);
          const modern = document.querySelector('.ui2-avatar + div > b:first-child, .ui2-mstatus button[aria-label="打開完整狀態"] > b:first-child');
          const text = modern && [...modern.childNodes].filter(node => node.nodeType === Node.TEXT_NODE)
            .map(node => node.textContent).join("").trim();
          return classic || text;
        }
        const name = currentName();
        if (!name) throw new Error("找不到目前角色，請先進入遊戲畫面。");
        async function get(path) {
          const response = await fetch(path, {credentials:"same-origin", signal:AbortSignal.timeout(10000)});
          if (!response.ok) throw new Error(`讀取角色失敗（HTTP ${response.status}）。`);
          return response.json();
        }
        const {characters} = await get("/api/characters");
        const matches = characters?.filter(entry => entry.name === name);
        if (matches?.length !== 1 || !Number.isSafeInteger(matches[0].id)) throw new Error("無法確認目前角色。");
        const charId = matches[0].id;
        const view = await get(`/api/characters/${charId}?deferCatchup=1`);
        if (currentName() !== name || view.characterId !== charId || view.snapshot?.character?.name !== name) {
          throw new Error("角色已切換，請更新角色後重試。");
        }
        const {character, inventory, equipment, buffs, ailments, cart, config, mapId, heldItems, pet, boostMs} = view.snapshot;
        return {snapshot:{character, inventory, equipment, buffs, ailments, cart, config, mapId, heldItems, pet, boostMs}};
      } catch (error) {
        return {error: error.name === "TimeoutError" ? "讀取角色逾時。" : error.message};
      }
    },
    args:[host],
  });
  const result = reply?.result;
  if (!result?.snapshot?.config || !Array.isArray(result.snapshot.inventory) || !result.snapshot.equipment) {
    throw new Error(result?.error ?? "角色快照不完整。");
  }
  return result.snapshot;
}

// =========================================================================
// Tabs & Header
// =========================================================================

function switchTab(tabId) {
  activeTab = tabId;
  for (const btn of document.querySelectorAll(".tab-btn")) {
    const active = btn.dataset.tab === tabId;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", String(active));
  }
  for (const panel of document.querySelectorAll(".tab-panel")) {
    panel.hidden = panel.id !== `tab-${tabId}`;
  }
  if (tabId === "simulate" && simDirty && $("auto-sim-toggle")?.checked && snapshot) {
    scheduleAutoSim(90);
  }
}

function updateHeaderRole() {
  const hasChar = Boolean(snapshot);
  if ($("live-sim-run")) {
    $("live-sim-run").disabled = !hasChar;
    $("live-sim-run").textContent = hasChar ? "立即試算" : "先匯入角色";
    $("live-sim-run").title = hasChar ? "快捷鍵 Ctrl/Cmd + Enter" : "請先匯入角色後再試算";
  }
  if ($("live-sim-reroll")) $("live-sim-reroll").disabled = !hasChar;
  if ($("live-compare-record")) $("live-compare-record").disabled = !hasChar;
  if (!snapshot) {
    $("role").textContent = "尚未匯入角色";
    return;
  }
  const c = snapshot.character;
  const jobName = jobMap.get(c.job)?.name ?? c.job;
  const rebirthStr = Number.isFinite(currentRebirths) ? ` · ${currentRebirths} 轉` : "";
  const ovCount = Object.keys(currentEquipOverrides ?? {}).length;
  const ovStr = ovCount ? ` · 含 ${ovCount} 部位自訂裝備` : "";
  $("role").textContent = `${c.name} · ${jobName}${rebirthStr} · Base ${c.baseLv}／Job ${c.jobLv}${ovStr}`;
}

// =========================================================================
// Buffs & Monster Statuses
// =========================================================================

function buffCategoryOf(def) {
  if (def.id === "PA_GOSPEL" || def.id.startsWith("nativeInc") || def.id === "nativeScResist") return "gospel";
  if (def.stats) return "song";
  if (ELEMENT_BUFF_IDS.has(def.id)) return "element";
  if (ITEM_BUFF_PREFIXES.some(p => def.id.startsWith(p))) return "item";
  return "skill";
}

function clampEffectParamInput(input, {commit = false} = {}) {
  if (input.tagName === "SELECT") return String(input.value ?? "");
  const min = input.min !== "" ? Number(input.min) : -Infinity;
  const max = input.max !== "" ? Number(input.max) : Infinity;
  const fallback = Number.isFinite(Number(input.dataset.default)) ? Number(input.dataset.default) : (Number.isFinite(min) ? min : 0);
  const raw = String(input.value ?? "").trim();
  if (raw === "") {
    if (commit) input.value = String(fallback);
    return fallback;
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    if (commit) input.value = String(fallback);
    return fallback;
  }
  const allowDecimal = Boolean(input.step && input.step !== "any" && Number(input.step) > 0 && !Number.isInteger(Number(input.step)));
  let val = allowDecimal ? Math.round(num * 10) / 10 : Math.trunc(num);
  const clampedMax = Number.isFinite(max) && val > max;
  if (clampedMax) val = max;
  const clampedMin = Number.isFinite(min) && val < min;
  if (clampedMin) val = min;
  if (clampedMax || (commit && (clampedMin || (!allowDecimal && String(val) !== raw)))) input.value = String(val);
  return val;
}

function numberField(text, name, initial, min, max) {
  const label = document.createElement("label");
  label.textContent = text;
  const input = document.createElement("input");
  input.type = "number";
  input.dataset.parameter = name;
  input.dataset.default = String(initial);
  input.min = String(min);
  input.max = String(max);
  input.value = String(initial);
  input.required = true;
  input.addEventListener("input", () => clampEffectParamInput(input, {commit: false}));
  input.addEventListener("change", () => clampEffectParamInput(input, {commit: true}));
  label.append(input);
  return label;
}

function effectRow(definition, isBuff = false) {
  const row = document.createElement("div");
  row.className = "effect-row";
  row.dataset.effect = definition.id;
  row.dataset.name = definition.name;
  if (definition.group) row.dataset.group = definition.group;
  if (isBuff) row.dataset.category = buffCategoryOf(definition);

  const label = document.createElement("label");
  label.className = "check";
  const select = document.createElement("input");
  select.type = "checkbox";
  select.className = "effect-toggle";
  const activeTag = document.createElement("span");
  activeTag.className = "effect-active-tag";
  activeTag.hidden = true;
  label.append(select, definition.name, activeTag);

  const settings = document.createElement("fieldset");
  settings.className = "effect-parameters";
  settings.hidden = settings.disabled = true;
  settings.append(
    numberField("等級", "level", definition.max, 1, definition.max),
    numberField("持續（秒）", "seconds", definition.defaultSeconds ?? 0, 0, 120)
  );
  if (definition.maxCasters) {
    settings.append(numberField("施法者人數", "casterCount", 1, 1, definition.maxCasters));
  }
  if (definition.stats?.length) {
    const prefix = definition.statLabelPrefix ?? "演奏者";
    const initial = definition.statDefault ?? 90;
    const minStat = definition.statMin ?? 0;
    const maxStat = definition.statMax ?? 999;
    for (const stat of definition.stats) {
      settings.append(numberField(`${prefix} ${stat.toUpperCase()}`, stat, initial, minStat, maxStat));
    }
    if (definition.lessonName) {
      settings.append(numberField(definition.lessonName, "lesson", 10, 0, 10));
    }
  }
  if (definition.aeternaModes?.length) {
    const modeLabel = document.createElement("label");
    modeLabel.textContent = "天怒模式";
    const modeSel = document.createElement("select");
    modeSel.dataset.parameter = "aeternaMode";
    for (const opt of definition.aeternaModes) {
      modeSel.append(new Option(opt.label, opt.value));
    }
    modeSel.value = definition.aeternaDefaultMode ?? "every";
    modeLabel.append(modeSel);

    const intervalLabel = numberField("補放間隔（秒）", "aeternaInterval", definition.aeternaDefaultInterval ?? 3, 0.5, 60);
    const intervalInput = intervalLabel.querySelector("input");
    intervalInput.step = "0.5";
    const syncAeternaFields = () => {
      const isInterval = modeSel.value === "interval";
      intervalLabel.hidden = !isInterval;
      intervalInput.disabled = settings.disabled || !isInterval;
    };
    modeSel.addEventListener("change", () => {
      syncAeternaFields();
      updateMonsterStatusSummary();
    });
    settings.append(modeLabel, intervalLabel);
    row._syncAeternaFields = syncAeternaFields;
    syncAeternaFields();
  }
  if (definition.hint) {
    const hint = document.createElement("p");
    hint.className = "effect-hint";
    hint.textContent = definition.hint;
    settings.append(hint);
  }
  select.onchange = () => {
    settings.hidden = settings.disabled = !select.checked;
    row._syncAeternaFields?.();
    filterEffects(row.parentElement.id === "extra-buffs" ? "buff" : "status");
    updateBuffTabBadge();
  };
  row.append(label, settings);
  return row;
}

const effectLists = {buff: "extra-buffs", status: "monster-statuses"};

function filterEffects(type) {
  const term = $(`${type}-filter`).value.trim().normalize("NFKC").toLowerCase().replace(/魁儡/g, "傀儡");
  const rows = [...$(effectLists[type]).children];
  let visible = 0, selected = 0, hiddenSelected = 0;
  for (const row of rows) {
    const textMatch = `${row.dataset.name} ${row.dataset.effect}`.normalize("NFKC").toLowerCase().includes(term);
    const catMatch = type !== "buff" || buffCategoryFilter === "all" || row.dataset.category === buffCategoryFilter;
    const match = textMatch && catMatch;
    row.hidden = !match;
    if (match) visible++;
    if (row.querySelector(".effect-toggle").checked) {
      selected++;
      if (!match) hiddenSelected++;
    }
  }
  $(`${type}-count`).textContent = `顯示 ${visible} 項 · 已勾選 ${selected} 項` +
    (hiddenSelected ? `（${hiddenSelected} 項被篩選隱藏）` : "");
}

function readEffects(container) {
  return [...$(container).children]
    .filter(row => row.querySelector(".effect-toggle").checked)
    .map(row => {
      const {level, seconds: duration, casterCount, aeternaMode, aeternaInterval, ...performer} = Object.fromEntries(
        [...row.querySelectorAll("[data-parameter]")].map(input => [input.dataset.parameter, clampEffectParamInput(input)])
      );
      return {
        id: row.dataset.effect,
        level,
        seconds: duration,
        casterCount,
        ...(aeternaMode ? {aeternaMode} : {}),
        ...(aeternaMode === "interval" && aeternaInterval != null ? {aeternaInterval} : {}),
        performer,
      };
    });
}

function isDummySelected() {
  return Number($("monster")?.value) === DUMMY_MONSTER_ID;
}

function readDummyConfig() {
  return {
    def: Number($("dummy-def")?.value ?? 0),
    vit: Number($("dummy-vit")?.value ?? 0),
    mdef: Number($("dummy-mdef")?.value ?? 0),
    int: Number($("dummy-int")?.value ?? 0),
    lv: Number($("dummy-lv")?.value ?? 99),
    agi: Number($("dummy-agi")?.value ?? 1),
    luk: Number($("dummy-luk")?.value ?? 0),
    boss: $("dummy-boss")?.value === "1",
    element: $("dummy-element")?.value || "neutral",
    elementLv: Number($("dummy-element-lv")?.value ?? 1),
    race: $("dummy-race")?.value || "formless",
    size: $("dummy-size")?.value || "medium",
  };
}

function applyDummyForm(cfg) {
  if (!cfg || typeof cfg !== "object") return;
  if (cfg.def !== undefined) $("dummy-def").value = String(cfg.def);
  if (cfg.vit !== undefined) $("dummy-vit").value = String(cfg.vit);
  if (cfg.mdef !== undefined) $("dummy-mdef").value = String(cfg.mdef);
  if (cfg.int !== undefined) $("dummy-int").value = String(cfg.int);
  if (cfg.lv !== undefined) $("dummy-lv").value = String(cfg.lv);
  if (cfg.agi !== undefined) $("dummy-agi").value = String(cfg.agi);
  if (cfg.luk !== undefined) $("dummy-luk").value = String(cfg.luk);
  if (cfg.boss !== undefined) $("dummy-boss").value = cfg.boss ? "1" : "0";
  if (cfg.element) $("dummy-element").value = cfg.element;
  if (cfg.elementLv !== undefined) $("dummy-element-lv").value = String(cfg.elementLv);
  if (cfg.race) $("dummy-race").value = cfg.race;
  if (cfg.size) $("dummy-size").value = cfg.size;
}

function syncDummyQuickStatuses() {
  const wrap = $("dummy-quick-statuses");
  if (!wrap) return;
  const checkedIds = new Set(
    [...($("monster-statuses")?.children ?? [])]
      .filter(row => row.querySelector(".effect-toggle")?.checked)
      .map(row => row.dataset.effect)
  );
  for (const btn of wrap.querySelectorAll("[data-dummy-status]")) {
    const active = checkedIds.has(btn.dataset.dummyStatus);
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));
  }
}

function updateMonsterStatusSummary() {
  const summary = $("monster-status-summary");
  if (!summary) return;
  const checkedRows = [...$("monster-statuses").children].filter(row => row.querySelector(".effect-toggle").checked);
  const label = isDummySelected() ? "木樁身上 Buff／狀態" : "怪物起始狀態";
  if (!checkedRows.length) {
    summary.textContent = `${label}（未設定）`;
  } else {
    const names = checkedRows.map(row => {
      if (row.dataset.effect === "aeterna") {
        const mode = row.querySelector('[data-parameter="aeternaMode"]')?.value ?? "every";
        const interval = row.querySelector('[data-parameter="aeternaInterval"]')?.value ?? "3";
        if (mode === "every") return `${row.dataset.name}（每下×2）`;
        if (mode === "interval") return `${row.dataset.name}（每 ${interval} 秒）`;
        return `${row.dataset.name}（僅首下）`;
      }
      return row.dataset.name;
    });
    summary.textContent = `${label}（已套用 ${checkedRows.length} 項：${names.slice(0, 3).join("、")}${names.length > 3 ? "…" : ""}）`;
  }
  syncDummyQuickStatuses();
}

function updateBuffTabBadge() {
  const activeCount = $("active-buffs").querySelectorAll("input:checked").length;
  const manualCount = $("extra-buffs").querySelectorAll(".effect-toggle:checked").length;
  const total = activeCount + manualCount;
  const badge = $("tab-badge-buffs");
  badge.hidden = total === 0;
  badge.textContent = String(total);
  updateMonsterStatusSummary();
}

function syncActiveBuffControls() {
  const boxes = [...$("active-buffs").querySelectorAll('input[type="checkbox"]')];
  const total = boxes.length;
  const checkedBoxes = boxes.filter(box => box.checked);
  const checked = checkedBoxes.length;

  $("snapshot-buff-card").hidden = total === 0;
  $("quick-active-buffs-wrap").hidden = total === 0;
  $("active-buffs-all").disabled = total === 0 || checked === total;
  $("active-buffs-none").disabled = checked === 0;

  const quick = $("quick-active-buffs");
  quick.checked = total > 0 && checked === total;
  quick.indeterminate = checked > 0 && checked < total;
  $("quick-active-buffs-label").textContent = checked > 0 && checked < total
    ? `套用角色目前身上的 Buff（已選 ${checked}／${total} 項）`
    : `套用角色目前身上的 Buff（共 ${total} 項）`;
  $("snapshot-buff-summary").textContent = `匯入遊戲身上的 Buff（已選 ${checked}／${total} 項）`;

  const activeIds = new Set();
  const activeGroups = new Set();
  for (const box of checkedBoxes) {
    const entry = scenario?.active?.[Number(box.value)];
    if (!entry) continue;
    if (entry.id) activeIds.add(entry.id);
    if (entry.group) activeGroups.add(entry.group);
  }
  for (const row of $("extra-buffs").children) {
    const tag = row.querySelector(".effect-active-tag");
    if (!tag) continue;
    const sameId = activeIds.has(row.dataset.effect);
    const sameGroup = !sameId && Boolean(row.dataset.group && activeGroups.has(row.dataset.group));
    const active = sameId || sameGroup;
    row.classList.toggle("is-active-from-snapshot", active);
    tag.hidden = !active;
    if (sameId) tag.textContent = "身上已套用（勾選將覆蓋，不疊加）";
    else if (sameGroup) tag.textContent = "同類已套用（勾選將取代）";
  }
  updateBuffTabBadge();
}

function setAllActiveBuffs(checked) {
  for (const box of $("active-buffs").querySelectorAll('input[type="checkbox"]')) {
    box.checked = checked;
  }
  syncActiveBuffControls();
  scheduleStats();
}

function renderScenario() {
  const ammo = $("ammo-choice");
  const selected = ammo.value;
  ammo.replaceChildren(
    new Option("依換裝／目前裝備／補箭", ""),
    ...scenario.ammo.map(arrow => new Option(
      `${arrow.name} · ${element[arrow.element] ?? arrow.element} · ${arrow.quantity ? `背包 ${format(arrow.quantity)}` : "模擬 1,000"}${arrow.configured ? " · 換裝規則" : ""}`,
      arrow.id
    ))
  );
  if (scenario.ammo.some(arrow => String(arrow.id) === selected)) ammo.value = selected;
  ammo.disabled = !scenario.ammo.length;

  $("active-buffs").replaceChildren(...scenario.active.map(({index, name, level, remainingMs}) => {
    const label = document.createElement("label");
    label.className = "check";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = false;
    input.value = String(index);
    const rem = Number.isFinite(remainingMs) && remainingMs > 0 && remainingMs < 1e12
      ? ` · 剩 ${seconds(remainingMs)}`
      : "";
    label.append(input, `${level ? `${name} Lv ${level}` : name}${rem}`);
    return label;
  }));

  if (!$("extra-buffs").children.length) {
    $("extra-buffs").replaceChildren(...scenario.buffs.map(d => effectRow(d, true)));
    $("monster-statuses").replaceChildren(...scenario.statuses.map(d => effectRow(d, false)));
  }
  syncActiveBuffControls();
  filterEffects("buff");
  filterEffects("status");
}

function readSimOverrides() {
  const parseVal = (id, min, max) => {
    const raw = $(id)?.value?.trim() ?? "";
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : null;
  };
  const critRate = parseVal("override-crit", 0, 100);
  const aspd = parseVal("override-aspd", 100, 193);
  const hitRate = parseVal("override-hit", 0, 100);
  const allSkillsCanCrit = Boolean($("override-all-skills-crit")?.checked);
  return critRate === null && aspd === null && hitRate === null && !allSkillsCanCrit
    ? undefined
    : {critRate, aspd, hitRate, ...(allSkillsCanCrit ? {allSkillsCanCrit: true} : {})};
}

function readScenario() {
  const eqOv = cleanEquipOverrides(currentEquipOverrides);
  return {
    includeActive: [...$("active-buffs").querySelectorAll("input:checked")].map(input => Number(input.value)),
    keepActiveBuffs: $("keep-active-buffs").checked,
    keepAllBuffs: Boolean($("keep-all-buffs")?.checked),
    infiniteSp: Boolean($("infinite-sp")?.checked),
    simOverrides: readSimOverrides(),
    buffs: readEffects("extra-buffs"),
    statuses: readEffects("monster-statuses"),
    autoBuffs: $("auto-buffs").checked,
    ammoItemId: $("ammo-choice").value ? Number($("ammo-choice").value) : undefined,
    dummy: isDummySelected() ? readDummyConfig() : undefined,
    ...(eqOv ? {equipOverrides: eqOv} : {}),
  };
}

// =========================================================================
// Monsters, Mob Skill Tester, Prereq Hints & Live Read-Only Stats
// =========================================================================

let mobSkillListVersion = 0;
let mobSkillTestVersion = 0;

async function loadMobSkills(monsterId) {
  const tester = $("mob-skill-tester");
  const btnWrap = $("mob-skill-buttons");
  const resultBox = $("mob-skill-result");
  const ver = ++mobSkillListVersion;
  resultBox.hidden = true;
  if (!monsterId) {
    tester.hidden = true;
    return;
  }
  try {
    const list = await engine("mobSkills", {monsterId});
    if (ver !== mobSkillListVersion) return;
    if (!list?.length) {
      tester.hidden = true;
      return;
    }
    tester.hidden = false;
    btnWrap.replaceChildren(...list.map(entry => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mob-skill-btn";
      btn.dataset.key = entry.key;
      const label = entry.skill === "__normal__" ? entry.name : `${entry.name} Lv.${entry.lv}`;
      btn.append(label);
      if (entry.element && entry.element !== "neutral") {
        const elTag = document.createElement("span");
        elTag.className = "mob-skill-el";
        elTag.textContent = element[entry.element] ?? entry.element;
        btn.append(elTag);
      }
      btn.onclick = () => { void runMobSkillTest(monsterId, entry, btn); };
      return btn;
    }));
  } catch {
    if (ver === mobSkillListVersion) tester.hidden = true;
  }
}

async function runMobSkillTest(monsterId, entry, clickedBtn) {
  if (!snapshot) return;
  const ver = ++mobSkillTestVersion;
  for (const b of $("mob-skill-buttons").children) {
    b.classList.toggle("is-active", b === clickedBtn);
  }
  const resultBox = $("mob-skill-result");
  resultBox.hidden = false;
  resultBox.textContent = `正在測試「${entry.name}」的承傷（抽樣 200 次）…`;
  try {
    const res = await engine("testMobSkill", {
      monsterId,
      skill: entry.skill,
      lv: entry.lv,
      mode: $("mode").value,
      scenario: readScenario(),
    });
    if (ver !== mobSkillTestVersion) return;

    const head = document.createElement("div");
    head.className = "mob-skill-result-head";
    const title = document.createElement("strong");
    title.textContent = `${res.monsterName} · ${res.skillName}${res.skill === "__normal__" ? "" : ` Lv.${res.lv}`}`;
    const badge = document.createElement("span");
    const maxPct = res.maxHp > 0 ? (res.max / res.maxHp) * 100 : 0;
    const avgPct = res.maxHp > 0 ? (res.avgHit / res.maxHp) * 100 : 0;
    if (res.lethalCount > 0) {
      badge.className = "mob-skill-badge is-lethal";
      badge.textContent = `⚠ 一擊致死率 ${format(res.lethalRate)}%（最高為最大 HP 的 ${format(maxPct)}%）`;
    } else if (res.hits > 0) {
      badge.className = "mob-skill-badge is-safe";
      badge.textContent = `可承受（最高佔最大 HP ${format(maxPct)}%）`;
    } else {
      badge.className = "mob-skill-badge is-miss";
      badge.textContent = res.blocked > 0 ? "完全格擋／免疫" : "完全迴避／未命中";
    }
    head.append(title, badge);

    const metrics = document.createElement("div");
    metrics.className = "mob-skill-metrics";
    const mkMetric = (label, val) => {
      const box = document.createElement("div");
      box.className = "mob-skill-metric";
      const sp = document.createElement("span");
      sp.textContent = label;
      const st = document.createElement("strong");
      st.textContent = val;
      box.append(sp, st);
      return box;
    };
    const rangeStr = res.hits === 0
      ? "0（未命中）"
      : res.min === res.max ? format(res.min) : `${format(res.min)} ～ ${format(res.max)}`;
    const avgStr = res.hits === 0 ? "0" : `${format(res.avgHit)}（${format(avgPct)}% HP）`;
    const rateLabel = res.blocked > 0 ? "命中／迴避／格擋" : "命中／迴避";
    const rateStr = res.blocked > 0
      ? `${format(res.hitRate)}% ／ ${format(res.missRate)}% ／ ${format(res.blockRate)}%`
      : `${format(res.hitRate)}% ／ ${format(res.missRate)}%`;
    metrics.append(
      mkMetric("命中單次傷害", rangeStr),
      mkMetric("命中平均傷害", avgStr),
      mkMetric(rateLabel, rateStr),
      mkMetric("角色最大 HP", format(res.maxHp))
    );

    const meta = document.createElement("div");
    meta.className = "mob-skill-meta";
    const metaLines = [];
    if (res.ailments?.length) {
      metaLines.push(`可能附加狀態：${res.ailments.map(a => `${a.name} ${format(a.rate)}%`).join("、")}`);
    }
    if (res.sampleRolls?.length) {
      metaLines.push(`前 ${res.sampleRolls.length} 次實測：${res.sampleRolls.map(v => v > 0 ? format(v) : "未命中").join("、")}`);
    }
    meta.textContent = metaLines.join(" ｜ ");
    resultBox.replaceChildren(head, metrics, meta);
  } catch (error) {
    if (ver === mobSkillTestVersion) resultBox.textContent = `測試失敗：${error.message}`;
  }
}

function updateAdvancedSimBadge() {
  const badge = $("advanced-sim-badge");
  if (!badge) return;
  const tags = [];
  if ($("mob-defense") && !$("mob-defense").checked) tags.push("關怪防");
  if ($("counterattack")?.checked) tags.push("含反擊");
  if ($("invincible")?.checked) tags.push("不死");
  if ($("soul-change")?.checked) tags.push("心神互換");
  const ov = readSimOverrides();
  if (ov?.critRate != null) tags.push(`爆擊 ${ov.critRate}%`);
  if (ov?.aspd != null) tags.push(`ASPD ${ov.aspd}`);
  if (ov?.hitRate != null) tags.push(`命中 ${ov.hitRate}%`);
  if (ov?.allSkillsCanCrit) tags.push("全技能可爆擊");
  badge.textContent = tags.length ? tags.join(" · ") : "預設";
  badge.classList.toggle("is-active", tags.length > 0);
}

function updateMonsterPreview() {
  const id = Number($("monster").value);
  const mob = targets.find(m => m.id === id);
  const box = $("selected-monster-preview");
  const dummyPanel = $("dummy-config");
  const isDummy = id === DUMMY_MONSTER_ID;
  if (dummyPanel) dummyPanel.hidden = !isDummy;
  if (!mob) {
    box.hidden = true;
    $("mob-skill-tester").hidden = true;
    updateMonsterStatusSummary();
    return;
  }
  box.hidden = false;
  box.replaceChildren();
  const title = document.createElement("strong");
  const detail = document.createElement("span");
  detail.className = "muted";
  if (isDummy) {
    const d = readDummyConfig();
    title.textContent = `${mob.name}（Lv ${d.lv} · #${mob.id}）${d.boss ? " [BOSS]" : ""} · 不會攻擊`;
    detail.textContent = `硬防 DEF ${d.def}／軟防 VIT ${d.vit} · 硬魔防 MDEF ${d.mdef}／軟魔防 INT ${d.int} · AGI ${d.agi}／LUK ${d.luk} · ${element[d.element] ?? d.element} ${d.elementLv} · ${race[d.race] ?? d.race} · ${size[d.size] ?? d.size}`;
    box.append(title, detail);
    const pill = $("dummy-summary-pill");
    if (pill) {
      const checkedCount = [...($("monster-statuses")?.children ?? [])].filter(r => r.querySelector(".effect-toggle")?.checked).length;
      pill.textContent = `DEF ${d.def} · VIT ${d.vit} · MDEF ${d.mdef} · ${element[d.element] ?? d.element}${d.elementLv} · ${race[d.race] ?? d.race} · ${size[d.size] ?? d.size}${checkedCount ? ` · ${checkedCount}狀態` : ""}`;
    }
    $("mob-skill-tester").hidden = true;
    updateMonsterStatusSummary();
    return;
  }
  title.textContent = `${mob.name}（Lv ${mob.lv} · #${mob.id}）${mob.boss ? " [BOSS]" : ""}`;
  detail.textContent = `HP ${format(mob.hp)} · ${element[mob.element] ?? mob.element} ${mob.elementLv} · ${race[mob.race] ?? mob.race} · ${size[mob.size] ?? mob.size} · DEF ${mob.def}／MDEF ${mob.mdef}`;
  box.append(title, detail);
  if (mob.defenseSkills?.length) {
    const defRow = document.createElement("div");
    defRow.className = "monster-def-tags";
    const lbl = document.createElement("span");
    lbl.textContent = "防禦／自體技：";
    defRow.append(lbl);
    for (const sk of mob.defenseSkills) {
      const pill = document.createElement("span");
      pill.className = "monster-def-pill";
      pill.textContent = `${sk.name} Lv.${sk.lv}${sk.opening ? "（開場即放）" : ""}`;
      defRow.append(pill);
    }
    box.append(defRow);
  }
  updateMonsterStatusSummary();
  void loadMobSkills(mob.id);
}

function fillMonsters() {
  const term = $("search").value.trim().normalize("NFKC").toLowerCase();
  const current = $("monster").value;
  const found = targets.filter(({id, name, dummy}) => String(id).includes(term) || name.toLowerCase().includes(term) || (dummy && "dummy".includes(term)));
  $("monster").replaceChildren(
    new Option(found.length ? "請選擇怪物" : "沒有符合的怪物", ""),
    ...found.map(({name, lv, id, boss, dummy}) => new Option(
      dummy ? `${name}（預設・自訂防禦／不攻擊）` : `${name}${boss ? " [BOSS]" : ""} · Lv ${lv} · #${id}`,
      id
    ))
  );
  if (found.some(({id}) => String(id) === current)) $("monster").value = current;
  else if (term && found.length === 1) $("monster").value = String(found[0].id);
  else if (!current && found.length) {
    const defaultMob = found.find(m => m.id === DUMMY_MONSTER_ID) ?? found[0];
    if (defaultMob) $("monster").value = String(defaultMob.id);
  }
  updateMonsterPreview();
  scheduleStats();
}

for (const id of ["dummy-def", "dummy-vit", "dummy-mdef", "dummy-int", "dummy-lv", "dummy-agi", "dummy-luk", "dummy-boss", "dummy-element", "dummy-element-lv", "dummy-race", "dummy-size"]) {
  const el = $(id);
  if (!el) continue;
  el.addEventListener("input", () => { updateMonsterPreview(); scheduleStats(); scheduleAutoSim(360); });
  el.addEventListener("change", () => { updateMonsterPreview(); scheduleStats(); scheduleAutoSim(200); });
}
for (const btn of document.querySelectorAll("[data-dummy-preset]")) {
  btn.onclick = event => {
    event.preventDefault();
    event.stopPropagation();
    const preset = DUMMY_PRESETS[btn.dataset.dummyPreset];
    if (!preset) return;
    applyDummyForm(preset);
    updateMonsterPreview();
    scheduleStats();
    scheduleAutoSim(100);
  };
}
for (const btn of document.querySelectorAll("[data-dummy-status]")) {
  btn.onclick = () => {
    const row = [...($("monster-statuses")?.children ?? [])].find(r => r.dataset.effect === btn.dataset.dummyStatus);
    if (!row) return;
    const toggle = row.querySelector(".effect-toggle");
    if (!toggle) return;
    toggle.checked = !toggle.checked;
    toggle.onchange?.();
    updateMonsterPreview();
    scheduleStats();
    scheduleAutoSim(150);
  };
}
if ($("dummy-open-statuses")) {
  $("dummy-open-statuses").onclick = () => {
    const details = $("monster-status-details");
    if (details) {
      details.open = true;
      details.scrollIntoView({behavior: "smooth", block: "nearest"});
    }
  };
}

const MONK_COMBO_CHAIN = ["MO_CHAINCOMBO", "MO_COMBOFINISH", "CH_TIGERFIST", "CH_CHAINCRUSH"];
const SPHERE_ATTACK_SKILLS = new Set([
  "MO_FINGEROFFENSIVE", "MO_INVESTIGATE", "MO_COMBOFINISH",
  "CH_TIGERFIST", "CH_CHAINCRUSH", "MO_EXTREMITYFIST", "CH_PALMSTRIKE",
]);
const EXPLOSION_ATTACK_SKILLS = new Set(["MO_EXTREMITYFIST", "CH_PALMSTRIKE"]);
const HIDING_ATTACK_SKILLS = new Set(["AS_GRIMTOOTH", "RG_RAID"]);
const PREREQ_LABEL = {
  MO_CHAINCOMBO: "連環全身掌",
  MO_COMBOFINISH: "猛龍誇強",
  CH_TIGERFIST: "伏虎拳",
};

function updateSkillPrereqHint() {
  const box = $("skill-prereq-hint");
  const description = $("skill-description");
  const skill = $("mode").value === "skill" ? skills.find(entry => entry.id === $("skill").value) : undefined;
  const level = Number($("skill-level").value) || 1;
  const text = skill?.descs?.[level - 1] ?? skill?.descs?.[0] ?? "";
  description.textContent = text;
  description.hidden = !text;
  if (!box || !snapshot || $("mode").value !== "skill") {
    if (box) box.hidden = true;
    return;
  }
  const sid = $("skill").value;
  if (!sid) {
    box.hidden = true;
    return;
  }
  const learned = snapshot.character.skills ?? {};
  const autoList = [];
  const warnList = [];
  const comboIdx = MONK_COMBO_CHAIN.indexOf(sid);
  const needsCombo = comboIdx >= 0;
  const needsExplosion = EXPLOSION_ATTACK_SKILLS.has(sid);
  const needsSpheres = needsExplosion || SPHERE_ATTACK_SKILLS.has(sid) || comboIdx >= 1;

  if (needsSpheres) {
    if ((learned.CH_SOULCOLLECT ?? 0) > 0) autoList.push(`狂蓄氣 Lv.${learned.CH_SOULCOLLECT}`);
    else if ((learned.MO_CALLSPIRITS ?? 0) > 0) autoList.push(`蓄氣 Lv.${learned.MO_CALLSPIRITS}`);
    else warnList.push("角色未學習「蓄氣」或「狂蓄氣」，將無法補充氣彈");
  }
  if (needsExplosion) {
    if ((learned.MO_EXPLOSIONSPIRITS ?? 0) > 0) autoList.push(`爆氣 Lv.${learned.MO_EXPLOSIONSPIRITS}`);
    else warnList.push("角色未學習「爆氣」，無法發動此技能");
  }
  if (needsCombo) {
    if ((learned.MO_TRIPLEATTACK ?? 0) > 0) autoList.push(`六合拳 Lv.${learned.MO_TRIPLEATTACK}（普攻觸發）`);
    else warnList.push("角色未學習「六合拳」，無法起手接續連技");
    for (let i = 0; i < comboIdx; i++) {
      const pid = MONK_COMBO_CHAIN[i];
      if ((learned[pid] ?? 0) > 0) autoList.push(`${PREREQ_LABEL[pid]} Lv.${learned[pid]}`);
      else warnList.push(`角色未學習前置連技「${PREREQ_LABEL[pid]}」`);
    }
  }
  if (sid === "WS_CARTTERMINATION") {
    if ((learned.WS_CARTBOOST ?? 0) > 0) autoList.push(`手推車加速 Lv.${learned.WS_CARTBOOST}`);
    else warnList.push("角色未學習「手推車加速」，無法施放手推車終結技");
  }
  if (HIDING_ATTACK_SKILLS.has(sid)) {
    if ((learned.TF_HIDING ?? 0) > 0) autoList.push(`隱匿 Lv.${learned.TF_HIDING}`);
    else warnList.push("角色未學習「隱匿」，無法施放此技能");
  }

  if (!autoList.length && !warnList.length) {
    box.hidden = true;
    return;
  }
  const parts = [];
  if (autoList.length) parts.push(`已自動搭配前置／連技：${autoList.join(" → ")}`);
  if (warnList.length) parts.push(`提醒：${warnList.join("；")}`);
  box.textContent = parts.join(" ｜ ");
  box.classList.toggle("is-warn", warnList.length > 0);
  box.hidden = false;
}

function fillLevels() {
  const skill = skills.find(entry => entry.id === $("skill").value);
  $("skill-level").replaceChildren(...Array.from({length: skill?.lv ?? 0}, (_, index) =>
    new Option(`Lv ${index + 1}`, index + 1)));
  if (skill) $("skill-level").value = String(skill.lv);
  updateSkillPrereqHint();
}

function fillSingleHitLevels() {
  const skillId = $("single-hit-skill")?.value;
  const lvEl = $("single-hit-level");
  if (!lvEl) return;
  if (!skillId || skillId === "__normal__") {
    lvEl.replaceChildren(new Option("—", "1"));
    lvEl.disabled = true;
    return;
  }
  const skill = skills.find(s => s.id === skillId);
  const maxLv = skill?.lv ?? 1;
  lvEl.replaceChildren(...Array.from({length: maxLv}, (_, i) => new Option(`Lv ${i + 1}`, i + 1)));
  lvEl.value = String(maxLv);
  lvEl.disabled = false;
}

function fillSupportLevels() {
  const skillEl = $("support-skill");
  const lvEl = $("support-skill-level");
  if (!skillEl || !lvEl) return;
  const selected = supportSkillList.find(s => s.id === skillEl.value);
  const maxLv = selected?.lv ?? 0;
  lvEl.replaceChildren(...Array.from({length: maxLv}, (_, i) => new Option(`Lv ${i + 1}`, i + 1)));
  if (maxLv > 0) lvEl.value = String(maxLv);
  const convLvEl = $("support-hpconv-lv");
  if (convLvEl) {
    const convMax = selected?.hpConversionMaxLv ?? 0;
    const prevConv = convLvEl.value;
    convLvEl.replaceChildren(...Array.from({length: convMax}, (_, i) => new Option(`Lv ${i + 1}`, i + 1)));
    if (convMax > 0) {
      convLvEl.value = prevConv && Number(prevConv) <= convMax ? prevConv : String(convMax);
    }
  }
  syncSupportOptionVisibility($, supportSkillList);
}

function syncModeFields() {
  const modeVal = $("mode")?.value || "auto";
  if ($("skill-fields")) $("skill-fields").hidden = modeVal !== "skill";
  if ($("support-fields")) $("support-fields").hidden = modeVal !== "support";
  if (modeVal === "support") syncSupportOptionVisibility($, supportSkillList);
  else if ($("support-description")) $("support-description").hidden = true;
}

function renderSupportSkillSelector() {
  const skillEl = $("support-skill");
  const lvEl = $("support-skill-level");
  if (!skillEl || !lvEl) return;
  const prevSkill = skillEl.value;
  const prevLevel = lvEl.value;
  const kindTag = s => s.spAtLv5 ? "[補血／Lv.5回SP]" : s.kind === "sp" ? "[回SP]" : s.kind === "heal" ? "[補血]" : "[Buff]";
  skillEl.replaceChildren(...supportSkillList.map(s => new Option(`${kindTag(s)} ${s.name}（最高 Lv.${s.lv}）`, s.id)));
  const keptSame = supportSkillList.some(s => s.id === prevSkill);
  if (keptSame) skillEl.value = prevSkill;
  const opt = $("mode")?.querySelector('option[value="support"]');
  if (opt) opt.disabled = !supportSkillList.length;
  if (!supportSkillList.length && $("mode")?.value === "support") $("mode").value = "auto";
  fillSupportLevels();
  if (keptSame && prevLevel && [...lvEl.options].some(o => o.value === prevLevel)) {
    lvEl.value = prevLevel;
  }
  syncModeFields();
}

function renderAttackSkillSelector() {
  const prevSkill = $("skill").value;
  $("skill").replaceChildren(...skills.map(({id, name}) => new Option(name, id)));
  if (skills.some(s => s.id === prevSkill)) $("skill").value = prevSkill;
  $("mode").querySelector('option[value="skill"]').disabled = !skills.length;
  if (!skills.length && $("mode").value === "skill") $("mode").value = "auto";
  syncModeFields();
  fillLevels();

  const shEl = $("single-hit-skill");
  if (shEl) {
    const prevSh = shEl.value;
    shEl.replaceChildren(
      new Option("角色普攻", "__normal__"),
      ...skills.map(({id, name, lv}) => new Option(`${name}（最高 Lv ${lv}）`, id))
    );
    if (prevSh && (prevSh === "__normal__" || skills.some(s => s.id === prevSh))) shEl.value = prevSh;
    fillSingleHitLevels();
  }
}

let singleHitTestVersion = 0;
async function runSingleHitTest() {
  if (!snapshot) return;
  const monsterId = Number($("monster").value);
  const resultBox = $("single-hit-result");
  if (!monsterId) {
    resultBox.hidden = false;
    resultBox.textContent = "請先選擇目標怪物。";
    return;
  }
  const skillId = $("single-hit-skill")?.value || "__normal__";
  const level = Number($("single-hit-level")?.value || 1);
  const ver = ++singleHitTestVersion;
  const runBtn = $("single-hit-run");
  if (runBtn) runBtn.disabled = true;
  resultBox.hidden = false;
  resultBox.textContent = "單下傷害抽樣計算中…";
  try {
    const res = await engine("testSkill", {
      monsterId,
      skill: skillId,
      level,
      samples: 200,
      scenario: readScenario(),
    });
    if (ver !== singleHitTestVersion) return;
    if (!res.attempts) {
      resultBox.textContent = `「${res.skillName}」無法施放：請確認武器類型、箭矢／消耗品，或勾選「永遠滿 SP」。`;
      return;
    }
    const fmtRange = r => r ? (r.min === r.max ? format(r.min) : `${format(r.min)} ～ ${format(r.max)}`) : "—";
    const hitPct = format((res.hits / res.attempts) * 100);
    const critPct = res.critical ? format((res.critical.count / res.attempts) * 100) : "0";
    const metrics = document.createElement("div");
    metrics.className = "single-hit-metrics";
    const mk = (lbl, val) => {
      const box = document.createElement("div");
      box.className = "single-hit-metric";
      const s = document.createElement("span");
      s.textContent = lbl;
      const st = document.createElement("strong");
      st.textContent = val;
      box.append(s, st);
      return box;
    };
    metrics.append(
      mk("命中均傷（含 Miss 期望）", `${format(res.avgHitDamage)}（${format(res.avgDamage)}）`),
      mk("一般命中區間", res.normal ? `${fmtRange(res.normal)}（${res.normal.count} 次）` : "—"),
      mk(`爆擊傷害區間（${critPct}%）`, res.critical ? `${fmtRange(res.critical)}（${res.critical.count} 次）` : "—"),
      mk(
        res.skill === "__normal__" ? "命中率／二刀率" : "命中率／詠唱延遲",
        res.skill === "__normal__"
          ? `${hitPct}% ／ ${format((res.doubleProcs / res.attempts) * 100)}%`
          : `${hitPct}% ／ ${seconds(res.castMs)}・${seconds(res.delayMs)}`
      )
    );
    const meta = document.createElement("div");
    meta.className = "single-hit-meta";
    const p = res.panel;
    const headInfo = `${res.skill === "__normal__" ? res.skillName : `${res.skillName} Lv.${res.level}`} → ${res.monsterName}` +
      (p ? `（DEF ${format(p.def)}／MDEF ${format(p.mdef)} · 屬性 ×${format(p.modifier / 100)} · 卡片 ×${format(p.cardRate)}）` : "") +
      ` · 抽樣 ${res.attempts} 次（命中 ${res.hits}／未命中 ${res.misses}${res.blocked ? `／格擋 ${res.blocked}` : ""}）`;
    const rollsText = res.sampleRolls?.length
      ? `前 ${res.sampleRolls.length} 次實測：` + res.sampleRolls.map(r => {
          if (r.miss) return "Miss";
          return `${r.crit ? "[爆]" : r.doubleAttack ? "[二刀]" : ""}${format(r.damage)}`;
        }).join("、")
      : "";
    meta.textContent = [headInfo, rollsText].filter(Boolean).join(" ｜ ");
    resultBox.replaceChildren(metrics, meta);
  } catch (error) {
    if (ver === singleHitTestVersion) resultBox.textContent = `單下傷害測試失敗：${error.message}`;
  } finally {
    if (runBtn) runBtn.disabled = false;
  }
}

if ($("single-hit-skill")) $("single-hit-skill").onchange = fillSingleHitLevels;
if ($("single-hit-run")) $("single-hit-run").onclick = () => { void runSingleHitTest(); };
for (const id of ["infinite-sp", "keep-all-buffs", "override-crit", "override-aspd", "override-hit", "override-all-skills-crit"]) {
  const el = $(id);
  if (!el) continue;
  el.addEventListener("input", () => { updateAdvancedSimBadge(); scheduleStats(); scheduleAutoSim(360); });
  el.addEventListener("change", () => { updateAdvancedSimBadge(); scheduleStats(); scheduleAutoSim(180); });
}
if ($("clear-sim-overrides")) {
  $("clear-sim-overrides").onclick = () => {
    for (const id of ["override-crit", "override-aspd", "override-hit"]) {
      if ($(id)) $(id).value = "";
    }
    if ($("override-all-skills-crit")) $("override-all-skills-crit").checked = false;
    updateAdvancedSimBadge();
    scheduleStats();
    scheduleAutoSim(120);
  };
}

let statsVersion = 0;
let statsTimeout;
function scheduleStats() {
  simDirty = true;
  clearTimeout(statsTimeout);
  statsTimeout = setTimeout(() => { void showStats(); }, 130);
}

function clearStatsDisplay() {
  $("stats-caption").textContent = "尚未匯入角色";
  $("stats-kpi").replaceChildren();
  $("character-stats").replaceChildren();
  $("ammo-summary").textContent = "";
  $("equipment-list").replaceChildren();
}

function showEquipment({equipment, ammo, weaponType, attackElement, missingRuleAmmo}) {
  const isGun = ["revolver", "rifle", "shotgun", "gatling", "grenade"].includes(weaponType);
  const arrow = ammo
    ? `${ammo.name} ×${format(ammo.quantity)} · 彈藥 ATK ${format(ammo.atk)} · ${element[ammo.element] ?? ammo.element}屬性${ammo.simulated ? "（模擬）" : ammo.manual ? "（手動）" : ammo.fromRule ? "（自動換裝）" : ammo.fromBag ? "（背包補）" : ""}`
    : weaponType === "bow" ? "目前使用弓，尚未選擇或裝備箭矢。"
      : isGun ? "目前使用槍械，尚未選擇或裝備子彈／榴彈。"
        : "彈藥欄為空。";
  $("ammo-summary").textContent = `${arrow} ｜ 普攻屬性：${element[attackElement] ?? attackElement}` +
    (missingRuleAmmo ? `。換裝規則指定的 ${missingRuleAmmo} 無庫存。` : "");
  $("equipment-list").replaceChildren(...(equipment.length ? equipment.map(({slot, name, refine, broken, cards}) => {
    const row = document.createElement("li");
    row.textContent = `${slot} · ${refine ? `+${refine} ` : ""}${name}${broken ? "（損壞）" : ""}` +
      (cards.length ? ` · ${cards.join("、")}` : "");
    return row;
  }) : [Object.assign(document.createElement("li"), {textContent: "目前尚未穿戴任何裝備"})]));
}

async function showStats() {
  if (!snapshot) return;
  const version = ++statsVersion;
  try {
    const preview = await engine("character", {
      scenario: readScenario(), mode: $("mode").value, monsterId: Number($("monster").value) || 0,
    });
    if (version !== statsVersion) return;
    lastPreview = preview;
    const {base, current, names, allocated, atkDetail, pet} = preview;
    const parts = [];
    if (pet) {
      parts.push(`寵物：${pet.name}${pet.loyal && pet.loyalText.length ? `（${pet.loyalText.join("、")}）` : pet.loyal ? "（忠誠）" : "（未忠誠）"}`);
    }
    parts.push(names.length ? names.join("、") : "無起始 Buff");
    $("stats-caption").textContent = parts.join(" · ");

    const atkFrontOrig = base["前 ATK"] ?? 0;
    const atkBackOrig = base["後 ATK"] ?? 0;
    const atkFrontAct = current?.["前 ATK"] ?? atkFrontOrig;
    const atkBackAct = current?.["後 ATK"] ?? atkBackOrig;
    const atkTotalDiff = (atkFrontAct + atkBackAct) - (atkFrontOrig + atkBackOrig);
    const atkTooltip = atkDetail
      ? `前 ATK（素質，不受體型修正）：${format(atkDetail.statusAtk)}\n後 ATK（武器 ${format(atkDetail.weaponAtk)} ＋ 裝備/Buff ${format(atkDetail.atkBonus)} ＋ 精煉 ${format(atkDetail.refineAtk)}）` +
        (atkDetail.overrefine > 0 ? `\n過精煉隨機加傷：+1～${format(atkDetail.overrefine)}` : "") +
        (atkDetail.arrowAtk > 0 ? `\n箭矢 ATK：${format(atkDetail.arrowAtk)}` : "") +
        (atkDetail.masteryAtk > 0 ? `\n武器修練固定傷害：+${format(atkDetail.masteryAtk)}` : "")
      : "";

    const kpiTiles = [];
    {
      const tile = document.createElement("div");
      tile.className = "stats-kpi-tile";
      tile.title = atkTooltip;
      const dt = document.createElement("dt");
      dt.textContent = "ATK（前 + 後）";
      const dd = document.createElement("dd");
      dd.textContent = `${format(atkFrontAct)} + ${format(atkBackAct)}`;
      if (atkTotalDiff !== 0) {
        const small = document.createElement("span");
        small.className = "delta-tag";
        small.dataset.direction = atkTotalDiff > 0 ? "up" : "down";
        small.textContent = `${atkTotalDiff > 0 ? "+" : "−"}${format(Math.abs(atkTotalDiff))}`;
        dd.append(small);
      }
      tile.append(dt, dd);
      kpiTiles.push(tile);
    }
    for (const {key, label} of [
      {key: "ASPD", label: "ASPD"},
      {key: "最大 HP", label: "HP"},
      {key: "CRIT", label: "CRIT"},
    ]) {
      const tile = document.createElement("div");
      tile.className = "stats-kpi-tile";
      const dt = document.createElement("dt");
      dt.textContent = label;
      const dd = document.createElement("dd");
      const orig = base[key];
      const active = current?.[key] ?? orig;
      dd.textContent = format(active);
      if (active !== orig) {
        const diff = active - orig;
        const small = document.createElement("span");
        small.className = "delta-tag";
        small.dataset.direction = diff > 0 ? "up" : "down";
        small.textContent = `${diff > 0 ? "+" : "−"}${format(Math.abs(diff))}`;
        dd.append(small);
      }
      tile.append(dt, dd);
      kpiTiles.push(tile);
    }
    $("stats-kpi").replaceChildren(...kpiTiles);

    $("character-stats").replaceChildren(...Object.entries(base).map(([key, original]) => {
      const cell = document.createElement("div");
      const label = document.createElement("dt");
      label.textContent = key;
      const value = document.createElement("dd");
      const active = current?.[key] ?? original;
      if (Object.hasOwn(allocated, key)) {
        const split = total => {
          const extra = total - allocated[key];
          return `${format(allocated[key])} ${extra < 0 ? "−" : "+"} ${format(Math.abs(extra))}`;
        };
        value.textContent = split(active);
        value.title = `原始：${split(original)} ＝ ${format(original)}${active !== original ? `；變更後合計：${format(active)}` : ""}`;
        if (active !== original) {
          const diff = active - original;
          const badge = document.createElement("span");
          badge.className = "delta-tag";
          badge.textContent = `${diff > 0 ? "+" : "−"}${format(Math.abs(diff))}`;
          badge.dataset.direction = diff > 0 ? "up" : "down";
          value.append(badge);
        }
      } else {
        value.textContent = format(original);
        if (key === "前 ATK" || key === "後 ATK" || key === "精煉 ATK") {
          cell.title = atkTooltip;
        }
        if (key === "精煉 ATK" && atkDetail?.overrefine > 0 && active === original) {
          value.textContent = `${format(original)} (+${format(atkDetail.overrefine)})`;
        }
        if (active !== original) {
          const updated = document.createElement("span");
          updated.className = "delta-tag";
          updated.textContent = `→ ${format(active)}`;
          updated.dataset.direction = active > original ? "up" : "down";
          value.append(updated);
        }
      }
      cell.append(label, value);
      return cell;
    }));

    showEquipment(preview);
  } catch (error) {
    if (version === statsVersion) $("stats-caption").textContent = error.message;
  }
}

async function applyLoadedSnapshot(nextPayload, {save = true, sourceLabel = "", overrides, rebirths, firstJobLv, simPreset} = {}) {
  const loadId = ++snapshotLoadSeq;
  $("fields").disabled = true;
  if ($("refresh")) $("refresh").disabled = true;
  statsVersion++;
  $("result").hidden = true;
  $("status").textContent = "正在載入角色資料…";
  try {
    await Promise.all([ensureTargets(), ensureJobNames()]);
    if (loadId !== snapshotLoadSeq) return;
    const isWrapped = Boolean(nextPayload?.snapshot && (nextPayload?.isBuild || nextPayload?.roDpsBuild));
    snapshot = normalizeSnapshot(isWrapped ? nextPayload.snapshot : nextPayload);
    currentEquipOverrides = cleanEquipOverrides(overrides ?? (isWrapped ? nextPayload.equipOverrides : {})) ?? {};
    const rbObj = snapshot.character?.rebirth;
    const inferredRb = rbObj && typeof rbObj === "object"
      ? Math.max(1, Math.min(11, 1 + (Number.isFinite(Number(rbObj.count)) ? Math.max(0, Math.trunc(Number(rbObj.count))) : 0)))
      : (jobMap.get(snapshot.character?.job)?.upper ? 1 : 0);
    const passedRb = rebirths ?? (isWrapped ? nextPayload.rebirths : undefined);
    currentRebirths = passedRb == null
      ? inferredRb
      : (rbObj && inferredRb > passedRb ? inferredRb : passedRb);
    currentFirstJobLv = firstJobLv ?? (isWrapped ? nextPayload.firstJobLv : 50) ?? 50;
    const resolvedSimPreset = simPreset ?? (isWrapped ? nextPayload.simPreset : null) ?? null;

    const [nextSkills, nextSupport, nextScenario] = await Promise.all([engine("skills"), engine("supportSkills"), engine("scenario")]);
    if (loadId !== snapshotLoadSeq) return;
    skills = nextSkills;
    supportSkillList = nextSupport;
    scenario = nextScenario;
    renderScenario();
    renderAttackSkillSelector();
    renderSupportSkillSelector();
    fillMonsters();
    if (resolvedSimPreset) {
      restoreDpsSettings(resolvedSimPreset);
    }
    updateHeaderRole();

    if (save && !isExtension) {
      upsertSavedCharacter(snapshot, {
        overrides: currentEquipOverrides,
        rebirths: currentRebirths,
        firstJobLv: currentFirstJobLv,
        simPreset: resolvedSimPreset,
      });
    } else if (!isExtension) {
      renderSavedBar();
    }

    if (!isExtension) $("import-drawer").hidden = true;
    $("fields").disabled = false;
    lastSimContext = null;
    simDirty = true;
    updateAdvancedSimBadge();
    updateLiveDpsBar();
    renderComparePanel();
    $("status").textContent = sourceLabel ? `已載入「${snapshot.character.name}」（${sourceLabel}）。` : "";
    await showStats();
    if (loadId !== snapshotLoadSeq) return;
    if (activeTab === "simulate" && $("auto-sim-toggle")?.checked) {
      scheduleAutoSim(160);
    }
  } catch (error) {
    if (loadId === snapshotLoadSeq) $("status").textContent = error.message;
  } finally {
    if (loadId === snapshotLoadSeq && $("refresh")) $("refresh").disabled = false;
  }
}

async function loadFromExtension() {
  $("fields").disabled = $("refresh").disabled = true;
  statsVersion++;
  $("result").hidden = true;
  $("status").textContent = "正在讀取遊戲分頁角色資料…";
  try {
    const [loadedSnap] = await Promise.all([readCharacterFromExtension(), ensureTargets(), ensureJobNames()]);
    await applyLoadedSnapshot(loadedSnap, {save: false});
  } catch (error) {
    $("role").textContent = "尚未讀取角色";
    $("status").textContent = error.message;
    $("refresh").disabled = false;
  }
}

function showDefense(defense, trials, invincible = false) {
  $("defense").hidden = !defense;
  if (!defense) return;
  $("taken").textContent = format(defense.averageDamage);
  $("incoming-dps").textContent = format(defense.damagePerSecond);
  $("survival").textContent = invincible
    ? `角色不死模式（HP 最低維持 1）· 期末平均 HP ${format(defense.endingHp)}`
    : `存活 ${trials - defense.deaths}／${trials} 次 · 期末平均 HP ${format(defense.endingHp)}` +
      (defense.averageDeath === null ? "" : ` · 倒下樣本平均撐 ${seconds(defense.averageDeath)}`);
  $("incoming-sources").textContent = defense.received.length
    ? `平均承傷來源：${defense.received.map(({name, average}) => `${name} ${format(average)}`).join(" · ")}`
    : "這些樣本中沒有受到怪物傷害。";
}

function showTimeline(timeline, total) {
  $("timeline-title").textContent = total > timeline.length
    ? `對戰紀錄 · 第 1 次模擬（前 ${timeline.length} 筆）`
    : "對戰紀錄 · 第 1 次模擬";
  $("timeline").replaceChildren(...timeline.map(({at, text, hp, sp, kind}) => {
    const row = document.createElement("li");
    row.dataset.kind = kind;
    const time = document.createElement("time");
    time.textContent = (at / 1000).toFixed(2).padStart(6, "0");
    const content = document.createElement("span");
    content.textContent = text;
    const health = document.createElement("span");
    health.className = "log-hp";
    health.textContent = `HP ${format(hp)} · SP ${format(sp)}`;
    row.append(time, content, health);
    return row;
  }));
}

function renderSongEffects(songs) {
  const block = $("song-effects");
  block.hidden = !songs.length;
  const labels = {flee:"迴避", perfectDodge:"完全迴避", songHaste:"攻速加成", castRate:"詠唱時間",
    delayRate:"施放延遲", maxHpRate:"最大 HP", hit:"命中", crit:"暴擊", maxSpRate:"最大 SP", useSpRate:"SP 消耗"};
  const percent = new Set(["perfectDodge", "songHaste", "castRate", "delayRate", "maxHpRate", "maxSpRate", "useSpRate"]);
  $("song-breakdown").replaceChildren(...songs.map(song => {
    const row = document.createElement("li");
    const effects = Object.entries(song.bonuses).map(([key, value]) =>
      `${labels[key] ?? key} ${value >= 0 ? "+" : ""}${format(value)}${percent.has(key) ? "%" : ""}`);
    if (song.heal > 0) effects.push(`每 ${seconds(song.interval)}回復 ${format(song.heal)} HP`);
    row.textContent = `${song.name} · ${effects.join("、")}`;
    return row;
  }));
}

function updateLiveDpsBar({busy = false} = {}) {
  const bar = $("live-dps-bar");
  const valEl = $("live-dps-val");
  const deltaEl = $("live-dps-delta");
  const busyEl = $("live-dps-busy");
  const metaEl = $("live-dps-meta");
  const resDeltaEl = $("result-dps-delta");
  if (busyEl) busyEl.hidden = !busy;
  if (bar) bar.classList.toggle("is-updating", busy);
  if ($("result")) $("result").classList.toggle("is-updating", busy);
  if (!valEl || !metaEl) return;

  const lblEl = $("live-dps-label");
  if (!lastSimContext) {
    if (lblEl) lblEl.textContent = $("mode")?.value === "support" ? "輔助效率" : "對王 DPS";
    valEl.textContent = "—";
    if (deltaEl) deltaEl.hidden = true;
    if (resDeltaEl) resDeltaEl.hidden = true;
    metaEl.textContent = snapshot
      ? "調整條件將自動試算，或點右側「立即試算」"
      : "匯入角色後即可自動試算 DPS";
    return;
  }

  const sr = lastSimContext.supportReport;
  if (sr) {
    if (lblEl) lblEl.textContent = sr.primaryLabel;
    valEl.textContent = `${format(Math.round(sr.primaryTotal))} ${sr.primaryUnit}`;
    const partyTxt = sr.partyTotal != null ? ` · ${sr.allyCount}人共 ${format(Math.round(sr.partyTotal))} ${sr.primaryUnit}` : "";
    metaEl.textContent = `${sr.skillName} Lv.${sr.level} · 平均 ${format(sr.primaryPerSecond)} ${sr.primaryRateUnit}${partyTxt} · 施放 ${format(sr.primaryCasts)} 次`;
  } else {
    if (lblEl) lblEl.textContent = "對王 DPS";
    valEl.textContent = format(lastSimContext.dps);
    const ttkStr = lastSimContext.averageKill == null ? "未擊殺" : seconds(lastSimContext.averageKill);
    metaEl.textContent = `${lastSimContext.monsterName} · ${lastSimContext.modeLabel} · 首殺 ${ttkStr} · 命 ${format(lastSimContext.hit)}% 爆 ${format(lastSimContext.crit)}% 速 ${format(lastSimContext.aspd)}`;
  }

  const baseline = compareRecords.find(r => r.id === compareBaselineId) ?? compareRecords[0] ?? null;
  const applyDelta = el => {
    if (!el) return;
    if (!baseline) {
      el.hidden = true;
      return;
    }
    const diff = lastSimContext.dps - baseline.dps;
    const pct = baseline.dps > 0 ? (diff / baseline.dps) * 100 : null;
    const dir = Math.abs(diff) < 0.01 ? "is-flat" : (diff > 0 ? "is-up" : "is-down");
    el.hidden = false;
    el.className = `compare-delta ${dir}`;
    if (Math.abs(diff) < 0.01) {
      el.textContent = "＝ 基準";
    } else {
      const sign = diff > 0 ? "+" : "";
      el.textContent = pct == null
        ? `${sign}${format(diff)}`
        : `${sign}${format(diff)} (${sign}${format(pct)}%)`;
    }
    el.title = `與比較基準「${baseline.label}」（${format(baseline.dps)}）相比`;
  };
  applyDelta(deltaEl);
  applyDelta(sr ? $("support-result-delta") : resDeltaEl);
}

function show(result, {scroll = false} = {}) {
  const {monster, panel, lines, supportReport} = result;
  if (supportReport) {
    $("target").textContent = `${supportReport.skillName} Lv.${supportReport.level}（輔助模擬）`;
    $("monster-stats").textContent = `${supportReport.seconds} 秒實測 · 自身 MaxHP ${format(supportReport.casterMaxHp)}／MaxSP ${format(supportReport.casterMaxSp)} · INT ${supportReport.casterInt}／DEX ${supportReport.casterDex}`;
    if ($("combat-result-body")) $("combat-result-body").hidden = true;
    if ($("support-result")) {
      $("support-result").hidden = false;
      renderSupportResult($("support-result"), supportReport, {format, seconds});
    }
    renderSongEffects(result.songs);
    showDefense(null, result.trials, false);
    showTimeline(result.timeline, result.timelineCount);
    $("result").hidden = false;
    if (scroll) $("result").scrollIntoView({behavior: "smooth", block: "nearest"});
    return;
  }
  if ($("support-result")) $("support-result").hidden = true;
  if ($("combat-result-body")) $("combat-result-body").hidden = false;
  $("target").textContent = `${monster.name} · Lv ${monster.lv}`;
  $("monster-stats").textContent = `HP ${format(monster.hp)} · ${element[panel.elementTarget] ?? panel.elementTarget} ${panel.elementLvTarget} · ${race[monster.race] ?? monster.race} · ${size[monster.size]} · DEF ${format(panel.def)}／MDEF ${format(panel.mdef)}`;
  $("dps").textContent = format(result.dps);
  $("ttk").textContent = result.averageKill == null ? "未擊殺" : seconds(result.averageKill);
  $("kpi-cardrate").textContent = `×${format(panel.cardRate)}`;
  $("kpi-combat").textContent = `${format(panel.hit)}% ／ ${format(panel.crit)}% ／ ${format(panel.aspd)}`;
  $("summon-dps-grid").hidden = result.summons.count === 0;
  $("summon-dps").textContent = format(result.summons.dps);
  $("combined-dps").textContent = format(result.summons.totalDps);
  $("summon-summary").hidden = result.summons.count === 0;
  $("summon-summary").textContent = `${result.trials} 次合計召喚 ${format(result.summons.count)} 隻、擊倒 ${format(result.summons.kills)} 隻`;
  $("summary").textContent = `${result.trials} 次 × ${result.seconds} 秒 · ${result.killedTrials} 次完成首殺 · 期末平均 SP ${format(result.endingSp)}${result.mobDefense ? " · 含怪物防禦技" : " · 關閉怪物防禦技"}${result.noSummons ? " · 不含召喚小怪" : ""}${result.invincible ? " · 角色不死" : ""}${result.infiniteSp ? " · 永遠滿 SP" : ""}${result.keepAllBuffs ? " · Buff 不掉" : ""}`;
  const diag = buildDpsDiagnostics(result, {elementMap: element, raceMap: race, sizeMap: size, fmt: format});
  const combatEl = $("combat-stats");
  combatEl.replaceChildren();
  if (diag.zeroReason) {
    const alertDiv = document.createElement("div");
    alertDiv.className = "alert-error";
    alertDiv.style.marginBottom = "8px";
    alertDiv.textContent = `⚠ ${diag.zeroReason}`;
    combatEl.append(alertDiv);
  }
  combatEl.append(`起始普攻：${diag.breakdown} · 攻擊間隔 ${seconds(panel.interval)}`);
  const normalAttacks = result.normalAttacks;
  if (normalAttacks?.doubleProcs) {
    $("combat-stats").append(document.createElement("br"),
      `二刀連擊：觸發 ${format(normalAttacks.doubleProcs)} 次，命中 ${format(normalAttacks.doubleLanded)} 次（${result.trials} 次試算合計）`);
  }
  if (normalAttacks?.right && normalAttacks.left) {
    const handRange = ({min, max}) => min === max ? format(min) : `${format(min)}～${format(max)}`;
    $("combat-stats").append(document.createElement("br"),
      `雙持單次傷害（防禦技能結算前）：右手 ${handRange(normalAttacks.right)} ／ 左手 ${handRange(normalAttacks.left)}`);
  }

  const share = lines.reduce((sum, entry) => sum + entry.share, 0);
  const displayed = result.dps > 0 && share < 0.999 ? [...lines, {name: "其他傷害", share: 1 - share, casts: 0}] : lines;
  $("damage").replaceChildren(...displayed.map(entry => {
    const row = document.createElement("tr");
    const timing = entry.casts ? [entry.castMs, entry.delayMs, entry.cooldownMs]
      .map(value => seconds(value / entry.casts)).join("／") : "—";
    const range = hit => hit.min === hit.max ? format(hit.min) : `${format(hit.min)}～${format(hit.max)}`;
    const damage = [entry.normal && `一般 ${range(entry.normal)}`, entry.critical && `爆擊 ${range(entry.critical)}`]
      .filter(Boolean).join("\n") || "—";

    const c1 = document.createElement("td");
    c1.textContent = entry.name;

    const c2 = document.createElement("td");
    const wrap = document.createElement("div");
    wrap.className = "share-bar-wrap";
    const pct = Math.max(0, Math.min(100, entry.share * 100));
    const bar = document.createElement("div");
    bar.className = "share-bar";
    const fill = document.createElement("div");
    fill.className = "share-bar-fill";
    fill.style.width = `${pct.toFixed(1)}%`;
    bar.append(fill);
    const pctText = document.createElement("span");
    pctText.textContent = `${format(pct)}%`;
    wrap.append(bar, pctText);
    c2.append(wrap);

    const c3 = document.createElement("td");
    c3.textContent = damage;

    const c4 = document.createElement("td");
    c4.textContent = timing;

    row.append(c1, c2, c3, c4);
    return row;
  }));
  renderSongEffects(result.songs);
  showDefense(result.defense, result.trials, result.invincible);
  showTimeline(result.timeline, result.timelineCount);
  $("result").hidden = false;
  if (scroll) $("result").scrollIntoView({behavior: "smooth", block: "nearest"});
}

// =========================================================================
// DPS Comparison Table
// =========================================================================

function describeSimMode(options) {
  if (options.mode === "normal") return "純普攻";
  if (options.mode === "skill") {
    const sk = skills.find(s => s.id === options.skill);
    return `${sk?.name ?? options.skill} Lv.${options.level}`;
  }
  if (options.mode === "support") {
    const sk = supportSkillList.find(s => s.id === options.skill);
    return `${sk?.name ?? options.skill} Lv.${options.level}（輔助）`;
  }
  return "依掛機設定";
}

function captureSimContext(result, options) {
  const jobDef = jobMap.get(snapshot?.character?.job);
  const stats = lastPreview?.current ?? lastPreview?.base ?? null;
  const def = result.defense;
  const incomingDps = def && def.engagedMs > 0 ? (def.totalDamage / (def.engagedMs / 1000)) : null;
  const tags = [];
  if (options.monsterId === DUMMY_MONSTER_ID && options.scenario?.dummy) {
    const d = options.scenario.dummy;
    tags.push(`DEF ${d.def}/VIT ${d.vit}/MDEF ${d.mdef}`);
  }
  if (options.scenario?.ammoItemId) {
    const ammo = scenario?.ammo?.find(a => a.id === options.scenario.ammoItemId);
    if (ammo) tags.push(ammo.name);
  }
  if (result.infiniteSp) tags.push("永遠滿 SP");
  if (result.keepAllBuffs) tags.push("Buff 不掉");
  if (result.noSummons) tags.push("不含小怪");
  const ov = options.scenario?.simOverrides;
  if (ov?.critRate != null) tags.push(`爆 ${ov.critRate}%`);
  if (ov?.aspd != null) tags.push(`速 ${ov.aspd}`);
  if (ov?.hitRate != null) tags.push(`命 ${ov.hitRate}%`);
  const buffNames = lastPreview?.names ?? [];
  if (buffNames.length) tags.push(`Buff ${buffNames.length}項`);

  return {
    characterName: snapshot?.character?.name ?? "角色",
    jobId: snapshot?.character?.job ?? "",
    jobName: jobDef?.name ?? snapshot?.character?.job ?? "",
    monsterId: options.monsterId,
    monsterName: result.monster.name,
    mode: options.mode,
    skill: options.skill,
    level: options.level,
    modeLabel: describeSimMode(options),
    seconds: result.seconds,
    seed: result.seed,
    ammoItemId: options.scenario?.ammoItemId ? String(options.scenario.ammoItemId) : "",
    mobDefense: Boolean(result.mobDefense),
    counterattack: Boolean(options.counterattack),
    noSummons: Boolean(result.noSummons),
    invincible: Boolean(result.invincible),
    infiniteSp: Boolean(result.infiniteSp),
    keepAllBuffs: Boolean(result.keepAllBuffs),
    simOverrides: ov ? structuredClone(ov) : null,
    dummy: options.monsterId === DUMMY_MONSTER_ID && options.scenario?.dummy ? structuredClone(options.scenario.dummy) : null,
    tags,
    dps: result.dps,
    supportReport: result.supportReport ? structuredClone(result.supportReport) : null,
    summonDps: result.summons?.count ? result.summons.dps : 0,
    combinedDps: result.summons?.count ? result.summons.totalDps : result.dps,
    averageKill: result.averageKill,
    cardRate: result.panel.cardRate,
    hit: result.panel.hit,
    crit: result.panel.crit,
    aspd: result.panel.aspd,
    atkFront: stats?.["前 ATK"] ?? null,
    atkBack: stats?.["後 ATK"] ?? null,
    matk: stats?.["MATK"] ?? null,
    incomingDps,
  };
}

function saveCompareRecords() {
  try {
    const trimmed = compareRecords.slice(-50);
    if (trimmed.length !== compareRecords.length) compareRecords = trimmed;
    localStorage.setItem(DPS_COMPARE_STORAGE_KEY, JSON.stringify({
      baselineId: compareBaselineId,
      records: compareRecords,
    }));
  } catch {}
}

function compareContextSig(ctx) {
  if (!ctx) return "";
  return JSON.stringify([
    ctx.characterName, ctx.jobId, ctx.monsterId, ctx.dummy, ctx.mode, ctx.skill, ctx.level,
    ctx.seconds, ctx.ammoItemId, ctx.noSummons, ctx.infiniteSp, ctx.keepAllBuffs, ctx.simOverrides, ctx.tags,
  ]);
}

function recordCurrentComparison({auto = false} = {}) {
  if (!lastSimContext) {
    if ($("compare-record-feedback")) $("compare-record-feedback").textContent = "請先執行一次模擬計算。";
    return;
  }
  if (auto && compareRecords.length) {
    const lastRec = compareRecords[compareRecords.length - 1];
    if (compareContextSig(lastRec) === compareContextSig(lastSimContext) && lastRec.seed === lastSimContext.seed) {
      return;
    }
  }
  const input = $("compare-label-input");
  const custom = auto ? "" : (input?.value?.trim() ?? "");
  const autoName = `${lastSimContext.characterName} · ${lastSimContext.modeLabel}${lastSimContext.tags?.length ? `（${lastSimContext.tags.slice(0, 2).join("、")}）` : ""}`;
  const label = custom || autoName;
  const record = {
    id: compareNextId++,
    label,
    ...structuredClone(lastSimContext),
  };
  compareRecords.push(record);
  if (compareBaselineId == null) compareBaselineId = record.id;
  if (!auto && custom && input) input.value = "";
  saveCompareRecords();
  if ($("compare-record-feedback")) $("compare-record-feedback").textContent = `已加入比較（共 ${compareRecords.length} 組）`;
  renderComparePanel();
  updateLiveDpsBar();
}

function applyCompareRecord(rec) {
  if (!rec || !snapshot) return;
  if (rec.dummy) applyDummyForm(rec.dummy);
  if (rec.monsterId && [...$("monster").options].some(o => o.value === String(rec.monsterId))) {
    $("monster").value = String(rec.monsterId);
  }
  if (rec.mode && [...$("mode").options].some(o => o.value === rec.mode && !o.disabled)) {
    $("mode").value = rec.mode;
    $("skill-fields").hidden = rec.mode !== "skill";
  }
  if (rec.skill && skills.some(s => s.id === rec.skill)) {
    $("skill").value = rec.skill;
    fillLevels();
    if (rec.level && [...$("skill-level").options].some(o => o.value === String(rec.level))) {
      $("skill-level").value = String(rec.level);
    }
  }
  if (rec.seconds && [...$("seconds").options].some(o => o.value === String(rec.seconds))) {
    $("seconds").value = String(rec.seconds);
  }
  if (rec.ammoItemId !== undefined && [...$("ammo-choice").options].some(o => o.value === String(rec.ammoItemId))) {
    $("ammo-choice").value = String(rec.ammoItemId);
  }
  $("mob-defense").checked = Boolean(rec.mobDefense);
  $("counterattack").checked = Boolean(rec.counterattack);
  $("no-summons").checked = Boolean(rec.noSummons);
  $("invincible").checked = Boolean(rec.invincible);
  if ($("infinite-sp")) $("infinite-sp").checked = Boolean(rec.infiniteSp);
  if ($("keep-all-buffs")) $("keep-all-buffs").checked = Boolean(rec.keepAllBuffs);
  if ($("override-crit")) $("override-crit").value = rec.simOverrides?.critRate != null ? String(rec.simOverrides.critRate) : "";
  if ($("override-aspd")) $("override-aspd").value = rec.simOverrides?.aspd != null ? String(rec.simOverrides.aspd) : "";
  if ($("override-hit")) $("override-hit").value = rec.simOverrides?.hitRate != null ? String(rec.simOverrides.hitRate) : "";
  if ($("override-all-skills-crit")) $("override-all-skills-crit").checked = Boolean(rec.simOverrides?.allSkillsCanCrit);

  updateMonsterPreview();
  updateSkillPrereqHint();
  updateAdvancedSimBadge();
  scheduleStats();
  $("status").textContent = `已套用方案「${rec.label}」條件，正在重算 DPS…`;
  void runSimulation({scrollToResult: false, silent: false});
}

function renderComparePanel() {
  const panel = $("dps-compare-panel");
  const tbody = $("compare-tbody");
  if (!panel || !tbody) return;
  if (!compareRecords.length) {
    panel.hidden = true;
    tbody.replaceChildren();
    return;
  }
  panel.hidden = false;

  let baseline = compareRecords.find(r => r.id === compareBaselineId);
  if (!baseline) {
    baseline = compareRecords[0];
    compareBaselineId = baseline.id;
  }
  const maxDps = Math.max(...compareRecords.map(r => r.dps), 1);
  const bestRec = compareRecords.length >= 2
    ? compareRecords.reduce((best, r) => (r.dps > best.dps ? r : best), compareRecords[0])
    : null;
  $("compare-title").textContent = `試算方案 DPS 比較（共 ${compareRecords.length} 組）`;

  tbody.replaceChildren(...compareRecords.map(rec => {
    const isBase = rec.id === baseline.id;
    const isBest = Boolean(bestRec && rec.id === bestRec.id && bestRec.dps > 0);
    const tr = document.createElement("tr");
    if (isBase) tr.classList.add("is-baseline");
    if (isBest) tr.classList.add("is-best");

    const tdInfo = document.createElement("td");
    const nameRow = document.createElement("div");
    nameRow.className = "compare-name-row";
    const nameEl = document.createElement("span");
    nameEl.className = "compare-name";
    nameEl.textContent = rec.label;
    nameRow.append(nameEl);
    if (isBase) {
      const p = document.createElement("span");
      p.className = "compare-pill is-base";
      p.textContent = "基準";
      nameRow.append(p);
    }
    if (isBest) {
      const p = document.createElement("span");
      p.className = "compare-pill is-best";
      p.textContent = "最高 DPS";
      nameRow.append(p);
    }
    const meta = document.createElement("div");
    meta.className = "compare-meta";
    meta.textContent = `${rec.characterName}（${rec.jobName}）· ${rec.monsterName} · ${rec.modeLabel} · ${rec.seconds}秒`;

    const diffList = document.createElement("div");
    diffList.className = "compare-diff-list";
    for (const t of (rec.tags ?? [])) {
      const chip = document.createElement("span");
      chip.className = "compare-diff-chip";
      chip.textContent = t;
      diffList.append(chip);
    }
    tdInfo.append(nameRow, meta, diffList);

    const tdDps = document.createElement("td");
    const dpsLine = document.createElement("div");
    const dpsStrong = document.createElement("span");
    dpsStrong.className = "compare-dps-val";
    dpsStrong.textContent = rec.supportReport
      ? `${format(rec.dps)} ${rec.supportReport.primaryRateUnit}`
      : format(rec.dps);
    dpsLine.append(dpsStrong);

    const deltaSpan = document.createElement("span");
    if (isBase) {
      deltaSpan.className = "compare-delta is-flat";
      deltaSpan.textContent = "基準";
    } else {
      const diff = rec.dps - baseline.dps;
      const pct = baseline.dps > 0 ? (diff / baseline.dps) * 100 : null;
      const dir = Math.abs(diff) < 0.01 ? "is-flat" : (diff > 0 ? "is-up" : "is-down");
      deltaSpan.className = `compare-delta ${dir}`;
      const sign = diff > 0 ? "+" : "";
      deltaSpan.textContent = pct == null ? `${sign}${format(diff)}` : `${sign}${format(diff)} (${sign}${format(pct)}%)`;
    }
    dpsLine.append(deltaSpan);
    const barTrack = document.createElement("div");
    barTrack.className = "compare-bar-track";
    const barFill = document.createElement("div");
    barFill.className = "compare-bar-fill";
    barFill.style.width = `${Math.max(2, Math.min(100, (rec.dps / maxDps) * 100)).toFixed(1)}%`;
    barTrack.append(barFill);
    tdDps.append(dpsLine, barTrack);
    if (rec.supportReport) {
      const sub = document.createElement("div");
      sub.className = "compare-sub-metric";
      sub.textContent = `${rec.seconds}秒合計：${format(Math.round(rec.supportReport.primaryTotal))} ${rec.supportReport.primaryUnit}（${format(rec.supportReport.primaryCasts)} 次）`;
      tdDps.append(sub);
    }

    const tdTtk = document.createElement("td");
    const ttkVal = document.createElement("div");
    ttkVal.style.fontWeight = "700";
    ttkVal.style.fontVariantNumeric = "tabular-nums";
    ttkVal.textContent = rec.averageKill == null ? "未擊殺" : seconds(rec.averageKill);
    tdTtk.append(ttkVal);

    const tdStats = document.createElement("td");
    tdStats.className = "compare-stats-cell";
    const statLines = [];
    if (rec.atkFront != null && rec.atkBack != null) statLines.push(`ATK ${format(rec.atkFront)}+${format(rec.atkBack)}`);
    else if (rec.matk != null) statLines.push(`MATK ${format(rec.matk)}`);
    statLines.push(`卡倍 ×${format(rec.cardRate)}`);
    statLines.push(`命${format(rec.hit)}% 爆${format(rec.crit)}% 速${format(rec.aspd)}`);
    tdStats.textContent = statLines.join("\n");
    tdStats.style.whiteSpace = "pre-line";

    const tdAct = document.createElement("td");
    const actWrap = document.createElement("div");
    actWrap.className = "compare-actions";

    const baseBtn = document.createElement("button");
    baseBtn.type = "button";
    baseBtn.className = "btn btn-outline btn-sm";
    baseBtn.textContent = "設為基準";
    baseBtn.disabled = isBase;
    baseBtn.onclick = () => {
      compareBaselineId = rec.id;
      saveCompareRecords();
      renderComparePanel();
      updateLiveDpsBar();
    };

    const applyBtn = document.createElement("button");
    applyBtn.type = "button";
    applyBtn.className = "btn btn-primary btn-sm";
    applyBtn.textContent = "套用並重算";
    applyBtn.onclick = () => applyCompareRecord(rec);

    const renameBtn = document.createElement("button");
    renameBtn.type = "button";
    renameBtn.className = "btn btn-ghost btn-sm";
    renameBtn.textContent = "改名";
    renameBtn.onclick = () => {
      const next = window.prompt("修改方案名稱：", rec.label);
      if (next === null || !next.trim()) return;
      rec.label = next.trim();
      saveCompareRecords();
      renderComparePanel();
      updateLiveDpsBar();
    };

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn btn-ghost btn-sm";
    delBtn.textContent = "刪除";
    delBtn.onclick = () => {
      compareRecords = compareRecords.filter(r => r.id !== rec.id);
      if (compareBaselineId === rec.id) compareBaselineId = compareRecords[0]?.id ?? null;
      saveCompareRecords();
      renderComparePanel();
      updateLiveDpsBar();
    };

    actWrap.append(baseBtn, applyBtn, renameBtn, delBtn);
    tdAct.append(actWrap);
    tr.append(tdInfo, tdDps, tdTtk, tdStats, tdAct);
    return tr;
  }));
}

async function copyCompareSummary() {
  if (!compareRecords.length) return;
  const baseline = compareRecords.find(r => r.id === compareBaselineId) ?? compareRecords[0];
  const lines = [
    `【P文字冒險Q · DPS 試算比較】（基準：${baseline.label}）`,
    ...compareRecords.map((rec, i) => {
      const diff = rec.dps - baseline.dps;
      const pct = baseline.dps > 0 ? (diff / baseline.dps) * 100 : 0;
      const deltaStr = rec.id === baseline.id
        ? "基準"
        : `${diff >= 0 ? "+" : ""}${format(diff)} (${diff >= 0 ? "+" : ""}${format(pct)}%)`;
      const ttkStr = rec.averageKill == null ? "未擊殺" : seconds(rec.averageKill);
      return `${i + 1}. ${rec.label}｜對 ${rec.monsterName} DPS ${format(rec.dps)} [${deltaStr}]｜首殺 ${ttkStr}｜卡倍 ×${format(rec.cardRate)}`;
    }),
  ];
  const text = lines.join("\n");
  try {
    await navigator.clipboard.writeText(text);
    $("status").textContent = "已複製 DPS 比較摘要到剪貼簿。";
  } catch {
    prompt("請手動複製比較摘要：", text);
  }
}

// =========================================================================
// Event Wiring
// =========================================================================

$("theme-toggle").onclick = () => {
  const isDark = document.documentElement.dataset.theme === "dark" ||
    (!document.documentElement.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);
  const next = isDark ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem(THEME_STORAGE_KEY, next); } catch {}
};

$("mobile-stats-toggle").onclick = () => {
  const sidebar = $("character-panel");
  const expanded = sidebar.classList.toggle("is-expanded");
  $("mobile-stats-toggle").setAttribute("aria-expanded", String(expanded));
  $("mobile-stats-toggle").textContent = expanded ? "收合完整能力" : "展開完整能力";
};

for (const btn of document.querySelectorAll(".tab-btn")) {
  btn.onclick = () => switchTab(btn.dataset.tab);
}

$("scenario").addEventListener("input", event => {
  if (event.target.closest("#active-buffs")) syncActiveBuffControls();
  if (event.target.type !== "search") scheduleStats();
});
$("monster-statuses").addEventListener("input", event => {
  if (event.target.type !== "search") {
    scheduleStats();
    scheduleAutoSim(260);
  }
  updateMonsterStatusSummary();
  updateMonsterPreview();
});
$("quick-active-buffs").onchange = () => { setAllActiveBuffs($("quick-active-buffs").checked); scheduleAutoSim(160); };
$("keep-active-buffs").onchange = scheduleStats;
$("active-buffs-all").onclick = () => setAllActiveBuffs(true);
$("active-buffs-none").onclick = () => setAllActiveBuffs(false);
$("buff-filter").oninput = () => filterEffects("buff");
$("status-filter").oninput = () => filterEffects("status");

for (const pill of document.querySelectorAll("[data-buff-cat]")) {
  pill.onclick = () => {
    buffCategoryFilter = pill.dataset.buffCat;
    for (const p of document.querySelectorAll("[data-buff-cat]")) p.classList.toggle("is-active", p === pill);
    filterEffects("buff");
  };
}
$("clear-manual-buffs").onclick = () => {
  for (const row of $("extra-buffs").children) {
    const cb = row.querySelector(".effect-toggle");
    if (cb.checked) {
      cb.checked = false;
      const fs = row.querySelector(".effect-parameters");
      fs.hidden = fs.disabled = true;
    }
  }
  filterEffects("buff");
  updateBuffTabBadge();
  scheduleStats();
};
$("clear-monster-statuses").onclick = () => {
  for (const row of $("monster-statuses").children) {
    const cb = row.querySelector(".effect-toggle");
    if (cb.checked) {
      cb.checked = false;
      const fs = row.querySelector(".effect-parameters");
      fs.hidden = fs.disabled = true;
    }
  }
  filterEffects("status");
  updateBuffTabBadge();
  updateMonsterPreview();
  scheduleStats();
  scheduleAutoSim(160);
};

$("calculator").addEventListener("input", event => {
  if (event.target.type !== "search") {
    updateAdvancedSimBadge();
    if (!event.target.closest(".single-hit-box")) scheduleAutoSim(380);
  }
});
$("calculator").addEventListener("change", event => {
  if (event.target.type !== "search") {
    updateAdvancedSimBadge();
    if (!event.target.closest(".single-hit-box")) scheduleAutoSim(180);
  }
});
$("ammo-choice").onchange = () => { scheduleStats(); scheduleAutoSim(150); };
$("search").oninput = fillMonsters;
$("monster").onchange = () => { updateMonsterPreview(); scheduleStats(); scheduleAutoSim(140); };
$("skill").onchange = () => { fillLevels(); scheduleAutoSim(160); };
$("skill-level").addEventListener("change", () => { updateSkillPrereqHint(); scheduleAutoSim(160); });
$("support-skill")?.addEventListener("change", () => { fillSupportLevels(); scheduleAutoSim(160); });
$("support-skill-level")?.addEventListener("change", () => { syncSupportOptionVisibility($, supportSkillList); scheduleAutoSim(160); });
$("support-auto-hpconv")?.addEventListener("change", () => { syncSupportOptionVisibility($, supportSkillList); scheduleAutoSim(160); });
$("support-self-heal-mode")?.addEventListener("change", () => { syncSupportOptionVisibility($, supportSkillList); scheduleAutoSim(160); });
$("mode").onchange = () => {
  syncModeFields();
  updateSkillPrereqHint();
  scheduleStats();
  scheduleAutoSim(140);
};
$("invincible").onchange = () => { if ($("invincible").checked) $("counterattack").checked = true; updateAdvancedSimBadge(); };
function syncSoulChangeFields() {
  const disabled = !$("soul-change").checked;
  $("soul-change-options").hidden = disabled;
  const trigger = $("soul-change-trigger");
  trigger.disabled = disabled;
  const threshold = trigger.value === "threshold";
  for (const [id, show] of [["soul-change-interval", !threshold], ["soul-change-threshold", threshold]]) {
    const input = $(id);
    input.parentElement.hidden = !show;
    input.disabled = disabled || !show;
  }
  for (const id of ["soul-change-dex", "soul-change-hp", "soul-change-sp", "soul-change-min-sp", "soul-change-heal-amount"]) {
    $(id).disabled = disabled;
  }
  $("soul-change-heal-interval").disabled = disabled || Number($("soul-change-heal-amount").value) === 0;
  $("soul-change-min-sp").max = $("soul-change-sp").value;
}
$("soul-change").addEventListener("change", syncSoulChangeFields);
$("soul-change-trigger").addEventListener("change", syncSoulChangeFields);
$("soul-change-sp").addEventListener("input", syncSoulChangeFields);
$("soul-change-heal-amount").addEventListener("input", syncSoulChangeFields);
syncSoulChangeFields();

$("counterattack").onchange = () => { if (!$("counterattack").checked) $("invincible").checked = false; };

$("calculator").addEventListener("invalid", event => {
  const row = event.target.closest(".effect-row");
  if (!row) return;
  const isStatus = row.parentElement.id === "monster-statuses";
  if (isStatus) {
    switchTab("simulate");
    $("monster-status-details").open = true;
  } else {
    switchTab("buffs");
  }
  if (!row.hidden) return;
  const type = isStatus ? "status" : "buff";
  $(`${type}-filter`).value = "";
  if (type === "buff") buffCategoryFilter = "all";
  filterEffects(type);
}, true);

let simulationSeed;

function scheduleAutoSim(delay = 280) {
  simDirty = true;
  if (!snapshot) return;
  if (!$("auto-sim-toggle")?.checked) return;
  if (activeTab !== "simulate") return;
  if ($("mode")?.value !== "support" && !$("monster")?.value) return;
  clearTimeout(autoSimTimer);
  autoSimTimer = setTimeout(() => {
    autoSimTimer = null;
    if (activeTab === "simulate" && $("auto-sim-toggle")?.checked) {
      void runSimulation({scrollToResult: false, silent: true});
    }
  }, delay);
}

async function runSimulation({reroll = false, scrollToResult = false, silent = false} = {}) {
  if (!snapshot) return;
  const modeVal = $("mode").value;
  const isSupport = modeVal === "support";
  if (!isSupport && !$("monster").value) {
    if (!silent) $("status").textContent = "請先選擇目標怪物。";
    return;
  }
  clearTimeout(autoSimTimer);
  const reqId = ++simRequestSeq;
  const options = {
    monsterId: Number($("monster").value) || DUMMY_MONSTER_ID,
    seed: simulationSeed,
    mode: modeVal,
    skill: isSupport ? $("support-skill")?.value : $("skill").value,
    level: isSupport ? Number($("support-skill-level")?.value || 1) : Number($("skill-level").value),
    supportOptions: isSupport ? readSupportOptions($) : undefined,
    seconds: Number($("seconds").value),
    mobDefense: $("mob-defense").checked,
    counterattack: $("counterattack").checked,
    noSummons: $("no-summons").checked,
    invincible: $("invincible").checked,
    soulChange: $("soul-change").checked ? {
      ...($("soul-change-trigger").value === "threshold"
        ? {spBelow: Number($("soul-change-threshold").value)}
        : {interval: Number($("soul-change-interval").value)}),
      casterDex: Number($("soul-change-dex").value),
      casterMaxHp: Number($("soul-change-hp").value),
      casterMaxSp: Number($("soul-change-sp").value),
      casterMinSp: Number($("soul-change-min-sp").value),
      healAmount: Number($("soul-change-heal-amount").value),
      healInterval: Number($("soul-change-heal-interval").value),
    } : undefined,
    scenario: readScenario(),
  };
  if (reroll) {
    const nextSeed = crypto.getRandomValues(new Uint32Array(1))[0];
    options.seed = nextSeed === (simulationSeed ?? 91237) ? (nextSeed + 1) >>> 0 : nextSeed;
  }
  if ($("live-sim-run")) $("live-sim-run").disabled = true;
  if ($("live-sim-reroll")) $("live-sim-reroll").disabled = true;
  updateLiveDpsBar({busy: true});
  if (!silent) {
    if ($("compare-record-feedback")) $("compare-record-feedback").textContent = "";
    $("status").textContent = isSupport ? "正在本機模擬輔助技能循環…" : "正在本機模擬 16 場戰鬥…";
  }
  try {
    const result = await engine("simulate", options);
    if (reqId !== simRequestSeq) return;
    simulationSeed = result.seed;
    simDirty = false;
    show(result, {scroll: scrollToResult});
    if (!result.supportReport) $("summary").append(` · 亂數種子 ${result.seed}`);
    lastSimContext = captureSimContext(result, options);
    updateLiveDpsBar({busy: false});
    if ($("compare-auto-record")?.checked) {
      recordCurrentComparison({auto: true});
    }
    if (!silent) $("status").textContent = "";
  } catch (error) {
    if (reqId === simRequestSeq) $("status").textContent = error.message;
  } finally {
    if (reqId === simRequestSeq) {
      if ($("live-sim-run")) $("live-sim-run").disabled = false;
      if ($("live-sim-reroll")) $("live-sim-reroll").disabled = false;
      updateLiveDpsBar({busy: false});
    }
  }
}

$("calculator").onsubmit = async event => {
  event.preventDefault();
  const isReroll = event.submitter?.id === "reroll";
  await runSimulation({reroll: isReroll, scrollToResult: !isReroll, silent: false});
};

// Live sticky bar, comparison, and shortcut wiring
try {
  const savedAuto = localStorage.getItem(DPS_AUTOSIM_STORAGE_KEY);
  if (savedAuto === "0" && $("auto-sim-toggle")) $("auto-sim-toggle").checked = false;
} catch {}
if ($("auto-sim-toggle")) {
  $("auto-sim-toggle").onchange = () => {
    try { localStorage.setItem(DPS_AUTOSIM_STORAGE_KEY, $("auto-sim-toggle").checked ? "1" : "0"); } catch {}
    if ($("auto-sim-toggle").checked && simDirty && activeTab === "simulate") scheduleAutoSim(100);
  };
}
if ($("live-sim-run")) $("live-sim-run").onclick = () => { void runSimulation({reroll: false, scrollToResult: false, silent: false}); };
if ($("live-sim-reroll")) $("live-sim-reroll").onclick = () => { void runSimulation({reroll: true, scrollToResult: false, silent: false}); };
if ($("live-compare-record")) {
  $("live-compare-record").onclick = async () => {
    if (!lastSimContext || simDirty) await runSimulation({reroll: false, scrollToResult: false, silent: false});
    recordCurrentComparison({auto: false});
  };
}
if ($("compare-record-btn")) {
  $("compare-record-btn").onclick = async () => {
    if (!lastSimContext || simDirty) await runSimulation({reroll: false, scrollToResult: false, silent: false});
    recordCurrentComparison({auto: false});
  };
}
if ($("compare-label-input")) {
  $("compare-label-input").addEventListener("keydown", async e => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (!lastSimContext || simDirty) await runSimulation({reroll: false, scrollToResult: false, silent: false});
      recordCurrentComparison({auto: false});
    }
  });
}
if ($("compare-copy-btn")) $("compare-copy-btn").onclick = () => { void copyCompareSummary(); };
if ($("compare-clear-btn")) {
  $("compare-clear-btn").onclick = () => {
    compareRecords = [];
    compareBaselineId = null;
    saveCompareRecords();
    if ($("compare-record-feedback")) $("compare-record-feedback").textContent = "";
    renderComparePanel();
    updateLiveDpsBar();
  };
}
document.addEventListener("keydown", event => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && activeTab === "simulate" && snapshot) {
    event.preventDefault();
    void runSimulation({reroll: false, scrollToResult: false, silent: false});
  }
});
renderComparePanel();
updateLiveDpsBar();

// =========================================================================
// Web Mode Setup (Bookmarklet Import Only)
// =========================================================================

function setupWebMode() {
  $("back-route").hidden = false;
  $("toggle-import").hidden = false;

  $("toggle-import").onclick = () => {
    const drawer = $("import-drawer");
    drawer.hidden = !drawer.hidden;
    if (!drawer.hidden) drawer.scrollIntoView({behavior: "smooth", block: "nearest"});
  };
  $("close-import").onclick = () => { $("import-drawer").hidden = true; };

  const isHttp = location.protocol === "http:" || location.protocol === "https:";
  const pageUrl = `${location.origin}${location.pathname}`;
  const bookmarkletHref = buildBookmarklet(pageUrl);
  const {isIos, isSafari, isMobile} = isIosOrSafariBrowser();

  $("bookmarklet-link").href = bookmarkletHref;
  $("bookmarklet-link").hidden = isMobile;
  $("bookmarklet-link").onclick = event => {
    event.preventDefault();
    $("copy-status").textContent = "請把此按鈕拖曳到書籤列，或點左邊「複製書籤程式碼」。";
  };
  if (isIos || (isSafari && isMobile)) {
    if ($("safari-guide-box")) $("safari-guide-box").hidden = false;
    if ($("bookmarklet-steps")) $("bookmarklet-steps").hidden = true;
  }
  if ($("bookmarklet-code-input")) {
    $("bookmarklet-code-input").value = bookmarkletHref;
    $("bookmarklet-code-input").onclick = () => {
      $("bookmarklet-code-input").select();
      $("bookmarklet-code-input").setSelectionRange(0, bookmarkletHref.length);
    };
  }
  if (!isHttp) {
    $("bookmarklet-origin-hint").textContent = "目前是以本機檔案開啟，書籤跨分頁傳送需要透過 https://（如 GitHub Pages）或 localhost 網址開啟。";
  }

  $("copy-bookmarklet").onclick = async () => {
    const ok = await copyTextToClipboard(bookmarkletHref);
    if (ok) {
      $("copy-status").textContent = isIos
        ? "已複製！請點 Safari 底部「分享」→「加入書籤」，再到書籤點「編輯」清空網址貼上。"
        : "已複製書籤程式碼！請貼到新書籤的網址欄。";
    } else {
      if ($("bookmarklet-fallback-wrap")) $("bookmarklet-fallback-wrap").hidden = false;
      $("bookmarklet-code-input")?.focus();
      $("bookmarklet-code-input")?.select();
      $("copy-status").textContent = "系統阻擋自動複製，請直接長按下方欄位複製。";
    }
  };

  const loadShareLinkString = async raw => {
    const statusEl = $("share-link-status");
    const text = String(raw ?? "").trim();
    if (!text) {
      if (statusEl) statusEl.textContent = "請先貼上由電腦「傳到手機」產生的連結，或貼上工作室匯出的 roDpsBuild JSON。";
      return;
    }
    try {
      let loaded = null;
      if (/#(gz|b64)=/.test(text)) {
        loaded = await decodeHashPayload(text);
      } else if (text.startsWith("{")) {
        loaded = normalizeImportedBuild(JSON.parse(text));
      }
      if (!loaded) {
        if (statusEl) statusEl.textContent = "找不到有效的傳送碼或角色 JSON（支援 #gz=／#b64= 連結與 roDpsBuild JSON）。";
        return;
      }
      if ($("share-link-input")) $("share-link-input").value = "";
      if (statusEl) statusEl.textContent = "";
      await applyLoadedSnapshot(loaded, {save: true, sourceLabel: loaded.isBuild ? "從完整配裝載入" : "從傳送連結載入"});
    } catch (error) {
      if (statusEl) statusEl.textContent = `載入失敗：${error.message}`;
    }
  };

  if ($("paste-share-link")) {
    $("paste-share-link").onclick = async () => {
      const statusEl = $("share-link-status");
      if (!navigator.clipboard?.readText) {
        if (statusEl) statusEl.textContent = "Safari 請直接點下方輸入框長按「貼上」，貼上後將自動載入。";
        $("share-link-input")?.focus();
        return;
      }
      try {
        const text = await navigator.clipboard.readText();
        await loadShareLinkString(text);
      } catch {
        if (statusEl) statusEl.textContent = "請直接點下方輸入框長按「貼上」，貼上後將自動載入。";
        $("share-link-input")?.focus();
      }
    };
  }
  if ($("load-share-link")) {
    $("load-share-link").onclick = () => { void loadShareLinkString($("share-link-input")?.value); };
  }
  if ($("share-link-input")) {
    $("share-link-input").addEventListener("paste", () => {
      setTimeout(() => { void loadShareLinkString($("share-link-input")?.value); }, 30);
    });
  }

  if ($("share-char-link")) {
    $("share-char-link").onclick = async () => {
      if (!snapshot) return;
      try {
        $("status").textContent = "正在產生手機傳送連結…";
        const buildPayload = {
          roDpsBuild: 2,
          rebirths: currentRebirths,
          firstJobLv: currentFirstJobLv,
          equipOverrides: cleanEquipOverrides(currentEquipOverrides) ?? {},
          simPreset: collectDpsSettings(),
          snapshot,
        };
        const hash = await encodeSnapshotHash(buildPayload);
        const shareUrl = `${pageUrl}${hash}`;
        if (navigator.share && isMobile) {
          try {
            await navigator.share({title: `RO DPS · ${snapshot.character.name}`, url: shareUrl});
            $("status").textContent = `已開啟系統分享「${snapshot.character.name}」傳送連結。`;
            return;
          } catch {}
        }
        const ok = await copyTextToClipboard(shareUrl);
        $("status").textContent = ok
          ? `已複製「${snapshot.character.name}」傳送連結！透過 LINE／AirDrop 傳到手機點擊即可免書籤秒開。`
          : "無法自動複製，請確認瀏覽器剪貼簿權限。";
      } catch (error) {
        $("status").textContent = `產生連結失敗：${error.message}`;
      }
    };
  }

  $("saved-character").onchange = async () => {
    const key = $("saved-character").value;
    if (!key) return;
    const found = savedCharacters.find(entry => entry.key === key);
    if (!found) return;
    activeSavedKey = found.key;
    await applyLoadedSnapshot(found.snapshot, {
      save: false,
      overrides: found.equipOverrides ?? {},
      rebirths: found.rebirths,
      firstJobLv: found.firstJobLv ?? 50,
      simPreset: found.simPreset ?? null,
      sourceLabel: "已匯入角色",
    });
  };

  $("delete-saved").onclick = async () => {
    if (!activeSavedKey) return;
    savedCharacters = savedCharacters.filter(entry => entry.key !== activeSavedKey);
    persistSavedList();
    if (savedCharacters.length) {
      const next = savedCharacters[0];
      activeSavedKey = next.key;
      renderSavedBar();
      await applyLoadedSnapshot(next.snapshot, {
        save: false,
        overrides: next.equipOverrides ?? {},
        rebirths: next.rebirths,
        firstJobLv: next.firstJobLv ?? 50,
        simPreset: next.simPreset ?? null,
        sourceLabel: "已切換角色",
      });
    } else {
      activeSavedKey = "";
      snapshot = null;
      renderSavedBar();
      updateHeaderRole();
      clearStatsDisplay();
      $("fields").disabled = true;
      $("result").hidden = true;
      $("import-drawer").hidden = false;
      $("status").textContent = "已清除所有角色紀錄，請透過上方書籤小工具從 playpq.com 匯入角色。";
    }
  };

  window.addEventListener("message", event => {
    if (event.origin !== host) return;
    if (event.data?.type !== "ro-dps-snapshot" || !event.data.snapshot) return;
    if (event.data.channel && event.data.channel !== "locked") return;
    externalLoadStarted = true;
    try { event.source?.postMessage({type: "ro-dps-ack", channel: "locked"}, event.origin); } catch {}
    if (location.hash === "#waiting") history.replaceState(null, "", location.pathname + location.search);
    void applyLoadedSnapshot(event.data.snapshot, {save: true, sourceLabel: "從遊戲分頁傳送"});
  });

  window.addEventListener("hashchange", async () => {
    try {
      const fromHash = await decodeHashSnapshot();
      if (fromHash) {
        externalLoadStarted = true;
        await applyLoadedSnapshot(fromHash, {save: true, sourceLabel: "從遊戲分頁傳送"});
      }
    } catch (error) {
      $("status").textContent = error.message;
    }
  });

  const pingOpenerReady = () => {
    if (window.opener && !externalLoadStarted) {
      try { window.opener.postMessage({type: "ro-dps-ready", channel: "locked"}, host); } catch {}
    }
  };
  pingOpenerReady();
  if (location.hash === "#waiting" && window.opener) {
    let pings = 0;
    const timer = setInterval(() => {
      if (externalLoadStarted || !window.opener || ++pings > 16) { clearInterval(timer); return; }
      pingOpenerReady();
    }, 350);
  }
}

async function init() {
  try {
    if (isExtension) {
      $("refresh").hidden = false;
      $("refresh").onclick = loadFromExtension;
      await loadFromExtension();
      return;
    }

    setupWebMode();
    savedCharacters = loadSavedList();
    renderSavedBar();
    $("role").textContent = "正在載入戰鬥引擎…";

    await Promise.all([ensureTargets(), ensureJobNames()]);
    if (externalLoadStarted) return;

    try {
      const fromHash = await decodeHashSnapshot();
      if (fromHash) {
        externalLoadStarted = true;
        await applyLoadedSnapshot(fromHash, {save: true, sourceLabel: "從遊戲分頁傳送"});
        return;
      }
    } catch (error) {
      $("status").textContent = error.message;
    }

    if (externalLoadStarted) return;

    if (location.hash === "#waiting") {
      $("role").textContent = "正在等待遊戲分頁傳送角色…";
      $("status").textContent = "正在接收來自 playpq.com 的角色快照…";
      setTimeout(() => {
        if (!externalLoadStarted && !snapshot && location.hash === "#waiting") {
          history.replaceState(null, "", location.pathname + location.search);
          $("role").textContent = "傳送逾時（請更新新版書籤）";
          $("import-drawer").hidden = false;
          $("status").textContent = "等待逾時：請確認已回到遊戲分頁點選角色，或重新複製最新版書籤程式碼。";
        }
      }, 8000);
      return;
    }

    if (savedCharacters.length) {
      const first = savedCharacters[0];
      activeSavedKey = first.key;
      renderSavedBar();
      await applyLoadedSnapshot(first.snapshot, {
        save: false,
        overrides: first.equipOverrides ?? {},
        rebirths: first.rebirths,
        firstJobLv: first.firstJobLv ?? 50,
        simPreset: first.simPreset ?? null,
        sourceLabel: "已匯入角色",
      });
    } else {
      $("role").textContent = "尚未匯入角色";
      $("import-drawer").hidden = false;
      $("status").textContent = "請先建立上方「書籤小工具」，並於 playpq.com 遊戲分頁點選傳送角色。";
    }
  } catch (error) {
    $("role").textContent = "初始化失敗";
    $("status").textContent = error?.message ?? String(error);
  }
}

void init();
