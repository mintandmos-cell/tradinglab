"""Draws one trading system on one chart, inside the browser (Pyodide worker web/sysrun.js; user, 31 Dec 2026: tap a system ->
its chart with its own indicators and its backtest entries / exits).

The strategy code that runs here is the research's own code, unchanged: the worker puts the needed files of the repo into
/w/<book> (the private ones are read with the user's own token and never leave the browser). To show the indicators of
systems that only return a signal, every indicator call of the strategy is recorded on its way through (class Trace).
Viewing never changes a live system. Python and numpy / pandas only; numba is replaced by plain Python.
"""
import importlib
import json
import sys
import types

import numpy as np
import pandas as pd

if "numba" not in sys.modules:
    _m = types.ModuleType("numba")
    _m.njit = lambda *a, **k: a[0] if a and callable(a[0]) else (lambda f: f)
    sys.modules["numba"] = _m
for _p in ("/w/TL", "/w/IL", "/w/FP"):
    if _p not in sys.path:
        sys.path.insert(0, _p)

MA = {"ema": "EMA", "sma": "SMA", "rma": "RMA", "wma": "WMA", "hma": "HMA", "dema": "DEMA", "tema": "TEMA", "kama": "KAMA"}
OVER = {"highest": ["สูงสุด {n} แท่ง"], "lowest": ["ต่ำสุด {n} แท่ง"], "bollinger": ["Bollinger กลาง", "Bollinger บน", "Bollinger ล่าง"],
        "bb": ["Bollinger กลาง", "Bollinger บน", "Bollinger ล่าง"], "keltner": ["Keltner กลาง", "Keltner บน", "Keltner ล่าง"],
        "ichimoku": ["Tenkan", "Kijun", "Senkou A", "Senkou B"], "pivots": ["Pivot", "R1", "S1"],
        "prev_day_hl": ["สูงสุดเมื่อวาน", "ต่ำสุดเมื่อวาน"], "session_vwap": ["VWAP"], "swing_levels": ["ยอดล่าสุด", "ก้นล่าสุด"],
        "supertrend": ["Supertrend"], "supertrend_dir": ["Supertrend"], "psar": ["Parabolic SAR"], "psar_dir": ["Parabolic SAR"]}
OSC = {"rsi": ["RSI"], "atr": ["ATR"], "dmi": ["+DI", "−DI", "ADX"], "adx": ["ADX", "+DI", "−DI"], "macd": ["MACD", "Signal", "Histogram"],
       "stoch": ["%K", "%D"], "stochrsi": ["Stoch RSI"], "cci": ["CCI"], "willr": ["Williams %R"], "trix": ["TRIX"], "tsi": ["TSI"],
       "uo": ["Ultimate Osc."], "ao": ["Awesome Osc."], "aroon": ["Aroon ขึ้น", "Aroon ลง"], "vortex": ["VI+", "VI−"], "chop": ["Choppiness"],
       "linreg_slope": ["ความชันเส้นถดถอย"], "zscore": ["Z-score"], "fisher": ["Fisher"], "cmo": ["CMO"], "rvi": ["RVI", "Signal"],
       "elder": ["Bull Power", "Bear Power"], "mfi": ["MFI"], "obv": ["OBV"], "force": ["Force Index"], "crsi": ["Connors RSI"],
       "stc": ["Schaff Trend"], "mass_index": ["Mass Index"], "dpo": ["DPO"], "stdev": ["ส่วนเบี่ยงเบน"]}
VOLUME = {"mfi", "obv", "force", "session_vwap"}
OWN = {"up": "ขาขึ้น", "dn": "ขาลง", "hh": "กรอบบน", "ll": "กรอบล่าง", "hi": "กรอบบน", "lo": "กรอบล่าง", "roc": "ROC (โมเมนตัม)", "mom": "โมเมนตัม", "ibs": "IBS",
       "er": "Efficiency Ratio", "osc": "Oscillator", "cmo": "CMO", "rng": "ความกว้างแท่ง", "ret": "ผลตอบแทน", "sd": "ความผันผวน", "r": "อัตราเปลี่ยนราคา"}
OWN_BY = {"aroon": {"a": "Aroon ขึ้น", "b": "Aroon ลง"}, "vortex": {"a": "VI+", "b": "VI−"}, "cmo": {"d": "การเปลี่ยนราคา"}}
OWN_SKIP = {"sig", "atr", "hr", "cnt", "pc", "po", "path", "net", "out", "n", "i", "tr", "vm", "vp", "hour", "wd", "day"}
SKIP = {"shift", "cross_up", "cross_dn", "day_key", "bars_since_extreme", "rolling_sum", "heikin", "heikin_ashi"}


def _arr(x, n):
    """x as a float array of n values, or None (scalars, flags, other lengths)."""
    try:
        a = np.asarray(x)
        if a.ndim != 1 or len(a) != n or a.dtype == bool or a.dtype.kind not in "fiu":
            return None
        return a.astype(float)
    except Exception:
        return None


class Trace:
    """Records the indicator calls a strategy makes (outermost call only) and the constants its lines are compared with."""

    def __init__(self, mod, d):
        self.mod, self.d, self.n, self.depth = mod, d, len(d), 0
        self.calls, self.keep, self.volume = [], {}, False
        self.close = d["close"].to_numpy(float)

    def near(self, a):
        k = np.isfinite(a)
        if k.sum() < 5:
            return False
        r = np.abs(a[k] / self.close[k] - 1)
        rng = np.nanmedian(self.d["high"].to_numpy(float) - self.d["low"].to_numpy(float))
        return bool(np.nanmedian(r) < 0.25 and np.nanmedian(np.abs(a[k] - self.close[k])) < 400 * rng)

    def __enter__(self):
        T = self
        self.old = {k: f for k, f in vars(self.mod).items() if isinstance(f, types.FunctionType) and f.__module__ == self.mod.__name__}

        def wrap(name, f):
            def g(*a, **k):
                T.depth += 1
                try:
                    out = f(*a, **k)
                finally:
                    T.depth -= 1
                if T.depth == 0:
                    try:
                        T.note(name, a, k, out)
                    except Exception:
                        pass
                return out
            return g
        for k, f in self.old.items():
            setattr(self.mod, k, wrap(k, f))
        R = pd.core.window.rolling.Rolling
        self.R, self.oldR = R, {k: getattr(R, k) for k in ("max", "min", "mean")}

        def wrapR(name, f):
            def g(s, *a, **k):
                out = f(s, *a, **k)
                if T.depth == 0:
                    try:
                        src = _arr(s.obj, T.n)
                        if src is not None and isinstance(s.window, int) and T.near(src) and T.near(_arr(out, T.n)):
                            T.add("over", name, {"max": "สูงสุด", "min": "ต่ำสุด", "mean": "ค่าเฉลี่ย"}[name] + f" {s.window} แท่ง", [("", out)])
                    except Exception:
                        pass
                return out
            return g
        for k, f in self.oldR.items():
            setattr(R, k, wrapR(k, f))
        # series a strategy works out by itself (no indicator function): its own variables, used only when nothing else was recorded
        self.own = {}

        def prof(fr, ev, _):
            if ev == "return" and "strateg" in fr.f_code.co_filename and T.depth == 0:
                for k, v in list(fr.f_locals.items()):
                    if k.startswith("_") or k in ("o", "h", "l", "c", "d", "df", "sig", "s", "a", "hi", "lo", "t", "v", "x") and _arr(v, T.n) is None:
                        continue
                    for i, w in enumerate(v if isinstance(v, tuple) and len(v) < 6 else [v]):
                        x = _arr(w, T.n)
                        if x is not None:
                            T.own.setdefault(k if i == 0 else f"{k}{i + 1}", x)
        sys.setprofile(prof)
        return self

    def __exit__(self, *_):
        sys.setprofile(None)
        for k, f in self.old.items():
            setattr(self.mod, k, f)
        for k, f in self.oldR.items():
            setattr(self.R, k, f)

    def add(self, kind, fn, name, series):
        ser = []
        for lab, x in series:
            a = _arr(x, self.n)
            if a is None or np.isfinite(a).sum() < 2:
                continue
            ser.append((lab, a))
            self.keep[id(x)] = (len(self.calls), x)       # the object is kept alive, so its id stays its own
        if ser:
            self.calls.append({"kind": kind, "fn": fn, "name": name, "series": ser, "levels": []})

    def note(self, name, a, k, out):
        if name in ("cross_up", "cross_dn"):
            b = a[1] if len(a) > 1 else k.get("b")
            hit = self.keep.get(id(a[0]))
            if hit and np.isscalar(b) and float(b) not in self.calls[hit[0]]["levels"]:
                self.calls[hit[0]]["levels"].append(float(b))
            return
        if name in SKIP:
            return
        if name in VOLUME:
            self.volume = True
        nums = [str(int(x) if float(x) == int(x) else x) for x in list(a) + list(k.values())
                if isinstance(x, (int, float, np.integer, np.floating)) and not isinstance(x, bool)]
        p = " " + "/".join(nums) if nums else ""
        parts = list(out) if isinstance(out, (tuple, list)) else [out]
        if name in ("supertrend_dir", "psar_dir"):                 # the strategy needs only the direction: draw its line
            parts = [(_supertrend if name[0] == "s" else _psar)(self.d, *nums)]
        if name in MA:
            v = _arr(parts[0], self.n)
            if v is None:
                return
            src = _arr(a[0], self.n)
            if src is not None and self.near(src) and self.near(v):
                self.add("over", name, MA[name] + p, [("", parts[0])])
            else:
                two = [c for c in self.calls if c["fn"] == name and c["kind"] == "over"][-2:]
                if src is not None and len(two) == 2:                      # the gap of two averages and its own average = MACD
                    k = np.isfinite(src)
                    if k.sum() > 5 and np.allclose(src[k], (two[0]["series"][0][1] - two[1]["series"][0][1])[k], rtol=1e-6):
                        nm = "MACD " + "/".join(c["name"].split()[-1] for c in two) + "/" + (nums[0] if nums else "")
                        self.add("osc", "macd", nm, [("MACD", a[0]), ("Signal", parts[0])])
                        return
                self.add("osc", name, "ค่าที่ระบบใช้ กับ " + MA[name] + p, [("ค่า", a[0] if src is not None else None), (MA[name] + p, parts[0])])
            return
        if name in OVER:
            labs = [x.format(n=nums[0] if nums else "") for x in OVER[name]]
            self.add("over" if self.near(_arr(parts[0], self.n)) else "osc", name, "", [(l + ("" if "{n}" in o else p), x) for l, o, x in zip(labs, OVER[name], parts)])
            return
        labs = OSC.get(name) or [name.upper()]
        self.add("osc", name, labs[0] + p if len(labs) == 1 else name.upper() + p, list(zip(labs + [f"เส้น {i + 1}" for i in range(len(labs), len(parts))], parts)))


def _supertrend(d, n=10, mult=3.0):
    n, mult = int(n), float(mult)
    h, l, c = (d[k].to_numpy(float) for k in ("high", "low", "close"))
    tr = np.maximum(h - l, np.maximum(np.abs(h - np.r_[c[:1], c[:-1]]), np.abs(l - np.r_[c[:1], c[:-1]])))
    a = pd.Series(tr).rolling(n).mean().to_numpy()
    up, dn = (h + l) / 2 - mult * a, (h + l) / 2 + mult * a
    fu, fd, s, out = up.copy(), dn.copy(), 0, np.full(len(c), np.nan)
    for i in range(1, len(c)):
        if np.isnan(a[i]):
            continue
        fu[i] = max(up[i], fu[i - 1]) if c[i - 1] > fu[i - 1] else up[i]
        fd[i] = min(dn[i], fd[i - 1]) if c[i - 1] < fd[i - 1] else dn[i]
        s = 1 if c[i] > fd[i - 1] else -1 if c[i] < fu[i - 1] else s
        out[i] = fu[i] if s > 0 else fd[i] if s < 0 else np.nan
    return out


def _psar(d, step=0.02, mx=0.2):
    step, mx = float(step), float(mx)
    h, l = d["high"].to_numpy(float), d["low"].to_numpy(float)
    out, up, af, ep, sar = np.full(len(h), np.nan), True, step, h[0], l[0]
    for i in range(1, len(h)):
        sar = sar + af * (ep - sar)
        if up:
            sar = min(sar, l[i - 1], l[max(i - 2, 0)])
            if l[i] < sar:
                up, sar, ep, af = False, ep, l[i], step
            elif h[i] > ep:
                ep, af = h[i], min(af + step, mx)
        else:
            sar = max(sar, h[i - 1], h[max(i - 2, 0)])
            if h[i] > sar:
                up, sar, ep, af = True, ep, h[i], step
            elif l[i] < ep:
                ep, af = l[i], min(af + step, mx)
        out[i] = sar
    return out


def _num(a, dg):
    return [None if not np.isfinite(v) else round(float(v), dg) for v in a]


def lines_of(T, named, dg, sid=""):
    """{overlay lines}, [panes]: the strategy's own named lines first, then the recorded ones without repeats."""
    lines, seen, panes = {}, [], []

    def fresh(a):
        for b in seen:
            k = np.isfinite(a) & np.isfinite(b)
            if k.sum() > 5 and np.allclose(a[k], b[k], rtol=1e-9, atol=1e-12):
                return False
        seen.append(a)
        return True

    def put(lab, a):
        base, i = lab, 2
        while lab in lines:
            lab, i = f"{base} ({i})", i + 1
        lines[lab] = _num(a, dg + 1)
    for lab, v in (named or {}).items():
        a = _arr(v, T.n)
        if a is not None and np.isfinite(a).sum() > 1 and fresh(a):
            put(lab, a)
    for c in T.calls:
        if c["kind"] == "over":
            if named and c["fn"] in ("highest", "lowest", "max", "min"):      # the strategy already names its own channel
                continue
            for lab, a in c["series"]:
                if len(lines) < 8 and fresh(a):
                    put((c["name"] + " " + lab).strip(), a)
    todo = [c for c in T.calls if c["kind"] == "osc"]
    todo.sort(key=lambda c: (c["fn"] == "atr", not c["levels"]))              # ATR is mostly a yardstick: last
    for c in todo:
        ser = [(l, a) for l, a in c["series"] if fresh(a)]
        if ser and len(panes) < 3:
            mx = max(float(np.nanmax(np.abs(a))) for _, a in ser) or 1.0
            r = max(2, min(8, int(4 - np.floor(np.log10(mx)))))
            panes.append({"name": c["name"], "levels": c["levels"], "series": [[l, _num(a, r)] for l, a in ser]})
    if not lines and not panes:
        for k in ("open", "high", "low", "close"):
            seen.append(T.d[k].to_numpy(float))
        name = {**OWN, **next((v for k, v in OWN_BY.items() if k in sid), {})}
        rest = []
        for k, a in T.own.items():
            v = a[np.isfinite(a)]
            if k in OWN_SKIP or len(v) < 5 or len(np.unique(v[-600:])) < 8 or not fresh(a):
                continue
            if T.near(a):
                if len(lines) < 6:
                    put(name.get(k, "ระดับราคาที่ระบบใช้"), a)
            elif len(rest) < 6:
                rest.append((name.get(k, "ค่าที่ระบบคำนวณ"), a, float(np.nanmedian(np.abs(v))) or 1e-12))
        for lab, a, m in rest:                                   # lines of the same size share one pane
            r = max(2, min(8, int(4 - np.floor(np.log10(float(np.nanmax(np.abs(a))) or 1.0)))))
            p = next((x for x in panes if 0.2 < x["m"] / m < 5 and len(x["series"]) < 3), None)
            if p is None and len(panes) < 2:
                panes.append(p := {"name": "", "levels": [], "series": [], "m": m})
            if p is not None:
                p["series"].append([lab, _num(a, r)])
        for p in panes:
            p.pop("m")
    return lines, panes


def frame(q):
    b = q["bars"]
    d = pd.DataFrame({k: np.asarray(b[k], float) for k in ("open", "high", "low", "close")},
                     index=pd.DatetimeIndex(pd.to_datetime(np.asarray(b["t"], "int64"), unit="s", utc=True), name="time"))
    d["tick_volume"] = np.asarray(b.get("volume") or np.ones(len(d)), float)
    d["volume"] = d["tick_volume"]
    d["spr"] = float(q.get("spread") or 0)
    d["spread"] = d["spr"]
    d.attrs["symbol"], d.attrs["tf"] = q["sym"], q["tf"]
    return d


def legs(q, d, engine_run, bid_ask, a, spot_fee=None):
    """Trades of the private engines with their price levels, and the one still running (a last bar that ends every trade shows it)."""
    x, n = q["exit"], len(d)
    o, spr = d["open"].to_numpy(float), d["spr"].to_numpy(float)
    t = (d.index - pd.Timestamp(0, tz="UTC")) // pd.Timedelta(seconds=1)
    tr, tr2 = engine_run(False), engine_run(True)

    def one(r, i, done):
        e, k, s = int(r["eb"][i]), int(r["xb"][i]), int(r["side"][i])
        entry = o[e] + (spr[e] if bid_ask and s > 0 else 0.0)
        dist = x["sl"] * a[e - 1]
        cost = spr[e] * (q["slip"] if bid_ask else 1 + q["slip"]) / dist
        R = float(r["r"][i])
        if spot_fee is not None:
            R = (R + spot_fee) * entry / dist                             # money return -> R of the stop, for the price only
        px = entry + s * (R + cost) * dist
        sl, tp = entry - s * dist, entry + s * x["rr"] * dist if x["rr"] > 0 else None
        if x["trail"] and k > e:
            hi, lo = d["high"].to_numpy(float)[e:k], d["low"].to_numpy(float)[e:k] + spr[e:k]
            sl_end = max(sl, hi.max() - x["trail"] * a[e - 1]) if s > 0 else min(sl, lo.min() + x["trail"] * a[e - 1])
        else:
            sl_end = sl
        z = {"entry_time": int(t[e]), "dir": s, "entry": entry, "sl": sl, "tp": tp}
        if not done:
            return {**z, "sl": sl_end, "dist": dist}
        gone = (px - sl_end) * s
        why = "TP" if tp is not None and (px - tp) * s >= -1e-9 else "SL" if gone <= 1e-9 else "END" if q["window"][k] else "REV"
        if why == "SL" and x["trail"] and (sl_end - sl) * s > 1e-9:
            why = "TRAIL"
        return {**z, "exit_time": int(t[k]), "exit": px, "reason": why, "r": round(float(r["r"][i]) * (100 if spot_fee is not None else 1), 3), "bars": k - e + 1}
    out = [one(tr, i, True) for i in range(len(tr["eb"]))]
    run = one(tr2, len(tr2["eb"]) - 1, False) if len(tr2["eb"]) > len(tr["eb"]) else None
    return out, run


def _fp(q, d):
    from fp import data, engine, live_core as L
    from fp.library import System
    pf, tf, sym = q["book"], q["tf"], q["sym"]
    kind = L.KIND[pf]
    s = System(kind, q["sid"])
    el = L.eligible(kind, tf).get(sym) or {}
    p = q.get("params")
    ses = q.get("session") or (p and p[0]) or next(iter(el), "overlap" if kind == "short" else "all")
    sls = el.get(ses) or list(L.config()["eligibility"].get(kind, {}).get("sl_atr") or [1.5])
    x = ({"sl": float(p[2] or max(sls)), "rr": float(p[3]), "trail": float(p[4]), "rev": bool(p[5])} if p
         else {k: v for k, v in s.exits(sls)[0].items() if k in ("sl", "rr", "trail", "rev")})
    gi = int(p[1]) if p else 0
    c = {"kind": kind, "id": q["sid"], "gi": gi, "session": ses, "tf": tf}
    si, win, last = L.sinfo_of(c, d.index)
    mod = sys.modules["fp.il.ind" if s.src == "il" else "fp.tl.indicators"]
    a = L.ind.atr(d).values
    named = {}
    with Trace(mod, d) as T:
        if s.src == "tl":
            sg, named = s._fn(d, {**s.grid[gi], "sl_atr": 1.5, "rr": 0, "trail_atr": 0, "exit_mode": 2, "max_hold_h": 0})
            sig = np.nan_to_num(np.asarray(sg, dtype=float)).astype(np.int8)
        else:
            sig = np.asarray(s.fn(d, s.grid[gi], si)).astype(np.int8)
    q["slip"], q["exit"], q["window"] = float(L.config()["research"]["slip"]), x, last
    fee = float(L.config()["research"]["spot"]["fee_round_trip"][sym]) if kind == "spot" else None

    def go(close_all):
        z = last.copy()
        if close_all:
            z[-1] = True
        b = {"o": d.open.values, "h": d.high.values, "l": d.low.values, "c": d.close.values, "atr": a, "spr": d.spr.values,
             "sess": {ses: (si["in_win"], z, si["first"], win)}, "max_spr": float(L.config()["research"].get("max_entry_spread_r", 0.2))}
        if fee is not None:
            b["long_only"], b["pct_fee"] = True, fee
        return engine.run(b, sig, ses, x, q["slip"])
    tr, op = legs(q, d, go, True, a, fee)
    return T, named, sig, tr, op, {"session": ses, "sessions": list(el) or [ses], "sig": s.grid[gi], **x}, (win if kind == "short" else None)


def _il(q, d):
    from il import data, engine, ind
    from il.mt5conn import config
    from il.strategies import R
    tf, sym, p, z = q["tf"], q["sym"], q.get("params"), R[q["sid"]]
    uni = (config()["pilot"]["universe"].get(tf) or {}).get(sym) or ["ny_open"]
    ses = q.get("session") or (p and p[0]) or uni[0]
    gi = int(p[1]) if p else 0
    x = {"sl": float(p[2]), "rr": float(p[3]), "trail": 0.0, "rev": True} if p else {"sl": 1.0, "rr": 1.5, "trail": 0.0, "rev": True}
    w, last, first = data.session_arrays(d.index, ses, data.TF_MIN[tf])
    win = w & ~data.news_block(d.index)
    a = ind.atr(d).values
    with Trace(ind, d) as T:
        sig = np.asarray(z[3](d, z[4][gi], {"in_win": w, "last": last, "first": first})).astype(np.int8)
    q["slip"], q["exit"], q["window"] = 0.5, x, last

    def go(close_all):
        zl = last.copy()
        if close_all:
            zl[-1] = True
        b = {"o": d.open.values, "h": d.high.values, "l": d.low.values, "c": d.close.values, "atr": a, "spr": d.spr.values, "sess": {ses: (w, zl, first, win)}}
        return engine.run(b, sig, ses, x["sl"], x["rr"], 0.5)
    tr, op = legs(q, d, go, False, a)
    return T, {}, sig, tr, op, {"session": ses, "sessions": list(uni), "sig": z[4][gi], **x}, win


def _tl(q, d):
    from app import engine, indicators as ta
    from app.config import symbol_spec
    from app.strategies import STRATEGIES, normalize
    sid = q["sid"]
    par = normalize(sid, q.get("params"))
    with Trace(ta, d) as T:
        sg, named = STRATEGIES[sid]["fn"](d, par)
    res = engine.run(d, sid, par, symbol_spec(q["sym"]), q["tf"])
    u = lambda x: int(pd.Timestamp(x).timestamp())
    tr = [{"entry_time": u(x["entry_time"]), "exit_time": u(x["exit_time"]), "dir": x["dir"], "entry": x["entry"], "sl": x["sl"], "tp": x["tp"],
           "exit": x["exit"], "reason": str(x["reason"]).upper(), "r": round(float(x["r"]), 3), "bars": x["bars"]} for x in res["trades"]]
    o = res["open_trade"]
    op = {"entry_time": u(o["entry_time"]), "dir": o["dir"], "entry": o["entry"], "sl": o["sl"], "tp": o["tp"], "dist": o["sl_dist"]} if o else None
    keys = ("sl_atr", "rr", "trail_atr", "exit_mode", "max_hold_h")
    return T, named, np.nan_to_num(np.asarray(sg, float)), tr, op, {"sig": {k: v for k, v in par.items() if k not in keys}, "sl": par["sl_atr"], "rr": par["rr"],
                                                                "trail": par.get("trail_atr") or 0, "rev": int(par.get("exit_mode") or 0) != 1}, None


def run(text):
    importlib.invalidate_caches()                      # a book's files may have arrived after the last import
    q = json.loads(text)
    d, dg = frame(q), int(q["digits"])
    T, named, sig, tr, op, par, win = (_tl if q["book"] == "TL" else _il if q["book"] == "IL" else _fp)(q, d)
    lines, panes = lines_of(T, named, dg, q["sid"])
    for x in tr + ([op] if op else []):
        for k in ("entry", "sl", "tp", "exit"):
            if x.get(k) is not None:
                x[k] = round(float(x[k]), dg + 1)
    return json.dumps({"lines": lines, "panes": panes, "trades": tr, "open_trade": op, "params": par, "window": None if win is None else [int(v) for v in win],
                       "last_signal": int(sig[-1]) if len(sig) else 0, "volume": T.volume or "tickvol" in q["sid"], "isDefault": not q.get("params")},
                      default=lambda v: float(v) if isinstance(v, np.floating) else int(v) if isinstance(v, np.integer) else bool(v))
