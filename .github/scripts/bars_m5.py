"""5-minute candles for the system chart of the web app (user, 31 Dec 2026): the short systems (M5 / M10 / M15) are drawn on them.

Exness 5-minute history exists only on the PC, so this takes the last ~58 days of the free feeds (Yahoo; Binance for crypto) and
moves them onto the Exness price level with the H1 candles the PC publishes (data/exness/recent). DISPLAY ONLY: nothing here
is used for signals, orders or research. Output: out/{SYM}.json = {src, t, digits, bars: [[unix / 300, o, h, l, c, volume]]}.
"""
import json
import sys
import time
import urllib.request
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
YAHOO = {"XAUUSD": "GC=F", "NAS100": "NQ=F", "US500": "ES=F", "US30": "YM=F", "USOIL": "CL=F", "DE30": "^GDAXI", "JP225": "NIY=F",
         "USDJPY": "JPY=X", "GBPUSD": "GBPUSD=X", "EURUSD": "EURUSD=X"}
BINANCE = {"BTCUSD": "BTCUSDT"}
DIGITS = {"US30": 1}


def binance(tick: str) -> pd.DataFrame:
    end, rows = int(time.time() * 1000), []
    t = end - 58 * 86400_000
    while t < end:
        u = f"https://data-api.binance.vision/api/v3/klines?symbol={tick}&interval=5m&limit=1000&startTime={t}"
        with urllib.request.urlopen(u, timeout=30) as r:
            k = json.load(r)
        if not k:
            break
        rows += k
        t = k[-1][0] + 300_000
    d = pd.DataFrame([[float(x) for x in r[:6]] for r in rows], columns=["t", "open", "high", "low", "close", "volume"])
    return d.assign(t=(d.t // 1000).astype(int)).set_index("t")


def yahoo(tick: str) -> pd.DataFrame:
    import yfinance as yf
    d = yf.Ticker(tick).history(period="58d", interval="5m", prepost=True, auto_adjust=False)
    if d is None or d.empty:
        raise RuntimeError(f"no 5-minute bars for {tick}")
    d = d.rename(columns=str.lower)[["open", "high", "low", "close", "volume"]].dropna()
    d.index = [int(x.timestamp()) for x in d.index]
    return d[(d[["open", "high", "low", "close"]] > 0).all(axis=1)]


def to_exness(d: pd.DataFrame, sym: str) -> tuple[pd.DataFrame, bool]:
    """Free feed x (Exness / feed), the ratio measured per day on the hours both have (futures and spot differ a little)."""
    f = ROOT / "data" / "exness" / "recent" / f"{sym}_H1.csv"
    if not f.exists():
        return d, False
    e = pd.read_csv(f)
    ex = pd.Series(e.close.values, index=[int(pd.Timestamp(x).timestamp()) for x in e.time])
    h1 = d.close.groupby(d.index // 3600 * 3600).last()
    r = (ex / h1).dropna()
    r = r[(r - r.median()).abs() < 0.03]
    if len(r) < 20:
        return d, False
    day = r.groupby(r.index // 86400).median()
    k = pd.Series(d.index // 86400, index=d.index)
    m = k.map(day.reindex(range(int(k.min()), int(k.max()) + 1)).ffill().bfill())
    d = d.copy()
    for c in ("open", "high", "low", "close"):
        d[c] = d[c] * m
    return d, True


def main() -> int:
    out = ROOT / "out"
    out.mkdir(exist_ok=True)
    dg = {s["symbol"] if "symbol" in s else k: s.get("digits") for k, s in json.loads((ROOT / "data/exness/costs.json").read_text())["symbols"].items()}
    n = 0
    for sym, tick in {**YAHOO, **BINANCE}.items():
        try:
            d, fixed = to_exness(binance(tick) if sym in BINANCE else yahoo(tick), sym)
        except Exception as e:                                           # one market missing never stops the others
            print(f"::warning::{sym}: {e}")
            continue
        d = d[~d.index.duplicated()].sort_index()
        g = int(DIGITS.get(sym) or dg.get(sym) or 2)
        bars = [[int(t) // 300, round(o, g), round(max(h, o, c), g), round(min(l, o, c), g), round(c, g), int(v)] for t, o, h, l, c, v in d.itertuples()]
        (out / f"{sym}.json").write_text(json.dumps({"src": "Binance" if sym in BINANCE else "Yahoo", "fit": fixed, "t": int(time.time()), "digits": g, "bars": bars},
                                                    separators=(",", ":")))
        print(sym, len(bars), "fit" if fixed else "raw", bars[-1])
        n += 1
    return 0 if n else 1


if __name__ == "__main__":
    sys.exit(main())
