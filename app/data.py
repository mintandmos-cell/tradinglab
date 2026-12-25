"""Market data: MetaTrader 5 (broker-exact) when available, else Yahoo Finance / Binance.

All bars are UTC, columns open/high/low/close/volume, indexed by bar open time.
H1 is the base series; H4 and D1 are resampled from it so every source behaves the same.
History is cached on disk and merged on refresh, so free-data history grows over time.
"""
from __future__ import annotations

import json
import logging
import os
import threading
import time
import warnings
from datetime import datetime, timezone

import numpy as np
import pandas as pd
import requests

from .config import CACHE_DIR, HISTORY_DIR, SYMBOLS, TIMEFRAMES, load_settings

warnings.filterwarnings("ignore", category=FutureWarning)
warnings.filterwarnings("ignore", module="yfinance")
log = logging.getLogger("tradinglab.data")

_mem: dict[str, tuple[float, pd.DataFrame]] = {}
_lock = threading.RLock()
_mt5_state = {"ok": None, "checked": 0.0, "error": ""}
MT5_MISSING: set = set()       # symbols the last scan had to read from the free feed (MT5 had no bars yet)
REFRESH_SEC = 240


# ----------------------------------------------------------------------------- MT5
DEFAULT_TERMINAL = r"C:\Program Files\MetaTrader 5\terminal64.exe"


def is_foreign_terminal(path: str | None) -> bool:
    """IntradayLab runs its own MT5 in the folder "MetaTrader 5 EXNESS" (24 Nov 2026: both robots on one PC)."""
    parts = [x for x in (path or "").replace("/", "\\").lower().split("\\") if x]
    if parts and parts[-1].endswith(".exe"):
        parts = parts[:-1]
    return bool(parts) and "exness" in parts[-1]


def mt5_terminal_path(settings) -> str | None:
    """The terminal to attach to: local.json mt5_path, else the standard install when it exists (with two terminals on one
    PC, initialize() without a path attaches to whichever runs - possibly IntradayLab's account)."""
    import os
    p = settings.get("mt5_path")
    if p:
        return p
    return DEFAULT_TERMINAL if os.path.exists(DEFAULT_TERMINAL) else None


def _mt5_init(settings) -> bool:
    now = time.time()
    if _mt5_state["ok"] is not None and now - _mt5_state["checked"] < 300:
        return bool(_mt5_state["ok"])
    _mt5_state["checked"] = now
    try:
        import MetaTrader5 as mt5
        ok = mt5.initialize(path=mt5_terminal_path(settings), timeout=20000)
        if ok and mt5.terminal_info() is not None and mt5.terminal_info().connected:
            if is_foreign_terminal(mt5.terminal_info().path):
                # 24 Nov 2026: IntradayLab's own terminal may run on the same PC - never trade or read its account
                mt5.shutdown()
                _mt5_state.update(ok=False, error=f"refused IntradayLab's MT5 terminal ({mt5.terminal_info().path if mt5.terminal_info() else ''}) - set mt5_path")
                return False
            _mt5_state.update(ok=True, error="")
            return True
        _mt5_state.update(ok=False, error=str(mt5.last_error()))
    except Exception as e:  # package missing, terminal not installed, ...
        _mt5_state.update(ok=False, error=repr(e))
    return False


def mt5_status() -> dict:
    s = load_settings()
    if s["data_source"] == "free":
        return {"enabled": False, "connected": False, "error": "data_source = free"}
    ok = _mt5_init(s)
    info = {}
    if ok:
        import MetaTrader5 as mt5
        a = mt5.account_info()
        if a:
            info = {"server": a.server, "currency": a.currency, "balance": a.balance, "leverage": a.leverage}
    return {"enabled": True, "connected": ok, "error": _mt5_state["error"], "account": info}


def mt5_symbol_info(sym: str) -> dict | None:
    s = load_settings()
    if s["data_source"] == "free" or not _mt5_init(s):
        return None
    import MetaTrader5 as mt5
    name = s["mt5_symbol_map"].get(sym, sym)
    mt5.symbol_select(name, True)
    i = mt5.symbol_info(name)
    if not i:
        return None
    return {"name": name, "contract": i.trade_contract_size, "tick_size": i.trade_tick_size,
            "tick_value": i.trade_tick_value, "volume_min": i.volume_min, "volume_step": i.volume_step,
            "digits": i.digits, "bid": i.bid, "ask": i.ask, "spread_price": (i.ask - i.bid) if i.ask and i.bid else None}


# the same market under other brokers' names (Exness: USTEC / US500, The5ers: NAS100 / SP500, ...)
SYMBOL_ALIASES = [
    ["NAS100", "USTEC", "US100", "NDX100", "NQ100", "USTECH", "NAS100USD", "USTEC100"],
    ["US500", "SP500", "SPX500", "US500USD", "SPX", "USA500"],
    ["XAUUSD", "GOLD"],
    ["XAGUSD", "SILVER"],
    ["DE30", "DE40", "GER40", "GER30", "DAX40", "DE30EUR"],
    ["JP225", "JPN225", "NIKKEI", "JP225USD"],
    ["UK100", "FTSE100", "UK100GBP"], ["FR40", "FRA40", "CAC40"], ["HK50", "HSI50", "HK50HKD"], ["AUS200", "AU200", "ASX200"],
    ["XALUSD", "ALUMINIUM", "ALUMINUM"],
    ["USOIL", "WTI", "USOUSD", "CL", "XTIUSD"],
    ["BTCUSD", "BITCOIN"],
    ["ETHUSD", "ETHEREUM"],
]
_resolved: dict[str, str] = {}


def mt5_resolve(name: str) -> str | None:
    """Broker symbol name for a mapped name: exact, then the same market's other names (NAS100 -> USTEC on Exness),
    each also with a broker suffix (XAUUSDm, US500.cash, USTEC.r ...). Shortest match wins."""
    import MetaTrader5 as mt5
    if name in _resolved and mt5.symbol_info(_resolved[name]) is not None:
        return _resolved[name]
    family = next((f for f in SYMBOL_ALIASES if name.upper() in f), [])
    tries = [name] + [a for a in family if a != name.upper()]
    for t in tries:
        if mt5.symbol_info(t) is not None:
            _resolved[name] = t
            return t
    for t in tries:
        cands = sorted((x.name for x in (mt5.symbols_get(f"{t}*") or []) if x.name.upper().startswith(t.upper())), key=len)
        if cands:
            _resolved[name] = cands[0]
            log.info("MT5 symbol %s -> %s", name, cands[0])
            return cands[0]
    return None


_off_cache = {"at": 0.0, "v": None}


def mt5_utc_offset() -> float | None:
    """Hours the connected MT5 server clock is ahead of UTC, measured from the newest tick of the mapped symbols
    (crypto ticks at weekends too). Brokers differ: Exness = 0, most FX brokers = New York close (+2/+3).
    Bar times from the live terminal are converted with THIS, not with settings.mt5_server_time (that one describes
    the exported history files)."""
    if time.time() - _off_cache["at"] < 600:
        return _off_cache["v"]
    import MetaTrader5 as mt5
    newest = 0
    for name in set(load_settings()["mt5_symbol_map"].values()):
        r = mt5_resolve(name)
        t = mt5.symbol_info_tick(r) if r else None
        if t is not None and getattr(t, "time", 0):
            newest = max(newest, int(t.time))
    v = None
    if newest:
        diff = (newest - time.time()) / 3600
        off = round(diff * 2) / 2
        if abs(diff - off) < 0.25 and -14 <= off <= 14:     # a tick from the last ~15 min -> a reliable reading
            v = off
    _off_cache.update(at=time.time(), v=v)
    if v is not None:
        log.info("MT5 server clock = UTC%+g", v)
    return v


def _fetch_mt5(sym: str, settings) -> pd.DataFrame | None:
    import MetaTrader5 as mt5
    name = mt5_resolve(settings["mt5_symbol_map"].get(sym, sym))
    if name is None:
        return None
    mt5.symbol_select(name, True)
    rates = mt5.copy_rates_from_pos(name, mt5.TIMEFRAME_H1, 0, 60000)
    if rates is None or len(rates) == 0:
        log.warning("MT5 no data for %s: %s", name, mt5.last_error())
        return None
    df = pd.DataFrame(rates)
    off = mt5_utc_offset()
    if off is None:                     # no fresh tick anywhere (all markets closed): the configured broker clock
        df.index = server_to_utc(pd.to_datetime(df["time"], unit="s"), settings)
    else:                               # the LIVE terminal's own clock (Exness = UTC+0, many brokers = NY close)
        df.index = pd.to_datetime(df["time"], unit="s", utc=True) - pd.Timedelta(hours=off)
    return df.rename(columns={"tick_volume": "volume"})[["open", "high", "low", "close", "volume"]]


# ----------------------------------------------------------------------------- free sources
def _fetch_yahoo(ticker: str) -> pd.DataFrame:
    import yfinance as yf
    d = yf.download(ticker, period="730d", interval="1h", progress=False, auto_adjust=False, threads=False)
    if d is None or d.empty:
        raise RuntimeError(f"Yahoo returned no data for {ticker}")
    if isinstance(d.columns, pd.MultiIndex):
        d.columns = d.columns.get_level_values(0)
    d = d.rename(columns=str.lower)[["open", "high", "low", "close", "volume"]]
    d.index = pd.to_datetime(d.index, utc=True)
    return d.astype(float)


# api.binance.com refuses US addresses (GitHub Actions runners); the public market-data mirror does not
BINANCE_HOSTS = ("https://data-api.binance.vision", "https://api.binance.com")


def _binance_get(params: dict) -> list:
    err = None
    for host in BINANCE_HOSTS:
        try:
            r = requests.get(host + "/api/v3/klines", params=params, timeout=30)
            r.raise_for_status()
            return r.json()
        except Exception as e:
            err = e
    raise err


def _fetch_binance(pair: str, since_ms: int | None) -> pd.DataFrame:
    start = since_ms or int(datetime(2017, 8, 17, tzinfo=timezone.utc).timestamp() * 1000)
    rows = []
    while True:
        chunk = _binance_get({"symbol": pair, "interval": "1h", "limit": 1000, "startTime": start})
        if not chunk:
            break
        rows.extend(chunk)
        if len(chunk) < 1000:
            break
        start = chunk[-1][0] + 3600_000
    df = pd.DataFrame(rows, columns=["t", "open", "high", "low", "close", "volume", "ct", "qv", "n", "tb", "tq", "i"])
    df.index = pd.to_datetime(df["t"], unit="ms", utc=True)
    return df[["open", "high", "low", "close", "volume"]].astype(float)


# ----------------------------------------------------------------------------- cache + public API
def _cache_path(sym: str, source: str):
    return CACHE_DIR / f"{source}_{sym}_H1.pkl"


def _clean(df: pd.DataFrame) -> pd.DataFrame:
    df = df[~df.index.duplicated(keep="last")].sort_index()
    df = df[(df["high"] >= df["low"]) & (df["close"] > 0)]
    return df.dropna(subset=["open", "high", "low", "close"])


_MODE_CACHE = [0.0, "ny_close"]


def _server_mode(settings=None) -> str:
    if settings is not None:
        return settings.get("mt5_server_time", "ny_close")
    if time.time() - _MODE_CACHE[0] > 60:          # read settings at most once a minute (called in tight loops)
        _MODE_CACHE[:] = [time.time(), load_settings().get("mt5_server_time", "ny_close")]
    return _MODE_CACHE[1]


def server_to_utc(idx, settings=None) -> pd.DatetimeIndex:
    """MT5 bar times are the broker's SERVER clock, not UTC. Most FX brokers run "New York close" servers:
    server time = New York time + 7 h (GMT+2 in winter, GMT+3 while the US is on daylight time), so the
    week opens Monday 00:00 server time. settings.mt5_server_time: "ny_close" (default) | "utc" | hours offset."""
    mode = _server_mode(settings)
    naive = pd.DatetimeIndex(idx).tz_localize(None) if pd.DatetimeIndex(idx).tz is not None else pd.DatetimeIndex(idx)
    if mode == "utc":
        return naive.tz_localize("UTC")
    if mode != "ny_close":
        return (naive - pd.Timedelta(hours=float(mode))).tz_localize("UTC")
    ny = (naive - pd.Timedelta(hours=7)).tz_localize("America/New_York", ambiguous=np.zeros(len(naive), bool),
                                                     nonexistent="shift_forward")
    return ny.tz_convert("UTC")


EXNESS_DIR = HISTORY_DIR.parent / "history_exness"


def _seed_exness(sym: str) -> pd.DataFrame | None:
    """The user's broker (Exness) H1 history, exported by the PC robot (data/history_exness, bar times already UTC).
    User's rule (2 Nov 2026): research and backtests run on THIS broker's prices."""
    f = EXNESS_DIR / f"{sym}_H1.csv.gz"
    if not f.exists():
        return None
    try:
        d = pd.read_csv(f)
        d.index = pd.to_datetime(d.pop("time"), utc=True)
        month = d.index.year * 12 + d.index.month
        counts = pd.Series(1, index=month).groupby(level=0).size()
        dense = counts[counts > 120]                    # skip daily-bars-as-H1 padding (stocks trade ~7 h a day)
        if len(dense):
            d = d[month >= int(dense.index.min())]
            # tools/check_history (3 Nov 2026): BTCUSD jumps 2014 -> 2017 and is sparse (2-100 bars a month) until Feb 2018;
            # start after the LAST thin month (the newest month may be partial), so no fold or trade spans holes
            counts = counts[counts.index >= int(dense.index.min())].iloc[:-1]
            thin = counts[counts <= 120]
            if len(thin):
                month = d.index.year * 12 + d.index.month
                d = d[month > int(thin.index.max())]
            gaps = d.index.to_series().diff()
            hole = gaps[gaps > pd.Timedelta(days=7)]     # a week+ without bars (holidays are shorter): start after it
            if len(hole):
                d = d[d.index >= hole.index[-1]]
        d = d.iloc[:-1]                                  # the export's last bar was still forming
        d = d[["open", "high", "low", "close", "volume"]].astype(float)
        q0 = jumpy_until(d)                              # old years stitched from sparse quotes: start after them
        if q0 is not None:
            d = d[d.index >= q0]
        br = _bridge(sym)                                # bars between the export and the recent file (extend_history)
        if br is not None and len(br):
            d = pd.concat([d, br])
        rec = recent_exness(sym)                         # the PC's newest closed MT5 bars (published every hour)
        if rec is not None and len(rec):
            d = pd.concat([d, rec])
        return _clean(d)
    except Exception as e:
        log.warning("Exness history %s unreadable: %s", sym, e)
        return None


def gap_ratio_by_year(d: pd.DataFrame) -> pd.Series:
    """Per year: mean |open - previous close| of back-to-back H1 bars, in % of the median bar range. A real feed opens a
    bar where the last one closed (1-3 %). Old broker history built from sparse quotes does not (5-20 %): every bar starts
    with a jump no order could have traded, which pays mean-reversion systems a fake 0.5 R a trade (10 Nov 2026 audit:
    NZDUSD 2002-2007; every FX pair before 2009; XPTUSD before 2020). Years with < 1000 bars are left out."""
    cont = (d.index.to_series().diff() == pd.Timedelta(hours=1)).to_numpy()
    gap = (d["open"] - d["close"].shift()).abs()[cont]
    rng = (d["high"] - d["low"])[cont]
    y = gap.index.year
    n = gap.groupby(y).size()
    r = 100 * gap.groupby(y).mean() / rng.groupby(y).median().replace(0, np.nan)
    return r[n >= 1000].dropna()


def jumpy_until(d: pd.DataFrame) -> pd.Timestamp | None:
    """1 Jan after the last "jumpy" year: gap ratio above max(4 %, 1.8 x the median of the newest 5 full years).
    None = the whole history is fine. Rule fixed from the data's own quality, never from test results."""
    r = gap_ratio_by_year(d)
    if len(r) < 3:
        return None
    base = float(r.iloc[:-1].tail(5).median())           # the newest year may be partial
    bad = r[r > max(4.0, 1.8 * base)]
    return pd.Timestamp(year=int(bad.index.max()) + 1, month=1, day=1, tz="UTC") if len(bad) else None


EXNESS_RECENT = HISTORY_DIR.parent / "exness" / "recent"


def recent_exness(sym: str) -> pd.DataFrame | None:
    """data/exness/recent/{SYM}_H1.csv = the last ~1500 CLOSED H1 bars of the user's Exness MT5, in UTC, pushed by the PC
    robot after every hourly scan (user, 4 Nov 2026: chart, cloud signals and MT5 must show the same candles)."""
    f = EXNESS_RECENT / f"{sym}_H1.csv"
    if not f.exists():
        return None
    try:
        d = pd.read_csv(f)
        d.index = pd.to_datetime(d.pop("time"), utc=True)
        return d[["open", "high", "low", "close", "volume"]].astype(float)
    except Exception as e:
        log.warning("recent Exness bars %s unreadable: %s", sym, e)
        return None


# Audit 25 Dec 2026: the export (data/history_exness) is a snapshot of Nov 2026 and the recent file keeps only 1500 bars, so
# from ~4 Jan 2027 (BTC / ETH; FX and metals weeks later) a growing hole would have opened between the two - in the charts,
# the cloud scan and every later research. The bars about to drop out of the recent file are kept in a small bridge file.
EXNESS_BRIDGE = HISTORY_DIR.parent / "exness" / "bridge"
BRIDGE_OVERLAP = pd.Timedelta(days=20)


def _bridge(sym: str) -> pd.DataFrame | None:
    f = EXNESS_BRIDGE / f"{sym}_H1.csv.gz"
    if not f.exists():
        return None
    d = pd.read_csv(f)
    d.index = pd.to_datetime(d.pop("time"), utc=True)
    return d[["open", "high", "low", "close", "volume"]].astype(float)


def _export_end(sym: str) -> pd.Timestamp | None:
    """Last complete bar of the export (its final bar was still forming)."""
    f = EXNESS_DIR / f"{sym}_H1.csv.gz"
    if not f.exists():
        return None
    t = pd.read_csv(f, usecols=["time"])["time"]
    return pd.to_datetime(t.iloc[-2], utc=True) if len(t) > 1 else None


def history_gap(sym: str) -> pd.Timedelta | None:
    """Time without bars between export + bridge and the recent file (negative = they overlap; None = nothing to join)."""
    end, rec, br = _export_end(sym), recent_exness(sym), _bridge(sym)
    if end is None or rec is None or not len(rec):
        return None
    if br is not None and len(br):
        end = max(end, br.index[-1])
    return rec.index[0] - end


def extend_history() -> list[str]:
    """Cloud scan: copy the recent bars into the bridge file while they still overlap (< 20 days left, so each file is
    rewritten every month or two, not hourly). Returns the symbols written."""
    done = []
    for sym in SYMBOLS:
        try:
            gap = history_gap(sym)
            if gap is None or gap < -BRIDGE_OVERLAP:
                continue
            end, rec, br = _export_end(sym), recent_exness(sym), _bridge(sym)
            d = _clean(pd.concat([x for x in (br, rec) if x is not None]))
            d = d[d.index > end]                         # a newer export replaces what it covers
            EXNESS_BRIDGE.mkdir(parents=True, exist_ok=True)
            out = d.reset_index(names="time")
            out["time"] = out["time"].dt.strftime("%Y-%m-%dT%H:%M:%SZ")
            out.to_csv(EXNESS_BRIDGE / f"{sym}_H1.csv.gz", index=False, compression={"method": "gzip", "mtime": 0})
            done.append(sym)
        except Exception as e:
            log.warning("bridge %s: %s", sym, e)
    return done


def history_source(sym: str) -> str:
    """Which long price history the research of a symbol is built on: 'exness' (the user's broker, data/history_exness),
    'mt5' (older MT5 / Dukascopy files in data/history) or 'free' (free feeds only). A change means different prices,
    so systems are judged again from scratch (user, 2 Nov 2026)."""
    ex = _seed_exness(sym)
    if ex is not None and len(ex) > 1000:
        # with the first month: cutting bad old data (tools/check_history, 3 Nov 2026) is a change of prices too
        # + the broker clock H4 / D1 are cut on (4 Nov 2026: NY close -> Exness UTC changes every H4 / D1 candle)
        from .config import swap_mode           # + whether this symbol's tests charge swap (a cost change re-judges too)
        return f"exness@{ex.index[0]:%Y-%m}/{_server_mode()}" + ("/swap" if swap_mode(None, sym) == "charged" else "")
    return "mt5" if (HISTORY_DIR / f"{sym}_H1.csv.gz").exists() else "free"


def _seed(sym: str) -> pd.DataFrame | None:
    """Long H1 history: the Exness export first (user's broker), else the older MT5/Dukascopy files in data/history."""
    ex = _seed_exness(sym)
    if ex is not None and len(ex) > 1000:
        return ex
    f = HISTORY_DIR / f"{sym}_H1.csv.gz"
    if not f.exists():
        return None
    try:
        d = pd.read_csv(f)
        # exported from an older MT5 in ITS server time (New York close), whatever clock the live broker uses
        d.index = server_to_utc(pd.to_datetime(d.pop("time"), unit="s"),
                                {"mt5_server_time": load_settings().get("history_server_time", "ny_close")})
        d["volume"] = 0.0
        # brokers pad old history with DAILY bars stored as H1 (~22 a month, e.g. EURUSD 1971-1998, NAS100 2011-2020):
        # start at the first month that really has hourly bars (> 250 a month), otherwise ATR / signals mix daily and hourly
        month = d.index.year * 12 + d.index.month
        counts = pd.Series(1, index=month).groupby(level=0).size()
        dense = counts[counts > 250]
        if len(dense):
            d = d[month >= int(dense.index.min())]
        return _clean(d.astype(float))
    except Exception as e:
        log.warning("history %s unreadable: %s", sym, e)
        return None


def with_history(sym: str, live: pd.DataFrame) -> pd.DataFrame:
    """Dukascopy history + the newer free-data bars, the latter scaled onto the history's price level.

    Yahoo gold / indices are futures (contango, a few dollars/points off spot); a ratio measured on the
    overlapping bars removes that step so the joined series has no artificial jump."""
    seed = _seed(sym)
    if seed is None or seed.empty:
        return live
    if live is None or live.empty:
        return seed
    common = seed.index.intersection(live.index)[-500:]
    if len(common) >= 20:
        ratio = float(np.median(seed.close.loc[common].to_numpy() / live.close.loc[common].to_numpy()))
    else:
        prev = live.close[live.index <= seed.index[-1]]
        ratio = float(seed.close.iloc[-1] / prev.iloc[-1]) if len(prev) else 1.0
    if not np.isfinite(ratio) or abs(ratio - 1) > 0.05:
        # the free feed is on another price scale (9 Nov 2026: e.g. copper per pound vs per tonne): never glue it on
        log.warning("%s: free feed off by x%.3f vs the broker history - newest free bars not used", sym, ratio)
        return seed
    tail = live[live.index > seed.index[-1]].copy()
    for k in ("open", "high", "low", "close"):
        tail[k] = tail[k] * ratio
    return _clean(pd.concat([seed, tail]))


# ---------------------------------------------------------------- Twelve Data (spot FX / gold) — user's request 27 Oct 2026
# Yahoo gold is a futures contract (a few dollars off the broker's spot price) and its FX bars are rough, so with the
# repository secret TWELVE_DATA_KEY the newest H1 bars of these symbols come from Twelve Data's spot feed instead —
# the same feed the chart page shows. Free plan: 800 requests a day, so each symbol is fetched at most once per hour.
TWELVE = {"EURUSD": "EUR/USD", "GBPUSD": "GBP/USD", "USDJPY": "USD/JPY", "XAUUSD": "XAU/USD",
          "GBPJPY": "GBP/JPY", "AUDUSD": "AUD/USD", "USDCAD": "USD/CAD", "XAGUSD": "XAG/USD"}
PRICE_SOURCE: dict[str, str] = {}


def _twelve_key() -> str:
    return os.environ.get("TWELVE_DATA_KEY", "").strip()


def twelve_h1(sym: str) -> pd.DataFrame | None:
    if sym not in TWELVE:
        return None
    path = CACHE_DIR / f"twelve_{sym}_H1.pkl"
    meta = CACHE_DIR / f"twelve_{sym}_H1.json"
    cached = pd.read_pickle(path) if path.exists() else None
    key = _twelve_key()
    if not key or os.environ.get("TL_OFFLINE"):
        return cached
    try:
        last = json.loads(meta.read_text()).get("fetched") if meta.exists() else None
    except Exception:
        last = None
    now = datetime.now(timezone.utc)
    if cached is not None and last and pd.Timestamp(last).floor("h") >= pd.Timestamp(now).floor("h"):
        return cached                                    # already fetched after the latest hourly close
    try:
        r = requests.get("https://api.twelvedata.com/time_series", timeout=30, params={
            "symbol": TWELVE[sym], "interval": "1h", "timezone": "UTC", "apikey": key,
            "outputsize": 5000 if cached is None or cached.empty else 80})
        j = r.json()
        if j.get("status") == "error" or "values" not in j:
            raise RuntimeError(j.get("message") or "no data")
        d = pd.DataFrame(j["values"])
        d.index = pd.to_datetime(d.pop("datetime"), utc=True)
        d = d[["open", "high", "low", "close"]].astype(float)
        d["volume"] = 0.0
        d = d[d.high > d.low]                            # flat bars = market closed (weekends, holidays)
        df = _clean(pd.concat([cached, d]) if cached is not None else d)
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        df.to_pickle(path)
        meta.write_text(json.dumps({"fetched": now.isoformat()}))
        if os.environ.get("GITHUB_ACTIONS"):
            print(f"::notice title=Twelve Data::{sym} ok — {len(d)} bars fetched, {d.index.min():%Y-%m-%d} → {d.index.max():%Y-%m-%d %H:%M} UTC", flush=True)
        return df
    except Exception as e:
        log.warning("Twelve Data %s failed (%s); using %s", sym, e, "cache" if cached is not None else "Yahoo")
        if os.environ.get("GITHUB_ACTIONS"):
            print(f"::warning title=Twelve Data::{sym} failed ({e}) — using {'cache' if cached is not None else 'Yahoo'}", flush=True)
        return cached


def with_twelve(sym: str, df: pd.DataFrame) -> pd.DataFrame:
    """MT5 history (+ Yahoo where needed) with the Twelve Data spot bars as the newest part."""
    tw = twelve_h1(sym)
    if tw is None or tw.empty:
        return df
    seed = _seed(sym)
    ratio = 1.0
    if seed is not None and not seed.empty:
        common = seed.index.intersection(tw.index)[-500:]
        if len(common) >= 20:
            ratio = float(np.median(seed.close.loc[common].to_numpy() / tw.close.loc[common].to_numpy()))
            if not np.isfinite(ratio) or abs(ratio - 1) > 0.02:     # spot vs broker spot: should be ~1
                ratio = 1.0
    tw = tw.copy()
    for k in ("open", "high", "low", "close"):
        tw[k] = tw[k] * ratio
    cut = seed.index[-1] if seed is not None and not seed.empty and seed.index[-1] >= tw.index[0] else tw.index[0] - pd.Timedelta(seconds=1)
    PRICE_SOURCE[sym] = "twelve"
    return _clean(pd.concat([df[df.index <= cut], tw[tw.index > cut]]))


def price_source(sym: str, settings=None) -> str:
    """Where the bars of a symbol come from (shown on signals / chart / Lab): the Exness MT5 history + the PC's recent
    Exness bars, and the free feed only for bars after those (9 Nov 2026: the label said 'yahoo' for Exness data)."""
    src = source_for(sym, settings)
    if src == "mt5":
        return "Exness MT5"
    free = PRICE_SOURCE.get(sym, src) if src == "yahoo" else src
    if (EXNESS_DIR / f"{sym}_H1.csv.gz").exists():
        return f"Exness MT5 (แท่งที่ใหม่กว่านั้น: {free})"
    return free



def source_for(sym: str, settings=None) -> str:
    settings = settings or load_settings()
    if settings["data_source"] in ("auto", "mt5") and _mt5_init(settings):
        return "mt5"
    return "binance" if "binance" in SYMBOLS[sym] else "yahoo"


def market_hours(sym: str, df: pd.DataFrame, settings=None) -> pd.DataFrame:
    """FX / gold / indices trade Monday 00:00 – Friday 24:00 on the broker clock (like MT5). Free feeds sometimes print
    flat 'bars' on Saturday / Sunday: drop them so charts, indicators and backtests never see a fake weekend."""
    if SYMBOLS.get(sym, {}).get("group") == "Crypto" or df is None or df.empty:
        return df
    srv = utc_to_server(df.index, settings)
    wd = srv.dayofweek
    if _server_mode(settings) == "utc":   # Exness (GMT+0): the week opens Sunday ~21-22 UTC and MT5 shows those bars
        return df[(wd < 5) | ((wd == 6) & (srv.hour >= 20))]
    return df[wd < 5]


def load_h1(sym: str, refresh: bool = False, src: str | None = None) -> pd.DataFrame:
    settings = load_settings()
    src = src or source_for(sym, settings)
    key = f"{src}:{sym}"
    with _lock:
        hit = _mem.get(key)
        if hit and not refresh and time.time() - hit[0] < REFRESH_SEC:
            return hit[1]
        path = _cache_path(sym, src)
        # MT5 hands over 60 000 bars every time: never merge with an older cache (it may hold another broker's clock)
        cached = pd.read_pickle(path) if path.exists() and src != "mt5" else None
        try:
            if cached is not None and os.environ.get("TL_OFFLINE"):   # research matrix jobs: prices were fetched once by "prefetch"
                new = None
            elif src == "mt5":
                new = _fetch_mt5(sym, settings)
                if new is None and cached is None:   # this broker has no such symbol (or MT5 hiccup): use the free feed
                    log.warning("MT5 has no data for %s — using the free feed for it", sym)
                    MT5_MISSING.add(sym)
                    return load_h1(sym, refresh, "binance" if "binance" in SYMBOLS[sym] else "yahoo")
            elif src == "binance":
                since = int(cached.index[-1].timestamp() * 1000) if cached is not None and len(cached) else None
                new = _fetch_binance(SYMBOLS[sym]["binance"], since)
            else:
                new = _fetch_yahoo(SYMBOLS[sym]["yahoo"])
                mult = float(SYMBOLS[sym].get("yahoo_mult") or 1)      # unit change, e.g. copper USD/lb -> USD/tonne
                if new is not None and mult != 1:
                    new = new.copy()
                    for k in ("open", "high", "low", "close"):
                        new[k] = new[k] * mult
            df = _clean(pd.concat([cached, new]) if cached is not None and new is not None else (new if new is not None else cached))
            df.to_pickle(path)
        except Exception as e:
            if cached is None:
                seed = _seed(sym)
                if seed is None or seed.empty:
                    raise
                log.warning("refresh %s via %s failed (%s); using the broker history only", sym, src, e)
                df = seed.iloc[:0]                       # empty live part -> with_history returns the seed
            else:
                log.warning("refresh %s via %s failed (%s); using cache", sym, src, e)
                df = cached
        if src == "yahoo":
            df = with_history(sym, df)       # cache keeps the raw Yahoo bars; the history file is joined on read
            df = with_twelve(sym, df)        # spot FX / gold from Twelve Data when the key is configured
        elif src == "binance" and (_seed_exness(sym) is not None or df.empty):
            df = with_history(sym, df)       # Exness crypto history + the newest Binance bars on top
        df = market_hours(sym, df, settings)
        _mem[key] = (time.time(), df)
        return df


def utc_to_server(idx, settings=None) -> pd.DatetimeIndex:
    """Inverse of server_to_utc: UTC → naive broker server time (NY close = New York + 7 h)."""
    mode = _server_mode(settings)
    idx = pd.DatetimeIndex(idx)
    idx = idx.tz_localize("UTC") if idx.tz is None else idx.tz_convert("UTC")
    if mode == "utc":
        return idx.tz_localize(None)
    if mode != "ny_close":
        return idx.tz_localize(None) + pd.Timedelta(hours=float(mode))
    return idx.tz_convert("America/New_York").tz_localize(None) + pd.Timedelta(hours=7)


def period_start(ts, months: int = 3, settings=None) -> pd.Timestamp:
    """Start of the calendar period (quarter for months=3) containing ts, on the BROKER clock, returned in UTC.
    Walk-forward windows and the research cut-off use these boundaries: 1 Jan / 1 Apr / 1 Jul / 1 Oct 00:00 server time."""
    srv = utc_to_server(pd.DatetimeIndex([pd.Timestamp(ts)]), settings)[0]
    mi = (srv.year * 12 + srv.month - 1) // months * months
    return server_to_utc(pd.DatetimeIndex([pd.Timestamp(year=mi // 12, month=mi % 12 + 1, day=1)]), settings)[0]


def add_months(ts_utc, months: int, settings=None) -> pd.Timestamp:
    """ts (a period boundary in UTC) + n calendar months on the broker clock."""
    srv = utc_to_server(pd.DatetimeIndex([pd.Timestamp(ts_utc)]), settings)[0]
    return server_to_utc(pd.DatetimeIndex([srv + pd.DateOffset(months=months)]), settings)[0]


def resample(h1: pd.DataFrame, tf: str, settings=None) -> pd.DataFrame:
    """H4 / D1 candles cut on the BROKER clock (like MT5: H4 = 00/04/08… server time; Exness = GMT+0, so a day = UTC day),
    so the shapes match the user's MT5 chart. Labels are returned in UTC."""
    if tf == "H1" or h1.empty:
        return h1
    rule = {"H4": "4h", "D1": "1D"}[tf]
    srv = h1.copy()
    srv.index = utc_to_server(h1.index, settings)
    out = srv.resample(rule, origin="epoch", label="left", closed="left").agg(
        {"open": "first", "high": "max", "low": "min", "close": "last", "volume": "sum"}).dropna(subset=["open"])
    out.index = server_to_utc(out.index, settings)
    return _clean(out) if out.index.has_duplicates else out


def drop_unclosed(df: pd.DataFrame, tf: str, now: datetime | None = None) -> pd.DataFrame:
    """Remove the still-forming last bar so signals only use closed candles."""
    if df.empty:
        return df
    now = now or datetime.now(timezone.utc)
    end = df.index[-1] + pd.Timedelta(minutes=TIMEFRAMES[tf])
    return df.iloc[:-1] if end > now else df


def get_bars(sym: str, tf: str = "H1", refresh: bool = False, closed_only: bool = True) -> pd.DataFrame:
    df = resample(load_h1(sym, refresh), tf)
    df = drop_unclosed(df, tf) if closed_only else df
    df.attrs["symbol"] = sym          # cross-sectional strategies need to know which market this is
    return df


def years_of(df: pd.DataFrame) -> float:
    return max((df.index[-1] - df.index[0]).days / 365.25, 1e-9) if len(df) > 1 else 0.0


def to_unix(idx) -> np.ndarray:
    return pd.DatetimeIndex(idx).as_unit("s").asi8.astype(np.int64)
