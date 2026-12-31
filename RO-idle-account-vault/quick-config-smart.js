(function (root) {
  const RECENT_STORAGE_KEY = "ro-vault:qc-recent:v1";
  const MAX_RECENT = 10;

  const PASSIVE_SKILLS = new Set([
    "NV_BASIC",
    "SM_SWORD", "SM_TWOHAND", "SM_RECOVERY", "SM_MOVINGRECOVERY", "SM_FATALBLOW",
    "KN_SPEARMASTERY", "KN_RIDING", "KN_CAVALIERMASTERY",
    "CR_TRUST",
    "AC_OWL", "AC_VULTURE", "HT_BEASTBANE", "HT_STEELCROW",
    "AL_DP", "AL_DEMONBANE", "PR_MACEMASTERY", "HP_MEDITATIO", "HP_MANARECHARGE",
    "MG_SRECOVERY", "HW_SOULDRAIN", "SA_ADVANCEDBOOK", "SA_DRAGONOLOGY", "SA_FREECAST",
    "TF_DOUBLE", "TF_MISS", "AS_KATAR", "AS_RIGHT", "AS_LEFT", "ASC_KATAR",
    "RG_SNATCHER", "RG_TUNNELDRIVE", "RG_GANGSTER", "RG_COMPULSION", "RG_PLAGIARISM",
    "MC_INCCARRY", "MC_DISCOUNT", "MC_OVERCHARGE", "MC_PUSHCART", "MC_VENDING", "MC_IDENTIFY",
    "BS_HILTBINDING", "BS_WEAPONRESEARCH", "BS_SKINTEMPER", "BS_FINDINGORE",
    "BS_IRON", "BS_STEEL", "BS_ENCHANTEDSTONE", "BS_ORIDEOCON",
    "BS_DAGGER", "BS_SWORD", "BS_TWOHANDSWORD", "BS_AXE", "BS_MACE", "BS_KNUCKLE", "BS_SPEAR",
    "AM_AXEMASTERY", "AM_LEARNINGPOTION", "AM_BIOETHICS",
    "MO_IRONHAND", "MO_DODGE", "MO_SPIRITSRECOVERY", "MO_TRIPLEATTACK",
    "BA_MUSICALLESSON", "DC_DANCINGLESSON",
    "AS_SONICACCEL", "BS_UNFAIRLYTRICK",
    "HLIF_BRAIN", "HAMI_SKIN", "HVAN_INSTRUCT",
    "GS_CHAINACTION", "GS_SINGLEACTION", "GS_SNAKEEYE",
    "NJ_NINPOU", "NJ_TOBIDOUGU",
    "SG_DEVIL", "SG_FRIEND", "SG_KNOWLEDGE",
    "SG_MOON_ANGER", "SG_MOON_BLESS", "SG_STAR_ANGER", "SG_STAR_BLESS", "SG_SUN_ANGER", "SG_SUN_BLESS",
    "SL_KAINA", "TK_HPTIME", "TK_POWER", "TK_SPTIME",
  ]);

  const HEAL_SKILLS = new Set([
    "AL_HEAL", "PR_SANCTUARY", "AM_POTIONPITCHER", "CR_SLIMPITCHER",
    "NV_FIRSTAID", "AL_CURE", "PR_STRECOVERY", "ALL_RESURRECTION",
    "HLIF_HEAL", "HVAN_CHAOTIC", "PR_SLOWPOISON", "TF_DETOXIFY",
    "AM_RESURRECTHOMUN",
  ]);

  const ESCAPE_SKILLS = new Set([
    "AL_TELEPORT", "TF_BACKSLIDING", "TF_HIDING", "AS_CLOAKING", "ST_CHASEWALK",
    "NJ_SHADOWJUMP", "TK_HIGHJUMP",
  ]);

  const BUFF_SKILLS = new Set([
    "AL_BLESSING", "AL_INCAGI", "AL_ANGELUS", "AL_PNEUMA", "AL_RUWACH",
    "PR_MAGNIFICAT", "PR_GLORIA", "PR_KYRIE", "PR_IMPOSITIO", "PR_ASPERSIO",
    "PR_SUFFRAGIUM", "PR_BENEDICTIO", "HP_ASSUMPTIO", "HP_BASILICA",
    "AC_CONCENTRATION", "SN_SIGHT", "SN_WINDWALK", "HT_FALCON",
    "KN_TWOHANDQUICKEN", "KN_AUTOCOUNTER", "LK_AURABLADE", "LK_CONCENTRATION",
    "LK_PARRYING", "LK_BERSERK", "LK_TENSIONRELAX", "SM_ENDURE", "SM_AUTOBERSERK",
    "CR_AUTOGUARD", "CR_DEFENDER", "CR_REFLECTSHIELD", "CR_SPEARQUICKEN",
    "CR_PROVIDENCE", "CR_DEVOTION", "PA_GOSPEL",
    "BS_ADRENALINE", "BS_OVERTHRUST", "BS_WEAPONPERFECT", "BS_MAXIMIZE",
    "WS_CARTBOOST", "WS_MELTDOWN", "WS_OVERTHRUSTMAX", "MC_LOUD",
    "AS_ENCHANTPOISON", "AS_POISONREACT", "ASC_EDP",
    "MG_ENERGYCOAT", "MG_SAFETYWALL", "MG_SIGHT", "HW_MAGICPOWER",
    "PF_DOUBLECASTING", "PF_MEMORIZE", "PF_HPCONVERSION", "PF_FOGWALL",
    "SA_AUTOSPELL", "SA_FLAMELAUNCHER", "SA_FROSTWEAPON", "SA_LIGHTNINGLOADER",
    "SA_SEISMICWEAPON", "SA_DELUGE", "SA_VOLCANO", "SA_VIOLENTGALE", "SA_LANDPROTECTOR",
    "MO_CALLSPIRITS", "MO_EXPLOSIONSPIRITS", "MO_STEELBODY", "CH_SOULCOLLECT",
    "AM_CP_WEAPON", "AM_CP_SHIELD", "AM_CP_ARMOR", "AM_CP_HELM", "CR_FULLPROTECTION",
    "AM_CALLHOMUN", "ST_PRESERVE", "ST_REJECTSWORD",
    "BA_WHISTLE", "BA_ASSASSINCROSS", "BA_POEMBRAGI", "BA_APPLEIDUN", "BA_DISSONANCE",
    "DC_HUMMING", "DC_DONTFORGETME", "DC_FORTUNEKISS", "DC_SERVICEFORYOU", "DC_UGLYDANCE",
    "BD_DRUMBATTLEFIELD", "BD_RINGNIBELUNGEN", "BD_SIEGFRIED", "BD_INTOABYSS",
    "BD_RICHMANKIM", "BD_ROKISWEIL", "BD_LULLABY", "BD_ETERNALCHAOS",
    "BD_ADAPTATION", "BD_ENCORE",
    "CG_MOONLIT", "CG_MARIONETTE", "CG_HERMODE", "CG_LONGINGFREEDOM",
    "HLIF_AVOID", "HAMI_DEFENCE", "HFLI_FLEET", "HFLI_SPEED",
    "KN_ONEHAND", "BS_ADRENALINE2", "AM_BERSERKPITCHER",
    "GS_ADJUSTMENT", "GS_GATLINGFEVER", "GS_GLITTERING", "GS_INCREASING", "GS_MADNESSCANCEL",
    "NJ_BUNSINJYUTSU", "NJ_NEN", "NJ_UTSUSEMI",
    "SG_FUSION", "SG_MOON_COMFORT", "SG_MOON_WARM", "SG_STAR_COMFORT", "SG_STAR_WARM", "SG_SUN_COMFORT", "SG_SUN_WARM",
    "TK_DODGE", "TK_READYCOUNTER", "TK_READYDOWN", "TK_READYSTORM", "TK_READYTURN", "TK_RUN", "TK_SEVENWIND",
    "SL_KAAHI", "SL_KAITE", "SL_KAIZEL", "SL_KAUPE",
    "SL_ALCHEMIST", "SL_ASSASIN", "SL_BARDDANCER", "SL_BLACKSMITH", "SL_CRUSADER", "SL_HIGH",
    "SL_HUNTER", "SL_KNIGHT", "SL_MONK", "SL_PRIEST", "SL_ROGUE", "SL_SAGE",
    "SL_SOULLINKER", "SL_STAR", "SL_SUPERNOVICE", "SL_WIZARD",
  ]);

  const USE_LABELS = {
    attack: "攻擊",
    buff: "輔助",
    heal: "回復",
    escape: "逃生",
  };

  // Skill type classification (functional categories, zero hardcoded copyrighted class names)
  const SKILL_CATEGORIES = [
    { id: "solo_song", label: "獨奏歌曲", short: "獨奏", keywords: ["獨奏", "獨奏歌曲", "歌曲", "演奏", "舞蹈"] },
    { id: "ensemble_song", label: "合奏歌曲", short: "合奏", keywords: ["合奏", "合奏歌曲", "歌曲", "演奏"] },
    { id: "field", label: "領域／障壁", short: "領域", keywords: ["領域", "元素領域", "智者領域", "地領", "障壁"] },
    { id: "endow", label: "屬性附加", short: "附加", keywords: ["附加", "屬性附加", "附魔", "塗毒", "撒水"] },
    { id: "heal", label: "回復／復活", short: "回復", keywords: ["回復", "補血", "復活", "解狀態"] },
    { id: "party_buff", label: "隊伍輔助", short: "隊輔", keywords: ["隊輔", "隊伍輔助", "輔助", "buff", "保護"] },
    { id: "self_buff", label: "自身增益", short: "增益", keywords: ["增益", "自身增益", "輔助", "buff"] },
    { id: "trap", label: "陷阱", short: "陷阱", keywords: ["陷阱"] },
    { id: "debuff", label: "控場／異常", short: "控場", keywords: ["控場", "異常", "卸除", "驅散", "狀態"] },
    { id: "aoe_attack", label: "範圍攻擊", short: "範攻", keywords: ["範圍", "範圍攻擊", "群攻", "aoe", "攻擊"] },
    { id: "attack", label: "單體攻擊", short: "單攻", keywords: ["單體", "單體攻擊", "攻擊"] },
    { id: "escape", label: "位移／逃生", short: "逃生", keywords: ["位移", "逃生", "隱匿", "瞬移"] },
    { id: "utility", label: "製作／其他", short: "其他", keywords: ["製作", "其他", "功能"] },
    { id: "passive", label: "被動", short: "被動", keywords: ["被動"] },
  ];

  const SKILL_CATEGORY_BY_ID = new Map(SKILL_CATEGORIES.map((c, idx) => [c.id, { ...c, order: idx }]));

  const SOLO_SONG_SKILLS = new Set([
    "BA_WHISTLE", "BA_ASSASSINCROSS", "BA_POEMBRAGI", "BA_APPLEIDUN", "BA_DISSONANCE",
    "DC_HUMMING", "DC_DONTFORGETME", "DC_FORTUNEKISS", "DC_SERVICEFORYOU", "DC_UGLYDANCE",
    "BD_ADAPTATION", "BD_ENCORE",
  ]);

  const ENSEMBLE_SONG_SKILLS = new Set([
    "BD_DRUMBATTLEFIELD", "BD_RINGNIBELUNGEN", "BD_SIEGFRIED", "BD_INTOABYSS",
    "BD_RICHMANKIM", "BD_ROKISWEIL", "BD_LULLABY", "BD_ETERNALCHAOS",
    "CG_MOONLIT", "CG_HERMODE",
  ]);

  const FIELD_SKILLS = new Set([
    "SA_VOLCANO", "SA_DELUGE", "SA_VIOLENTGALE", "SA_LANDPROTECTOR", "PF_FOGWALL",
    "AL_PNEUMA", "MG_SAFETYWALL", "HP_BASILICA", "WZ_QUAGMIRE", "HW_GANBANTEIN", "HW_GRAVITATION",
  ]);

  const ENDOW_SKILLS = new Set([
    "SA_FLAMELAUNCHER", "SA_FROSTWEAPON", "SA_LIGHTNINGLOADER", "SA_SEISMICWEAPON",
    "SA_ELEMENTFIRE", "SA_ELEMENTWATER", "SA_ELEMENTWIND", "SA_ELEMENTGROUND",
    "PR_ASPERSIO", "PR_BENEDICTIO", "AS_ENCHANTPOISON", "ASC_EDP", "TK_SEVENWIND",
  ]);

  const HEAL_CATEGORY_SKILLS = new Set([
    ...HEAL_SKILLS,
    "PR_REDEMPTIO", "LK_TENSIONRELAX", "PF_HPCONVERSION", "PF_SOULCHANGE", "MO_ABSORBSPIRITS",
  ]);

  const PARTY_BUFF_SKILLS = new Set([
    "AL_BLESSING", "AL_INCAGI", "AL_ANGELUS", "PR_MAGNIFICAT", "PR_GLORIA", "PR_KYRIE",
    "PR_IMPOSITIO", "PR_SUFFRAGIUM", "HP_ASSUMPTIO", "SN_WINDWALK",
    "BS_ADRENALINE", "BS_OVERTHRUST", "BS_WEAPONPERFECT",
    "CR_PROVIDENCE", "CR_DEVOTION", "PA_GOSPEL",
    "AM_CP_WEAPON", "AM_CP_SHIELD", "AM_CP_ARMOR", "AM_CP_HELM", "CR_FULLPROTECTION",
    "CG_MARIONETTE", "MO_KITRANSLATION", "BS_ADRENALINE2", "AM_BERSERKPITCHER",
    "SL_KAAHI", "SL_KAITE", "SL_KAIZEL", "SL_KAUPE",
    "SL_ALCHEMIST", "SL_ASSASIN", "SL_BARDDANCER", "SL_BLACKSMITH", "SL_CRUSADER", "SL_HIGH",
    "SL_HUNTER", "SL_KNIGHT", "SL_MONK", "SL_PRIEST", "SL_ROGUE", "SL_SAGE",
    "SL_SOULLINKER", "SL_STAR", "SL_SUPERNOVICE", "SL_WIZARD",
  ]);

  const SELF_BUFF_SKILLS = new Set([
    "AC_CONCENTRATION", "SN_SIGHT", "HT_FALCON",
    "KN_TWOHANDQUICKEN", "KN_ONEHAND", "KN_AUTOCOUNTER", "LK_AURABLADE", "LK_CONCENTRATION",
    "LK_PARRYING", "LK_BERSERK", "SM_ENDURE", "SM_AUTOBERSERK",
    "CR_AUTOGUARD", "CR_DEFENDER", "CR_REFLECTSHIELD", "CR_SPEARQUICKEN", "CR_SHRINK",
    "BS_MAXIMIZE", "WS_CARTBOOST", "WS_MELTDOWN", "WS_OVERTHRUSTMAX", "MC_LOUD",
    "AS_POISONREACT", "MG_ENERGYCOAT", "MG_SIGHT", "AL_RUWACH", "HW_MAGICPOWER",
    "PF_DOUBLECASTING", "PF_MEMORIZE", "SA_AUTOSPELL", "SA_MAGICROD", "SA_CASTCANCEL",
    "MO_CALLSPIRITS", "MO_EXPLOSIONSPIRITS", "MO_STEELBODY", "MO_BLADESTOP", "CH_SOULCOLLECT",
    "ST_PRESERVE", "ST_REJECTSWORD", "PA_SACRIFICE", "AM_CALLHOMUN", "AM_REST",
    "HLIF_AVOID", "HAMI_DEFENCE", "HFLI_FLEET", "HFLI_SPEED",
    "CG_LONGINGFREEDOM",
    "GS_ADJUSTMENT", "GS_GATLINGFEVER", "GS_GLITTERING", "GS_INCREASING", "GS_MADNESSCANCEL",
    "NJ_BUNSINJYUTSU", "NJ_NEN", "NJ_UTSUSEMI",
    "SG_FUSION", "SG_MOON_COMFORT", "SG_MOON_WARM", "SG_STAR_COMFORT", "SG_STAR_WARM", "SG_SUN_COMFORT", "SG_SUN_WARM",
    "TK_DODGE", "TK_READYCOUNTER", "TK_READYDOWN", "TK_READYSTORM", "TK_READYTURN", "TK_RUN",
  ]);

  const TRAP_SKILLS = new Set([
    "HT_ANKLESNARE", "HT_BLASTMINE", "HT_CLAYMORETRAP", "HT_FLASHER", "HT_FREEZINGTRAP",
    "HT_LANDMINE", "HT_SANDMAN", "HT_SHOCKWAVE", "HT_SKIDTRAP", "HT_TALKIEBOX",
  ]);

  const DEBUFF_SKILLS = new Set([
    "SM_PROVOKE", "AL_DECAGI", "AL_CRUCIS", "PR_LEXAETERNA", "PR_LEXDIVINA",
    "SA_DISPELL", "SA_SPELLBREAKER", "PF_SOULBURN", "PF_MINDBREAKER", "PF_SPIDERWEB",
    "MG_FROSTDIVER", "MG_STONECURSE", "WZ_FROSTNOVA", "BS_HAMMERFALL",
    "BA_FROSTJOKER", "BA_PANGVOICE", "DC_SCREAM", "DC_WINKCHARM", "CG_TAROTCARD",
    "RG_STRIPWEAPON", "RG_STRIPSHIELD", "RG_STRIPARMOR", "RG_STRIPHELM", "ST_FULLSTRIP",
    "RG_CLOSECONFINE", "RG_INTIMIDATE", "TF_POISON", "TF_SPRINKLESAND", "AS_VENOMDUST",
    "GS_CRACKER", "GS_DISARM", "NJ_SUITON", "SL_SKA", "SL_SKE", "SL_SWOO",
  ]);

  const AOE_ATTACK_SKILLS = new Set([
    "AC_SHOWER", "AC_CHARGEARROW", "SN_SHARPSHOOTING", "HT_BLITZBEAT",
    "KN_BOWLINGBASH", "KN_BRANDISHSPEAR", "KN_SPEARSTAB", "SM_MAGNUM",
    "MC_CARTREVOLUTION", "CR_GRANDCROSS", "AS_GRIMTOOTH", "ASC_METEORASSAULT", "RG_RAID",
    "MO_BALKYOUNG", "MO_COMBOFINISH", "AM_DEMONSTRATION",
    "MG_FIREBALL", "MG_NAPALMBEAT", "MG_FIREWALL", "MG_THUNDERSTORM",
    "WZ_HEAVENDRIVE", "WZ_METEOR", "WZ_STORMGUST", "WZ_VERMILION", "WZ_SIGHTRASHER", "WZ_FIREPILLAR",
    "HW_NAPALMVULCAN", "PR_MAGNUS",
    "GS_DESPERADO", "GS_DUST", "GS_SPREADATTACK", "GS_GROUNDDRIFT",
    "NJ_BAKUENRYU", "NJ_HUUMA", "NJ_HYOUSYOURAKU", "NJ_KAENSIN", "NJ_KAMAITACHI", "NJ_RAIGEKISAI", "NJ_TATAMIGAESHI",
    "TK_STORMKICK",
  ]);

  const ESCAPE_CATEGORY_SKILLS = new Set([
    ...ESCAPE_SKILLS,
    "MO_BODYRELOCATION", "AL_WARP",
  ]);

  const UTILITY_SKILLS = new Set([
    "TF_STEAL", "RG_STEALCOIN", "WZ_ESTIMATION", "HT_DETECTING", "HT_REMOVETRAP", "HT_SPRINGTRAP",
    "AC_MAKINGARROW", "AL_HOLYWATER", "AM_PHARMACY", "AM_CANNIBALIZE", "AM_SPHEREMINE",
    "CR_CULTIVATION", "ASC_CDP", "SA_CREATECON", "SA_ABRACADABRA",
    "BS_REPAIRWEAPON", "WS_WEAPONREFINE", "MC_IDENTIFY", "MC_CHANGECART", "MC_VENDING",
    "ALL_BUYING_STORE", "TF_PICKSTONE", "RG_CLEANER", "RG_GRAFFITI", "RG_FLAGGRAFFITI", "WZ_ICEWALL",
    "AM_TWILIGHT1", "AM_TWILIGHT2", "AM_TWILIGHT3", "BS_GREED", "MC_CARTDECORATE",
    "SG_FEEL", "SG_HATE", "TK_MISSION",
  ]);

  function classifySkillCategory(skillId) {
    const id = String(skillId || "");
    let catId = "attack";
    if (PASSIVE_SKILLS.has(id)) catId = "passive";
    else if (SOLO_SONG_SKILLS.has(id)) catId = "solo_song";
    else if (ENSEMBLE_SONG_SKILLS.has(id)) catId = "ensemble_song";
    else if (FIELD_SKILLS.has(id)) catId = "field";
    else if (ENDOW_SKILLS.has(id)) catId = "endow";
    else if (HEAL_CATEGORY_SKILLS.has(id)) catId = "heal";
    else if (PARTY_BUFF_SKILLS.has(id)) catId = "party_buff";
    else if (SELF_BUFF_SKILLS.has(id)) catId = "self_buff";
    else if (TRAP_SKILLS.has(id)) catId = "trap";
    else if (DEBUFF_SKILLS.has(id)) catId = "debuff";
    else if (ESCAPE_CATEGORY_SKILLS.has(id)) catId = "escape";
    else if (AOE_ATTACK_SKILLS.has(id)) catId = "aoe_attack";
    else if (UTILITY_SKILLS.has(id)) catId = "utility";
    else if (BUFF_SKILLS.has(id)) catId = "self_buff";
    return SKILL_CATEGORY_BY_ID.get(catId) || SKILL_CATEGORY_BY_ID.get("attack");
  }

  function groupSkillRulesByCategory(skills = []) {
    const groups = new Map();
    (Array.isArray(skills) ? skills : []).forEach((sk, idx) => {
      const cat = classifySkillCategory(sk?.skill);
      if (!groups.has(cat.id)) {
        groups.set(cat.id, { category: cat, items: [] });
      }
      groups.get(cat.id).items.push({ rule: sk, index: idx });
    });
    return [...groups.values()].sort((a, b) => a.category.order - b.category.order);
  }

  const ARCHER_JOBS = /archer|hunter|sniper|bard|clown|dancer|gypsy|gunslinger/i;
  const CASTER_JOBS = /acolyte|priest|high_priest|mage|wizard|high_wizard|sage|professor|alchemist|creator|soul_linker/i;
  const ASSASSIN_JOBS = /thief|assassin|assassin_cross|rogue|stalker|ninja/i;

  function isPassiveSkill(skillId) {
    return PASSIVE_SKILLS.has(String(skillId || ""));
  }

  function inferSkillUse(skillId) {
    const id = String(skillId || "");
    if (HEAL_SKILLS.has(id)) return { use: "heal", percent: 65 };
    if (ESCAPE_SKILLS.has(id)) return { use: "escape", percent: 25 };
    if (BUFF_SKILLS.has(id)) return { use: "buff", percent: 0 };
    return { use: "attack", percent: 10 };
  }

  function classifyEquipSlot(itemId, cat) {
    const id = Number(itemId);
    if (cat === "ammo" || (id >= 1750 && id <= 1799) || (id >= 13200 && id <= 13299)) return "ammo";
    if (id >= 2100 && id <= 2199) return "shield";
    if ((id >= 1100 && id <= 2099) || (id >= 13000 && id <= 13499) || (id >= 16000 && id <= 16099) || (id >= 18100 && id <= 18199)) return "weapon";
    if (cat === "equipment" || (id >= 2200 && id <= 2999) || (id >= 5000 && id <= 5999)) return "armor";
    return "other";
  }

  function scoreTextMatch(query, primaryText, secondaryTexts = []) {
    const q = String(query || "").trim().toLowerCase();
    if (!q) return 1;
    const tokens = q.split(/\s+/).filter(Boolean);
    const allTexts = [String(primaryText || "").toLowerCase(), ...secondaryTexts.map((t) => String(t || "").toLowerCase())];
    const combined = allTexts.join(" ");

    let total = 0;
    for (const tok of tokens) {
      let best = 0;
      for (let i = 0; i < allTexts.length; i += 1) {
        const txt = allTexts[i];
        if (!txt) continue;
        const weight = i === 0 ? 1.0 : 0.72;
        if (txt === tok) {
          best = Math.max(best, 100 * weight);
        } else if (txt.startsWith(tok)) {
          best = Math.max(best, 80 * weight);
        } else if (txt.includes(tok)) {
          best = Math.max(best, 60 * weight);
        } else if (tok.length >= 2) {
          // Fuzzy subsequence check (e.g. "knt2" -> "gl_knt02")
          let ti = 0;
          for (let ci = 0; ci < txt.length && ti < tok.length; ci += 1) {
            if (txt[ci] === tok[ti]) ti += 1;
          }
          if (ti === tok.length) best = Math.max(best, 35 * weight);
        }
      }
      if (best === 0) {
        // Fallback combined subsequence check across primary + secondary
        if (tok.length >= 2) {
          let ti = 0;
          for (let ci = 0; ci < combined.length && ti < tok.length; ci += 1) {
            if (combined[ci] === tok[ti]) ti += 1;
          }
          if (ti === tok.length) best = 20;
        }
      }
      if (best === 0) return 0;
      total += best;
    }
    return total;
  }

  function loadRecent(bucket) {
    try {
      const raw = root.localStorage?.getItem(RECENT_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      const list = parsed && Array.isArray(parsed[bucket]) ? parsed[bucket] : [];
      return list.slice(0, MAX_RECENT);
    } catch {
      return [];
    }
  }

  function recordRecent(bucket, id) {
    if (id === undefined || id === null || id === "") return;
    try {
      const raw = root.localStorage?.getItem(RECENT_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      const prev = Array.isArray(parsed[bucket]) ? parsed[bucket] : [];
      const key = String(id);
      const next = [key, ...prev.filter((x) => String(x) !== key)].slice(0, MAX_RECENT);
      parsed[bucket] = next;
      root.localStorage?.setItem(RECENT_STORAGE_KEY, JSON.stringify(parsed));
    } catch {
      // Ignore storage failures in sandboxed contexts
    }
  }

  // abbey03 spawns 1873, which transforms into MVP 1874. Keep the actual spawn ID.
  const flyKingAliases = ["蒼蠅王", "詛咒蠅王", "Beelzebub"];
  function isFlyKing(id) {
    return Number(id) === 1873 || Number(id) === 1874;
  }

  function mapHasKind(mp, kind) {
    return Array.isArray(mp?.monsters) && mp.monsters.some((m) => m && m.kind === kind);
  }

  function buildMapOptions({ catalogs, snapshot, draft, recentIds = [], worldSwitches = null, includeClosed = false }) {
    const maps = Array.isArray(catalogs?.maps) ? catalogs.maps : [];
    const curMapId = snapshot?.currentMap || "";
    const lockMapId = draft?.lockMap || "";
    const lockMapObj = catalogs?.mapById?.get(lockMapId);
    const lockRegion = lockMapObj?.region || "";
    const model = root.QuickConfigModel || null;
    const activeSwitches = worldSwitches || catalogs?.worldSwitches || null;
    const checkOpen = (mapId) => (!activeSwitches || !model?.isMapOpenInWorld ? true : model.isMapOpenInWorld(mapId, activeSwitches));

    const rotSet = new Set((draft?.mapRotation?.maps || []).map((s) => s.mapId).filter(Boolean));
    const profSet = new Set();
    for (const p of (snapshot?.profiles || [])) {
      if (p?.config?.lockMap) profSet.add(p.config.lockMap);
      for (const s of (p?.config?.mapRotation?.maps || [])) {
        if (s?.mapId) profSet.add(s.mapId);
      }
    }
    const recentOrder = new Map(recentIds.map((id, i) => [String(id), MAX_RECENT - i]));

    const options = [];
    for (const m of maps) {
      const isOpen = checkOpen(m.id);
      const isReferenced = m.id === curMapId || m.id === lockMapId || rotSet.has(m.id);
      if (!isOpen && !includeClosed && !isReferenced) continue;

      const flyKing = (m.monsters || []).some(x => isFlyKing(x.id));
      const hasMvp = flyKing || mapHasKind(m, "mvp");
      const hasBoss = mapHasKind(m, "boss");
      const mvpNames = (m.monsters || []).filter(x => !isFlyKing(x.id) && (x.kind === "mvp" || x.kind === "boss")).map(x => x.name);
      if (flyKing) mvpNames.unshift("詛咒蠅王（蒼蠅王）");
      const allMonNames = (m.monsters || []).map((x) => x.name);

      let score = 0;
      let reason = "";
      if (m.id === curMapId) { score += 120; reason = "目前所在"; }
      if (m.id === lockMapId) { score += 110; reason = reason || "目前掛機"; }
      if (rotSet.has(m.id)) { score += 95; reason = reason || "輪替站點"; }
      if (profSet.has(m.id) && isOpen) { score += 80; reason = reason || "配置檔"; }
      if (recentOrder.has(m.id) && isOpen) { score += 60 + recentOrder.get(m.id); reason = reason || "最近常用"; }
      if (lockRegion && m.region === lockRegion && m.id !== lockMapId && isOpen) {
        score += hasMvp ? 55 : hasBoss ? 45 : 35;
        reason = reason || "同區鄰圖";
      }
      if (hasMvp) score += 12;
      else if (hasBoss) score += 6;
      if (!isOpen) {
        score -= 500;
        reason = "目前未開放";
      }

      const stageNum = model?.getMapStage ? model.getMapStage(m.id) : null;
      const badge = !isOpen ? "未開放" : hasMvp ? "MVP" : hasBoss ? "Boss" : "";
      const subParts = [m.id];
      if (!isOpen && stageNum) subParts.push(`階段${stageNum}未開放`);
      if (m.region) subParts.push(m.region);
      if (mvpNames.length) subParts.push(mvpNames.slice(0, 2).join("、"));

      options.push({
        value: m.id,
        label: m.name,
        subtitle: subParts.join(" · "),
        badge,
        reason,
        isOpen,
        recommended: isOpen && score >= 35,
        recScore: score,
        tags: [hasMvp ? "mvp" : "", hasBoss ? "boss" : "", isOpen && score >= 35 ? "rec" : "", isOpen ? "open" : "closed"].filter(Boolean),
        searchFields: [m.id, m.region || "", ...allMonNames, ...(flyKing ? flyKingAliases : [])],
      });
    }

    // Guarantee at least top open MVP maps appear in recommended even for brand-new accounts
    const recCount = options.filter((o) => o.recommended).length;
    if (recCount < 6) {
      const popularIds = ["gl_knt02", "gl_cas02", "mag_dun02", "tur_dun04", "prt_maze03", "gef_dun02", "pay_dun04", "moc_pryd06", "in_sphinx5"];
      for (const pid of popularIds) {
        const hit = options.find((o) => o.value === pid && o.isOpen !== false);
        if (hit && !hit.recommended) {
          hit.recommended = true;
          hit.recScore = 25;
          hit.reason = hit.reason || "熱門推薦";
          hit.tags.push("rec");
        }
      }
    }

    options.sort((a, b) => (b.recScore - a.recScore) || a.label.localeCompare(b.label, "zh-Hant"));
    return options;
  }

  function buildSkillOptions({ catalogs, snapshot, draft, recentIds = [] }) {
    const learned = snapshot?.learnedSkills || {};
    const existingSet = new Set((draft?.skills || []).map((s) => s.skill));
    const recentOrder = new Map(recentIds.map((id, i) => [String(id), MAX_RECENT - i]));
    const skillsObj = catalogs?.skills || {};

    const allIds = new Set([...Object.keys(learned), ...Object.keys(skillsObj)]);
    const options = [];
    for (const id of allIds) {
      const name = skillsObj[id] || id;
      const lv = Number(learned[id]) || 0;
      const passive = isPassiveSkill(id);
      const inferred = inferSkillUse(id);
      const cat = classifySkillCategory(id);
      const alreadyAdded = existingSet.has(id);

      let score = 0;
      let reason = "";
      if (lv > 0 && !passive && !alreadyAdded) {
        score = 120 + lv;
        reason = `已學 Lv.${lv}`;
      } else if (lv > 0 && !passive && alreadyAdded) {
        score = 80 + lv;
        reason = `已學 Lv.${lv} · 已設`;
      } else if (lv > 0 && passive) {
        score = 20;
        reason = `被動 Lv.${lv}`;
      } else if (recentOrder.has(id)) {
        score = 50 + recentOrder.get(id);
        reason = "最近常用";
      }

      options.push({
        value: id,
        label: name,
        subtitle: `${id}${lv > 0 ? ` · 最高 Lv.${lv}` : ""}`,
        badge: passive ? "被動" : cat.short,
        reason,
        recommended: score >= 50,
        recScore: score,
        inferredUse: inferred.use,
        inferredPercent: inferred.percent,
        category: cat.id,
        categoryLabel: cat.label,
        groupId: cat.id,
        groupLabel: cat.label,
        groupOrder: cat.order,
        maxLv: lv || 10,
        tags: [
          lv > 0 && !passive ? "learned" : "",
          score >= 50 ? "rec" : "",
          passive ? "passive" : inferred.use,
          `cat:${cat.id}`,
        ].filter(Boolean),
        searchFields: [id, USE_LABELS[inferred.use] || "", cat.label, cat.short, ...(cat.keywords || [])],
      });
    }

    options.sort((a, b) => (b.recScore - a.recScore) || (a.groupOrder - b.groupOrder) || a.label.localeCompare(b.label, "zh-Hant"));
    return options;
  }

  function buildEquipOptions({ slot, inventory = [], catalogs, job = "", equipment = null, excludeUids = null }) {
    const itemById = catalogs?.itemById || new Map();
    const isDualWield = ASSASSIN_JOBS.test(String(job || ""));
    const wornSet = new Set(
      equipment && typeof equipment === "object"
        ? Object.values(equipment).map((v) => Number(v)).filter((n) => Number.isFinite(n) && n > 0)
        : []
    );
    const excludeSet = excludeUids instanceof Set ? excludeUids : null;

    const options = [
      {
        value: "",
        label: "（不更換此部位）",
        subtitle: "沿用目前裝備",
        badge: "",
        reason: "",
        recommended: false,
        recScore: -1,
        tags: ["slot", "all"],
        searchFields: ["none", "clear", "不更換"],
      },
    ];

    for (const it of inventory) {
      if (!it || it.uid == null || it.itemId == null) continue;
      if (excludeSet && excludeSet.has(Number(it.uid))) continue;
      const meta = itemById.get(Number(it.itemId));
      const name = meta ? meta.name : `#${it.itemId}`;
      const cat = meta ? meta.cat : "";
      const itemSlot = classifyEquipSlot(it.itemId, cat);

      const isDirectMatch =
        (slot === "all_equip" && (itemSlot === "weapon" || itemSlot === "shield" || itemSlot === "armor" || itemSlot === "ammo"))
        || (slot === "gear" && itemSlot === "armor")
        || itemSlot === slot;
      const isOffhandDagger = slot === "shield" && isDualWield && Number(it.itemId) >= 1200 && Number(it.itemId) <= 1249;
      const isWorn = wornSet.has(Number(it.uid));

      const refine = Number(it.refine) || 0;
      const cardCount = Array.isArray(it.cards) ? it.cards.length : 0;
      const cardNames = (Array.isArray(it.cards) ? it.cards : [])
        .map((cid) => itemById.get(Number(cid))?.name || "")
        .filter(Boolean);

      let score = 0;
      let reason = "";
      if (isDirectMatch) {
        score = 100 + (isWorn ? 25 : 0) + refine * 3 + cardCount * 8 + (slot === "ammo" ? Math.min(20, Math.floor((it.qty || 1) / 50)) : 0);
        reason = isWorn ? "穿戴中" : (slot === "ammo" ? `箭矢 ×${it.qty || 1}` : (refine > 0 || cardCount > 0 ? "精煉／插卡" : "符合部位"));
      } else if (isOffhandDagger) {
        score = 85 + (isWorn ? 25 : 0) + refine * 3 + cardCount * 8;
        reason = isWorn ? "穿戴中" : "左手短劍";
      } else if (itemSlot === "weapon" || itemSlot === "shield" || itemSlot === "armor" || itemSlot === "ammo") {
        score = isWorn ? 35 : 10;
        reason = isWorn ? "穿戴中" : "";
      }

      const refPrefix = refine > 0 ? `+${refine} ` : "";
      const cardSuffix = cardCount > 0 ? ` [${cardCount}卡]` : "";
      const qtySuffix = (it.qty || 1) > 1 ? ` ×${it.qty}` : "";

      options.push({
        value: String(it.uid),
        label: `${refPrefix}${name}${cardSuffix}${qtySuffix}`,
        subtitle: `UID #${it.uid}${cardNames.length ? ` · ${cardNames.join("、")}` : ""}`,
        badge: itemSlot === "ammo" ? "箭矢" : itemSlot === "weapon" ? "武器" : itemSlot === "shield" ? "盾" : itemSlot === "armor" ? "防具" : "",
        reason,
        recommended: score >= 80,
        recScore: score,
        tags: [isDirectMatch || isOffhandDagger ? "slot" : "", "all"].filter(Boolean),
        searchFields: [String(it.uid), String(it.itemId), ...cardNames],
      });
    }

    const head = options[0];
    const rest = options.slice(1).sort((a, b) => (b.recScore - a.recScore) || a.label.localeCompare(b.label, "zh-Hant"));
    return [head, ...rest];
  }

  function buildInventoryQtyMap(inventory = []) {
    const map = new Map();
    for (const it of inventory) {
      if (!it || it.itemId == null) continue;
      const id = Number(it.itemId);
      map.set(id, (map.get(id) || 0) + (Number(it.qty) || 1));
    }
    return map;
  }

  function recommendItemsForContext({ mode = "general", catalogs, snapshot, recentIds = [], excludeIds = [] }) {
    const invQty = buildInventoryQtyMap(snapshot?.inventory || []);
    const job = String(snapshot?.job || "");
    const exclude = new Set(excludeIds.map(Number));
    const itemById = catalogs?.itemById || new Map();

    const picks = [];
    const seen = new Set();
    const addPick = (id, reason, score) => {
      const nid = Number(id);
      if (!nid || seen.has(nid) || exclude.has(nid)) return;
      const meta = itemById.get(nid);
      if (!meta) return;
      seen.add(nid);
      const qty = invQty.get(nid) || 0;
      picks.push({
        id: nid,
        name: meta.name,
        cat: meta.cat,
        qty,
        reason: qty > 0 && !reason.includes("背包") ? `${reason} · 背包×${qty}` : reason,
        score,
      });
    };

    const addBagByCats = (cats, baseScore, label) => {
      const catSet = cats ? new Set(cats) : null;
      for (const [id, qty] of invQty.entries()) {
        const meta = itemById.get(id);
        if (!meta) continue;
        if (catSet && !catSet.has(meta.cat)) continue;
        addPick(id, `${label}×${qty}`, baseScore + Math.min(20, qty));
      }
    };

    if (mode === "hp") {
      addBagByCats(["hp", "hpsp"], 120, "背包");
      [547, 504, 546, 522, 526, 518, 579].forEach((id, i) => addPick(id, "常用補血", 80 - i));
    } else if (mode === "sp") {
      addBagByCats(["sp", "hpsp"], 120, "背包");
      [505, 578, 518, 526, 568, 514].forEach((id, i) => addPick(id, "常用補魔", 80 - i));
    } else if (mode === "buff") {
      addBagByCats(["buff"], 120, "背包");
      [645, 656, 657, 678, 662].forEach((id, i) => addPick(id, "常用攻速/增益", 80 - i));
    } else if (mode === "cure") {
      [506, 525, 526, 523].forEach((id, i) => addPick(id, invQty.has(id) ? `背包×${invQty.get(id)}` : "常用解藥", invQty.has(id) ? 120 - i : 80 - i));
    } else if (mode === "townBuy") {
      const list = [601, 602, 611, 547, 504, 656, 645, 506];
      if (ARCHER_JOBS.test(job)) list.unshift(1751, 1752, 1754, 1755, 1756, 1753);
      if (CASTER_JOBS.test(job)) list.unshift(717, 505);
      list.forEach((id, i) => addPick(id, ARCHER_JOBS.test(job) && id >= 1750 && id <= 1799 ? "職業箭矢" : "回城常買", 100 - i));
    } else if (mode === "restock") {
      const list = [601, 602, 547, 505, 656, 657, 717, 523];
      if (ARCHER_JOBS.test(job)) list.unshift(1751, 1752, 1754, 1755, 1756);
      if (ASSASSIN_JOBS.test(job)) list.unshift(678);
      if (CASTER_JOBS.test(job)) list.unshift(717, 715, 716, 523);
      list.forEach((id, i) => addPick(id, "常用補給", 100 - i));
      addBagByCats(["hp", "sp", "hpsp", "buff", "ammo", "consumable"], 70, "背包");
    } else if (mode === "store") {
      addBagByCats(["card"], 140, "背包卡片");
      addBagByCats(["equipment"], 120, "背包裝備");
      [984, 985, 756, 757, 969, 607, 608, 603, 617, 644].forEach((id, i) => addPick(id, "高價常存", 90 - i));
      addBagByCats(["material"], 75, "背包材料");
    } else if (mode === "sell") {
      const valuable = new Set([984, 985, 756, 757, 969, 714, 715, 716, 717, 607, 608, 603, 617, 644]);
      for (const [id, qty] of invQty.entries()) {
        if (valuable.has(id)) continue;
        const meta = itemById.get(id);
        if (meta && (meta.cat === "material" || meta.cat === "etc")) {
          addPick(id, `背包雜物×${qty}`, 120 + Math.min(20, qty));
        }
      }
      [909, 910, 911, 912, 914, 938, 935, 919].forEach((id, i) => addPick(id, "常見雜物", 70 - i));
    } else if (mode === "loot" || mode === "rare") {
      [984, 985, 756, 757, 969, 607, 608, 603, 617, 644, 714].forEach((id, i) => addPick(id, "高價掉落", 95 - i));
      addBagByCats(["card", "material"], 80, "背包");
    } else if (mode === "macroItem") {
      addBagByCats(["consumable", "hp", "sp", "hpsp", "buff"], 120, "背包");
      [601, 602, 547, 505, 656, 657, 506, 525, 678].forEach((id, i) => addPick(id, "常用道具", 90 - i));
    } else if (mode === "macroEquip") {
      addBagByCats(["equipment", "ammo"], 120, "背包");
    } else {
      addBagByCats(null, 90, "背包");
    }

    recentIds.forEach((rid, i) => addPick(rid, "最近常用", 85 - i));
    picks.sort((a, b) => b.score - a.score);
    return picks.slice(0, 10);
  }

  function buildMonsterOptions({ catalogs, draft, recentIds = [] }) {
    const curMap = catalogs?.mapById?.get(draft?.lockMap);
    const curMapMons = new Map((curMap?.monsters || []).map((m) => [Number(m.id), m]));
    const rotMons = new Map();
    for (const st of (draft?.mapRotation?.maps || [])) {
      const mp = catalogs?.mapById?.get(st.mapId);
      for (const m of (mp?.monsters || [])) {
        if (!rotMons.has(Number(m.id))) rotMons.set(Number(m.id), { ...m, mapName: mp.name });
      }
    }
    const recentOrder = new Map(recentIds.map((id, i) => [Number(id), MAX_RECENT - i]));

    const options = (catalogs?.monsters || []).map((m) => {
      const id = Number(m.id);
      const onCur = curMapMons.get(id);
      const onRot = rotMons.get(id);
      const kind = isFlyKing(id) ? "mvp" : onCur?.kind || onRot?.kind || "";
      let score = 0;
      let reason = "";
      if (onCur) {
        score = 120 + (kind === "mvp" ? 15 : kind === "boss" ? 10 : 0);
        reason = "目前地圖";
      } else if (onRot) {
        score = 85 + (kind === "mvp" ? 10 : kind === "boss" ? 5 : 0);
        reason = `輪替・${onRot.mapName}`;
      } else if (recentOrder.has(id)) {
        score = 55 + recentOrder.get(id);
        reason = "最近常用";
      }
      return {
        value: String(id),
        numId: id,
        label: m.name,
        subtitle: `#${id}`,
        badge: kind === "mvp" ? "MVP" : kind === "boss" ? "Boss" : "",
        reason,
        recommended: score >= 55,
        recScore: score,
        tags: [score >= 55 ? "rec" : "", kind].filter(Boolean),
        searchFields: [String(id), kind, ...(isFlyKing(id) ? flyKingAliases : [])],
      };
    });

    options.sort((a, b) => (b.recScore - a.recScore) || a.numId - b.numId);
    return options;
  }

  function recommendTeammates({ liveChars = [], vaultNames = [], selfName = "" }) {
    const self = String(selfName || "").trim();
    const out = [];
    const seen = new Set();
    const add = (name, source) => {
      const n = String(name || "").trim();
      if (!n || n === self || seen.has(n)) return;
      seen.add(n);
      out.push({ name: n, source });
    };
    liveChars.forEach((c) => add(c?.name, "同帳號"));
    vaultNames.forEach((n) => add(n, "帳號櫃"));
    return out.slice(0, 24);
  }

  function buildTeammateOptions({ liveChars = [], vaultNames = [], selfName = "", activeNames = [] }) {
    const activeSet = new Set(activeNames || []);
    const list = recommendTeammates({ liveChars, vaultNames, selfName });
    return list.map((tm, idx) => ({
      value: tm.name,
      label: tm.name,
      subtitle: tm.source,
      badge: tm.source === "同帳號" ? "同帳" : "",
      reason: activeSet.has(tm.name) ? "已加入" : (idx < 4 ? "隊友推薦" : ""),
      recommended: tm.source === "同帳號",
      recScore: tm.source === "同帳號" ? 100 - idx : 50 - idx,
      tags: [tm.source === "同帳號" ? "rec" : "", "all"].filter(Boolean),
      searchFields: [tm.name, tm.source],
    }));
  }

  function buildStatusOptions({ kind = "player", model, catalogs }) {
    const seen = new Set();
    const out = [];
    const push = (id, name, group, score) => {
      if (!id || seen.has(id)) return;
      seen.add(id);
      out.push({
        value: id,
        label: name || id,
        subtitle: `${group} · ${id}`,
        badge: group,
        reason: "",
        recommended: score >= 80,
        recScore: score,
        tags: [score >= 80 ? "rec" : "", "all"].filter(Boolean),
        searchFields: [id, group],
      });
    };
    if (kind === "mob") {
      Object.entries(model?.MOB_STATUS_LABELS || {}).forEach(([id, name]) => push(id, name, "怪物狀態", 80));
    } else {
      Object.entries(model?.AILMENT_LABELS || {}).forEach(([id, name]) => push(id, name, "異常", 85));
      Object.entries(catalogs?.skills || {}).forEach(([id, name]) => {
        if (BUFF_SKILLS.has(id)) push(id, name, "Buff", 75);
      });
    }
    out.sort((a, b) => (b.recScore - a.recScore) || a.label.localeCompare(b.label, "zh-Hant"));
    return out;
  }

  function buildMapDropOptions({ mapDrops = [], catalogs }) {
    const itemById = catalogs?.itemById || new Map();
    return mapDrops.map((tuple) => {
      const id = Number(tuple[0]);
      const rate = Number(tuple[1]) || 0;
      const isCard = Boolean(tuple[2]);
      const meta = itemById.get(id);
      const pct = rate >= 10000 ? "100%" : rate >= 100 ? `${(rate / 100).toFixed(rate % 100 === 0 ? 0 : 1)}%` : `${(rate / 100).toFixed(2)}%`;
      return {
        id,
        name: meta ? meta.name : `#${id}`,
        cat: isCard ? "card" : (meta?.cat || "etc"),
        rate,
        pct,
        isCard,
      };
    });
  }

  // ==========================================================================
  // Reusable Inline Searchable Smart Combobox UI (Fits 340–420px Side Panel)
  // ==========================================================================
  function createSmartCombobox(el, opts) {
    const {
      options = [],
      value = "",
      placeholder = "輸入名稱、代碼或關鍵字搜尋…",
      emptyLabel = "請選擇…",
      filters = null, // [{ id: "rec", label: "★ 推薦" }, { id: "all", label: "全部" }]
      defaultFilter = "all",
      maxShown = 40,
      keepOpenOnSelect = false,
      actionLabel = "", // e.g. "+ 加入" when used as quick-add picker
      repeatLabel = "",
      activeSet = null, // Set of values already added (for multi-add toggle)
      allowFreeText = false,
      disabled = false,
      compact = false,
      groupByCategory = false,
      onSelect,
    } = opts;

    const wrap = el("div", { class: `qc-combo${compact ? " is-compact" : ""}` });
    let isOpen = false;
    let query = "";
    let activeFilter = defaultFilter;
    let hiIndex = 0;
    let currentValue = String(value ?? "");

    const findOpt = (val) => options.find((o) => String(o.value) === String(val));

    const triggerLabel = el("span", { class: "qc-combo-val" });
    const triggerSub = el("span", { class: "qc-combo-sub" });
    const triggerCaret = el("span", { class: "qc-combo-caret" }, ["▾"]);

    function updateTriggerText() {
      const cur = findOpt(currentValue);
      if (actionLabel) {
        triggerLabel.textContent = emptyLabel;
        triggerSub.textContent = "";
      } else if (cur) {
        triggerLabel.textContent = cur.label;
        triggerSub.textContent = cur.badge ? `[${cur.badge}]` : "";
      } else {
        triggerLabel.textContent = currentValue || emptyLabel;
        triggerSub.textContent = "";
      }
    }

    const trigger = el("button", {
      type: "button",
      class: "qc-combo-trigger",
      disabled,
      "aria-expanded": "false",
      onClick: () => {
        if (trigger.disabled) return;
        setOpen(!isOpen);
      },
    }, [
      el("span", { class: "qc-combo-text" }, [triggerLabel, triggerSub]),
      triggerCaret,
    ]);

    const panel = el("div", { class: "qc-combo-panel", hidden: true });
    const searchInput = el("input", {
      type: "search",
      class: "qc-combo-search",
      placeholder,
      onInput: (e) => {
        query = e.target.value;
        hiIndex = 0;
        renderList();
      },
      onKeyDown: (e) => {
        const items = [...listBox.querySelectorAll(".qc-combo-opt")];
        if (e.key === "ArrowDown") {
          e.preventDefault();
          hiIndex = Math.min(items.length - 1, hiIndex + 1);
          highlight(items);
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          hiIndex = Math.max(0, hiIndex - 1);
          highlight(items);
        } else if (e.key === "Enter") {
          e.preventDefault();
          if (items[hiIndex]) items[hiIndex].click();
        } else if (e.key === "Escape") {
          e.preventDefault();
          setOpen(false);
          trigger.focus();
        }
      },
    });

    const filterBar = filters && filters.length
      ? el("div", { class: "qc-combo-filters" })
      : null;

    const listBox = el("div", { class: "qc-combo-list" });

    function highlight(items) {
      items.forEach((node, i) => {
        node.classList.toggle("is-hi", i === hiIndex);
        if (i === hiIndex) node.scrollIntoView({ block: "nearest" });
      });
    }

    function renderFilters() {
      if (!filterBar) return;
      filterBar.replaceChildren();
      filters.forEach((f) => {
        filterBar.append(el("button", {
          type: "button",
          class: `qc-combo-filter${activeFilter === f.id ? " is-active" : ""}`,
          onClick: () => {
            activeFilter = f.id;
            hiIndex = 0;
            renderFilters();
            renderList();
          },
        }, [f.label]));
      });
    }

    function getFilteredOptions() {
      const q = query.trim();
      const matched = [];
      for (const o of options) {
        if (!q && activeFilter && activeFilter !== "all") {
          if (!Array.isArray(o.tags) || !o.tags.includes(activeFilter)) continue;
        }
        const mScore = q ? scoreTextMatch(q, o.label, [o.subtitle || "", ...(o.searchFields || [])]) : 1;
        if (mScore <= 0) continue;
        matched.push({ opt: o, mScore });
      }
      if (q) {
        matched.sort((a, b) => (b.mScore - a.mScore) || ((b.opt.recScore || 0) - (a.opt.recScore || 0)));
      }
      return matched.slice(0, maxShown).map((x) => x.opt);
    }

    function renderOptionRow(o) {
      const isSelected = !actionLabel && String(o.value) === currentValue;
      const isAdded = activeSet ? activeSet.has(o.value) || activeSet.has(Number(o.value)) : false;
      const row = el("button", {
        type: "button",
        class: `qc-combo-opt${isSelected ? " is-selected" : ""}`,
        onClick: () => {
          if (!actionLabel) {
            currentValue = String(o.value);
            updateTriggerText();
          }
          if (!keepOpenOnSelect) setOpen(false);
          if (onSelect) onSelect(o.value, o);
          if (keepOpenOnSelect && !repeatLabel) renderList();
        },
      }, [
        el("span", { class: "qc-combo-opt-main" }, [
          el("span", { class: "qc-combo-opt-title" }, [
            el("span", { class: "qc-combo-opt-name" }, [o.label]),
            o.badge ? el("span", { class: `qc-combo-badge${o.badge === "MVP" ? " is-mvp" : ""}` }, [o.badge]) : null,
          ]),
          o.subtitle ? el("span", { class: "qc-combo-opt-sub" }, [o.subtitle]) : null,
        ]),
        el("span", { class: "qc-combo-opt-right" }, [
          o.reason ? el("span", { class: "qc-combo-reason" }, [o.reason]) : null,
          actionLabel
            ? el("span", { class: `qc-combo-act${isAdded && !repeatLabel ? " is-added" : ""}` }, [isAdded ? (repeatLabel || "已加入") : actionLabel])
            : (isSelected ? el("span", { class: "qc-combo-check" }, ["✓"]) : null),
        ]),
      ]);
      if (repeatLabel) row.dataset.optionValue = o.value;
      return row;
    }

    // Update only the buttons so the current query, highlighted item and scroll survive.
    if (keepOpenOnSelect && repeatLabel) {
      wrap.refreshStops = (ids, atLimit) => {
        activeSet.clear();
        ids.forEach(id => activeSet.add(id));
        trigger.disabled = atLimit;
        if (atLimit) setOpen(false);
        for (const row of listBox.querySelectorAll("[data-option-value]")) {
          row.querySelector(".qc-combo-act").textContent = activeSet.has(row.dataset.optionValue) ? repeatLabel : actionLabel;
        }
      };
    }

    function renderList() {
      listBox.replaceChildren();
      const rows = getFilteredOptions();
      const q = query.trim();
      if (allowFreeText && q && !rows.some((r) => String(r.value) === q)) {
        listBox.append(el("button", {
          type: "button",
          class: "qc-combo-opt",
          onClick: () => {
            if (!actionLabel) {
              currentValue = q;
              updateTriggerText();
            }
            if (!keepOpenOnSelect) setOpen(false);
            if (onSelect) onSelect(q, { value: q, label: q, custom: true });
          },
        }, [
          el("span", { class: "qc-combo-opt-main" }, [
            el("span", { class: "qc-combo-opt-title" }, [`直接使用「${q}」`]),
            el("span", { class: "qc-combo-opt-sub" }, ["手動輸入項目"]),
          ]),
          el("span", { class: "qc-combo-act" }, [actionLabel || "選取"]),
        ]));
      }
      if (!rows.length) {
        if (!allowFreeText || !q) {
          listBox.append(el("div", { class: "qc-combo-empty" }, ["找不到符合項目，可試試縮短關鍵字或切換「全部」"]));
        }
        return;
      }
      if (groupByCategory && !q) {
        const buckets = new Map();
        const ungrouped = [];
        rows.forEach((o) => {
          if (!o.groupLabel) {
            ungrouped.push(o);
            return;
          }
          const key = o.groupId || o.groupLabel;
          if (!buckets.has(key)) {
            buckets.set(key, {
              label: o.groupLabel,
              order: Number.isFinite(o.groupOrder) ? o.groupOrder : 999,
              items: [],
            });
          }
          buckets.get(key).items.push(o);
        });
        ungrouped.forEach((o) => listBox.append(renderOptionRow(o)));
        const sortedBuckets = [...buckets.values()].sort((a, b) => a.order - b.order);
        sortedBuckets.forEach((b) => {
          listBox.append(el("div", { class: "qc-combo-group" }, [`${b.label}（${b.items.length}）`]));
          b.items.forEach((o) => listBox.append(renderOptionRow(o)));
        });
      } else if (!q && (!activeFilter || activeFilter === "all")) {
        const recs = rows.filter((r) => r.recommended);
        const others = rows.filter((r) => !r.recommended);
        if (recs.length) {
          listBox.append(el("div", { class: "qc-combo-group" }, [`★ 智能推薦（${recs.length}）`]));
          recs.forEach((o) => listBox.append(renderOptionRow(o)));
        }
        if (others.length) {
          listBox.append(el("div", { class: "qc-combo-group" }, [recs.length ? "其他項目（可直接輸入搜尋）" : "可選項目"]));
          others.forEach((o) => listBox.append(renderOptionRow(o)));
        }
      } else {
        rows.forEach((o) => listBox.append(renderOptionRow(o)));
      }
      const domItems = [...listBox.querySelectorAll(".qc-combo-opt")];
      if (domItems.length) {
        hiIndex = Math.max(0, Math.min(hiIndex, domItems.length - 1));
        highlight(domItems);
      }
    }

    function setOpen(next) {
      isOpen = Boolean(next);
      panel.hidden = !isOpen;
      trigger.setAttribute("aria-expanded", String(isOpen));
      triggerCaret.textContent = isOpen ? "▴" : "▾";
      wrap.classList.toggle("is-open", isOpen);
      if (isOpen) {
        query = "";
        searchInput.value = "";
        hiIndex = 0;
        renderFilters();
        renderList();
        setTimeout(() => searchInput.focus(), 0);
      }
    }

    panel.append(searchInput);
    if (filterBar) panel.append(filterBar);
    panel.append(listBox);

    updateTriggerText();
    wrap.append(trigger, panel);

    // Expose programmatic value getter for compatibility
    Object.defineProperty(wrap, "value", {
      get: () => currentValue,
      set: (v) => { currentValue = String(v ?? ""); updateTriggerText(); },
    });
    return wrap;
  }

  root.QuickConfigSmart = {
    SKILL_CATEGORIES,
    isPassiveSkill,
    inferSkillUse,
    classifySkillCategory,
    groupSkillRulesByCategory,
    classifyEquipSlot,
    scoreTextMatch,
    loadRecent,
    recordRecent,
    isFlyKing,
    buildMapOptions,
    buildSkillOptions,
    buildEquipOptions,
    recommendItemsForContext,
    buildMonsterOptions,
    recommendTeammates,
    buildTeammateOptions,
    buildStatusOptions,
    buildMapDropOptions,
    createSmartCombobox,
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
