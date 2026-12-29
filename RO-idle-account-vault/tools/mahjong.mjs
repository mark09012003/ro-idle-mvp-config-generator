// Japanese Riichi Mahjong (playpq.com `rules: "jp"`) high-winrate Bot Engine & protocol helpers.
// Tile encoding (matches playpq.com):
//   0..8   = 1m..9m (萬)
//   9..17  = 1p..9p (筒)
//   18..26 = 1s..9s (索)
//   27..30 = 東, 南, 西, 北
//   31..33 = 中, 發, 白
//   34     = Red 5m (赤五萬) -> base 4
//   35     = Red 5p (赤五筒) -> base 13
//   36     = Red 5s (赤五索) -> base 22

export const MAHJONG_LENGTHS = ["east", "south"];
export const MAHJONG_STRATEGIES = ["mortal", "balanced", "aggressive", "defensive"];
export const MORTAL_BRIDGE_URL = "http://127.0.0.1:8789";

const MJAI_PQ_HONORS = ["E", "S", "W", "N", "C", "F", "P"];
const MJAI_SUITS = ["m", "p", "s"];
const MJAI_WINDS = ["E", "S", "W", "N"];

export function pqTileToMjai(t) {
  const n = Number(t);
  if (n === 34) return "5mr";
  if (n === 35) return "5pr";
  if (n === 36) return "5sr";
  if (n >= 0 && n < 27) return `${(n % 9) + 1}${MJAI_SUITS[Math.floor(n / 9)]}`;
  if (n >= 27 && n <= 33) return MJAI_PQ_HONORS[n - 27];
  return "?";
}

function splitPlaypqMeldForMjai(meld) {
  const mType = String(meld?.type || "");
  const raw = Array.isArray(meld?.tiles) ? meld.tiles.map(Number) : [];
  if (raw.length === 0) return { type: mType, pai: "?", consumed: [] };
  if (mType === "ankan") {
    return { type: "ankan", pai: pqTileToMjai(raw[0]), consumed: raw.slice(0, 4).map(pqTileToMjai) };
  }
  const copy = raw.slice();
  let called;
  if (meld?.claimed != null && copy.includes(Number(meld.claimed))) {
    called = Number(meld.claimed);
    copy.splice(copy.indexOf(called), 1);
  } else {
    called = copy.shift();
  }
  const mjaiType = mType === "minkan" ? "daiminkan" : mType;
  const want = mjaiType === "daiminkan" || mjaiType === "kakan" ? 3 : 2;
  return { type: mjaiType, pai: pqTileToMjai(called), calledRaw: called, consumed: copy.slice(0, want).map(pqTileToMjai) };
}

/**
 * Tracks a single playpq.com JP Mahjong hand across polls/acts and emits a lossless
 * chronological MJAI event stream (exact turn-by-turn tedashi/tsumogiri, exact meld
 * turns & targets, exact kan-dora timing). Returns null when resumed mid-hand so the
 * Mortal bridge seamlessly falls back to verified snapshot reconstruction.
 */
export function createMjaiHandTracker() {
  let state = null;

  function reset() {
    state = null;
  }

  function initFromHand(mine, handKey) {
    const match = mine?.match;
    const hand = match?.hand;
    const mySeat = Number(mine?.seat);
    const players = hand?.players || [];
    const me = players[mySeat];
    if (!me || !Array.isArray(me.hand)) {
      state = { handKey, valid: false, events: [] };
      return;
    }

    // Only build a lossless stream if we caught the very start of the hand (no melds yet, <=1 discard per opp, 0 by us)
    const anyMelds = players.some(p => (p?.melds?.length || 0) > 0);
    const myRiverLen = me.river?.length || 0;
    const maxOppRiver = Math.max(0, ...players.map((p, idx) => (idx === mySeat ? 0 : (p?.river?.length || 0))));
    if (anyMelds || myRiverLen > 0 || maxOppRiver > 1) {
      state = { handKey, valid: false, events: [] };
      return;
    }

    const baseHand = me.hand.map(Number);
    let initialDrawn = null;
    if (hand.stage === "discard" && Number(hand.turn) === mySeat && baseHand.length === 14) {
      if (me.drawn != null && baseHand.includes(Number(me.drawn))) {
        initialDrawn = Number(me.drawn);
        baseHand.splice(baseHand.indexOf(initialDrawn), 1);
      } else {
        initialDrawn = baseHand.pop();
      }
    }
    if (baseHand.length !== 13) {
      state = { handKey, valid: false, events: [] };
      return;
    }

    const oya = Number(hand.dealer ?? 0);
    const doraInds = Array.isArray(hand.doraIndicators) && hand.doraIndicators.length ? hand.doraIndicators : [0];
    const scores = Array.from({ length: 4 }, (_, i) => Number(match.seats?.[i]?.points ?? 25000));
    const tehais = Array.from({ length: 4 }, (_, i) => (i === mySeat ? baseHand.map(pqTileToMjai) : Array(13).fill("?")));

    const events = [
      { type: "start_game" },
      {
        type: "start_kyoku",
        bakaze: MJAI_WINDS[Number(hand.roundWind ?? 0) % 4] || "E",
        dora_marker: pqTileToMjai(doraInds[0]),
        kyoku: Number(hand.kyoku ?? 0) + 1,
        honba: Number(hand.honba ?? 0),
        kyotaku: Math.max(0, Math.floor(Number(match.pot ?? 0) / 1000)),
        oya,
        scores,
        tehais,
      },
    ];

    state = {
      handKey,
      mySeat,
      valid: true,
      events,
      seenRiverLen: [0, 0, 0, 0],
      seenMeldLen: [0, 0, 0, 0],
      seenDoraLen: 1,
      riichiSent: [false, false, false, false],
      pendingReachAccept: [false, false, false, false],
      skipNextTsumo: [false, false, false, false],
      myTsumoPending: false,
      lastActor: (oya + 3) % 4,
    };
  }

  function emitDiscard(s, r) {
    const pai = pqTileToMjai(r.t);
    const isMe = s === state.mySeat;
    if (state.skipNextTsumo[s]) {
      state.skipNextTsumo[s] = false;
    } else if (isMe) {
      if (!state.myTsumoPending) {
        state.events.push({ type: "tsumo", actor: s, pai });
      }
      state.myTsumoPending = false;
    } else {
      state.events.push({ type: "tsumo", actor: s, pai: "?" });
    }

    const declRiichi = Boolean(r.riichi) && !state.riichiSent[s];
    if (declRiichi) {
      state.events.push({ type: "reach", actor: s });
      state.riichiSent[s] = true;
      state.pendingReachAccept[s] = true;
    }
    state.events.push({
      type: "dahai",
      actor: s,
      pai,
      tsumogiri: Boolean(r.tsumogiri),
    });
    if (state.pendingReachAccept[s] && !r.taken) {
      state.events.push({ type: "reach_accepted", actor: s });
      state.pendingReachAccept[s] = false;
    }
    state.seenRiverLen[s] += 1;
    state.lastActor = s;
  }

  function ingest(mine) {
    const match = mine?.match;
    const hand = match?.hand;
    if (!match || !hand || mine.rules !== "jp") return null;
    const handKey = `${mine.id}:${match.handNo}:${hand.roundWind}:${hand.kyoku}:${hand.honba}`;
    if (!state || state.handKey !== handKey) {
      initFromHand(mine, handKey);
    }
    if (!state?.valid) return null;

    const mySeat = state.mySeat;
    const players = hand.players || [];
    let guard = 0;

    while (guard++ < 40) {
      // Check for any newly appeared meld first (match it to its triggering `taken` river tile!)
      let meldSeat = -1;
      for (let off = 1; off <= 4; off++) {
        const s = (state.lastActor + off) % 4;
        if ((players[s]?.melds?.length || 0) > state.seenMeldLen[s]) {
          meldSeat = s;
          break;
        }
      }

      if (meldSeat >= 0) {
        const meld = players[meldSeat].melds[state.seenMeldLen[meldSeat]];
        const parsed = splitPlaypqMeldForMjai(meld);

        if (parsed.type === "ankan" || parsed.type === "kakan") {
          // Flush any pending river tiles before meldSeat's turn
          let flushes = 0;
          while (flushes++ < 4) {
            const nextSeat = (state.lastActor + 1) % 4;
            if (nextSeat === meldSeat) break;
            const rv = players[nextSeat]?.river || [];
            if (rv.length > state.seenRiverLen[nextSeat]) {
              emitDiscard(nextSeat, rv[state.seenRiverLen[nextSeat]]);
            } else {
              break;
            }
          }
          if (meldSeat !== mySeat) {
            state.events.push({ type: "tsumo", actor: meldSeat, pai: "?" });
          } else if (!state.myTsumoPending) {
            state.events.push({ type: "tsumo", actor: meldSeat, pai: parsed.pai });
          } else {
            state.myTsumoPending = false;
          }
          if (parsed.type === "ankan") {
            state.events.push({ type: "ankan", actor: meldSeat, consumed: parsed.consumed });
          } else {
            state.events.push({ type: "kakan", actor: meldSeat, pai: parsed.pai, consumed: parsed.consumed });
          }
          state.seenMeldLen[meldSeat] += 1;
          state.lastActor = meldSeat;
          continue;
        }

        // Open call (chi / pon / daiminkan): find the seat whose next unseen `taken` discard matches `calledRaw`
        let callerFrom = -1;
        for (let off = 1; off <= 4; off++) {
          const s = (state.lastActor + off) % 4;
          if (s === meldSeat) continue;
          const rv = players[s]?.river || [];
          const nextR = rv[state.seenRiverLen[s]];
          if (nextR && nextR.taken && (parsed.calledRaw == null || Number(nextR.t) === parsed.calledRaw)) {
            callerFrom = s;
            break;
          }
        }
        if (callerFrom < 0) {
          // Could not uniquely identify source discard -> fall back to snapshot reconstruction cleanly
          state.valid = false;
          return null;
        }

        // Flush any turns between lastActor and callerFrom first
        let flushes = 0;
        while (flushes++ < 4) {
          const nextSeat = (state.lastActor + 1) % 4;
          const rv = players[nextSeat]?.river || [];
          if (rv.length > state.seenRiverLen[nextSeat]) {
            emitDiscard(nextSeat, rv[state.seenRiverLen[nextSeat]]);
            if (nextSeat === callerFrom) break;
          } else {
            break;
          }
        }
        if (state.lastActor !== callerFrom) {
          state.valid = false;
          return null;
        }

        state.events.push({
          type: parsed.type,
          actor: meldSeat,
          target: callerFrom,
          pai: parsed.pai,
          consumed: parsed.consumed,
        });
        if (state.pendingReachAccept[callerFrom]) {
          state.events.push({ type: "reach_accepted", actor: callerFrom });
          state.pendingReachAccept[callerFrom] = false;
        }
        state.seenMeldLen[meldSeat] += 1;
        state.lastActor = meldSeat;
        if (parsed.type === "chi" || parsed.type === "pon") {
          state.skipNextTsumo[meldSeat] = true;
        }
        continue;
      }

      // Otherwise advance next clockwise river discard
      let advanced = false;
      for (let off = 1; off <= 4; off++) {
        const s = (state.lastActor + off) % 4;
        const rv = players[s]?.river || [];
        if (rv.length > state.seenRiverLen[s]) {
          // Hold back the final claim discard ONLY if we're not supposed to emit reach_accepted yet
          emitDiscard(s, rv[state.seenRiverLen[s]]);
          advanced = true;
          break;
        }
      }
      if (!advanced) break;
    }

    // Emit any newly flipped kan dora indicators
    const doraInds = Array.isArray(hand.doraIndicators) ? hand.doraIndicators : [];
    while (state.seenDoraLen < doraInds.length) {
      state.events.push({ type: "dora", dora_marker: pqTileToMjai(doraInds[state.seenDoraLen]) });
      state.seenDoraLen += 1;
    }

    // Emit our own live draw when it's our discard turn (and we didn't just chi/pon!)
    const me = players[mySeat];
    if (
      hand.stage === "discard" &&
      Number(hand.turn) === mySeat &&
      me?.drawn != null &&
      !state.myTsumoPending &&
      !state.skipNextTsumo[mySeat]
    ) {
      state.events.push({ type: "tsumo", actor: mySeat, pai: pqTileToMjai(me.drawn) });
      state.myTsumoPending = true;
    }

    return state.events.slice();
  }

  function getEvents() {
    return state?.valid ? state.events.slice() : null;
  }

  return { reset, ingest, getEvents };
}

const RED_BASE = [4, 13, 22];
const NUM_LABELS = ["一", "二", "三", "四", "五", "六", "七", "八", "九"];
const SUIT_LABELS = ["萬", "筒", "索"];
const HONOR_LABELS = ["東", "南", "西", "北", "中", "發", "白"];
const TERMINALS_AND_HONORS = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
const DRAGON_TILES = [31, 32, 33];

export function baseTile(t) {
  const n = Number(t);
  return n >= 34 && n <= 36 ? RED_BASE[n - 34] : n;
}

export function isRedFive(t) {
  const n = Number(t);
  return n >= 34 && n <= 36;
}

export function isTerminalOrHonor(b) {
  if (b >= 27) return true;
  const r = b % 9;
  return r === 0 || r === 8;
}

export function isSimple(b) {
  return b >= 0 && b < 27 && b % 9 >= 1 && b % 9 <= 7;
}

export function isHonor(b) {
  return b >= 27 && b <= 33;
}

export function tileSuit(b) {
  return b < 27 ? Math.floor(b / 9) : 3;
}

export function formatTile(t) {
  const n = Number(t);
  if (isRedFive(n)) {
    const b = baseTile(n);
    return `赤${NUM_LABELS[b % 9]}${SUIT_LABELS[Math.floor(b / 9)]}`;
  }
  if (n >= 0 && n < 27) return NUM_LABELS[n % 9] + SUIT_LABELS[Math.floor(n / 9)];
  if (n >= 27 && n <= 33) return HONOR_LABELS[n - 27];
  return "?";
}

export function indicatorToDora(ind) {
  const b = baseTile(ind);
  if (b < 0 || b > 33) return -1;
  if (b < 27) {
    const suit = Math.floor(b / 9) * 9;
    return suit + ((b % 9 + 1) % 9);
  }
  if (b <= 30) {
    return 27 + ((b - 27 + 1) % 4);
  }
  // 31=中, 32=發, 33=白 -> 白(33)->發(32)->中(31)->白(33)
  if (b === 33) return 32;
  if (b === 32) return 31;
  return 33;
}

export function buildCounts34(tiles) {
  const c = new Int8Array(34);
  for (const t of tiles || []) {
    const b = baseTile(t);
    if (b >= 0 && b < 34) c[b]++;
  }
  return c;
}

// ============================================================================
// Exact Shanten Calculator (Standard + Chiitoitsu + Kokushi)
// ============================================================================

export function calcStandardShanten(counts34, openMelds = 0) {
  const c = Int8Array.from(counts34);
  const needMelds = 4 - openMelds;
  let best = 8 - openMelds * 2;

  function scanTaatsu(idx, melds, taatsu, hasPair) {
    // Upper bound on remaining taatsu we can use
    const maxTaatsu = needMelds - melds;
    const effTaatsu = taatsu > maxTaatsu ? maxTaatsu : taatsu;
    const cur = 8 - openMelds * 2 - melds * 2 - effTaatsu - (hasPair ? 1 : 0);
    if (cur < best) best = cur;
    if (taatsu >= maxTaatsu) return;

    // Lower bound pruning: even if every remaining needed slot becomes a taatsu
    while (idx < 34 && c[idx] === 0) idx++;
    if (idx >= 34) return;

    // Pair as taatsu
    if (c[idx] >= 2) {
      c[idx] -= 2;
      scanTaatsu(idx, melds, taatsu + 1, hasPair);
      c[idx] += 2;
    }
    // Suit proto-runs
    if (idx < 27) {
      const r = idx % 9;
      if (r <= 7 && c[idx + 1] > 0) {
        c[idx]--;
        c[idx + 1]--;
        scanTaatsu(idx, melds, taatsu + 1, hasPair);
        c[idx]++;
        c[idx + 1]++;
      }
      if (r <= 6 && c[idx + 2] > 0) {
        c[idx]--;
        c[idx + 2]--;
        scanTaatsu(idx, melds, taatsu + 1, hasPair);
        c[idx]++;
        c[idx + 2]++;
      }
    }
    // Skip idx
    scanTaatsu(idx + 1, melds, taatsu, hasPair);
  }

  function scanMelds(idx, melds, hasPair) {
    // Quick bound: at best we can turn remaining melds into taatsu
    if (8 - openMelds * 2 - melds * 2 - (needMelds - melds) - (hasPair ? 1 : 0) < best) {
      scanTaatsu(0, melds, 0, hasPair);
    }
    if (melds >= needMelds) return;

    while (idx < 34 && c[idx] === 0) idx++;
    if (idx >= 34) return;

    // Triplet (kotsu)
    if (c[idx] >= 3) {
      c[idx] -= 3;
      scanMelds(idx, melds + 1, hasPair);
      c[idx] += 3;
    }
    // Sequence (shuntsu)
    if (idx < 27 && idx % 9 <= 6 && c[idx + 1] > 0 && c[idx + 2] > 0) {
      c[idx]--;
      c[idx + 1]--;
      c[idx + 2]--;
      scanMelds(idx, melds + 1, hasPair);
      c[idx]++;
      c[idx + 1]++;
      c[idx + 2]++;
    }
    // Skip idx
    scanMelds(idx + 1, melds, hasPair);
  }

  // First try without extracting a head (handles 0-pair hands or headless taatsu)
  scanMelds(0, 0, false);

  // Try each possible head (jantou)
  for (let i = 0; i < 34; i++) {
    if (c[i] >= 2) {
      c[i] -= 2;
      scanMelds(0, 0, true);
      c[i] += 2;
    }
  }
  return best;
}

export function calcChiitoiShanten(counts34) {
  let pairs = 0;
  let kinds = 0;
  for (let i = 0; i < 34; i++) {
    if (counts34[i] >= 1) kinds++;
    if (counts34[i] >= 2) pairs++;
  }
  return 6 - pairs + Math.max(0, 7 - kinds);
}

export function calcKokushiShanten(counts34) {
  let unique = 0;
  let hasPair = 0;
  for (const idx of TERMINALS_AND_HONORS) {
    if (counts34[idx] >= 1) {
      unique++;
      if (counts34[idx] >= 2) hasPair = 1;
    }
  }
  return 13 - unique - hasPair;
}

export function calcShanten(counts34, openMelds = 0) {
  const standard = calcStandardShanten(counts34, openMelds);
  if (openMelds > 0) {
    return { shanten: standard, standard, chiitoi: 99, kokushi: 99 };
  }
  const chiitoi = calcChiitoiShanten(counts34);
  const kokushi = calcKokushiShanten(counts34);
  return {
    shanten: Math.min(standard, chiitoi, kokushi),
    standard,
    chiitoi,
    kokushi,
  };
}

// ============================================================================
// Visible Tile Tracking & Ukeire (Live Acceptance)
// ============================================================================

export function computeLiveTiles(handState, mySeat) {
  const live = new Int8Array(34).fill(4);
  const players = handState?.players || [];

  for (const ind of handState?.doraIndicators || []) {
    const b = baseTile(ind);
    if (b >= 0 && b < 34 && live[b] > 0) live[b]--;
  }

  for (let s = 0; s < players.length; s++) {
    const p = players[s];
    if (!p) continue;
    if (s === mySeat && Array.isArray(p.hand)) {
      for (const t of p.hand) {
        const b = baseTile(t);
        if (b >= 0 && b < 34 && live[b] > 0) live[b]--;
      }
    }
    for (const r of p.river || []) {
      if (r && !r.taken) {
        const b = baseTile(r.t);
        if (b >= 0 && b < 34 && live[b] > 0) live[b]--;
      }
    }
    for (const m of p.melds || []) {
      for (const t of m?.tiles || []) {
        const b = baseTile(t);
        if (b >= 0 && b < 34 && live[b] > 0) live[b]--;
      }
    }
  }
  return live;
}

export function computeUkeire(counts34, openMelds, liveTiles) {
  const base = calcShanten(counts34, openMelds);
  const shanten = base.shanten;
  let total = 0;
  const waits = [];
  const c = Int8Array.from(counts34);

  for (let t = 0; t < 34; t++) {
    if (c[t] >= 4) continue;
    const rem = liveTiles ? liveTiles[t] : 4 - c[t];
    if (rem <= 0) continue;
    c[t]++;
    const next = calcShanten(c, openMelds).shanten;
    c[t]--;
    if (next < shanten) {
      total += rem;
      waits.push({ tile: t, remaining: rem });
    }
  }
  return { shanten, base, total, waits };
}

// ============================================================================
// Hand Value, Dora & Yaku Potential Evaluation
// ============================================================================

export function getYakuhaiSet(roundWind = 0, seatWind = 0) {
  const set = new Set(DRAGON_TILES);
  if (roundWind >= 0 && roundWind <= 3) set.add(27 + roundWind);
  if (seatWind >= 0 && seatWind <= 3) set.add(27 + seatWind);
  return set;
}

export function countDoraInTiles(tiles, melds, doraIndicators) {
  const doraMap = new Int8Array(34);
  for (const ind of doraIndicators || []) {
    const d = indicatorToDora(ind);
    if (d >= 0 && d < 34) doraMap[d]++;
  }
  let total = 0;
  const check = t => {
    const b = baseTile(t);
    if (b >= 0 && b < 34) total += doraMap[b];
    if (isRedFive(t)) total += 1;
  };
  for (const t of tiles || []) check(t);
  for (const m of melds || []) {
    for (const t of m?.tiles || []) check(t);
  }
  return total;
}

export function evaluateYakuContext(handTiles, melds, roundWind, seatWind) {
  const counts = buildCounts34(handTiles);
  const yakuhaiSet = getYakuhaiSet(roundWind, seatWind);

  let yakuhaiTriplets = 0;
  let yakuhaiPairs = 0;
  let allMeldsSimple = true;
  let allMeldsTriplet = true;
  const meldSuits = new Set();
  let meldHasHonor = false;

  for (const m of melds || []) {
    const tiles = (m?.tiles || []).map(baseTile);
    if (m.type === "chi") allMeldsTriplet = false;
    for (const b of tiles) {
      if (!isSimple(b)) allMeldsSimple = false;
      if (isHonor(b)) meldHasHonor = true;
      else meldSuits.add(tileSuit(b));
    }
    if ((m.type === "pon" || m.type === "minkan" || m.type === "kakan" || m.type === "ankan") && tiles.length > 0) {
      const b = tiles[0];
      if (yakuhaiSet.has(b)) {
        yakuhaiTriplets += (b === 27 + roundWind && b === 27 + seatWind) ? 2 : 1;
      }
    }
  }

  for (const y of yakuhaiSet) {
    if (counts[y] >= 3) {
      yakuhaiTriplets += (y === 27 + roundWind && y === 27 + seatWind) ? 2 : 1;
    } else if (counts[y] === 2) {
      yakuhaiPairs++;
    }
  }

  let nonSimpleCount = 0;
  const suitCounts = [0, 0, 0];
  let honorCount = 0;
  let pairOrTripletCount = 0;
  for (let i = 0; i < 34; i++) {
    if (counts[i] === 0) continue;
    if (!isSimple(i)) nonSimpleCount += counts[i];
    if (i < 27) suitCounts[Math.floor(i / 9)] += counts[i];
    else honorCount += counts[i];
    if (counts[i] >= 2) pairOrTripletCount++;
  }

  // Dominant flush suit
  let bestFlushSuit = -1;
  let bestFlushTiles = 0;
  for (let s = 0; s < 3; s++) {
    if (meldSuits.size > 1 || (meldSuits.size === 1 && !meldSuits.has(s))) continue;
    const meldTileCount = (melds || []).filter(m => (m?.tiles || []).some(t => tileSuit(baseTile(t)) === s)).length * 3;
    const tot = suitCounts[s] + meldTileCount;
    if (tot > bestFlushTiles) {
      bestFlushTiles = tot;
      bestFlushSuit = s;
    }
  }
  const honorMeldCount = (melds || []).filter(m => (m?.tiles || []).some(t => isHonor(baseTile(t)))).length * 3;
  const honitsuTiles = bestFlushSuit >= 0 ? bestFlushTiles + honorCount + honorMeldCount : 0;
  const chinitsuTiles = (bestFlushSuit >= 0 && !meldHasHonor) ? bestFlushTiles : 0;

  const tanyaoClean = allMeldsSimple && nonSimpleCount === 0;
  const tanyaoClose = allMeldsSimple && nonSimpleCount <= 2;
  const guaranteedOpenYaku =
    yakuhaiTriplets > 0 ||
    tanyaoClean ||
    (bestFlushSuit >= 0 && honitsuTiles >= 13 && (melds?.length || 0) > 0 && suitCounts.every((cnt, idx) => idx === bestFlushSuit || cnt === 0));

  return {
    yakuhaiSet,
    yakuhaiTriplets,
    yakuhaiPairs,
    tanyaoClean,
    tanyaoClose,
    nonSimpleCount,
    allMeldsSimple,
    allMeldsTriplet,
    pairOrTripletCount,
    bestFlushSuit,
    honitsuTiles,
    chinitsuTiles,
    guaranteedOpenYaku,
  };
}

// ============================================================================
// Opponent Threat & Tile Danger Model (Betaori / Push-Fold)
// ============================================================================

export function analyzeOpponentThreats(handState, mySeat, liveTiles) {
  const players = handState?.players || [];
  const threats = [];

  for (let s = 0; s < players.length; s++) {
    if (s === mySeat) continue;
    const p = players[s];
    if (!p) continue;
    const river = p.river || [];
    const melds = p.melds || [];
    const isRiichi = Boolean(p.riichi);
    const openMeldCount = melds.length;

    // Build genbutsu set (100% safe tiles against this opponent)
    const genbutsu = new Set();
    let riichiIdx = -1;
    for (let i = 0; i < river.length; i++) {
      genbutsu.add(baseTile(river[i].t));
      if (river[i].riichi && riichiIdx < 0) riichiIdx = i;
    }

    // If opponent is in Riichi, any tile discarded by OTHER seats AFTER their riichi turn
    // is also 100% safe (riichi-furiten rule). We conservatively estimate by river length >= riichiIdx + 1.
    if (isRiichi && riichiIdx >= 0) {
      const oppTurnsAfter = river.length - 1 - riichiIdx;
      for (let other = 0; other < players.length; other++) {
        if (other === s) continue;
        const oRiver = players[other]?.river || [];
        // The last `oppTurnsAfter` tiles of other players were definitely discarded after riichi!
        const safeTail = Math.min(oRiver.length, Math.max(0, oppTurnsAfter));
        for (let k = oRiver.length - safeTail; k < oRiver.length; k++) {
          genbutsu.add(baseTile(oRiver[k].t));
        }
      }
    }

    // Detect flush threat from open melds
    let threatLevel = 0;
    if (isRiichi) {
      threatLevel = 3; // Highest threat
    } else if (openMeldCount >= 3) {
      threatLevel = 2;
    } else if (openMeldCount === 2 && (handState?.wallCount ?? 70) <= 36) {
      threatLevel = 1;
    }

    if (threatLevel > 0) {
      threats.push({
        seat: s,
        isRiichi,
        openMeldCount,
        threatLevel,
        genbutsu,
        melds,
      });
    }
  }

  return threats;
}

export function calcTileDanger(tile, threats, handState, liveTiles) {
  if (!threats || threats.length === 0) return 0;
  const b = baseTile(tile);
  const doraSet = new Set((handState?.doraIndicators || []).map(indicatorToDora));
  const isDoraTile = doraSet.has(b) || isRedFive(tile);
  const rem = liveTiles ? liveTiles[b] : 2;

  let totalDanger = 0;

  for (const th of threats) {
    // 100% Genbutsu!
    if (th.genbutsu.has(b)) continue;

    const weight = th.isRiichi ? 1.0 : th.threatLevel === 2 ? 0.5 : 0.25;
    let d = 50;

    if (isHonor(b)) {
      // Honor tiles can only lose to tanki or shanpon (impossible for ryanmen)
      if (rem === 0) d = 3; // 4th copy (can only be tanki wait, almost impossible)
      else if (rem === 1) d = 10; // 3rd copy (tanki only)
      else if (rem === 2) d = 24;
      else d = 36; // Live honor (all 4 unseen)
    } else {
      const suit = Math.floor(b / 9) * 9;
      const r = b % 9; // 0..8 -> 1..9

      // Base danger by rank (middle tiles 4,5,6 are most dangerous)
      const rankBase = [24, 38, 52, 64, 68, 64, 52, 38, 24][r];
      d = rankBase;

      // Suji reduction (against riichi/meld threats)
      const g = th.genbutsu;
      const hasSujiLow = r >= 3 && g.has(suit + r - 3);
      const hasSujiHigh = r <= 5 && g.has(suit + r + 3);
      if (r === 0 || r === 8) {
        if (hasSujiLow || hasSujiHigh) d *= 0.42;
      } else if (r === 1 || r === 7) {
        if (hasSujiLow || hasSujiHigh) d *= 0.55;
      } else if (r === 2 || r === 6) {
        if (hasSujiLow || hasSujiHigh) d *= 0.65;
      } else {
        // 4, 5, 6 need double-suji for strong reduction
        if (hasSujiLow && hasSujiHigh) d *= 0.45;
        else if (hasSujiLow || hasSujiHigh) d *= 0.82;
      }

      // Kabe / No-chance check (all 4 copies of blocking tile visible -> rem === 0)
      if (liveTiles) {
        if (r === 0 && liveTiles[suit + 1] === 0) d *= 0.35; // 4x2 visible -> 1 is no-chance
        if (r === 0 && liveTiles[suit + 2] === 0) d *= 0.55;
        if (r === 1 && liveTiles[suit + 2] === 0) d *= 0.45; // 4x3 visible -> 2 is no-chance
        if (r === 8 && liveTiles[suit + 7] === 0) d *= 0.35; // 4x8 visible -> 9 is no-chance
        if (r === 8 && liveTiles[suit + 6] === 0) d *= 0.55;
        if (r === 7 && liveTiles[suit + 6] === 0) d *= 0.45; // 4x7 visible -> 8 is no-chance
      }
    }

    if (isDoraTile) d *= 1.35;
    totalDanger += d * weight;
  }

  return totalDanger;
}

// ============================================================================
// Discard Value Scoring (Attack + Efficiency + Shape + Defense)
// ============================================================================

function shapeBonus(counts34, handTiles, doraSet, yakuhaiSet, yakuCtx) {
  let score = 0;

  // Keep dora & red 5s
  for (const t of handTiles) {
    const b = baseTile(t);
    if (isRedFive(t)) score += 26;
    if (doraSet.has(b)) score += 24;
  }

  // Keep yakuhai pairs/triplets
  for (const y of yakuhaiSet) {
    if (counts34[y] >= 3) score += 28;
    else if (counts34[y] === 2) score += 12;
  }

  // Favor connected middle tiles (3-7) & ryanmen over isolated terminals/honors
  for (let i = 0; i < 34; i++) {
    const cnt = counts34[i];
    if (cnt === 0) continue;
    if (i >= 27) {
      if (cnt === 1) score -= yakuhaiSet.has(i) ? 4 : 11;
    } else {
      const r = i % 9;
      const hasLeft1 = r >= 1 && counts34[i - 1] > 0;
      const hasRight1 = r <= 7 && counts34[i + 1] > 0;
      const hasLeft2 = r >= 2 && counts34[i - 2] > 0;
      const hasRight2 = r <= 6 && counts34[i + 2] > 0;
      const connected = hasLeft1 || hasRight1 || hasLeft2 || hasRight2 || cnt >= 2;
      if (!connected) {
        // Isolated tiles: 1/9 worst, 2/8 bad, 3-7 better
        score -= (r === 0 || r === 8) ? 9 : (r === 1 || r === 7) ? 5 : 1;
      } else {
        // Ryanmen bonus (2-3..7-8)
        if (r >= 1 && r <= 6 && hasRight1) score += 4;
      }
    }
  }

  // Tanyao / Honitsu alignment bonuses
  if (yakuCtx.tanyaoClean) score += 16;
  else if (yakuCtx.tanyaoClose) score += 6;
  if (yakuCtx.honitsuTiles >= 10) score += (yakuCtx.honitsuTiles - 9) * 8;
  if (yakuCtx.chinitsuTiles >= 10) score += (yakuCtx.chinitsuTiles - 9) * 10;

  return score;
}

function estimateAttackScore(remainingTiles, melds, handState, mySeat, liveTiles, myRiverSet) {
  const counts = buildCounts34(remainingTiles);
  const openMelds = melds.length;
  const uk = computeUkeire(counts, openMelds, liveTiles);
  const seatWind = ((mySeat - (handState?.dealer ?? 0)) % 4 + 4) % 4;
  const roundWind = handState?.roundWind ?? 0;
  const doraSet = new Set((handState?.doraIndicators || []).map(indicatorToDora));
  const yakuCtx = evaluateYakuContext(remainingTiles, melds, roundWind, seatWind);
  const doraCount = countDoraInTiles(remainingTiles, melds, handState?.doraIndicators);

  // Shanten is the dominant term (-1000 per shanten)
  let score = -uk.shanten * 1000;

  // Live tile acceptance (ukeire) is the #2 dominant term
  score += uk.total * (uk.shanten === 0 ? 34 : uk.shanten === 1 ? 15 : 9);

  // Extra bonus for multiple distinct wait types (e.g. ryanmen vs kanchan)
  score += uk.waits.length * (uk.shanten === 0 ? 14 : 4);

  // Furiten penalty when tenpai!
  let isFuriten = false;
  if (uk.shanten === 0 && myRiverSet) {
    for (const w of uk.waits) {
      if (myRiverSet.has(w.tile)) {
        isFuriten = true;
        break;
      }
    }
    if (isFuriten) score -= 240;
  }

  // If open hand has NO guaranteed yaku yet, heavily penalize dead-end tenpai!
  if (openMelds > 0 && uk.shanten === 0 && !yakuCtx.guaranteedOpenYaku) {
    // Check if at least one wait completes a yaku (e.g. yakuhai/tanyao/honitsu)
    const hasYakuWait = uk.waits.some(w => {
      const test = [...remainingTiles, w.tile];
      const ctx = evaluateYakuContext(test, melds, roundWind, seatWind);
      return ctx.guaranteedOpenYaku;
    });
    if (!hasYakuWait) score -= 700;
  }

  // Shape, dora, and yaku value bonus
  score += shapeBonus(counts, remainingTiles, doraSet, yakuCtx.yakuhaiSet, yakuCtx);

  return {
    score,
    shanten: uk.shanten,
    ukeire: uk.total,
    waits: uk.waits,
    isFuriten,
    doraCount,
    yakuCtx,
  };
}

// ============================================================================
// Main Decision Entrypoint: chooseMahjongAction(match, mySeat, options)
// ============================================================================

export function chooseMahjongAction(match, mySeat, options = {}) {
  const legal = Array.isArray(match?.legal) ? match.legal : [];
  if (legal.length === 0) return null;
  if (legal.length === 1) return { action: legal[0], reason: "唯一合法動作" };

  const strategy = MAHJONG_STRATEGIES.includes(options.strategy) ? options.strategy : "balanced";
  const handState = match.hand || {};
  const me = handState.players?.[mySeat];
  const myHand = Array.isArray(me?.hand) ? me.hand.slice() : [];
  const myMelds = Array.isArray(me?.melds) ? me.melds : [];
  const openMelds = myMelds.length;
  const wallCount = Number(handState.wallCount ?? 70);
  const seatWind = ((mySeat - (handState.dealer ?? 0)) % 4 + 4) % 4;
  const roundWind = Number(handState.roundWind ?? 0);

  // 1. ALWAYS WIN (Tsumo / Ron / Chankan)
  const winAct = legal.find(a => a.type === "win");
  if (winAct) {
    return { action: winAct, reason: handState.stage === "discard" ? "自摸和牌！" : "榮和！" };
  }

  const liveTiles = computeLiveTiles(handState, mySeat);
  const threats = analyzeOpponentThreats(handState, mySeat, liveTiles);
  const riichiOpps = threats.filter(t => t.isRiichi);
  const hasRiichiThreat = riichiOpps.length > 0;
  const myRiverSet = new Set((me?.river || []).map(r => baseTile(r.t)));

  // ========================================================================
  // STAGE A: CLAIM STAGE (Pon / Chi / Minkan / Pass)
  // ========================================================================
  if (handState.stage === "claim") {
    const passAct = legal.find(a => a.type === "pass");
    const claimTile = handState.claim?.tile;
    if (claimTile == null) return { action: passAct || legal[0], reason: "過牌" };

    const curCounts = buildCounts34(myHand);
    const curUk = computeUkeire(curCounts, openMelds, liveTiles);
    const curShanten = curUk.shanten;
    const curDora = countDoraInTiles(myHand, myMelds, handState.doraIndicators);
    const curYaku = evaluateYakuContext(myHand, myMelds, roundWind, seatWind);

    // Defensive posture check: don't open into opponent Riichi unless reaching strong tenpai!
    let bestCall = null;
    let bestCallScore = 0;
    let bestCallReason = "";

    for (const act of legal) {
      if (act.type !== "pon" && act.type !== "chi" && act.type !== "minkan") continue;
      // Almost never minkan (feeds kan-dora, removes hand flexibility)
      if (act.type === "minkan") continue;

      const use = Array.isArray(act.use) ? act.use : [];
      // Build post-call hand & melds
      const postHand = myHand.slice();
      let validRemove = true;
      for (const u of use) {
        const idx = postHand.indexOf(u);
        if (idx < 0) { validRemove = false; break; }
        postHand.splice(idx, 1);
      }
      if (!validRemove) continue;

      const newMeld = { type: act.type, tiles: [...use, claimTile] };
      const postMelds = [...myMelds, newMeld];
      const postYaku = evaluateYakuContext(postHand, postMelds, roundWind, seatWind);
      const postDora = countDoraInTiles(postHand, postMelds, handState.doraIndicators);

      // Evaluate best post-call discard
      const seenDiscardBase = new Set();
      let bestAfter = null;
      for (let i = 0; i < postHand.length; i++) {
        const dt = postHand[i];
        // Kuikae rough filter: cannot discard exact same baseTile as claimTile after pon/chi
        if (baseTile(dt) === baseTile(claimTile)) continue;
        // Prefer keeping red 5 if we have normal 5
        const key = `${baseTile(dt)}:${isRedFive(dt) ? 1 : 0}`;
        if (seenDiscardBase.has(key)) continue;
        seenDiscardBase.add(key);

        const remHand = postHand.slice(0, i).concat(postHand.slice(i + 1));
        const ev = estimateAttackScore(remHand, postMelds, handState, mySeat, liveTiles, myRiverSet);
        const danger = calcTileDanger(dt, threats, handState, liveTiles);
        const eff = ev.score - danger * (hasRiichiThreat ? 4 : 0.4);
        if (!bestAfter || eff > bestAfter.eff) {
          bestAfter = { ...ev, discard: dt, danger, eff };
        }
      }
      if (!bestAfter) continue;

      // Must improve shanten — EXCEPT strong headless Yakuhai Pon (1-shanten -> 1-shanten with >= 16 live outs!)
      const shantenGain = curShanten - bestAfter.shanten;
      const isYakuhaiCall = act.type === "pon" && curYaku.yakuhaiSet.has(baseTile(claimTile));
      const isStrongHeadlessYakuhai =
        isYakuhaiCall && shantenGain === 0 && bestAfter.shanten === 1 && bestAfter.ukeire >= 16;
      if (shantenGain <= 0 && !isStrongHeadlessYakuhai) continue;

      // Verify valid yaku path!
      const hasSolidYaku =
        bestAfter.yakuCtx.yakuhaiTriplets > 0 ||
        bestAfter.yakuCtx.tanyaoClean ||
        bestAfter.yakuCtx.honitsuTiles >= 12 ||
        (bestAfter.yakuCtx.allMeldsTriplet && bestAfter.yakuCtx.pairOrTripletCount >= 4 && postDora >= 1);

      const hasReasonableYakuPath =
        hasSolidYaku ||
        (bestAfter.yakuCtx.tanyaoClose && bestAfter.shanten <= 1) ||
        (bestAfter.yakuCtx.yakuhaiPairs >= 1 && bestAfter.shanten <= 1 && postDora >= 2);

      if (!hasReasonableYakuPath) continue;

      // If opponent declared Riichi, ONLY call if it reaches non-furiten Tenpai with safe-ish discard!
      if (hasRiichiThreat) {
        if (bestAfter.shanten > 0 || bestAfter.isFuriten) continue;
        if (bestAfter.ukeire < 3 && postDora < 2) continue;
        if (bestAfter.danger > (strategy === "aggressive" ? 45 : 22)) continue;
      }

      // Calling threshold depends on strategy & whether hand is already open
      let shouldCall = false;
      if (openMelds > 0) {
        // Already open: aggressively advance toward tenpai if yaku stays intact
        shouldCall = (shantenGain >= 1 || isStrongHeadlessYakuhai) && (hasSolidYaku || bestAfter.shanten <= 1);
      } else {
        // Closed hand: opening forfeits Riichi/Menzen Tsumo/Pinfu/Ura, so require real speed/value gain!
        if (bestAfter.shanten === 0 && hasSolidYaku && !bestAfter.isFuriten && bestAfter.ukeire >= 3) {
          // Instant tenpai with guaranteed yaku!
          shouldCall = postDora >= 1 || isYakuhaiCall || wallCount <= 42 || strategy === "aggressive";
        } else if (isYakuhaiCall && bestAfter.shanten <= 2) {
          // Yakuhai Pon: great speed-up, especially with dora or 1-shanten
          shouldCall = bestAfter.shanten <= 1 || postDora >= 1 || strategy !== "defensive";
        } else if (bestAfter.yakuCtx.tanyaoClean && bestAfter.shanten <= 1) {
          // Kuitan to 1-shanten / tenpai
          const minDora = strategy === "aggressive" ? 0 : strategy === "balanced" ? 1 : 2;
          shouldCall = postDora >= minDora || (wallCount <= 30 && bestAfter.shanten === 0);
        } else if (bestAfter.yakuCtx.honitsuTiles >= 12 && bestAfter.shanten <= 1) {
          shouldCall = true;
        }
      }

      if (!shouldCall) continue;

      // Prefer calling with red 5 inside meld if available (+1 han locked in), and maximize post-call EV
      const redBonus = use.some(isRedFive) ? 40 : 0;
      const callScore = shantenGain * 500 + bestAfter.ukeire * 12 + postDora * 60 + redBonus - bestAfter.danger * 2;
      if (callScore > bestCallScore) {
        bestCallScore = callScore;
        bestCall = act;
        bestCallReason = `${act.type === "pon" ? "碰" : "吃"} ${formatTile(claimTile)}（${bestAfter.shanten === 0 ? "聽牌" : `${bestAfter.shanten}向聽`}，進張 ${bestAfter.ukeire}）`;
      }
    }

    if (bestCall) return { action: bestCall, reason: bestCallReason };
    return { action: passAct || legal[0], reason: "過牌保留門清／進張" };
  }

  // ========================================================================
  // STAGE B: DISCARD STAGE (Ankan / Kakan / Riichi / Discard)
  // ========================================================================

  // 2. Check Ankan / Kakan carefully
  const kakanActs = legal.filter(a => a.type === "kakan");
  const ankanActs = legal.filter(a => a.type === "ankan");

  // Only consider Kakan if NO opponent is in Riichi (avoids Chankan & feeding kan-dora)
  if (!hasRiichiThreat && kakanActs.length > 0 && wallCount >= 8) {
    const k = kakanActs[0];
    // Safe to kakan when already tenpai or high lead/low threat
    if (threats.length === 0) {
      return { action: k, reason: `加槓 ${formatTile(k.tile)}（開寶牌）` };
    }
  }
  if (ankanActs.length > 0 && wallCount >= 8) {
    // Only ankan if we're already riichi (server ensures valid waits) OR no riichi opponent AND ankan doesn't hurt shanten
    for (const a of ankanActs) {
      if (me?.riichi) {
        return { action: a, reason: `立直暗槓 ${formatTile(a.tile)}` };
      }
      if (!hasRiichiThreat) {
        const curSh = calcShanten(buildCounts34(myHand), openMelds).shanten;
        const postHand = myHand.filter(t => baseTile(t) !== baseTile(a.tile));
        const postSh = calcShanten(buildCounts34(postHand), openMelds + 1).shanten;
        if (postSh <= curSh && curSh <= 1) {
          return { action: a, reason: `暗槓 ${formatTile(a.tile)}` };
        }
      }
    }
  }

  // 3. Evaluate all legal discard actions (normal + riichi)
  const discardActs = legal.filter(a => a.type === "discard" && !a.riichi);
  const riichiActs = legal.filter(a => a.type === "discard" && a.riichi);

  // If already in Riichi, there is only 1 discard (tsumogiri)
  if (me?.riichi && discardActs.length === 1) {
    return { action: discardActs[0], reason: `立直摸切 ${formatTile(discardActs[0].tile)}` };
  }

  // Evaluate Riichi candidates first!
  let bestRiichi = null;
  for (const act of riichiActs) {
    const idx = myHand.indexOf(act.tile);
    if (idx < 0) continue;
    const remHand = myHand.slice(0, idx).concat(myHand.slice(idx + 1));
    const ev = estimateAttackScore(remHand, myMelds, handState, mySeat, liveTiles, myRiverSet);
    const danger = calcTileDanger(act.tile, threats, handState, liveTiles);
    const score = -ev.shanten * 1000 + ev.ukeire * 40 + ev.waits.length * 18 + ev.doraCount * 30 - (ev.isFuriten ? 220 : 0) - danger * 1.5;
    if (!bestRiichi || score > bestRiichi.score) {
      bestRiichi = { act, ev, danger, score };
    }
  }

  // Decide whether to declare Riichi!
  if (bestRiichi) {
    const { act, ev, danger } = bestRiichi;
    const isStrongDama = !ev.isFuriten && ev.doraCount >= 4 && ev.yakuCtx.tanyaoClean && wallCount < 20;
    const dangerousBadWait = hasRiichiThreat && ev.ukeire <= 2 && danger > 40 && strategy === "defensive";
    const badFuriten = ev.isFuriten && (ev.ukeire <= 3 || hasRiichiThreat);

    if (!isStrongDama && !dangerousBadWait && !badFuriten) {
      return {
        action: act,
        reason: `立直打 ${formatTile(act.tile)}（聽 ${ev.waits.map(w => formatTile(w.tile)).join("")} · 剩 ${ev.ukeire} 張）`,
      };
    }
  }

  // Evaluate every legal normal discard
  const candidates = [];
  for (const act of discardActs) {
    const idx = myHand.indexOf(act.tile);
    if (idx < 0) continue;
    const remHand = myHand.slice(0, idx).concat(myHand.slice(idx + 1));
    const ev = estimateAttackScore(remHand, myMelds, handState, mySeat, liveTiles, myRiverSet);
    const danger = calcTileDanger(act.tile, threats, handState, liveTiles);
    // Strong penalty for discarding red 5 if normal 5 of same suit is also discardable
    const redDiscardPenalty = isRedFive(act.tile) ? 80 : 0;
    candidates.push({ act, ev, danger, redDiscardPenalty });
  }

  if (candidates.length === 0) {
    return { action: legal[0], reason: "預設動作" };
  }

  // Find our best offensive state (minimum shanten & max ukeire)
  candidates.sort((a, b) => (b.ev.score - b.redDiscardPenalty) - (a.ev.score - a.redDiscardPenalty));
  const bestAttack = candidates[0];
  const minShanten = bestAttack.ev.shanten;
  const maxDora = bestAttack.ev.doraCount;

  // 4. Push / Fold Decision against threats (Betaori!)
  let foldMode = false;
  if (hasRiichiThreat) {
    const twoRiichi = riichiOpps.length >= 2;
    if (strategy === "defensive") {
      // Defensive: fold unless tenpai with decent wait & safe-ish push, or high-value tenpai
      foldMode = minShanten >= 1 || (twoRiichi && maxDora < 2);
    } else if (strategy === "aggressive") {
      // Aggressive: push tenpai and good 1-shanten; fold 2+ shanten or late weak 1-shanten
      foldMode = minShanten >= 2 || (minShanten === 1 && (twoRiichi || (maxDora < 1 && wallCount < 24)));
    } else {
      // Balanced (highest overall winrate & chip EV!):
      // - Push Tenpai (unless 2 riichi + bad wait + low value + high danger)
      // - Push 1-shanten ONLY if high value (2+ dora) AND strong ukeire (>= 10) AND not late game AND single riichi
      // - Fold all 2+ shanten hands immediately (saves massive deal-in points!)
      if (minShanten >= 2) {
        foldMode = true;
      } else if (minShanten === 1) {
        const worthPushingIishanten = !twoRiichi && maxDora >= 2 && bestAttack.ev.ukeire >= 10 && wallCount >= 22;
        foldMode = !worthPushingIishanten;
      } else {
        // Tenpai vs 2 riichi with weak hand and very dangerous discard -> fold
        foldMode = twoRiichi && maxDora === 0 && bestAttack.ev.ukeire <= 3 && bestAttack.danger > 45;
      }
    }
  } else if (threats.some(t => t.threatLevel >= 2) && minShanten >= 2 && wallCount < 20 && strategy !== "aggressive") {
    // Late-game opponent with 3 open melds while we are 2+ shanten -> fold
    foldMode = true;
  }

  if (foldMode) {
    // Pure Betaori: minimize danger strictly, break ties by preserving hand efficiency & keeping extra genbutsu
    candidates.sort((a, b) => {
      if (Math.abs(a.danger - b.danger) > 0.5) return a.danger - b.danger;
      // Tie-break: prefer discarding tiles we don't have pairs of (keep pairs for 2 turns of safety)
      return (b.ev.score - b.redDiscardPenalty) - (a.ev.score - a.redDiscardPenalty);
    });
    const safePick = candidates[0];
    const safeTag = safePick.danger === 0 ? "現物安牌" : safePick.danger <= 15 ? "安全牌" : "相對安全";
    return {
      action: safePick.act,
      reason: `防守棄和打 ${formatTile(safePick.act.tile)}（${safeTag} · 危險度 ${Math.round(safePick.danger)}）`,
    };
  }

  // Attack mode (with safety weighting if any opponent is threatening)
  const dangerWeight = hasRiichiThreat ? (strategy === "aggressive" ? 1.5 : 3.2) : threats.length > 0 ? 0.8 : 0.05;
  candidates.sort((a, b) => {
    const scoreA = a.ev.score - a.redDiscardPenalty - a.danger * dangerWeight;
    const scoreB = b.ev.score - b.redDiscardPenalty - b.danger * dangerWeight;
    return scoreB - scoreA;
  });

  const pick = candidates[0];
  const shLabel = pick.ev.shanten === 0
    ? `聽 ${pick.ev.waits.map(w => formatTile(w.tile)).join("")}（剩 ${pick.ev.ukeire} 張）`
    : `${pick.ev.shanten}向聽（進張 ${pick.ev.ukeire}）`;
  return {
    action: pick.act,
    reason: `打 ${formatTile(pick.act.tile)}（${shLabel}）`,
  };
}

// ============================================================================
// Match / Room Lifecycle Helpers
// ============================================================================

export function buildCreateJpRoomPayload({ tier, length = "east", privateRoom = true, password = "" } = {}) {
  const cleanLen = MAHJONG_LENGTHS.includes(length) ? length : "east";
  const pwd = privateRoom
    ? (String(password || "").trim() || `b${Math.floor(100 + Math.random() * 900)}`)
    : String(password || "").trim();
  return {
    rules: "jp",
    tier: String(tier || ""),
    length: cleanLen,
    bots: true,
    ...(pwd ? { password: pwd } : {}),
  };
}

export function summarizeJpMatchNet(match, mySeat, jpTiers, tierId) {
  const seatData = match?.seats?.[mySeat];
  if (!seatData) return { pointDelta: 0, chipDelta: 0, finalPoints: 25000, rank: 1 };
  const start = Number(seatData.start ?? 25000);
  const finalPoints = Number(seatData.points ?? seatData.stack ?? start);
  const pointDelta = finalPoints - start;
  const tierObj = (jpTiers || []).find(t => t.id === tierId);
  const perPoint = Number(tierObj?.perPoint) || 0;
  const chipDelta = perPoint > 0 ? Math.round(pointDelta * perPoint) : 0;

  const allPts = (match.seats || []).map((s, idx) => ({
    idx,
    pts: Number(s?.points ?? s?.stack ?? 25000),
  }));
  allPts.sort((a, b) => b.pts - a.pts || a.idx - b.idx);
  const rank = Math.max(1, allPts.findIndex(x => x.idx === mySeat) + 1);
  return { pointDelta, chipDelta, finalPoints, rank };
}

// ============================================================================
// Mortal Local Bridge Client (MJAI HTTP Bridge with Built-in AI Fallback)
// ============================================================================

export async function checkMortalBridge(bridgeUrl = MORTAL_BRIDGE_URL, timeoutMs = 1500) {
  const url = `${String(bridgeUrl || MORTAL_BRIDGE_URL).replace(/\/+$/, "")}/health`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: "GET", signal: ctrl.signal });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ready) {
      return { ok: false, error: data?.error || `HTTP ${res.status}`, data };
    }
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err?.name === "AbortError" ? "連線逾時" : (err?.message || "未啟動") };
  } finally {
    clearTimeout(timer);
  }
}

export async function decideWithMortalBridge(match, mySeat, options = {}) {
  const legal = Array.isArray(match?.legal) ? match.legal : [];
  if (legal.length === 0) return null;
  if (legal.length === 1) return { action: legal[0], reason: "唯一合法動作", source: "shortcut" };

  // Instant win shortcut (zero latency, 100% EV optimal in no-uma rules)
  const winAct = legal.find(a => a.type === "win");
  if (winAct) {
    return { action: winAct, reason: match?.hand?.stage === "discard" ? "自摸和牌！" : "榮和！", source: "mortal" };
  }

  const url = `${String(options.bridgeUrl || MORTAL_BRIDGE_URL).replace(/\/+$/, "")}/decide`;
  const timeoutMs = Number(options.timeoutMs) || 3500;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        mySeat: Number(mySeat),
        match,
        ...(options.meta && typeof options.meta === "object" ? { meta: options.meta } : {}),
        ...(Array.isArray(options.mjaiEvents) && options.mjaiEvents.length ? { mjaiEvents: options.mjaiEvents } : {}),
      }),
      signal: ctrl.signal,
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.ok && data.action) {
      return {
        action: data.action,
        reason: data.reason || "Mortal 決策",
        source: "mortal",
        confidence: data.confidence ?? null,
        avgMs: data.avgMs ?? null,
      };
    }
    throw new Error(data?.error || `HTTP ${res.status}`);
  } catch (err) {
    const fallback = chooseMahjongAction(match, mySeat, { strategy: options.fallbackStrategy || "balanced" });
    if (!fallback) return null;
    return {
      ...fallback,
      source: "fallback",
      bridgeError: err?.name === "AbortError" ? "Mortal 逾時" : (err?.message || "Mortal 離線"),
      reason: `內建AI（Mortal 離線）：${fallback.reason}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function summarizeJpHandOutcome(hand, mySeat, meta = {}) {
  const result = hand?.result;
  if (!result || typeof result !== "object") return null;
  const wins = Array.isArray(result.wins) ? result.wins : [];
  const payments = Array.isArray(result.payments) ? result.payments : [];
  const deltas = [0, 0, 0, 0];
  for (const p of payments) {
    if (Number.isInteger(p?.from) && p.from >= 0 && p.from < 4) deltas[p.from] -= Number(p.paid) || 0;
    if (Number.isInteger(p?.to) && p.to >= 0 && p.to < 4) deltas[p.to] += Number(p.paid) || 0;
  }
  if (result.pot && Number.isInteger(result.pot.seat) && result.pot.seat >= 0 && result.pot.seat < 4) {
    deltas[result.pot.seat] += Number(result.pot.amount) || 0;
  }
  const myWonWin = wins.find(w => Number(w?.seat) === Number(mySeat));
  const myDealtWin = wins.find(w => !w?.selfDraw && Number(w?.from) === Number(mySeat));
  const wName = ["E", "S", "W", "N"][Number(hand?.roundWind ?? 0) % 4] || "E";
  const me = hand?.players?.[mySeat];
  return {
    kind: "hand",
    roomId: meta.roomId ?? null,
    handNo: meta.handNo ?? null,
    kyoku: `${wName}${Number(hand?.kyoku ?? 0) + 1}-${Number(hand?.honba ?? 0)}`,
    wallCount: hand?.wallCount ?? null,
    mySeat: Number(mySeat),
    myDelta: deltas[Number(mySeat)] || 0,
    deltas,
    exhausted: wins.length === 0,
    myWon: Boolean(myWonWin),
    mySelfDraw: Boolean(myWonWin?.selfDraw),
    myDealtIn: Boolean(myDealtWin),
    dealInTile: myDealtWin?.tile != null ? formatTile(myDealtWin.tile) : null,
    winnerYaku: myDealtWin?.score?.items?.map(i => i.name) || myWonWin?.score?.items?.map(i => i.name) || [],
    wins: wins.map(w => ({
      seat: w.seat,
      from: w.from ?? null,
      selfDraw: Boolean(w.selfDraw),
      tile: w.tile != null ? formatTile(w.tile) : null,
      points: w.points ?? null,
      han: w.score?.han ?? null,
      fu: w.score?.fu ?? null,
      yaku: (w.score?.items || []).map(i => i.name),
    })),
    myHand: Array.isArray(me?.hand) ? me.hand.map(formatTile) : [],
    myMelds: Array.isArray(me?.melds) ? me.melds.map(m => ({ type: m.type, tiles: (m.tiles || []).map(formatTile) })) : [],
  };
}

export async function logMahjongOutcomeToBridge(record, bridgeUrl = MORTAL_BRIDGE_URL) {
  if (!record || typeof record !== "object") return false;
  const url = `${String(bridgeUrl || MORTAL_BRIDGE_URL).replace(/\/+$/, "")}/log`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 1500);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(record),
      signal: ctrl.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
