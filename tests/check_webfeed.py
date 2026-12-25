"""The web feed with a fake MetaTrader 5 and a fake GitHub (nothing is sent): python -m tests.check_webfeed"""
from __future__ import annotations

import sys
import time
from types import SimpleNamespace as NS

from app import autotrader, data, ghsync, webfeed as W


def deal(pid, entry, typ, t, price, profit=0.0, magic=5600000, comment="", reason=3, sym="USTEC", vol=0.05, swap=0.0):
    return NS(position_id=pid, entry=entry, type=typ, time=t, price=price, profit=profit, swap=swap, commission=0.0,
              magic=magic, comment=comment, reason=reason, symbol=sym, volume=vol)


class MT5:
    TIMEFRAME_M15 = 15
    TIMEFRAME_H1 = 60
    deals = [deal(1, 0, 0, 1000, 100.0, comment="TL2-H4"), deal(1, 1, 1, 2000, 110.0, 5.0, comment="[tp]", reason=5, swap=-0.4),
             deal(2, 0, 0, 1500, 100.0, magic=0, comment="mine"), deal(2, 1, 1, 1600, 90.0, -5.0, magic=0),
             deal(3, 0, 1, 1700, 100.0, comment="TL7-H1"), deal(0, 0, 2, 1, 0.0, 10000.0)]

    def history_deals_get(self, a, b):
        return self.deals

    def symbol_info_tick(self, n):
        return NS(bid=101.25, ask=101.5, time=5000)

    def symbol_info(self, n):
        return NS(digits=2, trade_tick_value=0.01, trade_tick_size=0.01)

    def copy_rates_from_pos(self, n, tf, a, b):
        return [{"time": 1800, "open": 100.0, "high": 101.5, "low": 99.25, "close": 100.5}]

    def account_info(self):
        return NS(balance=1.0, equity=2.0)


def main() -> int:
    data.mt5_utc_offset = lambda: 0
    names, m, ok = {"NAS100": "USTEC"}, MT5(), []
    t = W.trades(m, 5600000, autotrader.REASONS, names)
    ok.append(("only this robot's closed positions", [r[0] for r in t] == [1]))
    ok.append(("system from the entry deal, reason from the exit, net with swap", t[0][3:5] == ["TL2-H4", "NAS100"] and t[0][9] == "TP" and t[0][-1] == 4.6))
    ok.append(("csv header", W.to_csv(t).decode().splitlines()[0] == ",".join(W.FIELDS)))
    ok.append(("m15 in points", W.candles(m, names, 15, 1, 900) == {"NAS100": [2, [[2, 10000, 150, -75, 50]]]}))
    ok.append(("quote with value per point", W.quotes(m, names) == {"NAS100": [101.25, 101.5, 5000, 1.0, 2]}))
    sent = []
    W._names, ghsync.token = (lambda: names), (lambda: "x")
    W._post = lambda kind, body: sent.append((kind, body)) or f"sha{len(sent)}"
    W._S = NS(patch=lambda *a, **k: sent.append(("move", k["json"])) or NS(status_code=200, raise_for_status=lambda: None))
    ghsync.put_file = lambda p, b, msg: sent.append(("file", p, msg)) or True

    def run():
        W._st["at"] = 0
        W.tick(m, 5600000, autotrader.REASONS, [], [{"ticket": 1}])
        for _ in range(100):
            if W._busy.acquire(blocking=False):
                W._busy.release()
                return
            time.sleep(0.02)
    run()
    ok.append(("first pass: m15, live, record", [x[0] for x in sent] == ["blobs", "trees", "commits", "move", "file"]))
    ok.append(("record commit starts no workflow", "[skip ci]" in sent[-1][2]))
    sent.clear()
    run()
    ok.append(("second pass: live only, same m15 blob", [x[0] for x in sent] == ["trees", "commits", "move"] and sent[0][1]["tree"][1]["sha"] == "sha1"))

    def boom(*a):
        raise OSError("net")
    W._post = boom
    run()
    ok.append(("a failed upload frees the lock", W._busy.acquire(blocking=False)))
    for name, good in ok:
        print("ok  " if good else "FAIL", name)
    return 0 if all(g for _, g in ok) else 1


if __name__ == "__main__":
    sys.exit(main())
