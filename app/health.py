"""Automatic self-check (user, 9 Nov 2026: the bugs so far were found by eye — the clock, BTC's holes, the swap flag).
Runs after every cloud scan; problems go to data/research/health.json (shown on the พอร์ต MT5 page) and a NEW problem
is pushed to the phone once (again only after 12 h if it is still there).

Checks
  pc_offline       the PC missed an hourly scan (heartbeat older than 70 min): power cut / PC down — urgent push,
                   repeated every 6 h while it lasts, and a "back online" push when the heartbeat returns
  bars_stale       the PC is online but has not uploaded its Exness bars for > 4 h (chart / cloud fall back to free feeds)
  history_gap      days are missing between the exported history and the recent Exness bars
  untracked        an open signal whose candle cannot be found any more (forward tracking would never close it)
  robot_orphan     an MT5 position of the robot whose signal is already closed
  robot_missing    an ACTIVE signal (not capped) that the robot should hold but MT5 has no position for, 2+ hours on
  robot_sl         a robot position whose SL differs from the signal's level (alerted SL or the trailing stop)
  swap_new         MT5 booked swap on a symbol the research still tests swap-free
  scan_errors      the scanner reported errors / stale data
  research_bad     latest.json holds NaN / absurd values, or is older than the research cut-off
  auto_off         a system was stopped by the kill switch (information)
"""
from __future__ import annotations

import json
import logging
import math
from datetime import datetime, timedelta, timezone

import pandas as pd

from .config import RESEARCH_DIR, SYMBOLS, away, load_settings, read_json, swap_mode, symbol_spec, write_json

log = logging.getLogger("tradinglab.health")
OUT = RESEARCH_DIR / "health.json"
REPUSH = timedelta(hours=12)


def _p(key: str, text: str, level: str = "warn") -> dict:
    return {"key": key, "text": text, "level": level}


def checks(now: datetime | None = None) -> tuple[list[dict], list[str]]:
    from . import data, research, scanner
    now = now or datetime.now(timezone.utc)
    probs, done = [], []
    pc = scanner.pc_status()
    sigs = scanner.load_signals()
    settings = research.load_settings()

    # PC heartbeat (user, 13 Nov 2026: tell me when the power fails or the PC dies). The robot writes its heartbeat right
    # after every hourly scan (hh:00) and this check runs at hh:03, so a heartbeat older than 70 min = a scan was missed.
    done.append("pc_offline")
    age_h = (now - datetime.fromisoformat(pc["time"])).total_seconds() / 3600 if pc.get("time") else None
    online = age_h is not None and age_h < 2
    if age_h is None or age_h * 60 >= 70:
        if age_h is None:
            probs.append(_p("pc_offline", "ยังไม่เคยได้รับสัญญาณชีพจากคอม"))
        else:
            last = (datetime.fromisoformat(pc["time"]) + timedelta(hours=7)).strftime("%d/%m %H:%M")
            held = [p_.get("symbol") for p_ in pc.get("positions") or []]
            mins = int(age_h * 60)
            dur = f"{mins} นาที" if mins < 120 else f"{age_h:.0f} ชม."
            probs.append(_p("pc_offline",
                            f"คอมที่รันโปรแกรมเทรดเงียบไป {dur} (สัญญาณล่าสุด {last} น.) — อาจไฟดับ / คอมดับ / เน็ตหลุด / โปรแกรมปิด · "
                            f"ระหว่างนี้ไม่มีการเปิดออเดอร์ใหม่ ไม่เลื่อน SL และไม่ปิดตามสัญญาณกลับทิศ"
                            + (f" · ออเดอร์ที่ค้างใน MT5 {len(held)} ตัว ({', '.join(sorted(set(held))[:8])}) ยังมี SL/TP ที่โบรกเกอร์คุ้มครองอยู่" if held else "")
                            + " · คลาวด์จะแจ้งสัญญาณแทนจนกว่าคอมจะกลับมา",
                            **({"level": "info"} if away(load_settings(), now) else {})))   # a planned switch-off: no pushes
    # Exness bars freshness (BTC trades 24/7, so its file must be recent when the PC is on)
    done.append("bars_stale")
    # 13 Nov 2026: false alarms — the PC uploads the bars at ~hh:02-hh:06 while this check runs at hh:03-hh:04 on a copy
    # checked out a minute earlier, so the file here is often one upload behind; one failed upload made it "3 h old".
    # Count the PC's own record of its last successful upload too and alert only after > 4 h (several uploads missed).
    rec = data.recent_exness("BTCUSD")
    if online and rec is not None and len(rec):
        fresh = rec.index[-1] + pd.Timedelta(hours=1)               # the newest bar's close
        bp = pc.get("bars_published") or {}
        if bp.get("ok") and bp.get("time"):
            fresh = max(fresh, pd.Timestamp(bp["time"]))
        bars_h = (pd.Timestamp(now) - fresh).total_seconds() / 3600
        if bars_h > 4:
            probs.append(_p("bars_stale", f"คอมส่งแท่ง Exness ขึ้นเว็บไม่สำเร็จมา {bars_h:.0f} ชม. ทั้งที่คอมออนไลน์ — "
                                          f"กราฟ/คลาวด์ใช้แหล่งฟรีแทนชั่วคราว (การเทรดใน MT5 ไม่กระทบ)"))

    # a hole between the exported history and the recent bars (audit 25 Dec 2026; data.extend_history closes it in time)
    done.append("history_gap")
    holes = []
    for sym in SYMBOLS:
        try:
            g = data.history_gap(sym)
            if g is not None and g > pd.Timedelta(days=5):
                holes.append(f"{sym} {g.days} วัน")
        except Exception as e:
            log.warning("history gap %s: %s", sym, e)
    if holes:
        probs.append(_p("history_gap", f"ราคาย้อนหลังขาดช่วง {len(holes)} สินทรัพย์: {', '.join(holes[:5])} — ต้องให้คอมส่งออกราคาใหม่ก่อนวิจัย"))

    # open signals whose candle grid no longer matches (tracking would stop)
    done.append("untracked")
    frames: dict = {}
    stuck, retired = [], []
    for s in sigs:
        if s.get("outcome") != "open":
            continue
        if s["symbol"] not in SYMBOLS:                 # 30 Nov 2026: NVDA left the universe with an open signal ->
            retired.append(s)                         # KeyError every scan; say what it really is instead
            continue
        key = (s["symbol"], s["tf"])
        try:
            df = frames.get(key)
            if df is None:
                df = frames[key] = data.get_bars(*key)
            bt = pd.Timestamp(s["bar_time"])
            et = bt + pd.Timedelta(minutes={"H1": 60, "H4": 240, "D1": 1440}[s["tf"]])
            if not len(df) or (bt not in df.index and df.index.searchsorted(et, side="right") - 1 < 1):
                stuck.append(s["id"])
        except Exception as e:
            stuck.append(f"{s['id']} ({e.__class__.__name__})")
    if stuck:
        probs.append(_p("untracked", f"สัญญาณที่ติดตามผลไม่ได้ {len(stuck)} ตัว: {', '.join(stuck[:4])}"))
    if retired:
        held = {p.get("signal_id") for p in (pc.get("positions") or [])}
        probs.append(_p("retired_open", "สัญญาณเปิดค้างของสินทรัพย์ที่ถอดออกจากรายชื่อแล้ว (ระบบไม่เลื่อน trailing / ไม่ดูสัญญาณกลับทิศให้ "
                                        "เหลือแค่ SL เดิม): " + ", ".join(f"{s['symbol']} {s['strategy']} {s['tf']}"
                                        + (" — โปรแกรมยังถือใน MT5" if s["id"] in held else "") for s in retired[:4])))

    # robot positions vs signals
    by_id = {s["id"]: s for s in sigs}
    if pc.get("positions") is not None and online:
        done += ["robot_orphan", "robot_sl", "robot_missing"]
        held = set()
        for p in pc["positions"]:
            sid = p.get("signal_id")
            if not sid:
                continue
            held.add(sid)
            s = by_id.get(sid)
            if s and s.get("outcome") != "open" and s.get("exit_reason") != "Rev":
                probs.append(_p(f"robot_orphan:{sid}", f"MT5 ยังถือ {p.get('symbol')} ({sid}) แต่สัญญาณจบไปแล้ว ({s.get('exit_reason')})"))
            if s and s.get("outcome") == "open" and p.get("sl") and s["symbol"] in SYMBOLS:
                want = s.get("stop_now") if s.get("stop_now") is not None else s.get("sl")
                tick = 10 ** -int(symbol_spec(s["symbol"], settings)["digits"])
                if want is not None and abs(float(p["sl"]) - float(want)) > max(5 * tick, 0.02 * float(s.get("sl_dist") or 0)):
                    probs.append(_p(f"robot_sl:{sid}", f"SL ใน MT5 ของ {p.get('symbol')} = {p['sl']} แต่ระบบควรเป็น {want} ({sid})"))
        recent_closed = {c.get("signal_id") for c in pc.get("closed", [])}
        skipped = {x.get("signal_id"): x.get("reason") for x in pc.get("skipped") or []}
        for s in sigs:
            if s.get("outcome") != "open" or s.get("system_status") != "ACTIVE" or s.get("capped") or s["id"] in held \
                    or s["id"] in recent_closed:
                continue
            created = datetime.fromisoformat(s["created"])
            if now - created > timedelta(hours=2) and now - created < timedelta(days=3):
                why = skipped.get(s["id"])
                probs.append(_p(f"robot_missing:{s['id']}", f"สัญญาณ ACTIVE {s['symbol']} {s['tf']} ({s['id']}) ไม่มีออเดอร์ใน MT5 — "
                                + (f"โปรแกรมไม่เปิดเพราะ: {why}" if why else "ดูเหตุผลใน log ของคอม (เช่น ตลาดปิด/ราคาวิ่งไปแล้ว/lot ต่ำกว่าขั้นต่ำ)"), "info"))

    # swap booked where the research does not charge it
    done.append("swap_new")
    sw = (pc.get("swap_watch") or {}).get("symbols") or []
    fresh = [x for x in sw if x in SYMBOLS and swap_mode(settings, x) != "charged"]
    if fresh:
        probs.append(_p("swap_new", f"MT5 หัก swap ใน {', '.join(fresh)} แต่การทดสอบยังคิดแบบไม่หัก — คอมจะส่งไฟล์แจ้งและสั่งวิจัยใหม่"))

    # scanner errors (cloud + PC)
    done.append("scan_errors")
    errs = (pc.get("scan") or {}).get("errors", []) if online else []
    errs = list(errs) + list(scanner.STATE.get("errors") or [])
    if errs:
        probs.append(_p("scan_errors", f"สแกนไม่สำเร็จบางระบบ ({len(errs)}): {'; '.join(map(str, errs[:3]))}"))

    # research sanity
    done.append("research_bad")
    lat = research.latest()
    bad = 0
    for r in lat.get("symbols", {}).values():
        for c in r.get("candidates", []):
            o = c.get("oos_sel") or c.get("oos") or {}
            for k in ("t_month", "expectancy"):
                x = o.get(k)
                if x is not None and (not math.isfinite(float(x)) or abs(float(x)) > 50):
                    bad += 1
    if bad:
        probs.append(_p("research_bad", f"ผลวิจัยมีค่าผิดปกติ {bad} รายการ (NaN / ค่าเกินจริง)"))
    try:
        if lat.get("generated") and pd.Timestamp(lat["generated"]) < research.research_cutoff(settings):
            probs.append(_p("research_old", "ผลวิจัยเก่ากว่ารอบตัดข้อมูลปัจจุบัน — รอบวิจัยประจำปีอาจไม่ได้รัน"))
    except Exception:
        pass

    # kill switch (information)
    done.append("auto_off")
    for k, v in scanner.auto_off().items():
        probs.append(_p(f"auto_off:{k}", f"ระบบ {k} ถูกหยุดอัตโนมัติ (ขาดทุนจริง {v.get('dd_r')}R เกิน {v.get('limit_r')}R)", "info"))
    return probs, done


def run(notify_new: bool = True) -> dict:
    from . import notify
    now = datetime.now(timezone.utc)
    try:
        probs, done = checks(now)
    except Exception as e:
        log.exception("health check failed")
        probs, done = [_p("health_error", f"ตัวตรวจสุขภาพเองล้มเหลว: {e!r}"[:200])], []
    old = read_json(OUT, {})
    pushed = {k: v for k, v in (old.get("pushed") or {}).items() if any(p["key"] == k for p in probs)}
    new = []
    for p in probs:
        last = pushed.get(p["key"])
        if p["level"] != "info" and (not last or now - datetime.fromisoformat(last) > (timedelta(hours=6) if p["key"] == "pc_offline" else REPUSH)):
            new.append(p)
            pushed[p["key"]] = now.isoformat()
    if notify_new and new:
        try:
            off = any(p["key"] == "pc_offline" for p in new)
            notify.send("🔌 คอมเทรดเงียบไป — ไฟดับหรือเครื่องดับ?" if off else f"🩺 ตรวจระบบพบ {len(new)} เรื่อง",
                        "\n".join("• " + p["text"] for p in new[:6]), priority=5 if off else 4, tags=["rotating_light" if off else "warning"])
        except Exception as e:
            log.warning("health push failed: %s", e)
    out = {"checked_at": now.isoformat(), "checks": done, "problems": probs, "pushed": pushed}
    write_json(OUT, out)
    return out


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    print(json.dumps(run(notify_new=False), ensure_ascii=False, indent=1)[:3000])
