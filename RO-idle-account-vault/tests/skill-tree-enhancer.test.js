const test = require("node:test");
const assert = require("node:assert/strict");
const Sk = require("../skill-tree-enhancer.js");
const CatalogCache = require("../catalog-cache.js");

const SAMPLE_TREES = {
  novice: {
    id: "novice",
    name: "初心者",
    from: null,
    entries: [
      { id: "NV_BASIC", maxLv: 9 },
      { id: "NV_FIRSTAID", maxLv: 1, questJobLv: 4 },
    ],
  },
  swordman: {
    id: "swordman",
    name: "劍士",
    from: "novice",
    entries: [
      { id: "NV_BASIC", maxLv: 9 },
      { id: "NV_FIRSTAID", maxLv: 1, questJobLv: 4 },
      { id: "SM_SWORD", maxLv: 10 },
      { id: "SM_TWOHAND", maxLv: 10, requires: { SM_SWORD: 1 } },
      { id: "SM_BASH", maxLv: 10 },
      { id: "SM_MAGNUM", maxLv: 10, requires: { SM_BASH: 5 } },
      { id: "SM_PROVOKE", maxLv: 10 },
      { id: "SM_ENDURE", maxLv: 10, requires: { SM_PROVOKE: 5 } },
    ],
  },
  knight: {
    id: "knight",
    name: "騎士",
    from: "swordman",
    entries: [
      { id: "NV_BASIC", maxLv: 9 },
      { id: "NV_FIRSTAID", maxLv: 1, questJobLv: 4 },
      { id: "SM_SWORD", maxLv: 10 },
      { id: "SM_TWOHAND", maxLv: 10, requires: { SM_SWORD: 1 } },
      { id: "SM_BASH", maxLv: 10 },
      { id: "SM_MAGNUM", maxLv: 10, requires: { SM_BASH: 5 } },
      { id: "SM_PROVOKE", maxLv: 10 },
      { id: "SM_ENDURE", maxLv: 10, requires: { SM_PROVOKE: 5 } },
      { id: "KN_SPEARMASTERY", maxLv: 10 },
      { id: "KN_PIERCE", maxLv: 10, requires: { KN_SPEARMASTERY: 1 } },
      { id: "KN_RIDING", maxLv: 1, requires: { SM_ENDURE: 1 } },
      { id: "KN_BRANDISHSPEAR", maxLv: 10, requires: { KN_RIDING: 1, KN_PIERCE: 3 } },
      { id: "KN_TWOHANDQUICKEN", maxLv: 10, requires: { SM_TWOHAND: 1 } },
    ],
  },
};

const SAMPLE_LABELS = {
  NV_BASIC: "基本技能",
  NV_FIRSTAID: "緊急治療",
  SM_SWORD: "單手劍使用熟練度",
  SM_TWOHAND: "雙手劍使用熟練度",
  SM_BASH: "狂擊",
  SM_MAGNUM: "怒爆",
  SM_PROVOKE: "挑釁",
  SM_ENDURE: "霸體",
  KN_SPEARMASTERY: "長矛使用熟練度",
  KN_PIERCE: "連刺攻擊",
  KN_RIDING: "騎鳥術",
  KN_BRANDISHSPEAR: "騎乘攻擊",
  KN_TWOHANDQUICKEN: "雙手劍攻擊速度增加",
};

test("buildJobSkillGraph builds tier chain, reverse unlocks across tiers, and ancestor/descendant closures", () => {
  const g = Sk.buildJobSkillGraph(SAMPLE_TREES, SAMPLE_LABELS, "knight");
  assert.ok(g);
  assert.deepEqual(g.tiers.map((t) => t.jobId), ["novice", "swordman", "knight"]);
  assert.equal(g.tiers[1].shortLabel, "一轉・劍士");
  assert.equal(g.tiers[2].shortLabel, "二轉・騎士");

  // 1st-job skill SM_TWOHAND unlocks 2nd-job skill KN_TWOHANDQUICKEN
  const twohand = g.nodes.get("SM_TWOHAND");
  assert.deepEqual(twohand.unlocks.map((u) => [u.id, u.needLv, u.tierIndex]), [
    ["KN_TWOHANDQUICKEN", 1, 2],
  ]);

  // Multi-prereq DAG skill KN_BRANDISHSPEAR has ancestors spanning 1st & 2nd jobs
  const brandish = g.nodes.get("KN_BRANDISHSPEAR");
  assert.deepEqual(brandish.prereqs.map((p) => p.id), ["KN_PIERCE", "KN_RIDING"]);
  assert.equal(brandish.ancestors.has("SM_PROVOKE"), true);
  assert.equal(brandish.ancestors.has("SM_ENDURE"), true);
  assert.equal(brandish.ancestors.has("KN_SPEARMASTERY"), true);
  assert.equal(g.nodes.get("SM_PROVOKE").descendants.has("KN_BRANDISHSPEAR"), true);
});

test("resolveJobIdFromDom resolves exact job from snapshot or DOM tabs/heading/rows", () => {
  assert.equal(
    Sk.resolveJobIdFromDom(SAMPLE_TREES, SAMPLE_LABELS, {
      snapshotJobId: "knight",
      headingText: "劍士技能",
      tabTexts: ["初心者", "一轉・劍士（可學 3）", "二轉・騎士（可學 2）"],
      rowSkillNames: ["狂擊", "怒爆"],
    }),
    "knight"
  );

  // Without snapshotJobId, falls back cleanly to DOM tabs & rows
  assert.equal(
    Sk.resolveJobIdFromDom(SAMPLE_TREES, SAMPLE_LABELS, {
      headingText: "騎士技能",
      tabTexts: ["初心者", "一轉・劍士", "二轉・騎士"],
      rowSkillNames: ["長矛使用熟練度", "連刺攻擊", "騎乘攻擊"],
    }),
    "knight"
  );
});

test("computeTierTreeLayout groups in-tab children immediately under primary parent with tree depth", () => {
  const g = Sk.buildJobSkillGraph(SAMPLE_TREES, SAMPLE_LABELS, "knight");
  const knightTier = g.tiers[2];
  const layout = Sk.computeTierTreeLayout(knightTier.entries, g);

  const ordered = [...layout.values()].sort((a, b) => a.order - b.order);
  assert.deepEqual(
    ordered.map((x) => [x.id, x.depth]),
    [
      ["KN_SPEARMASTERY", 0],
      ["KN_PIERCE", 1],
      ["KN_BRANDISHSPEAR", 2],
      ["KN_RIDING", 0],
      ["KN_TWOHANDQUICKEN", 0],
    ]
  );
  assert.equal(layout.get("KN_BRANDISHSPEAR").parentId, "KN_PIERCE");
});

test("planPrereqSteps computes topological cross-tier prerequisite upgrades and total skill point cost", () => {
  const g = Sk.buildJobSkillGraph(SAMPLE_TREES, SAMPLE_LABELS, "knight");
  // Currently have SM_PROVOKE Lv 3, KN_SPEARMASTERY Lv 1 -> want KN_BRANDISHSPEAR
  // Needs: SM_PROVOKE 3->5 (+2), SM_ENDURE 0->1 (+1), KN_PIERCE 0->3 (+3), KN_RIDING 0->1 (+1) = 7 pts
  const plan = Sk.planPrereqSteps(g, { SM_PROVOKE: 3, KN_SPEARMASTERY: 1 }, "KN_BRANDISHSPEAR");
  assert.equal(plan.ok, true);
  assert.equal(plan.totalCost, 7);
  assert.deepEqual(
    plan.steps.map((s) => [s.id, s.fromLv, s.toLv, s.tierIndex]),
    [
      ["SM_PROVOKE", 3, 5, 1],
      ["SM_ENDURE", 0, 1, 1],
      ["KN_PIERCE", 0, 3, 2],
      ["KN_RIDING", 0, 1, 2],
    ]
  );

  // Already satisfied -> empty steps, 0 cost
  const done = Sk.planPrereqSteps(g, {
    SM_PROVOKE: 5,
    SM_ENDURE: 1,
    KN_SPEARMASTERY: 1,
    KN_PIERCE: 3,
    KN_RIDING: 1,
  }, "KN_BRANDISHSPEAR");
  assert.equal(done.ok, true);
  assert.equal(done.totalCost, 0);
  assert.deepEqual(done.steps, []);
});

test("CatalogCache.buildAllCatalogs exposes runtime skillTrees with requires and questJobLv", () => {
  const built = CatalogCache.buildAllCatalogs({
    jobs: [
      {
        id: "swordman",
        key: "Swordman",
        name: "劍士",
        jobChange: { from: "novice" },
        skillTree: [
          { id: "SM_BASH", maxLv: 10 },
          { id: "SM_MAGNUM", maxLv: 10, requires: { SM_BASH: 5 } },
          { id: "SM_FATALBLOW", maxLv: 1, questJobLv: 25 },
        ],
      },
    ],
    skills: [
      { id: "SM_BASH", name: "狂擊" },
      { id: "SM_MAGNUM", name: "怒爆" },
    ],
    items: [],
    monsters: [],
    maps: [],
  }, { statuses: {}, buffs: {} }, new Set(["job/Swordman"]));

  assert.ok(built.skillTrees.swordman);
  assert.equal(built.skillTrees.swordman.from, "novice");
  assert.deepEqual(built.skillTrees.swordman.entries, [
    { id: "SM_BASH", maxLv: 10 },
    { id: "SM_MAGNUM", maxLv: 10, requires: { SM_BASH: 5 } },
    { id: "SM_FATALBLOW", maxLv: 1, questJobLv: 25 },
  ]);
  assert.ok(built.skillDetails.SM_BASH);
});

test("evaluateSkillState and simulateSkillPreview track cross-tier unlocks, cascading undo, and quest skills", () => {
  const g = Sk.buildJobSkillGraph(SAMPLE_TREES, SAMPLE_LABELS, "knight");
  const details = {
    SM_BASH: { descs: ["130% 物理傷害", "160% 物理傷害"] },
    KN_TWOHANDQUICKEN: { status: "ready", descs: ["提升攻速"] },
  };
  // Preview SM_SWORD (0->1), SM_TWOHAND (0->1), KN_TWOHANDQUICKEN (0->2)
  const preview = ["SM_SWORD", "SM_TWOHAND", "KN_TWOHANDQUICKEN", "KN_TWOHANDQUICKEN"];
  const sim = Sk.simulateSkillPreview(g, {}, 10, preview, { skillDetails: details, jobLv: 30 });
  assert.equal(sim.levels.SM_SWORD, 1);
  assert.equal(sim.levels.SM_TWOHAND, 1);
  assert.equal(sim.levels.KN_TWOHANDQUICKEN, 2);
  assert.equal(sim.remainingPoints, 6);
  assert.equal(sim.spentPoints, 4);

  // Removing SM_TWOHAND cascades and drops KN_TWOHANDQUICKEN from preview!
  const afterRemove = Sk.simulateSkillPreview(g, {}, 10, ["SM_SWORD", "KN_TWOHANDQUICKEN", "KN_TWOHANDQUICKEN"], { skillDetails: details, jobLv: 30 });
  assert.equal(afterRemove.levels.SM_SWORD, 1);
  assert.equal(afterRemove.levels.SM_TWOHAND || 0, 0);
  assert.equal(afterRemove.levels.KN_TWOHANDQUICKEN || 0, 0);
  assert.equal(afterRemove.remainingPoints, 9);
  assert.deepEqual(afterRemove.validPreview, ["SM_SWORD"]);

  // Quest skill in novice tier is free (0 pts) for knight
  const withQuest = Sk.simulateSkillPreview(g, {}, 5, ["NV_FIRSTAID"], { skillDetails: details, jobLv: 10 });
  assert.equal(withQuest.levels.NV_FIRSTAID, 1);
  assert.equal(withQuest.remainingPoints, 5);
  assert.equal(withQuest.spentPoints, 0);
});

test("computeFirstJobQuota matches playpq sm() formula and buildCommitSkillList orders 1st-job skills before 2nd-job skills", () => {
  const g = Sk.buildJobSkillGraph(SAMPLE_TREES, SAMPLE_LABELS, "knight");
  // Knight Job 35 after skill reset (Job 50 job-change -> 49 1st-job pts + 34 2nd-job pts = 83 pts)
  const qReset = Sk.computeFirstJobQuota(SAMPLE_TREES, g, { NV_BASIC: 9 }, 83, 35);
  assert.deepEqual(qReset, {
    required: 49,
    spent: 0,
    remaining: 49,
    met: false,
    firstTierIndex: 1,
    firstJobId: "swordman",
  });

  // Job 40 job-change (39 1st-job pts + 19 2nd-job pts = 58 pts at Knight Job 20)
  const qJob40 = Sk.computeFirstJobQuota(SAMPLE_TREES, g, { NV_BASIC: 9 }, 58, 20);
  assert.equal(qJob40.required, 39);
  assert.equal(qJob40.remaining, 39);

  // 1st-job character has no 1st-job quota gate
  const gSwd = Sk.buildJobSkillGraph(SAMPLE_TREES, SAMPLE_LABELS, "swordman");
  assert.equal(Sk.computeFirstJobQuota(SAMPLE_TREES, gSwd, { NV_BASIC: 9 }, 20, 21), null);

  // User drafts 2nd-job KN_BRANDISHSPEAR FIRST, then fills 1st-job skills to 49
  const targetLevels = {
    NV_BASIC: 9,
    SM_SWORD: 10,
    SM_TWOHAND: 10,
    SM_BASH: 10,
    SM_MAGNUM: 10,
    SM_PROVOKE: 5,
    SM_ENDURE: 4,
    KN_SPEARMASTERY: 1,
    KN_PIERCE: 3,
    KN_RIDING: 1,
    KN_BRANDISHSPEAR: 10,
  };
  const qMet = Sk.computeFirstJobQuota(SAMPLE_TREES, g, targetLevels, 83 - 64, 35);
  assert.equal(qMet.spent, 49);
  assert.equal(qMet.met, true);

  // buildCommitSkillList MUST emit all 49 1st-job points BEFORE any 2nd-job skill, respecting prereqs!
  const commitList = Sk.buildCommitSkillList(g, { NV_BASIC: 9 }, targetLevels);
  assert.equal(commitList.length, 64);
  const first49 = commitList.slice(0, 49);
  const rest15 = commitList.slice(49);
  assert.equal(first49.every((id) => id.startsWith("SM_")), true);
  assert.equal(rest15.every((id) => id.startsWith("KN_")), true);
  assert.ok(first49.indexOf("SM_SWORD") < first49.indexOf("SM_TWOHAND"));
  assert.ok(first49.lastIndexOf("SM_BASH") < first49.indexOf("SM_MAGNUM"));
  assert.ok(first49.lastIndexOf("SM_PROVOKE") < first49.indexOf("SM_ENDURE"));
  assert.ok(rest15.indexOf("KN_SPEARMASTERY") < rest15.indexOf("KN_PIERCE"));
  assert.ok(rest15.lastIndexOf("KN_PIERCE") < rest15.indexOf("KN_BRANDISHSPEAR"));
});

test("computeSkillMinTarget respects committed baseLv and active downstream prerequisite floor", () => {
  const g = Sk.buildJobSkillGraph(SAMPLE_TREES, SAMPLE_LABELS, "knight");
  // Fresh SM_BASH at 10 with no SM_MAGNUM -> drops to 0
  assert.equal(Sk.computeSkillMinTarget(g, {}, { SM_BASH: 10 }, "SM_BASH").nextLv, 0);
  // Committed baseLv=3, previewed to 10 -> drops to 3 (minimum possible)
  assert.equal(Sk.computeSkillMinTarget(g, { SM_PROVOKE: 3 }, { SM_PROVOKE: 10 }, "SM_PROVOKE").nextLv, 3);
  // SM_BASH=10 with SM_MAGNUM=5 (needs SM_BASH 5) -> 1st click drops to 5 (keeps SM_MAGNUM!), 2nd click drops to 0
  assert.equal(Sk.computeSkillMinTarget(g, {}, { SM_BASH: 10, SM_MAGNUM: 5 }, "SM_BASH").nextLv, 5);
  assert.equal(Sk.computeSkillMinTarget(g, {}, { SM_BASH: 5, SM_MAGNUM: 5 }, "SM_BASH").nextLv, 0);
});

test("listNextJobBranches and computeJobChangeAdvice recommend exact 2nd-job change Job Lv", () => {
  const trees = {
    ...SAMPLE_TREES,
    swordman: { ...SAMPLE_TREES.swordman, maxJobLv: 50, minChangeJobLv: 10 },
    knight: { ...SAMPLE_TREES.knight, maxJobLv: 50, minChangeJobLv: 40 },
    crusader: {
      id: "crusader",
      name: "十字軍",
      from: "swordman",
      maxJobLv: 50,
      minChangeJobLv: 40,
      entries: [
        ...SAMPLE_TREES.swordman.entries,
        { id: "CR_TRUST", maxLv: 10 },
      ],
    },
    swordman_high: { ...SAMPLE_TREES.swordman, id: "swordman_high", from: "novice_high", maxJobLv: 50, minChangeJobLv: 10 },
    lord_knight: { ...SAMPLE_TREES.knight, id: "lord_knight", name: "騎士領主", from: "swordman_high", maxJobLv: 70, minChangeJobLv: 40 },
  };

  // Novice & 2nd-job return no 2nd-job preview branches; 1st-job returns Knight & Crusader
  assert.deepEqual(Sk.listNextJobBranches(trees, "novice"), []);
  assert.deepEqual(Sk.listNextJobBranches(trees, "knight"), []);
  const branches = Sk.listNextJobBranches(trees, "swordman").map((b) => b.id).sort();
  assert.deepEqual(branches, ["crusader", "knight"]);

  const gKnight = Sk.buildJobSkillGraph(trees, SAMPLE_LABELS, "knight");

  // 1) 35 1st-job pts -> Job 40 is already enough (0 early loss at Job 40)
  const adv35 = Sk.computeJobChangeAdvice(trees, gKnight, {
    NV_BASIC: 9, SM_SWORD: 10, SM_TWOHAND: 10, SM_BASH: 10, SM_PROVOKE: 5,
  }, 38);
  assert.equal(adv35.firstSpent, 35);
  assert.equal(adv35.recommendedJobLv, 40);
  assert.equal(adv35.earlyLossAt40, 0);
  assert.equal(adv35.levelsToGo, 2);
  assert.equal(adv35.alreadyReached, false);

  // 2) 44 1st-job pts -> recommend Job 45 (5 pts lost if rushing at Job 40)
  const adv44 = Sk.computeJobChangeAdvice(trees, gKnight, {
    NV_BASIC: 9, SM_SWORD: 10, SM_TWOHAND: 10, SM_BASH: 10, SM_MAGNUM: 10, SM_PROVOKE: 4,
    KN_SPEARMASTERY: 10, KN_PIERCE: 10,
  }, 46);
  assert.equal(adv44.firstSpent, 44);
  assert.equal(adv44.secondSpent, 20);
  assert.equal(adv44.recommendedJobLv, 45);
  assert.equal(adv44.earlyLossAt40, 5);
  assert.equal(adv44.alreadyReached, true);
  assert.equal(adv44.levelsToGo, 0);
  assert.equal(adv44.minBuildJobLv, 40); // because 2nd-job only uses 20/49 pts

  // 3) 53 1st-job pts (> 49) -> recommend Job 50 + borrowFromSecond = 4
  const adv53 = Sk.computeJobChangeAdvice(trees, gKnight, {
    NV_BASIC: 9, SM_SWORD: 10, SM_TWOHAND: 10, SM_BASH: 10, SM_MAGNUM: 10, SM_PROVOKE: 10, SM_ENDURE: 3,
  }, 42);
  assert.equal(adv53.firstSpent, 53);
  assert.equal(adv53.recommendedJobLv, 50);
  assert.equal(adv53.borrowFromSecond, 4);
  assert.equal(adv53.secondPoolCap, 45);

  // 4) Trans 2nd job (Lord Knight maxJobLv=70 -> 69 pts, totalMaxPts=118)
  const gLK = Sk.buildJobSkillGraph(trees, SAMPLE_LABELS, "lord_knight");
  const advLK = Sk.computeJobChangeAdvice(trees, gLK, { NV_BASIC: 9, SM_SWORD: 10 }, 40);
  assert.equal(advLK.secondMaxPts, 69);
  assert.equal(advLK.totalMaxPts, 118);
});

test("getVisibleTiers hides Novice column by default for 2nd-job graphs and reveals it when checked", () => {
  const gNov = Sk.buildJobSkillGraph(SAMPLE_TREES, SAMPLE_LABELS, "novice");
  const gSwd = Sk.buildJobSkillGraph(SAMPLE_TREES, SAMPLE_LABELS, "swordman");
  const gKnt = Sk.buildJobSkillGraph(SAMPLE_TREES, SAMPLE_LABELS, "knight");

  // Novice and 1st-job always keep Novice visible
  assert.equal(Sk.hasCollapsibleNoviceTier(gNov), false);
  assert.equal(Sk.hasCollapsibleNoviceTier(gSwd), false);
  assert.deepEqual(Sk.getVisibleTiers(gSwd, false).map((t) => t.jobId), ["novice", "swordman"]);

  // 2nd-job hides Novice by default (shows 1st + 2nd), and reveals Novice when showNovice=true
  assert.equal(Sk.hasCollapsibleNoviceTier(gKnt), true);
  assert.deepEqual(Sk.getVisibleTiers(gKnt, false).map((t) => t.jobId), ["swordman", "knight"]);
  assert.deepEqual(Sk.getVisibleTiers(gKnt, true).map((t) => t.jobId), ["novice", "swordman", "knight"]);
});
