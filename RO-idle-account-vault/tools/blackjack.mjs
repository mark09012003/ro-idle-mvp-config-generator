export const BLACKJACK_BETS = [10000, 100000, 1000000, 5000000];
export const BLACKJACK_MAX_HANDS = 3;
export const BLACKJACK_FEE_PERMILLE = 50;

const SUITS = ["♠", "♥", "♦", "♣"];
const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];

export function cardPoint(card) {
  const n = Number(card);
  if (!Number.isInteger(n) || n < 0) return 0;
  return Math.min(10, (n % 13) + 1);
}

export function formatCard(card) {
  const n = Number(card);
  if (!Number.isInteger(n) || n < 0 || n > 51) return "?";
  return `${RANKS[n % 13]}${SUITS[Math.floor(n / 13)]}`;
}

export function handTotal(cards) {
  let sum = 0;
  let hasAce = false;
  for (const c of (Array.isArray(cards) ? cards : [])) {
    const pt = cardPoint(c);
    if (!pt) continue;
    sum += pt;
    if (pt === 1) hasAce = true;
  }
  if (hasAce && sum + 10 <= 21) return { total: sum + 10, soft: true };
  return { total: sum, soft: false };
}

export function formatHand(cards) {
  const list = Array.isArray(cards) ? cards : [];
  if (!list.length) return "—";
  const { total, soft } = handTotal(list);
  const label = soft && total < 21 ? `軟${total}` : String(total);
  return `${list.map(formatCard).join(" ")} (${label})`;
}

export function normalizeHand(hand, isHistory = false) {
  if (!hand || typeof hand !== "object") return null;
  if (Array.isArray(hand.seats)) return hand;
  const settled = isHistory || Boolean(hand.done) || hand.outcome !== undefined;
  return {
    ...hand,
    seats: [{
      bet: Number(hand.bet) || 0,
      cards: Array.isArray(hand.player) ? hand.player : [],
      doubled: Boolean(hand.doubled),
      done: Boolean(hand.done),
      ...(settled ? { outcome: hand.outcome ?? "lose", payout: Number(hand.payout) || 0, fee: Number(hand.fee) || 0 } : {}),
    }],
    turn: settled ? 1 : 0,
  };
}

export function normalizeBlackjackState(raw) {
  if (!raw || typeof raw !== "object") return { current: null, hands: [] };
  const current = raw.current ? normalizeHand(raw.current, false) : null;
  const hands = Array.isArray(raw.hands) ? raw.hands.map(h => normalizeHand(h, true)).filter(Boolean) : [];
  return { ...raw, current, hands };
}

export function buildDealBets(betAmount, handsCount = 1) {
  const bet = BLACKJACK_BETS.includes(Number(betAmount)) ? Number(betAmount) : BLACKJACK_BETS[0];
  const count = Math.min(BLACKJACK_MAX_HANDS, Math.max(1, Math.floor(Number(handsCount) || 1)));
  return Array.from({ length: count }, () => bet);
}

/**
 * Basic Strategy tailored for playpq.com Blackjack:
 * 8 decks (reshuffled each hand), Dealer Hits Soft 17 (H17),
 * Dealer peeks on A/10, No Split, No Insurance, No Surrender, 5% fee on profit.
 */
export function decideBlackjackAction(seat, dealerUpCard, options = {}) {
  const strategy = options.strategy || "basic";
  const balance = Number.isFinite(options.balance) ? options.balance : Infinity;
  const cards = Array.isArray(seat?.cards) ? seat.cards : [];
  const { total, soft } = handTotal(cards);
  const d = cardPoint(dealerUpCard); // 1 = Ace, 2..10
  const canDouble = strategy === "basic"
    && !seat?.doubled
    && cards.length === 2
    && balance >= (Number(seat?.bet) || 0);

  if (total >= 21) return { action: "stand", reason: "已達 21 點" };

  if (strategy === "conservative") {
    if (soft) {
      return total >= 18
        ? { action: "stand", reason: `保守策略：軟${total} 停牌` }
        : { action: "hit", reason: `保守策略：軟${total} 要牌` };
    }
    if (total >= 15) return { action: "stand", reason: `保守策略：${total} 停牌` };
    if (total >= 12 && d >= 2 && d <= 6) return { action: "stand", reason: `保守策略：${total} 對莊${d} 停牌` };
    return { action: "hit", reason: `保守策略：${total} 要牌` };
  }

  // basic / basic_no_double
  if (soft) {
    if (total >= 19) return { action: "stand", reason: `軟${total} 停牌` };
    if (total === 18) {
      if (d >= 3 && d <= 6) {
        return canDouble
          ? { action: "double", reason: `軟18 對莊${d} 加倍` }
          : { action: "stand", reason: `軟18 對莊${d} 停牌` };
      }
      if (d === 2 || d === 7 || d === 8) return { action: "stand", reason: `軟18 對莊${d} 停牌` };
      return { action: "hit", reason: `軟18 對莊${d === 1 ? "A" : d} 要牌` };
    }
    if (total === 17 && d >= 3 && d <= 6 && canDouble) return { action: "double", reason: `軟17 對莊${d} 加倍` };
    if ((total === 15 || total === 16) && d >= 4 && d <= 6 && canDouble) return { action: "double", reason: `軟${total} 對莊${d} 加倍` };
    if ((total === 13 || total === 14) && d >= 5 && d <= 6 && canDouble) return { action: "double", reason: `軟${total} 對莊${d} 加倍` };
    return { action: "hit", reason: `軟${total} 要牌` };
  }

  if (total >= 17) return { action: "stand", reason: `硬${total} 停牌` };
  if (total >= 13 && total <= 16) {
    return (d >= 2 && d <= 6)
      ? { action: "stand", reason: `硬${total} 對莊${d} 停牌` }
      : { action: "hit", reason: `硬${total} 對莊${d === 1 ? "A" : d} 要牌` };
  }
  if (total === 12) {
    return (d >= 4 && d <= 6)
      ? { action: "stand", reason: `硬12 對莊${d} 停牌` }
      : { action: "hit", reason: `硬12 對莊${d === 1 ? "A" : d} 要牌` };
  }
  if (total === 11) {
    return (d >= 2 && d <= 10 && canDouble)
      ? { action: "double", reason: `硬11 對莊${d} 加倍` }
      : { action: "hit", reason: `硬11 要牌` };
  }
  if (total === 10) {
    return (d >= 2 && d <= 9 && canDouble)
      ? { action: "double", reason: `硬10 對莊${d} 加倍` }
      : { action: "hit", reason: `硬10 要牌` };
  }
  if (total === 9) {
    return (d >= 3 && d <= 6 && canDouble)
      ? { action: "double", reason: `硬9 對莊${d} 加倍` }
      : { action: "hit", reason: `硬9 要牌` };
  }
  return { action: "hit", reason: `硬${total} 要牌` };
}

export function summarizeSettledHand(rawHand) {
  const hand = normalizeHand(rawHand);
  if (!hand) {
    return { wagered: 0, payout: 0, fee: 0, net: 0, wins: 0, blackjacks: 0, pushes: 0, losses: 0 };
  }
  const hasTopTotals = typeof hand.bet === "number" && typeof hand.payout === "number" && hand.done !== true;
  let seatWagered = 0;
  let seatPayout = 0;
  let seatFee = 0;
  let wins = 0;
  let blackjacks = 0;
  let pushes = 0;
  let losses = 0;
  for (const s of (hand.seats || [])) {
    // In server history (`hands[]`), `s.bet` already includes the doubled amount;
    // only an in-progress/done `current` object stores pre-double base bet on `s.bet`.
    const bet = hand.done === true
      ? (Number(s.bet) || 0) * (s.doubled ? 2 : 1)
      : (Number(s.bet) || 0);
    const pay = Number(s.payout) || 0;
    const f = Number(s.fee) || 0;
    seatWagered += bet;
    seatPayout += pay;
    seatFee += f;
    if (s.outcome === "blackjack") blackjacks += 1;
    else if (s.outcome === "win") wins += 1;
    else if (s.outcome === "push") pushes += 1;
    else losses += 1;
  }
  const wagered = hasTopTotals ? Number(hand.bet) : seatWagered;
  const payout = hasTopTotals ? Number(hand.payout) : seatPayout;
  const fee = hasTopTotals && typeof hand.fee === "number" ? Number(hand.fee) : seatFee;
  return { wagered, payout, fee, net: payout - wagered, wins, blackjacks, pushes, losses };
}

export function checkAutoStop({
  roundsPlayed = 0,
  maxRounds = 0,
  netChips = 0,
  stopProfit = 0,
  stopLoss = 0,
  balance = Infinity,
  neededBet = 0,
} = {}) {
  if (maxRounds > 0 && roundsPlayed >= maxRounds) {
    return { stop: true, reason: `已達目標局數（${roundsPlayed}/${maxRounds} 局）` };
  }
  if (stopProfit > 0 && netChips >= stopProfit) {
    return { stop: true, reason: `已達停利目標（+${netChips.toLocaleString()} 籌碼）` };
  }
  if (stopLoss > 0 && netChips <= -stopLoss) {
    return { stop: true, reason: `已達停損門檻（${netChips.toLocaleString()} 籌碼）` };
  }
  if (Number.isFinite(balance) && neededBet > 0 && balance < neededBet) {
    return { stop: true, reason: `籌碼不足（剩餘 ${balance.toLocaleString()}，需 ${neededBet.toLocaleString()}）` };
  }
  return { stop: false, reason: "" };
}

export function formatChipsShort(n) {
  const val = Number(n) || 0;
  const abs = Math.abs(val);
  const sign = val < 0 ? "-" : "";
  if (abs >= 1e8) return `${sign}${(abs / 1e8).toFixed(2).replace(/\.?0+$/, "")}億`;
  if (abs >= 1e4) return `${sign}${(abs / 1e4).toFixed(2).replace(/\.?0+$/, "")}萬`;
  return val.toLocaleString();
}

export function computeMilestoneProgress(milestones, localAddedWon = 0) {
  if (!milestones || typeof milestones !== "object") return null;
  const delta = Math.max(0, Math.floor(Number(localAddedWon) || 0));
  const baseWon = Math.max(0, Number(milestones.won) || 0);
  const won = baseWon + delta;
  const project = (track, defaultPer) => {
    const per = Math.max(1, Number(track?.per) || defaultPer);
    const baseLeft = Math.max(0, Number(track?.left) || 0);
    const baseToNext = Math.max(1, Number(track?.toNext) || per);
    let left = baseLeft;
    let toNext = baseToNext;
    if (delta > 0) {
      if (delta >= baseToNext) {
        const rem = delta - baseToNext;
        left = baseLeft + 1 + Math.floor(rem / per);
        const mod = rem % per;
        toNext = mod === 0 ? per : per - mod;
      } else {
        toNext = baseToNext - delta;
      }
    }
    const progress = Math.max(0, per - toNext);
    const pct = Math.min(100, Math.max(0, (progress / per) * 100));
    return {
      per,
      left,
      toNext,
      progress,
      pct,
      used: Number(track?.weekUsed ?? track?.dayUsed ?? 0),
      limit: Number(track?.weekLimit ?? track?.dayLimit ?? 1),
    };
  };
  return {
    won,
    card: project(milestones.card, 5e9),
    ore: project(milestones.ore, 2e9),
  };
}
