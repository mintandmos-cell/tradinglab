"""Every tested system x market x timeframe in one small table for the web app's "ระบบที่ทดสอบ" tab (user, 25 Dec 2026).
IntradayLab and FourPort write the same format (tools/web_export.py there):
  rows = [system index, market index, timeframe index, status index, trades, R per trade, win rate, profit factor, t,
          holdout R per trade, holdout trades, fresh R per trade, fresh trades, bits of the gates passed (null = not judged)]
"""
from __future__ import annotations

from . import research
from .config import SYMBOLS
from .strategies import STRATEGIES

STATUS = ["ACTIVE", "TRIAL", "WATCH", "OFF"]
TFS = ["H1", "H4", "D1"]


def _r(v, n=4):
    return None if v is None else round(float(v), n)


def table(lat: dict | None = None) -> dict:
    lat = lat or research.latest()
    systems, sidx, symbols, rows = [], {}, [], []
    names: list[dict] = []
    for sym in (s for s in SYMBOLS if s in (lat.get("symbols") or {})):
        entry = lat["symbols"][sym]
        trial = {(x["strategy"], x["tf"]) for x in entry.get("trial_systems") or []}
        symbols.append(sym)
        for c in research.candidates(sym):
            sid = c["strategy"]
            if sid not in STRATEGIES or c.get("tf") not in TFS:
                continue
            if sid not in sidx:
                st = STRATEGIES[sid]
                sidx[sid] = len(systems)
                systems.append([st["no"], st["name"], st["family"], sid])
            gates = c.get("gates") or []
            if len(gates) > len(names):
                names = [{"key": g.get("key"), "name": g.get("name")} for g in gates]
            order = {g.get("key"): g.get("pass") for g in gates}
            o, h, f = c.get("oos_sel") or c.get("oos") or {}, c.get("holdout") or {}, c.get("fresh") or {}
            t = o.get("t_month") if o.get("t_month") is not None else o.get("t_stat")
            status = "TRIAL" if (sid, c["tf"]) in trial and c.get("status") == "WATCH" else c.get("status") or "OFF"
            rows.append([sidx[sid], len(symbols) - 1, TFS.index(c["tf"]), STATUS.index(status), int(o.get("trades") or 0),
                         _r(o.get("expectancy")), _r((o.get("win_rate") or 0) / 100, 3), _r(o.get("pf"), 2), _r(t, 2),
                         _r(h.get("expectancy")), int(h.get("trades") or 0), _r(f.get("expectancy")), int(f.get("trades") or 0),
                         order or None])
    keys = [g["key"] for g in names]
    for r in rows:
        r[-1] = sum(1 << i for i, k in enumerate(keys) if r[-1].get(k)) if r[-1] else None
    q = next((e.get("quarter") for e in (lat.get("symbols") or {}).values() if e.get("quarter")), {}) or {}
    return {"portfolio": "TL", "generated": lat.get("generated"), "cutoff": q.get("cutoff"), "unit": "R", "gates": names,
            "status": STATUS, "systems": systems, "symbols": symbols, "tfs": TFS, "rows": rows}
