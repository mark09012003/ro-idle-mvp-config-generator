(() => {
  const STAGE_W = 640;
  const STAGE_H = 360;
  const ME_POS = { x: 200, y: 250 };
  const HOMUN_POS = { x: 150, y: 278 };
  const MOB_SLOTS = [
    { x: 262, y: 258 }, { x: 290, y: 225 }, { x: 300, y: 292 }, { x: 335, y: 250 },
    { x: 330, y: 205 }, { x: 345, y: 305 }, { x: 375, y: 270 }, { x: 375, y: 225 },
    { x: 395, y: 315 }, { x: 410, y: 245 }, { x: 420, y: 200 }, { x: 440, y: 285 },
  ];

  const SIN60 = Math.sin(Math.PI / 3);
  const POP_LIFE_MS = {
    damage: 1450,
    crit: 1500,
    taken: 1450,
    heal: 1450,
    miss: 820,
    guard: 820,
    combo: 2500,
  };
  const SPARK_LIFE_MS = {
    normal: 190,
    crit: 260,
    taken: 190,
    heal: 360,
    comboFinal: 240,
  };
  const HANDLED_FLOATER_KINDS = new Set(["dmg", "crit", "taken", "heal", "miss"]);
  const CELL_PX_2D = 12;

  function parseNumericDamage(floater) {
    if (typeof floater?.value === "number" && Number.isFinite(floater.value)) {
      return Math.max(0, Math.trunc(floater.value));
    }
    const raw = String(floater?.text || "").replace(/[^0-9]/g, "");
    if (!raw) return NaN;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : NaN;
  }

  /**
   * Expands a single playpq floater event into classic RO damage pops & hit sparks.
   * Multi-hit attacks (`hits >= 2`) cascade individual hits and show RO's iconic yellow total.
   */
  function expandFloaterToRoPops(floater, options = {}) {
    if (!floater || typeof floater !== "object" || !HANDLED_FLOATER_KINDS.has(floater.kind)) {
      return { pops: [], sparks: [], shake: 0 };
    }
    const at = Number.isFinite(floater.at) ? floater.at : (Number.isFinite(options.now) ? options.now : 0);
    const idBase = String(floater.id ?? `${floater.uid}:${at}`);
    const target = floater.uid;
    // Authentic RO client: damage/crit/taken numbers arc in a fixed rightward parabola; miss/guard float straight up.
    const fixedDir = 1;

    if (floater.kind === "miss") {
      const style = floater.label === "guard" ? "guard" : "miss";
      return {
        pops: [{ id: idBase, target, style, value: 0, at, life: POP_LIFE_MS[style], dir: 0 }],
        sparks: [],
        shake: 0,
      };
    }

    const value = parseNumericDamage(floater);
    if (!Number.isFinite(value)) return { pops: [], sparks: [], shake: 0 };

    if (floater.kind === "heal") {
      return {
        pops: [{ id: idBase, target, style: "heal", value, at, life: POP_LIFE_MS.heal, dir: 0 }],
        sparks: [{ id: `${idBase}:sp`, target, kind: "heal", at, life: SPARK_LIFE_MS.heal, seed: Number(floater.id) || 1 }],
        shake: 0,
      };
    }

    if (floater.kind === "taken") {
      return {
        pops: [{ id: idBase, target, style: "taken", value, at, life: POP_LIFE_MS.taken, dir: fixedDir }],
        sparks: [{ id: `${idBase}:sp`, target, kind: "taken", at, life: SPARK_LIFE_MS.taken, seed: Number(floater.id) || 1 }],
        shake: 0,
      };
    }

    const style = floater.kind === "crit" ? "crit" : "damage";
    const sparkKind = style === "crit" ? "crit" : "normal";
    const hits = Math.max(1, Math.min(20, Math.trunc(Number(floater.hits) || 1)));
    const seedBase = Number(floater.id) || 1;

    if (hits === 1) {
      return {
        pops: [{ id: idBase, target, style, value, at, life: POP_LIFE_MS[style], dir: fixedDir }],
        sparks: [{ id: `${idBase}:sp`, target, kind: sparkKind, at, life: SPARK_LIFE_MS[sparkKind], seed: seedBase }],
        shake: style === "crit" ? 3.5 : 0,
      };
    }

    const stepMs = hits >= 6 ? 105 : 155;
    const perHit = Math.floor(value / hits);
    const remainder = value - perHit * hits;
    const pops = [];
    const sparks = [];
    let running = 0;

    for (let i = 0; i < hits; i++) {
      const hitAt = at + i * stepMs;
      const isFinal = i === hits - 1;
      const hitVal = isFinal ? perHit + remainder : perHit;
      running += hitVal;
      pops.push({
        id: `${idBase}:h${i}`,
        target,
        style,
        value: hitVal,
        at: hitAt,
        life: POP_LIFE_MS[style],
        dir: fixedDir,
        hitIndex: i,
      });
      pops.push({
        id: `${idBase}:c${i}`,
        target,
        style: "combo",
        value: isFinal ? value : running,
        at: hitAt,
        life: isFinal ? POP_LIFE_MS.combo : stepMs + 45,
        final: isFinal,
        dir: 0,
      });
      sparks.push({
        id: `${idBase}:sp${i}`,
        target,
        kind: isFinal && hits >= 3 ? "comboFinal" : sparkKind,
        at: hitAt,
        life: SPARK_LIFE_MS[isFinal && hits >= 3 ? "comboFinal" : sparkKind],
        seed: seedBase + i * 17,
      });
    }

    return {
      pops,
      sparks,
      shake: style === "crit" ? 3.8 : hits >= 4 ? 2.2 : 0,
    };
  }

  /**
   * Evaluates classic RO parabolic damage pop kinematics at `nowMs`.
   * Returns offsets in cell units (multiplied by CELL_PX_2D on 2D stage).
   */
  function evalRoPopFrame(pop, nowMs) {
    if (!pop) return null;
    const elapsed = nowMs - pop.at;
    if (elapsed < 0 || elapsed >= pop.life) return null;
    const r = elapsed / pop.life;

    if (pop.style === "combo") {
      if (!pop.final && r > 0.95) return null;
      const popIn = r < 0.08 ? 0.6 + (r / 0.08) * 1.1 : r < 0.18 ? 1.7 - ((r - 0.08) / 0.1) * 0.3 : 1.4;
      const alpha = pop.final ? (r < 0.72 ? 1 : Math.max(0, 1 - (r - 0.72) / 0.28)) : 1;
      return {
        dx: 0,
        dy: 5.4 + r * 1.6,
        scale: popIn,
        alpha,
      };
    }

    if (pop.style === "heal") {
      const scale = Math.max(0.95, 1.65 - r * 1.3);
      const dy = 1.8 + (r < 0.35 ? r * 2.2 : 0.77 + (r - 0.35) * 4.5);
      return {
        dx: 0,
        dy,
        scale,
        alpha: r < 0.65 ? 1 : Math.max(0, 1 - (r - 0.65) / 0.35),
      };
    }

    if (pop.style === "miss" || pop.style === "guard") {
      return {
        dx: 0,
        dy: 2.8 + r * 5.2,
        scale: 1.15,
        alpha: Math.max(0, 1 - r * r),
      };
    }

    // Normal / Crit / Taken: RO Damage.js parabolic arc with outward drift and gravity drop
    const arc = Math.sin(-Math.PI / 2 + Math.PI * (0.5 + r * 1.5)) * 4.6;
    const dir = pop.dir || 1;
    const stackLift = (Number(pop.hitIndex) || 0) * 0.45;
    const baseScale = pop.style === "crit" ? 1.55 : 1.25;
    const scale = Math.max(0.72, (1 - r * 0.55) * baseScale);
    return {
      dx: dir * r * 3.4,
      dy: 2.0 + stackLift + arc - r * 3.2 * SIN60,
      scale,
      alpha: r < 0.62 ? 1 : Math.max(0, 1 - (r - 0.62) / 0.38),
    };
  }

  /**
   * Evaluates hit-spark slash & starburst state at `nowMs`.
   */
  function evalHitSparkFrame(spark, nowMs) {
    if (!spark) return null;
    const elapsed = nowMs - spark.at;
    if (elapsed < 0 || elapsed >= spark.life) return null;
    const r = elapsed / spark.life;
    const easeOut = 1 - (1 - r) * (1 - r);
    return {
      progress: r,
      easeOut,
      alpha: r < 0.25 ? r / 0.25 : Math.max(0, 1 - (r - 0.25) / 0.75),
      ringAlpha: Math.max(0, 1 - r * 1.25),
      radius: (spark.kind === "crit" ? 30 : spark.kind === "comboFinal" ? 24 : 18) * (0.45 + easeOut * 0.85),
    };
  }

  /**
   * Damped sinusoidal micro-shake for crits / heavy combos.
   */
  function evalStageShake(shake, nowMs) {
    if (!shake || !shake.intensity || nowMs < shake.startAt || nowMs >= shake.endAt) {
      return { x: 0, y: 0 };
    }
    const dur = Math.max(1, shake.endAt - shake.startAt);
    const r = (nowMs - shake.startAt) / dur;
    const decay = (1 - r) * (1 - r);
    const amp = shake.intensity * decay;
    const phase = (nowMs - shake.startAt) * 0.11;
    return {
      x: Math.round(Math.sin(phase) * amp * 10) / 10,
      y: Math.round(Math.cos(phase * 1.35) * amp * 0.65 * 10) / 10,
    };
  }

  /**
   * Classifies a 3D WatchStage3D pop DOM aria-label into a hit-spark kind + shake intensity.
   */
  function classify3DPopLabel(label) {
    const text = String(label || "").trim();
    if (!text || text === "Miss" || text === "Guard") return null;
    if (text.startsWith("暴擊")) return { kind: "crit", shake: 3.5 };
    if (text.startsWith("回復")) return { kind: "heal", shake: 0 };
    if (text.startsWith("受到")) return { kind: "taken", shake: 1.5 };
    if (text.startsWith("合計")) return { kind: "comboFinal", shake: 2.2 };
    if (text.startsWith("累計")) return null;
    if (/^[\d,]+$/.test(text)) return { kind: "normal", shake: 0 };
    return null;
  }

  // --- Optional Local Resource Pack Digit Loader (reads user's own IndexedDB pack only) ---
  function createLocalNumberSpriteStore() {
    const cache = {
      loaded: false,
      loading: false,
      classic: [],
      critical: [],
      red: [],
      green: [],
      miss: null,
      guard: null,
      critbg: null,
    };

    function blobToImage(blob) {
      return new Promise((resolve) => {
        if (!blob) { resolve(null); return; }
        const url = URL.createObjectURL(blob);
        const img = new Image();
        img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
        img.src = url;
      });
    }

    function tintImageGreen(img) {
      if (!img || typeof document === "undefined") return null;
      const c = document.createElement("canvas");
      c.width = img.naturalWidth || img.width || 10;
      c.height = img.naturalHeight || img.height || 13;
      const ctx = c.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0);
      try {
        const idata = ctx.getImageData(0, 0, c.width, c.height);
        const d = idata.data;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] === 0) continue;
          const lum = (d[i] + d[i + 1] + d[i + 2]) / 3;
          if (lum > 40) {
            d[i] = Math.round(lum * 0.35);
            d[i + 1] = Math.min(255, Math.round(lum * 1.05));
            d[i + 2] = Math.round(lum * 0.42);
          }
        }
        ctx.putImageData(idata, 0, 0);
      } catch {}
      return c;
    }

    async function load() {
      if (cache.loaded || cache.loading || typeof indexedDB === "undefined") return;
      if (typeof location !== "undefined" && !/^https?:$/.test(location.protocol || "")) {
        cache.loaded = true;
        return;
      }
      cache.loading = true;
      try {
        const dbs = typeof indexedDB.databases === "function"
          ? await indexedDB.databases().catch(() => null)
          : null;
        if (Array.isArray(dbs) && !dbs.some(d => d && d.name === "norn-resource-pack")) {
          cache.loaded = true;
          return;
        }
        const curPack = await new Promise((resolve) => {
          let aborted = false;
          const req = indexedDB.open("norn-resource-pack", 1);
          req.onupgradeneeded = () => { aborted = true; try { req.transaction?.abort(); } catch {} };
          req.onerror = () => resolve(null);
          req.onblocked = () => resolve(null);
          req.onsuccess = () => {
            const db = req.result;
            if (aborted || !db.objectStoreNames.contains("packs")) {
              db.close(); resolve(null); return;
            }
            try {
              const tx = db.transaction("packs", "readonly");
              const getReq = tx.objectStore("packs").get("current");
              tx.oncomplete = () => { db.close(); resolve(getReq.result || null); };
              tx.onerror = () => { db.close(); resolve(null); };
              tx.onabort = () => { db.close(); resolve(null); };
            } catch { db.close(); resolve(null); }
          };
        });
        if (!curPack || curPack.enabled === false) {
          cache.loaded = true;
          return;
        }
        const files = curPack.files instanceof Map ? curPack.files : (curPack.data instanceof Map ? curPack.data : null);
        if (!files) { cache.loaded = true; return; }

        const getBlob = (name) => {
          const entry = files.get(`client/arena/numbers/${name}`);
          if (!entry) return null;
          if (entry instanceof Blob) return entry;
          if (entry instanceof Uint8Array || entry instanceof ArrayBuffer) return new Blob([entry], { type: "image/png" });
          if (entry.blob instanceof Blob) return entry.blob;
          if (entry.bytes) return new Blob([entry.bytes], { type: "image/png" });
          return null;
        };

        const loadSet = async (prefix) => Promise.all(
          Array.from({ length: 10 }, (_, d) => blobToImage(getBlob(`${prefix}-${d}.png`)))
        );
        const [classic, critical, red, miss, guard, critbg] = await Promise.all([
          loadSet("classic"),
          loadSet("critical"),
          loadSet("red"),
          blobToImage(getBlob("miss.png")),
          blobToImage(getBlob("guard.png")),
          blobToImage(getBlob("critbg.png")),
        ]);
        if (classic.every(Boolean)) {
          cache.classic = classic;
          cache.green = classic.map(tintImageGreen);
        }
        if (critical.every(Boolean)) cache.critical = critical;
        if (red.every(Boolean)) cache.red = red;
        if (miss) cache.miss = miss;
        if (guard) cache.guard = guard;
        if (critbg) cache.critbg = critbg;
        cache.loaded = true;
      } catch {
        cache.loaded = true;
      } finally {
        cache.loading = false;
      }
    }

    return { cache, load };
  }

  // --- Shared Canvas2D Drawing Primitives ---
  function drawProceduralCritStarburst(ctx, x, y, radius, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = alpha * 0.82;
    const spikes = 12;
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const ang = (i * Math.PI) / spikes - Math.PI / 2;
      const rad = i % 2 === 0 ? radius * (i % 4 === 0 ? 1.18 : 0.96) : radius * 0.48;
      const px = Math.cos(ang) * rad * 1.2;
      const py = Math.sin(ang) * rad * 0.88;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    const grad = ctx.createRadialGradient(0, 0, radius * 0.1, 0, 0, radius * 1.15);
    grad.addColorStop(0, "#fff59d");
    grad.addColorStop(0.45, "#ff7043");
    grad.addColorStop(1, "#c62828");
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = "#5c0000";
    ctx.stroke();
    ctx.restore();
  }

  function drawHitSpark(ctx, x, y, spark, frame) {
    ctx.save();
    ctx.translate(x, y);
    const seed = Number(spark.seed) || 1;
    const baseAngle = ((seed * 37) % 360) * (Math.PI / 180);

    if (spark.kind === "heal") {
      ctx.globalAlpha = frame.alpha;
      for (let i = 0; i < 5; i++) {
        const ox = Math.sin(seed + i * 1.9) * 18;
        const oy = -frame.easeOut * (22 + i * 5) + (i % 2) * 8;
        const sz = (1 - frame.progress * 0.4) * 4.5;
        ctx.strokeStyle = i % 2 === 0 ? "#8dff9a" : "#ffffff";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(ox - sz, oy); ctx.lineTo(ox + sz, oy);
        ctx.moveTo(ox, oy - sz); ctx.lineTo(ox, oy + sz);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    const isCrit = spark.kind === "crit";
    const isTaken = spark.kind === "taken";
    const isCombo = spark.kind === "comboFinal";
    const primary = isCrit ? "#ff6b3d" : isTaken ? "#ff4040" : isCombo ? "#ffd84a" : "#fff7c2";
    const core = isCrit ? "#fff59d" : "#ffffff";
    const rad = frame.radius;

    // 1. Expanding crisp shockwave ring on crit / combo finish
    if ((isCrit || isCombo) && frame.ringAlpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = frame.ringAlpha * 0.72;
      ctx.strokeStyle = isCrit ? "#ffab40" : "#ffe066";
      ctx.lineWidth = isCrit ? 2.4 : 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, rad * 1.05, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Diagonal slash streak(s)
    ctx.globalAlpha = frame.alpha;
    const slashes = isCrit ? 2 : 1;
    for (let s = 0; s < slashes; s++) {
      const ang = baseAngle + (s === 0 ? -0.65 : 0.72);
      const len = rad * (isCrit ? 1.45 : 1.15);
      ctx.save();
      ctx.rotate(ang);
      ctx.fillStyle = primary;
      ctx.beginPath();
      ctx.moveTo(-len, 0);
      ctx.quadraticCurveTo(0, -(isCrit ? 4.2 : 2.8) * (1 - frame.progress * 0.5), len, 0);
      ctx.quadraticCurveTo(0, (isCrit ? 4.2 : 2.8) * (1 - frame.progress * 0.5), -len, 0);
      ctx.fill();
      ctx.restore();
    }

    // 3. 4-point center impact star flash
    const starR = rad * (1 - frame.progress * 0.55) * 0.85;
    ctx.fillStyle = core;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const rr = i % 2 === 0 ? starR : starR * 0.22;
      const px = Math.cos(a) * rr;
      const py = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    // 4. Flying micro-spark streaks
    const count = isCrit ? 6 : 4;
    ctx.strokeStyle = primary;
    ctx.lineWidth = isCrit ? 1.8 : 1.4;
    for (let i = 0; i < count; i++) {
      const a = baseAngle + (i * Math.PI * 2) / count + 0.3;
      const d0 = rad * (0.35 + frame.easeOut * 0.55);
      const d1 = d0 + (isCrit ? 7 : 5) * (1 - frame.progress * 0.6);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * d0, Math.sin(a) * d0);
      ctx.lineTo(Math.cos(a) * d1, Math.sin(a) * d1);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawRoPop(ctx, x, y, pop, frame, sprites) {
    ctx.save();
    ctx.globalAlpha = frame.alpha;
    ctx.imageSmoothingEnabled = false;

    const sc = frame.scale;

    // 1. Crit starburst background
    if (pop.style === "crit") {
      if (sprites?.critbg) {
        const bw = (sprites.critbg.naturalWidth || 70) * sc * 0.88;
        const bh = (sprites.critbg.naturalHeight || 60) * sc * 0.88;
        ctx.save();
        ctx.globalAlpha = frame.alpha * 0.72;
        ctx.drawImage(sprites.critbg, x - bw / 2, y - bh / 2, bw, bh);
        ctx.restore();
      } else {
        drawProceduralCritStarburst(ctx, x, y, 22 * sc, frame.alpha);
      }
    }

    // 2. Miss / Guard
    if (pop.style === "miss" || pop.style === "guard") {
      const sprite = pop.style === "guard" ? sprites?.guard : sprites?.miss;
      if (sprite) {
        const w = (sprite.naturalWidth || 32) * sc * 1.1;
        const h = (sprite.naturalHeight || 10) * sc * 1.1;
        ctx.drawImage(sprite, x - w / 2, y - h / 2, w, h);
        ctx.restore();
        return;
      }
      const txt = pop.style === "guard" ? "Guard" : "Miss";
      ctx.font = `900 ${Math.round(15 * sc)}px "Arial Black", "Segoe UI", system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 3.4;
      ctx.strokeStyle = "#000";
      ctx.strokeText(txt, x, y);
      ctx.fillStyle = pop.style === "guard" ? "#9ee7ff" : "#ff6b6b";
      ctx.fillText(txt, x, y);
      ctx.restore();
      return;
    }

    // 3. Digit rendering (local pack pixel sprites if available, else bold RO-styled typography)
    const digitsStr = String(Math.max(0, Math.trunc(pop.value)));
    const spriteBank = pop.style === "crit" || pop.style === "combo"
      ? (sprites?.critical?.length === 10 ? sprites.critical : null)
      : pop.style === "taken"
        ? (sprites?.red?.length === 10 ? sprites.red : null)
        : pop.style === "heal"
          ? (sprites?.green?.length === 10 ? sprites.green : null)
          : (sprites?.classic?.length === 10 ? sprites.classic : null);

    if (spriteBank) {
      const mult = pop.style === "combo" ? sc * 1.15 : sc * 1.05;
      const widths = [];
      let totalW = 0;
      for (let i = 0; i < digitsStr.length; i++) {
        const img = spriteBank[Number(digitsStr[i])];
        const w = (img.naturalWidth || img.width || 10) * mult;
        widths.push(w);
        totalW += w;
      }
      let cx = x - totalW / 2;
      for (let i = 0; i < digitsStr.length; i++) {
        const img = spriteBank[Number(digitsStr[i])];
        const w = widths[i];
        const h = (img.naturalHeight || img.height || 13) * mult;
        ctx.drawImage(img, cx, y - h / 2, w, h);
        cx += w;
      }
      ctx.restore();
      return;
    }

    // Crisp vector fallback (zero assets needed)
    const fontSize = Math.round((pop.style === "combo" ? 19 : pop.style === "crit" ? 17 : 14) * sc);
    ctx.font = `900 ${fontSize}px "Arial Black", "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(3, fontSize * 0.22);
    ctx.strokeStyle = "#000000";
    ctx.strokeText(digitsStr, x, y);

    if (pop.style === "combo" || pop.style === "crit") {
      const grad = ctx.createLinearGradient(0, y - fontSize * 0.5, 0, y + fontSize * 0.5);
      grad.addColorStop(0, "#fffde7");
      grad.addColorStop(0.55, "#ffd54f");
      grad.addColorStop(1, "#ff9100");
      ctx.fillStyle = grad;
    } else if (pop.style === "taken") {
      ctx.fillStyle = "#ff5252";
    } else if (pop.style === "heal") {
      ctx.fillStyle = "#69f0ae";
    } else {
      ctx.fillStyle = "#ffffff";
    }
    ctx.fillText(digitsStr, x, y);
    ctx.restore();
  }

  // --- Live 2D + 3D Stage Overlay Manager ---
  function createStageFxManager(options = {}) {
    let enabled = options.enabled !== false;
    let shakeEnabled = options.shakeEnabled !== false;
    const spriteStore = createLocalNumberSpriteStore();
    const seen2DFloaterIds = new Set();
    const handled2DFloaterIds = new Set();
    let activePops2D = [];
    let activeSparks2D = [];
    let shake2D = null;
    let canvas2D = null;
    let stage2DInner = null;
    let raf2D = 0;

    let activeSparks3D = [];
    let shake3D = null;
    let canvas3D = null;
    let stage3DRoot = null;
    let observer3D = null;
    const seen3DPopNodes = new WeakSet();
    let raf3D = 0;

    function resolve2DTargetPos(target, state2d, nowMs) {
      if (target === "me") return { x: ME_POS.x, y: ME_POS.y - 62 };
      if (target === "homun") return { x: HOMUN_POS.x, y: HOMUN_POS.y - 46 };
      const mob = state2d?.mobs?.find?.(m => m.uid === target);
      if (mob) {
        const slotPos = MOB_SLOTS[(Number(mob.slot) || 0) % MOB_SLOTS.length];
        const age = nowMs - (Number(mob.since) || 0);
        const walkRatio = mob.anim === "move" && mob.arriveMs > 0 && age >= 0 && age < mob.arriveMs
          ? 1 - age / mob.arriveMs
          : 0;
        return { x: slotPos.x + walkRatio * 180, y: slotPos.y - 44 };
      }
      return { x: MOB_SLOTS[0].x, y: MOB_SLOTS[0].y - 44 };
    }

    function ensure2DCanvas() {
      const outer = document.querySelector('[aria-label="觀看模式：角色目前的戰鬥"]');
      if (!outer) {
        canvas2D = null;
        stage2DInner = null;
        return null;
      }
      const inner = outer.firstElementChild;
      if (!inner) return null;
      if (canvas2D && canvas2D.isConnected && stage2DInner === inner) return canvas2D;
      stage2DInner = inner;
      let existing = inner.querySelector('canvas[data-ro-fx="2d"]');
      if (!existing) {
        existing = document.createElement("canvas");
        existing.dataset.roFx = "2d";
        existing.setAttribute("aria-hidden", "true");
        existing.style.cssText = "pointer-events:none;position:absolute;left:0;top:0;width:640px;height:360px;z-index:2001;";
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        existing.width = STAGE_W * dpr;
        existing.height = STAGE_H * dpr;
        inner.appendChild(existing);
      }
      canvas2D = existing;
      return canvas2D;
    }

    function hideNative2DDamageNodes(state2d) {
      if (!stage2DInner) return;
      for (const child of stage2DInner.children) {
        if (child.tagName !== "DIV" || child.style.zIndex !== "2000") continue;
        if (!enabled) {
          if (child.dataset.roFxHidden) {
            child.style.visibility = "";
            delete child.dataset.roFxHidden;
          }
          continue;
        }
        const fiberKey = Object.keys(child).find(k => k.startsWith("__reactFiber"));
        const key = fiberKey ? child[fiberKey]?.key : null;
        const fid = key != null ? Number(key) : NaN;
        if (Number.isFinite(fid) && handled2DFloaterIds.has(fid)) {
          if (child.style.visibility !== "hidden") {
            child.style.visibility = "hidden";
            child.dataset.roFxHidden = "1";
          }
        } else if (child.dataset.roFxHidden) {
          child.style.visibility = "";
          delete child.dataset.roFxHidden;
        }
      }
    }

    function triggerShake2D(intensity, nowMs) {
      if (!shakeEnabled || intensity <= 0) return;
      if (!shake2D || nowMs >= shake2D.endAt || intensity >= shake2D.intensity) {
        shake2D = { startAt: nowMs, endAt: nowMs + 135, intensity };
      }
    }

    function triggerShake3D(intensity, nowMs) {
      if (!shakeEnabled || intensity <= 0) return;
      if (!shake3D || nowMs >= shake3D.endAt || intensity >= shake3D.intensity) {
        shake3D = { startAt: nowMs, endAt: nowMs + 135, intensity };
      }
    }

    function render2DFrame(state2dProvider) {
      raf2D = 0;
      if (document.hidden) return;
      const now = performance.now();
      const canvas = ensure2DCanvas();
      if (!canvas) return;
      const state2d = typeof state2dProvider === "function" ? state2dProvider() : null;
      hideNative2DDamageNodes(state2d);

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const dpr = canvas.width / STAGE_W;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, STAGE_W, STAGE_H);

      if (!enabled) {
        activePops2D = [];
        activeSparks2D = [];
        shake2D = null;
        if (stage2DInner) stage2DInner.style.marginLeft = stage2DInner.style.marginTop = "";
        ctx.restore();
        return;
      }

      // Micro-shake on inner stage
      if (stage2DInner) {
        const sh = evalStageShake(shake2D, now);
        stage2DInner.style.marginLeft = sh.x ? `${sh.x}px` : "";
        stage2DInner.style.marginTop = sh.y ? `${sh.y}px` : "";
        if (shake2D && now >= shake2D.endAt) shake2D = null;
      }

      // Draw hit sparks first (behind numbers)
      const nextSparks = [];
      for (const sp of activeSparks2D) {
        if (now >= sp.at + sp.life) continue;
        nextSparks.push(sp);
        const frame = evalHitSparkFrame(sp, now);
        if (!frame) continue;
        const pos = sp.anchor || resolve2DTargetPos(sp.target, state2d, now);
        drawHitSpark(ctx, pos.x, pos.y + 8, sp, frame);
      }
      activeSparks2D = nextSparks;

      // Draw RO parabolic numbers (non-combo first, combo yellow totals on top)
      const nextPops = [];
      const combos = [];
      for (const p of activePops2D) {
        if (now >= p.at + p.life) continue;
        nextPops.push(p);
        if (p.style === "combo") { combos.push(p); continue; }
        const frame = evalRoPopFrame(p, now);
        if (!frame) continue;
        const pos = p.anchor || resolve2DTargetPos(p.target, state2d, now);
        drawRoPop(ctx, pos.x + frame.dx * CELL_PX_2D, pos.y - frame.dy * CELL_PX_2D, p, frame, spriteStore.cache);
      }
      for (const p of combos) {
        const frame = evalRoPopFrame(p, now);
        if (!frame) continue;
        const pos = p.anchor || resolve2DTargetPos(p.target, state2d, now);
        drawRoPop(ctx, pos.x + frame.dx * CELL_PX_2D, pos.y - frame.dy * CELL_PX_2D, p, frame, spriteStore.cache);
      }
      activePops2D = nextPops;
      ctx.restore();

      if (activePops2D.length > 0 || activeSparks2D.length > 0 || shake2D) {
        raf2D = requestAnimationFrame(() => render2DFrame(state2dProvider));
      }
    }

    function sync2D(state2d, state2dProvider) {
      if (!state2d || !Array.isArray(state2d.floaters)) return;
      if (enabled && !spriteStore.cache.loaded && !spriteStore.cache.loading) {
        void spriteStore.load();
      }
      ensure2DCanvas();
      const now = performance.now();

      for (const f of state2d.floaters) {
        if (!f || seen2DFloaterIds.has(f.id)) continue;
        seen2DFloaterIds.add(f.id);
        if (!enabled || !HANDLED_FLOATER_KINDS.has(f.kind)) continue;
        if (now - (Number(f.at) || 0) > 1600) continue;

        handled2DFloaterIds.add(f.id);
        const anchor = resolve2DTargetPos(f.uid, state2d, now);
        const expanded = expandFloaterToRoPops(f, { now });
        for (const p of expanded.pops) {
          p.anchor = anchor;
          activePops2D.push(p);
        }
        for (const sp of expanded.sparks) {
          sp.anchor = anchor;
          activeSparks2D.push(sp);
        }
        if (expanded.shake > 0) triggerShake2D(expanded.shake, now);
      }

      if (seen2DFloaterIds.size > 400) {
        const aliveIds = new Set(state2d.floaters.map(x => x.id));
        for (const id of seen2DFloaterIds) if (!aliveIds.has(id)) seen2DFloaterIds.delete(id);
        for (const id of handled2DFloaterIds) if (!aliveIds.has(id)) handled2DFloaterIds.delete(id);
      }

      hideNative2DDamageNodes(state2d);
      if ((activePops2D.length > 0 || activeSparks2D.length > 0 || shake2D || !enabled) && !raf2D) {
        raf2D = requestAnimationFrame(() => render2DFrame(state2dProvider));
      }
    }

    // --- 3D Watch Mode Hit-Spark & Crit Micro-Shake Overlay ---
    function render3DFrame() {
      raf3D = 0;
      if (document.hidden || !canvas3D || !canvas3D.isConnected) return;
      const now = performance.now();
      const rect = canvas3D.parentElement?.getBoundingClientRect();
      if (!rect || rect.width < 10 || rect.height < 10) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(rect.width * dpr);
      const h = Math.round(rect.height * dpr);
      if (canvas3D.width !== w || canvas3D.height !== h) {
        canvas3D.width = w;
        canvas3D.height = h;
      }

      const ctx = canvas3D.getContext("2d");
      if (!ctx) return;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);

      if (!enabled) {
        activeSparks3D = [];
        shake3D = null;
        if (stage3DRoot) stage3DRoot.style.transform = "";
        ctx.restore();
        return;
      }

      if (stage3DRoot) {
        const sh = evalStageShake(shake3D, now);
        stage3DRoot.style.transform = (sh.x || sh.y) ? `translate(${sh.x}px, ${sh.y}px)` : "";
        if (shake3D && now >= shake3D.endAt) shake3D = null;
      }

      const nextSparks = [];
      for (const sp of activeSparks3D) {
        if (now >= sp.at + sp.life) continue;
        nextSparks.push(sp);
        const frame = evalHitSparkFrame(sp, now);
        if (!frame) continue;
        drawHitSpark(ctx, sp.x, sp.y, sp, frame);
      }
      activeSparks3D = nextSparks;
      ctx.restore();

      if (activeSparks3D.length > 0 || shake3D) {
        raf3D = requestAnimationFrame(render3DFrame);
      }
    }

    function observe3DPopNode(node) {
      if (!enabled || !(node instanceof Element) || seen3DPopNodes.has(node)) return;
      const label = node.getAttribute("aria-label");
      if (!label) return;
      const info = classify3DPopLabel(label);
      if (!info) return;
      seen3DPopNodes.add(node);
      const x = parseFloat(node.style.left);
      const y = parseFloat(node.style.top);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      const now = performance.now();
      activeSparks3D.push({
        id: `3d:${now}:${Math.random()}`,
        kind: info.kind,
        x,
        y: y + 10,
        at: now,
        life: SPARK_LIFE_MS[info.kind] || 200,
        seed: Math.round(x * 7 + y * 13),
      });
      if (info.shake > 0) triggerShake3D(info.shake, now);
      if (!raf3D) raf3D = requestAnimationFrame(render3DFrame);
    }

    function ensure3DOverlay() {
      const host = document.querySelector('[data-watch-stage="3d"] > .relative');
      if (!host) {
        if (observer3D) { observer3D.disconnect(); observer3D = null; }
        canvas3D = null;
        stage3DRoot = null;
        return;
      }
      if (stage3DRoot === host && canvas3D && canvas3D.isConnected && observer3D) return;
      if (observer3D) { observer3D.disconnect(); observer3D = null; }
      stage3DRoot = host;

      let existing = host.querySelector('canvas[data-ro-fx="3d"]');
      if (!existing) {
        existing = document.createElement("canvas");
        existing.dataset.roFx = "3d";
        existing.setAttribute("aria-hidden", "true");
        existing.style.cssText = "pointer-events:none;position:absolute;inset:0;width:100%;height:100%;z-index:20;";
        host.appendChild(existing);
      }
      canvas3D = existing;

      const overlay = host.querySelector(".pointer-events-none.absolute.inset-0");
      if (overlay) {
        observer3D = new MutationObserver(records => {
          if (!enabled) return;
          for (const rec of records) {
            for (const added of rec.addedNodes) {
              if (added instanceof Element) {
                if (added.hasAttribute("aria-label")) observe3DPopNode(added);
                else {
                  for (const sub of added.querySelectorAll("[aria-label]")) observe3DPopNode(sub);
                }
              }
            }
          }
        });
        observer3D.observe(overlay, { childList: true, subtree: true });
      }
    }

    function setEnabled(next) {
      enabled = next !== false;
      if (!enabled) {
        activePops2D = [];
        activeSparks2D = [];
        activeSparks3D = [];
        shake2D = null;
        shake3D = null;
        if (stage2DInner) {
          stage2DInner.style.marginLeft = stage2DInner.style.marginTop = "";
          hideNative2DDamageNodes(null);
        }
        if (canvas2D) {
          const ctx = canvas2D.getContext("2d");
          if (ctx) ctx.clearRect(0, 0, canvas2D.width, canvas2D.height);
        }
        if (stage3DRoot) stage3DRoot.style.transform = "";
        if (canvas3D) {
          const ctx = canvas3D.getContext("2d");
          if (ctx) ctx.clearRect(0, 0, canvas3D.width, canvas3D.height);
        }
      } else {
        if (!spriteStore.cache.loaded && !spriteStore.cache.loading) void spriteStore.load();
        ensure3DOverlay();
      }
    }

    function setShakeEnabled(next) {
      shakeEnabled = next !== false;
      if (!shakeEnabled) {
        shake2D = null;
        shake3D = null;
        if (stage2DInner) stage2DInner.style.marginLeft = stage2DInner.style.marginTop = "";
        if (stage3DRoot) stage3DRoot.style.transform = "";
      }
    }

    return {
      sync2D,
      ensure3DOverlay,
      setEnabled,
      isEnabled: () => enabled,
      setShakeEnabled,
      isShakeEnabled: () => shakeEnabled,
    };
  }

  const api = {
    STAGE_W,
    STAGE_H,
    ME_POS,
    HOMUN_POS,
    MOB_SLOTS,
    POP_LIFE_MS,
    SPARK_LIFE_MS,
    expandFloaterToRoPops,
    evalRoPopFrame,
    evalHitSparkFrame,
    evalStageShake,
    classify3DPopLabel,
    createStageFxManager,
  };

  globalThis.WatchRoFx = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
