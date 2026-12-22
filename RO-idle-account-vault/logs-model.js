
globalThis.CombatLogs = {
  monsterAliases: new Map([
    [1364, "風靈龜"], [1594, "水靈龜"], [1600, "火焰龜"], [1601, "果樹龜"], [1602, "岩石龜"],
  ]),
  skillAliases: {
    NPC_SUMMONSLAVE: "召喚隨從",
    NPC_CALLSLAVE: "召回隨從",
    NPC_SUMMONMONSTER: "召喚魔物",
    NPC_POWERUP: "力量提升",
    NPC_AGIUP: "敏捷提升",
    NPC_SELFDESTRUCTION: "自爆",
    NPC_CRITICALSLASH: "致命攻擊",
    NPC_DARKBREATH: "黑暗吐息",
    NPC_DARKBLESSING: "黑暗祝福",
    NPC_BARRIER: "防護罩",
    NPC_REBIRTH: "重生",
    NPC_EARTHQUAKE: "地震連繫",
    NPC_PULSESTRIKE: "脈震衝撞",
    NPC_STONESKIN: "鋼筋鐵骨",
    NPC_WIDESILENCE: "廣範圍沉默",
  },
  mvpIndexTypes: new Set([
    "found", "ambush", "targetSwitch", "playerAttack", "monsterAttack", "skillHit", "monsterSkill", "mobSkill",
    "devoted", "devotionHit", "kill", "mvp", "worldMvp", "death", "stop", "mapChange", "teleport", "arrive",
  ]),
  mvpContextTypes: new Set([
    "support", "devoted", "devotionHit", "heal", "buffStart", "buffEnd", "statusStart", "statusEnd",
    "monsterJoin", "monsterLeave",
  ]),
  eventTime(row) {
    const time = row.eventAt ?? row.data?.wallMs ?? row.wallMs ?? row.receivedAt;
    return Number.isFinite(time) ? time : row.receivedAt;
  },
  dayKey(time) {
    return new Date(time).toLocaleDateString("sv-SE", {timeZone: "Asia/Taipei"});
  },
  skillName(code, labels = {}) {
    if (!code) return "技能";
    if (labels.skills?.[code]) return labels.skills[code];
    if (labels.buffs?.[code]) return labels.buffs[code];
    if (labels.statuses?.[code]) return labels.statuses[code];
    if (this.skillAliases[code]) return this.skillAliases[code];
    const [prefix, ...parts] = String(code).split("_");
    const readable = parts.join(" ") || String(code);
    return prefix === "NPC" ? `怪物技能「${readable}」` : readable;
  },
  effectName(code, labels = {}) {
    if (!code) return "狀態效果";
    if (labels.statuses?.[code]) return labels.statuses[code];
    if (labels.buffs?.[code]) return labels.buffs[code];
    if (labels.skills?.[code]) return labels.skills[code];
    if (this.skillAliases[code]) return this.skillAliases[code];
    return /^[A-Z]{2,}_[A-Z0-9_]+$/.test(String(code)) ? this.skillName(code, labels) : String(code);
  },
  monsterName(id, names = new Map(), fallback = "") {
    if (id == null) return fallback || "";
    const numId = Number(id);
    return names.get(numId) || this.monsterAliases.get(numId) || fallback || ("怪物 #" + id);
  },
  translateSkillCodes(text, labels = {}) {
    return String(text || "").replace(/\b[A-Z]{2,}_[A-Z0-9_]+\b/g, code => this.skillName(code, labels));
  },
  translateMonsterIds(text, names = new Map()) {
    return String(text || "").replace(/怪物\s*#(\d+)/g, (source, id) =>
      names.get(Number(id)) || this.monsterAliases.get(Number(id)) || source);
  },
  categories: {all: "全部", combat: "戰鬥", skill: "技能", exp: "經驗值", loot: "掉寶", system: "系統", warn: "警告"},
  category(row) {
    if (row.category && this.categories[row.category]) return row.category;
    const body = row.data?.body || {};
    const type = body.type || "";
    if (/^(exp|baseLevelUp|jobLevelUp)$/.test(type)) return "exp";
    if (/^(estimate|unpicked|steal|worldMvpNote|worldMvp|mvp|drop|pickup)$/.test(type)) return "loot";
    if (/^(pickupFail|death|weight|noPotion|searchSlow)$/.test(type)) return "warn";
    if (/skill|spell|buff|support|heal/i.test(type)) return "skill";
    if (/attack|found|ambush|kill|target|searching|luring|devot/i.test(type)) return "combat";
    const text = row.text || "";
    if (/死亡|負重|背包已滿|無法撿取|沒有可用的回復|警告/.test(text)) return "warn";
    if (/EXP|Level 提升|經驗值|技能點|屬性點/.test(text) && !/MVP/.test(text)) return "exp";
    if (/MVP|掉落|撿取|撿到|獲得物品|隊伍分配|稀有|卡片|丟棄清單|偷竊/.test(text)) return "loot";
    if (/技能|施放|詠唱|念咒|效果開始|效果結束|使用.+Lv|治癒|SP 消耗/.test(text)) return "skill";
    if (/攻擊|傷害|擊敗|鎖定目標|發現|搜尋|引怪|Miss|迴避|暴擊|衝過來/.test(text)) return "combat";
    return "system";
  },
  marker(row) {
    const body = row.data?.body;
    if (body?.type) return body.type === "mvp" || body.type === "worldMvp";
    const text = (row.text || "").replace(/^\[\d{1,2}:\d{2}:\d{2}\]\s*/, "").trim();
    return /^★?\s*MVP[！!]\s*打倒了/.test(text) ||
      /^★?\s*【MVP】你的隊伍在.+搶到了/.test(text) ||
      /^【MVP】.+被別的隊伍搶走了/.test(text);
  },
  mvpIndexRelevant(row) {
    if (this.marker(row) || this.mvpText(row)) return true;
    return this.mvpIndexTypes.has(row.data?.body?.type);
  },
  dedupeRenderedEvents(rows) {
    const rendered = new Map();
    const renderedBySequence = new Map();
    const matchKey = row => {
      const seq = row.seq ?? row.data?.seq;
      if (seq == null) return "";
      return seq + ":" + (this.marker(row) ? "mvp-result" : this.category(row));
    };
    for (const row of rows) {
      if (row.kind !== "遊戲文字") continue;
      const key = matchKey(row);
      if (key) rendered.set(key, (rendered.get(key) ?? 0) + 1);
      const seq = row.seq ?? row.data?.seq;
      if (seq != null) renderedBySequence.set(String(seq), (renderedBySequence.get(String(seq)) ?? 0) + 1);
    }
    const hidden = new Set();
    for (const row of rows) {
      if (row.kind === "遊戲文字") continue;
      const key = matchKey(row);
      const remaining = key ? rendered.get(key) ?? 0 : 0;
      if (!remaining) continue;
      hidden.add(row);
      if (remaining === 1) rendered.delete(key);
      else rendered.set(key, remaining - 1);
      const seq = row.seq ?? row.data?.seq;
      const sequenceRemaining = renderedBySequence.get(String(seq)) ?? 0;
      if (sequenceRemaining <= 1) renderedBySequence.delete(String(seq));
      else renderedBySequence.set(String(seq), sequenceRemaining - 1);
    }
    for (const row of rows) {
      if (row.kind === "遊戲文字" || hidden.has(row)) continue;
      const seq = row.seq ?? row.data?.seq;
      if (seq == null) continue;
      const remaining = renderedBySequence.get(String(seq)) ?? 0;
      if (!remaining) continue;
      hidden.add(row);
      if (remaining === 1) renderedBySequence.delete(String(seq));
      else renderedBySequence.set(String(seq), remaining - 1);
    }
    return rows.filter(row => !hidden.has(row));
  },
  mvpText(row) {
    const text = (row.text || "").replace(/^\[\d{1,2}:\d{2}:\d{2}\]\s*/, "")
      .replace(/^\[HP[^\]]*\]\s*/i, "").trim();
    const reward = text.match(/^★?\s*MVP[！!]\s*打倒了\s*([^：:！!。]+)/);
    if (reward) return {monster: reward[1].trim(), result: "取得 MVP 獎勵"};
    const won = text.match(/^★?\s*【MVP】你的隊伍在.+搶到了\s*([^：:！!。]+)/);
    if (won) return {monster: won[1].trim(), result: "隊伍獲勝"};
    const lost = text.match(/^【MVP】\s*(.+?)\s*被別的隊伍搶走了/);
    if (lost) return {monster: lost[1].trim(), result: "其他隊伍獲勝"};
    const found = text.match(/^(?:發現|鎖定目標[：:]?)\s*(.+?)(?:\s+Lv\.|[！!。]|$)/);
    if (found) return {monster: found[1].trim(), found: true};
    for (const pattern of [
      /^攻擊\s+(.+?)\s*(?:[—–─━]{1,2}|，|,)/,
      /^(?:開始詠唱|施放|使用).+?[→➜]\s*(.+?)(?:\s*[（(]|[！!。]|$)/,
      /對\s+(.+?)\s+造成\s*[\d,]+\s*點?傷害/,
      /^(?:成功擊敗|打倒了)\s*(.+?)[！!。]$/,
    ]) {
      const hit = text.match(pattern);
      if (hit) return {monster: hit[1].trim()};
    }
    return null;
  },
  indexMvpText(rows, pending) {
    const summaries = [];
    rows.sort((a, b) => this.eventTime(a) - this.eventTime(b) || (a.seq ?? 0) - (b.seq ?? 0));
    for (const row of rows) {
      const time = this.eventTime(row);
      const characterKey = row.characterKey;
      if (["death", "stop", "mapChange", "teleport", "arrive"].includes(row.data?.body?.type)) {
        for (const [key, state] of pending) if (state.characterKey === characterKey) pending.delete(key);
        continue;
      }
      const match = this.mvpText(row);
      if (!match?.monster) continue;
      const key = JSON.stringify([characterKey, match.monster]);
      const previous = pending.get(key);
      const start = previous && !match.found && time >= previous.lastAt && time - previous.lastAt <= 120000
        ? previous.startedAt : time;
      if (match.result) {
        summaries.push({id: "notice:" + row.id, characterKey, characterId: row.characterId, character: row.character,
          account: row.account, monsterName: match.monster, startedAt: start, endedAt: time, seq: row.seq,
          result: match.result, textContext: true, notice: true});
        pending.delete(key);
      } else {
        pending.set(key, {characterKey, startedAt: start, lastAt: time});
      }
      for (const [id, state] of pending) if (time - state.lastAt > 120000) pending.delete(id);
    }
    return summaries;
  },
  buildMvpIndex(records, pending = new Map()) {
    const battles = [];
    const combatTypes = new Set(["found", "ambush", "targetSwitch", "playerAttack", "monsterAttack", "skillHit", "monsterSkill", "mobSkill", "devoted", "devotionHit", "kill"]);
    records.sort((a, b) => String(a.characterId).localeCompare(String(b.characterId)) || (a.eventAt || 0) - (b.eventAt || 0) || a.seq - b.seq);
    for (const record of records) {
      if (["stop", "mapChange", "teleport", "arrive"].includes(record.type)) {
        for (const [key, battle] of pending) if ((battle.characterKey ?? battle.characterId) === (record.characterKey ?? record.characterId)) pending.delete(key);
      } else if (record.type === "death") {
        // Keep recently active MVP encounters briefly so a party kill/worldMvp shortly after player death still links the fight.
        for (const [key, battle] of pending) {
          if ((battle.characterKey ?? battle.characterId) === (record.characterKey ?? record.characterId)) {
            battle.closed = true;
            battle.diedAt = record.eventAt;
          }
        }
      }
      const result = record.type === "mvp" || record.type === "worldMvp";
      if (!result && !combatTypes.has(record.type)) continue;
      if (record.monsterId == null) continue;
      const key = (record.characterKey ?? record.characterId) + ":" + record.monsterId;
      let battle = pending.get(key);
      const differentInstance = battle?.uid != null && record.uid != null && String(battle.uid) !== String(record.uid);
      const diedTooLongAgo = Boolean(battle?.diedAt && Number.isFinite(record.eventAt) && record.eventAt - battle.diedAt > 60000);
      const timeGapTooLong = Boolean(battle?.endedAt && Number.isFinite(record.eventAt) && record.eventAt - battle.endedAt > 180000);
      const newEncounter = record.type === "found" || (battle?.closed && !result) || diedTooLongAgo || timeGapTooLong;
      if (!battle || differentInstance || newEncounter || (record.seq < battle.end && !result)) {
        battle = {
          id: key + ":" + record.seq + ":" + (record.eventAt || 0),
          characterKey: record.characterKey, characterId: record.characterId, monsterId: record.monsterId,
          uid: record.uid, character: record.character, account: record.account,
          monsterName: record.monsterName,
          start: record.seq, end: record.seq,
          startedAt: record.eventAt, endedAt: record.eventAt,
          sequences: new Set(), closed: false
        };
        pending.set(key, battle);
      }
      if (record.uid != null) battle.uid = record.uid;
      battle.sequences.add(record.seq);
      battle.end = Math.max(battle.end, record.seq);
      if (Number.isFinite(record.eventAt)) battle.endedAt = Math.max(battle.endedAt || 0, record.eventAt);
      if (record.monsterName) battle.monsterName = record.monsterName;
      if (record.type === "kill") battle.closed = true;
      if (result) {
        battle.closed = true;
        battle.result = record.type === "mvp" ? "取得 MVP 獎勵" : record.won ? "隊伍獲勝" : "其他隊伍獲勝";
        delete battle.diedAt;
        battles.push(battle);
        pending.delete(key);
      }
    }
    return battles;
  },
  describeArchivedEvent(row, names = new Map(), labels = {}, battle = {}) {
    const body = row.data?.body;
    if (!body || typeof body !== "object") return this.translateMonsterIds(this.translateSkillCodes(row.text, labels), names);
    const battleMonster = body.monsterId != null && battle.monsterId != null &&
      Number(body.monsterId) === Number(battle.monsterId) ? battle.monsterName : "";
    const monster = body.monsterName || this.monsterName(body.monsterId, names, battleMonster) || battle.monsterName || "目標";
    const skill = this.skillName(body.skill, labels) + (body.lv ? " Lv." + body.lv : "");
    const effectKey = body.status ?? body.ailment ?? body.buffId ?? body.effect ?? body.buff ?? body.skill;
    const effect = body.statusName || body.effectName || (effectKey ? this.effectName(effectKey, labels) : "狀態效果");
    const item = labels.items?.[body.itemId] || (body.itemId == null ? "道具" : "道具 #" + body.itemId);
    const number = value => Number.isFinite(value) ? value.toLocaleString("zh-TW") : "";
    const damage = number(body.damage);
    const outcome = body.result === "miss" ? "Miss"
      : body.result === "blocked" || body.result === "guard" ? "被擋下"
      : damage ? damage + " 點傷害" : "命中";
    const message = body.message || body.text || body.detail || body.reason || "";
    const target = body.targetName || body.target || "";
    const actor = [body.ally, body.sourceName, body.masterName, body.source,
      typeof body.master === "string" && body.master !== "master" ? body.master : ""].find(value => typeof value === "string" && value);
    const summoner = body.masterName || (typeof body.master === "string" && body.master !== "master" ? body.master : "");
    switch (body.type) {
      case "found": return "發現 " + monster + "。";
      case "ambush": return monster + " 主動衝過來！";
      case "targetSwitch": return `切換目標：${monster}${typeof body.ally === "string" ? "（支援 " + body.ally + "）" : ""}。`;
      case "skillCast": return `開始詠唱 ${skill} → ${monster}${Number.isFinite(body.castMs) ? "（" + body.castMs + " 毫秒）" : ""}。`;
      case "mobSkillCast": return `${monster} 開始詠唱 ${skill}${Number.isFinite(body.castMs) ? "（" + (body.castMs / 1000).toFixed(1) + " 秒）" : ""}。`;
      case "skillHit": {
        const critTag = body.result === "crit" || body.crit === true ? "暴擊 " : "";
        return `${skill} → ${monster} · ${critTag}${outcome}${body.hits > 1 ? "（" + body.hits + " 次）" : ""}。`;
      }
      case "playerAttack": {
        const critTag = body.result === "crit" || body.crit === true ? "暴擊 " : "";
        const daTag = body.doubleAttack ? "二刀連擊 " : "";
        return `${daTag}攻擊 ${monster} · ${critTag}${outcome}。`;
      }
      case "homunAttack": return `生命體攻擊 ${monster} · ${outcome}。`;
      case "skillInterrupt": return `詠唱中斷 · ${skill}。`;
      case "ailmentStart": return `異常狀態開始 · ${effect}。`;
      case "ailmentEnd": return `異常狀態解除 · ${effect}。`;
      case "useItem": {
        const parts = [body.hp > 0 ? "HP +" + number(body.hp) : "", body.sp > 0 ? "SP +" + number(body.sp) : ""].filter(Boolean);
        return `使用 ${item}${parts.length ? " · " + parts.join("／") : ""}。`;
      }
      case "monsterAttack": return `${monster} 的攻擊 · ${outcome}。`;
      case "mobSkill":
      case "monsterSkill": {
        if (body.mode === "aggressive") return `${monster} 被激怒，轉為主動攻擊！`;
        if (Array.isArray(body.summoned) && body.summoned.length) {
          const mates = body.summoned.map(id => this.monsterName(id, names)).join("、");
          return `${monster} 使用 ${skill}，召喚 ${mates}！`;
        }
        if (body.to !== undefined) {
          return `${monster} 變身為 ${this.monsterName(body.to, names)}${body.instant ? "（HP 全滿）" : ""}！`;
        }
        if (body.heal !== undefined) return `${monster} 使用 ${skill}，回復 ${number(body.heal)} HP。`;
        if (body.landProtector) return `${monster} 的 ${skill} 被地元素領域擋下。`;
        if (body.toMonster) return `反彈 ${monster} 的 ${skill} · 造成 ${damage} 點傷害。`;
        if (body.reflected) return `${monster} 的 ${skill} 反彈 · 承受 ${damage} 點傷害。`;
        if (body.spDamage !== undefined) return `${monster} 的 ${skill} 吸走 ${number(body.spDamage)} SP。`;
        if (body.result === "miss") return `${monster} 使用 ${skill} · Miss。`;
        return `${monster} 使用 ${skill}${damage ? " · " + outcome + (body.hits > 1 ? "（" + body.hits + " 段）" : "") : ""}。`;
      }
      case "buffStart": return `${effect} 效果開始${target ? "（" + target + "）" : ""}。`;
      case "buffEnd": return `${effect} ${body.dispelled ? "被解除" : "效果結束"}${target ? "（" + target + "）" : ""}。`;
      case "statusStart": return `${effect} 狀態開始${body.monsterId == null ? "" : " · " + monster}。`;
      case "statusEnd": return `${effect} 狀態結束${body.monsterId == null ? "" : " · " + monster}。`;
      case "support": return `${actor || "隊友"} 使用 ${skill} 支援${target ? " " + target : ""}。`;
      case "devoted": return `${actor || "隊友"} 保護${target ? " " + target : "隊友"}，準備代為承受傷害。`;
      case "devotionHit": return `${actor || "隊友"} 代替${target ? " " + target : "隊友"}承受 ${damage || number(body.amount) || "未知"} 點傷害。`;
      case "heal": return `${actor || "角色"} 恢復 ${number(body.amount ?? body.heal) || "未知"} HP。`;
      case "system": return message ? "系統：" + this.translateMonsterIds(this.translateSkillCodes(message, labels), names) : `系統事件${body.monsterId == null ? "" : " · " + monster}。`;
      case "monsterJoin": return `${monster} 加入戰鬥${summoner ? "（召喚者：" + summoner + "）" : ""}。`;
      case "monsterLeave": {
        if (body.reason === "suicide") return `${monster} 自行消失。`;
        if (body.reason === "selfDestruct") return `${monster} 自爆了！`;
        return `${monster} 離開戰鬥${summoner ? "（召喚者：" + summoner + "）" : ""}。`;
      }
      case "kill": return "成功擊敗 " + monster + "！";
      case "mvp": {
        const rewardId = body.mvpItem ?? body.itemId;
        const rewardItem = rewardId != null ? (labels.items?.[rewardId] || ("道具 #" + rewardId)) : "";
        return `MVP！打倒了 ${monster}${Number.isFinite(body.exp) ? " · MVP 經驗 " + number(body.exp) : ""}${rewardItem ? " · 獎勵 " + rewardItem : ""}。`;
      }
      case "worldMvp": return `${monster} · ${body.won ? "隊伍獲勝" : "其他隊伍獲勝"}。`;
      case "drop": return `${monster} 掉落 ${item} × ${body.qty ?? 1}。`;
      case "pickup": return `撿到 ${item} × ${body.qty ?? 1}。`;
      case "unpicked": return body.discard
        ? `丟棄清單：丟掉了 ${item} × ${body.qty ?? 1}。`
        : `未撿起 ${item} × ${body.qty ?? 1}。`;
      case "steal": return body.itemId != null
        ? `偷竊成功！從 ${monster} 身上偷到 ${item}。${body.discard ? `丟棄清單：丟掉了 ${item} ×1。` : ""}`
        : `嘗試偷竊 ${monster} 未成功。`;
      case "discard": return `丟棄 ${item} × ${body.qty ?? 1}。`;
      case "exp": return `獲得 Base EXP ${number(body.baseExp ?? body.exp) || 0} / Job EXP ${number(body.jobExp) || 0}。`;
      case "baseLevelUp": return `Base Level 提升至 ${body.level ?? body.lv ?? "未知"}。`;
      case "jobLevelUp": return `Job Level 提升至 ${body.level ?? body.lv ?? "未知"}。`;
      case "death": return "角色死亡。";
      default: {
        const facts = [
          message ? this.translateMonsterIds(this.translateSkillCodes(message, labels), names) : "",
          body.skill ? "技能 " + skill : "",
          effectKey && !body.skill ? "效果 " + effect : "",
          body.monsterId == null ? "" : monster,
          target ? "目標 " + target : "",
        ].filter(Boolean);
        return `戰鬥事件（${body.type || "未知類型"}）${facts.length ? " · " + [...new Set(facts)].join(" · ") : ""}。`;
      }
    }
  },
  mvpRowRole(row) {
    if (this.marker(row)) return "milestone";
    const body = row.data?.body;
    const type = body?.type || "";
    if (type) {
      if (["mvp", "worldMvp", "kill", "death", "drop", "pickup"].includes(type)) return "milestone";
      if (["playerAttack", "skillHit", "skillCast", "homunAttack"].includes(type)) return "dealt";
      if (["monsterAttack", "mobSkill", "mobSkillCast", "monsterSkill", "ambush", "monsterJoin", "monsterLeave", "ailmentStart"].includes(type)) return "boss";
      if (["support", "devoted", "devotionHit", "heal", "buffStart", "buffEnd", "statusStart", "statusEnd", "useItem", "ailmentEnd"].includes(type)) return "support";
      return "other";
    }
    const text = (row.text || "").replace(/^\[\d{1,2}:\d{2}:\d{2}\]\s*/, "");
    if (/MVP|擊敗|打倒了|掉落|撿到|撿取|角色死亡|倒下/.test(text)) return "milestone";
    if (row.tone === "taken" || /對你造成|的攻擊|開始詠唱|使用.+召喚|自爆|被激怒/.test(text)) return "boss";
    if (row.tone === "dealt" || row.tone === "critical" || /^(?:攻擊|二刀連擊)/.test(text) || /造成\s*[\d,]+\s*點?傷害/.test(text)) return "dealt";
    if (row.tone === "heal" || /效果開始|效果結束|狀態開始|狀態結束|支援|保護|代替|恢復|使用.+藥/.test(text)) return "support";
    return "other";
  },
  mvpRespawn(respawn, lastKill, now, {encountered = false, unavailable = false, noCooldown = false} = {}) {
    const start = Array.isArray(respawn) && Number.isFinite(lastKill) ? lastKill + respawn[0] * 1000 : null;
    const end = start == null ? null : start + respawn[1] * 1000;
    const label = encountered ? "目前交戰／已遇到"
      : unavailable ? "冷卻中（遊戲回報）"
      : start == null ? (noCooldown ? "已重生（遊戲未列冷卻）" : "無法估算")
      : now < start ? "冷卻中（推估）"
      : now <= end ? "可能已重生"
      : "預估區間已過";
    const state = encountered ? "fighting"
      : unavailable ? (start != null && now >= start ? "window" : "cooldown")
      : start == null ? (noCooldown ? "ready" : "unknown")
      : now < start ? "cooldown"
      : now <= end ? "window"
      : "overdue";
    let countdownText = "";
    if (!encountered && start != null) {
      if (now < start) countdownText = `約 ${this.formatDuration(start - now)} 後進入重生窗`;
      else if (now <= end) countdownText = `重生窗剩餘約 ${this.formatDuration(end - now)}`;
      else countdownText = `已超過預估區間 ${this.formatDuration(now - end)}`;
    }
    return {label, state, start, end, countdownText};
  },
  formatDuration(ms) {
    if (!Number.isFinite(ms) || ms < 0) return "0 秒";
    const totalSec = Math.round(ms / 1000);
    if (totalSec < 60) return `${totalSec} 秒`;
    const hours = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    if (hours > 0) return mins > 0 ? `${hours} 小時 ${mins} 分` : `${hours} 小時`;
    return secs > 0 ? `${mins} 分 ${secs} 秒` : `${mins} 分鐘`;
  },
  mergeLiveRowsDescending(existing, incoming, limit = 200) {
    const map = new Map();
    for (const row of existing ?? []) if (row?.id) map.set(row.id, row);
    for (const row of incoming ?? []) if (row?.id) map.set(row.id, row);
    return [...map.values()]
      .sort((a, b) => {
        const ra = Number.isFinite(a.receivedAt) ? a.receivedAt : this.eventTime(a);
        const rb = Number.isFinite(b.receivedAt) ? b.receivedAt : this.eventTime(b);
        if (rb !== ra) return rb - ra;
        const sa = a.seq ?? a.data?.seq ?? 0;
        const sb = b.seq ?? b.data?.seq ?? 0;
        if (sb !== sa) return sb - sa;
        return String(b.id).localeCompare(String(a.id));
      })
      .slice(0, limit);
  },
  summarizeMvpBattle(rows, battle = {}, names = new Map(), labels = {}, {bossOnly = true} = {}) {
    let damageDealt = 0;
    let otherDamageDealt = 0;
    let attackCount = 0;
    let critCount = 0;
    let missCount = 0;
    let damageTaken = 0;
    let maxHitTaken = 0;
    let deaths = 0;
    let heals = 0;
    let mvpExp = 0;
    const sources = new Map();
    const bossSkills = new Map();
    const drops = new Map();
    const battleMonsterId = battle.monsterId != null ? Number(battle.monsterId) : null;
    const battleMonsterName = battle.monsterName || (battleMonsterId != null ? this.monsterName(battleMonsterId, names) : "");
    const isOtherMonsterEvent = body => {
      if (body.monsterId != null && battleMonsterId != null) return Number(body.monsterId) !== battleMonsterId;
      if (typeof body.monsterName === "string" && body.monsterName && battleMonsterName) {
        return body.monsterName !== battleMonsterName;
      }
      return false;
    };
    const isOtherMonsterText = clean => {
      if (!battleMonsterName) return false;
      const m = clean.match(/(?:→|對|攻擊)\s*([^\s·，,。！!（(]+?)(?:\s*(?:造成|·|—|–|─|，|,|Miss|未命中)|$)/);
      return Boolean(m && m[1] && m[1] !== battleMonsterName && m[1] !== "你");
    };
    const addSource = (name, dmg) => {
      if (!(dmg > 0)) return;
      sources.set(name, (sources.get(name) ?? 0) + dmg);
    };
    const addBossSkill = name => {
      if (!name) return;
      bossSkills.set(name, (bossSkills.get(name) ?? 0) + 1);
    };
    const addDrop = (name, qty) => {
      if (!name) return;
      drops.set(name, (drops.get(name) ?? 0) + (qty || 1));
    };

    const deduped = this.dedupeRenderedEvents(rows ?? []);
    let firstAt = Number.isFinite(battle.startedAt) ? battle.startedAt : Infinity;
    let lastAt = Number.isFinite(battle.endedAt) ? battle.endedAt : 0;

    for (const row of deduped) {
      const t = this.eventTime(row);
      if (Number.isFinite(t)) {
        if (t < firstAt) firstAt = t;
        if (t > lastAt) lastAt = t;
      }
      const body = row.data?.body;
      if (body && typeof body === "object") {
        if (body.type === "playerAttack" || body.type === "skillHit" || body.type === "homunAttack") {
          const otherTarget = isOtherMonsterEvent(body);
          if (otherTarget && bossOnly) {
            if (Number.isFinite(body.damage) && body.damage > 0) otherDamageDealt += body.damage;
            continue;
          }
          attackCount++;
          if (body.result === "miss") missCount++;
          if (body.result === "crit" || body.crit === true) critCount++;
          if (Number.isFinite(body.damage) && body.damage > 0) {
            damageDealt += body.damage;
            const srcName = body.type === "skillHit"
              ? this.skillName(body.skill, labels)
              : body.type === "homunAttack" ? "生命體" : "普攻";
            addSource(srcName, body.damage);
          }
        } else if (body.type === "monsterAttack" || body.type === "mobSkill" || body.type === "monsterSkill") {
          const otherTarget = isOtherMonsterEvent(body);
          if (!otherTarget && (body.type === "mobSkill" || body.type === "monsterSkill") && body.skill) {
            addBossSkill(this.skillName(body.skill, labels));
          }
          if (Number.isFinite(body.damage) && body.damage > 0) {
            if (body.toMonster) {
              if (otherTarget && bossOnly) {
                otherDamageDealt += body.damage;
              } else {
                damageDealt += body.damage;
                addSource("反彈傷害", body.damage);
              }
            } else {
              damageTaken += body.damage;
              if (body.damage > maxHitTaken) maxHitTaken = body.damage;
            }
          }
        } else if (body.type === "death") {
          deaths++;
        } else if (body.type === "heal" && Number.isFinite(body.amount ?? body.heal)) {
          heals += body.amount ?? body.heal;
        } else if (body.type === "mvp") {
          if (Number.isFinite(body.exp)) mvpExp += body.exp;
          const rewardId = body.mvpItem ?? body.itemId;
          if (rewardId != null) {
            const rewardName = labels.items?.[rewardId] || `道具 #${rewardId}`;
            addDrop(rewardName, 1);
          }
        } else if (body.type === "drop" || body.type === "pickup") {
          const itemName = labels.items?.[body.itemId] || (body.itemId != null ? `道具 #${body.itemId}` : "");
          addDrop(itemName, body.qty ?? 1);
        }
        continue;
      }

      // Fallback parsing for game display text rows
      const clean = (row.text || "").replace(/^\[\d{1,2}:\d{2}:\d{2}\]\s*/, "").trim();
      const num = s => Number(String(s || "").replace(/,/g, "")) || 0;
      if (/死亡|倒下/.test(clean) && !/怪物|打倒|擊敗/.test(clean)) deaths++;
      const takenMatch = clean.match(/(?:對你造成|承受|受到)\s*([\d,]+)\s*點?傷害/);
      if (takenMatch) {
        const dmg = num(takenMatch[1]);
        damageTaken += dmg;
        if (dmg > maxHitTaken) maxHitTaken = dmg;
      } else {
        const dealtMatch = clean.match(/造成\s*([\d,]+)\s*點?傷害/);
        if (dealtMatch) {
          const dmg = num(dealtMatch[1]);
          if (bossOnly && isOtherMonsterText(clean)) {
            otherDamageDealt += dmg;
          } else {
            attackCount++;
            if (/暴擊|爆擊/.test(clean)) critCount++;
            damageDealt += dmg;
            const skillMatch = clean.match(/^(.+?)\s*(?:→|對|命中|·)/);
            const srcName = skillMatch && !/^攻擊/.test(skillMatch[1])
              ? this.translateSkillCodes(skillMatch[1].trim(), labels).replace(/\s*Lv\.?\s*\d+$/i, "")
              : "普攻";
            addSource(srcName, dmg);
          }
        } else if (/Miss|未命中/.test(clean) && !/的.+Miss/.test(clean)) {
          if (!(bossOnly && isOtherMonsterText(clean))) {
            attackCount++;
            missCount++;
          }
        }
      }
      const dropMatch = clean.match(/(?:撿到|撿取|獲得物品|掉落|MVP 獎勵)[：:\s]*([^×x×\n（(。！!]+?)(?:\s*[×x]\s*(\d+))?(?:[。！!（(]|$)/);
      if (dropMatch && !/EXP|經驗/.test(dropMatch[1])) {
        addDrop(dropMatch[1].trim(), dropMatch[2] ? Number(dropMatch[2]) : 1);
      }
    }

    const durationMs = firstAt < Infinity && lastAt >= firstAt ? lastAt - firstAt : 0;
    const durationSec = durationMs / 1000;
    const dps = durationSec >= 1 && damageDealt > 0 ? Math.round(damageDealt / durationSec) : 0;
    const topSources = [...sources.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name, dmg]) => ({name, damage: dmg, share: damageDealt > 0 ? Math.round((dmg / damageDealt) * 100) : 0}));
    const bossSkillList = [...bossSkills.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, count]) => ({name, count}));
    const dropList = [...drops.entries()].map(([name, qty]) => ({name, qty}));
    return {
      totalRows: deduped.length,
      bossOnly,
      durationMs,
      damageDealt,
      otherDamageDealt,
      dps,
      attackCount,
      critCount,
      missCount,
      damageTaken,
      maxHitTaken,
      deaths,
      heals,
      mvpExp,
      topSources,
      bossSkills: bossSkillList,
      drops: dropList,
    };
  },
  summarizeDisplayedRows(rows) {
    let kills = 0;
    let baseExp = 0;
    let jobExp = 0;
    let lootCount = 0;
    let cardCount = 0;
    let deaths = 0;
    let warnCount = 0;
    let firstAt = Infinity;
    let lastAt = 0;
    const categoryCounts = {all: 0, combat: 0, skill: 0, exp: 0, loot: 0, system: 0, warn: 0};

    for (const row of rows ?? []) {
      const t = this.eventTime(row);
      if (Number.isFinite(t)) {
        if (t < firstAt) firstAt = t;
        if (t > lastAt) lastAt = t;
      }
      const cat = this.category(row);
      categoryCounts.all++;
      if (Object.hasOwn(categoryCounts, cat)) categoryCounts[cat]++;
      if (cat === "warn") warnCount++;

      const body = row.data?.body;
      if (body && typeof body === "object") {
        if (body.type === "kill") kills++;
        if (body.type === "death") deaths++;
        if (body.type === "exp") {
          baseExp += Number(body.baseExp ?? body.exp) || 0;
          jobExp += Number(body.jobExp) || 0;
        }
        if (body.type === "pickup" || body.type === "drop") lootCount += body.qty ?? 1;
        continue;
      }
      const text = (row.text || "").replace(/^\[\d{1,2}:\d{2}:\d{2}\]\s*/, "");
      if (/^(?:成功擊敗|擊倒|打倒了)/.test(text) || /擊敗\s/.test(text)) kills++;
      if (/角色死亡|倒下/.test(text) && !/怪物|打倒|擊敗/.test(text)) deaths++;
      const bExp = text.match(/Base\s*EXP\s*\+?([\d,]+)/i);
      const jExp = text.match(/Job\s*EXP\s*\+?([\d,]+)/i);
      if (bExp) baseExp += Number(bExp[1].replace(/,/g, "")) || 0;
      if (jExp) jobExp += Number(jExp[1].replace(/,/g, "")) || 0;
      if (cat === "loot" && /(?:掉落|撿到|撿取|獲得)/.test(text)) {
        lootCount++;
        if (/卡片/.test(text) || row.tone === "card") cardCount++;
      }
    }

    const spanMs = firstAt < Infinity && lastAt > firstAt ? lastAt - firstAt : 0;
    const spanHours = spanMs / 3600000;
    const baseExpPerHour = spanMs >= 60000 && baseExp > 0 ? Math.round(baseExp / spanHours) : 0;
    const killsPerHour = spanMs >= 60000 && kills > 0 ? Math.round(kills / spanHours) : 0;
    return {
      count: categoryCounts.all,
      spanMs,
      firstAt: firstAt < Infinity ? firstAt : 0,
      lastAt,
      kills,
      killsPerHour,
      baseExp,
      jobExp,
      baseExpPerHour,
      lootCount,
      cardCount,
      deaths,
      warnCount,
      categoryCounts,
    };
  },
  directlyRelatedToMvp(row, battle) {
    if (battle.id === "notice:" + row.id) return true;
    const body = row.data?.body;
    const time = this.eventTime(row);
    const duringBattle = Number.isFinite(time) && time >= battle.startedAt && time <= (battle.endedAt ?? battle.startedAt);
    const contextType = body?.type || "";
    if (duringBattle && (this.mvpContextTypes.has(contextType) || /support|devot|buff|status|heal|guard|protect|absorb|cover|party|ally/i.test(contextType))) return true;
    if (body?.monsterId != null && battle.monsterId != null) {
      return Number(body.monsterId) === Number(battle.monsterId);
    }
    if (row.kind === "遊戲文字") {
      const match = this.mvpText(row);
      if (match && battle.monsterName) return match.monster === battle.monsterName;
      if (battle.monsterName && (row.text || "").includes(battle.monsterName)) return true;
    }
    return battle.sequences?.has(row.seq ?? row.data?.seq) === true;
  },
  battle(row, battles) {
    if (row.kind === "遊戲文字") {
      const time = this.eventTime(row);
      const context = battles.find(item => item.textContext && (item.characterKey
        ? item.characterKey === row.characterKey : item.characterId === row.characterId) &&
        time >= item.startedAt && time <= item.endedAt);
      if (context) return context;
    }
    const seq = row.seq ?? row.data?.seq;
    if (seq != null && row.characterId) {
      const battle = battles.find(item => item.characterId === row.characterId && item.sequences?.has(seq) &&
        (!item.startedAt || (this.eventTime(row) >= item.startedAt && this.eventTime(row) <= item.endedAt)));
      if (battle) return battle;
    }
    if (this.marker(row)) return {id: "notice:" + row.id, notice: true};
    return null;
  }
};
