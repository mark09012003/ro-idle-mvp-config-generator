// Studio 2D Simulated Combat Stage (RO-style damage pops + optional resource pack sprites + skill VFX)
import {
  getMapBackdropUrl,
  getPackSummary,
  loadBattleAvatarBundle,
  loadEffectBundle,
  loadMobSpriteBundle,
  loadStandingAvatarBundle,
  subscribeResourcePack,
} from "./resource-pack.js?v=pq-76a5343c9-10";
import { createSkillFxEngine } from "./skill-fx.js?v=pq-76a5343c9-10";

const STAGE_W = 640;
const STAGE_H = 248;
const PLAYER_X = 178;
const PLAYER_Y = 176;
const MOB_X = 462;
const MOB_Y = 176;

function parseNum(raw) {
  const n = Number(String(raw || "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export function parseSimTimeline(timeline, { monsterHp = 10000, playerMaxHp = 10000, playerMaxSp = 1000 } = {}) {
  const rows = Array.isArray(timeline) ? timeline : [];
  const events = [];
  const maxMobHp = Math.max(1, Number(monsterHp) || 1);
  let curMobHp = maxMobHp;
  let totalDamage = 0;
  let kills = 0;
  let maxTime = 0;

  for (const row of rows) {
    if (!row || typeof row.text !== "string") continue;
    const at = Math.max(0, Number(row.at) || 0);
    if (at > maxTime) maxTime = at;
    const text = row.text.trim();
    const kind = row.kind || "system";
    const hp = Number.isFinite(Number(row.hp)) ? Number(row.hp) : playerMaxHp;
    const sp = Number.isFinite(Number(row.sp)) ? Number(row.sp) : playerMaxSp;

    // 1. Player attack / skill hit on main target
    const hitM = text.match(/^(.+?)\s*·\s*(爆擊\s*)?造成\s*([\d,]+)\s*傷害(?:（([^）]+)）)?/);
    if (hitM && kind === "player") {
      const skillName = hitM[1].trim();
      const crit = Boolean(hitM[2]);
      const rawDamage = parseNum(hitM[3]);
      let parts = null;
      if (hitM[4] && hitM[4].includes("＋")) {
        const parsed = hitM[4].split("＋").map(parseNum).filter((n) => n > 0);
        if (parsed.length >= 2) parts = parsed;
      }
      // Dual-wield split "右手 X＋左手 Y"
      if (!parts) {
        const dualM = text.match(/右手\s*([\d,]+)＋左手\s*([\d,]+)/);
        if (dualM) {
          const r = parseNum(dualM[1]);
          const l = parseNum(dualM[2]);
          if (r > 0 && l > 0) parts = [r, l];
        }
      }
      const effM = text.match(/（有效\s*([\d,]+)）/);
      const effective = effM ? parseNum(effM[1]) : Math.min(rawDamage, curMobHp);
      curMobHp = Math.max(0, curMobHp - effective);
      totalDamage += effective;
      const isNormal = skillName === "普攻" || skillName === "二刀連擊";
      events.push({
        at,
        type: "playerHit",
        skillName,
        crit,
        damage: rawDamage,
        effective,
        parts,
        isNormal,
        isDouble: skillName === "二刀連擊",
        hp,
        sp,
        mobHp: curMobHp,
        totalDamage,
        kills,
        text,
      });
      continue;
    }

    // 2. Player miss / blocked
    const missM = text.match(/^(.+?)\s*·\s*(未命中|被擋下|未造成傷害)/);
    if (missM && kind === "player") {
      events.push({
        at,
        type: "playerMiss",
        skillName: missM[1].trim(),
        label: missM[2] === "被擋下" ? "BLOCK" : "MISS",
        hp,
        sp,
        mobHp: curMobHp,
        totalDamage,
        kills,
        text,
      });
      continue;
    }

    // 3. Player cast start
    const castM = text.match(/^角色開始施放\s*(.+?)（詠唱\s*([\d.]+)\s*秒）/)
      || text.match(/^開始詠唱\s*(.+?)（([\d.]+)s/);
    if (castM && kind === "player") {
      events.push({
        at,
        type: "playerCast",
        skillName: castM[1].trim(),
        castMs: Math.max(120, Math.round(Number(castM[2]) * 1000)),
        hp,
        sp,
        mobHp: curMobHp,
        totalDamage,
        kills,
        text,
      });
      continue;
    }

    // 4. Monster incoming damage on player
    const takenM = text.match(/^(.+?)\s*·\s*受到\s*([\d,]+)\s*傷害/);
    if (takenM && kind === "incoming") {
      events.push({
        at,
        type: "taken",
        source: takenM[1].trim(),
        damage: parseNum(takenM[2]),
        hp,
        sp,
        mobHp: curMobHp,
        totalDamage,
        kills,
        text,
      });
      continue;
    }

    // 5. Monster attack miss / blocked
    if (kind === "monster" && /普攻\s*·\s*(未命中|被擋下)/.test(text)) {
      events.push({
        at,
        type: "mobMiss",
        label: text.includes("被擋下") ? "BLOCK" : "MISS",
        hp,
        sp,
        mobHp: curMobHp,
        totalDamage,
        kills,
        text,
      });
      continue;
    }

    // 6. Monster cast / skill / heal
    const mobCastM = text.match(/開始詠唱\s*(.+?)（([\d.]+)\s*秒）/);
    if (mobCastM && kind === "monster") {
      events.push({
        at,
        type: "mobCast",
        skillName: mobCastM[1].trim(),
        castMs: Math.max(150, Math.round(Number(mobCastM[2]) * 1000)),
        hp,
        sp,
        mobHp: curMobHp,
        totalDamage,
        kills,
        text,
      });
      continue;
    }
    const mobHealM = text.match(/回復\s*([\d,]+)\s*HP/);
    if (mobHealM && kind === "monster") {
      const heal = parseNum(mobHealM[1]);
      curMobHp = Math.min(maxMobHp, curMobHp + heal);
      events.push({
        at,
        type: "mobHeal",
        amount: heal,
        hp,
        sp,
        mobHp: curMobHp,
        totalDamage,
        kills,
        text,
      });
      continue;
    }

    // 7. Player heal / potion
    const healM = text.match(/HP\s*\+([\d,]+)/) || (kind === "player" && text.match(/回復\s*\+?([\d,]+)\s*HP/));
    if (healM) {
      const amount = parseNum(healM[1]);
      if (amount > 0) {
        events.push({
          at,
          type: "heal",
          amount,
          hp,
          sp,
          mobHp: curMobHp,
          totalDamage,
          kills,
          text,
        });
        continue;
      }
    }

    // 8. Monster killed / respawned
    if (text.startsWith("擊倒 ") && !text.startsWith("擊倒召喚物")) {
      kills += 1;
      curMobHp = 0;
      events.push({
        at,
        type: "kill",
        hp,
        sp,
        mobHp: 0,
        totalDamage,
        kills,
        text,
      });
      continue;
    }
    if (text.startsWith("下一隻 ")) {
      curMobHp = maxMobHp;
      events.push({
        at,
        type: "respawn",
        hp,
        sp,
        mobHp: curMobHp,
        totalDamage,
        kills,
        text,
      });
      continue;
    }

    // 9. Player death
    if (text === "角色倒下") {
      events.push({
        at,
        type: "death",
        hp: 0,
        sp,
        mobHp: curMobHp,
        totalDamage,
        kills,
        text,
      });
    }
  }

  return {
    events,
    durationMs: Math.max(1000, maxTime + 600),
    maxMobHp,
    playerMaxHp: Math.max(1, Number(playerMaxHp) || 1),
    playerMaxSp: Math.max(1, Number(playerMaxSp) || 1),
  };
}

function loadImage(url) {
  return new Promise((resolve) => {
    if (!url) { resolve(null); return; }
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function formatNum(n) {
  return Math.round(Number(n) || 0).toLocaleString("en-US");
}

export function createDpsStageController(containerEl, { onRequestImportPack } = {}) {
  if (!containerEl) return null;

  containerEl.innerHTML = "";
  containerEl.className = "dps-stage-wrap";

  const head = document.createElement("div");
  head.className = "dps-stage-head";
  const titleWrap = document.createElement("div");
  titleWrap.className = "dps-stage-title-wrap";
  const titleEl = document.createElement("strong");
  titleEl.textContent = "模擬攻擊回放（第 1 輪實戰）";
  const liveStatEl = document.createElement("span");
  liveStatEl.className = "dps-stage-live-stat";
  titleWrap.append(titleEl, liveStatEl);

  const packHintBtn = document.createElement("button");
  packHintBtn.type = "button";
  packHintBtn.className = "btn btn-ghost btn-sm dps-stage-pack-btn";
  packHintBtn.addEventListener("click", () => onRequestImportPack?.());

  head.append(titleWrap, packHintBtn);

  const canvasWrap = document.createElement("div");
  canvasWrap.className = "dps-stage-canvas-wrap";
  const canvas = document.createElement("canvas");
  canvas.className = "dps-stage-canvas";
  canvas.setAttribute("aria-label", "DPS 模擬戰鬥動畫舞台");
  const fxCanvas = document.createElement("canvas");
  fxCanvas.className = "dps-stage-fx-canvas";
  fxCanvas.setAttribute("aria-hidden", "true");
  canvasWrap.append(canvas, fxCanvas);

  const controls = document.createElement("div");
  controls.className = "dps-stage-controls";

  const playBtn = document.createElement("button");
  playBtn.type = "button";
  playBtn.className = "btn btn-primary btn-sm";
  playBtn.textContent = "⏸ 暫停";

  const replayBtn = document.createElement("button");
  replayBtn.type = "button";
  replayBtn.className = "btn btn-outline btn-sm";
  replayBtn.textContent = "↺ 重播";

  const speedGroup = document.createElement("div");
  speedGroup.className = "dps-stage-speeds";
  const SPEEDS = [0.5, 1, 2, 4];
  let playSpeed = 1;
  const speedBtns = SPEEDS.map((spd) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `dps-speed-btn${spd === playSpeed ? " is-active" : ""}`;
    b.textContent = `${spd}×`;
    b.addEventListener("click", () => {
      playSpeed = spd;
      speedBtns.forEach((btn, idx) => btn.classList.toggle("is-active", SPEEDS[idx] === playSpeed));
    });
    speedGroup.append(b);
    return b;
  });

  const scrubber = document.createElement("input");
  scrubber.type = "range";
  scrubber.className = "dps-stage-scrubber";
  scrubber.min = "0";
  scrubber.max = "1000";
  scrubber.value = "0";
  scrubber.setAttribute("aria-label", "回放進度");

  const timeEl = document.createElement("span");
  timeEl.className = "dps-stage-time";
  timeEl.textContent = "0.0s / 0.0s";

  controls.append(playBtn, replayBtn, speedGroup, scrubber, timeEl);

  const tickerEl = document.createElement("div");
  tickerEl.className = "dps-stage-ticker";
  tickerEl.textContent = "準備播放模擬戰鬥…";

  containerEl.append(head, canvasWrap, controls, tickerEl);

  const ctx = canvas.getContext("2d");
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = STAGE_W * dpr;
  canvas.height = STAGE_H * dpr;
  fxCanvas.width = STAGE_W * dpr;
  fxCanvas.height = STAGE_H * dpr;
  const fxEngine = createSkillFxEngine(fxCanvas, { loadEffectBundle, stageW: STAGE_W, stageH: STAGE_H });

  // Simulation playback state
  let parsed = null;
  let meta = {
    charName: "冒險者",
    jobId: "novice",
    sex: "m",
    hair: 1,
    hairColor: 0,
    riding: false,
    cart: false,
    falcon: false,
    headgear: {},
    weaponId: null,
    weaponType: "",
    hasShield: false,
    monsterId: 0,
    monsterName: "目標怪物",
    monsterLv: 1,
    mapId: "",
    skillNameToId: new Map(),
    skillLevels: {},
  };
  let playing = false;
  let simTimeMs = 0;
  let nextEventIdx = 0;
  let lastFrameTs = 0;
  let rafId = 0;
  let curPlayerHp = 1;
  let curPlayerSp = 1;
  let curMobHp = 1;
  let curTotalDamage = 0;
  let curKills = 0;
  let playerDead = false;

  // Visual transient effects
  let playerAnim = { kind: "stand", startedAt: 0, until: 0 };
  let mobAnim = { kind: "stand", startedAt: 0, until: 0 };
  let playerCast = null; // { skillName, startMs, endMs }
  let mobCast = null;
  let shakeUntil = 0;
  let shakeAmp = 0;
  const pops = [];   // RO jumping damage numbers
  const sparks = []; // Hit sparks / slashes

  // Loaded sprite assets from optional resource pack
  let assets = {
    bgImg: null,
    mobKind: "none",
    mobSheetImg: null,
    mobAnims: null,
    mobPortraitImg: null,
    avatar: null, // { bodyImg, bodyAnim, headImg, headAnim, weaponImg, weaponAnim }
  };
  let assetLoadToken = 0;

  function updatePackHint() {
    const sum = getPackSummary();
    if (!sum.loaded) {
      packHintBtn.textContent = "📦 匯入資源包顯示角色／魔物圖";
    } else if (sum.hasSkillEffects && (sum.hasBattleAvatar || sum.hasMobAnim)) {
      packHintBtn.textContent = "✓ 已套用角色／魔物與技能動畫";
    } else if (sum.hasBattleAvatar || sum.hasMobAnim) {
      packHintBtn.textContent = "✓ 已套用資源包動畫";
    } else if (sum.hasStandingAvatar) {
      packHintBtn.textContent = "✓ 已套用資源包角色形象";
    } else {
      packHintBtn.textContent = "✓ 已套用資源包圖檔";
    }
  }
  updatePackHint();

  async function reloadAssets() {
    const token = ++assetLoadToken;
    updatePackHint();
    const sum = getPackSummary();
    if (!sum.loaded) {
      assets = { bgImg: null, mobKind: "none", mobSheetImg: null, mobAnims: null, mobPortraitImg: null, avatar: null };
      drawFrame(performance.now());
      return;
    }

    const [bgUrl, mobBundle, battleAv] = await Promise.all([
      getMapBackdropUrl(meta.mapId),
      loadMobSpriteBundle(meta.monsterId),
      loadBattleAvatarBundle(meta.jobId, meta.sex, meta.hair, meta.hairColor, meta.weaponId, {
        riding: meta.riding,
        headgear: meta.headgear,
        cart: meta.cart,
        falcon: meta.falcon,
      }),
    ]);
    if (token !== assetLoadToken) return;

    const standingAv = !battleAv
      ? await loadStandingAvatarBundle(meta.jobId, meta.sex, meta.hair, meta.hairColor, {
        riding: meta.riding,
        headgear: meta.headgear,
        cart: meta.cart,
        falcon: meta.falcon,
      })
      : null;
    if (token !== assetLoadToken) return;

    const [bgImg, mobSheetImg, mobPortraitImg, bodyImg, headImg, weaponImg, trailImg, accImgs, fxBehindImgs, fxFrontImgs, standingImgs] = await Promise.all([
      loadImage(bgUrl),
      mobBundle?.kind === "sheet" ? loadImage(mobBundle.sheetUrl) : Promise.resolve(null),
      mobBundle?.kind === "portrait" ? loadImage(mobBundle.portraitUrl) : Promise.resolve(null),
      battleAv?.bodyUrl ? loadImage(battleAv.bodyUrl) : Promise.resolve(null),
      battleAv?.headUrl ? loadImage(battleAv.headUrl) : Promise.resolve(null),
      battleAv?.weaponUrl ? loadImage(battleAv.weaponUrl) : Promise.resolve(null),
      battleAv?.trailUrl ? loadImage(battleAv.trailUrl) : Promise.resolve(null),
      battleAv?.accLayers?.length ? Promise.all(battleAv.accLayers.map((a) => loadImage(a.url))) : Promise.resolve([]),
      battleAv?.fxBehind?.length ? Promise.all(battleAv.fxBehind.map((l) => loadImage(l.url))) : Promise.resolve([]),
      battleAv?.fxFront?.length ? Promise.all(battleAv.fxFront.map((l) => loadImage(l.url))) : Promise.resolve([]),
      standingAv?.layers ? Promise.all(standingAv.layers.map((l) => loadImage(l.url))) : Promise.resolve(null),
    ]);
    if (token !== assetLoadToken) return;

    let avatarObj = null;
    if (bodyImg) {
      avatarObj = {
        kind: "battle",
        bodyImg,
        bodyAnim: battleAv.bodyAnim,
        headImg,
        headAnim: battleAv.headAnim,
        accLayers: (battleAv.accLayers || []).map((a, idx) => ({ ...a, img: accImgs[idx] })).filter((a) => a.img),
        weaponImg,
        weaponAnim: battleAv.weaponAnim,
        trailImg,
        trailAnim: battleAv.trailAnim,
        swing: battleAv.swing || "attack",
        fxBehind: (battleAv.fxBehind || []).map((l, idx) => ({ ...l, img: fxBehindImgs[idx] })).filter((l) => l.img),
        fxFront: (battleAv.fxFront || []).map((l, idx) => ({ ...l, img: fxFrontImgs[idx] })).filter((l) => l.img),
      };
    } else if (standingAv?.layers && standingImgs) {
      const readyLayers = standingAv.layers
        .map((l, idx) => ({ ...l, img: standingImgs[idx] }))
        .filter((l) => l.img);
      if (readyLayers.length) {
        avatarObj = { kind: "standing", layers: readyLayers };
      }
    }

    assets = {
      bgImg,
      mobKind: mobSheetImg ? "sheet" : (mobPortraitImg ? "portrait" : "none"),
      mobSheetImg,
      mobAnims: mobBundle?.anims || null,
      mobPortraitImg,
      avatar: avatarObj,
    };
    drawFrame(performance.now());
  }

  subscribeResourcePack(() => {
    fxEngine.resetPackCache();
    void reloadAssets();
  });

  function spawnPop({ x, y, text, tone = "normal", delayMs = 0, big = false, riseOnly = false }) {
    const now = performance.now() + delayMs;
    const vx = riseOnly ? 0 : (Math.random() - 0.5) * 44;
    pops.push({
      x: x + (Math.random() - 0.5) * 24,
      y,
      text: String(text),
      tone,
      big,
      riseOnly,
      vx,
      vy: big ? -168 : (riseOnly ? -46 : -136),
      bornAt: now,
      lifeMs: big ? 980 : 820,
    });
    if (pops.length > 48) pops.splice(0, pops.length - 48);
  }

  function spawnSpark(x, y, { color = "#f8fafc", count = 7, slash = true, ring = false } = {}) {
    const now = performance.now();
    sparks.push({
      x,
      y,
      color,
      slash,
      ring,
      angle: -0.7 + (Math.random() - 0.5) * 0.5,
      particles: Array.from({ length: count }, (_, i) => {
        const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
        const spd = 45 + Math.random() * 75;
        return { vx: Math.cos(a) * spd, vy: Math.sin(a) * spd };
      }),
      bornAt: now,
      lifeMs: 300,
    });
    if (sparks.length > 20) sparks.splice(0, sparks.length - 20);
  }

  function triggerEvent(ev, now) {
    curPlayerHp = ev.hp;
    curPlayerSp = ev.sp;
    curMobHp = ev.mobHp;
    curTotalDamage = ev.totalDamage;
    curKills = ev.kills;
    tickerEl.textContent = `${(ev.at / 1000).toFixed(2)}s · ${ev.text}`;

    if (ev.type === "playerCast") {
      playerAnim = { kind: "cast", startedAt: now, until: now + Math.min(2000, ev.castMs / playSpeed) };
      playerCast = { skillName: ev.skillName, startMs: ev.at, endMs: ev.at + ev.castMs };
      return;
    }
    if (ev.type === "mobCast") {
      mobCast = { skillName: ev.skillName, startMs: ev.at, endMs: ev.at + ev.castMs };
      return;
    }
    if (ev.type === "playerHit") {
      playerCast = null;
      playerAnim = { kind: "attack", startedAt: now, until: now + 260 };
      mobAnim = { kind: "hit", startedAt: now, until: now + 220 };

      if (ev.parts && ev.parts.length >= 2) {
        ev.parts.forEach((part, idx) => {
          spawnPop({
            x: MOB_X,
            y: MOB_Y - 62 - idx * 14,
            text: formatNum(part),
            tone: ev.crit ? "crit" : (ev.isDouble ? "double" : "skill"),
            delayMs: idx * 55,
            big: ev.crit,
          });
        });
        if (ev.parts.length >= 3) {
          spawnPop({
            x: MOB_X,
            y: MOB_Y - 102,
            text: `${ev.skillName} ${formatNum(ev.damage)}`,
            tone: "total",
            delayMs: ev.parts.length * 45,
            big: true,
            riseOnly: true,
          });
        }
      } else {
        spawnPop({
          x: MOB_X,
          y: MOB_Y - 66,
          text: formatNum(ev.damage),
          tone: ev.crit ? "crit" : (ev.isNormal ? "normal" : "skill"),
          big: ev.crit,
        });
      }
      spawnSpark(MOB_X - 8, MOB_Y - 46, {
        color: ev.crit ? "#fde047" : (ev.isNormal ? "#ffffff" : "#38bdf8"),
        count: ev.crit ? 11 : 7,
        slash: ev.isNormal || ev.crit,
        ring: !ev.isNormal,
      });
      if (!ev.isNormal) {
        const sid = meta.skillNameToId?.get?.(ev.skillName) || "";
        const sLv = sid ? (meta.skillLevels?.[sid] || 5) : 5;
        const sum = getPackSummary();
        fxEngine.playSkill(sid, {
          skillName: ev.skillName,
          caster: { x: PLAYER_X, y: PLAYER_Y },
          target: { x: MOB_X, y: MOB_Y },
          lv: sLv,
          now,
          hasPackEffects: sum.hasSkillEffects,
        });
      }
      if (ev.crit) {
        shakeUntil = now + 150;
        shakeAmp = 3.5;
      }
      return;
    }
    if (ev.type === "playerMiss") {
      playerAnim = { kind: "attack", startedAt: now, until: now + 220 };
      spawnPop({ x: MOB_X, y: MOB_Y - 66, text: ev.label, tone: "miss", riseOnly: true });
      return;
    }
    if (ev.type === "taken") {
      mobCast = null;
      mobAnim = { kind: "attack", startedAt: now, until: now + 280 };
      playerAnim = { kind: "hit", startedAt: now, until: now + 200 };
      spawnPop({ x: PLAYER_X, y: PLAYER_Y - 64, text: formatNum(ev.damage), tone: "taken" });
      spawnSpark(PLAYER_X + 8, PLAYER_Y - 44, { color: "#f87171", count: 6, slash: true });
      return;
    }
    if (ev.type === "mobMiss") {
      mobAnim = { kind: "attack", startedAt: now, until: now + 240 };
      spawnPop({ x: PLAYER_X, y: PLAYER_Y - 66, text: ev.label, tone: "miss", riseOnly: true });
      return;
    }
    if (ev.type === "heal") {
      spawnPop({ x: PLAYER_X, y: PLAYER_Y - 72, text: `+${formatNum(ev.amount)}`, tone: "heal", riseOnly: true });
      fxEngine.playSkill("AL_HEAL", {
        skillName: "治癒術",
        caster: { x: PLAYER_X, y: PLAYER_Y },
        target: { x: PLAYER_X, y: PLAYER_Y },
        lv: 10,
        now,
        hasPackEffects: getPackSummary().hasSkillEffects,
      });
      return;
    }
    if (ev.type === "mobHeal") {
      spawnPop({ x: MOB_X, y: MOB_Y - 72, text: `+${formatNum(ev.amount)}`, tone: "heal", riseOnly: true });
      return;
    }
    if (ev.type === "kill") {
      mobCast = null;
      mobAnim = { kind: "dead", startedAt: now, until: now + 450 };
      shakeUntil = now + 180;
      shakeAmp = 4;
      spawnPop({ x: MOB_X, y: MOB_Y - 92, text: "擊倒！", tone: "crit", big: true, riseOnly: true });
      return;
    }
    if (ev.type === "respawn") {
      mobAnim = { kind: "stand", startedAt: now, until: 0 };
      return;
    }
    if (ev.type === "death") {
      playerDead = true;
      playerAnim = { kind: "dead", startedAt: now, until: now + 99999 };
      spawnPop({ x: PLAYER_X, y: PLAYER_Y - 82, text: "倒下", tone: "taken", big: true, riseOnly: true });
    }
  }

  function seekTo(ms) {
    if (!parsed) return;
    simTimeMs = Math.max(0, Math.min(parsed.durationMs, ms));
    pops.length = 0;
    sparks.length = 0;
    fxEngine.clear();
    fxEngine.render(performance.now());
    playerCast = null;
    mobCast = null;
    playerDead = false;
    playerAnim = { kind: "stand", startedAt: 0, until: 0 };
    mobAnim = { kind: "stand", startedAt: 0, until: 0 };

    curPlayerHp = parsed.playerMaxHp;
    curPlayerSp = parsed.playerMaxSp;
    curMobHp = parsed.maxMobHp;
    curTotalDamage = 0;
    curKills = 0;
    let idx = 0;
    let lastText = `對戰開始 · ${meta.monsterName}`;
    while (idx < parsed.events.length && parsed.events[idx].at <= simTimeMs) {
      const ev = parsed.events[idx];
      curPlayerHp = ev.hp;
      curPlayerSp = ev.sp;
      curMobHp = ev.mobHp;
      curTotalDamage = ev.totalDamage;
      curKills = ev.kills;
      if (ev.type === "death") playerDead = true;
      lastText = `${(ev.at / 1000).toFixed(2)}s · ${ev.text}`;
      idx += 1;
    }
    nextEventIdx = idx;
    tickerEl.textContent = lastText;
    updateHud();
    drawFrame(performance.now());
  }

  function updateHud() {
    if (!parsed) return;
    const dur = parsed.durationMs || 1;
    const ratio = Math.max(0, Math.min(1, simTimeMs / dur));
    scrubber.value = String(Math.round(ratio * 1000));
    timeEl.textContent = `${(simTimeMs / 1000).toFixed(1)}s / ${(dur / 1000).toFixed(1)}s`;
    const liveDps = simTimeMs > 250 ? Math.round((curTotalDamage * 1000) / simTimeMs) : 0;
    liveStatEl.textContent = `即時 DPS ${formatNum(liveDps)} · 累積 ${formatNum(curTotalDamage)}${curKills > 0 ? ` · 擊倒 ×${curKills}` : ""}`;
  }

  function pickAnimFrame(animObj, kind, elapsedMs, holdEnd = false) {
    if (!animObj) return null;
    const fallbacks = kind === "stand"
      ? ["ready", "stand", "idle"]
      : kind === "hit"
        ? ["hurt", "hit", "ready", "stand"]
        : kind === "dead"
          ? ["dead", "die", "hurt"]
          : kind === "attack"
            ? ["attack", "attack3", "ready", "stand"]
            : [kind, "ready", "stand", "idle"];
    let track = null;
    for (const k of fallbacks) {
      if (Array.isArray(animObj[k]?.frames) && animObj[k].frames.length) {
        track = animObj[k];
        break;
      }
    }
    if (!track) {
      track = Object.values(animObj).find((t) => Array.isArray(t?.frames) && t.frames.length) || null;
    }
    if (!track) return null;
    const frameMs = track.ms > 0 ? track.ms : 110;
    const rawIdx = Math.floor(Math.max(0, elapsedMs) / frameMs);
    const idx = holdEnd ? Math.min(track.frames.length - 1, rawIdx) : (rawIdx % track.frames.length);
    return track.frames[idx];
  }

  function getJobVisualStyle(jobId) {
    const j = String(jobId || "novice").toLowerCase();
    if (/knight|crusader|paladin|swordman/.test(j)) {
      return { body: "#dc2626", trim: "#fca5a5", cape: "#7f1d1d", weapon: "sword", hat: "helm", badge: "劍" };
    }
    if (/wizard|sage|professor|mage/.test(j)) {
      return { body: "#4f46e5", trim: "#a5b4fc", cape: "#312e81", weapon: "staff", hat: "wizard", badge: "法" };
    }
    if (/priest|acolyte/.test(j)) {
      return { body: "#0ea5e9", trim: "#fef08a", cape: "#e0f2fe", weapon: "staff", hat: "halo", badge: "牧" };
    }
    if (/monk|champion/.test(j)) {
      return { body: "#d97706", trim: "#fde68a", cape: "#78350f", weapon: "fist", hat: "band", badge: "武" };
    }
    if (/hunter|sniper|archer/.test(j)) {
      return { body: "#16a34a", trim: "#86efac", cape: "#14532d", weapon: "bow", hat: "feather", badge: "弓" };
    }
    if (/bard|clown|dancer|gypsy/.test(j)) {
      return { body: "#db2777", trim: "#fbcfe8", cape: "#831843", weapon: "harp", hat: "feather", badge: "樂" };
    }
    if (/assassin|rogue|stalker|thief/.test(j)) {
      return { body: "#7c3aed", trim: "#c4b5fd", cape: "#3b0764", weapon: "dagger", hat: "hood", badge: "刺" };
    }
    if (/blacksmith|whitesmith|alchemist|creator|merchant/.test(j)) {
      return { body: "#ca8a04", trim: "#fde047", cape: "#713f12", weapon: "axe", hat: "band", badge: "商" };
    }
    return { body: "#3b82f6", trim: "#93c5fd", cape: "#1e3a8a", weapon: "sword", hat: "band", badge: "初" };
  }

  function drawFallbackFighter(x, y, isPlayer, animKind, animProg, now) {
    ctx.save();
    const bob = animKind === "stand" ? Math.sin(now / 260 + (isPlayer ? 0 : 2)) * 2.5 : 0;
    const lunge = animKind === "attack" ? Math.sin(animProg * Math.PI) * (isPlayer ? 28 : -28) : 0;
    const recoil = animKind === "hit" ? Math.sin(animProg * Math.PI) * (isPlayer ? -10 : 10) : 0;
    const alpha = animKind === "dead" ? Math.max(0.18, 1 - animProg * 0.8) : 1;
    ctx.globalAlpha = alpha;
    ctx.translate(x + lunge + recoil, y + bob);

    // Ground shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.36)";
    ctx.beginPath();
    ctx.ellipse(0, 4, isPlayer ? 26 : 34, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    if (isPlayer) {
      const st = getJobVisualStyle(meta.jobId);
      // Optional pushcart behind character (Merchant / Blacksmith / Whitesmith / Alchemist)
      if (meta.cart) {
        ctx.save();
        ctx.fillStyle = "#92400e";
        ctx.strokeStyle = "#d97706";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-62, -40, 34, 24, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#1e293b";
        ctx.beginPath();
        ctx.arc(-52, -14, 7, 0, Math.PI * 2);
        ctx.arc(-36, -14, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#cbd5e1";
        ctx.stroke();
        ctx.restore();
      }
      // Cape behind body
      ctx.fillStyle = st.cape;
      ctx.beginPath();
      ctx.moveTo(-12, -52);
      ctx.lineTo(-26, -10);
      ctx.lineTo(-4, -14);
      ctx.closePath();
      ctx.fill();

      // Tunic / Armor body
      ctx.fillStyle = animKind === "hit" ? "#fca5a5" : st.body;
      ctx.beginPath();
      ctx.roundRect(-16, -54, 32, 42, 10);
      ctx.fill();
      ctx.strokeStyle = st.trim;
      ctx.lineWidth = 2;
      ctx.stroke();

      // Head
      ctx.fillStyle = "#fde68a";
      ctx.beginPath();
      ctx.arc(0, -68, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#f59e0b";
      ctx.stroke();

      // Job-specific headgear (or crown accent when headTop equipped)
      if (st.hat === "wizard") {
        ctx.fillStyle = st.body;
        ctx.beginPath();
        ctx.moveTo(-18, -76);
        ctx.lineTo(18, -76);
        ctx.lineTo(-2, -104);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = st.trim;
        ctx.stroke();
      } else if (st.hat === "helm") {
        ctx.fillStyle = "#cbd5e1";
        ctx.beginPath();
        ctx.arc(0, -72, 14, Math.PI, 0);
        ctx.fill();
        ctx.fillStyle = st.body;
        ctx.beginPath();
        ctx.ellipse(-8, -86, 9, 4, -0.4, 0, Math.PI * 2);
        ctx.fill();
      } else if (st.hat === "halo") {
        ctx.strokeStyle = "#fde047";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(0, -88, 13, 4, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (st.hat === "feather") {
        ctx.fillStyle = st.body;
        ctx.beginPath();
        ctx.arc(0, -72, 14, Math.PI, 0);
        ctx.fill();
        ctx.strokeStyle = "#fef08a";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-6, -82);
        ctx.quadraticCurveTo(-18, -96, -24, -84);
        ctx.stroke();
      } else if (st.hat === "hood") {
        ctx.fillStyle = st.cape;
        ctx.beginPath();
        ctx.arc(0, -68, 15, Math.PI * 0.85, Math.PI * 2.15);
        ctx.fill();
      } else {
        ctx.fillStyle = st.trim;
        ctx.fillRect(-13, -76, 26, 4);
      }

      // Shield if equipped
      if (meta.hasShield) {
        ctx.fillStyle = "#94a3b8";
        ctx.strokeStyle = "#e2e8f0";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(4, -44, 14, 20, 5);
        ctx.fill();
        ctx.stroke();
      }

      // Weapon shaped by equipped weaponType (or job default)
      const wt = String(meta.weaponType || "");
      const weaponKind = wt === "bow" ? "bow"
        : (wt === "staff" || wt === "2hStaff" || wt === "book") ? "staff"
          : (wt === "dagger" || wt === "katar") ? "dagger"
            : (wt === "1hAxe" || wt === "2hAxe" || wt === "mace") ? "axe"
              : (wt === "1hSpear" || wt === "2hSpear") ? "spear"
                : wt === "knuckle" ? "fist"
                  : st.weapon;
      ctx.save();
      ctx.translate(12, -38);
      const swingAngle = animKind === "attack" ? (-1.1 + animProg * 2.2) : -0.45;
      ctx.rotate(swingAngle);
      if (weaponKind === "bow") {
        ctx.strokeStyle = "#d97706";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(8, -2, 18, -Math.PI * 0.45, Math.PI * 0.45);
        ctx.stroke();
      } else if (weaponKind === "spear") {
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-10, 12);
        ctx.lineTo(36, -26);
        ctx.stroke();
      } else if (weaponKind === "staff") {
        ctx.strokeStyle = "#d97706";
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(-4, 14);
        ctx.lineTo(18, -26);
        ctx.stroke();
        ctx.fillStyle = "#38bdf8";
        ctx.beginPath();
        ctx.arc(19, -28, 5.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (weaponKind === "dagger") {
        ctx.strokeStyle = "#e2e8f0";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(20, -14);
        ctx.moveTo(-4, 8);
        ctx.lineTo(16, -2);
        ctx.stroke();
      } else if (weaponKind === "axe") {
        ctx.strokeStyle = "#92400e";
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(0, 8);
        ctx.lineTo(22, -18);
        ctx.stroke();
        ctx.fillStyle = "#cbd5e1";
        ctx.beginPath();
        ctx.arc(22, -18, 9, -0.5, 1.6);
        ctx.fill();
      } else if (weaponKind === "fist") {
        ctx.fillStyle = "#fde047";
        ctx.beginPath();
        ctx.arc(14, -6, 7, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = "#e2e8f0";
        ctx.lineWidth = 4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(28, -22);
        ctx.stroke();
      }
      ctx.restore();

      if (meta.falcon) {
        ctx.fillStyle = "#f59e0b";
        ctx.beginPath();
        ctx.ellipse(-22, -88 + Math.sin(now / 160) * 4, 11, 5, -0.2, 0, Math.PI * 2);
        ctx.fill();
      }

      if (animKind === "cast") {
        ctx.strokeStyle = "rgba(56, 189, 248, 0.78)";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(0, 2, 32 + Math.sin(now / 90) * 3, 10, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else {
      // Stylized boss / monster emblem
      const grad = ctx.createRadialGradient(-6, -52, 6, 0, -44, 42);
      grad.addColorStop(0, animKind === "hit" ? "#ffffff" : "#f97316");
      grad.addColorStop(1, animKind === "hit" ? "#fca5a5" : "#991b1b");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, -44, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#fdba74";
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Fierce eyes
      ctx.fillStyle = "#fef08a";
      ctx.beginPath();
      ctx.ellipse(-12, -48, 5, 3, 0.25, 0, Math.PI * 2);
      ctx.ellipse(6, -48, 5, 3, -0.25, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBar(x, y, w, h, ratio, color, bg = "rgba(15, 23, 42, 0.8)") {
    const r = Math.max(0, Math.min(1, ratio));
    ctx.fillStyle = bg;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x + 1, y + 1, Math.max(0, (w - 2) * r), h - 2);
    ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }

  function drawFrame(now) {
    ctx.save();
    ctx.scale(dpr, dpr);

    // Camera micro-shake on heavy crits / kills
    if (now < shakeUntil) {
      const decay = (shakeUntil - now) / 180;
      ctx.translate((Math.random() - 0.5) * shakeAmp * 2 * decay, (Math.random() - 0.5) * shakeAmp * 2 * decay);
    }

    // 1. Background
    if (assets.bgImg) {
      const scale = Math.max(STAGE_W / assets.bgImg.width, STAGE_H / assets.bgImg.height);
      const dw = assets.bgImg.width * scale;
      const dh = assets.bgImg.height * scale;
      ctx.drawImage(assets.bgImg, (STAGE_W - dw) / 2, (STAGE_H - dh) / 2, dw, dh);
      const overlay = ctx.createLinearGradient(0, 0, 0, STAGE_H);
      overlay.addColorStop(0, "rgba(15, 23, 42, 0.48)");
      overlay.addColorStop(0.65, "rgba(15, 23, 42, 0.24)");
      overlay.addColorStop(1, "rgba(15, 23, 42, 0.72)");
      ctx.fillStyle = overlay;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    } else {
      const sky = ctx.createLinearGradient(0, 0, 0, STAGE_H);
      sky.addColorStop(0, "#0f172a");
      sky.addColorStop(0.58, "#1e293b");
      sky.addColorStop(1, "#111827");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);

      // Perspective arena floor
      ctx.strokeStyle = "rgba(148, 163, 184, 0.12)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, 152);
      ctx.lineTo(STAGE_W, 152);
      for (let gx = -120; gx <= STAGE_W + 120; gx += 64) {
        ctx.moveTo(STAGE_W / 2 + (gx - STAGE_W / 2) * 0.45, 152);
        ctx.lineTo(gx, STAGE_H);
      }
      ctx.stroke();
    }

    // Resolve current animation states
    const pKind = playerDead ? "dead" : (now < playerAnim.until ? playerAnim.kind : (playerCast ? "cast" : "stand"));
    const pDur = Math.max(1, playerAnim.until - playerAnim.startedAt);
    const pProg = Math.max(0, Math.min(1, (now - playerAnim.startedAt) / pDur));

    const mKind = now < mobAnim.until ? mobAnim.kind : "stand";
    const mDur = Math.max(1, mobAnim.until - mobAnim.startedAt);
    const mProg = Math.max(0, Math.min(1, (now - mobAnim.startedAt) / mDur));

    // 2. Player sprite (watch battle anim -> atlas/base standing job avatar -> job-styled fallback)
    if (assets.avatar?.kind === "battle" && assets.avatar.bodyImg && assets.avatar.bodyAnim) {
      ctx.save();
      const lunge = pKind === "attack" ? Math.sin(pProg * Math.PI) * 24 : 0;
      const recoil = pKind === "hit" ? Math.sin(pProg * Math.PI) * -8 : 0;
      ctx.translate(PLAYER_X + lunge + recoil, PLAYER_Y);
      ctx.fillStyle = "rgba(0,0,0,0.38)";
      ctx.beginPath();
      ctx.ellipse(0, 4, 24, 7, 0, 0, Math.PI * 2);
      ctx.fill();

      const elapsed = now - (playerAnim.startedAt || 0);
      const effectiveKind = pKind === "attack" && assets.avatar.swing === "attack3" ? "attack3" : pKind;
      const g = pickAnimFrame(assets.avatar.bodyAnim, effectiveKind, elapsed, pKind === "dead");
      if (g) {
        const scale = 1.45;
        ctx.imageSmoothingEnabled = false;
        if (pKind === "hit") ctx.filter = "brightness(1.6)";
        // playpq battle sprites already face right (toward the monster on the right)
        ctx.scale(scale, scale);
        for (const l of assets.avatar.fxBehind || []) {
          ctx.drawImage(l.img, l.sx, 0, l.w, l.h, l.left, l.top, l.w, l.h);
        }
        const drawLayer = (img, anim, isBody) => {
          if (!img || !anim) return;
          const r = isBody ? g : pickAnimFrame(anim, effectiveKind, elapsed, pKind === "dead");
          if (!r || r[2] <= 0 || r[3] <= 0) return;
          const anchorDx = !isBody && (r[6] || r[7]) ? (g[6] - r[6]) : 0;
          const anchorDy = !isBody && (r[6] || r[7]) ? (g[7] - r[7]) : 0;
          ctx.drawImage(img, r[0], r[1], r[2], r[3], r[4] + anchorDx, r[5] + anchorDy, r[2], r[3]);
        };
        drawLayer(assets.avatar.bodyImg, assets.avatar.bodyAnim, true);
        drawLayer(assets.avatar.headImg, assets.avatar.headAnim, false);
        for (const acc of assets.avatar.accLayers || []) {
          drawLayer(acc.img, acc.anim, false);
        }
        drawLayer(assets.avatar.weaponImg, assets.avatar.weaponAnim, false);
        drawLayer(assets.avatar.trailImg, assets.avatar.trailAnim, false);
        for (const l of assets.avatar.fxFront || []) {
          ctx.drawImage(l.img, l.sx, 0, l.w, l.h, l.left, l.top, l.w, l.h);
        }
      }
      ctx.restore();
    } else if (assets.avatar?.kind === "standing" && assets.avatar.layers?.length) {
      ctx.save();
      const bob = pKind === "stand" ? Math.sin(now / 260) * 2 : 0;
      const lunge = pKind === "attack" ? Math.sin(pProg * Math.PI) * 26 : 0;
      const recoil = pKind === "hit" ? Math.sin(pProg * Math.PI) * -9 : 0;
      const alpha = pKind === "dead" ? Math.max(0.2, 1 - pProg * 0.8) : 1;
      ctx.globalAlpha = alpha;
      ctx.translate(PLAYER_X + lunge + recoil, PLAYER_Y + bob);
      ctx.fillStyle = "rgba(0,0,0,0.38)";
      ctx.beginPath();
      ctx.ellipse(0, 4, 24, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      if (pKind === "cast") {
        ctx.strokeStyle = "rgba(56, 189, 248, 0.78)";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(0, 2, 32 + Math.sin(now / 90) * 3, 10, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      const scale = 1.5;
      ctx.imageSmoothingEnabled = false;
      if (pKind === "hit") ctx.filter = "brightness(1.6)";
      ctx.scale(scale, scale);
      for (const layer of assets.avatar.layers) {
        ctx.drawImage(layer.img, layer.sx, 0, layer.w, layer.h, layer.left, layer.top, layer.w, layer.h);
      }
      ctx.restore();
    } else {
      drawFallbackFighter(PLAYER_X, PLAYER_Y, true, pKind, pProg, now);
    }

    // 3. Monster sprite (watch spritesheet -> base portrait -> stylized fallback)
    if (assets.mobKind === "sheet" && assets.mobSheetImg && assets.mobAnims) {
      ctx.save();
      const lunge = mKind === "attack" ? Math.sin(mProg * Math.PI) * -22 : 0;
      const recoil = mKind === "hit" ? Math.sin(mProg * Math.PI) * 10 : 0;
      ctx.translate(MOB_X + lunge + recoil, MOB_Y);
      ctx.fillStyle = "rgba(0,0,0,0.4)";
      ctx.beginPath();
      ctx.ellipse(0, 4, 34, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      const elapsed = now - (mobAnim.startedAt || 0);
      const frame = pickAnimFrame(assets.mobAnims, mKind, elapsed, mKind === "dead");
      if (frame && frame[2] > 0 && frame[3] > 0) {
        const scale = Math.min(1.65, 138 / Math.max(frame[2], frame[3]));
        ctx.imageSmoothingEnabled = false;
        if (mKind === "hit") ctx.filter = "brightness(1.75)";
        ctx.scale(scale, scale);
        ctx.drawImage(assets.mobSheetImg, frame[0], frame[1], frame[2], frame[3], frame[4], frame[5], frame[2], frame[3]);
      }
      ctx.restore();
    } else if (assets.mobKind === "portrait" && assets.mobPortraitImg) {
      ctx.save();
      const bob = mKind === "stand" ? Math.sin(now / 280) * 3 : 0;
      const lunge = mKind === "attack" ? Math.sin(mProg * Math.PI) * -22 : 0;
      const recoil = mKind === "hit" ? Math.sin(mProg * Math.PI) * 10 : 0;
      const alpha = mKind === "dead" ? Math.max(0.15, 1 - mProg * 0.85) : 1;
      ctx.globalAlpha = alpha;
      ctx.translate(MOB_X + lunge + recoil, MOB_Y + bob);
      ctx.fillStyle = "rgba(0,0,0,0.4)";
      ctx.beginPath();
      ctx.ellipse(0, 4, 34, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      const img = assets.mobPortraitImg;
      const scale = Math.min(1.5, 132 / Math.max(img.width, img.height));
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.imageSmoothingEnabled = false;
      if (mKind === "hit") ctx.filter = "brightness(1.75)";
      ctx.drawImage(img, -dw / 2, -dh + 4, dw, dh);
      ctx.restore();
    } else {
      drawFallbackFighter(MOB_X, MOB_Y, false, mKind, mProg, now);
    }

    // 4. Cast bars
    if (playerCast && simTimeMs >= playerCast.startMs && simTimeMs <= playerCast.endMs) {
      const r = (simTimeMs - playerCast.startMs) / Math.max(1, playerCast.endMs - playerCast.startMs);
      drawBar(PLAYER_X - 54, PLAYER_Y - 118, 108, 8, r, "#38bdf8");
      ctx.font = "700 11px sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#e0f2fe";
      ctx.fillText(playerCast.skillName, PLAYER_X, PLAYER_Y - 123);
    }
    if (mobCast && simTimeMs >= mobCast.startMs && simTimeMs <= mobCast.endMs) {
      const r = (simTimeMs - mobCast.startMs) / Math.max(1, mobCast.endMs - mobCast.startMs);
      drawBar(MOB_X - 58, MOB_Y - 122, 116, 8, r, "#f97316");
      ctx.font = "700 11px sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffedd5";
      ctx.fillText(mobCast.skillName, MOB_X, MOB_Y - 127);
    }

    // 5. Nameplates + HP / SP bars
    ctx.textAlign = "center";
    ctx.font = "700 12px sans-serif";
    ctx.fillStyle = "#f1f5f9";
    ctx.fillText(meta.charName, PLAYER_X, PLAYER_Y + 22);
    if (parsed) {
      drawBar(PLAYER_X - 56, PLAYER_Y + 28, 112, 8, curPlayerHp / parsed.playerMaxHp, "#22c55e");
      drawBar(PLAYER_X - 56, PLAYER_Y + 38, 112, 6, curPlayerSp / parsed.playerMaxSp, "#3b82f6");
    }

    ctx.font = "700 12px sans-serif";
    ctx.fillStyle = "#fef3c7";
    ctx.fillText(`${meta.monsterName} Lv.${meta.monsterLv}`, MOB_X, MOB_Y + 22);
    if (parsed) {
      drawBar(MOB_X - 72, MOB_Y + 28, 144, 10, curMobHp / parsed.maxMobHp, "#ef4444");
      ctx.font = "600 10px monospace";
      ctx.fillStyle = "#cbd5e1";
      ctx.fillText(`HP ${formatNum(curMobHp)} / ${formatNum(parsed.maxMobHp)}`, MOB_X, MOB_Y + 51);
    }

    // 6. Hit sparks / slash arcs
    for (let i = sparks.length - 1; i >= 0; i -= 1) {
      const sp = sparks[i];
      const age = now - sp.bornAt;
      if (age >= sp.lifeMs) { sparks.splice(i, 1); continue; }
      const t = age / sp.lifeMs;
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.translate(sp.x, sp.y);
      if (sp.slash) {
        ctx.rotate(sp.angle);
        ctx.strokeStyle = sp.color;
        ctx.lineWidth = 4 * (1 - t);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-26, 0);
        ctx.lineTo(26, 0);
        ctx.stroke();
      }
      if (sp.ring) {
        ctx.strokeStyle = sp.color;
        ctx.lineWidth = 2.5 * (1 - t);
        ctx.beginPath();
        ctx.arc(0, 0, 12 + t * 32, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = sp.color;
      for (const pt of sp.particles) {
        ctx.beginPath();
        ctx.arc(pt.vx * t * 0.45, pt.vy * t * 0.45, Math.max(1, 2.8 * (1 - t)), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 7. RO Parabolic Jumping Damage Numbers
    for (let i = pops.length - 1; i >= 0; i -= 1) {
      const p = pops[i];
      const age = now - p.bornAt;
      if (age < 0) continue;
      if (age >= p.lifeMs) { pops.splice(i, 1); continue; }
      const t = age / 1000;
      const norm = age / p.lifeMs;
      const px = p.x + p.vx * t;
      const py = p.riseOnly ? (p.y + p.vy * t) : (p.y + p.vy * t + 0.5 * 360 * t * t);
      const alpha = norm > 0.72 ? Math.max(0, (1 - norm) / 0.28) : 1;
      const popScale = norm < 0.14 ? (0.85 + (norm / 0.14) * (p.big ? 0.42 : 0.2)) : 1;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(px, py);
      ctx.scale(popScale, popScale);

      // RO Crit starburst backdrop
      if (p.tone === "crit" && p.big) {
        ctx.fillStyle = "rgba(234, 88, 12, 0.85)";
        ctx.beginPath();
        for (let k = 0; k < 12; k += 1) {
          const rad = k % 2 === 0 ? 28 : 16;
          const a = (Math.PI * 2 * k) / 12;
          if (k === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad - 4);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad - 4);
        }
        ctx.closePath();
        ctx.fill();
      }

      const fontSize = p.big ? 21 : (p.tone === "miss" ? 13 : 16);
      ctx.font = `900 ${fontSize}px "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.lineWidth = p.big ? 4.5 : 3.5;
      ctx.strokeStyle = "rgba(15, 23, 42, 0.94)";
      ctx.fillStyle = p.tone === "crit"
        ? "#fef08a"
        : p.tone === "double"
          ? "#fde68a"
          : p.tone === "skill"
            ? "#7dd3fc"
            : p.tone === "total"
              ? "#fbbf24"
              : p.tone === "taken"
                ? "#f87171"
                : p.tone === "heal"
                  ? "#4ade80"
                  : p.tone === "miss"
                    ? "#cbd5e1"
                    : "#ffffff";
      ctx.strokeText(p.text, 0, 0);
      ctx.fillText(p.text, 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }

  function step(now) {
    rafId = 0;
    if (!parsed) return;
    if (playing) {
      const dt = lastFrameTs ? Math.min(80, now - lastFrameTs) : 16;
      lastFrameTs = now;
      simTimeMs += dt * playSpeed;
      while (nextEventIdx < parsed.events.length && parsed.events[nextEventIdx].at <= simTimeMs) {
        triggerEvent(parsed.events[nextEventIdx], now);
        nextEventIdx += 1;
      }
      if (simTimeMs >= parsed.durationMs) {
        simTimeMs = parsed.durationMs;
        playing = false;
        playBtn.textContent = "▶ 播放";
      }
      updateHud();
    }
    drawFrame(now);
    fxEngine.render(now);
    if (playing || pops.length > 0 || sparks.length > 0 || fxEngine.hasActive() || now < shakeUntil) {
      rafId = requestAnimationFrame(step);
    }
  }

  function startLoop() {
    if (!rafId) {
      lastFrameTs = performance.now();
      rafId = requestAnimationFrame(step);
    }
  }

  playBtn.addEventListener("click", () => {
    if (!parsed) return;
    if (playing) {
      playing = false;
      playBtn.textContent = "▶ 播放";
    } else {
      if (simTimeMs >= parsed.durationMs) seekTo(0);
      playing = true;
      playBtn.textContent = "⏸ 暫停";
      startLoop();
    }
  });

  replayBtn.addEventListener("click", () => {
    if (!parsed) return;
    seekTo(0);
    playing = true;
    playBtn.textContent = "⏸ 暫停";
    startLoop();
  });

  scrubber.addEventListener("input", () => {
    if (!parsed) return;
    const ms = (Number(scrubber.value) / 1000) * parsed.durationMs;
    seekTo(ms);
  });

  return {
    loadSimulation(result, context = {}) {
      if (!result || !Array.isArray(result.timeline) || result.supportReport) {
        containerEl.hidden = true;
        playing = false;
        return;
      }
      containerEl.hidden = false;
      meta = {
        charName: context.charName || "冒險者",
        jobId: context.jobId || "novice",
        sex: context.sex || "m",
        hair: context.hair ?? 1,
        hairColor: context.hairColor ?? 0,
        riding: Boolean(context.riding),
        cart: Boolean(context.cart),
        falcon: Boolean(context.falcon),
        headgear: context.headgear || {},
        weaponId: context.weaponId ?? null,
        weaponType: context.weaponType || "",
        hasShield: Boolean(context.hasShield),
        monsterId: Number(context.monsterId) || 0,
        monsterName: result.monster?.name || "目標怪物",
        monsterLv: result.monster?.lv || 1,
        mapId: context.mapId || "",
        skillNameToId: context.skillNameToId instanceof Map ? context.skillNameToId : new Map(),
        skillLevels: context.skillLevels || {},
      };
      parsed = parseSimTimeline(result.timeline, {
        monsterHp: result.monster?.hp || 10000,
        playerMaxHp: context.maxHp || 10000,
        playerMaxSp: context.maxSp || 1000,
      });
      seekTo(0);
      playing = true;
      playBtn.textContent = "⏸ 暫停";
      void reloadAssets();
      startLoop();
    },
    stop() {
      playing = false;
      fxEngine.clear();
      fxEngine.render(performance.now());
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    },
  };
}

// ── Build Tab Standing Character Avatar Showcase (above 6-Stat Radar) ────────
const AVATAR_DIR_LABELS = ["正面", "左前", "左側", "左後", "背面", "右後", "右側", "右前"];
const GENDER_LOCKED_FEMALE = new Set(["dancer", "gypsy"]);
const GENDER_LOCKED_MALE = new Set(["bard", "clown"]);

function getPreviewJobStyle(jobId) {
  const j = String(jobId || "novice").toLowerCase();
  if (/knight|crusader|paladin|swordman/.test(j)) return { body: "#dc2626", trim: "#fca5a5", cape: "#7f1d1d", weapon: "sword", hat: "helm" };
  if (/wizard|sage|professor|mage/.test(j)) return { body: "#4f46e5", trim: "#a5b4fc", cape: "#312e81", weapon: "staff", hat: "wizard" };
  if (/priest|acolyte/.test(j)) return { body: "#0ea5e9", trim: "#fef08a", cape: "#e0f2fe", weapon: "staff", hat: "halo" };
  if (/monk|champion/.test(j)) return { body: "#d97706", trim: "#fde68a", cape: "#78350f", weapon: "fist", hat: "band" };
  if (/hunter|sniper|archer/.test(j)) return { body: "#16a34a", trim: "#86efac", cape: "#14532d", weapon: "bow", hat: "feather" };
  if (/bard|clown|dancer|gypsy/.test(j)) return { body: "#db2777", trim: "#fbcfe8", cape: "#831843", weapon: "harp", hat: "feather" };
  if (/assassin|rogue|stalker|thief/.test(j)) return { body: "#7c3aed", trim: "#c4b5fd", cape: "#3b0764", weapon: "dagger", hat: "hood" };
  if (/blacksmith|whitesmith|alchemist|creator|merchant/.test(j)) return { body: "#ca8a04", trim: "#fde047", cape: "#713f12", weapon: "axe", hat: "band" };
  return { body: "#3b82f6", trim: "#93c5fd", cape: "#1e3a8a", weapon: "sword", hat: "band" };
}

function drawPreviewFallbackChar(ctx, cx, cy, spec) {
  const st = getPreviewJobStyle(spec.jobId);
  ctx.save();
  ctx.translate(cx, cy);

  // Ground shadow
  ctx.fillStyle = "rgba(15, 23, 42, 0.32)";
  ctx.beginPath();
  ctx.ellipse(0, 6, spec.riding ? 34 : 26, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Optional pushcart behind character
  if (spec.cart) {
    ctx.save();
    ctx.fillStyle = "#92400e";
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-64, -38, 34, 24, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#1e293b";
    ctx.beginPath();
    ctx.arc(-54, -12, 7, 0, Math.PI * 2);
    ctx.arc(-38, -12, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#cbd5e1";
    ctx.stroke();
    ctx.restore();
  }

  // Optional riding mount silhouette
  const mountLift = spec.riding ? -10 : 0;
  if (spec.riding) {
    ctx.fillStyle = "#d97706";
    ctx.strokeStyle = "#fef08a";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(0, -14, 26, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.translate(0, mountLift);

  // Cape
  ctx.fillStyle = st.cape;
  ctx.beginPath();
  ctx.moveTo(-14, -52);
  ctx.lineTo(-24, -10);
  ctx.lineTo(24, -10);
  ctx.lineTo(14, -52);
  ctx.closePath();
  ctx.fill();

  // Body / armor
  ctx.fillStyle = st.body;
  ctx.beginPath();
  ctx.roundRect(-16, -54, 32, 42, 10);
  ctx.fill();
  ctx.strokeStyle = st.trim;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Head
  ctx.fillStyle = "#fde68a";
  ctx.beginPath();
  ctx.arc(0, -68, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#f59e0b";
  ctx.stroke();

  // Hair tuft (slight difference by sex)
  ctx.fillStyle = spec.sex === "f" ? "#ec4899" : "#92400e";
  ctx.beginPath();
  ctx.arc(0, -72, 14, Math.PI * 0.95, Math.PI * 2.05);
  ctx.fill();
  if (spec.sex === "f") {
    ctx.beginPath();
    ctx.ellipse(-12, -62, 4, 11, 0.2, 0, Math.PI * 2);
    ctx.ellipse(12, -62, 4, 11, -0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Job hat / headgear accent
  if (spec.headgear?.top) {
    ctx.fillStyle = "#f59e0b";
    ctx.beginPath();
    ctx.moveTo(-12, -80);
    ctx.lineTo(-7, -92);
    ctx.lineTo(0, -84);
    ctx.lineTo(7, -92);
    ctx.lineTo(12, -80);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#fef08a";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else if (st.hat === "wizard") {
    ctx.fillStyle = st.body;
    ctx.beginPath();
    ctx.moveTo(-18, -77);
    ctx.lineTo(18, -77);
    ctx.lineTo(0, -104);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = st.trim;
    ctx.stroke();
  } else if (st.hat === "halo") {
    ctx.strokeStyle = "#fde047";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, -89, 13, 4, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Shield
  if (spec.hasShield) {
    ctx.fillStyle = "#94a3b8";
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-24, -44, 14, 20, 5);
    ctx.fill();
    ctx.stroke();
  }

  // Weapon
  const wt = String(spec.weaponType || "");
  const wk = wt === "bow" ? "bow"
    : (wt === "staff" || wt === "2hStaff" || wt === "book") ? "staff"
      : (wt === "dagger" || wt === "katar") ? "dagger"
        : (wt === "1hAxe" || wt === "2hAxe" || wt === "mace") ? "axe"
          : (wt === "1hSpear" || wt === "2hSpear") ? "spear"
            : wt === "knuckle" ? "fist"
              : st.weapon;
  ctx.save();
  ctx.translate(16, -34);
  if (wk === "bow") {
    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(4, 0, 18, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.stroke();
  } else if (wk === "staff") {
    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, 20);
    ctx.lineTo(8, -26);
    ctx.stroke();
    ctx.fillStyle = "#38bdf8";
    ctx.beginPath();
    ctx.arc(9, -28, 5, 0, Math.PI * 2);
    ctx.fill();
  } else if (wk === "spear") {
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-2, 22);
    ctx.lineTo(14, -32);
    ctx.stroke();
  } else if (wk === "axe") {
    ctx.strokeStyle = "#92400e";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, 16);
    ctx.lineTo(14, -18);
    ctx.stroke();
    ctx.fillStyle = "#cbd5e1";
    ctx.beginPath();
    ctx.arc(14, -18, 9, -0.5, 1.6);
    ctx.fill();
  } else if (wk === "dagger") {
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 6);
    ctx.lineTo(14, -10);
    ctx.stroke();
  } else if (wk === "fist") {
    ctx.fillStyle = "#fde047";
    ctx.beginPath();
    ctx.arc(6, 0, 6.5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 3.8;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, 10);
    ctx.lineTo(18, -20);
    ctx.stroke();
  }
  ctx.restore();

  // Falcon
  if (spec.falcon) {
    ctx.fillStyle = "#f59e0b";
    ctx.beginPath();
    ctx.ellipse(26, -86, 11, 5, -0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function createBuildAvatarController(containerEl, { onRequestImportPack, onChangeSex } = {}) {
  if (!containerEl) return null;

  const W = 240;
  const H = 140;
  const dpr = Math.min(2, window.devicePixelRatio || 1);

  containerEl.innerHTML = "";
  containerEl.className = "build-avatar-box";

  const stage = document.createElement("div");
  stage.className = "build-avatar-stage";

  const canvas = document.createElement("canvas");
  canvas.className = "build-avatar-canvas";
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  canvas.setAttribute("aria-label", "角色形象預覽");

  const packBtn = document.createElement("button");
  packBtn.type = "button";
  packBtn.className = "build-avatar-pack-pill";
  packBtn.textContent = "📦 匯入圖包";
  packBtn.title = "匯入 playpq.com 資源包以顯示真實 RO 人物形象與頭飾";
  packBtn.addEventListener("click", () => onRequestImportPack?.());

  stage.append(canvas, packBtn);

  const controls = document.createElement("div");
  controls.className = "build-avatar-controls";

  const turnGroup = document.createElement("div");
  turnGroup.className = "build-avatar-turn";
  const prevBtn = document.createElement("button");
  prevBtn.type = "button";
  prevBtn.className = "build-avatar-mini-btn";
  prevBtn.textContent = "◀";
  prevBtn.title = "向左轉動方向";
  const dirLabel = document.createElement("span");
  dirLabel.className = "build-avatar-dir-label";
  dirLabel.textContent = AVATAR_DIR_LABELS[0];
  const nextBtn = document.createElement("button");
  nextBtn.type = "button";
  nextBtn.className = "build-avatar-mini-btn";
  nextBtn.textContent = "▶";
  nextBtn.title = "向右轉動方向";
  turnGroup.append(prevBtn, dirLabel, nextBtn);

  const sexGroup = document.createElement("div");
  sexGroup.className = "build-avatar-sex";
  const maleBtn = document.createElement("button");
  maleBtn.type = "button";
  maleBtn.className = "build-avatar-mini-btn";
  maleBtn.textContent = "♂";
  maleBtn.title = "切換男性外觀";
  const femaleBtn = document.createElement("button");
  femaleBtn.type = "button";
  femaleBtn.className = "build-avatar-mini-btn";
  femaleBtn.textContent = "♀";
  femaleBtn.title = "切換女性外觀";
  sexGroup.append(maleBtn, femaleBtn);

  controls.append(turnGroup, sexGroup);

  const captionEl = document.createElement("div");
  captionEl.className = "build-avatar-caption";
  const badgesEl = document.createElement("div");
  badgesEl.className = "build-avatar-badges";

  containerEl.append(stage, controls, captionEl, badgesEl);

  const ctx = canvas.getContext("2d");
  let dir = 0; // 0 = 正面
  let currentSpec = null;
  let loadToken = 0;

  function updateControls() {
    dirLabel.textContent = AVATAR_DIR_LABELS[dir] || "正面";
    const job = String(currentSpec?.jobId || "").toLowerCase();
    const lockedF = GENDER_LOCKED_FEMALE.has(job);
    const lockedM = GENDER_LOCKED_MALE.has(job);
    const effSex = lockedF ? "f" : (lockedM ? "m" : (String(currentSpec?.sex || "m").toLowerCase() === "f" ? "f" : "m"));
    maleBtn.classList.toggle("is-active", effSex === "m");
    femaleBtn.classList.toggle("is-active", effSex === "f");
    maleBtn.disabled = lockedF;
    femaleBtn.disabled = lockedM;
    const sum = getPackSummary();
    packBtn.hidden = sum.hasStandingAvatar || sum.hasBattleAvatar;
    const canRotate = sum.hasStandingAvatar;
    prevBtn.disabled = !canRotate;
    nextBtn.disabled = !canRotate;
    dirLabel.title = canRotate ? "點擊左右鈕旋轉 8 方向" : "匯入人物形象包（atlas）後支援 8 方向旋轉";
  }

  async function renderNow() {
    const spec = currentSpec;
    if (!spec) return;
    const token = ++loadToken;
    updateControls();

    const jobTitle = spec.jobName || spec.jobId || "";
    captionEl.textContent = `${spec.charName || "冒險者"} · ${jobTitle} Lv.${spec.baseLv || 1}/${spec.jobLv || 1}`;
    const tags = [];
    if (spec.riding) tags.push("大嘴鳥");
    if (spec.cart) tags.push(`手推車 ${spec.cartWeight ?? 0}`);
    if (spec.falcon) tags.push("獵鷹");
    const hgCount = [spec.headgear?.top, spec.headgear?.mid, spec.headgear?.low].filter(Boolean).length;
    if (hgCount > 0) tags.push(`頭飾 ×${hgCount}`);
    badgesEl.hidden = tags.length === 0;
    badgesEl.replaceChildren(...tags.map((t) => {
      const span = document.createElement("span");
      span.className = "build-avatar-badge";
      span.textContent = t;
      return span;
    }));

    const sum = getPackSummary();
    let standingAv = null;
    let battleAv = null;
    let bgUrl = null;
    if (sum.loaded) {
      [standingAv, bgUrl] = await Promise.all([
        loadStandingAvatarBundle(spec.jobId, spec.sex, spec.hair, spec.hairColor, {
          riding: spec.riding,
          headgear: spec.headgear,
          cart: spec.cart,
          falcon: spec.falcon,
          dir,
        }),
        getMapBackdropUrl(spec.mapId),
      ]);
      if (token !== loadToken) return;
      if (!standingAv && sum.hasBattleAvatar) {
        battleAv = await loadBattleAvatarBundle(spec.jobId, spec.sex, spec.hair, spec.hairColor, spec.weaponId, {
          riding: spec.riding,
          headgear: spec.headgear,
          cart: spec.cart,
          falcon: spec.falcon,
        });
        if (token !== loadToken) return;
      }
    }

    const [bgImg, standingImgs, bodyImg, headImg, weaponImg, accImgs, fxBehindImgs, fxFrontImgs] = await Promise.all([
      loadImage(bgUrl),
      standingAv?.layers ? Promise.all(standingAv.layers.map((l) => loadImage(l.url))) : Promise.resolve(null),
      battleAv?.bodyUrl ? loadImage(battleAv.bodyUrl) : Promise.resolve(null),
      battleAv?.headUrl ? loadImage(battleAv.headUrl) : Promise.resolve(null),
      battleAv?.weaponUrl ? loadImage(battleAv.weaponUrl) : Promise.resolve(null),
      battleAv?.accLayers?.length ? Promise.all(battleAv.accLayers.map((a) => loadImage(a.url))) : Promise.resolve([]),
      battleAv?.fxBehind?.length ? Promise.all(battleAv.fxBehind.map((l) => loadImage(l.url))) : Promise.resolve([]),
      battleAv?.fxFront?.length ? Promise.all(battleAv.fxFront.map((l) => loadImage(l.url))) : Promise.resolve([]),
    ]);
    if (token !== loadToken) return;

    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.scale(dpr, dpr);

    // Background
    if (bgImg) {
      const sc = Math.max(W / bgImg.width, H / bgImg.height);
      const dw = bgImg.width * sc;
      const dh = bgImg.height * sc;
      ctx.drawImage(bgImg, (W - dw) / 2, (H - dh) / 2, dw, dh);
      const veil = ctx.createLinearGradient(0, 0, 0, H);
      veil.addColorStop(0, "rgba(15, 23, 42, 0.34)");
      veil.addColorStop(1, "rgba(15, 23, 42, 0.62)");
      ctx.fillStyle = veil;
      ctx.fillRect(0, 0, W, H);
    } else {
      const grad = ctx.createRadialGradient(W / 2, H * 0.42, 12, W / 2, H * 0.55, W * 0.65);
      grad.addColorStop(0, "rgba(56, 189, 248, 0.16)");
      grad.addColorStop(1, "rgba(15, 23, 42, 0.22)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }

    const baseX = W / 2;
    const baseY = H - 20;

    if (standingAv?.layers && standingImgs) {
      const ready = standingAv.layers.map((l, idx) => ({ ...l, img: standingImgs[idx] })).filter((l) => l.img);
      if (ready.length) {
        ctx.fillStyle = "rgba(15, 23, 42, 0.36)";
        ctx.beginPath();
        ctx.ellipse(baseX, baseY + 3, 28, 8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.save();
        ctx.translate(baseX, baseY);
        ctx.imageSmoothingEnabled = false;
        const sc = 1.42;
        ctx.scale(sc, sc);
        for (const l of ready) {
          ctx.drawImage(l.img, l.sx, 0, l.w, l.h, l.left, l.top, l.w, l.h);
        }
        ctx.restore();
        ctx.restore();
        return;
      }
    }

    if (battleAv && bodyImg && battleAv.bodyAnim) {
      const pickStand = (anim) => {
        if (!anim) return null;
        const track = anim.ready || anim.stand || anim.idle || Object.values(anim)[0];
        return Array.isArray(track?.frames) && track.frames.length ? track.frames[0] : null;
      };
      const g = pickStand(battleAv.bodyAnim);
      if (g) {
        ctx.fillStyle = "rgba(15, 23, 42, 0.36)";
        ctx.beginPath();
        ctx.ellipse(baseX, baseY + 3, 28, 8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.save();
        ctx.translate(baseX, baseY);
        ctx.imageSmoothingEnabled = false;
        ctx.scale(1.38, 1.38);
        battleAv.fxBehind?.forEach((l, idx) => {
          if (fxBehindImgs[idx]) ctx.drawImage(fxBehindImgs[idx], l.sx, 0, l.w, l.h, l.left, l.top, l.w, l.h);
        });
        const drawL = (img, anim, isBody) => {
          if (!img || !anim) return;
          const r = isBody ? g : pickStand(anim);
          if (!r || r[2] <= 0 || r[3] <= 0) return;
          const dx = !isBody && (r[6] || r[7]) ? (g[6] - r[6]) : 0;
          const dy = !isBody && (r[6] || r[7]) ? (g[7] - r[7]) : 0;
          ctx.drawImage(img, r[0], r[1], r[2], r[3], r[4] + dx, r[5] + dy, r[2], r[3]);
        };
        drawL(bodyImg, battleAv.bodyAnim, true);
        drawL(headImg, battleAv.headAnim, false);
        battleAv.accLayers?.forEach((acc, idx) => drawL(accImgs[idx], acc.anim, false));
        drawL(weaponImg, battleAv.weaponAnim, false);
        battleAv.fxFront?.forEach((l, idx) => {
          if (fxFrontImgs[idx]) ctx.drawImage(fxFrontImgs[idx], l.sx, 0, l.w, l.h, l.left, l.top, l.w, l.h);
        });
        ctx.restore();
        ctx.restore();
        return;
      }
    }

    drawPreviewFallbackChar(ctx, baseX, baseY, spec);
    ctx.restore();
  }

  prevBtn.addEventListener("click", () => {
    dir = (dir + 7) % 8;
    void renderNow();
  });
  nextBtn.addEventListener("click", () => {
    dir = (dir + 1) % 8;
    void renderNow();
  });
  maleBtn.addEventListener("click", () => {
    if (!maleBtn.disabled) onChangeSex?.("m");
  });
  femaleBtn.addEventListener("click", () => {
    if (!femaleBtn.disabled) onChangeSex?.("f");
  });

  subscribeResourcePack(() => {
    void renderNow();
  });

  return {
    update(spec) {
      currentSpec = spec || null;
      void renderNow();
    },
  };
}
