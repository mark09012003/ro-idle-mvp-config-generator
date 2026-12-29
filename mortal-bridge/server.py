#!/usr/bin/env python3
"""
Local Mortal v3 (ONNX + mlibriichi) HTTP Bridge for PQ小助手 Riichi Mahjong Bot.

Listens on http://127.0.0.1:8789 by default.
Endpoints:
  GET  /health  -> { ok, engine, model, ready, version, calls, avgMs, fallbacks }
  POST /decide  -> accepts playpq.com match state and returns the exact highest-Q
                   legal playpq.com action chosen by Mortal v3, with strict state
                   verification so Mortal never evaluates corrupted observations.
"""

from __future__ import annotations

from datetime import datetime, timezone
import json
import os
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import numpy as np
import onnxruntime as ort

DEFAULT_V4_MODEL = Path.home() / ".pq-mortal-bridge" / "models" / "mortal4-s42.onnx"
DEFAULT_V3_MODEL = Path.home() / ".pq-mortal-bridge" / "models" / "mortal3.onnx"

# Prefer native libriichi v4 (`import libriichi`) + Mortal-S42 v4 ONNX ([1012, 34] with sp features),
# falling back automatically to mjai.mlibriichi v3 + mortal3.onnx ([934, 34]).
try:
    import libriichi  # type: ignore
    _HAS_V4_LIB = int(getattr(libriichi.consts, "MAX_VERSION", 3)) >= 4
except Exception:
    import mjai.mlibriichi as libriichi  # type: ignore
    _HAS_V4_LIB = False

HOST = os.environ.get("MORTAL_BRIDGE_HOST", "127.0.0.1")
PORT = int(os.environ.get("MORTAL_BRIDGE_PORT", "8789"))

if os.environ.get("MORTAL_MODEL_PATH"):
    MODEL_PATH = Path(os.environ["MORTAL_MODEL_PATH"])
    OBS_VERSION = int(os.environ.get("MORTAL_OBS_VERSION", "4" if (_HAS_V4_LIB and "mortal4" in MODEL_PATH.name or "s42" in MODEL_PATH.name.lower()) else "3"))
elif _HAS_V4_LIB and DEFAULT_V4_MODEL.exists() and DEFAULT_V4_MODEL.stat().st_size > 1_000_000:
    MODEL_PATH = DEFAULT_V4_MODEL
    OBS_VERSION = 4
else:
    MODEL_PATH = DEFAULT_V3_MODEL
    OBS_VERSION = 3

LOG_DIR = Path(os.environ.get("MORTAL_LOG_DIR", str(Path.home() / ".pq-mortal-bridge" / "logs")))
LOG_DIR.mkdir(parents=True, exist_ok=True)
LOG_LOCK = threading.Lock()


def _today_tag() -> str:
    return datetime.now().strftime("%Y-%m-%d")


def append_jsonl(prefix: str, record: dict[str, Any]) -> None:
    try:
        path = LOG_DIR / f"{prefix}-{_today_tag()}.jsonl"
        line = json.dumps({"ts": datetime.now(timezone.utc).isoformat(timespec="milliseconds"), **record}, ensure_ascii=False)
        with LOG_LOCK:
            with path.open("a", encoding="utf-8") as fh:
                fh.write(line + "\n")
    except Exception as exc:
        print(f"[mortal-bridge] log write error: {exc}", file=sys.stderr)


def _action_idx_label(idx: int) -> str:
    if 0 <= idx <= 36:
        # libriichi idx -> MJAI -> zh
        if idx == 34:
            return "打赤五萬"
        if idx == 35:
            return "打赤五筒"
        if idx == 36:
            return "打赤五索"
        if idx < 27:
            return "打" + format_tile_zh(idx)
        # 27..33 in libriichi: E S W N P F C
        zh_h = ["東", "南", "西", "北", "白", "發", "中"]
        return "打" + zh_h[idx - 27]
    return {37: "立直", 38: "吃(低)", 39: "吃(中)", 40: "吃(高)", 41: "碰", 42: "槓", 43: "和牌", 44: "流局", 45: "過"}.get(idx, f"#{idx}")


def summarize_logs(date_tag: str | None = None) -> dict[str, Any]:
    tag = date_tag or _today_tag()
    dec_path = LOG_DIR / f"decisions-{tag}.jsonl"
    out_path = LOG_DIR / f"outcomes-{tag}.jsonl"
    stats: dict[str, Any] = {
        "date": tag,
        "logDir": str(LOG_DIR),
        "decisionsFile": str(dec_path),
        "outcomesFile": str(out_path),
        "decisions": 0,
        "mismatches": 0,
        "hands": 0,
        "wins": 0,
        "tsumoWins": 0,
        "ronWins": 0,
        "dealIns": 0,
        "draws": 0,
        "matches": 0,
        "ranks": {"1": 0, "2": 0, "3": 0, "4": 0},
        "totalPointDelta": 0,
        "totalChipDelta": 0,
        "recentDealIns": [],
    }
    if dec_path.exists():
        with dec_path.open("r", encoding="utf-8") as fh:
            for line in fh:
                try:
                    rec = json.loads(line)
                except Exception:
                    continue
                stats["decisions"] += 1
                if not rec.get("ok"):
                    stats["mismatches"] += 1
    if out_path.exists():
        with out_path.open("r", encoding="utf-8") as fh:
            for line in fh:
                try:
                    rec = json.loads(line)
                except Exception:
                    continue
                kind = rec.get("kind")
                if kind == "hand":
                    stats["hands"] += 1
                    if rec.get("myWon"):
                        stats["wins"] += 1
                        if rec.get("mySelfDraw"):
                            stats["tsumoWins"] += 1
                        else:
                            stats["ronWins"] += 1
                    if rec.get("myDealtIn"):
                        stats["dealIns"] += 1
                        stats["recentDealIns"].append({
                            "ts": rec.get("ts"),
                            "roomId": rec.get("roomId"),
                            "kyoku": rec.get("kyoku"),
                            "tile": rec.get("dealInTile"),
                            "lossPts": rec.get("myDelta"),
                            "winnerYaku": rec.get("winnerYaku"),
                        })
                    if rec.get("exhausted"):
                        stats["draws"] += 1
                elif kind == "match":
                    stats["matches"] += 1
                    rk = str(rec.get("rank", ""))
                    if rk in stats["ranks"]:
                        stats["ranks"][rk] += 1
                    stats["totalPointDelta"] += int(rec.get("pointDelta") or 0)
                    stats["totalChipDelta"] += int(rec.get("chipDelta") or 0)
    stats["recentDealIns"] = stats["recentDealIns"][-10:]
    if stats["hands"] > 0:
        stats["winRatePct"] = round(stats["wins"] / stats["hands"] * 100, 1)
        stats["dealInRatePct"] = round(stats["dealIns"] / stats["hands"] * 100, 1)
    if stats["matches"] > 0:
        rsum = sum(int(k) * v for k, v in stats["ranks"].items())
        stats["avgRank"] = round(rsum / stats["matches"], 2)
    return stats

# playpq.com tile ID (0..36) <-> MJAI tile string
# playpq.com: 0..8=1m..9m, 9..17=1p..9p, 18..26=1s..9s, 27..30=E,S,W,N, 31=C(中), 32=F(發), 33=P(白), 34=5mr, 35=5pr, 36=5sr
PQ_HONORS = ["E", "S", "W", "N", "C", "F", "P"]
MJAI_HONORS = ["E", "S", "W", "N", "P", "F", "C"]  # libriichi index 27..33!
SUITS = ["m", "p", "s"]
WINDS = ["E", "S", "W", "N"]


def pq_to_mjai(t: int) -> str:
    t = int(t)
    if t == 34:
        return "5mr"
    if t == 35:
        return "5pr"
    if t == 36:
        return "5sr"
    if 0 <= t < 27:
        return f"{(t % 9) + 1}{SUITS[t // 9]}"
    if 27 <= t <= 33:
        return PQ_HONORS[t - 27]
    return "?"


def mjai_to_libriichi_idx(s: str) -> int:
    if s == "5mr":
        return 34
    if s == "5pr":
        return 35
    if s == "5sr":
        return 36
    if s in MJAI_HONORS:
        return 27 + MJAI_HONORS.index(s)
    if len(s) == 2 and s[0].isdigit() and s[1] in SUITS:
        return SUITS.index(s[1]) * 9 + (int(s[0]) - 1)
    return -1


def pq_to_libriichi_base34(t: int) -> int:
    idx = mjai_to_libriichi_idx(pq_to_mjai(t))
    if idx == 34:
        return 4
    if idx == 35:
        return 13
    if idx == 36:
        return 22
    return idx


def pq_base(t: int) -> int:
    t = int(t)
    if t == 34:
        return 4
    if t == 35:
        return 13
    if t == 36:
        return 22
    return t


def format_tile_zh(t: int) -> str:
    nums = "一二三四五六七八九"
    suits = "萬筒索"
    honors = "東南西北中發白"
    t = int(t)
    if t in (34, 35, 36):
        b = pq_base(t)
        return f"赤{nums[b % 9]}{suits[b // 9]}"
    if 0 <= t < 27:
        return f"{nums[t % 9]}{suits[t // 9]}"
    if 27 <= t <= 33:
        return honors[t - 27]
    return "?"


def classify_chi_type(claim_tile: int, use: list[int]) -> int:
    """Returns Mortal action index: 38=chi_low, 39=chi_mid, 40=chi_high."""
    c = pq_base(claim_tile)
    u = sorted(pq_base(x) for x in use)
    if len(u) != 2:
        return 38
    if c < u[0]:
        return 38
    if c > u[1]:
        return 40
    return 39


def _split_meld_tiles(meld: dict[str, Any]) -> tuple[str, str, list[str]]:
    """
    Splits a playpq.com meld `{ type, tiles, claimed? }` into
    `(m_type, called_mjai, consumed_mjai_list)` in exact MJAI format.
    """
    m_type = str(meld.get("type") or "")
    raw_tiles = [int(x) for x in (meld.get("tiles") or [])]
    if not raw_tiles:
        return m_type, "?", []

    if m_type == "ankan":
        return "ankan", pq_to_mjai(raw_tiles[0]), [pq_to_mjai(x) for x in raw_tiles[:4]]

    claimed = meld.get("claimed")
    tiles_copy = list(raw_tiles)
    if claimed is not None and int(claimed) in tiles_copy:
        called = int(claimed)
        tiles_copy.remove(called)
    else:
        called = tiles_copy.pop(0)

    if m_type == "kakan":
        # Replay as pon(called, 2 tiles) then kakan(4th tile)
        return "kakan", pq_to_mjai(called), [pq_to_mjai(x) for x in tiles_copy[:3]]

    if m_type == "minkan":
        return "daiminkan", pq_to_mjai(called), [pq_to_mjai(x) for x in tiles_copy[:3]]

    # chi / pon: 1 called + 2 consumed
    return m_type, pq_to_mjai(called), [pq_to_mjai(x) for x in tiles_copy[:2]]


def _pick_safe_dummy_tile(tile_budget: list[int]) -> str:
    """Picks any tile with remaining budget > 0 (preferring honors/terminals) so total count never exceeds 4."""
    order = [30, 29, 28, 27, 31, 32, 33, 0, 8, 9, 17, 18, 26] + list(range(34))
    for b34 in order:
        if tile_budget[b34] > 0:
            tile_budget[b34] -= 1
            if b34 < 27:
                return f"{(b34 % 9) + 1}{SUITS[b34 // 9]}"
            return MJAI_HONORS[b34 - 27]
    return "N"


def reconstruct_state_from_snapshot(match: dict[str, Any], my_seat: int) -> tuple[libriichi.state.PlayerState, dict[str, Any]]:
    """
    Reconstructs an accurate, verified mlibriichi PlayerState directly from a playpq.com match snapshot:
      - Exact closed hand (`tehai`) matching `players[my_seat].hand`
      - Exact own open melds (`chi`, `pon`, `daiminkan`, `ankan`, `kakan`) so Mortal knows open/closed & furiten/shanten
      - Exact opponent open melds so Mortal sees opponent flush/toitoi/dora/tenpai threats!
      - Exact opponent rivers & Riichi declarations (even when riichi tile was called `taken: true`)
      - Exact scores (compensating for playpq's already-deducted 1000-pt riichi sticks)
      - Exact extra kan dora indicators
    """
    hand = match.get("hand") or {}
    players = hand.get("players") or []
    seats_meta = match.get("seats") or []
    my_seat = int(my_seat)
    me = players[my_seat] if my_seat < len(players) else {}

    round_wind = int(hand.get("roundWind", 0))
    bakaze = WINDS[round_wind % 4]
    kyoku = int(hand.get("kyoku", 0)) + 1
    honba = int(hand.get("honba", 0))
    pot = int(match.get("pot", 0))
    kyotaku = max(0, pot // 1000)
    oya = int(hand.get("dealer", 0))
    dora_inds = [int(x) for x in (hand.get("doraIndicators") or [0])]
    first_dora = pq_to_mjai(dora_inds[0]) if dora_inds else "1m"

    # playpq.com already subtracted 1000 pts from players who declared riichi in this hand,
    # and added them into `pot`. Compensate before start_kyoku so after replaying `reach_accepted`
    # ps.scores and ps.kyotaku match the live table exactly!
    riichi_seats = [bool((players[s] or {}).get("riichi")) for s in range(4)]
    scores = []
    for s in range(4):
        pts = int((seats_meta[s] or {}).get("points", 25000)) if s < len(seats_meta) else 25000
        if riichi_seats[s]:
            pts += 1000
        scores.append(pts)
    init_kyotaku = max(0, kyotaku - sum(1 for r in riichi_seats if r))

    my_hand_raw = [int(x) for x in (me.get("hand") or [])]
    drawn_raw = me.get("drawn")
    stage = str(hand.get("stage") or "discard")
    my_melds = list(me.get("melds") or [])
    expected_closed = max(1, 13 - 3 * len(my_melds))

    base_hand = list(my_hand_raw)
    tsumo_tile: int | None = None
    if stage == "discard" and int(hand.get("turn", -1)) == my_seat:
        if drawn_raw is not None and int(drawn_raw) in base_hand:
            base_hand.remove(int(drawn_raw))
            tsumo_tile = int(drawn_raw)
        elif len(base_hand) > expected_closed:
            tsumo_tile = base_hand.pop()

    # Track global 4-copy tile budget across all known tiles so synthetic dummy tiles never overflow 4 copies
    tile_budget = [4] * 34
    for ind in dora_inds:
        b = pq_to_libriichi_base34(ind)
        if 0 <= b < 34:
            tile_budget[b] = max(0, tile_budget[b] - 1)
    for t in my_hand_raw:
        b = pq_to_libriichi_base34(t)
        if 0 <= b < 34:
            tile_budget[b] = max(0, tile_budget[b] - 1)
    for s in range(4):
        p = players[s] or {}
        for m in p.get("melds") or []:
            for t in m.get("tiles") or []:
                b = pq_to_libriichi_base34(t)
                if 0 <= b < 34:
                    tile_budget[b] = max(0, tile_budget[b] - 1)
        for r in p.get("river") or []:
            if isinstance(r, dict) and not r.get("taken") and r.get("t") is not None:
                b = pq_to_libriichi_base34(r["t"])
                if 0 <= b < 34:
                    tile_budget[b] = max(0, tile_budget[b] - 1)

    # Prepare rivers (skip `taken: True` entries since called tiles are replayed via meld events!)
    # Exception: if a `taken: True` entry has `riichi: True`, remember the seat's riichi index!
    claim = hand.get("claim")
    claim_from = int(claim["from"]) if (stage == "claim" and isinstance(claim, dict) and claim.get("from") is not None) else -1
    claim_tile = int(claim["tile"]) if (stage == "claim" and isinstance(claim, dict) and claim.get("tile") is not None) else None

    rivers_clean: list[list[dict[str, Any]]] = [[] for _ in range(4)]
    held_claim_discard: dict[str, Any] | None = None

    for s in range(4):
        raw_rv = list((players[s] or {}).get("river") or [])
        if stage == "claim" and s == claim_from and raw_rv and raw_rv[-1].get("t") == claim_tile:
            held_claim_discard = raw_rv.pop()
        pending_riichi = False
        for r in raw_rv:
            if not isinstance(r, dict) or r.get("t") is None:
                continue
            if r.get("riichi"):
                pending_riichi = True
            if r.get("taken"):
                # Do not double-replay tiles already moved into a meld; carry riichi flag onto next non-taken discard
                continue
            entry = dict(r)
            if pending_riichi:
                entry["riichi"] = True
                pending_riichi = False
            rivers_clean[s].append(entry)

    # Build our EXACT 13-tile initial hand for start_kyoku:
    # `base_hand` (13 - 3*M) + for each own meld:
    #   - chi / pon: 2 consumed tiles + 1 discard tile (taken from our river if available, else safe dummy)
    #   - minkan / kakan: 3 consumed tiles (no discard needed if daiminkan draws replacement & discards; 3 tiles in init_hand!)
    #   - ankan: 3 tiles in init_hand + 4th drawn right before ankan!
    init_hand_mjai = [pq_to_mjai(t) for t in base_hand]
    my_meld_plans: list[tuple[str, str, list[str], str | None]] = []

    for m in my_melds:
        m_type, called, consumed = _split_meld_tiles(m)
        if m_type in ("chi", "pon") and len(consumed) == 2:
            # Consume 1 non-riichi tile from our own river to discard right after our chi/pon!
            post_discard: str | None = None
            for idx_r, r in enumerate(rivers_clean[my_seat]):
                if not r.get("riichi"):
                    post_discard = pq_to_mjai(r["t"])
                    rivers_clean[my_seat].pop(idx_r)
                    break
            if post_discard is None:
                post_discard = _pick_safe_dummy_tile(tile_budget)
            init_hand_mjai.extend(consumed)
            init_hand_mjai.append(post_discard)
            my_meld_plans.append((m_type, called, consumed, post_discard))
        elif m_type == "daiminkan" and len(consumed) == 3:
            init_hand_mjai.extend(consumed)
            my_meld_plans.append(("daiminkan", called, consumed, None))
        elif m_type == "kakan" and len(consumed) == 3:
            # Put 2 tiles for pon + 1 tile for kakan into init_hand!
            init_hand_mjai.extend(consumed)
            my_meld_plans.append(("kakan", called, consumed, None))
        elif m_type == "ankan" and len(consumed) == 4:
            # Put 3 tiles in init_hand, draw the 4th before ankan!
            init_hand_mjai.extend(consumed[:3])
            my_meld_plans.append(("ankan", consumed[3], consumed, None))

    while len(init_hand_mjai) < 13:
        init_hand_mjai.append(_pick_safe_dummy_tile(tile_budget))
    init_hand_mjai = init_hand_mjai[:13]

    tehais = [["?"] * 13 for _ in range(4)]
    tehais[my_seat] = init_hand_mjai

    ps = libriichi.state.PlayerState(my_seat)
    ps.update(json.dumps({"type": "start_game"}))
    ps.update(
        json.dumps(
            {
                "type": "start_kyoku",
                "bakaze": bakaze,
                "dora_marker": first_dora,
                "kyoku": kyoku,
                "honba": honba,
                "kyotaku": init_kyotaku,
                "oya": oya,
                "scores": scores,
                "tehais": tehais,
            },
            separators=(",", ":"),
        )
    )

    errors: list[str] = []

    def safe_update(ev: dict[str, Any]) -> bool:
        try:
            ps.update(json.dumps(ev, separators=(",", ":")))
            return True
        except Exception as exc:
            errors.append(f"{ev.get('type')}:{exc}")
            return False

    # 1. Replay OUR own melds FIRST (so our `ps.tehai` drops to exact `base_hand` and `ps.fuuro` is exact!)
    for m_type, called, consumed, post_discard in my_meld_plans:
        target = (my_seat + 3) % 4  # kamicha (valid for chi, pon, and daiminkan!)
        if m_type in ("chi", "pon"):
            safe_update({"type": "tsumo", "actor": target, "pai": "?"})
            safe_update({"type": "dahai", "actor": target, "pai": called, "tsumogiri": False})
            safe_update({"type": m_type, "actor": my_seat, "target": target, "pai": called, "consumed": consumed})
            if post_discard:
                safe_update({"type": "dahai", "actor": my_seat, "pai": post_discard, "tsumogiri": False})
        elif m_type == "daiminkan":
            safe_update({"type": "tsumo", "actor": target, "pai": "?"})
            safe_update({"type": "dahai", "actor": target, "pai": called, "tsumogiri": False})
            safe_update({"type": "daiminkan", "actor": my_seat, "target": target, "pai": called, "consumed": consumed})
            # Replacement draw & discard a river tile (or dummy)
            rep = _pick_safe_dummy_tile(tile_budget)
            safe_update({"type": "tsumo", "actor": my_seat, "pai": rep})
            safe_update({"type": "dahai", "actor": my_seat, "pai": rep, "tsumogiri": True})
        elif m_type == "kakan":
            safe_update({"type": "tsumo", "actor": target, "pai": "?"})
            safe_update({"type": "dahai", "actor": target, "pai": called, "tsumogiri": False})
            safe_update({"type": "pon", "actor": my_seat, "target": target, "pai": called, "consumed": consumed[:2]})
            rep1 = _pick_safe_dummy_tile(tile_budget)
            safe_update({"type": "tsumo", "actor": my_seat, "pai": rep1})
            safe_update({"type": "dahai", "actor": my_seat, "pai": rep1, "tsumogiri": True})
            safe_update({"type": "tsumo", "actor": my_seat, "pai": consumed[2]})
            safe_update({"type": "kakan", "actor": my_seat, "pai": consumed[2], "consumed": [called, consumed[0], consumed[1]]})
            rep2 = _pick_safe_dummy_tile(tile_budget)
            safe_update({"type": "tsumo", "actor": my_seat, "pai": rep2})
            safe_update({"type": "dahai", "actor": my_seat, "pai": rep2, "tsumogiri": True})
        elif m_type == "ankan":
            safe_update({"type": "tsumo", "actor": my_seat, "pai": called})
            safe_update({"type": "ankan", "actor": my_seat, "consumed": consumed})
            rep = _pick_safe_dummy_tile(tile_budget)
            safe_update({"type": "tsumo", "actor": my_seat, "pai": rep})
            safe_update({"type": "dahai", "actor": my_seat, "pai": rep, "tsumogiri": True})

    # 2. Replay ALL OPPONENT open melds cleanly so Mortal sees opponent flushes, toitoi, dora pons, and 3-meld tenpai!
    opp_melds_replayed = 0
    for s in range(4):
        if s == my_seat:
            continue
        for m in (players[s] or {}).get("melds") or []:
            m_type, called, consumed = _split_meld_tiles(m)
            # Pick a discarder who is NOT `s` (for chi must be kamicha `(s + 3) % 4`)
            target = (s + 3) % 4
            if target == my_seat and m_type != "chi":
                target = (s + 2) % 4
            # Pop one non-riichi tile from opponent's river to act as their post-meld discard
            opp_post: str | None = None
            for idx_r, r in enumerate(rivers_clean[s]):
                if not r.get("riichi"):
                    opp_post = pq_to_mjai(r["t"])
                    rivers_clean[s].pop(idx_r)
                    break
            if opp_post is None:
                opp_post = _pick_safe_dummy_tile(tile_budget)

            if m_type in ("chi", "pon") and len(consumed) == 2:
                if target == my_seat:
                    safe_update({"type": "tsumo", "actor": my_seat, "pai": called})
                    safe_update({"type": "dahai", "actor": my_seat, "pai": called, "tsumogiri": True})
                else:
                    safe_update({"type": "tsumo", "actor": target, "pai": "?"})
                    safe_update({"type": "dahai", "actor": target, "pai": called, "tsumogiri": False})
                if safe_update({"type": m_type, "actor": s, "target": target, "pai": called, "consumed": consumed}):
                    opp_melds_replayed += 1
                    safe_update({"type": "dahai", "actor": s, "pai": opp_post, "tsumogiri": False})
            elif m_type == "daiminkan" and len(consumed) == 3:
                safe_update({"type": "tsumo", "actor": target, "pai": "?"})
                safe_update({"type": "dahai", "actor": target, "pai": called, "tsumogiri": False})
                if safe_update({"type": "daiminkan", "actor": s, "target": target, "pai": called, "consumed": consumed}):
                    opp_melds_replayed += 1
                    safe_update({"type": "tsumo", "actor": s, "pai": "?"})
                    safe_update({"type": "dahai", "actor": s, "pai": opp_post, "tsumogiri": False})
            elif m_type == "kakan" and len(consumed) == 3:
                safe_update({"type": "tsumo", "actor": target, "pai": "?"})
                safe_update({"type": "dahai", "actor": target, "pai": called, "tsumogiri": False})
                if safe_update({"type": "pon", "actor": s, "target": target, "pai": called, "consumed": consumed[:2]}):
                    opp_melds_replayed += 1
                    safe_update({"type": "dahai", "actor": s, "pai": opp_post, "tsumogiri": False})
                    safe_update({"type": "tsumo", "actor": s, "pai": "?"})
                    safe_update({"type": "kakan", "actor": s, "pai": consumed[2], "consumed": [called, consumed[0], consumed[1]]})
                    safe_update({"type": "tsumo", "actor": s, "pai": "?"})
                    safe_update({"type": "dahai", "actor": s, "pai": _pick_safe_dummy_tile(tile_budget), "tsumogiri": True})
            elif m_type == "ankan" and len(consumed) == 4:
                safe_update({"type": "tsumo", "actor": s, "pai": "?"})
                if safe_update({"type": "ankan", "actor": s, "consumed": consumed}):
                    opp_melds_replayed += 1
                    safe_update({"type": "tsumo", "actor": s, "pai": "?"})
                    safe_update({"type": "dahai", "actor": s, "pai": opp_post, "tsumogiri": False})

    # 3. Replay all remaining rivers in round-robin order starting from oya,
    #    including exact Riichi declarations and tsumogiri flags!
    riichi_announced = [False] * 4
    # If a seat is marked `players[s].riichi == True` but none of its remaining river entries
    # has `r.riichi == True` (e.g. its riichi tile was called `taken: True`), mark its last river entry!
    for s in range(4):
        if riichi_seats[s] and not any(r.get("riichi") for r in rivers_clean[s]):
            if rivers_clean[s]:
                rivers_clean[s][-1]["riichi"] = True

    max_len = max((len(rv) for rv in rivers_clean), default=0)
    for turn_i in range(max_len):
        for offset in range(4):
            s = (oya + offset) % 4
            # Align rivers to the end so recent post-riichi discards across all 4 seats stay synchronized!
            rv_idx = turn_i - (max_len - len(rivers_clean[s]))
            if rv_idx < 0 or rv_idx >= len(rivers_clean[s]):
                continue
            r = rivers_clean[s][rv_idx]
            pai = pq_to_mjai(r["t"])
            decl_riichi = bool(r.get("riichi")) and not riichi_announced[s]
            if s == my_seat:
                if safe_update({"type": "tsumo", "actor": s, "pai": pai}):
                    if decl_riichi:
                        if safe_update({"type": "reach", "actor": s}):
                            riichi_announced[s] = True
                    safe_update({"type": "dahai", "actor": s, "pai": pai, "tsumogiri": True})
                    if decl_riichi:
                        safe_update({"type": "reach_accepted", "actor": s})
            else:
                if safe_update({"type": "tsumo", "actor": s, "pai": "?"}):
                    if decl_riichi:
                        if safe_update({"type": "reach", "actor": s}):
                            riichi_announced[s] = True
                    safe_update({"type": "dahai", "actor": s, "pai": pai, "tsumogiri": bool(r.get("tsumogiri", False))})
                    if decl_riichi:
                        safe_update({"type": "reach_accepted", "actor": s})

    # Safety net: if an opponent is in Riichi with an empty remaining river, still register their Riichi!
    for s in range(4):
        if riichi_seats[s] and not riichi_announced[s]:
            dummy = _pick_safe_dummy_tile(tile_budget)
            if s != my_seat:
                safe_update({"type": "tsumo", "actor": s, "pai": "?"})
                if safe_update({"type": "reach", "actor": s}):
                    riichi_announced[s] = True
                safe_update({"type": "dahai", "actor": s, "pai": dummy, "tsumogiri": True})
                safe_update({"type": "reach_accepted", "actor": s})

    # 4. Replay extra dora indicators (from kans)
    for extra_ind in dora_inds[1:]:
        safe_update({"type": "dora", "dora_marker": pq_to_mjai(extra_ind)})

    # 5. Final triggering event: our tsumo (discard stage) OR opponent's discard/kakan (claim stage)
    if stage == "discard" and int(hand.get("turn", -1)) == my_seat:
        if tsumo_tile is not None:
            safe_update({"type": "tsumo", "actor": my_seat, "pai": pq_to_mjai(tsumo_tile)})
    elif stage == "claim" and claim_from >= 0 and claim_tile is not None:
        pai = pq_to_mjai(claim_tile)
        if isinstance(claim, dict) and claim.get("chankan"):
            if not safe_update({"type": "kakan", "actor": claim_from, "pai": pai, "consumed": [pai, pai, pai]}):
                safe_update({"type": "tsumo", "actor": claim_from, "pai": "?"})
                safe_update({"type": "dahai", "actor": claim_from, "pai": pai, "tsumogiri": False})
        else:
            safe_update({"type": "tsumo", "actor": claim_from, "pai": "?"})
            if held_claim_discard and held_claim_discard.get("riichi") and not riichi_announced[claim_from]:
                safe_update({"type": "reach", "actor": claim_from})
                riichi_announced[claim_from] = True
            safe_update(
                {
                    "type": "dahai",
                    "actor": claim_from,
                    "pai": pai,
                    "tsumogiri": bool((held_claim_discard or {}).get("tsumogiri", False)),
                }
            )

    # 6. Strict State Verification: verify ps.tehai matches our exact hand!
    expected_counts = [0] * 34
    for t in my_hand_raw:
        b = pq_to_libriichi_base34(t)
        if 0 <= b < 34:
            expected_counts[b] += 1
    actual_tehai = list(ps.tehai)
    hand_exact = actual_tehai == expected_counts

    diag = {
        "handExact": hand_exact,
        "oppMeldsReplayed": opp_melds_replayed,
        "riichiSeats": [i for i, v in enumerate(riichi_announced) if v],
        "shanten": int(ps.shanten),
        "furiten": bool(ps.at_furiten),
        "errors": errors[:5],
    }
    return ps, diag


def build_state_from_stream(
    match: dict[str, Any],
    my_seat: int,
    mjai_events: list[dict[str, Any]],
) -> tuple[libriichi.state.PlayerState | None, dict[str, Any]]:
    """
    Replays a lossless chronological MJAI event stream into libriichi PlayerState
    and strictly verifies `ps.tehai` matches `match.hand.players[my_seat].hand`.
    """
    if not isinstance(mjai_events, list) or len(mjai_events) < 2:
        return None, {"streamError": "empty"}
    my_seat = int(my_seat)
    hand = match.get("hand") or {}
    players = hand.get("players") or []
    me = players[my_seat] if my_seat < len(players) else {}
    my_hand_raw = [int(x) for x in (me.get("hand") or [])]

    ps = libriichi.state.PlayerState(my_seat)
    try:
        for ev in mjai_events:
            ps.update(json.dumps(ev, separators=(",", ":")))
    except Exception as exc:
        return None, {"streamError": str(exc)}

    expected_counts = [0] * 34
    for t in my_hand_raw:
        b = pq_to_libriichi_base34(t)
        if 0 <= b < 34:
            expected_counts[b] += 1
    actual_tehai = list(ps.tehai)
    if actual_tehai != expected_counts:
        return None, {"streamError": "tehai_mismatch"}

    diag = {
        "stateMode": "stream",
        "handExact": True,
        "streamLen": len(mjai_events),
        "shanten": int(ps.shanten),
        "furiten": bool(ps.at_furiten),
        "errors": [],
    }
    return ps, diag


class MortalEngine:
    def __init__(self, model_path: Path):
        self.model_path = model_path
        self.session: ort.InferenceSession | None = None
        self.obs_input_name = "obs"
        self.mask_input_name = "mask"
        self.mask_is_bool = True
        self.total_calls = 0
        self.total_ms = 0.0
        self.mismatches = 0
        self.stream_hits = 0
        self.reconstructed_hits = 0
        self.load_error: str | None = None
        self._load()

    def _load(self) -> None:
        if not self.model_path.exists() or self.model_path.stat().st_size < 1_000_000:
            self.load_error = f"Model file missing or incomplete: {self.model_path}"
            return
        try:
            opts = ort.SessionOptions()
            opts.intra_op_num_threads = max(1, min(4, os.cpu_count() or 2))
            opts.inter_op_num_threads = 1
            self.session = ort.InferenceSession(
                str(self.model_path),
                sess_options=opts,
                providers=["CPUExecutionProvider"],
            )
            for inp in self.session.get_inputs():
                if "obs" in inp.name:
                    self.obs_input_name = inp.name
                elif "mask" in inp.name:
                    self.mask_input_name = inp.name
                    self.mask_is_bool = "bool" in inp.type
            self.load_error = None
        except Exception as exc:
            self.load_error = str(exc)
            self.session = None

    @property
    def ready(self) -> bool:
        return self.session is not None

    def infer_q(self, obs: np.ndarray, mask: np.ndarray) -> np.ndarray:
        assert self.session is not None
        t0 = time.perf_counter()
        feed = {
            self.obs_input_name: obs[None, :, :].astype(np.float32),
            self.mask_input_name: mask[None, :].astype(np.bool_ if self.mask_is_bool else np.float32),
        }
        out = self.session.run(None, feed)[0][0]
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        self.total_calls += 1
        self.total_ms += elapsed_ms
        return out.astype(np.float64)

    def decide(self, payload: dict[str, Any]) -> dict[str, Any]:
        if not self.ready:
            raise RuntimeError(self.load_error or "Mortal model not loaded")

        match = payload.get("match") or {}
        my_seat = int(payload.get("mySeat", 0))
        legal = list(match.get("legal") or [])
        if not legal:
            return {"ok": True, "action": None, "reason": "無合法動作"}
        if len(legal) == 1:
            return {"ok": True, "action": legal[0], "reason": "唯一合法動作", "source": "mortal"}

        # Always take Win when offered (no-uma rules -> winning is strictly optimal)
        for act in legal:
            if act.get("type") == "win":
                return {
                    "ok": True,
                    "action": act,
                    "reason": "Mortal：和牌（自摸／榮和）",
                    "source": "mortal",
                    "confidence": 1.0,
                }

        hand = match.get("hand") or {}
        stage = str(hand.get("stage") or "discard")
        claim = hand.get("claim") or {}
        claim_tile = claim.get("tile")
        meta = payload.get("meta") if isinstance(payload.get("meta"), dict) else {}
        players = hand.get("players") or []
        me = players[my_seat] if my_seat < len(players) else {}
        log_base = {
            "roomId": meta.get("roomId"),
            "handNo": match.get("handNo", meta.get("handNo")),
            "seq": match.get("seq"),
            "round": f"{WINDS[int(hand.get('roundWind', 0)) % 4]}{int(hand.get('kyoku', 0)) + 1}-{int(hand.get('honba', 0))}",
            "wallCount": hand.get("wallCount"),
            "mySeat": my_seat,
            "stage": stage,
            "doraIndicators": [format_tile_zh(x) for x in (hand.get("doraIndicators") or [])],
            "scores": [int((s or {}).get("points", 25000)) for s in (match.get("seats") or [])],
            "myHand": [format_tile_zh(x) for x in (me.get("hand") or [])],
            "myMelds": [{"type": m.get("type"), "tiles": [format_tile_zh(x) for x in (m.get("tiles") or [])]} for m in (me.get("melds") or [])],
            "opponents": [
                {
                    "seat": s,
                    "riichi": bool((players[s] or {}).get("riichi")),
                    "melds": [{"type": m.get("type"), "tiles": [format_tile_zh(x) for x in (m.get("tiles") or [])]} for m in ((players[s] or {}).get("melds") or [])],
                    "riverLen": len((players[s] or {}).get("river") or []),
                    "lastRiver": [format_tile_zh(r.get("t")) for r in ((players[s] or {}).get("river") or [])[-4:] if isinstance(r, dict) and r.get("t") is not None],
                }
                for s in range(len(players))
                if s != my_seat
            ],
            "claim": {"from": claim.get("from"), "tile": format_tile_zh(claim_tile)} if stage == "claim" and claim_tile is not None else None,
        }

        # Map every playpq.com legal action to Mortal's 46-action space FIRST so we can verify stream vs snapshot overlap
        idx_to_legal: dict[int, dict[str, Any]] = {}
        riichi_discards: dict[int, dict[str, Any]] = {}
        kan_actions: dict[int, dict[str, Any]] = {}

        for act in legal:
            atype = act.get("type")
            if atype == "discard":
                tile = act.get("tile")
                m_idx = mjai_to_libriichi_idx(pq_to_mjai(tile))
                if 0 <= m_idx <= 36:
                    if act.get("riichi"):
                        riichi_discards[m_idx] = act
                        idx_to_legal[37] = act
                    else:
                        idx_to_legal[m_idx] = act
            elif atype == "chi":
                use = act.get("use") or []
                if claim_tile is not None:
                    c_idx = classify_chi_type(claim_tile, use)
                    if c_idx not in idx_to_legal or any(x in (34, 35, 36) for x in use):
                        idx_to_legal[c_idx] = act
            elif atype == "pon":
                use = act.get("use") or []
                if 41 not in idx_to_legal or any(x in (34, 35, 36) for x in use):
                    idx_to_legal[41] = act
            elif atype in ("minkan", "ankan", "kakan"):
                idx_to_legal[42] = act
                if act.get("tile") is not None:
                    k_idx = mjai_to_libriichi_idx(pq_to_mjai(act["tile"]))
                    if 0 <= k_idx <= 36:
                        kan_actions[k_idx] = act
            elif atype == "win":
                idx_to_legal[43] = act
            elif atype == "pass":
                idx_to_legal[45] = act

        pq_mask = np.zeros(46, dtype=np.bool_)
        for idx in idx_to_legal:
            pq_mask[idx] = True

        # Primary: lossless chronological MJAI event stream! Fallback: verified snapshot reconstruction!
        ps = None
        diag: dict[str, Any] = {}
        obs = None
        overlap = None

        mjai_events = payload.get("mjaiEvents")
        if isinstance(mjai_events, list) and mjai_events:
            ps_s, diag_s = build_state_from_stream(match, my_seat, mjai_events)
            if ps_s is not None:
                try:
                    obs_s, raw_s = ps_s.encode_obs(OBS_VERSION, False)
                    ov_s = pq_mask & raw_s
                    if np.any(ov_s):
                        ps, diag, obs, overlap = ps_s, diag_s, obs_s, ov_s
                        self.stream_hits += 1
                except Exception:
                    pass

        if ps is None:
            ps_r, diag_r = reconstruct_state_from_snapshot(match, my_seat)
            diag_r["stateMode"] = "reconstructed"
            if not diag_r["handExact"]:
                self.mismatches += 1
                print(f"[mortal-bridge] hand mismatch, falling back: {diag_r}", flush=True)
                append_jsonl("decisions", {**log_base, "ok": False, "error": "handExact=False", "diag": diag_r})
                return {
                    "ok": False,
                    "error": "狀態重構不一致（已交由內建AI保護）",
                    "diag": diag_r,
                }
            obs_r, raw_r = ps_r.encode_obs(OBS_VERSION, False)
            ov_r = pq_mask & raw_r
            if not np.any(ov_r):
                self.mismatches += 1
                print(f"[mortal-bridge] stage/mask mismatch (stage={stage}), falling back: {diag_r}", flush=True)
                append_jsonl("decisions", {**log_base, "ok": False, "error": "maskMismatch", "diag": diag_r})
                return {
                    "ok": False,
                    "error": "盤面階段不一致（已交由內建AI保護）",
                    "diag": diag_r,
                }
            ps, diag, obs, overlap = ps_r, diag_r, obs_r, ov_r
            self.reconstructed_hits += 1

        # Feed `overlap` (strictly legal in BOTH playpq.com AND libriichi!) so Mortal's mask matches its training distribution!
        q = self.infer_q(obs, overlap)
        masked_q = np.where(overlap, q, -1e9)
        best_idx = int(np.argmax(masked_q))
        top_indices = [int(i) for i in np.argsort(masked_q)[-3:][::-1] if overlap[int(i)]]
        top3 = [{"idx": i, "label": _action_idx_label(i), "q": round(float(q[i]), 4)} for i in top_indices]

        legal_qs = q[overlap]
        max_q = float(np.max(legal_qs)) if legal_qs.size else 0.0
        exps = np.exp(np.clip((legal_qs - max_q) * 2.0, -30, 0))
        conf = float(1.0 / np.sum(exps)) if exps.size else 1.0

        chosen_action = idx_to_legal[best_idx]
        reason = ""

        # 2-step Riichi discard selection
        if best_idx == 37 and riichi_discards:
            if len(riichi_discards) == 1:
                chosen_action = next(iter(riichi_discards.values()))
            else:
                try:
                    ps.update(json.dumps({"type": "reach", "actor": my_seat}))
                    obs_r, raw_r = ps.encode_obs(OBS_VERSION, False)
                    r_mask = np.zeros(46, dtype=np.bool_)
                    for k in riichi_discards:
                        r_mask[k] = True
                    eff_r = r_mask & raw_r
                    if not np.any(eff_r):
                        eff_r = r_mask
                    q_r = self.infer_q(obs_r, eff_r)
                    best_r = int(np.argmax(np.where(eff_r, q_r, -1e9)))
                    chosen_action = riichi_discards[best_r]
                except Exception:
                    best_r = max(riichi_discards.keys(), key=lambda k: float(q[k]))
                    chosen_action = riichi_discards[best_r]
            reason = f"Mortal 立直打 {format_tile_zh(chosen_action['tile'])}（信心 {conf*100:.0f}%）"

        elif best_idx == 42 and len(kan_actions) > 1:
            try:
                obs_k, raw_k = ps.encode_obs(OBS_VERSION, True)
                k_mask = np.zeros(46, dtype=np.bool_)
                for k in kan_actions:
                    k_mask[k] = True
                eff_k = k_mask & raw_k
                if not np.any(eff_k):
                    eff_k = k_mask
                q_k = self.infer_q(obs_k, eff_k)
                best_k = int(np.argmax(np.where(eff_k, q_k, -1e9)))
                chosen_action = kan_actions[best_k]
            except Exception:
                pass
            reason = f"Mortal 開槓 {format_tile_zh(chosen_action.get('tile', claim_tile or 0))}（信心 {conf*100:.0f}%）"

        else:
            atype = chosen_action.get("type")
            if atype == "discard":
                reason = f"Mortal 打 {format_tile_zh(chosen_action['tile'])}（信心 {conf*100:.0f}%）"
            elif atype == "pon":
                reason = f"Mortal 碰 {format_tile_zh(claim_tile or 0)}（信心 {conf*100:.0f}%）"
            elif atype == "chi":
                reason = f"Mortal 吃 {format_tile_zh(claim_tile or 0)}（信心 {conf*100:.0f}%）"
            elif atype in ("minkan", "ankan", "kakan"):
                reason = f"Mortal 槓 {format_tile_zh(chosen_action.get('tile', claim_tile or 0))}（信心 {conf*100:.0f}%）"
            elif atype == "pass":
                reason = f"Mortal 過牌（信心 {conf*100:.0f}%）"
            else:
                reason = f"Mortal：{atype}"

        result = {
            "ok": True,
            "action": chosen_action,
            "reason": reason,
            "source": "mortal",
            "confidence": round(conf, 3),
            "bestIdx": best_idx,
            "top3": top3,
            "avgMs": round(self.total_ms / max(1, self.total_calls), 1),
            "diag": diag,
        }
        append_jsonl(
            "decisions",
            {
                **log_base,
                "ok": True,
                "action": chosen_action,
                "reason": reason,
                "confidence": round(conf, 3),
                "top3": top3,
                "diag": diag,
            },
        )
        return result


ENGINE = MortalEngine(MODEL_PATH)


class BridgeHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt: str, *args: Any) -> None:
        if os.environ.get("MORTAL_BRIDGE_VERBOSE") == "1":
            super().log_message(fmt, *args)

    def _send_cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "content-type")
        self.send_header("Access-Control-Allow-Private-Network", "true")

    def _send_json(self, code: int, obj: dict[str, Any]) -> None:
        raw = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self._send_cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self._send_cors()
        self.end_headers()

    def do_GET(self) -> None:
        path = self.path.split("?")[0]
        if path == "/health":
            self._send_json(
                200,
                {
                    "ok": ENGINE.ready,
                    "ready": ENGINE.ready,
                    "engine": f"mortal-v{OBS_VERSION}-onnx",
                    "model": MODEL_PATH.name,
                    "version": OBS_VERSION,
                    "obsShape": list(libriichi.consts.obs_shape(OBS_VERSION)),
                    "calls": ENGINE.total_calls,
                    "streamHits": ENGINE.stream_hits,
                    "reconstructedHits": ENGINE.reconstructed_hits,
                    "mismatches": ENGINE.mismatches,
                    "avgMs": round(ENGINE.total_ms / max(1, ENGINE.total_calls), 1),
                    "logDir": str(LOG_DIR),
                    "error": ENGINE.load_error,
                },
            )
            return
        if path == "/stats":
            self._send_json(200, {"ok": True, **summarize_logs()})
            return
        self._send_json(404, {"ok": False, "error": "Not found"})

    def do_POST(self) -> None:
        path = self.path.split("?")[0]
        if path == "/log":
            try:
                length = int(self.headers.get("Content-Length", "0"))
                body = self.rfile.read(min(length, 500_000))
                payload = json.loads(body.decode("utf-8"))
                if isinstance(payload, dict):
                    append_jsonl("outcomes", payload)
                self._send_json(200, {"ok": True})
            except Exception as exc:
                self._send_json(400, {"ok": False, "error": str(exc)})
            return
        if path != "/decide":
            self._send_json(404, {"ok": False, "error": "Not found"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            body = self.rfile.read(min(length, 2_000_000))
            payload = json.loads(body.decode("utf-8"))
            res = ENGINE.decide(payload)
            self._send_json(200 if res.get("ok") else 422, res)
        except Exception as exc:
            self._send_json(500, {"ok": False, "error": str(exc)})


def main() -> None:
    if not ENGINE.ready:
        print(f"[mortal-bridge] WARNING: {ENGINE.load_error}", file=sys.stderr)
    server = ThreadingHTTPServer((HOST, PORT), BridgeHandler)
    print(
        f"[mortal-bridge] Mortal v{OBS_VERSION} ONNX bridge ({MODEL_PATH.name}) listening on http://{HOST}:{PORT} (ready={ENGINE.ready})",
        flush=True,
    )
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
