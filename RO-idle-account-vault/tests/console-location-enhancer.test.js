const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../console-location-enhancer.js");

test("formatCompactMinutes formats minutes and hours concisely", () => {
  assert.equal(L.formatCompactMinutes(1), "1分");
  assert.equal(L.formatCompactMinutes(45), "45分");
  assert.equal(L.formatCompactMinutes(60), "1h");
  assert.equal(L.formatCompactMinutes(142), "2h22m");
  assert.equal(L.formatCompactMinutes(269), "4h29m");
});

test("parseMvpStatusLine & summarizeMapMvpEntries classify alive, respawn, unknown, and none accurately", () => {
  const alive = L.parseMvpStatusLine("MVP 活著（死靈騎士）");
  assert.equal(alive.state, "alive");
  assert.deepEqual(alive.names, ["死靈騎士"]);

  const multiGroup = L.parseMvpStatusLine("MVP 活著（暗●十字刺客；2 隻輪流出現：暗●十字刺客、暗●騎士領主）");
  assert.equal(multiGroup.state, "alive");
  assert.deepEqual(multiGroup.names, ["暗●十字刺客"]);

  const respawn = L.parseMvpStatusLine("MVP 重生中，還有約 142 分鐘（塔奧群卡）");
  assert.equal(respawn.state, "respawn");
  assert.equal(respawn.mins, 142);
  assert.deepEqual(respawn.names, ["塔奧群卡"]);

  const unknown = L.parseMvpStatusLine("MVP 還沒開始計時：隊伍第一次到這張圖後才開始重生倒數（巴風特）");
  assert.equal(unknown.state, "unknown");
  assert.deepEqual(unknown.names, ["巴風特"]);

  const none = L.parseMvpStatusLine("這張圖沒有 MVP");
  assert.equal(none.state, "none");

  const sAlive = L.summarizeMapMvpEntries(["MVP 活著（死靈騎士）"]);
  assert.equal(sAlive.state, "alive");
  assert.equal(sAlive.pillText, "● 死靈騎士");

  const sRespawn = L.summarizeMapMvpEntries(["MVP 重生中，還有約 142 分鐘（塔奧群卡）"]);
  assert.equal(sRespawn.state, "respawn");
  assert.equal(sRespawn.pillText, "⏳ 2h22m · 塔奧群卡");

  const sMixed = L.summarizeMapMvpEntries([
    "MVP 重生中，還有約 90 分鐘（蜂后）",
    "MVP 活著（巴風特）",
  ]);
  assert.equal(sMixed.state, "alive");
  assert.equal(sMixed.pillText, "● 巴風特");
  assert.equal(sMixed.aliveCount, 1);
  assert.equal(sMixed.respawnCount, 1);

  const sNone = L.summarizeMapMvpEntries(["這張圖沒有 MVP"]);
  assert.equal(sNone.state, "none");
  assert.equal(sNone.pillText, "—");
});

test("buildWarpMemoViewModel maps slots, current-map flag, dead guard, and blue gemstone count", () => {
  const snap = {
    mapId: "nif_fild02",
    activity: "hunting",
    warpMemo: [null, "moc_pryd04", "nif_fild02"],
    character: { skills: { AL_WARP: 4 } },
    inventory: [
      { uid: 1, itemId: 717, qty: 12 },
      { uid: 2, itemId: 717, qty: 8 },
      { uid: 3, itemId: 504, qty: 50 },
    ],
  };
  const vm = L.buildWarpMemoViewModel(snap, (id) => ({
    nif_fild02: "尼芙菲姆 鬼峽谷",
    moc_pryd04: "夢羅克金字塔 地下 2樓",
  }[id] || id));
  assert.equal(vm.lv, 4);
  assert.equal(vm.slotCount, 3);
  assert.equal(vm.gems, 20);
  assert.equal(vm.slots[0].mapId, null);
  assert.equal(vm.slots[0].canWarp, false);
  assert.equal(vm.slots[1].mapId, "moc_pryd04");
  assert.equal(vm.slots[1].canWarp, true);
  assert.equal(vm.slots[1].isHere, false);
  assert.equal(vm.slots[2].mapId, "nif_fild02");
  assert.equal(vm.slots[2].isHere, true);
  assert.equal(vm.slots[2].canWarp, false);

  // Dead character cannot warp
  const deadVm = L.buildWarpMemoViewModel({ ...snap, activity: "dead" });
  assert.equal(deadVm.slots[1].canWarp, false);

  // Without AL_WARP returns null
  assert.equal(L.buildWarpMemoViewModel({ ...snap, character: { skills: {} } }), null);
});

test("parseBuffLine extracts concise name, kind, and remaining time from native buff lines", () => {
  assert.deepEqual(L.parseBuffLine("▲ 覺醒藥水（藥水，剩 24 分 10 秒）"), {
    name: "覺醒藥水",
    kind: "藥水",
    remain: "24分10秒",
    raw: "▲ 覺醒藥水（藥水，剩 24 分 10 秒）",
  });
  assert.deepEqual(L.parseBuffLine("▲ 掉寶率 +50%（掉寶率倍增糖，剩 18 分 的掛機時間）"), {
    name: "掉寶率 +50%",
    kind: "掉寶率倍增糖",
    remain: "18分",
    raw: "▲ 掉寶率 +50%（掉寶率倍增糖，剩 18 分 的掛機時間）",
  });
  assert.equal(
    L.parseBuffLine("▲ 演奏中：布萊奇之詩（效果給同圖的隊友，自己沒有）（歌舞，剩 1 分 20 秒）").name,
    "演奏中：布萊奇之詩"
  );
  assert.equal(L.parseBuffLine("（沒有）"), null);
});
