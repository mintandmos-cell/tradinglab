"""Rolling walk-forward optimisation and the random-entry benchmark.

Every grid combination is backtested once over the full history (indicators are causal, so a
trade's outcome does not depend on where a window starts). Each fold then picks the combination
with the best in-sample t-statistic and trades it — untouched — in the following out-of-sample
window. If no combination is positive in-sample, the fold stays flat. The stitched OOS trades are
the only numbers used to judge a system.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from . import indicators as ta
from .data import add_months, period_start
from .engine import cost_by_bar, cost_price, exit_rules, hold_bars, rollover_weights, run, simulate, swap_r, uses_reverse, week_guard
from .strategies import signals as strat_signals
from .metrics import summarize
from .strategies import grid


def _tstat(r: np.ndarray) -> float:
    if len(r) < 3:
        return -np.inf
    sd = r.std(ddof=1)
    return float(r.mean() / sd * np.sqrt(len(r))) if sd > 0 else -np.inf


def neighbours(combos: list[dict]) -> list[list[int]]:
    """For each parameter set: the sets that differ in ONE parameter by one step of that parameter's grid (its neighbours
    on the parameter map). Used to pick a set on a plateau, not on a lone peak (Pardo 2008)."""
    keys = sorted({k for p in combos for k in p if k != "max_hold_h"})
    vals = {k: sorted({p.get(k, 0) for p in combos}) for k in keys}
    pos = [{k: vals[k].index(p.get(k, 0)) for k in keys} for p in combos]
    out = []
    for i, a in enumerate(pos):
        nb = []
        for j, b in enumerate(pos):
            if i != j:
                diff = [k for k in keys if a[k] != b[k]]
                if len(diff) == 1 and abs(a[diff[0]] - b[diff[0]]) == 1:
                    nb.append(j)
        out.append(nb)
    return out


def backtest_combos(df: pd.DataFrame, strategy_id: str, spec: dict, tf: str, combos: list[dict]) -> list[dict]:
    runs, cache = [], {}
    for p in combos:
        tr = run(df, strategy_id, p, spec, tf, sig_cache=cache)["trades"]
        runs.append({
            "params": p, "trades": tr,
            "t": pd.DatetimeIndex([x["entry_time"] for x in tr]) if tr else pd.DatetimeIndex([], tz="UTC"),
            "x": pd.DatetimeIndex([x["exit_time"] for x in tr]) if tr else pd.DatetimeIndex([], tz="UTC"),
            "r": np.array([x["r"] for x in tr], float),
        })
    return runs


def walk_forward(df: pd.DataFrame, strategy_id: str, spec: dict, tf: str, cfg: dict, combos: list[dict] | None = None,
                 runs: list[dict] | None = None) -> dict:
    """runs = the full-history backtest of every combo, reusable across window lengths (robustness test)."""
    combos = combos or grid(strategy_id, cfg.get("max_hold_hours", 120))
    win = (cfg.get("wfa") or {}).get(tf) if not cfg.get("wfa_override") else None
    # per-TF windows (user, 3 Nov 2026): H1 IS 2 y / OOS 1 y, H4 and D1 IS 3 y / OOS 1 y, a new fold every year
    is_m = int(win["is_months"]) if win else cfg.get("is_months", 24)
    oos_m = int(win["oos_months"]) if win else cfg.get("oos_months", 3)
    min_tr = cfg.get("min_is_trades", 20)
    # WFA rules (user, 3 Nov 2026 — fixed before seeing any result):
    #  * in-sample = ALL history before the fold ("expanding", at least is_months) — 12 rolling months gave H4/D1 systems
    #    too few trades to choose from, so they rarely traded; "rolling" keeps the old behaviour (robustness variants)
    #  * the set is chosen on a PLATEAU: half its own in-sample t, half the mean t of its neighbours on the parameter map
    #  * hysteresis: the set traded last quarter is kept unless another one scores clearly better (switch_margin in t)
    mode = (win or {}).get("is_mode") or cfg.get("is_mode", "expanding")
    plateau_w = float(cfg.get("plateau_weight", 0.5))
    margin = float(cfg.get("switch_margin", 0.5))
    runs = runs if runs is not None else backtest_combos(df, strategy_id, spec, tf, combos)
    nbs = neighbours([rr["params"] for rr in runs])
    # Calendar-aligned folds (user's rule, 27 Oct 2026): OOS windows are calendar periods (quarters for 3 months) on the
    # broker clock and every candidate is cut at the SAME research cut-off (start of the current quarter), so all systems
    # sit the same exam; the live parameters are what the in-sample window just before the cut-off picks, traded unchanged
    # for the following period (= the next out-of-sample fold, now happening live).
    first = df.index[0] + pd.Timedelta(days=30)
    # folds are counted BACKWARDS from the research cut-off (start of the current quarter), so the last OOS fold ends
    # exactly at the cut-off whatever the fold length (a 12-month fold must not snap the cut-off back to 1 January)
    end = pd.Timestamp(cfg["cutoff"]) if cfg.get("cutoff") else period_start(df.index[-1], 3)
    starts = []
    q = add_months(end, -oos_m)
    while add_months(q, -is_m) >= first:
        starts.insert(0, q)
        q = add_months(q, -oos_m)
    folds, oos_trades, is_rates = [], [], []
    last_pick = None

    def pick(a, b, prev=None):
        raw, valid = [], []
        for rr in runs:
            # audit 25 Dec 2026: a trade still open at b has no result yet on that day - it may not help the choice
            x = rr["r"][(rr["t"] >= a) & (rr["t"] < b) & (rr["x"] < b)]
            t = _tstat(x) if len(x) >= 3 else -np.inf
            raw.append(t if np.isfinite(t) else 0.0)
            valid.append(len(x) >= min_tr and x.mean() > 0 and np.isfinite(t))
        score = [(1 - plateau_w) * raw[j] + plateau_w * (np.mean([raw[k] for k in nbs[j]]) if nbs[j] else raw[j])
                 for j in range(len(runs))]
        best, best_s = None, -np.inf
        for j in range(len(runs)):
            if valid[j] and score[j] > best_s:
                best, best_s = j, score[j]
        if prev is not None and best is not None and prev != best and valid[prev] and score[prev] >= best_s - margin:
            best, best_s = prev, score[prev]
        return best, (raw[best] if best is not None else -np.inf)

    for q in starts:
        is_start = first if mode == "expanding" else add_months(q, -is_m)
        is_end, oos_end = q, min(add_months(q, oos_m), end)
        best, best_t = pick(is_start, is_end, last_pick)
        last_pick = best if best is not None else last_pick
        fold = {"is_start": is_start.isoformat(), "is_end": is_end.isoformat(), "oos_start": is_end.isoformat(),
                "oos_end": oos_end.isoformat(), "partial": False}
        if best is None:
            fold.update(params=None, is_trades=0, is_exp=None, oos_trades=0, oos_r=0.0, oos_exp=None)
        else:
            rr = runs[best]
            mi = (rr["t"] >= is_start) & (rr["t"] < is_end) & (rr["x"] < is_end)
            mo = (rr["t"] >= is_end) & (rr["t"] < oos_end)
            x_is, x_oos = rr["r"][mi], rr["r"][mo]
            is_rates.append(x_is.sum() / max(1.0, (is_end - is_start).days / 30.44))
            for t_idx in np.flatnonzero(mo):
                oos_trades.append({**rr["trades"][t_idx], "combo": best, "fold": len(folds)})
            fold.update(params=rr["params"], combo=best, is_trades=int(len(x_is)), is_exp=round(float(x_is.mean()), 4),
                        is_t=round(best_t, 2), oos_trades=int(len(x_oos)), oos_r=round(float(x_oos.sum()), 2),
                        oos_exp=round(float(x_oos.mean()), 4) if len(x_oos) else None)
        folds.append(fold)

    # live parameters: in-sample = the is_m months before the cut-off, traded from the cut-off for one period
    cur, cur_t = pick(first if mode == "expanding" else add_months(end, -is_m), end, last_pick)
    # live set: chosen at the cut-off with the same rule and traded unchanged until the next yearly research run —
    # exactly like each 12-month OOS fold (user, 9 Nov 2026; was 3 months)
    _pm = int(cfg.get("period_months") or 3)   # until the NEXT period start (11 Nov 2026: the switch-over cut of 1 Oct 2026
    lock = {"start": end.isoformat(), "end": add_months(period_start(end, _pm), _pm).isoformat()}   # ends 1 Jan 2027, not Oct 2027)
    end_eff = end
    oos_trades.sort(key=lambda x: x["entry_time"])
    oos_r = np.array([x["r"] for x in oos_trades], float)
    oos_years = sum((pd.Timestamp(f["oos_end"]) - pd.Timestamp(f["oos_start"])).days for f in folds) / 365.25
    full_exp = [rr["r"].mean() if len(rr["r"]) >= min_tr else -1 for rr in runs]
    chosen = [f.get("combo") for f in folds if f.get("combo") is not None]
    oos_rate = oos_r.sum() / (oos_years * 12) if oos_years > 0 else 0.0
    is_rate = float(np.mean(is_rates)) if is_rates else 0.0
    return {
        "strategy": strategy_id, "tf": tf, "n_combos": len(combos), "folds": folds,
        "oos_trades": oos_trades,
        "oos": summarize(oos_r, oos_years, 1.0, bars=[x["bars"] for x in oos_trades], cost_r=[x["cost_r"] for x in oos_trades]),
        "oos_years": round(oos_years, 2),
        "wfe": round(oos_rate / is_rate, 2) if is_rate > 0 else None,
        "plateau": round(float(np.mean(np.array(full_exp) > 0)), 2),
        "param_switches": int(sum(1 for a, b in zip(chosen, chosen[1:]) if a != b)),
        "distinct_params": len(set(chosen)),
        "current_params": runs[cur]["params"] if cur is not None else None,
        "current_is_t": round(cur_t, 2) if cur is not None else None, "cutoff": end_eff.isoformat(),
        "current_lock": lock,
        "_runs": runs,
        "combos_full": [{"params": rr["params"], "trades": int(len(rr["r"])),
                         "expectancy": round(float(rr["r"].mean()), 4) if len(rr["r"]) else None} for rr in runs],
    }


def random_benchmark(df: pd.DataFrame, wf: dict, spec: dict, tf: str, sims: int = 300, seed: int = 7) -> dict | None:
    """Same exits, same number of trades per fold, same long/short mix — random entry bars.
    Percentile = share of random runs whose mean R is below the system's OOS mean R."""
    trades = wf["oos_trades"]
    if len(trades) < 5:
        return None
    o, h, l, c = (df[k].to_numpy(float) for k in ("open", "high", "low", "close"))
    a = ta.atr(h, l, c, 14)
    idx = df.index
    costs = cost_by_bar(idx, spec)
    W = rollover_weights(idx, spec)
    rules = exit_rules()
    if rules["friday"]:
        wlast, wblock, _ = week_guard(idx, tf)
    else:
        wlast, wblock = None, np.zeros(len(idx), bool)
    sig_cache: dict = {}   # random entries leave on the same exits as the system, incl. its opposite signals
    rng = np.random.default_rng(seed)
    p_long = np.mean([t["dir"] > 0 for t in trades])
    per_fold = {}
    for t in trades:
        f = wf["folds"][t["fold"]]
        lo = idx.searchsorted(pd.Timestamp(f["oos_start"]))
        hi = idx.searchsorted(pd.Timestamp(f["oos_end"])) - 2
        p = f["params"]
        per_fold.setdefault(t["fold"], {"lo": lo, "hi": hi, "n": 0, "p": p})["n"] += 1
    means = np.empty(sims)
    for s in range(sims):
        rs = []
        for f in per_fold.values():
            if f["hi"] <= f["lo"]:
                continue
            H = hold_bars(f["p"], tf, rules)
            key = tuple(sorted(f["p"].items()))
            if uses_reverse(f["p"], rules) and key not in sig_cache:
                sig_cache[key] = strat_signals(wf["strategy"], df, f["p"])[0]
            opp = sig_cache.get(key)
            for i in rng.integers(f["lo"], f["hi"], size=f["n"]):
                if not np.isfinite(a[i]) or a[i] <= 0 or wblock[i + 1]:
                    continue
                d = 1 if rng.random() < p_long else -1
                sl_dist = f["p"]["sl_atr"] * a[i]
                res = simulate(o, h, l, c, i + 1, d, sl_dist, f["p"]["rr"], H, float(costs[i + 1]),
                               int(wlast[i + 1]) if wlast is not None else None, opp,
                               float(f["p"].get("trail_atr") or 0) * a[i])
                if res:
                    rs.append(d * (res[1] - res[3]) / sl_dist - swap_r(W, i + 1, res[0], d, sl_dist, spec, res[3]))
        means[s] = np.mean(rs) if rs else 0.0
    actual = float(np.mean([t["r"] for t in trades]))
    return {"sims": sims, "actual_exp": round(actual, 4), "random_mean": round(float(means.mean()), 4),
            "random_p95": round(float(np.percentile(means, 95)), 4),
            "percentile": round(float((means < actual).mean() * 100), 1)}
