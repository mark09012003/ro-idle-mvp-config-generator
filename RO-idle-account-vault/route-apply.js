(function (root) {
  const MAX_PROFILES = 10;
  const NUMERIC_PROFILE_RE = /^(0[1-9]|10)$/;

  const ROLES = [
    { id: "output", label: "帶隊角色", short: "帶隊" },
    { id: "support", label: "輔助角色", short: "輔助" },
    { id: "assist", label: "協助角色", short: "協助" },
  ];

  const ROLE_BY_ID = Object.fromEntries(ROLES.map((role) => [role.id, role]));

  const SUPPORT_JOBS = new Set([
    "acolyte",
    "priest",
    "high_priest",
    "bard",
    "clown",
    "dancer",
    "gypsy",
  ]);

  const SECTION_KEYS = {
    skills: ["skills", "duel"],
    recovery: ["hpPotion", "spPotion", "buffPotion", "cureItems", "recovery", "sit"],
    escape: ["escape", "siegeThreshold", "autoReturnAfterWing"],
    map: ["lockMap", "mapRotation", "mapOverrides", "targets", "monsterRules", "lureCount"],
    equip: ["equipRules"],
    items: [
      "autoLoot",
      "lootFilter",
      "lootRule",
      "lootPriority",
      "rarePickup",
      "autoDiscard",
      "autoStorage",
      "restock",
      "townBuy",
      "autoSell",
      "supplyWeightPercent",
      "autoRepair",
      "autoBuy",
      "autoIdentify",
    ],
    macros: ["macros"],
    party: ["partyAssist", "partyAssistSkipEscape", "partyAssistNames", "partySupport", "homun", "pet"],
    other: [
      "profileSwitch",
      "combat",
      "autoBerserk",
      "stopAtLv",
      "deathLimit",
      "stopOnNoIncome",
      "stopOnOverweight",
      "autoResumeAfterDeath",
      "statsAddAuto",
    ],
  };

  function roleLabel(roleId) {
    return ROLE_BY_ID[roleId]?.label || "";
  }

  function roleShort(roleId) {
    return ROLE_BY_ID[roleId]?.short || "";
  }

  function guessRoleForJob(job) {
    const normalized = String(job || "").trim().toLowerCase();
    if (!normalized) return "";
    if (SUPPORT_JOBS.has(normalized)) return "support";
    return "assist";
  }

  function characterKey(character) {
    if (!character || typeof character !== "object") return "";
    if (character.id != null && String(character.id).trim() !== "") {
      return `id:${String(character.id).trim()}`;
    }
    const name = String(character.name || "").trim();
    return name ? `name:${name}` : "";
  }

  function mapFolderToRole(folderName) {
    const clean = String(folderName || "").trim().toLowerCase();
    if (!clean) return "";
    if (clean === "帶隊角色" || clean === "帶隊" || clean === "leader" || clean === "output") return "output";
    if (clean === "輔助角色" || clean === "輔助" || clean === "support") return "support";
    if (clean === "協助角色" || clean === "協助" || clean === "assist") return "assist";
    return "";
  }

  function stripBom(text) {
    return typeof text === "string" ? text.replace(/^\uFEFF/, "") : "";
  }

  function basenameWithoutExt(path) {
    const parts = String(path || "").replace(/\\/g, "/").split("/");
    const file = parts[parts.length - 1] || "";
    return file.replace(/\.ro-idle\.json$/i, "").replace(/\.json$/i, "").trim();
  }

  function compareProfileName(a, b) {
    const an = NUMERIC_PROFILE_RE.test(a) ? Number(a) : Number.POSITIVE_INFINITY;
    const bn = NUMERIC_PROFILE_RE.test(b) ? Number(b) : Number.POSITIVE_INFINITY;
    if (an !== bn) return an - bn;
    return a.localeCompare(b, "zh-Hant", { numeric: true });
  }

  function fnv1aHex(text) {
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < text.length; i += 1) {
      const code = text.charCodeAt(i);
      h1 ^= code;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= code + (i & 255);
      h2 = Math.imul(h2, 0x01000193);
    }
    return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
  }

  async function computeBatchId(canonicalText) {
    try {
      if (root.crypto?.subtle?.digest) {
        const bytes = new TextEncoder().encode(canonicalText);
        const digest = await root.crypto.subtle.digest("SHA-256", bytes);
        return [...new Uint8Array(digest).slice(0, 8)]
          .map((byte) => byte.toString(16).padStart(2, "0"))
          .join("");
      }
    } catch {
      // Fallback to synchronous FNV hash below.
    }
    return fnv1aHex(canonicalText);
  }

  async function inflateRaw(compressedBytes) {
    if (typeof root.DecompressionStream !== "function") {
      throw new Error("目前環境不支援解壓縮 ZIP 檔案。");
    }
    const stream = new Blob([compressedBytes]).stream().pipeThrough(new root.DecompressionStream("deflate-raw"));
    const buffer = await new Response(stream).arrayBuffer();
    return new Uint8Array(buffer);
  }

  async function unzipEntries(buffer) {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    if (bytes.length < 22) {
      throw new Error("這不是有效的 ZIP 檔案。");
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const minEocd = Math.max(0, bytes.length - 65557);
    let eocdOffset = -1;
    for (let pos = bytes.length - 22; pos >= minEocd; pos -= 1) {
      if (view.getUint32(pos, true) === 0x06054b50) {
        eocdOffset = pos;
        break;
      }
    }
    if (eocdOffset < 0) {
      throw new Error("這不是有效的 ZIP 檔案（找不到結尾標記）。");
    }
    const entryCount = view.getUint16(eocdOffset + 10, true);
    const cdSize = view.getUint32(eocdOffset + 12, true);
    const cdOffset = view.getUint32(eocdOffset + 16, true);
    if (cdOffset + cdSize > bytes.length) {
      throw new Error("ZIP 檔案結構損毀，無法讀取。");
    }

    const decoder = new TextDecoder("utf-8");
    const entries = [];
    let pos = cdOffset;
    for (let index = 0; index < entryCount && pos + 46 <= cdOffset + cdSize; index += 1) {
      if (view.getUint32(pos, true) !== 0x02014b50) {
        throw new Error("ZIP 目錄項目損毀。");
      }
      const method = view.getUint16(pos + 10, true);
      const compressedSize = view.getUint32(pos + 20, true);
      const nameLen = view.getUint16(pos + 28, true);
      const extraLen = view.getUint16(pos + 30, true);
      const commentLen = view.getUint16(pos + 32, true);
      const localOffset = view.getUint32(pos + 42, true);
      const rawPath = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
      pos += 46 + nameLen + extraLen + commentLen;

      const normalizedPath = rawPath.replace(/\\/g, "/");
      if (
        !normalizedPath ||
        normalizedPath.endsWith("/") ||
        normalizedPath.startsWith("__MACOSX/") ||
        /(^|\/)\./.test(normalizedPath) ||
        !/\.json$/i.test(normalizedPath)
      ) {
        continue;
      }

      if (localOffset + 30 > bytes.length || view.getUint32(localOffset, true) !== 0x04034b50) {
        throw new Error(`ZIP 檔案內容「${normalizedPath}」標頭損毀。`);
      }
      const localNameLen = view.getUint16(localOffset + 26, true);
      const localExtraLen = view.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + localNameLen + localExtraLen;
      const dataEnd = dataStart + compressedSize;
      if (dataEnd > bytes.length) {
        throw new Error(`ZIP 檔案內容「${normalizedPath}」長度異常。`);
      }
      const compressed = bytes.subarray(dataStart, dataEnd);
      let raw;
      if (method === 0) {
        raw = compressed;
      } else if (method === 8) {
        raw = await inflateRaw(compressed);
      } else {
        throw new Error(`不支援的 ZIP 壓縮方式（method ${method}）。`);
      }
      entries.push({ path: normalizedPath, text: stripBom(decoder.decode(raw)) });
    }
    return entries;
  }

  function validateAutoconfig(data, sourcePath) {
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new Error(`「${sourcePath}」不是有效的 JSON 物件。`);
    }
    if (data.format !== "ro-idle-autoconfig" || !data.config || typeof data.config !== "object") {
      throw new Error(`「${sourcePath}」不是 北歐神話：諾倫放置的掛機設定檔（缺少 ro-idle-autoconfig 格式）。`);
    }
    if (typeof data.version !== "number" || data.version > 1) {
      throw new Error(`「${sourcePath}」版本過新，請更新擴充功能後再試。`);
    }
    const rawName = typeof data.name === "string" && data.name.trim() ? data.name.trim() : basenameWithoutExt(sourcePath);
    if (!rawName) {
      throw new Error(`「${sourcePath}」沒有配置名稱。`);
    }
    const name = rawName.slice(0, 20);
    return { name, file: sourcePath, profile: data };
  }

  function detectSingleRole(entries) {
    const first = entries[0]?.profile;
    if (!first || typeof first !== "object") return "";
    if (first.config?.mapRotation?.enabled === true) return "output";
    const macros = Array.isArray(first.config?.macros) ? first.config.macros : [];
    let hasFollowerPartyBelow = false;
    let hasLeaderBuffCheck = false;
    for (const macro of macros) {
      const conds = Array.isArray(macro?.cond) ? macro.cond : [];
      const steps = Array.isArray(macro?.steps) ? macro.steps : [];
      const movesMap = steps.some((step) => step && (step.do === "map" || step.do === "profile"));
      if (!movesMap) continue;
      for (const group of conds) {
        if (!group || typeof group !== "object") continue;
        if (group.partyBelow != null) hasFollowerPartyBelow = true;
        if (group.noBuff || group.buff) hasLeaderBuffCheck = true;
      }
    }
    if (hasLeaderBuffCheck && !hasFollowerPartyBelow) return "output";
    if (hasFollowerPartyBelow) {
      const sections = Array.isArray(first.sections) ? first.sections : [];
      if (first.config?.partyAssist === true || sections.includes("party")) return "assist";
      return "support";
    }
    const rules = Array.isArray(first.config?.monsterRules) ? first.config.monsterRules : [];
    const sections = Array.isArray(first.sections) ? first.sections : [];
    if (rules.length > 0 && rules.every((rule) => rule && rule.escape === "sight") && first.config?.partyAssist !== true && !sections.includes("party")) {
      return "support";
    }
    if (
      first.config?.mapRotation?.enabled === false &&
      entries.length > 1 &&
      (first.config?.partyAssist === true || sections.includes("party")) &&
      macros.some((macro) => Array.isArray(macro?.steps) && macro.steps.some((step) => step?.do === "profile"))
    ) {
      return "assist";
    }
    return "";
  }

  async function parseRoutePackage(rawFiles, fileName = "巡迴配置.zip") {
    if (!Array.isArray(rawFiles) || !rawFiles.length) {
      throw new Error("檔案內沒有找到任何 .json 設定檔。");
    }

    const grouped = { output: [], support: [], assist: [], single: [] };
    for (const item of rawFiles) {
      let parsed;
      try {
        parsed = JSON.parse(stripBom(item.text));
      } catch {
        throw new Error(`「${item.path}」不是有效的 JSON 檔案。`);
      }
      const entry = validateAutoconfig(parsed, item.path);
      const segments = String(item.path || "").replace(/\\/g, "/").split("/").filter(Boolean);
      const roleFromFolder = segments.length >= 2 ? mapFolderToRole(segments[segments.length - 2]) : "";
      if (roleFromFolder) {
        grouped[roleFromFolder].push(entry);
      } else {
        grouped.single.push(entry);
      }
    }

    const multiRoles = ROLES.map((role) => role.id).filter((id) => grouped[id].length > 0);
    const kind = multiRoles.length > 0 ? "multi" : "single";
    const roles = {};
    const activeRoleKeys = kind === "multi" ? multiRoles : ["single"];

    for (const key of activeRoleKeys) {
      const list = grouped[key].slice().sort((a, b) => compareProfileName(a.name, b.name));
      const seen = new Set();
      for (const entry of list) {
        if (seen.has(entry.name)) {
          throw new Error(`發現重複的配置名稱「${entry.name}」，請重新由巡迴產生器匯出。`);
        }
        seen.add(entry.name);
      }
      if (list.length > MAX_PROFILES) {
        const label = kind === "multi" ? roleLabel(key) : "此配置包";
        throw new Error(`${label}共有 ${list.length} 份配置，超過遊戲單角色 ${MAX_PROFILES} 份上限，請先在產生器縮短巡迴。`);
      }
      roles[key] = list;
    }

    const detectedSingleRole = kind === "single" ? detectSingleRole(roles.single) : "";
    const roleCounts = Object.fromEntries(activeRoleKeys.map((key) => [key, roles[key].length]));
    const canonical = JSON.stringify(
      activeRoleKeys.map((key) => [
        key,
        roles[key].map((entry) => [entry.name, entry.profile.sections || null, entry.profile.config]),
      ])
    );
    const batchId = await computeBatchId(canonical);

    const sampleList = roles[activeRoleKeys[0]] || [];
    const rotationEntries = [
      ...(Array.isArray(roles.output) ? roles.output : []),
      ...(Array.isArray(roles.single) ? roles.single : []),
    ];
    const isOfficialRotation = rotationEntries.some((entry) => entry?.profile?.config?.mapRotation?.enabled === true);
    const sampleMaps = [...new Set(sampleList.flatMap((entry) => {
      const cfg = entry.profile.config || {};
      const rotMaps = cfg.mapRotation?.enabled && Array.isArray(cfg.mapRotation.maps)
        ? cfg.mapRotation.maps.map((m) => m?.mapId)
        : [];
      return [cfg.lockMap, ...rotMaps];
    }).filter(Boolean))];
    const rotationMapCount = isOfficialRotation ? sampleMaps.length : 0;

    return {
      batchId,
      fileName: String(fileName || "巡迴配置.zip").trim().slice(0, 80),
      importedAt: Date.now(),
      kind,
      detectedSingleRole,
      roles,
      summary: {
        roleCounts,
        sampleMaps,
        isOfficialRotation,
        rotationMapCount,
      },
    };
  }

  async function parseUploadedFile(file) {
    if (!file) throw new Error("請選擇巡迴配置 ZIP 或 JSON 檔案。");
    const name = String(file.name || "");
    if (/\.zip$/i.test(name) || file.type === "application/zip" || file.type === "application/x-zip-compressed") {
      const buffer = await file.arrayBuffer();
      const entries = await unzipEntries(buffer);
      return parseRoutePackage(entries, name);
    }
    if (/\.json$/i.test(name) || file.type === "application/json") {
      const text = await file.text();
      return parseRoutePackage([{ path: name || "01.ro-idle.json", text }], name);
    }
    throw new Error("請選擇巡迴產生器下載的 .zip 或 .ro-idle.json 檔案。");
  }

  function mergeAutoconfigOntoBase(baseConfig, autoconfig) {
    const next = structuredClone(baseConfig && typeof baseConfig === "object" ? baseConfig : {});
    if (!autoconfig || typeof autoconfig !== "object" || !autoconfig.config || typeof autoconfig.config !== "object") {
      throw new Error("設定檔缺少有效的 config 內容。");
    }
    const allSections = Object.keys(SECTION_KEYS);
    const sections = Array.isArray(autoconfig.sections) && autoconfig.sections.length
      ? autoconfig.sections.filter((id) => Object.prototype.hasOwnProperty.call(SECTION_KEYS, id))
      : allSections;
    if (!sections.length) {
      throw new Error("設定檔沒有包含可套用的區塊。");
    }
    const allowedKeys = new Set(sections.flatMap((id) => SECTION_KEYS[id]));
    for (const [key, value] of Object.entries(autoconfig.config)) {
      if (value === undefined || !allowedKeys.has(key)) continue;
      if (key === "targets" && value && typeof value === "object" && !Array.isArray(value)) {
        const baseTargets = next.targets && typeof next.targets === "object" ? next.targets : {};
        next.targets = { ...baseTargets, ...structuredClone(value) };
      } else if (key === "escape" && value && typeof value === "object" && !Array.isArray(value)) {
        const baseEscape = next.escape && typeof next.escape === "object" && !Array.isArray(next.escape)
          ? structuredClone(next.escape)
          : {};
        const incoming = structuredClone(value);
        const mergedEscape = { ...baseEscape, ...incoming };
        if (incoming.siege && baseEscape.siege && baseEscape.siege !== "none") {
          mergedEscape.siege = baseEscape.siege;
        }
        if (incoming.conds && typeof incoming.conds === "object" && !Array.isArray(incoming.conds)) {
          const baseConds = baseEscape.conds && typeof baseEscape.conds === "object" && !Array.isArray(baseEscape.conds)
            ? baseEscape.conds
            : {};
          const mergedConds = { ...baseConds };
          for (const [ck, cv] of Object.entries(incoming.conds)) {
            if (
              cv && typeof cv === "object" && !Array.isArray(cv)
              && baseConds[ck] && typeof baseConds[ck] === "object" && !Array.isArray(baseConds[ck])
            ) {
              mergedConds[ck] = { ...baseConds[ck], ...cv };
            } else {
              mergedConds[ck] = cv;
            }
          }
          mergedEscape.conds = mergedConds;
        }
        next.escape = mergedEscape;
      } else if (key === "autoStorage" && value && typeof value === "object" && !Array.isArray(value)) {
        const baseStorage = next.autoStorage && typeof next.autoStorage === "object" && !Array.isArray(next.autoStorage)
          ? structuredClone(next.autoStorage)
          : null;
        const incoming = structuredClone(value);
        if (baseStorage) {
          // Preserve per-character return-to-storage trigger settings (enabled, abovePercent, onReturn, keep)
          // while allowing route item lists to update autoStorage.items.
          const mergedStorage = { ...baseStorage };
          if (typeof mergedStorage.enabled !== "boolean" && typeof incoming.enabled === "boolean") {
            mergedStorage.enabled = incoming.enabled;
          }
          if (typeof mergedStorage.abovePercent !== "number" && typeof incoming.abovePercent === "number") {
            mergedStorage.abovePercent = incoming.abovePercent;
          }
          if (Array.isArray(incoming.items)) {
            mergedStorage.items = incoming.items;
          }
          const itemSet = new Set(Array.isArray(mergedStorage.items) ? mergedStorage.items : []);
          const mergedKeep = {
            ...(incoming.keep && typeof incoming.keep === "object" && !Array.isArray(incoming.keep) ? incoming.keep : {}),
            ...(baseStorage.keep && typeof baseStorage.keep === "object" && !Array.isArray(baseStorage.keep) ? baseStorage.keep : {}),
          };
          const filteredKeep = Object.fromEntries(
            Object.entries(mergedKeep).filter(([id]) => itemSet.has(Number(id)))
          );
          if (Object.keys(filteredKeep).length > 0) {
            mergedStorage.keep = filteredKeep;
          } else {
            delete mergedStorage.keep;
          }
          next.autoStorage = mergedStorage;
        } else {
          next.autoStorage = incoming;
        }
      } else {
        next[key] = structuredClone(value);
      }
    }
    return next;
  }

  function planProfileOperations(existingProfiles, incomingEntries, options = {}) {
    const cleanExtraNumeric = options.cleanExtraNumeric !== false;
    if (!Array.isArray(incomingEntries) || !incomingEntries.length) {
      return { ok: false, error: "沒有可套用的配置檔。" };
    }
    if (incomingEntries.length > MAX_PROFILES) {
      return { ok: false, error: `本次配置共有 ${incomingEntries.length} 份，超過遊戲上限 ${MAX_PROFILES} 份。` };
    }
    const incomingNames = incomingEntries.map((entry) => String(entry?.name || "").trim());
    if (incomingNames.some((name) => !name || name.length > 20)) {
      return { ok: false, error: "配置名稱不可為空且不可超過 20 字。" };
    }
    const incomingSet = new Set(incomingNames);
    if (incomingSet.size !== incomingNames.length) {
      return { ok: false, error: "配置檔內有重複名稱，無法套用。" };
    }

    const existingNames = [...new Set(
      (Array.isArray(existingProfiles) ? existingProfiles : [])
        .map((item) => String(item?.name || "").trim())
        .filter(Boolean)
    )];
    const isNumberedBatch = incomingNames.every((name) => NUMERIC_PROFILE_RE.test(name));
    const toDelete = cleanExtraNumeric && isNumberedBatch
      ? existingNames
          .filter((name) => NUMERIC_PROFILE_RE.test(name) && !incomingSet.has(name))
          .sort(compareProfileName)
      : [];
    const deleteSet = new Set(toDelete);
    const keptExisting = existingNames.filter((name) => !deleteSet.has(name) && !incomingSet.has(name));
    const finalCount = keptExisting.length + incomingNames.length;
    if (finalCount > MAX_PROFILES) {
      const sample = keptExisting.slice(0, 4).join("、") + (keptExisting.length > 4 ? "…" : "");
      return {
        ok: false,
        error: `配置格位不足：角色已有 ${keptExisting.length} 份其他配置（${sample}），加上本次 ${incomingNames.length} 份會超過 ${MAX_PROFILES} 份上限，請先在遊戲刪除不需要的配置。`,
        keptExisting,
        toDelete,
        finalCount,
      };
    }

    const existingSet = new Set(existingNames);
    const overwritten = incomingNames.filter((name) => existingSet.has(name));
    const created = incomingNames.filter((name) => !existingSet.has(name));
    const applyName = incomingSet.has("01") ? "01" : incomingNames[0];
    return {
      ok: true,
      toDelete,
      toSave: incomingEntries,
      overwritten,
      created,
      applyName,
      keptExisting,
      finalCount,
    };
  }

  function checkRoleWarning(pack, selectedRole, character, savedRole) {
    if (!pack || !character) return "";
    if (pack.kind === "single" && pack.detectedSingleRole && savedRole && pack.detectedSingleRole !== savedRole) {
      return `注意：此單一配置偵測為「${roleLabel(pack.detectedSingleRole)}」，與此角色記住的「${roleLabel(savedRole)}」不同，請確認是否套用。`;
    }
    if (pack.kind === "multi" && selectedRole === "output" && SUPPORT_JOBS.has(String(character.job || "").trim().toLowerCase())) {
      return "提示：目前以「帶隊」套用到輔助職業，若此角為純輔助請改選「輔助」。";
    }
    return "";
  }

  function describeRange(entries) {
    if (!Array.isArray(entries) || !entries.length) return "";
    if (entries.length === 1) return entries[0].name;
    return `${entries[0].name}～${entries[entries.length - 1].name}`;
  }

  function describePackSummary(pack) {
    if (!pack || !pack.roles) return "";
    const isOfficial = Boolean(
      pack.summary?.isOfficialRotation
      || (Array.isArray(pack.roles.output) && pack.roles.output.some((e) => e?.profile?.config?.mapRotation?.enabled === true))
      || (Array.isArray(pack.roles.single) && pack.roles.single.some((e) => e?.profile?.config?.mapRotation?.enabled === true))
    );
    const rotCount = Number(pack.summary?.rotationMapCount)
      || (isOfficial && Array.isArray(pack.summary?.sampleMaps) ? pack.summary.sampleMaps.length : 0);
    const prefix = isOfficial ? (rotCount > 0 ? `官方輪替（${rotCount} 張圖）· ` : "官方輪替 · ") : "";
    if (pack.kind === "multi") {
      const parts = ROLES
        .filter((role) => Array.isArray(pack.roles[role.id]) && pack.roles[role.id].length > 0)
        .map((role) => `${role.short} ${pack.roles[role.id].length} 份`);
      return `${prefix}${parts.join(" · ")}`;
    }
    const count = pack.roles.single?.length || 0;
    const hint = pack.detectedSingleRole ? `（偵測為${roleLabel(pack.detectedSingleRole)}）` : "";
    return `${prefix}單一模式 ${count} 份${hint}`;
  }

  const RouteApply = {
    MAX_PROFILES,
    NUMERIC_PROFILE_RE,
    ROLES,
    SECTION_KEYS,
    roleLabel,
    roleShort,
    guessRoleForJob,
    characterKey,
    unzipEntries,
    parseRoutePackage,
    parseUploadedFile,
    mergeAutoconfigOntoBase,
    planProfileOperations,
    checkRoleWarning,
    describeRange,
    describePackSummary,
  };

  root.RouteApply = RouteApply;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = RouteApply;
  }
})(globalThis);
