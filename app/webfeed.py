"""What the web app shows live from this PC's MetaTrader 5 (user, 25 Dec 2026: one tab per portfolio with a live chart).

  * live.json  every ~60 s: bid / ask of every market, the account and the robot's open positions
  * m15.json   after each M15 close: the last 400 M15 candles of every market (short trades are readable on the chart);
    markets only the other robots trade (EXTRA) also get H1 candles, because they have no history file in this repo
    both on the side branch `pc-live` = one parentless commit, force-moved: main's history stays clean, no workflow starts
  * data/pc_trades.csv on main: every closed position of the robot with swap and commission, after each close

The trading loop only collects (MT5 calls, milliseconds); all uploads run in one background thread with its own connection,
so a slow GitHub never delays an order, and the outage heartbeat (ghsync.beat) stays separate.
"""
from __future__ import annotations

import csv
import io
import json
import logging
import threading
import time
from datetime import datetime, timedelta, timezone

import requests

from . import data, ghsync
from .config import SYMBOLS, load_settings

log = logging.getLogger("tradinglab.webfeed")
BRANCH = "pc-live"
TRADES = "data/pc_trades.csv"
EVERY = 60
M15_BARS = 400
EXTRA = ("US30",)          # traded by IntradayLab / FourPort, not one of the 41 TradingLab markets
SINCE = datetime(2026, 10, 1, tzinfo=timezone.utc)
FIELDS = ["ticket", "opened_utc", "closed_utc", "system", "symbol", "side", "lots", "open", "close", "reason",
          "profit", "swap", "commission", "net"]

_S = requests.Session()
_busy = threading.Lock()
_st = {"at": 0.0, "m15_slot": None, "m15_sha": None, "trades_key": None, "trades_try": 0.0, "error": None}


def _names() -> dict:
    """our symbol -> broker symbol"""
    m = load_settings().get("mt5_symbol_map", {})
    return {s: n for s in (*SYMBOLS, *EXTRA) if (n := data.mt5_resolve(m.get(s, s)))}


def quotes(mt5, names: dict) -> dict:
    """{symbol: [bid, ask, UTC time, account-currency value of a 1.0 move of 1 lot, digits]} - the same Exness contracts
    for all portfolios, so the browser can value every position from it."""
    out = {}
    for sym, name in names.items():
        t = mt5.symbol_info_tick(name)
        if t and t.bid:
            i = mt5.symbol_info(name)
            val = i.trade_tick_value / i.trade_tick_size if i and i.trade_tick_size else None
            out[sym] = [t.bid, t.ask, int(t.time - 3600 * (data.mt5_utc_offset() or 0)), val, i.digits if i else None]
    return out


def candles(mt5, names: dict, frame, bars: int, step: int) -> dict:
    """{symbol: [digits, [[open time / step, open, high-open, low-open, close-open], ...]]}, prices in points."""
    out = {}
    off = int(3600 * (data.mt5_utc_offset() or 0))
    for sym, name in names.items():
        info, r = mt5.symbol_info(name), mt5.copy_rates_from_pos(name, frame, 0, bars)
        if info is None or r is None or not len(r):
            continue
        k = 10 ** info.digits
        rows = []
        for b in r:
            o = round(float(b["open"]) * k)
            rows.append([(int(b["time"]) - off) // step, o, round(float(b["high"]) * k) - o, round(float(b["low"]) * k) - o,
                         round(float(b["close"]) * k) - o])
        out[sym] = [info.digits, rows]
    return out


def trades(mt5, magic: int, reasons: dict, names: dict) -> list[list]:
    """Closed positions of this robot from the account's deal history (entry deal: system, exit deal: reason)."""
    back = {v: k for k, v in names.items()}
    off = timedelta(hours=data.mt5_utc_offset() or 0)
    by: dict = {}
    for d in mt5.history_deals_get(SINCE, datetime.now(timezone.utc) + timedelta(days=1)) or []:
        if d.position_id:
            by.setdefault(d.position_id, []).append(d)
    iso = lambda t: (datetime.fromtimestamp(t, timezone.utc) - off).isoformat(timespec="seconds")
    rows = []
    for pid, ds in by.items():
        first = next((d for d in ds if d.entry == 0), None)
        outs = [d for d in ds if d.entry in (1, 3)]
        if first is None or first.magic != magic or not outs or sum(d.volume for d in outs) < first.volume - 1e-9:
            continue                                                    # manual order, or still (partly) open
        last = outs[-1]
        p, s, c = (sum(getattr(d, k) for d in ds) for k in ("profit", "swap", "commission"))
        rows.append([pid, iso(first.time), iso(last.time), first.comment, back.get(first.symbol, first.symbol),
                     "BUY" if first.type == 0 else "SELL", first.volume, first.price, last.price,
                     reasons.get(last.reason, str(last.reason)), round(p, 2), round(s, 2), round(c, 2), round(p + s + c, 2)])
    return sorted(rows, key=lambda r: (r[2], r[0]))


def to_csv(rows: list[list]) -> bytes:
    f = io.StringIO()
    w = csv.writer(f, lineterminator="\n")
    w.writerow(FIELDS)
    w.writerows(rows)
    return f.getvalue().encode("utf-8")


def _post(kind: str, body: dict) -> str:
    r = _S.post(f"https://api.github.com/repos/{ghsync.REPO}/git/{kind}", headers=ghsync._hdr(), json=body, timeout=30)
    r.raise_for_status()
    return r.json()["sha"]


def _upload(live: dict, bars: dict | None, slot, csv_rows: list | None, key) -> None:
    try:
        try:
            if bars:
                _st["m15_sha"] = _post("blobs", {"content": json.dumps({"t": live["t"], **bars}, separators=(",", ":")),
                                                 "encoding": "utf-8"})
                _st["m15_slot"] = slot
            tree = [{"path": "live.json", "mode": "100644", "type": "blob", "content": json.dumps(live, separators=(",", ":"))}]
            if _st["m15_sha"]:
                tree.append({"path": "m15.json", "mode": "100644", "type": "blob", "sha": _st["m15_sha"]})
            com = _post("commits", {"message": "pc live", "tree": _post("trees", {"tree": tree}), "parents": []})
            base = f"https://api.github.com/repos/{ghsync.REPO}/git/refs"
            r = _S.patch(f"{base}/heads/{BRANCH}", headers=ghsync._hdr(), json={"sha": com, "force": True}, timeout=30)
            if r.status_code in (404, 422):
                r = _S.post(base, headers=ghsync._hdr(), json={"ref": f"refs/heads/{BRANCH}", "sha": com}, timeout=30)
            r.raise_for_status()
            _st["error"] = None
        except Exception as e:
            if repr(e)[:80] != (_st["error"] or "")[:80]:                 # say it once, not every minute
                log.warning("web feed: %r", e)
            _st["error"] = repr(e)
        if csv_rows is not None and ghsync.put_file(TRADES, to_csv(csv_rows), "pc: trades [skip ci]"):
            _st["trades_key"] = key
    finally:
        _busy.release()


def tick(mt5, magic: int, reasons: dict, rows: list[dict], closed: list) -> None:
    """Called by every pass of the robot's loop. rows = its open positions, closed = its recent closes (a change of the
    newest one means a new line for the trade record)."""
    now = time.time()
    if now - _st["at"] < EVERY or not ghsync.token() or not _busy.acquire(blocking=False):
        return
    _st["at"] = now
    try:
        a, names = mt5.account_info(), _names()
        live = {"t": int(now), "balance": getattr(a, "balance", None), "equity": getattr(a, "equity", None),
                "q": quotes(mt5, names), "positions": rows}
        slot = int(now // 900)
        bars = None
        if slot != _st["m15_slot"]:
            bars = {"bars": candles(mt5, names, mt5.TIMEFRAME_M15, M15_BARS, 900),
                    "h1": candles(mt5, {s: n for s, n in names.items() if s in EXTRA}, mt5.TIMEFRAME_H1, 1000, 3600)}
        key, recs = str(closed[0].get("ticket")) if closed else "none", None
        if key != _st["trades_key"] and now - _st["trades_try"] > 300:
            _st["trades_try"] = now
            recs = trades(mt5, magic, reasons, names) or None        # an empty answer never wipes the record
        threading.Thread(target=_upload, args=(live, bars, slot, recs, key), daemon=True).start()
    except Exception:
        _busy.release()
        raise
