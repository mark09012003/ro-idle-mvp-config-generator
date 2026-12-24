const assert = require("node:assert/strict");

require("../logs-model.js");
const monsterLabels = {
  1159: "皮里恩",
  1364: "風靈龜",
  1594: "水靈龜",
  1605: "迷幻之王",
};

const text = (seq, category, value = "畫面文字") => ({
  id: "text-" + value,
  kind: "遊戲文字",
  seq,
  category,
  text: value,
});
const event = (id, seq, type) => ({
  id,
  kind: "事件 JSON",
  seq,
  data: {seq, body: {type}},
});

{
  const rows = [
    text(100, "combat", "畫面只捕捉到一次攻擊"),
    event("attack-1", 100, "playerAttack"),
    event("attack-2", 100, "monsterAttack"),
    event("attack-3", 100, "playerAttack"),
  ];
  const result = CombatLogs.dedupeRenderedEvents(rows);
  assert.equal(result.length, 3, "一筆畫面文字只能抵消一筆同批次原始事件");
  assert.equal(result.filter(row => row.kind === "事件 JSON").length, 2);
}

assert.equal(CombatLogs.mvpIndexRelevant(event("attack", 400, "playerAttack")), true);
assert.equal(CombatLogs.mvpIndexRelevant(event("mob-skill", 400, "mobSkill")), true);
assert.equal(CombatLogs.mvpIndexRelevant(event("buff", 400, "buffStart")), false);
assert.equal(CombatLogs.translateSkillCodes("黃金蟲 使用 NPC_SUMMONSLAVE Lv.10。", {skills: {NPC_SUMMONSLAVE: "召喚隨從"}}), "黃金蟲 使用 召喚隨從 Lv.10。");
assert.equal(CombatLogs.translateSkillCodes("使用 NPC_UNKNOWN_ATTACK"), "使用 怪物技能「UNKNOWN ATTACK」");
assert.equal(CombatLogs.translateMonsterIds("怪物 #1364 離開戰鬥。", new Map([[1364, "風靈龜"]])), "風靈龜 離開戰鬥。");
assert.equal(CombatLogs.translateMonsterIds("怪物 #9999 離開戰鬥。", new Map([[9999, "測試怪物"]])), "測試怪物 離開戰鬥。");

{
  const labels = {skills: {PR_LEXAETERNA: "天使之怒", NPC_STONESKIN: "鋼筋鐵骨"}};
  const battle = {monsterId: 1477, monsterName: "古埃及王"};
  const describe = body => CombatLogs.describeArchivedEvent({data: {body}}, new Map(), labels, battle);
  assert.equal(describe({type: "monsterAttack", monsterId: 1477, damage: 0}), "古埃及王 的攻擊 · 0 點傷害。");
  assert.equal(describe({type: "mobSkill", monsterId: 1477, skill: "NPC_STONESKIN"}), "古埃及王 使用 鋼筋鐵骨。");
  assert.equal(describe({type: "buffStart", skill: "PR_LEXAETERNA"}), "天使之怒 效果開始。");
  assert.equal(describe({type: "statusEnd", status: "stun", monsterId: 1477}), "stun 狀態結束 · 古埃及王。");
  assert.equal(describe({type: "system", message: "切換戰鬥狀態"}), "系統：切換戰鬥狀態");
  assert.equal(describe({type: "devotionHit", ally: "十字軍", target: "祭司", damage: 1234}), "十字軍 代替 祭司承受 1,234 點傷害。");
  assert.equal(describe({type: "monsterLeave", monsterId: 1477}), "古埃及王 離開戰鬥。");
}

{
  const battle = {id: "battle", monsterId: 1477, monsterName: "古埃及王", startedAt: 1000, endedAt: 2000, sequences: new Set([10])};
  assert.equal(CombatLogs.directlyRelatedToMvp({eventAt: 1500, data: {body: {type: "support"}}}, battle), true,
    "王戰期間的隊友輔助應納入明細");
  assert.equal(CombatLogs.directlyRelatedToMvp({eventAt: 1500, data: {body: {type: "devotionHit", damage: 100}}}, battle), true,
    "王戰期間的隊友代扛傷害應納入明細");
  assert.equal(CombatLogs.directlyRelatedToMvp({eventAt: 1500, data: {body: {type: "partyGuard"}}}, battle), true,
    "未來新增的隊伍防護事件也應納入明細");
  assert.equal(CombatLogs.directlyRelatedToMvp({eventAt: 1500, data: {body: {type: "drop", monsterId: 999}}}, battle), false,
    "其他怪物的掉落仍應排除");
}

{
  const rows = [
    text(200, "skill", "技能文字"),
    event("attack", 200, "playerAttack"),
    event("skill", 200, "skillHit"),
  ];
  const result = CombatLogs.dedupeRenderedEvents(rows);
  assert.deepEqual(result.map(row => row.id), ["text-技能文字", "attack"], "不同類別不能互相抵消");
}

{
  const rows = [
    text(300, "loot", "MVP！打倒了阿特羅斯"),
    event("drop", 300, "drop"),
    event("mvp", 300, "mvp"),
  ];
  const result = CombatLogs.dedupeRenderedEvents(rows);
  assert.deepEqual(result.map(row => row.id), ["text-MVP！打倒了阿特羅斯", "drop"], "MVP 結算只抵消結算事件，不應吃掉落事件");
}

{
  const rows = [
    text(500, "system", "隊友替我承受了傷害"),
    event("devotion", 500, "devotionHit"),
  ];
  const result = CombatLogs.dedupeRenderedEvents(rows);
  assert.deepEqual(result.map(row => row.id), ["text-隊友替我承受了傷害"],
    "同一則已收到的遊戲文字應優先於分類不同的事件重建文字");
}

// Live row merging fixes inverted multi-line batch ordering
{
  const existing = [{id: "old-2", receivedAt: 2000, seq: 2}, {id: "old-1", receivedAt: 1000, seq: 1}];
  const incomingOldestFirst = [
    {id: "new-3", receivedAt: 3000, seq: 3},
    {id: "new-4", receivedAt: 3000, seq: 4},
    {id: "new-5", receivedAt: 4000, seq: 5},
    {id: "old-2", receivedAt: 2000, seq: 2}, // duplicate
  ];
  const merged = CombatLogs.mergeLiveRowsDescending(existing, incomingOldestFirst, 200);
  assert.deepEqual(merged.map(r => r.id), ["new-5", "new-4", "new-3", "old-2", "old-1"],
    "即時多筆推流合併後應維持由新到舊順序且去重");
}

// MVP battle index preserves encounter when player dies shortly before party worldMvp
{
  const battles = CombatLogs.buildMvpIndex([
    {characterKey: "id:1", characterId: "1", monsterId: 1086, uid: 9, seq: 10, eventAt: 10000, type: "found", monsterName: "黃金蟲"},
    {characterKey: "id:1", characterId: "1", monsterId: 1086, uid: 9, seq: 11, eventAt: 15000, type: "playerAttack"},
    {characterKey: "id:1", characterId: "1", seq: 12, eventAt: 20000, type: "death"},
    {characterKey: "id:1", characterId: "1", monsterId: 1086, uid: 9, seq: 13, eventAt: 25000, type: "worldMvp", won: true, monsterName: "黃金蟲"},
  ]);
  assert.equal(battles.length, 1);
  assert.equal(battles[0].startedAt, 10000, "陣亡後短時間內隊伍搶王成功，應保留完整開戰時間");
  assert.equal(battles[0].endedAt, 25000);
  assert.equal(battles[0].result, "隊伍獲勝");
}

// MVP battle summary computes DPS, damage taken, deaths, top sources, and drops
{
  const labels = {skills: {AS_SONICBLOW: "音速投擲"}, items: {4128: "黃金蟲卡片"}};
  const battle = {monsterId: 1086, monsterName: "黃金蟲", startedAt: 10000, endedAt: 30000};
  const rows = [
    {id: "e1", kind: "事件 JSON", seq: 1, eventAt: 10000, data: {seq: 1, body: {type: "skillHit", skill: "AS_SONICBLOW", damage: 8000, crit: true}}},
    {id: "e2", kind: "事件 JSON", seq: 2, eventAt: 15000, data: {seq: 2, body: {type: "playerAttack", damage: 2000}}},
    {id: "e3", kind: "事件 JSON", seq: 3, eventAt: 20000, data: {seq: 3, body: {type: "monsterAttack", damage: 3500}}},
    {id: "e4", kind: "事件 JSON", seq: 4, eventAt: 25000, data: {seq: 4, body: {type: "death"}}},
    {id: "e5", kind: "事件 JSON", seq: 5, eventAt: 30000, data: {seq: 5, body: {type: "mvp", exp: 50000}}},
    {id: "e6", kind: "事件 JSON", seq: 6, eventAt: 30000, data: {seq: 6, body: {type: "drop", itemId: 4128, qty: 1}}},
  ];
  const summary = CombatLogs.summarizeMvpBattle(rows, battle, new Map(), labels);
  assert.equal(summary.durationMs, 20000);
  assert.equal(summary.damageDealt, 10000);
  assert.equal(summary.dps, 500);
  assert.equal(summary.critCount, 1);
  assert.equal(summary.damageTaken, 3500);
  assert.equal(summary.maxHitTaken, 3500);
  assert.equal(summary.deaths, 1);
  assert.equal(summary.mvpExp, 50000);
  assert.equal(summary.topSources[0].name, "音速投擲");
  assert.equal(summary.topSources[0].share, 80);
  assert.deepEqual(summary.drops, [{name: "黃金蟲卡片", qty: 1}]);
}

// Session summary computes kills, EXP/hr, loot/cards, warnings, and category counts
{
  const rows = [
    {id: "r1", kind: "遊戲文字", category: "combat", eventAt: 0, text: "成功擊敗 波利！"},
    {id: "r2", kind: "遊戲文字", category: "exp", eventAt: 60000, text: "獲得 Base EXP 12,000 / Job EXP 6,000"},
    {id: "r3", kind: "遊戲文字", category: "loot", tone: "card", eventAt: 90000, text: "撿到 波利卡片 × 1"},
    {id: "r4", kind: "遊戲文字", category: "warn", eventAt: 120000, text: "角色死亡"},
  ];
  const s = CombatLogs.summarizeDisplayedRows(rows);
  assert.equal(s.kills, 1);
  assert.equal(s.baseExp, 12000);
  assert.equal(s.jobExp, 6000);
  assert.equal(s.baseExpPerHour, 360000);
  assert.equal(s.lootCount, 1);
  assert.equal(s.cardCount, 1);
  assert.equal(s.deaths, 1);
  assert.equal(s.warnCount, 1);
}

// MVP respawn state & countdown text
{
  const now = 1000000;
  const cd = CombatLogs.mvpRespawn([600, 600], now - 300000, now);
  assert.equal(cd.state, "cooldown");
  assert.match(cd.countdownText, /5 分鐘/);
  const win = CombatLogs.mvpRespawn([600, 600], now - 900000, now);
  assert.equal(win.state, "window");
  assert.match(win.countdownText, /5 分鐘/);
}

// Complete NPC skills, statuses, buffs, items, rich MVP descriptions, and role classification
{
  const fullLabels = {
    skills: {
      NPC_HELLJUDGEMENT: "死亡天譴",
      NPC_FIREBREATH: "火焰吐息",
      NPC_DARKTHUNDER: "暗黑雷鳴",
      NPC_EARTHQUAKE: "地震連繫",
      NPC_SUMMONSLAVE: "召喚手下",
      AL_HEAL: "治癒術",
      RG_CLOSECONFINE: "緊閉牢籠",
    },
    statuses: { agiup: "加速", stun: "暈眩" },
    buffs: { nativeIncAtkRate: "聖音：ATK +100%" },
    items: { 900110: "無限天地樹果實" },
  };
  assert.equal(fullLabels.skills.NPC_HELLJUDGEMENT, "死亡天譴");
  assert.equal(fullLabels.skills.NPC_FIREBREATH, "火焰吐息");
  assert.equal(fullLabels.skills.NPC_DARKTHUNDER, "暗黑雷鳴");
  assert.equal(fullLabels.skills.RG_CLOSECONFINE, "緊閉牢籠");
  assert.equal(fullLabels.statuses.agiup, "加速");
  assert.equal(fullLabels.statuses.stun, "暈眩");
  assert.equal(fullLabels.buffs.nativeIncAtkRate, "聖音：ATK +100%");
  assert.equal(fullLabels.items[900110], "無限天地樹果實");

  const names = new Map(Object.entries(monsterLabels).map(([id, name]) => [Number(id), name]));
  const battle = {monsterId: 1159, monsterName: "皮里恩"};
  const desc = body => CombatLogs.describeArchivedEvent({data: {body}}, names, fullLabels, battle);

  assert.equal(desc({type: "mobSkillCast", monsterId: 1159, skill: "NPC_EARTHQUAKE", lv: 10, castMs: 2500}),
    "皮里恩 開始詠唱 地震連繫 Lv.10（2.5 秒）。");
  assert.equal(desc({type: "mobSkill", monsterId: 1159, skill: "NPC_SUMMONSLAVE", lv: 5, summoned: [1364, 1594]}),
    "皮里恩 使用 召喚手下 Lv.5，召喚 風靈龜、水靈龜！");
  assert.equal(desc({type: "mobSkill", monsterId: 1159, skill: "AL_HEAL", lv: 11, heal: 9999}),
    "皮里恩 使用 治癒術 Lv.11，回復 9,999 HP。");
  assert.equal(desc({type: "mobSkill", monsterId: 1159, to: 1605, instant: true}),
    "皮里恩 變身為 迷幻之王（HP 全滿）！");
  assert.equal(desc({type: "mobSkill", monsterId: 1159, skill: "NPC_HELLJUDGEMENT", landProtector: true}),
    "皮里恩 的 死亡天譴 被地元素領域擋下。");
  assert.equal(desc({type: "buffStart", buffId: "nativeIncAtkRate"}), "聖音：ATK +100% 效果開始。");
  assert.equal(desc({type: "buffEnd", buffId: "nativeIncAtkRate", dispelled: true}), "聖音：ATK +100% 被解除。");
  assert.equal(desc({type: "ailmentStart", ailment: "stun"}), "異常狀態開始 · 暈眩。");
  assert.equal(desc({type: "ailmentEnd", ailment: "stun"}), "異常狀態解除 · 暈眩。");
  assert.equal(desc({type: "monsterLeave", monsterId: 1364, reason: "selfDestruct"}), "風靈龜 自爆了！");
  assert.equal(desc({type: "mvp", monsterId: 1159, exp: 32000, mvpItem: 900110}),
    "MVP！打倒了 皮里恩 · MVP 經驗 32,000 · 獎勵 無限天地樹果實。");

  assert.equal(CombatLogs.mvpRowRole({data: {body: {type: "skillHit"}}}), "dealt");
  assert.equal(CombatLogs.mvpRowRole({data: {body: {type: "mobSkillCast"}}}), "boss");
  assert.equal(CombatLogs.mvpRowRole({data: {body: {type: "support"}}}), "support");
  assert.equal(CombatLogs.mvpRowRole({data: {body: {type: "mvp"}}}), "milestone");
  assert.equal(CombatLogs.mvpRowRole({data: {body: {type: "death"}}}), "milestone");

  // summarizeMvpBattle tracks bossSkills, MVP bonus item, and reflected damage
  const summary = CombatLogs.summarizeMvpBattle([
    {id: "b1", kind: "事件 JSON", seq: 1, eventAt: 1000, data: {seq: 1, body: {type: "mobSkill", monsterId: 1159, skill: "NPC_FIREBREATH", damage: 4200}}},
    {id: "b2", kind: "事件 JSON", seq: 2, eventAt: 2000, data: {seq: 2, body: {type: "mobSkill", monsterId: 1159, skill: "NPC_FIREBREATH", toMonster: true, damage: 1500}}},
    {id: "b3", kind: "事件 JSON", seq: 3, eventAt: 3000, data: {seq: 3, body: {type: "mvp", monsterId: 1159, exp: 10000, mvpItem: 900110}}},
  ], {monsterId: 1159, monsterName: "皮里恩", startedAt: 1000, endedAt: 3000}, names, fullLabels);
  assert.equal(summary.damageTaken, 4200);
  assert.equal(summary.damageDealt, 1500);
  assert.deepEqual(summary.bossSkills, [{name: "火焰吐息", count: 2}]);
  assert.deepEqual(summary.drops, [{name: "無限天地樹果實", qty: 1}]);

  // bossOnly excludes minion hits from boss DPS while reporting otherDamageDealt separately
  const mixedRows = [
    {id: "m1", kind: "事件 JSON", seq: 1, eventAt: 1000, data: {seq: 1, body: {type: "playerAttack", monsterId: 1159, damage: 10000}}},
    {id: "m2", kind: "事件 JSON", seq: 2, eventAt: 2000, data: {seq: 2, body: {type: "playerAttack", monsterId: 1364, damage: 4000}}},
    {id: "m3", kind: "事件 JSON", seq: 3, eventAt: 3000, data: {seq: 3, body: {type: "mvp", monsterId: 1159, exp: 5000}}},
  ];
  const bossOnlySummary = CombatLogs.summarizeMvpBattle(mixedRows, {monsterId: 1159, monsterName: "皮里恩", startedAt: 1000, endedAt: 3000}, names, fullLabels, {bossOnly: true});
  assert.equal(bossOnlySummary.damageDealt, 10000);
  assert.equal(bossOnlySummary.otherDamageDealt, 4000);
  assert.equal(bossOnlySummary.dps, 5000);
  const includeMinionsSummary = CombatLogs.summarizeMvpBattle(mixedRows, {monsterId: 1159, monsterName: "皮里恩", startedAt: 1000, endedAt: 3000}, names, fullLabels, {bossOnly: false});
  assert.equal(includeMinionsSummary.damageDealt, 14000);
  assert.equal(includeMinionsSummary.otherDamageDealt, 0);
}

// AutoDiscard log events: unpicked(discard), steal(discard), and manual discard
{
  const labels = {items: {909: "傑勒比結晶"}};
  const names = new Map([[1002, "波利"]]);
  const describe = body => CombatLogs.describeArchivedEvent({data: {body}}, names, labels);
  assert.equal(describe({type: "unpicked", itemId: 909, qty: 2, discard: true}), "丟棄清單：丟掉了 傑勒比結晶 × 2。");
  assert.equal(describe({type: "unpicked", itemId: 909, qty: 1}), "未撿起 傑勒比結晶 × 1。");
  assert.equal(describe({type: "steal", monsterId: 1002, itemId: 909, discard: true}), "偷竊成功！從 波利 身上偷到 傑勒比結晶。丟棄清單：丟掉了 傑勒比結晶 ×1。");
  assert.equal(describe({type: "discard", itemId: 909, qty: 3}), "丟棄 傑勒比結晶 × 3。");
  assert.equal(CombatLogs.category({data: {body: {type: "steal"}}}), "loot");
  assert.equal(CombatLogs.category({text: "丟棄清單：丟掉了 傑勒比結晶 ×1。"}), "loot");
}

console.log("logs-model dedupe tests passed");
