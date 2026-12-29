export const CASINO_GAMES = ["blackjack", "dice", "slot", "mary", "crown", "mahjong"];

export const CASINO_GAME_META = {
  blackjack: { id: "blackjack", label: "21點", title: "自動 21 點", minIntervalMs: 300 },
  dice: { id: "dice", label: "骰子", title: "自動骰子比大小", minIntervalMs: 1500 },
  slot: { id: "slot", label: "賽特", title: "自動賽特老虎機", minIntervalMs: 1000 },
  mary: { id: "mary", label: "小瑪莉", title: "自動小瑪莉", minIntervalMs: 1500 },
  crown: { id: "crown", label: "王冠", title: "自動幸運王冠", minIntervalMs: 1200 },
  mahjong: { id: "mahjong", label: "日麻", title: "自動日本麻將", minIntervalMs: 350 },
};

// --- Dice (骰子比大小) ---
export const DICE_MIN_BET = 10000;
export const DICE_MAX_BET = 20000000;
export const DICE_WIN_FEE_RATE = 0.05;
export const DICE_STRATEGIES = ["big", "small", "alternate", "follow_last", "reverse_last"];

export function sanitizeDiceBet(amount) {
  const n = Math.floor(Number(amount) || 0);
  if (n < DICE_MIN_BET) return DICE_MIN_BET;
  const clamped = Math.min(DICE_MAX_BET, n);
  return Math.floor(clamped / 10000) * 10000;
}

export function decideDiceSide(strategy = "big", roundIndex = 0, lastResult = "") {
  if (strategy === "small") return "small";
  if (strategy === "alternate") return roundIndex % 2 === 0 ? "big" : "small";
  if (strategy === "follow_last") {
    if (lastResult === "小") return "small";
    return "big";
  }
  if (strategy === "reverse_last") {
    if (lastResult === "大") return "small";
    return "big";
  }
  return "big";
}

export function computeDicePhase(round, nowMs = Date.now()) {
  if (!round || typeof round !== "object") return { phase: "unknown", waitMs: 1500 };
  const openMs = Number(round.betOpenMs) || 0;
  const closeMs = Number(round.betCloseMs) || 0;
  const endsMs = Number(round.endsMs) || 0;
  if (openMs && nowMs < openMs) {
    return { phase: "wait_open", waitMs: Math.max(250, openMs - nowMs + 150) };
  }
  if (closeMs && nowMs < closeMs - 400) {
    return { phase: "open", waitMs: 0 };
  }
  if (endsMs && nowMs < endsMs) {
    return { phase: "locked", waitMs: Math.max(400, endsMs - nowMs + 400) };
  }
  return { phase: "locked", waitMs: 1000 };
}

export function buildDiceCommand(side, amount) {
  return {
    type: "diceBet",
    side: side === "small" ? "small" : "big",
    amount: sanitizeDiceBet(amount),
  };
}

export function summarizeDiceSettlement(roundResult, betRecord) {
  const bet = Number(betRecord?.bet) || 0;
  const side = betRecord?.side === "small" ? "small" : "big";
  const result = String(roundResult?.result || "");
  const dice = Array.isArray(roundResult?.dice) ? roundResult.dice : [];
  const total = Number(roundResult?.total) || dice.reduce((a, b) => a + Number(b || 0), 0);
  const wonRound = (side === "big" && result === "大") || (side === "small" && result === "小");
  const fee = wonRound ? Math.floor(bet * DICE_WIN_FEE_RATE) : 0;
  const payout = wonRound ? bet + (bet - fee) : 0;
  const net = payout - bet;
  return {
    bet,
    side,
    result,
    dice,
    total,
    win: wonRound,
    fee,
    payout,
    net,
    won: Math.max(0, net),
  };
}

// --- Slot (賽特) ---
export const SLOT_BETS = [100000, 1000000];
export const SLOT_BUY_X = 50;
export const SLOT_MIN_INTERVAL_MS = 1000;

export function slotSpinCost(bet, buyFreeGame = false) {
  const validBet = SLOT_BETS.includes(Number(bet)) ? Number(bet) : SLOT_BETS[0];
  return buyFreeGame ? validBet * SLOT_BUY_X : validBet;
}

export function buildSlotCommand(bet, buyFreeGame = false) {
  const validBet = SLOT_BETS.includes(Number(bet)) ? Number(bet) : SLOT_BETS[0];
  return {
    type: "slotSpin",
    bet: validBet,
    ...(buyFreeGame ? { buy: true } : {}),
  };
}

export function summarizeSlotResult(res, fallbackCost = 0) {
  const bought = Boolean(res?.bought);
  const bet = Number(res?.bet) || 0;
  const cost = Number(res?.cost) || (bet ? (bought ? bet * SLOT_BUY_X : bet) : Number(fallbackCost) || 0);
  const payout = Number(res?.total) || 0;
  const net = payout - cost;
  const freeSpins = Number(res?.freeSpins) || 0;
  return {
    cost,
    payout,
    net,
    won: Math.max(0, net),
    win: payout > cost,
    push: payout === cost && cost > 0,
    bought,
    freeSpins,
  };
}

// --- Mary (小瑪莉) ---
export const MARY_UNITS = [1000, 10000];
export const MARY_MAX_PER_SYMBOL = 50;
export const MARY_MIN_INTERVAL_MS = 1500;
export const MARY_DOUBLE_INTERVAL_MS = 800;

export const MARY_SYMBOLS = [
  { id: "bar", label: "BAR", pay: 100 },
  { id: "seven", label: "77", pay: 40 },
  { id: "star", label: "星星", pay: 30 },
  { id: "melon", label: "西瓜", pay: 20 },
  { id: "bell", label: "鈴鐺", pay: 20 },
  { id: "lemon", label: "檸檬", pay: 15 },
  { id: "orange", label: "橘子", pay: 10 },
  { id: "apple", label: "蘋果", pay: 5 },
];

export const MARY_PRESETS = {
  all_max: [50, 50, 50, 50, 50, 50, 50, 50],
  all_10: [10, 10, 10, 10, 10, 10, 10, 10],
  high_only: [50, 50, 50, 20, 0, 0, 0, 0],
  low_steady: [0, 0, 0, 0, 20, 30, 50, 50],
  bar_jackpot: [50, 0, 0, 0, 0, 0, 0, 0],
};

export function sanitizeMaryBets(rawBets) {
  const arr = Array.isArray(rawBets) ? rawBets : [];
  const out = Array.from({ length: MARY_SYMBOLS.length }, (_, idx) => {
    const n = Math.floor(Number(arr[idx]) || 0);
    return Math.max(0, Math.min(MARY_MAX_PER_SYMBOL, n));
  });
  if (out.every(v => v === 0)) out[MARY_SYMBOLS.length - 1] = 10;
  return out;
}

export function resolveMaryBets(presetId, customBets) {
  if (presetId && presetId !== "custom" && MARY_PRESETS[presetId]) {
    return MARY_PRESETS[presetId].slice();
  }
  return sanitizeMaryBets(customBets);
}

export function marySpinCost(unit, bets) {
  const validUnit = MARY_UNITS.includes(Number(unit)) ? Number(unit) : MARY_UNITS[0];
  const cleanBets = sanitizeMaryBets(bets);
  return validUnit * cleanBets.reduce((a, b) => a + b, 0);
}

export function buildMaryCommand(unit, bets) {
  const validUnit = MARY_UNITS.includes(Number(unit)) ? Number(unit) : MARY_UNITS[0];
  return {
    type: "marySpin",
    unit: validUnit,
    bets: sanitizeMaryBets(bets),
  };
}

export function summarizeMaryResult(res, fallbackCost = 0) {
  const cost = Number(res?.cost) || Number(fallbackCost) || 0;
  const payout = Number(res?.total) || 0;
  const net = payout - cost;
  const jackpot = res?.jackpot && typeof res.jackpot === "object" ? res.jackpot : null;
  const wins = Array.isArray(res?.wins) ? res.wins : [];
  return {
    cost,
    payout,
    net,
    won: Math.max(0, net),
    win: payout > cost,
    push: payout === cost && cost > 0,
    jackpot,
    winCount: wins.length,
  };
}

export function buildMaryDoubleCommand(mode = "all", guess = "big") {
  return {
    type: "maryDouble",
    mode: mode === "half" ? "half" : "all",
    guess: guess === "small" ? "small" : "big",
  };
}

export function decideMaryDoubleGuess(strategy = "big", step = 0) {
  if (strategy === "small") return "small";
  if (strategy === "alternate") return step % 2 === 0 ? "big" : "small";
  return "big";
}

// --- Crown (幸運王冠) ---
export const CROWN_BETS = [10000, 100000, 1000000];
export const CROWN_MIN_INTERVAL_MS = 1200;

export function buildCrownCommand(bet) {
  const validBet = CROWN_BETS.includes(Number(bet)) ? Number(bet) : CROWN_BETS[0];
  return {
    type: "crownSpin",
    bet: validBet,
  };
}

export function summarizeCrownResult(res, fallbackCost = 0) {
  const cost = Number(res?.bet) || Number(fallbackCost) || 0;
  const payout = Number(res?.total) || 0;
  const net = payout - cost;
  const jackpot = Boolean(res?.jackpot);
  const wins = Array.isArray(res?.wins) ? res.wins : [];
  return {
    cost,
    payout,
    net,
    won: Math.max(0, net),
    win: payout > cost,
    push: payout === cost && cost > 0,
    jackpot,
    hitLines: wins.length,
  };
}

// --- Progress Efficiency Metrics ---
export function computeCasinoEfficiency({ won = 0, net = 0, elapsedMs = 0 } = {}) {
  const cleanWon = Math.max(0, Number(won) || 0);
  const cleanNet = Number(net) || 0;
  const cleanMs = Math.max(0, Number(elapsedMs) || 0);
  const lossPerWonPct = cleanWon > 0 ? ((-cleanNet) / cleanWon) * 100 : null;
  const wonPerHour = cleanWon > 0 && cleanMs >= 5000 ? (cleanWon / cleanMs) * 3600000 : null;
  return { lossPerWonPct, wonPerHour };
}
