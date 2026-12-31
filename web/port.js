/* TradingLab — portfolio pages (user, 25 Dec 2026: rebuild, design 5 "พอร์ตอยู่บน").
   One tab per portfolio on the strip: live chart with the entries / exits, then orders · history · equity curve · tested systems.
   Uses the helpers of app.js (loaded after this file); IntradayLab / FourPort data is private and is read only in the browser
   with the user's own read-only token (never part of the public site). */
"use strict";
const PFS = [
  { k: "TL", n: "TradingLab", sub: "H1 H4 D1 · 41 ตลาด", every: "1 ปี" },
  { k: "IL", n: "IntradayLab", sub: "M5 M10 M15 ปิดในวัน", every: "6 เดือน", round: true },
  { k: "P1", n: "สั้น รายตลาด", sub: "FourPort P1 · M5 M10 M15", every: "6 เดือน" },
  { k: "P2", n: "ยาว รายตลาด", sub: "FourPort P2 · H1 H2 H4", every: "1 ปี" },
  { k: "P3", n: "สั้น กองทุน", sub: "FourPort P3 · กฎเดียวทุกตลาด", every: "6 เดือน" },
  { k: "P4", n: "ยาว กองทุน", sub: "FourPort P4 · กฎเดียวทุกตลาด", every: "1 ปี" },
  { k: "P5", n: "BTC Spot", sub: "FourPort P5 · ซื้ออย่างเดียว", every: "1 ปี" },
  { k: "P6", n: "AI รายสัปดาห์", sub: "FourPort P6 · เข้าจันทร์ ออกศุกร์", every: "" },
];
const PF_TABS = [["main", "ออเดอร์ที่ถือ", "ออเดอร์"], ["history", "ประวัติ", "ประวัติ"], ["equity", "เส้นเงินทุน", "เงินทุน"], ["systems", "ระบบที่ทดสอบ", "ระบบ"]];
const PF_REPO = { TL: "mintandmos-cell/tradinglab", IL: "mintandmos-cell/intradaylab", FP: "mintandmos-cell/fourport" };
const TH_MON = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const PF_STATUS = { ACTIVE: "ผ่าน", TRIAL: "ทดลอง", WATCH: "เฝ้าดู", OFF: "ไม่ผ่าน" };
// gate key -> [short column name, what it asks in plain words]
const GATE_TH = {
  trades: ["ไม้มากพอ", "มีจำนวนไม้ในช่วงสอบมากพอให้เชื่อผลได้"],
  exp: ["กำไรเฉลี่ย", "กำไรเฉลี่ยต่อไม้ถึงเกณฑ์ หลังหักต้นทุน"],
  t: ["สม่ำเสมอ", "กำไรมาเรื่อย ๆ ไม่ได้มาจากไม่กี่ไม้"],
  luck: ["ไม่ใช่โชค", "ดีเกินกว่าที่จะเกิดจากการลองหลายระบบแล้วบังเอิญเจอ"],
  drift: ["ไม่เกาะตลาด", "กำไรไม่ได้มาจากตลาดขึ้นหรือลงเองเฉย ๆ"],
  mc: ["ทนลำดับแย่", "สลับลำดับไม้หลายพันรอบแล้ว รอบที่แย่ยังไม่ขาดทุน"],
  random: ["ชนะเดาสุ่ม", "ดีกว่าการสุ่มจุดเข้าอย่างน้อย 90%"],
  plateau: ["ค่าไม่เปราะ", "ขยับค่าตั้งนิดหน่อยแล้วยังได้กำไร"],
  robust: ["ทนเงื่อนไข", "เปลี่ยนเงื่อนไขทดสอบหลายแบบแล้วยังอยู่ได้"],
  holdout: ["ข้อสอบปิด", "ผ่านช่วงข้อมูลที่ปิดผนึกไว้ ไม่เคยใช้เลือกระบบ"],
  excess: ["ชนะสุ่มทิศ", "ดีกว่าการสุ่มที่ซื้อขายทิศเดียวกันในสัดส่วนเท่ากัน"],
  fresh: ["ข้อมูลใหม่", "ผลหลังวันตัดข้อมูลยังไม่ขาดทุน และมีไม้มากพอ"],
  live: ["มีค่าใช้จริง", "ช่วงฝึกล่าสุดมีค่าตั้งที่ทำกำไรให้ใช้เทรดจริง"],
  breadth: ["กำไรหลายตลาด", "ทำกำไรได้ในตลาดส่วนใหญ่ ไม่ใช่ตลาดเดียว"],
  bh_sharpe: ["คุ้มกว่าถือ", "กำไรเทียบความผันผวน ดีกว่าซื้อแล้วถือเฉย ๆ"],
  bh_dd: ["ถอยน้อยกว่า", "เงินลดจากจุดสูงสุดน้อยกว่าซื้อแล้วถือเฉย ๆ"],
};
const PF_SYM = { USTEC: "NAS100" };                    // broker name -> the name used everywhere in this app
const pfSym = (s) => PF_SYM[s] || s;
const SYM_TH = { XAUUSD: "ทองคำ", XAGUSD: "เงิน", XPTUSD: "แพลทินัม", XCUUSD: "ทองแดง", XALUSD: "อะลูมิเนียม", USOIL: "น้ำมันสหรัฐฯ", UKOIL: "น้ำมันเบรนท์",
  XNGUSD: "ก๊าซธรรมชาติ", NAS100: "หุ้นเทคสหรัฐฯ 100", US500: "หุ้นสหรัฐฯ 500", US30: "หุ้นสหรัฐฯ 30", DE30: "หุ้นเยอรมัน", JP225: "หุ้นญี่ปุ่น 225", UK100: "หุ้นอังกฤษ 100",
  FR40: "หุ้นฝรั่งเศส 40", HK50: "หุ้นฮ่องกง 50", AUS200: "หุ้นออสเตรเลีย 200", BTCUSD: "บิตคอยน์", ETHUSD: "อีเธอเรียม", FUND: "ทุกตลาดรวมกัน" };

const sgn = (v, d = 2) => (v == null || !isFinite(v) ? "–" : (Math.abs(v) < 0.5 / 10 ** d ? "" : v < 0 ? "−" : "+") + fnum(Math.abs(v), d));
const ud = (v) => (v > 0.004 ? "up" : v < -0.004 ? "dn" : "");
const bkk = (sec) => new Date((sec + BKK_OFFSET) * 1000);        // read with getUTC*
const dayKey = (sec) => bkk(sec).toISOString().slice(0, 10);
const p2 = (n) => String(n).padStart(2, "0");
const thDate = (sec) => { const d = bkk(sec); return `${d.getUTCDate()} ${TH_MON[d.getUTCMonth()]}`; };
const thTime = (sec) => { const d = bkk(sec); return `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`; };
const thDt = (sec) => (sec ? `${thDate(sec)} ${thTime(sec)}` : "–");
const isoSec = (x) => { const t = x ? Date.parse(x) / 1000 : NaN; return isFinite(t) ? Math.floor(t) : null; };
const pfDigits = (sym) => Pf.live?.q?.[sym]?.[4] ?? S.symbols.find((x) => x.symbol === sym)?.digits ?? 2;
const px = (v, sym) => (v == null || !+v ? "–" : fnum(+v, pfDigits(sym)));

// ------------------------------------------------------------------ files on GitHub (public: TradingLab · private: the others)
const pfToken = () => privToken() || (typeof Sync !== "undefined" && Sync.dev().token) || "";
const _pfFiles = {};
async function pfFile(repo, path, { ref = "main", ttl = 180000 } = {}) {
  const key = `${repo}@${ref}/${path}`, hit = _pfFiles[key], pub = repo === PF_REPO.TL, tok = pub ? pfToken() : privToken();
  if (hit && Date.now() - hit.t < ttl) return hit.v;
  const api = async () => {
    const r = await fetch(`https://api.github.com/repos/${repo}/contents/${path}?ref=${ref}`,
      { headers: { Accept: "application/vnd.github.raw+json", ...(tok ? { Authorization: "Bearer " + tok } : {}) }, cache: "no-cache" });
    if (r.ok) return r.text();
    if (!pub && (r.status === 401 || r.status === 403)) throw Object.assign(new Error("token"), { bad: true });
    return null;
  };
  let v = null;
  try {
    if (tok) v = await api();
    if (v === null && pub) {        // no token: the raw server (free, up to 5 min behind)
      const r = await fetch(`https://raw.githubusercontent.com/${repo}/${ref}/${path}?t=${Math.floor(Date.now() / 60000)}`, { cache: "no-store" });
      if (r.ok) v = await r.text();
    }
  } catch (e) { if (e.bad) throw e; }
  if (v === null) return hit ? hit.v : null;
  _pfFiles[key] = { t: Date.now(), v };
  return v;
}
const TL_START = 10000;      // USD when the demo began, 28 Oct 2026 (the status file restarts its own count at each PC move)
const pfJson = (t) => { try { return t ? JSON.parse(t) : null; } catch { return null; } };

const Pf = {
  data: {}, live: null, m15: null, sys: {}, tokenBad: false, seq: 0,
  // ---------------------------------------------------------------- loading
  async loadLive(ttl = 25000) {
    const v = pfJson(await pfFile(PF_REPO.TL, "live.json", { ref: "pc-live", ttl }).catch(() => null));
    if (v && v.q) Pf.live = v;
    return Pf.live;
  },
  async loadM15() {
    const v = pfJson(await pfFile(PF_REPO.TL, "m15.json", { ref: "pc-live", ttl: 240000 }).catch(() => null));
    if (v) Pf.m15 = v;
    return Pf.m15;
  },
  async loadOne(k) {
    const meta = PFS.find((p) => p.k === k), old = Pf.data[k];
    let d;
    if (k === "TL") {
      const [pc, csv] = await Promise.all([pcStatus(), pfFile(PF_REPO.TL, "data/pc_trades.csv").catch(() => null)]);
      const L = Pf.live, fresh = L && L.positions && (!pc || L.t > isoSec(pc.time)), t = fresh ? L.t : isoSec(pc?.time);
      const fill = Object.fromEntries((pc?.fills || []).map((f) => [f.signal, f]));
      let trades = parseCsv(csv).map((x) => ({ id: x.ticket, t0: isoSec(x.opened_utc), t1: isoSec(x.closed_utc), sym: pfSym(x.symbol), side: x.side, lots: +x.lots,
        open: +x.open, close: +x.close, net: +x.net, swap: x.swap === "" ? null : +x.swap, comm: x.commission === "" ? null : +x.commission, r: null, reason: x.reason, tag: robotTag(x) }));
      const full = trades.length > 0;
      const seen = new Set(trades.map((x) => String(x.id)));     // the newest closes reach the status file first
      trades = trades.concat((pc?.closed || []).filter((x) => !seen.has(String(x.ticket))).map((x) => ({ id: x.ticket,
        t0: isoSec(x.opened) || pfSignalTime(x), t1: isoSec(x.time), sym: pfSym(x.symbol), side: x.side, lots: +x.lots, open: +x.price_open, close: +x.price,
        net: +x.profit || 0, r: null, reason: x.reason, tag: robotTag(x) })));
      d = { ok: !!(pc || fresh), t, balance: fresh ? L.balance : pc?.balance, equity: fresh ? L.equity : pc?.equity, start: TL_START, trades, partial: !full,
        pos: ((fresh ? L.positions : pc?.positions) || []).map((x) => ({ id: x.ticket, sym: pfSym(x.symbol), side: x.side, lots: +x.lots, open: +x.price_open, price: +x.price,
          sl: +x.sl, tp: +x.tp, profit: +x.profit, swap: x.swap ?? null, comm: 0, t0: isoSec(x.time), tag: robotTag(x), spread: fill[x.signal_id]?.spread_pts ?? null })) };
    } else {
      if (!privToken()) return (Pf.data[k] = { k, locked: true, trades: [], pos: [] });
      const repo = k === "IL" ? PF_REPO.IL : PF_REPO.FP;
      const paths = k === "IL" ? ["report/forward/IL_status.json", "report/forward_trades.csv", "report/forward_trades_broker.csv"] : [`report/forward/${k}_status.json`, `report/forward/${k}_trades.csv`];
      let got;
      try { got = await Promise.all(paths.map((p) => pfFile(repo, p))); } catch { Pf.tokenBad = true; return (Pf.data[k] = { k, locked: true, bad: true, trades: [], pos: [] }); }
      const st = pfJson(got[0]);
      // closes read from the broker's own list (the robot missed them); each gives way once the robot has written that trade itself
      const recs = parseCsv(got[1]), same = (a, b) => a.symbol === b.symbol && a.side === b.side && +a.lots === +b.lots && Math.abs(a.open - b.open) <= b.open * 2e-4;
      const extra = parseCsv(got[2]).filter((b) => !recs.some((a) => same(a, b)));
      const trades = recs.concat(extra).map((x, i) => ({ id: k + i, t0: isoSec(x.opened_utc), t1: isoSec(x.closed_utc), sym: pfSym(x.symbol),
        side: x.side === "1" || x.side === "BUY" ? "BUY" : "SELL", lots: +x.lots, open: +x.open, close: +x.close, net: +x.profit_usd || 0,
        swap: x.swap_usd ? +x.swap_usd : null, comm: x.commission_usd ? +x.commission_usd : null, r: x.r ? +x.r : null, risk: +x.risk_usd || null,
        reason: x.reason, tag: x.tag || (x.week ? "AI " + x.week.slice(5) : ""), sys: x.system || "" }));
      d = { ok: !!st, t: isoSec(st?.time), balance: st?.balance, equity: st?.equity, start: meta.round && st?.start_balance ? Math.round(st.start_balance / 100) * 100 : st?.start_balance, halted: st?.halted, trades, st,
        pos: (st?.positions || []).map((x) => ({ id: x.ticket, sym: pfSym(x.symbol), side: x.side, lots: +x.lots, open: +x.open, price: x.price != null ? +x.price : null, sl: +x.sl, tp: +x.tp,
          profit: +x.profit + (+x.swap || 0), swap: x.swap ?? null, comm: null, t0: isoSec(x.opened) || (k === "P6" ? isoSec(st?.this_week?.[x.symbol]?.at) : null), tag: x.comment, risk: x.risk_usd })) };
    }
    if (!d.ok && old?.ok) return old;                            // a hiccup never empties the page
    d.k = k; d.meta = meta;
    d.trades = d.trades.filter((x) => x.t1).sort((a, b) => a.t1 - b.t1);
    return (Pf.data[k] = d);
  },
  async loadAll() {
    await Pf.loadLive().catch(() => null);
    await Promise.all(PFS.map((p) => Pf.loadOne(p.k).catch(() => null)));
  },
  // ---------------------------------------------------------------- live value of a position
  quote(sym) {              // {bid, ask, t, val, live} — newest of: the browser's tick stream, the PC's MT5 quote
    const q = Pf.live?.q?.[sym], spread = q ? q[1] - q[0] : 0;
    let out = q ? { bid: q[0], ask: q[1], t: q[2], sent: Pf.live.t, val: q[3] } : null;
    const shut = (S.closed || {})[sym];                     // market closed: a free feed may still repeat the last price
    if (Live.symbol === sym && Live.price && !(shut && Math.abs(Live.price + ((S.basis || {})[sym] || 0) - shut.last) < shut.move)) {
      const t = Math.floor((Live.ts || Date.now()) / 1000), bid = Live.price + ((S.basis || {})[sym] || 0);
      if (!out || t > out.t) out = { bid, ask: bid + spread, t, sent: t, val: q?.[3], live: true };
    }
    if (out && !out.val && S.symbols.some((x) => x.symbol === sym)) out.val = valuePerUnit(sym, out.bid);
    return out;
  },
  value(p, stamp) {         // {price, profit, t}
    const q = Pf.quote(p.sym);
    if (!q || !q.val || (stamp && q.sent < stamp)) return { price: p.price, profit: p.profit, t: stamp };
    const price = p.side === "BUY" ? q.bid : q.ask;
    return { price, profit: (p.side === "BUY" ? 1 : -1) * (price - p.open) * p.lots * q.val + (+p.swap || 0), t: q.sent, live: q.live };
  },
  open(d) { return d.pos.reduce((a, p) => a + (Pf.value(p, d.t).profit || 0), 0); },
  equity(d) { return d.balance != null ? +d.balance + Pf.open(d) : null; },
  // `round`: that demo was topped up in whole hundreds while it was trading, its start_balance holds the profit made until then too
  // everything is measured from the money put in, so: money put in + total = money in the account
  total(d) { return d.start && d.balance != null ? Pf.equity(d) - d.start : d.trades.reduce((a, x) => a + x.net, 0) + Pf.open(d); },
  // booked by the account but in no trade record (a position that opened and hit its stop between two looks of the robot, old swap)
  gap(d) { const g = d.start && d.balance != null ? d.balance - d.start - d.trades.reduce((a, x) => a + x.net, 0) : 0; return Math.abs(g) >= 1 ? +g.toFixed(2) : 0; },
};
function pfSignalTime(x) {  // old close records: the entry = the candle after the signal bar
  const m = String(x.signal_id || "").match(/-(H1|H4|D1)-.*-(\d+)$/);
  return m ? +m[2] + { H1: 3600, H4: 14400, D1: 86400 }[m[1]] : null;
}

// ------------------------------------------------------------------ strip: every portfolio, always visible
function pfSpark(d, w = 150, h = 36) {
  const tot = Pf.total(d);
  let a = 0;                                                    // what the record misses (Pf.gap) is the last step, as on the equity page
  const E = d.trades.length ? [a, ...d.trades.map((x) => (a += x.net))] : [0];
  if (Math.abs(tot - E[E.length - 1]) > 0.02) E.push(tot);
  return pfSparkE(E, w, h, tot);
}
function pfSparkE(E, w, h, tot = E[E.length - 1]) {
  if (E.length < 2) return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><line x1="0" x2="${w}" y1="${h / 2}" y2="${h / 2}" class="z"/></svg>`;
  const lo = Math.min(0, ...E), hi = Math.max(0, ...E), X = (i) => (i / (E.length - 1) * w).toFixed(1), Y = (v) => (3 + (hi - v) / (hi - lo || 1) * (h - 6)).toFixed(1);
  const P = E.map((v, i) => `${X(i)},${Y(v)}`).join(" ");
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" class="${ud(tot)}"><polygon points="0,${Y(0)} ${P} ${w},${Y(0)}"/><line x1="0" x2="${w}" y1="${Y(0)}" y2="${Y(0)}" class="z"/><polyline points="${P}"/></svg>`;
}
// ------------------------------------------------------------------ navigation: one icon bar that never moves
// iPad / computer: the left rail holds every page. Phone: a row under the strip with the daily pages + "เพิ่มเติม" for the rest.
const TAB_ICON = {
  home: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
  rank: '<path d="M4 20.5h16"/><rect x="4.5" y="12" width="4" height="8.5"/><rect x="10" y="4" width="4" height="16.5"/><rect x="15.5" y="8.5" width="4" height="12"/>',
  main: '<path d="M7 3v18M17 3v18"/><rect x="4.5" y="7" width="5" height="8" rx="1"/><rect x="14.5" y="5" width="5" height="9" rx="1"/>',
  history: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 2.8V7M16 2.8V7"/>',
  equity: '<path d="M3 20.5h18"/><path d="m3.5 16 5.5-6 4 3.5L20.5 5"/><path d="M15.5 5h5v5"/>',
  systems: '<path d="m3.5 6.5 1.8 1.8L8.5 5M3.5 17l1.8 1.8 3.2-3.3"/><path d="M12.5 7h8M12.5 17.5h8"/>',
  port: '<path d="M12 20.5S3.5 15.6 3.5 9.3A4.6 4.6 0 0 1 12 6.8a4.6 4.6 0 0 1 8.5 2.5c0 6.3-8.5 11.2-8.5 11.2z"/><path d="M6.5 12h3l1.5-2.6 2 4.6 1.4-2h3.1"/>',
  more: '<path d="M4 7h16M4 12h16M4 17h16"/>',
};
const NAV_PAGES = [["signals", "สัญญาณ", "จุดเข้า SL TP และ lot ของ TradingLab"], ["port", "สุขภาพ", "โรบอททำงานปกติไหม เสี่ยงอยู่เท่าไหร่"], ["calc", "คำนวณ", "ใส่ราคาแล้วได้ lot"]];
const NAV_END = [["guide", "คู่มือ", "วิธีใช้ทีละขั้น"], ["settings", "ตั้งค่า", "กุญแจ ราคาสด สี และซิงค์ทุกเครื่อง"]];
const navIcon = (k) => (TAB_ICON[k] ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TAB_ICON[k]}</svg>` : ICONS[k]);
const tlOffline = () => { const t = isoSec(S.pc?.time); return !!t && Date.now() / 1000 - t > 4200; };      // the robot reports every hour
function renderTabs() {
  const el = $("#ptabs"); if (!el) return;
  const r = route(), s = pfSel(), on = r === "p" ? s.tab : ["chart", "systems", "lab"].includes(r) ? "systems" : r, d = Pf.data[s.pf], n = d && !d.locked && d.ok ? d.pos.length : 0;
  const item = (k, href, name, short, badge = "", c = "") => `<a class="${k === on ? "on" : ""} ${c}" ${href ? `href="${href}"` : `href="javascript:void 0" id="nav_${k}"`} title="${name}" aria-label="${name}" ${k === on ? 'aria-current="page"' : ""}><i>${navIcon(k)}${badge}</i><span>${short}</span></a>`;
  const html = item("home", "#/home", "ภาพรวมทุกพอร์ต", "ภาพรวม") + item("rank", "#/rank", "วิเคราะห์: คู่เงิน ไทม์เฟรม และระบบไหนกำไรมากสุด", "วิเคราะห์") + "<hr>"
    + PF_TABS.map(([k, name, short]) => item(k, pfHref({ pf: s.pf, tab: k }), name, short, k === "main" && n ? `<u>${n}</u>` : "")).join("") + '<hr class="big">'
    + NAV_PAGES.map(([k, short, sub]) => item(k, "#/" + k, `${short}: ${sub}`, short, k === "port" && tlOffline() ? '<u class="bad">!</u>' : "", "big")).join("") + '<hr class="big end">'
    + NAV_END.map(([k, short, sub]) => item(k, "#/" + k, `${short}: ${sub}`, short, "", "big")).join("") + item("refresh", "", "โหลดข้อมูลใหม่ทั้งหมด", "โหลดใหม่", "", "big")
    + item("more", "", "หน้าอื่น ๆ", "เพิ่มเติม", tlOffline() ? '<u class="bad">!</u>' : "", `small ${NAV_PAGES.concat(NAV_END).some(([k]) => k === on) ? "on" : ""}`);
  if (el._html === html) return;
  el._html = html; el.innerHTML = html;
  $("#nav_refresh").onclick = hardRefresh; $("#nav_more").onclick = openMore;
}
function openMore() {        // phone only
  const { pop } = pfSheet(`<div class="sh"><h3>หน้าอื่น ๆ</h3><button class="ibtn" data-x aria-label="ปิด">✕</button></div><div class="menu">
    ${NAV_PAGES.concat(NAV_END).map(([k, n, s]) => `<a href="#/${k}" class="${route() === k ? "on" : ""}">${navIcon(k)}<span><b>${n}</b><small>${s}</small></span></a>`).join("")}
    <a href="javascript:void 0" id="mRef">${ICONS.refresh}<span><b>โหลดใหม่</b><small>ดึงข้อมูลล่าสุดทั้งหมด</small></span></a></div>`, "menupop");
  $("#mRef", pop).onclick = hardRefresh;
}
function renderStrip() {
  renderTabs();
  const el = $("#strip"); if (!el) return;
  const cur = route() === "p" ? pfSel().pf : "";
  const html = PFS.map((p) => {
    const d = Pf.data[p.k], tot = d && !d.locked && d.ok ? Pf.total(d) : null;
    return `<a class="pt ${p.k === cur ? "on" : ""}" href="${pfHref({ pf: p.k, tab: route() === "p" ? pfSel().tab : ["chart", "systems", "lab"].includes(route()) ? "systems" : "main" })}" data-k="${p.k}" ${p.k === cur ? 'aria-current="page"' : ""}><b>${p.n}</b><em class="${ud(tot)}">${!d ? "…" : d.locked ? "🔒" : tot == null ? "–" : sgn(tot)}</em>${d && d.ok ? pfSpark(d) : `<svg viewBox="0 0 150 36"></svg>`}</a>`;
  }).join("");
  if (el._html === html) return;
  const first = !el._html, was = el._cur; el._html = html; el._cur = cur; const x = el.scrollLeft;
  el.innerHTML = html; el.scrollLeft = x;
  if (first || was !== cur) { const on = $(".pt.on", el); if (on && el.scrollWidth > el.clientWidth) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2; }
}

// ------------------------------------------------------------------ page
function pfSel() {
  const q = route() === "p" ? qs() : {}, s = store.get("pfSel", {});
  const pf = PFS.some((p) => p.k === q.pf) ? q.pf : PFS.some((p) => p.k === s.pf) ? s.pf : "TL";
  const tab = PF_TABS.some((t) => t[0] === q.tab) ? q.tab : "main";
  return { pf, tab, sym: q.sym || "", tf: q.tf || "", at: +q.at || 0, sys: tab === "systems" ? q.sys || "" : "", mk: q.mk || "", ses: q.ses || "" };
}
const pfHref = (o) => `#/p?${new URLSearchParams(Object.entries(o).filter(([, v]) => v))}`;
const pfStats = (a) => `<div class="stats">${a.filter(Boolean).map(([k, v, c, id]) => `<div><small>${k}</small><b class="${c || ""}" ${id ? `id="${id}"` : ""}>${v}</b></div>`).join("")}</div>`;
const pfNone = (t, s = "") => `<div class="none"><b>${t}</b>${s ? `<p>${s}</p>` : ""}</div>`;

async function renderPf(view) {
  const sel = pfSel(), token = ++Pf.seq, alive = () => token === Pf.seq && route() === "p";
  store.set("pfSel", { pf: sel.pf });
  renderStrip();
  const first = !Pf.data[sel.pf];
  if (first) { await Pf.loadLive().catch(() => null); await Pf.loadOne(sel.pf); if (!alive()) return; renderStrip(); }
  const d = Pf.data[sel.pf] || { trades: [], pos: [] };
  d.meta ||= PFS.find((p) => p.k === sel.pf);
  document.title = `${d.meta.n} · TradingLab`;
  view.innerHTML = `<div class="pfp ${sel.tab}" id="pfp"></div>`;
  const box = $("#pfp");
  if (d.locked) pfLocked(box, d, view);
  else if (sel.tab === "main") await pfMain(box, d, sel, alive);
  else if (sel.tab === "history") pfHistory(box, d, sel);
  else if (sel.tab === "equity") pfEquity(box, d, sel);
  else await pfSystems(box, d, sel, alive);
  if (!alive()) return;
  // the other portfolios of the strip, then a fresh copy every minute (positions) — prices every 30 s
  clearInterval(Pf.timer);
  const refresh = async (all) => {
    if (document.hidden || !alive()) return;
    const before = pfStamp(d);
    await Pf.loadLive().catch(() => null);
    if (all) await Pf.loadAll(); else await Pf.loadOne(sel.pf).catch(() => null);
    if (!alive()) return;
    renderStrip();
    if (pfStamp(Pf.data[sel.pf]) !== before) { if (sel.tab !== "systems" && !$(".syspop")) renderPf(view); } else Pf.onTick?.();
  };
  if (!Pf.allAt || Date.now() - Pf.allAt > 180000) { Pf.allAt = Date.now(); refresh(true); }
  let n = 0;
  Pf.timer = setInterval(() => { if (!alive()) return clearInterval(Pf.timer); n++; if (n % 6 === 0) Pf.allAt = Date.now(); refresh(n % 6 === 0); }, 30000);
}
// what must redraw the page: a position opened / closed / moved its stop, or a new closed trade
const pfStamp = (d) => (d ? [d.locked, d.ok, d.trades.length, ...d.pos.map((p) => `${p.id}:${p.sl}:${p.tp}`)].join("|") : "");

const PF_TOKEN_URL = "https://github.com/settings/personal-access-tokens/new?" + new URLSearchParams({ name: "TradingLab", description: "read IntradayLab + FourPort in the TradingLab app", target_name: "mintandmos-cell", expires_in: "366", contents: "read" });
function pfLocked(box, d, view) {
  box.innerHTML = `<div class="lock"><h2>${esc(d.meta.n)} เป็นพอร์ตส่วนตัว</h2>
    <p>${d.bad ? "กุญแจเดิมหมดอายุหรือใช้ไม่ได้ ทำใหม่ตาม 3 ขั้นนี้" : "ใส่กุญแจครั้งเดียว เปิดได้ครบทั้ง 7 พอร์ต กุญแจนี้อ่านได้อย่างเดียว สั่งซื้อขายไม่ได้"}</p>
    <ol><li><b>เปิดหน้าขอกุญแจ</b><br><a class="btn" href="${PF_TOKEN_URL}" target="_blank" rel="noopener">เปิด GitHub</a></li>
      <li><b>เลือก 2 กล่องข้อมูล</b><br>ที่ Repository access กด <b>Only select repositories</b> แล้วเลือก <b>intradaylab</b> กับ <b>fourport</b> จากนั้นเลื่อนลงล่างสุด กด <b>Generate token</b> แล้วคัดลอกรหัสที่ขึ้นต้นด้วย github_pat_</li>
      <li><b>วางกุญแจที่นี่</b><div class="row"><input class="inp mono" id="pfTok" placeholder="github_pat_…" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="กุญแจ GitHub"><button class="btn primary" id="pfTokSave">เปิดดูพอร์ต</button></div></li></ol>
    <p class="muted">กุญแจเก็บในเครื่องนี้เท่านั้น ถ้าเปิดซิงค์ไว้ในตั้งค่า เครื่องอื่นจะได้ไปด้วยแบบเข้ารหัส อย่าส่งกุญแจให้ใครในแชท</p></div>`;
  $("#pfTokSave").onclick = () => { const v = $("#pfTok").value.trim(); if (!v) return; pfSetToken(v); renderPf(view); };
}
function pfSetToken(v) { local.set({ priv_token: v }); Pf.tokenBad = false; Pf.allAt = 0; Object.keys(_pfFiles).forEach((k) => delete _pfFiles[k]); PFS.forEach((p) => { if (p.k !== "TL") delete Pf.data[p.k]; }); }

// ------------------------------------------------------------------ overview: every portfolio on one screen
const PF_STALE = 50 * 3600;       // IntradayLab / FourPort report when a position changes and once a night
function pfPeriod(d, days) {      // closed profit since 00:00 Bangkok, `days` = 0 today, "w" this week (from Monday)
  const now = bkk(Date.now() / 1000), back = days === "w" ? (now.getUTCDay() + 6) % 7 : days, from = Math.floor((Date.now() / 1000 + BKK_OFFSET) / 86400 - back) * 86400 - BKK_OFFSET;
  return d.trades.reduce((a, x) => a + (x.t1 >= from ? x.net : 0), 0);
}
function pfAgenda(away) {         // the next dates: planned PC break and the research rounds
  const now = Date.now() / 1000, y = bkk(now).getUTCFullYear(), a0 = isoSec(away?.from), a1 = isoSec(away?.to), out = [];
  if (a1 > now) out.push([a0, "โรบอทพักเปิดไม้ใหม่ เพราะจะปิดคอม"], [a1, "โรบอทเปิดไม้ใหม่ได้อีกครั้ง"]);
  [y, y + 1].forEach((yy) => {
    out.push([Date.UTC(yy, 0, 1, 2, 30) / 1000, "TradingLab สอบระบบใหม่บนคลาวด์ ไม่ต้องเปิดคอม"]);
    [0, 6].forEach((m) => { let t = Date.UTC(yy, m, 1 + (6 - new Date(Date.UTC(yy, m, 1)).getUTCDay() + 7) % 7, 2) / 1000;
      while (a0 && t >= a0 && t <= a1) t += 7 * 86400;           // first Saturday on which the PC is on
      out.push([t, `IntradayLab และ FourPort${m ? " (พอร์ตสั้น)" : ""} สอบระบบใหม่ ต้องเปิดคอมทั้งวัน`]); });
  });
  return out.filter((x) => x[0] > now).sort((p, q) => p[0] - q[0]).slice(0, 4);
}
async function renderHome(view) {
  const token = ++Pf.seq, alive = () => token === Pf.seq && route() === "home";
  if (!PFS.every((p) => Pf.data[p.k])) { Pf.allAt = Date.now(); await Pf.loadAll(); if (!alive()) return; renderStrip(); }
  const [cfg, health] = await Promise.all([ghLive("data/settings.json").catch(() => null), api("/api/health").catch(() => null)]); if (!alive()) return;
  const draw = () => {
    const L = PFS.map((p) => ({ p, d: Pf.data[p.k] || { trades: [], pos: [] } })), ok = L.filter((x) => x.d.ok), locked = L.some((x) => x.d.locked), now = Date.now() / 1000;
    const rows = L.map(({ p, d }) => { const z = pfSum(d.trades); return { p, d, z, tot: d.ok ? Pf.total(d) : null, day: pfPeriod(d, 0), week: pfPeriod(d, "w") }; });
    const sum = (k) => rows.reduce((a, r) => a + (r.d.ok ? r[k] || 0 : 0), 0), pos = ok.flatMap(({ p, d }) => d.pos.map((x) => ({ p, d, x, v: Pf.value(x, d.t) }))), op = pos.reduce((a, o) => a + (o.v.profit || 0), 0);
    const away = cfg?.away, off = away && now >= isoSec(away.from) && now <= isoSec(away.to);
    const late = (r) => r.d.ok && !off && now - (r.d.t || 0) > (r.p.k === "TL" ? 4200 : PF_STALE);
    const at = (d) => (d.t ? (dayKey(d.t) === dayKey(now) ? "" : thDate(d.t) + " ") + thTime(d.t) : "–");
    const warn = [...rows.filter(late).map((r) => `${r.p.n} ไม่ส่งข้อมูลมาตั้งแต่ ${thDt(r.d.t)} น.`), ...rows.filter((r) => r.d.halted).map((r) => `${r.p.n} หยุดเปิดไม้ใหม่ เพราะชนเพดานขาดทุน`),
      ...((health && health.problems) || []).filter((x) => x.key !== "pc_offline").map((x) => esc(healthTh(x)))];
    const pc = (r) => (r.tot == null || !r.d.start ? "–" : sgn(r.tot / r.d.start * 100) + "%"), lock = '<span class="mu">🔒 ใส่กุญแจ</span>';
    view.innerHTML = `<div class="pfp home" id="pfp">
      ${pfStats([["กำไรรวมทุกพอร์ต · เดโม่", sgn(sum("tot")) + " USD", ud(sum("tot"))], ["ปิดวันนี้", sgn(sum("day")), ud(sum("day"))], ["ปิดสัปดาห์นี้", sgn(sum("week")), ud(sum("week"))], ["กำไรที่ยังไม่ปิด", sgn(op), ud(op)], ["ถืออยู่", `${pos.length} ไม้`]])}
      <div class="tw wide"><table class="ov"><thead><tr><th>พอร์ต</th><th class="r">เงินในพอร์ต</th><th class="r">กำไรรวม</th><th class="r">คิดเป็น</th><th class="r">วันนี้</th><th class="r">สัปดาห์นี้</th><th class="r">ถอยลึกสุด</th><th class="r">ไม้ที่ปิด</th><th class="r">ชนะ</th><th class="r">กำไร ÷ ขาดทุน</th><th class="r">ถืออยู่</th><th class="r">อัปเดต</th></tr></thead><tbody>
      ${rows.map((r) => { const { p, d, z } = r; return `<tr data-pf="${p.k}" tabindex="0"><td><b>${p.n}</b> <small class="mu">${p.sub}</small></td>${!d.ok ? `<td class="r" colspan="11">${d.locked ? lock : '<span class="mu">โหลดไม่ได้</span>'}</td>` : `<td class="r">${fnum(Pf.equity(d), 2)}</td><td class="r ${ud(r.tot)}"><b>${sgn(r.tot)}</b></td><td class="r ${ud(r.tot)}">${pc(r)}</td><td class="r ${ud(r.day)}">${sgn(r.day)}</td><td class="r ${ud(r.week)}">${sgn(r.week)}</td>
        <td class="r">${z.dd ? "−" + fnum(z.dd, 2) : "–"}</td><td class="r">${z.n}</td><td class="r">${z.n ? fnum(z.win, 0) + "%" : "–"}</td><td class="r">${z.pf == null ? "–" : fnum(z.pf, 2)}</td><td class="r">${d.pos.length || "–"}</td><td class="r ${late(r) ? "dn" : "mu"}">${at(d)}</td>`}</tr>`; }).join("")}</tbody></table></div>
      <div class="narrow">${rows.map((r) => `<button class="pr" data-pf="${r.p.k}"><span><b>${r.p.n}</b><small>${r.d.ok ? `${fnum(Pf.equity(r.d), 2)} USD · ${r.z.n} ไม้${r.z.n ? ` · ชนะ ${fnum(r.z.win, 0)}%` : ""}` : r.d.locked ? "🔒 ใส่กุญแจ" : "โหลดไม่ได้"}</small></span><span class="r"><b class="${ud(r.tot)}">${sgn(r.tot)}</b><small>${pc(r)}</small></span></button>`).join("")}</div>
      <div class="h2c"><section><h3>ออเดอร์ที่ถือทุกพอร์ต <small>${pos.length ? "แตะเพื่อเปิดกราฟ" : ""}</small></h3><div class="sc">
        ${pos.sort((a, b) => Math.abs(b.v.profit) - Math.abs(a.v.profit)).map((o) => `<button class="pr" data-pf="${o.p.k}" data-sym="${esc(o.x.sym)}"><span><b>${esc(o.x.sym)}</b> ${sideTh(o.x.side)} ${fnum(o.x.lots, 2)}<small>${o.p.n} · เข้า ${thDt(o.x.t0)}</small></span><span class="r"><b class="${ud(o.v.profit)}">${sgn(o.v.profit)}</b><small>${px(o.v.price, o.x.sym)}</small></span></button>`).join("") || pfNone("ตอนนี้ไม่มีพอร์ตไหนถือออเดอร์")}</div></section>
      <section><div class="sc"><h3>ต้องดู</h3>${warn.length ? warn.map((w) => `<p class="al bad">${w}</p>`).join("") : `<p class="al good">${off ? "อยู่ในช่วงปิดคอมตามแผน โรบอทพักเปิดไม้ใหม่" : "ทุกโรบอทส่งข้อมูลตามปกติ"}</p>`}${locked ? '<p class="al">บางพอร์ตยังล็อกอยู่ แตะพอร์ตนั้นเพื่อใส่กุญแจครั้งเดียว</p>' : ""}
        <h3>วันสำคัญถัดไป</h3>${pfAgenda(away).map(([t, x]) => `<p class="ag"><b>${thDt(t)}</b><span>${x}</span></p>`).join("")}</div></section></div></div>`;
    $("#pfp").onclick = (e) => { const r = e.target.closest("[data-pf]"); if (r) go(pfHref({ pf: r.dataset.pf, tab: "main", sym: r.dataset.sym })); };
    $("#pfp").onkeydown = (e) => { if (e.key === "Enter" && e.target.matches("tr")) e.target.click(); };
  };
  draw();
  clearInterval(Pf.timer);
  Pf.timer = setInterval(async () => { if (!alive()) return clearInterval(Pf.timer); if (document.hidden) return; Pf.allAt = Date.now(); await Pf.loadAll(); if (alive()) { renderStrip(); const y = $$(".sc", view).map((x) => x.scrollTop); draw(); $$(".sc", view).forEach((x, i) => { x.scrollTop = y[i] || 0; }); } }, 60000);
}

// ------------------------------------------------------------------ tab 1: live chart + open orders
const TF_SEC = { M15: 900, H1: 3600, H4: 14400, D1: 86400 }, TF_ALL = { M5: 300, M10: 600, H2: 7200, ...TF_SEC };
const sideTh = (s) => `<span class="${s === "BUY" ? "up" : "dn"}">${s === "BUY" ? "ซื้อ" : "ขาย"}</span>`;
function pfOrders(d, sym) {
  if (!d.pos.length) return pfNone("ตอนนี้ไม่ได้ถือออเดอร์", d.halted ? "โรบอทหยุดเปิดไม้ใหม่ เพราะชนเพดานขาดทุน" : d.trades.length ? "กราฟด้านบนแสดงไม้ล่าสุดที่ปิดไปแล้ว" : "เมื่อโรบอทเปิดไม้แรก จะเห็นที่นี่");
  const rows = d.pos.slice().sort((a, b) => (a.t0 || 0) - (b.t0 || 0));
  const val = (p) => Pf.value(p, d.t), dash = (v, f = (x) => fnum(x, 2)) => (v == null ? "–" : f(v));
  const wide = `<div class="tw wide"><table class="ot"><thead><tr><th>สินทรัพย์</th><th>ฝั่ง</th><th class="r">lot</th><th>เวลาเข้า</th><th class="r">ราคาเข้า</th><th class="r">ตอนนี้</th><th class="r">SL</th><th class="r">TP</th><th class="r">สเปรด</th><th class="r">ค่าคอม</th><th class="r">swap</th><th>ระบบ</th><th class="r">กำไร USD</th></tr></thead><tbody>
    ${rows.map((p) => { const v = val(p); return `<tr data-sym="${esc(p.sym)}" data-id="${esc(p.id)}" tabindex="0" class="${p.sym === sym ? "sel" : ""}"><td><b>${esc(p.sym)}</b></td><td>${sideTh(p.side)}</td><td class="r">${fnum(p.lots, 2)}</td><td>${thDt(p.t0)}</td><td class="r">${px(p.open, p.sym)}</td><td class="r" data-v="price">${px(v.price, p.sym)}</td>
      <td class="r">${px(p.sl, p.sym)}</td><td class="r">${p.tp ? px(p.tp, p.sym) : "ไม่ตั้ง"}</td><td class="r">${p.spread != null ? fnum(p.spread, 0) : "–"}</td><td class="r">${dash(p.comm)}</td><td class="r">${dash(p.swap)}</td><td class="mu">${esc(p.tag || "")}</td><td class="r"><b data-v="pl" class="${ud(v.profit)}">${sgn(v.profit)}</b></td></tr>`; }).join("")}</tbody></table></div>`;
  const small = `<div class="narrow">${rows.map((p) => { const v = val(p); return `<button class="pr ${p.sym === sym ? "sel" : ""}" data-sym="${esc(p.sym)}" data-id="${esc(p.id)}"><span><b>${esc(p.sym)}</b> ${sideTh(p.side)} ${fnum(p.lots, 2)}<small>${thDt(p.t0)} · เข้า ${px(p.open, p.sym)}</small>${p.sym === sym ? `<small>SL ${px(p.sl, p.sym)} · TP ${p.tp ? px(p.tp, p.sym) : "ไม่ตั้ง"}</small><small>ค่าคอม ${dash(p.comm)} · swap ${dash(p.swap)} · ${esc(p.tag || "")}</small>` : ""}</span>
    <span class="r"><b data-v="pl" class="${ud(v.profit)}">${sgn(v.profit)}</b><small data-v="price">${px(v.price, p.sym)}</small></span></button>`; }).join("")}</div>`;
  return wide + small + `<p class="nt">แตะออเดอร์ไหน กราฟเปลี่ยนเป็นสินทรัพย์นั้น · กำไรรวม swap แล้ว · สเปรดเป็นจุดตอนเข้า</p>`;
}
async function pfMain(box, d, sel, alive) {
  const last = d.trades[d.trades.length - 1];
  const asked = d.pos.some((p) => p.sym === sel.sym) || d.trades.some((x) => x.sym === sel.sym) || S.symbols.some((x) => x.symbol === sel.sym);
  const biggest = d.pos.slice().sort((a, b) => Math.abs(b.profit) - Math.abs(a.profit))[0];
  const sym = asked ? sel.sym : biggest?.sym || last?.sym || (d.k === "P5" ? "BTCUSD" : "XAUUSD");
  await Pf.loadM15().catch(() => null);
  if (!alive()) return;
  const has15 = !!Pf.m15?.bars?.[sym];                         // M15 candles come only from the robot; without them the button is off and H1 opens
  const tf = TF_SEC[sel.tf] && (sel.tf !== "M15" || has15) ? sel.tf : has15 && (sel.tf === "M15" || ["IL", "P1", "P3"].includes(d.k)) ? "M15" : "H1";
  const syms = [...new Set([...d.pos.map((p) => p.sym), ...d.trades.slice().reverse().map((x) => x.sym), ...S.symbols.map((x) => x.symbol)])];
  const today = dayKey(Date.now() / 1000), closed = d.trades.filter((x) => dayKey(x.t1) === today).reduce((a, x) => a + x.net, 0);
  box.innerHTML = `${pfStats([["เงินในพอร์ต · เดโม่", "–", "", "sEq"], d.start && ["เงินที่ใส่ไว้", fnum(d.start, 0)], ["กำไรรวม", "–", "", "sTot"], ["กำไรที่ยังไม่ปิด", "–", "", "sOpen"], ["ปิดวันนี้", sgn(closed), ud(closed)], ["ถืออยู่", `${d.pos.length} ไม้`], ["อัปเดต", "–", "", "sAt"]])}
    <div class="ct"><label class="symp"><select id="pfSym" aria-label="เลือกสินทรัพย์">${syms.map((s) => `<option ${s === sym ? "selected" : ""}>${esc(s)}</option>`).join("")}</select></label><span class="mu">${esc(SYM_TH[sym] || "")}</span><span class="mu real">จุดเข้าออกจริงจาก MT5</span>
      <span class="segs">${Object.keys(TF_SEC).map((t) => t === "M15" && !has15 ? `<a class="off" id="no15" href="javascript:void 0" aria-disabled="true">M15</a>` : `<a class="${t === tf ? "on" : ""}" href="${pfHref({ pf: d.k, sym, tf: t, at: sel.at })}">${t}</a>`).join("")}</span><span class="rt"><span id="pfPx" class="num"></span><span id="pfLive"></span></span></div>
    <div class="chart pfchart" id="pfChart"><div class="empty"><div class="spinner"></div></div></div>
    <div id="pfOrders">${pfOrders(d, sym)}</div>`;
  if ($("#no15")) $("#no15").onclick = () => toast("กราฟ M15 รอราคาจากโรบอทบนเครื่อง mint ระหว่างนี้ดู H1 ก่อน", 3500);
  $("#pfSym").onchange = (e) => go(pfHref({ pf: d.k, sym: e.target.value, tf }));
  const pick = (e) => { const r = e.target.closest("[data-sym]"); if (r) go(pfHref({ pf: d.k, sym: r.dataset.sym, tf })); };
  $("#pfOrders").onclick = pick;
  $("#pfOrders").onkeydown = (e) => { if (e.key === "Enter") pick(e); };
  const D = () => Pf.data[d.k] || d;
  const tick = () => {
    const c = D(), eq = Pf.equity(c), op = Pf.open(c), q = Pf.quote(sym), t = Math.max(c.t || 0, c.pos.length ? Math.max(...c.pos.map((p) => Pf.value(p, c.t).t || 0)) : 0);
    $("#sEq").textContent = eq == null ? "–" : `${fnum(eq, 2)} USD`;
    const tot = Pf.total(c); $("#sTot").textContent = sgn(tot); $("#sTot").className = ud(tot);
    $("#sOpen").textContent = sgn(op); $("#sOpen").className = ud(op);
    $("#sAt").textContent = t ? `${dayKey(t) === today ? "" : thDate(t) + " "}${thTime(t)} น.` : "–";
    c.pos.forEach((p) => { const v = Pf.value(p, c.t); $$(`[data-id="${p.id}"]`, box).forEach((r) => {
      const a = $('[data-v="price"]', r), b = $('[data-v="pl"]', r); a.textContent = px(v.price, p.sym); b.textContent = sgn(v.profit); b.className = ud(v.profit); }); });
    if (q) $("#pfPx").textContent = px(q.bid, sym);
    const age = q ? Date.now() / 1000 - q.t : Infinity;
    $("#pfLive").innerHTML = q?.live && age < 90 ? '<span class="live-dot">สด</span>' : q && age < 600 ? '<span class="live-dot">MT5</span>' : (S.closed || {})[sym] ? `<span class="live-dot off">ตลาดปิด ตั้งแต่ ${thDt(S.closed[sym].since)} น.</span>` : `<span class="live-dot off">${q ? "ราคาเมื่อ " + thDt(q.t) : "ไม่มีราคาสด"}</span>`;
  };
  Pf.onTick = () => { if (alive()) { tick(); chart?.tick(); } };
  tick();
  let chart = null;
  try { chart = await pfChart($("#pfChart"), d, sym, tf, sel.at, alive); } catch (e) { if (alive()) $("#pfChart").innerHTML = pfNone("ยังไม่มีราคาของช่วงเวลานี้", esc(e.message)); }
  if (!alive()) return;
  Live.start(sym);
  clearInterval(S.liveTimer);
  S.liveTimer = setInterval(() => { if (!alive()) return clearInterval(S.liveTimer); if (Live.price) { tick(); chart?.tick(); } }, 1000);
}

// ------------------------------------------------------------------ candles: history + the PC's Exness bars + this minute's price
function pfBucket(bars, sec) {
  const out = [];
  for (const b of bars) {
    const t = bucketStart(b.time, sec), o = out[out.length - 1];
    if (o && o.time === t) { o.high = Math.max(o.high, b.high); o.low = Math.min(o.low, b.low); o.close = b.close; } else out.push({ ...b, time: t });
  }
  return out;
}
const pfUnpack = (x, step) => { if (!x) return []; const k = 10 ** x[0]; return x[1].map(([t, o, h, l, c]) => ({ time: t * step, open: o / k, high: (o + h) / k, low: (o + l) / k, close: (o + c) / k })); };
const joinBars = (a, b) => (b.length ? a.filter((x) => x.time < b[0].time).concat(b) : a);
async function pfBars(sym, tf) {
  const sec = TF_SEC[tf], own = S.symbols.some((x) => x.symbol === sym);
  const m = await Pf.loadM15(), m15 = pfUnpack(m?.bars?.[sym], 900);
  if (tf === "M15") { if (!m15.length) throw new Error("กราฟ M15 จะเริ่มแสดงเมื่อโรบอทบนเครื่อง mint รับโปรแกรมใหม่แล้ว ระหว่างนี้ใช้ H1 ได้"); return m15; }
  let base = [], h1 = [];
  if (own) {
    const [cd, rec] = await Promise.all([api(`/api/candles?symbol=${sym}&tf=${tf}&limit=1500&system=false`).catch(() => null), recentBars(sym).catch(() => null)]);
    base = cd?.candles || []; h1 = rec?.bars || [];
    if (!BINANCE_LIVE[sym]) base = base.filter((c) => marketOpen({ ...c, high: Math.max(c.high, c.low + 1e-9) }));
  } else h1 = pfUnpack(m?.h1?.[sym], 3600);
  const end = h1.length ? h1[h1.length - 1].time + 3600 : 0;     // the hours after the last H1 bar come from the M15 bars
  h1 = h1.concat(pfBucket(m15.filter((b) => b.time >= end), 3600));
  const tail = pfBucket(h1, sec);
  if (tail.length && base.length && tail[0].time < h1[0].time) tail.shift();      // first bucket only partly covered
  const out = joinBars(base.map(({ time, open, high, low, close }) => ({ time, open, high, low, close })), tail);
  if (!out.length) throw new Error("ราคาของ " + sym + " จะเริ่มแสดงเมื่อโรบอทบนเครื่อง mint รับโปรแกรมใหม่แล้ว");
  return out;
}
async function pfChart(el, d, sym, tf, at, alive, o = {}) {        // o: the system chart brings its own bars, unit and lines
  const bars = o.bars || await pfBars(sym, tf), unit = o.unit ?? " USD", value = o.value || ((p, t) => Pf.value(p, t));
  if (!alive() || !el.isConnected) return null;
  el.innerHTML = "";
  const sec = TF_ALL[tf], dg = o.digits ?? pfDigits(sym), px = (v) => (v == null || !+v ? "–" : fnum(+v, dg)), col = { up: cssVar("--up"), dn: cssVar("--dn"), acc: cssVar("--accent2"), ink: cssVar("--text"), on: cssVar("--on"), bg: cssVar("--panel") };
  const CC = prefs.get().candle !== "classic" && CANDLE[prefs.get().candle] ? CANDLE[prefs.get().candle] : { up: col.up, down: col.dn };
  const ch = makeChart(el, { localization: { priceFormatter: (p) => fnum(p, dg) }, rightPriceScale: { borderVisible: false }, timeScale: { borderVisible: false, timeVisible: tf !== "D1", rightOffset: 8 } });
  const cs = ch.addCandlestickSeries({ upColor: CC.up, downColor: CC.down, borderVisible: false, wickUpColor: CC.up, wickDownColor: CC.down, priceFormat: { type: "price", precision: dg, minMove: 1 / 10 ** dg } });
  cs.setData(bars.map((b) => ({ ...b, time: shiftT(b.time) })));
  const T = bars.map((b) => b.time), idx = (t) => { let lo = 0, hi = T.length; while (lo < hi) { const m = (lo + hi) >> 1; if (T[m] <= t) lo = m + 1; else hi = m; } return lo - 1; };
  const D = () => Pf.data[d.k] || d;
  let req = () => {};
  // our own layer: shaded running trade, dashed entry → exit lines, arrows and labels
  const paint = ({ context: c, mediaSize: { width: W, height: H } }) => {
    const ts = ch.timeScale(), X = (t) => { const i = idx(t); return i < 0 ? null : ts.logicalToCoordinate(i); }, Y = (v) => cs.priceToCoordinate(v);
    const boxes = [];
    c.font = '600 11px "IBM Plex Sans Thai", sans-serif'; c.textBaseline = "middle";
    const tag = (x, y, text, bg, dir = 1, must = false) => {
      const w = c.measureText(text).width + 12; let bx = Math.max(2, Math.min(W - w - 2, x - w / 2)), by = Math.max(11, Math.min(H - 11, y));
      for (let k = 0; k < 7; k++) {
        if (!boxes.some((b) => bx < b[0] + b[2] + 2 && bx + w + 2 > b[0] && Math.abs(by - b[1]) < 20)) break;
        if (k === 6) { if (!must) return; break; }
        by += 20 * dir; if (by < 11 || by > H - 11) { dir = -dir; by = y + 20 * dir * (k + 1); }
      }
      boxes.push([bx, by, w]);
      c.fillStyle = bg; c.beginPath(); c.roundRect ? c.roundRect(bx, by - 9, w, 18, 4) : c.rect(bx, by - 9, w, 18); c.fill();
      c.fillStyle = col.on; c.fillText(text, bx + 6, by + 0.5);
    };
    const line = (x1, y1, x2, y2, color, dash, w = 1.5) => { c.strokeStyle = color; c.lineWidth = w; c.setLineDash(dash); c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); c.setLineDash([]); };
    const tri = (x, y, up) => { c.fillStyle = col.acc; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 6, y + (up ? 10 : -10)); c.lineTo(x + 6, y + (up ? 10 : -10)); c.closePath(); c.fill(); };
    const cur = D(), shown = cur.trades.filter((x) => x.sym === sym).map((x) => ({ x, b: X(x.t1), a: x.t0 ? X(x.t0) : null })).filter((o) => o.b != null && o.b > -20 && o.b < W + 20);
    const open = cur.pos.filter((p) => p.sym === sym).map((p) => ({ p, v: value(p, cur.t), a: p.t0 ? X(p.t0) ?? 0 : 0 })).filter((o) => o.a <= W);      // scrolled back to before it opened: nothing to draw
    open.forEach(({ p, v, a }) => { const e = Y(p.open), n = Y(v.price); if (e == null || n == null) return; c.globalAlpha = 0.1; c.fillStyle = v.profit >= 0 ? col.up : col.dn; c.fillRect(a, Math.min(e, n), W - a, Math.abs(e - n)); c.globalAlpha = 1; });
    shown.forEach(({ x, a, b }) => { const yb = Y(x.close), ya = Y(x.open), k = x.net >= 0 ? col.up : col.dn; if (yb == null) return;
      if (a != null && ya != null) { line(a, ya, b, yb, k, [4, 3], 1.8); tri(a, ya + (x.side === "BUY" ? 3 : -3), x.side === "BUY"); }
      c.fillStyle = col.bg; c.strokeStyle = k; c.lineWidth = 2.4; c.beginPath(); c.arc(b, yb, 4.5, 0, 7); c.fill(); c.stroke(); });
    open.forEach(({ p, v, a }) => {
      const e = Y(p.open), z = p.sl ? Y(p.sl) : null, t = p.tp ? Y(p.tp) : null, buy = p.side === "BUY";
      if (e != null) { line(a, e, W, e, col.acc, [6, 4]); if (p.t0) tri(a, e + (buy ? 3 : -3), buy); tag(a, e + (buy ? 25 : -25), `${buy ? "ซื้อ" : "ขาย"} ${p.lots ? fnum(p.lots, 2) + " " : ""}@ ${px(p.open, sym)}`, col.acc, buy ? 1 : -1, true); }
      if (z != null) { line(a, z, W, z, col.dn, [2, 3]); tag(W - 50, z, `SL ${px(p.sl, sym)}`, col.dn, buy ? 1 : -1, true); }
      if (t != null) { line(a, t, W, t, col.up, [2, 3]); tag(W - 50, t, `TP ${px(p.tp, sym)}`, col.up, buy ? -1 : 1, true); }
      const n = Y(v.price); if (n != null) tag(W - 52, n + (n > 40 ? -18 : 18), `${sgn(v.profit)}${unit}`, v.profit >= 0 ? col.up : col.dn, -1, true);
    });
    if (shown.length <= 30) shown.slice().reverse().forEach(({ x, b }) => { const yb = Y(x.close); if (yb != null) tag(b, yb + (x.side === "BUY" ? 20 : -20), `${pfReason(x.reason)} ${sgn(x.net)}${o.unit || ""}`, x.net >= 0 ? col.up : col.dn, x.side === "BUY" ? 1 : -1); });
  };
  cs.attachPrimitive({
    attached(p) { req = p.requestUpdate; }, detached() { req = () => {}; }, updateAllViews() {},
    paneViews: () => [{ zOrder: () => "top", renderer: () => ({ draw: (target) => target.useMediaCoordinateSpace(paint) }) }],
    // keep the open order's entry and stop inside the picture, unless they are so far away that the candles would go flat
    autoscaleInfo(from, to) {
      const seen = bars.slice(Math.max(0, Math.floor(from)), Math.ceil(to) + 1); if (!seen.length) return null;
      let lo = Math.min(...seen.map((b) => b.low)), hi = Math.max(...seen.map((b) => b.high)); const r = hi - lo || hi * 0.001;
      D().pos.filter((p) => p.sym === sym).forEach((p) => [p.open, p.sl].filter(Boolean).forEach((v) => { if (v > lo - 1.2 * r && v < hi + 1.2 * r) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }));
      o.extent?.(Math.max(0, Math.floor(from)), Math.ceil(to), (v) => { if (v > lo - 0.8 * r && v < hi + 0.8 * r) { if (v < lo) lo = v; if (v > hi) hi = v; } });
      return { priceRange: { minValue: lo - r * 0.06, maxValue: hi + r * 0.06 } };
    },
  });
  let bar = { ...bars[bars.length - 1] };
  const tick = () => {
    const q = Pf.quote(sym); if (!q) return;
    const t = bucketStart(q.t, sec);
    if (t > bar.time) { bar = { time: t, open: q.bid, high: q.bid, low: q.bid, close: q.bid }; T.push(t); bars.push(bar); }
    else if (q.t >= bar.time) { bar.high = Math.max(bar.high, q.bid); bar.low = Math.min(bar.low, q.bid); bar.close = q.bid; } else return req();
    try { cs.update({ ...bar, time: shiftT(bar.time) }); } catch { /* chart is closing */ }
    req();
  };
  tick();
  // the whole running trade in view (up to 400 candles back); from the history tab: the trade that was tapped
  const n = T.length, w = innerWidth < 760 ? 70 : 170, p0 = D().pos.filter((p) => p.sym === sym && p.t0).map((p) => idx(p.t0)).sort((a, b) => a - b)[0];
  const c0 = at ? idx(at) : -1;
  ch.timeScale().setVisibleLogicalRange(c0 > 0 && c0 < n - w / 2 ? { from: c0 - w / 2, to: c0 + w / 2 }
    : { from: Math.max(n - 400, Math.min(n - w, p0 > 0 ? p0 - 25 : n)), to: n + (innerWidth < 760 ? 5 : 9) });
  const show = (t) => { const i = idx(t); if (i >= 0) ch.timeScale().setVisibleLogicalRange({ from: i - w / 2, to: i + w / 2 }); };
  return { tick, ch, cs, idx, show, redraw: () => req() };
}
const pfReason = (r) => { const s = String(r || ""); return s === "SL" ? "ชน SL" : s === "TP" ? "ถึง TP" : /^rev$/i.test(s) ? "กลับทิศ" : /^trail$/i.test(s) ? "SL เลื่อน" : s === "END" ? "จบช่วงเวลา" : /time exit/i.test(s) ? "หมดเวลา" : s === "WeekEnd" ? "จบสัปดาห์" : /ระบบ/.test(s) ? "ตามระบบ" : s ? s.slice(0, 14) : "ออก"; };

// ------------------------------------------------------------------ tab 2: history as a calendar
function pfSum(tr) {
  const w = tr.filter((x) => x.net > 0), l = tr.filter((x) => x.net < 0), s = (a) => a.reduce((q, x) => q + x.net, 0);
  let a = 0, pk = 0, dd = 0; tr.forEach((x) => { a += x.net; pk = Math.max(pk, a); dd = Math.max(dd, pk - a); });
  return { n: tr.length, net: s(tr), win: tr.length ? w.length / tr.length * 100 : 0, aw: w.length ? s(w) / w.length : null, al: l.length ? s(l) / l.length : null, pf: l.length ? s(w) / -s(l) : null, dd };
}
const pfGap = (d) => (Pf.gap(d) ? `<p class="nt warn">มี <b class="${ud(Pf.gap(d))}">${sgn(Pf.gap(d))} USD</b> ที่บัญชีคิดไปแล้วแต่ไม่อยู่ในบันทึกรายไม้ ยอดในพอร์ตคือตัวเลขจริง${Pf.gap(d) < 0 ? " ส่วน % ชนะและสถิติรายไม้จึงยังดูดีเกินจริง" : ""}</p>` : "");
const pfPartial = (d) => (d.partial ? `<p class="nt warn">ตอนนี้เห็นเฉพาะไม้ที่ปิดล่าสุด ประวัติครบทุกไม้จะขึ้นเมื่อโรบอทบนเครื่อง mint รับโปรแกรมใหม่แล้ว</p>` : "");
function pfHistory(box, d, sel) {
  if (!d.trades.length) { box.innerHTML = pfNone("ยังไม่มีไม้ที่ปิด", "เมื่อโรบอทปิดไม้แรก ปฏิทินกำไรขาดทุนจะเริ่มที่นี่"); return; }
  const days = {}, months = {};
  d.trades.forEach((x) => { const k = dayKey(x.t1); (days[k] ||= []).push(x); (months[k.slice(0, 7)] ||= []).push(x); });
  const sum = (a) => a.reduce((q, x) => q + x.net, 0), mk = Object.keys(months).sort(), S0 = pfSum(d.trades);
  const st = (Pf.hist ||= {})[d.k] ||= {};
  if (!months[st.m]) { st.m = mk[mk.length - 1]; st.d = Object.keys(days).sort().pop(); }
  const mName = (m) => `${TH_MON[+m.slice(5) - 1]} ${+m.slice(0, 4) + 543}`;
  const draw = () => {
    const [y, mo] = st.m.split("-").map(Number), f0 = (new Date(Date.UTC(y, mo - 1, 1)).getUTCDay() + 6) % 7, nd = new Date(Date.UTC(y, mo, 0)).getUTCDate(), today = dayKey(Date.now() / 1000);
    const mx = Math.max(...Object.keys(days).filter((k) => k.startsWith(st.m)).map((k) => Math.abs(sum(days[k]))), 1);
    let g = '<b class="e"></b>'.repeat(f0), wk = [];
    for (let i = 1; i <= nd; i++) {
      const k = `${st.m}-${p2(i)}`, tr = days[k], v = tr ? sum(tr) : 0; if (tr) wk.push(...tr);
      g += tr ? `<button class="${ud(v)} ${k === st.d ? "on" : ""} ${k === today ? "td" : ""}" data-d="${k}" style="--a:${(0.22 + 0.6 * Math.abs(v) / mx).toFixed(2)}"><s>${i}</s><span>${sgn(v, Math.abs(v) < 10 ? 1 : 0)}</span><small>${tr.length} ไม้</small></button>` : `<b class="${k === today ? "td" : ""}"><s>${i}</s></b>`;
      if ((i + f0) % 7 === 0 || i === nd) {
        if (i === nd) g += '<b class="e"></b>'.repeat((7 - (i + f0) % 7) % 7);
        g += `<b class="ws">${wk.length ? `<span class="${ud(sum(wk))}">${sgn(sum(wk), 0)}</span><small>${wk.length} ไม้</small>` : ""}</b>`; wk = [];
      }
    }
    const list = (days[st.d] || []).slice().reverse(), dv = sum(list);
    box.innerHTML = `<div class="hrow">${pfStats([[Pf.gap(d) ? "กำไรตามบันทึก" : "กำไรสะสม", sgn(S0.net), ud(S0.net)], ["จำนวนไม้", S0.n], ["ชนะ", fnum(S0.win, 1) + "%"], ["ไม้ชนะเฉลี่ย", sgn(S0.aw), "up"], ["ไม้แพ้เฉลี่ย", sgn(S0.al), "dn"]])}
      <div class="mo">${mk.slice().reverse().map((m) => { const v = sum(months[m]), dk = Object.keys(days).filter((k) => k.startsWith(m)); return `<button data-m="${m}" class="${m === st.m ? "on" : ""}"><b>${mName(m)}</b><strong class="${ud(v)}">${sgn(v)}</strong><small>${months[m].length} ไม้ · วันบวก ${dk.filter((k) => sum(days[k]) > 0).length}/${dk.length}</small></button>`; }).join("")}</div></div>
      ${pfPartial(d)}${pfGap(d)}<div class="hg"><section><h3>${mName(st.m)} <small>กำไรขาดทุน USD ของแต่ละวัน · แตะวันเพื่อดูไม้</small></h3>
      <div class="cal">${["จ", "อ", "พ", "พฤ", "ศ", "ส", "อา", "รวมสัปดาห์"].map((x) => `<i>${x}</i>`).join("")}${g}</div></section>
      <section class="dl"><h3>${list.length ? thDate(list[0].t1) : "เลือกวัน"} <small>${list.length} ไม้</small> <strong class="${ud(dv)}">${list.length ? sgn(dv) : ""}</strong></h3>
      ${list.map((x) => `<button class="tr" data-at="${x.t0 || x.t1}" data-sym="${esc(x.sym)}"><span><b>${esc(x.sym)}</b> ${sideTh(x.side)} ${fnum(x.lots, 2)}<small>${x.t0 ? (dayKey(x.t0) === dayKey(x.t1) ? thTime(x.t0) : thDt(x.t0)) + " → " : "ปิด "}${thTime(x.t1)} น. · ${px(x.open, x.sym)} → ${px(x.close, x.sym)}</small><small>${esc(x.tag || "")} · ${pfReason(x.reason)}${x.swap != null ? ` · swap ${fnum(x.swap, 2)}` : ""}${x.comm != null ? ` · ค่าคอม ${fnum(x.comm, 2)}` : ""}</small></span><span class="r"><b class="${ud(x.net)}">${sgn(x.net)}</b>${x.r != null ? `<small>${sgn(x.r)}R</small>` : ""}</span></button>`).join("")}
      ${list.length ? '<p class="nt">แตะไม้ไหน จะเปิดกราฟตรงช่วงที่เข้าออก</p>' : ""}</section></div>`;
  };
  box.onclick = (e) => {
    const m = e.target.closest("[data-m]"), y = e.target.closest("[data-d]"), t = e.target.closest("[data-at]");
    if (m) { st.m = m.dataset.m; st.d = Object.keys(days).filter((k) => k.startsWith(st.m)).sort().pop(); draw(); }
    else if (y) { st.d = y.dataset.d; draw(); if (innerWidth < 900) $(".dl", box).scrollIntoView({ behavior: "smooth", block: "nearest" }); }
    else if (t) go(pfHref({ pf: d.k, sym: t.dataset.sym, at: t.dataset.at }));
  };
  draw();
}

// ------------------------------------------------------------------ tab 3: equity curve
function pfTrend(pts) {      // least-squares line through the last 30 days (at least 5 closed trades)
  const end = pts[pts.length - 1]?.time, a = pts.filter((p) => p.time >= end - 30 * 86400); if (a.length < 5) return null;
  const n = a.length, mx = a.reduce((q, p) => q + p.time, 0) / n, my = a.reduce((q, p) => q + p.value, 0) / n;
  const sxx = a.reduce((q, p) => q + (p.time - mx) ** 2, 0); if (!sxx) return null;
  const b = a.reduce((q, p) => q + (p.time - mx) * (p.value - my), 0) / sxx, rise = b * (end - a[0].time), span = Math.max(...a.map((p) => p.value)) - Math.min(...a.map((p) => p.value));
  return { from: { time: a[0].time, value: my + b * (a[0].time - mx) }, to: { time: end, value: my + b * (end - mx) }, dir: Math.abs(rise) < 0.2 * span ? 0 : Math.sign(rise) };
}
function pfEquity(box, d, sel) {
  if (!d.trades.length) { box.innerHTML = pfNone("ยังไม่มีเส้นเงินทุน", "เส้นจะเริ่มเมื่อโรบอทปิดไม้แรก"); return; }
  const rg = Pf.range || "all", now = Date.now() / 1000, cut = { "7d": now - 7 * 86400, "30d": now - 30 * 86400, all: 0 }[rg];
  const tr = d.trades.filter((x) => x.t1 >= cut), S0 = pfSum(tr);
  let a = 0; const pts = dedupeTimes([{ time: (tr[0]?.t1 || now) - 3600, value: 0 }, ...tr.map((x) => ({ time: x.t1, value: +(a += x.net).toFixed(2) }))]); let T = pfTrend(pts);
  const all = rg === "all" && d.start && d.balance != null, gap = all ? Pf.gap(d) : 0, real = +(S0.net + gap).toFixed(2);
  if (Math.abs(gap) > 50) T = null;                             // no trend from a record with a large hole
  if (gap) pts.push({ time: Math.max(d.t || 0, pts[pts.length - 1].time + 3600), value: real });
  box.innerHTML = `${pfStats([all && ["เงินที่ใส่ไว้", fnum(d.start, 2)], ["กำไรสะสม", sgn(real), ud(real)], all && ["= ยอดในพอร์ต", fnum(d.balance, 2)], ["แนวโน้ม 30 วันล่าสุด", Math.abs(gap) > 50 ? "รอบันทึกครบ" : !T ? "ไม้ยังน้อย" : T.dir > 0 ? "ขึ้น" : T.dir < 0 ? "ลง" : "ทรงตัว", !T ? "" : T.dir > 0 ? "up" : T.dir < 0 ? "dn" : ""], ["ถอยลึกสุด", S0.dd ? "−" + fnum(S0.dd, 2) : "0.00", S0.dd ? "dn" : ""], ["ชนะ", fnum(S0.win, 1) + "%"], ["กำไร ÷ ขาดทุน", S0.pf == null ? "–" : fnum(S0.pf, 2)]])}
    <div class="ct"><b>เส้นเงินทุน ${esc(d.meta.n)}</b><span class="segs">${[["7d", "1 สัปดาห์"], ["30d", "1 เดือน"], ["all", "ทั้งหมด"]].map(([k, n]) => `<a href="javascript:void 0" data-rg="${k}" class="${k === rg ? "on" : ""}">${n}</a>`).join("")}</span><span class="rt mu">${tr.length ? `${tr.length} ไม้ · ${thDate(tr[0].t1)} – ${thDate(tr[tr.length - 1].t1)}` : ""}</span></div>
    ${pfPartial(d)}${pfGap(d)}<div class="chart pfeq" id="pfEq"></div><p class="nt">นับเฉพาะไม้ที่ปิดแล้ว หน่วย USD${gap ? ` · จุดสุดท้ายรวม ${sgn(gap)} ที่ไม่อยู่ในบันทึก` : ""} · เส้นประคือแนวโน้ม 30 วันล่าสุด</p>`;
  $$("[data-rg]", box).forEach((b) => b.onclick = (e) => { e.preventDefault(); Pf.range = b.dataset.rg; S.charts.forEach((c) => { try { c.remove(); } catch { /* gone */ } }); S.charts = []; pfEquity(box, d, sel); });
  if (!tr.length) { $("#pfEq").innerHTML = pfNone("ช่วงนี้ไม่มีไม้ที่ปิด"); return; }
  const ch = makeChart($("#pfEq"), { rightPriceScale: { borderVisible: false }, timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false, rightOffset: 2 }, localization: { priceFormatter: (v) => sgn(v, 0) } });
  const acc = cssVar("--accent2"), s = ch.addBaselineSeries({ baseValue: { type: "price", price: 0 }, lineWidth: 2, priceLineVisible: false, topLineColor: acc, bottomLineColor: acc,
    topFillColor1: acc + "40", topFillColor2: acc + "08", bottomFillColor1: acc + "08", bottomFillColor2: acc + "40", priceFormat: { type: "price", precision: 0, minMove: 1 } });
  s.setData(pts.map((p) => ({ time: shiftT(p.time), value: p.value })));
  s.createPriceLine({ price: 0, color: cssVar("--muted"), lineWidth: 1, lineStyle: 0, axisLabelVisible: false, title: "" });
  if (T) { const l = ch.addLineSeries({ color: T.dir > 0 ? cssVar("--up") : T.dir < 0 ? cssVar("--dn") : cssVar("--muted"), lineWidth: 2, lineStyle: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }); l.setData([T.from, T.to].map((p) => ({ time: shiftT(p.time), value: p.value }))); }
  const mi = pts.reduce((q, p) => (p.value < q.value ? p : q)), mxp = pts.reduce((q, p) => (p.value > q.value ? p : q));
  s.setMarkers([mi, mxp].filter((p, i, z) => z.indexOf(p) === i && p !== pts[0]).sort((x, y) => x.time - y.time).map((p) => ({ time: shiftT(p.time), position: p === mi ? "belowBar" : "aboveBar", color: p === mi ? cssVar("--dn") : cssVar("--up"), shape: "circle", size: 0.5, text: `${p === mi ? "ต่ำสุด" : "สูงสุด"} ${sgn(p.value, 0)}` })));
  ch.timeScale().fitContent();
}

// ------------------------------------------------------------------ tab 4: every tested system, one dot per exam
async function pfTable(k) {
  if (Pf.sys[k]) return Pf.sys[k];
  const raw = k === "TL" ? await api("/api/web_systems") : pfJson(await pfFile(k === "IL" ? PF_REPO.IL : PF_REPO.FP, `report/web/${k}_systems.json`));
  if (!raw) return null;
  const G = raw.gates.length;
  raw.list = raw.rows.map((r) => { let n = null; if (r[13] != null) { n = 0; for (let i = 0; i < G; i++) if (r[13] >> i & 1) n++; } return { r, n, st: raw.status[r[3]], sys: raw.systems[r[0]], sym: raw.symbols[r[1]], tf: raw.tfs[r[2]] }; });
  delete raw.rows;
  return (Pf.sys[k] = raw);
}
const pfPlain = (s) => String(s || "").replace(/_/g, " ");
async function pfSystems(box, d, sel, alive) {
  if (d.k === "P6") return pfWeekly(box, alive);
  if (sel.sys) return pfSystemChart(box, d, sel, alive);
  box.innerHTML = `<div class="empty"><div class="spinner"></div></div>`;
  const T = await pfTable(d.k).catch(() => null);
  if (!alive()) return;
  if (!T) { box.innerHTML = pfNone("ยังไม่มีตารางผลสอบ", "โหลดไม่ได้ในตอนนี้ ลองกด โหลดใหม่"); return; }
  const G = T.gates, f = (Pf.filter ||= {})[d.k] ||= { st: "", sym: "", tf: "", sort: "dots", q: "", n: 60 };
  const cnt = { ACTIVE: 0, TRIAL: 0, WATCH: 0, OFF: 0 }; T.list.forEach((x) => cnt[x.st]++);
  const e = (v) => (v == null ? "–" : T.unit === "%" ? sgn(v * 100) + "%" : sgn(v) + "R");
  const forward = {}; d.trades.forEach((x) => { const o = forward[x.tag.replace(/^FP\d-|^TL|^IL/, "") + "|" + x.sym] ||= { n: 0, net: 0, r: 0 }; o.n++; o.net += x.net; o.r += x.r || 0; });
  const fwd = (x) => { const t = `${x.sys[0]}-${x.tf}|`; if (x.sym !== "FUND") return forward[t + x.sym];
    const a = Object.entries(forward).filter(([k]) => k.startsWith(t)).map(([, v]) => v); return a.length ? { n: a.reduce((q, v) => q + v.n, 0), net: a.reduce((q, v) => q + v.net, 0) } : null; };
  const dots = (x) => (x.n == null ? '<span class="mu">ไม้น้อยเกินไป ไม่ได้ตรวจต่อ</span>' : G.map((g, i) => `<i class="o ${x.r[13] >> i & 1 ? "up" : "dn"}" title="${esc((GATE_TH[g.key] || [g.name])[0])}"></i>`).join(""));
  const miss = (x) => G.filter((g, i) => !(x.r[13] >> i & 1)).map((g) => (GATE_TH[g.key] || [g.name])[0]);
  const chip = (v, n) => `<a href="javascript:void 0" data-st="${v}" class="${f.st === v ? "on" : ""}">${n}</a>`;
  box.innerHTML = `${pfStats([["ทดสอบทั้งหมด", fnum(T.list.length, 0)], ["ระบบ", fnum(T.systems.length, 0)], ["ไทม์เฟรม", ["M5", "M10", "M15", "H1", "H2", "H4", "D1"].filter((t) => T.tfs.includes(t)).join(" ")], d.k !== "P3" && d.k !== "P4" && ["ตลาด", T.symbols.length], ["ผ่าน", fnum(cnt.ACTIVE, 0), cnt.ACTIVE ? "up" : ""], ["ทดลอง", fnum(cnt.TRIAL, 0), "ac"], ["เฝ้าดู", fnum(cnt.WATCH, 0)], ["ไม่ผ่าน", fnum(cnt.OFF, 0), "dn"]])}
    <div class="fl"><span class="segs" id="fSt">${chip("", "ทั้งหมด")}${chip("ACTIVE", "ผ่าน")}${chip("TRIAL", "ทดลอง")}${chip("WATCH", "เฝ้าดู")}${chip("OFF", "ไม่ผ่าน")}</span>
      <select id="fSym" aria-label="เลือกตลาด"><option value="">ทุกตลาด</option>${T.symbols.map((s) => `<option value="${esc(s)}" ${f.sym === s ? "selected" : ""}>${esc(s === "FUND" ? "กองทุน" : s)}</option>`).join("")}</select>
      <select id="fTf" aria-label="เลือกไทม์เฟรม"><option value="">ทุกไทม์เฟรม</option>${T.tfs.map((s) => `<option ${f.tf === s ? "selected" : ""}>${s}</option>`).join("")}</select>
      <select id="fSort" aria-label="เรียงตาม">${[["dots", "จุดเขียวมากสุด"], ["exp", "กำไรเฉลี่ยมากสุด"], ["low", "ขาดทุนมากสุด"], ["trades", "จำนวนไม้มากสุด"]].map(([k, n]) => `<option value="${k}" ${f.sort === k ? "selected" : ""}>${n}</option>`).join("")}</select>
      <input id="fQ" placeholder="ค้นหาชื่อหรือเลขระบบ" value="${esc(f.q)}" autocomplete="off" aria-label="ค้นหาระบบ"></div>
    <div id="fOut"></div>`;
  const rank = { ACTIVE: 0, TRIAL: 1, WATCH: 2, OFF: 3 };
  const SORT = { dots: (a, b) => rank[a.st] - rank[b.st] || (b.n ?? -1) - (a.n ?? -1) || b.r[8] - a.r[8], exp: (a, b) => b.r[5] - a.r[5], low: (a, b) => a.r[5] - b.r[5], trades: (a, b) => b.r[4] - a.r[4] };
  let cur = [];
  const draw = () => {
    const q = f.q.trim().toLowerCase();
    cur = T.list.filter((x) => (!f.st || x.st === f.st) && (!f.sym || x.sym === f.sym) && (!f.tf || x.tf === f.tf) && (!q || String(x.sys[0]) === q || pfPlain(x.sys[1] + " " + x.sys[3]).toLowerCase().includes(pfPlain(q)))
      && (f.sort === "dots" || f.sort === "trades" || x.n != null)).sort(SORT[f.sort]);
    const L = cur.slice(0, f.n), out = $("#fOut"); if (!out) return;
    if (!L.length) { out.innerHTML = pfNone("ไม่มีระบบที่ตรงกับตัวกรอง", "ลองเลือก ทั้งหมด หรือล้างคำค้นหา"); return; }
    const sy = (x) => (x.sym === "FUND" ? "กองทุน" : esc(x.sym));
    out.innerHTML = (innerWidth >= 1080 ? `<div class="tw"><table class="mx"><thead><tr><th>#</th><th>ระบบ</th><th>ตลาด</th><th>TF</th><th class="r">ไม้</th><th class="r">กำไรเฉลี่ย</th>${G.map((g) => `<th class="m" title="${esc((GATE_TH[g.key] || [0, g.name])[1])}">${esc((GATE_TH[g.key] || [g.name])[0])}</th>`).join("")}<th class="r">รวม</th><th>ผล</th></tr></thead><tbody>
      ${L.map((x, i) => `<tr data-i="${i}" tabindex="0"><td class="mu">${x.sys[0]}</td><td class="nm"><b>${esc(pfPlain(x.sys[1]))}</b></td><td>${sy(x)}</td><td>${x.tf}</td><td class="r">${fnum(x.r[4], 0)}</td><td class="r ${ud(x.r[5])}">${e(x.r[5])}</td>${x.n == null ? `<td class="mu m" colspan="${G.length}">ไม้น้อยเกินไป ไม่ได้ตรวจต่อ</td>` : G.map((g, j) => `<td class="m"><i class="o ${x.r[13] >> j & 1 ? "up" : "dn"}"></i></td>`).join("")}<td class="r"><b>${x.n == null ? "–" : `${x.n}/${G.length}`}</b></td><td><q class="${x.st}">${PF_STATUS[x.st]}</q></td></tr>`).join("")}</tbody></table></div>`
      : `<div class="cards">${L.map((x, i) => { const m = x.n == null ? [] : miss(x); return `<button class="cd" data-i="${i}"><span class="t"><b>#${x.sys[0]} ${esc(pfPlain(x.sys[1]))}</b><q class="${x.st}">${PF_STATUS[x.st]}</q></span><span>${sy(x)} · ${x.tf} · ${fnum(x.r[4], 0)} ไม้ · เฉลี่ย <span class="${ud(x.r[5])}">${e(x.r[5])}</span></span>
        <span class="dots">${dots(x)}${x.n != null ? `<b>${x.n}/${G.length}</b>` : ""}</span>${m.length ? `<small>ขาด: ${m.slice(0, 2).join(" · ")}${m.length > 2 ? ` และอีก ${m.length - 2} ข้อ` : ""}</small>` : ""}</button>`; }).join("")}</div>`)
      + `<p class="nt">เห็น ${fnum(L.length, 0)} จาก ${fnum(cur.length, 0)} รายการ ${cur.length > L.length ? '<button class="btn sm" id="fMore">แสดงเพิ่ม</button>' : ""}</p>`;
    const more = $("#fMore"); if (more) more.onclick = () => { f.n += 100; draw(); };
  };
  const open = (ev) => { const r = ev.target.closest("[data-i]"); if (!r) return; const x = cur[+r.dataset.i];
    f.top = [$("#fOut").scrollTop, $("#view").scrollTop]; Pf.sheet = () => pfSystemSheet(x, T, d, e, fwd(x)); Pf.sheetFor = x.sys[3] + x.sym + x.tf;
    go(pfHref({ pf: d.k, tab: "systems", sys: x.sys[3], sym: x.sym, tf: x.tf })); };
  $("#fOut").onclick = open; $("#fOut").onkeydown = (ev) => { if (ev.key === "Enter" && ev.target.matches("tr")) open(ev); };
  $("#fSt").onclick = (ev) => { const b = ev.target.closest("[data-st]"); if (!b) return; ev.preventDefault(); f.st = b.dataset.st; f.n = 60; $$("a", $("#fSt")).forEach((x) => x.classList.toggle("on", x === b)); draw(); };
  const on = (id, k) => { $(id).onchange = (ev) => { f[k] = ev.target.value; f.n = 60; draw(); }; };
  on("#fSym", "sym"); on("#fTf", "tf"); on("#fSort", "sort");
  $("#fQ").oninput = debounce((ev) => { f.q = $("#fQ")?.value || ""; f.n = 60; draw(); }, 200);
  draw();
  if (f.top) { $("#fOut").scrollTop = f.top[0]; $("#view").scrollTop = f.top[1]; f.top = null; }      // back from a system's chart: same place in the list
}
function pfSheet(html, cls = "") {      // popup that the Back button closes
  closeAllPopups();
  const bg = document.createElement("div"); bg.className = "syspop-bg dim";
  const pop = document.createElement("div"); pop.className = "syspop sheet " + cls; pop.setAttribute("role", "dialog"); pop.innerHTML = html;
  document.body.append(bg, pop);
  const close = (fromBack) => { bg.remove(); pop.remove(); return fromBack === true ? Promise.resolve() : Back.release(close); };
  Back.open(close); bg.onclick = () => close();
  pop.addEventListener("click", (e) => { const a = e.target.closest("a[href^='#/']"); if (e.target.closest("[data-x]")) close(); else if (a) { e.preventDefault(); e.stopPropagation(); close().then(() => go(a.getAttribute("href"))); } });
  return { pop, close };
}
// ------------------------------------------------------------------ one system on its own chart (user, 31 Dec 2026)
// Tap a system -> its market and timeframe with the indicators it uses and its BACKTEST entries / exits, past and running. (Real MT5
// trades are on the normal chart, tab 1.) The research's own strategy code runs in the browser: web/sysrun.js + web/sysrun.py.
const SYS_FILES = {
  TL: ["__init__", "config", "engine", "indicators", "strategies", "strategies_trend", "strategies_mr", "strategies_xs", "strategies_v2", "library_v2", "fills"].map((f) => `app/${f}.py`)
    .concat("data/settings.json", "data/exness/costs.json", "data/exness/swap_charged.json"),
  IL: ["__init__.py", "mt5conn.py", "data.py", "engine.py", "ind.py", "strategies.py", "strategies_v2.py", "library_v2_keep.json"].map((f) => "il/" + f).concat("config.json", "data/news/us_high_impact.csv"),
  FP: ["__init__.py", "mt5conn.py", "data.py", "engine.py", "library.py", "live_core.py", "il/__init__.py", "il/ind.py", "il/strategies.py", "il/strategies_v2.py", "il/library_v2_keep.json", "tl/__init__.py",
    "tl/indicators.py", "tl/strategies.py", "tl/strategies_trend.py", "tl/strategies_mr.py", "tl/strategies_xs.py", "tl/strategies_v2.py", "tl/library_v2.py"].map((f) => "fp/" + f)
    .concat("config.json", "report/library_short.json", "report/library_long.json", "report/eligibility.json", "data/news/us_high_impact.csv"),
};
const SysRun = {
  w: null, n: 0, wait: {}, books: {},
  ask(m, sec = 120) {
    return new Promise((ok, no) => {
      const id = ++SysRun.n, t = setTimeout(() => { delete SysRun.wait[id]; no(new Error("ใช้เวลานานเกินไป")); }, sec * 1000);
      SysRun.wait[id] = { ok: (v) => { clearTimeout(t); ok(v); }, no: (e) => { clearTimeout(t); no(e); } };
      SysRun.w.postMessage({ ...m, id });
    });
  },
  start() {
    return (SysRun.boot ||= (async () => {
      const v = Math.floor(Date.now() / 600000), src = await fetch(`static/sysrun.py?v=${v}`).then((r) => { if (!r.ok) throw new Error("โหลดตัวคำนวณไม่ได้"); return r.text(); });
      SysRun.w = new Worker(`static/sysrun.js?v=${v}`, { type: "module" });
      SysRun.w.onmessage = ({ data: m }) => { const p = SysRun.wait[m.id]; delete SysRun.wait[m.id]; if (p) m.err ? p.no(new Error(m.err)) : p.ok(m.out); };
      SysRun.w.onerror = () => { Object.values(SysRun.wait).forEach((p) => p.no(new Error("ตัวคำนวณเปิดไม่ได้"))); SysRun.wait = {}; };
      await SysRun.ask({ boot: src });
    })().catch((e) => { SysRun.boot = null; SysRun.w?.terminate(); SysRun.books = {}; throw e; }));
  },
  book(b) {
    return (SysRun.books[b] ||= (async () => {
      const L = await Promise.all(SYS_FILES[b].map((f) => pfFile(PF_REPO[b], f, { ttl: 6 * 3600e3 })));
      if (L.some((t, i) => t === null && /\.py$|library_|config/.test(SYS_FILES[b][i]))) throw new Error("โหลดสูตรของระบบไม่ครบ");
      await SysRun.start();
      await SysRun.ask({ files: Object.fromEntries(L.map((t, i) => [`/w/${b}/${SYS_FILES[b][i]}`, t]).filter((x) => x[1] !== null)) });
    })().catch((e) => { delete SysRun.books[b]; throw e; }));
  },
  async run(q) {
    const b = ["TL", "IL"].includes(q.book) ? q.book : "FP";
    await Promise.all([SysRun.start(), SysRun.book(b)]);
    return JSON.parse(await SysRun.ask({ q: JSON.stringify(q) }));
  },
};
async function sysBars(sym, tf) {                  // {bars, src}: long enough for the slow indicators
  const sec = TF_ALL[tf];
  if (sec < 3600) {
    const f = pfJson(await pfFile(PF_REPO.TL, `${sym}.json`, { ref: "bars-m5", ttl: 900000 }));
    if (!f?.bars?.length) throw new Error(`ยังไม่มีแท่ง ${tf} ของ ${sym}`);
    const b = f.bars.map(([t, open, high, low, close, volume]) => ({ time: t * 300, open, high, low, close, volume }));
    return { bars: (sec > 300 ? sysVol(b, sec) : b).slice(-4500), digits: f.digits, src: `ราคาจาก ${f.src} ปรับให้ตรงระดับราคา Exness อาจต่างจาก MT5 เล็กน้อย` };
  }
  const base = tf === "H2" ? "H1" : tf, want = tf === "H2" ? 8000 : 6000;
  let bars = await pfBars(sym, base);
  if (S.symbols.some((x) => x.symbol === sym)) for (let y = bkk(bars[0].time).getUTCFullYear(), k = 0; k < 9 && bars.length < want; k++, y--) {
    const old = (await api(`/api/candles_year?symbol=${sym}&tf=${base}&year=${y}`).catch(() => null))?.candles;
    if (!old?.length) { if (k) break; continue; }
    bars = old.filter((c) => c.time < bars[0].time).map(({ time, open, high, low, close }) => ({ time, open, high, low, close })).concat(bars);
  }
  return { bars: tf === "H2" ? pfBucket(bars, sec) : bars.slice(-want), src: "ราคาจาก Exness MT5" };
}
const sysVol = (b, sec) => { const v = {}; b.forEach((x) => { const t = bucketStart(x.time, sec); v[t] = (v[t] || 0) + x.volume; }); return pfBucket(b, sec).map((x) => ({ ...x, volume: v[x.time] })); };
async function sysSpread(sym) {
  const c = pfJson(await pfFile(PF_REPO.TL, "data/exness/costs.json", { ttl: 6 * 3600e3 }).catch(() => null))?.symbols?.[sym], q = Pf.live?.q?.[sym];
  return c ? c.spread_p75 * c.point : q ? Math.max(0, q[1] - q[0]) : 0;
}
const SES_TH = { asia: "เช้าเอเชีย (โตเกียว 9–12 น.)", london_open: "ลอนดอนเปิด (7–10 น. ลอนดอน)", ny_open: "นิวยอร์กเปิด (9–12 น. นิวยอร์ก)", overlap: "ลอนดอนทับนิวยอร์ก (8–12 น. นิวยอร์ก)", us_close: "ก่อนตลาดสหรัฐฯ ปิด (14–16 น. นิวยอร์ก)", all: "" };
const SYS_COL = ["#f5a524", "#3b82f6", "#a855f7", "#06b6d4", "#ec4899", "#84cc16", "#f97316", "#94a3b8"];
function sysRules(p, spot) {                // the settings in plain words
  const sig = Object.entries(p.sig || {}).map(([k, v]) => `${k} ${v}`).join(" · ");
  return [["ค่าตั้งของอินดิเคเตอร์", sig || "ไม่มีค่าให้ตั้ง"], ["ฝั่ง", spot ? "ซื้ออย่างเดียว" : "ซื้อและขาย"], SES_TH[p.session] && ["เข้าได้เฉพาะช่วง", SES_TH[p.session] + " (แถบสีจางบนกราฟ)"],
    ["SL", `${fnum(p.sl, 1)} เท่าของ ATR (ความกว้างแท่งเฉลี่ย)`], ["TP", p.rr > 0 ? `${fnum(p.rr, 1)} เท่าของระยะ SL` : "ไม่ตั้ง"], p.trail > 0 && ["เลื่อน SL ตามกำไร", `ห่าง ${fnum(p.trail, 1)} เท่าของ ATR`],
    ["สัญญาณกลับทิศ", p.rev ? "ปิดไม้เดิม" : "ไม่สนใจ จนกว่าจะปิดไม้เดิม"]].filter(Boolean);
}
async function pfSystemChart(box, d, sel, alive) {
  const back = pfHref({ pf: d.k, tab: "systems" });
  box.innerHTML = `<div class="empty"><div class="spinner"></div></div>`; box.classList.add("sys1");
  const T = await pfTable(d.k).catch(() => null); if (!alive()) return;
  const x = T?.list.find((r) => r.sys[3] === sel.sys && r.sym === sel.sym && r.tf === sel.tf);
  if (!x) { box.innerHTML = pfNone("ไม่พบระบบนี้", `<a class="btn" href="${back}">กลับไปรายการระบบ</a>`); return; }
  const fund = x.sym === "FUND", kind = { P1: "short", P2: "long", P3: "short", P4: "long", P5: "spot" }[d.k], spot = kind === "spot", unit = spot ? "%" : "R";
  let markets = [x.sym];
  if (fund) { const el = pfJson(await pfFile(PF_REPO.FP, "report/eligibility.json", { ttl: 6 * 3600e3 }).catch(() => null)); markets = Object.keys(el?.[kind]?.[x.tf] || {}); if (!alive()) return; }
  const sym = markets.includes(sel.mk) ? sel.mk : markets[0], dg = pfDigits(sym), here = (o) => pfHref({ pf: d.k, tab: "systems", sys: sel.sys, sym: x.sym, tf: x.tf, mk: fund ? sym : "", ...o });
  document.title = `#${x.sys[0]} ${sym} ${x.tf} · TradingLab`;
  box.innerHTML = `<div class="ct sysh"><a class="btn sm" href="${back}" aria-label="กลับไปรายการระบบ">←<span> รายการ</span></a><b class="nm">#${x.sys[0]} ${esc(pfPlain(x.sys[1]))}</b>
      <span class="rt">${fund ? `<select id="syMk" aria-label="เลือกตลาด">${markets.map((m) => `<option ${m === sym ? "selected" : ""}>${m}</option>`).join("")}</select>` : `<b>${esc(sym)}</b>`}<span id="sySes"></span><span class="tfb">${x.tf}</span><q class="${x.st}">${PF_STATUS[x.st]}</q><button class="btn sm" id="syInfo">กติกาและผลสอบ</button></span></div>
    <div class="chart pfchart" id="syChart"><div class="empty"><div class="spinner"></div><p id="syMsg">กำลังโหลดราคา</p></div></div>
    <div id="syOut"></div>`;
  if (fund) $("#syMk").onchange = (e) => go(here({ mk: e.target.value }));
  const say = (t) => { const m = $("#syMsg"); if (m) m.textContent = t; };
  let out = null, meta = null, chart = null;
  const e1 = (v) => (v == null ? "–" : T.unit === "%" ? sgn(v * 100) + "%" : sgn(v) + "R");
  $("#syInfo").onclick = () => { if (Pf.sheet && Pf.sheetFor === sel.sys + x.sym + x.tf) Pf.sheet(); else pfSystemSheet(x, T, d, e1, null); const h = $(".syspop .sb"); if (h && out) h.insertAdjacentHTML("afterbegin", `<h4>กติกาของระบบ</h4>${out.isDefault ? '<p class="mu">รอบวิจัยล่าสุดไม่มีค่าตั้งที่ทำกำไร กราฟนี้จึงใช้ค่าแรกของระบบเป็นตัวอย่าง</p>' : ""}<dl>${sysRules(out.params, spot).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl><h4>คะแนนสอบ</h4>`); };
  const draw = async () => {
    const D = { k: "~sys", t: meta.now, trades: out.trades.map((t) => ({ sym, side: t.dir > 0 ? "BUY" : "SELL", t0: t.entry_time, t1: t.exit_time, open: t.entry, close: t.exit, net: t.r, reason: t.reason })),
      pos: out.open_trade ? [out.open_trade].map((o) => ({ sym, side: o.dir > 0 ? "BUY" : "SELL", open: o.entry, sl: o.sl, tp: o.tp || 0, t0: o.entry_time, dist: o.dist || Math.abs(o.entry - o.sl) })) : [] };
    const lastC = () => meta.bars[meta.bars.length - 1].close;
    const val = (p) => { const c = lastC(), g = (p.side === "BUY" ? 1 : -1) * (c - p.open); return { price: c, profit: spot ? (g / p.open) * 100 : p.dist ? g / p.dist : 0 }; };
    const L = Object.entries(out.lines), col = (i) => SYS_COL[i % SYS_COL.length], P = out.panes.slice(0, innerHeight < 700 ? 1 : 2), hp = P.length === 1 ? 0.24 : 0.19;
    const el = $("#syChart"); if (chart) { S.charts = S.charts.filter((c) => c !== chart.ch); chart.ch.remove(); }
    chart = await pfChart(el, D, sym, x.tf, 0, alive, { bars: meta.bars, unit, digits: dg, value: val, extent: (a, b, f) => L.forEach(([, v]) => { for (let i = a; i <= b && i < v.length; i += Math.max(1, (b - a) >> 5)) if (v[i] != null) f(v[i]); }) });
    if (!chart || !alive()) return;
    const { ch, cs } = chart, time = meta.bars.map((b) => shiftT(b.time)), pts = (v) => { const r = []; for (let i = 0; i < v.length; i++) r.push(v[i] == null ? { time: time[i] } : { time: time[i], value: v[i] }); return r; };
    const plain = { lineWidth: 1.5, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false };
    ch.priceScale("right").applyOptions({ scaleMargins: { top: 0.09, bottom: P.length ? hp * P.length + 0.03 : 0.04 } });
    L.forEach(([, v], i) => ch.addLineSeries({ ...plain, color: col(i), autoscaleInfoProvider: () => null }).setData(pts(v)));
    P.forEach((p, k) => {
      const top = 1 - hp * (P.length - k); let first = null;
      p.series.forEach(([, v], i) => { const s = /hist/i.test(p.series[i][0]) ? ch.addHistogramSeries({ priceScaleId: "p" + k, color: cssVar("--faint"), priceLineVisible: false, lastValueVisible: false }) : ch.addLineSeries({ ...plain, color: col(i + k * 3), priceScaleId: "p" + k }); s.setData(pts(v)); first ||= s; });
      p.levels.forEach((v) => first.createPriceLine({ price: v, color: cssVar("--faint"), lineWidth: 1, lineStyle: 2, axisLabelVisible: false }));
      ch.priceScale("p" + k).applyOptions({ scaleMargins: { top: top + 0.045, bottom: Math.max(0.005, 1 - top - hp + 0.01) } });
    });
    if (out.window) cs.attachPrimitive({ updateAllViews() {}, paneViews: () => [{ zOrder: () => "bottom", renderer: () => ({ draw: (t) => t.useMediaCoordinateSpace(({ context: c, mediaSize: { height: H } }) => {
      const ts = ch.timeScale(), r = ts.getVisibleLogicalRange(); if (!r) return; c.fillStyle = cssVar("--accent"); c.globalAlpha = 0.09;
      for (let i = Math.max(0, Math.floor(r.from)), a = null; i <= Math.min(out.window.length, Math.ceil(r.to) + 1); i++) { if (out.window[i]) a ??= i; else if (a !== null) { const w = ts.options().barSpacing, q = ts.logicalToCoordinate(a) - w / 2; c.fillRect(q, 0, w * (i - a), H); a = null; } }
      c.globalAlpha = 1; }) }) }] });
    const last = (v) => { for (let i = v.length - 1; i >= 0; i--) if (v[i] != null) return Math.abs(v[i]) >= 1000 ? fnum(v[i], 0) : Math.abs(v[i]) < 0.001 && v[i] ? v[i].toExponential(1) : String(+v[i].toPrecision(4)); return ""; };
    const key = (n, c) => `<span><i style="background:${c}"></i>${esc(n)}</span>`;
    el.insertAdjacentHTML("beforeend", `<div class="syk">${L.map(([n], i) => key(n, col(i))).join("") || (P.length ? "" : `<span class="mu">${meta.busy ? "" : sel.sys.startsWith("xs_") ? "ระบบนี้จัดอันดับความแรงเทียบกับตลาดอื่น จึงไม่มีเส้นบนกราฟ" : "ระบบนี้ดูรูปแบบแท่งเทียนกับเวลา จึงไม่มีเส้นอินดิเคเตอร์"}</span>`)}</div>`
      + P.map((p, k) => `<div class="syk pn" style="top:calc((100% - 28px) * ${(1 - hp * (P.length - k)).toFixed(3)})">${p.series.length === 1 ? key(p.name || p.series[0][0], col(k * 3)) : (p.name ? `<em>${esc(p.name)}</em>` : "") + p.series.map(([n], i) => key(n, /hist/i.test(n) ? "var(--faint)" : col(i + k * 3))).join("")}</div>
      <div class="syv" style="top:calc((100% - 28px) * ${(1 - hp * (P.length - k)).toFixed(3)});height:calc((100% - 28px) * ${hp})">${p.series.slice(0, 3).map(([, v], i) => `<span style="color:${col(i + k * 3)}">${last(v)}</span>`).join("")}</div>`).join(""));
    const wide = () => { const q = ch.priceScale("right").width(); if (q) el.style.setProperty("--ax", q + "px"); };
    requestAnimationFrame(() => requestAnimationFrame(wide)); ch.timeScale().subscribeVisibleLogicalRangeChange(wide);
    const z = out.trades[out.trades.length - 1], vr = ch.timeScale().getVisibleLogicalRange();      // nothing to see in the newest candles: open at the last trade
    if (sel.at) chart.show(sel.at); else if (!out.open_trade && z && vr && chart.idx(z.exit_time) < vr.from + 3) chart.show(z.entry_time);
    const tr = out.trades, w = tr.filter((t) => t.r > 0).length, sum = tr.reduce((a, t) => a + t.r, 0), o = D.pos[0], ov = o && val(o);
    $("#sySes").innerHTML = fund && out.params.sessions?.length > 1 ? `<select id="sySs" aria-label="เลือกช่วงเวลา">${out.params.sessions.map((v) => `<option value="${v}" ${v === out.params.session ? "selected" : ""}>${(SES_TH[v] || v).split(" (")[0]}</option>`).join("")}</select>` : "";
    if ($("#sySs")) $("#sySs").onchange = (e) => go(here({ ses: e.target.value }));
    const N = 200, row = (t, open) => `<tr data-at="${t.entry_time}" tabindex="0"><td>${open ? '<span class="live-dot">ถืออยู่</span>' : thDt(t.entry_time)}</td><td>${sideTh(t.dir > 0 ? "BUY" : "SELL")}</td><td class="r">${fnum(t.entry, dg)}</td><td class="r">${open ? "–" : fnum(t.exit, dg)}</td><td class="wd">${open ? "เข้า " + thDt(t.entry_time) : thDt(t.exit_time)}</td><td class="wd">${open ? `SL ${fnum(t.sl, dg)}${t.tp ? ` · TP ${fnum(t.tp, dg)}` : ""}` : pfReason(t.reason)}</td><td class="r"><b class="${ud(open ? ov.profit : t.r)}">${sgn(open ? ov.profit : t.r)}${unit}</b></td></tr>`;
    $("#syOut").innerHTML = `<div class="syt"><b>จุดทดสอบย้อนหลัง</b><span>${thDate(meta.bars[0].time)} ${bkk(meta.bars[0].time).getUTCFullYear()} – ${thDate(meta.bars[meta.bars.length - 1].time)} ${bkk(meta.bars[meta.bars.length - 1].time).getUTCFullYear()}</span><span>${fnum(tr.length, 0)} ไม้</span>${tr.length ? `<span>ชนะ ${fnum((w / tr.length) * 100, 0)}%</span><span>รวม <b class="${ud(sum)}">${sgn(sum, 1)}${unit}</b></span>` : ""}<span>${meta.busy ? "กำลังคำนวณอินดิเคเตอร์" : o ? "ตอนนี้ถือไม้อยู่" : "ตอนนี้ไม่ถือไม้"}</span></div>
      <div class="tw"><table><thead><tr><th>เข้า</th><th>ฝั่ง</th><th class="r">ราคาเข้า</th><th class="r">ราคาออก</th><th class="wd">ออก</th><th class="wd">ออกเพราะ</th><th class="r">ผล</th></tr></thead><tbody>${out.open_trade ? row(out.open_trade, true) : ""}${tr.slice(-N).reverse().map((t) => row(t)).join("")}</tbody></table>
      ${!tr.length && !o ? `<p class="nt">${meta.busy ? "" : "ช่วงราคาที่แสดง ระบบนี้ยังไม่มีจุดเข้า"}</p>` : `<p class="nt">แตะแถวไหน กราฟเลื่อนไปจุดนั้น · ${spot ? "% คือกำไรเทียบเงินที่ซื้อ หักค่าธรรมเนียมแล้ว" : "1R คือเงินที่ยอมเสียต่อไม้"}${tr.length > N ? ` · แสดง ${N} ไม้ล่าสุด` : ""} · ${meta.src}${out.volume ? " · ระบบนี้ใช้ปริมาณซื้อขาย ซึ่งกราฟนี้มีไม่ครบ จุดเข้าจึงอาจต่างจากที่สอบ" : ""}</p>`}</div>`;
    const jump = (e) => { const r = e.target.closest("[data-at]"); if (r) { $$("#syOut tr.sel").forEach((q) => q.classList.remove("sel")); r.classList.add("sel"); chart.show(+r.dataset.at); } };
    $("#syOut").onclick = jump; $("#syOut").onkeydown = (e) => { if (e.key === "Enter") jump(e); };
  };
  try {
    await Pf.loadLive().catch(() => null);
    const [B, spread] = await Promise.all([sysBars(sym, x.tf), sysSpread(sym)]); if (!alive()) return;
    meta = { ...B, now: Date.now() / 1000 };
    let par = x.r[14] != null ? T.params[x.r[14]] : null, ready = null;
    if (d.k === "TL") {                       // the site already holds the full-history trades of the main systems
      ready = await api(`/api/system?symbol=${sym}&tf=${x.tf}&strategy=${sel.sys}`).catch(() => null);
      if (ready?.missing) ready = null;
      if (ready) par = ready.params;
      else { const c = await api(`/api/research/candidates?symbol=${sym}`).catch(() => null); par = c?.find?.((q) => q.strategy === sel.sys && q.tf === x.tf)?.current_params || null; }
      if (!alive()) return;
      if (ready) {
        const at = new Map(ready.t.map((t, i) => [t, i]));
        out = { lines: Object.fromEntries(Object.entries(ready.lines).map(([k, v]) => [k, meta.bars.map((b) => v[at.get(b.time)] ?? null)])), panes: [], trades: ready.trades.filter((t) => t.entry_time >= meta.bars[0].time), open_trade: ready.open_trade, isDefault: ready.params_source === "default",
          params: { sig: Object.fromEntries(Object.entries(ready.params).filter(([k]) => !["sl_atr", "rr", "trail_atr", "exit_mode", "max_hold_h"].includes(k))), sl: ready.params.sl_atr, rr: ready.params.rr, trail: ready.params.trail_atr, rev: ready.params.exit_mode !== 1 } };
        meta.busy = !sel.sys.startsWith("xs_"); await draw(); if (!alive()) return;
        if (!meta.busy) return;
      }
    }
    say("กำลังเปิดตัวคำนวณ ครั้งแรกใช้เวลาราวครึ่งนาที ครั้งต่อไปเร็วขึ้น");
    const n = meta.bars.length, done = meta.bars[n - 1].time + TF_ALL[x.tf] <= meta.now ? n : n - 1, C = meta.bars.slice(0, done), c = (k) => C.map((b) => b[k]);
    const res = await SysRun.run({ book: d.k, sid: sel.sys, sym, tf: x.tf, params: par, session: sel.ses || null, digits: dg, spread, bars: { t: c("time"), open: c("open"), high: c("high"), low: c("low"), close: c("close"), volume: C[0].volume != null ? c("volume") : null } });
    if (!alive()) return;
    out = ready ? { ...res, trades: out.trades, open_trade: out.open_trade } : res;
    meta.busy = false; await draw();
  } catch (err) {
    if (!alive()) return;
    if (out) { meta.busy = false; await draw(); return; }
    $("#syChart").innerHTML = pfNone("ยังวาดกราฟของระบบนี้ไม่ได้", `${esc(err.message)}<br><button class="btn" id="syTry">ลองใหม่</button>`); $("#syTry").onclick = () => renderPf($("#view"));
  }
}
function pfSystemSheet(x, T, d, e, fw) {
  const r = x.r, G = T.gates, rows = [["ไม้ในช่วงสอบ", fnum(r[4], 0)], ["กำไรเฉลี่ยต่อไม้", e(r[5]), ud(r[5])], ["กำไรรวมในช่วงสอบ", T.unit === "%" ? "" : sgn(r[5] * r[4], 1) + "R", ud(r[5])], ["ชนะ", r[6] == null ? "–" : fnum(r[6] * 100, 1) + "%"], ["กำไร ÷ ขาดทุน", r[7] == null ? "–" : fnum(r[7], 2)],
    ["ข้อสอบปิดผนึก", r[10] ? `${e(r[9])} · ${r[10]} ไม้` : "ไม่มีไม้", ud(r[9])], ["หลังวันตัดข้อมูล", r[12] ? `${e(r[11])} · ${r[12]} ไม้` : "ยังไม่มีไม้", ud(r[11])], fw && ["เทรดจริงบนเดโม่", `${sgn(fw.net)} USD · ${fw.n} ไม้`, ud(fw.net)]].filter((z) => z && z[1]);
  pfSheet(`<div class="sh"><div><h3>#${x.sys[0]} ${esc(pfPlain(x.sys[1]))}</h3><small>${esc(x.sys[2] || "")} · ${x.sym === "FUND" ? "กองทุน" : esc(x.sym)} · ${x.tf}</small></div><q class="${x.st}">${PF_STATUS[x.st]}</q><button class="ibtn" data-x aria-label="ปิด">✕</button></div>
    <div class="sb"><dl>${rows.map(([k, v, c]) => `<dt>${k}</dt><dd class="${c || ""}">${v}</dd>`).join("")}</dl>
    <h4>ผลสอบทีละข้อ ${x.n == null ? "" : `<b>${x.n}/${G.length}</b>`}</h4>${x.st === "ACTIVE" && x.n < G.length ? '<p class="mu">ผ่านครบตั้งแต่รอบวิจัยก่อน จึงใช้ต่อได้จนจบรอบ แม้เกณฑ์กันโชคจะเข้มขึ้นภายหลัง</p>' : ""}${x.n == null ? '<p class="mu">ระบบนี้เทรดน้อยเกินไปในช่วงสอบ จึงไม่ได้ตรวจข้ออื่นต่อ</p>'
      : G.map((g, i) => { const ok = r[13] >> i & 1, t = GATE_TH[g.key] || [g.name, ""]; return `<div class="gt"><i class="o ${ok ? "up" : "dn"}"></i><span><b>${esc(t[0])}</b><small>${esc(t[1])}</small><small class="faint">เกณฑ์: ${esc(g.name)}</small></span><em class="${ok ? "up" : "dn"}">${ok ? "ผ่าน" : "ไม่ผ่าน"}</em></div>`; }).join("")}
    ${d.k === "TL" ? `<div class="row" style="margin-top:16px">${[["systems", "กติกาและเส้นกำไร"], ["lab", "ผลทดสอบทีละขั้น"]].map(([k, n]) => `<a class="btn" href="#/${k}?symbol=${x.sym}&tf=${x.tf}&strategy=${x.sys[3]}">${n}</a>`).join("")}</div>` : ""}</div>`);
}
async function pfWeekly(box, alive) {
  box.innerHTML = `<div class="empty"><div class="spinner"></div></div>`;
  const rows = parseCsv(await pfFile(PF_REPO.FP, "weekly_ai/ledger.csv").catch(() => null)); if (!alive()) return;
  const done = rows.filter((x) => x.hit !== "" && x.hit != null && x.call !== "FLAT"), hit = done.filter((x) => /^(1|true)/i.test(x.hit)).length;
  const C = { UP: ["ขึ้น", "up"], DOWN: ["ลง", "dn"], FLAT: ["ไม่เทรด", "mu"] };
  box.classList.add("wkp");
  box.innerHTML = (!rows.length ? pfNone("ยังไม่มีคำทำนาย") : `${pfStats([["คำทำนายทั้งหมด", rows.length], ["รู้ผลแล้ว", done.length], ["ทายถูก", done.length ? `${hit} จาก ${done.length}` : "รอผลสัปดาห์แรก"]])}
    <p class="nt">พอร์ตนี้ไม่มีระบบให้สอบ เพราะ AI ทำนายใหม่ทุกวันเสาร์ จึงให้คะแนนจากคำทำนายแต่ละสัปดาห์แทน</p>
    ${rows.slice().reverse().map((x) => { const c = C[x.call] || [x.call, ""]; return `<div class="tr wk"><span><b>${esc(x.symbol)}</b> <span class="${c[1]}">${c[0]}</span> มั่นใจ ${esc(x.confidence)}%<small>สัปดาห์ ${thDate(isoSec(x.week))}</small><small class="why">${esc(x.reason)}</small></span><span class="r">${x.result_pct ? `<b class="${ud(+x.result_pct)}">${sgn(+x.result_pct)}%</b><small>${x.call === "FLAT" ? "ไม่ได้เทรด" : /^(1|true)/i.test(x.hit) ? "ทายถูก" : "ทายผิด"}</small>` : "<small>รอผล</small>"}</span></div>`; }).join("")}`);
}

// ------------------------------------------------------------------ analysis (user, 25 Dec 2026): which market, timeframe, system … makes the most
// Two sources that are never mixed: closed demo trades (USD or % of the portfolio's own money) and the tested systems of one portfolio
// (average per trade in the exam period). It lives in this file because app/export.py lists the web files and a change there restarts the robot.
const FAM_TH = { "Trend following": "ตามเทรนด์", Momentum: "แรงส่งราคา", "Volatility breakout": "ทะลุกรอบผันผวน", Breakout: "ทะลุกรอบ", "Breakout / time": "ทะลุกรอบ / ตามเวลา", Pullback: "ย่อแล้วเข้า",
  "Mean reversion": "ราคากลับค่าเฉลี่ย", "Pullback + mean reversion": "ย่อแล้วเข้า / กลับค่าเฉลี่ย", "Session / liquidity": "ช่วงเวลาตลาด", Session: "ช่วงเวลาตลาด", "Price action": "รูปแบบแท่งเทียน", "Smart money / ICT": "รอยเท้ารายใหญ่ (ICT)" };
const TF_ORDER = ["M5", "M10", "M15", "H1", "H2", "H4", "D1", "W1"], WEEK_TH = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัส", "ศุกร์", "เสาร์"];
const RK_FEW = 30;              // fewer trades than this say little
const rkGroup = (sym) => { const g = S.symbols.find((x) => x.symbol === sym)?.group; return ASSET_GROUPS.find((a) => a.groups.includes(g))?.label || (/^(US30|US500|NAS100)$/.test(sym) ? "ดัชนีหุ้น" : sym === "NVDA" ? "หุ้นสหรัฐ" : "อื่น ๆ"); };
const rkTf = (tag) => (/^AI /.test(tag) ? "W1" : (String(tag).match(/-(M5|M10|M15|H1|H2|H4|D1)$/) || [])[1] || "ไม่ทราบ");
const tfName = (t) => (t === "W1" ? "รายสัปดาห์" : t);
const pfName = (k) => PFS.find((p) => p.k === k)?.n || k;

// what the trades / the tests can be grouped by: [key, name, question on the card]
const RK_DIM = { sym: "คู่เงิน / สินทรัพย์", tf: "ไทม์เฟรม", sys: "ระบบ", pf: "พอร์ต", grp: "กลุ่มตลาด", fam: "แนวระบบ", side: "ซื้อ / ขาย", day: "วันที่ปิด", exit: "ปิดด้วย" };
const RK_LIVE = ["sym", "tf", "sys", "pf", "grp", "fam", "side", "day", "exit"], RK_TEST = ["sym", "tf", "sys", "grp", "fam"];

const Rk = {
  st: { src: "live", pf: "", days: "", unit: "usd", dim: "sym", pick: null },
  // one row per closed trade: every key it can be grouped by, and its result in both units
  live() {
    const { pf, days } = Rk.st, from = days ? Math.floor((Date.now() / 1000 + BKK_OFFSET) / 86400 - days + 1) * 86400 - BKK_OFFSET : 0, out = [];
    PFS.forEach((p) => { const d = Pf.data[p.k]; if (!d || !d.ok || (pf && p.k !== pf)) return;
      const T = Pf.sys[p.k], info = T && (T.byNo ||= Object.fromEntries(T.systems.map((s) => [s[0], s])));
      d.trades.forEach((x) => { if (x.t1 < from) return;
        const no = (String(x.tag).match(/^(?:FP\d-|TL|IL)(\d+)-/) || [])[1], st = p.k === "TL" ? S.strategies.find((s) => String(s.no) === no) : null, row = info?.[no];
        const name = st?.name || row?.[1] || x.sys || "", fam = st?.family || row?.[2];
        out.push({ sym: x.sym, tf: rkTf(x.tag), sys: no ? `${p.k}|${no}` : `${p.k}|`, sysName: no ? `#${no} ${name ? pfPlain(name) : p.k === "TL" ? "(เลิกใช้แล้ว)" : ""}` : p.k === "P6" ? "AI ทำนายรายสัปดาห์" : "ไม่ทราบระบบ", pf: p.k, grp: rkGroup(x.sym),
          fam: FAM_TH[fam] || fam || (p.k === "P6" ? "AI ทำนาย" : "ไม่ทราบ"), side: x.side === "BUY" ? "ซื้อ" : "ขาย", day: WEEK_TH[bkk(x.t1).getUTCDay()], exit: pfReason(x.reason) || "ไม่ทราบ",
          t: x.t1, v: x.net, pct: d.start ? x.net / d.start * 100 : 0 }); }); });
    return out.sort((a, b) => a.t - b.t);
  },
  // one row per tested system x market x timeframe with trades in the exam period
  test() {
    const k = Rk.st.pf, T = Pf.sys[k]; if (!T) return [];
    return T.list.filter((x) => x.r[4] > 0 && x.r[5] != null).map((x) => ({ sym: x.sym === "FUND" ? "" : x.sym, tf: x.tf, sys: `${k}|${x.sys[0]}`, sysName: `#${x.sys[0]} ${pfPlain(x.sys[1])}`, pf: k,
      grp: x.sym === "FUND" ? "" : rkGroup(x.sym), fam: FAM_TH[x.sys[2]] || x.sys[2], n: x.r[4], e: x.r[5] * (T.unit === "%" ? 100 : 1), ok: x.st === "ACTIVE" || x.st === "TRIAL" }));
  },
  val: (x) => (Rk.st.unit === "pct" ? x.pct : x.v),
  // {key, name, v (what is ranked), n (trades) …}, best first
  sum(rows, dim) {
    const m = new Map(), live = Rk.st.src === "live";
    rows.forEach((x) => { const key = x[dim]; if (key === "") return; let g = m.get(key);
      if (!g) m.set(key, g = { key, name: dim === "sys" ? x.sysName : dim === "tf" ? tfName(key) : dim === "pf" ? pfName(key) : key, sub: dim === "sys" ? pfName(x.pf) : dim === "sym" ? SYM_TH[key] || "" : "", n: 0, tot: 0, win: 0, up: 0, dn: 0, big: 0, tests: 0, ok: 0, good: 0 });
      if (live) { const v = Rk.val(x); g.n++; g.tot += v; if (x.v > 0) { g.win++; g.up += v; } else g.dn -= v; g.big = Math.max(g.big, v); }
      else { g.n += x.n; g.tot += x.n * x.e; g.tests++; if (x.ok) g.ok++; if (x.e > 0) g.good++; } });
    const out = [...m.values()]; out.forEach((g) => { g.avg = g.n ? g.tot / g.n : 0; g.v = live ? g.tot : g.avg; g.few = g.n < (live ? RK_FEW : 100); });
    return out.sort((a, b) => (live ? 0 : a.few - b.few) || b.v - a.v);     // exams: groups with too few trades come last
  },
  unit: () => (Rk.st.src === "live" ? (Rk.st.unit === "pct" ? "%" : "") : Pf.sys[Rk.st.pf]?.unit === "%" ? "%" : "R"),
  f: (v) => sgn(v, Rk.st.src === "live" ? 2 : 3) + Rk.unit(),
};

const rkBar = (v, max) => `<span class="rb ${v < 0 ? "dn" : "up"}"><i style="--w:${(Math.min(1, Math.abs(v) / (max || 1)) * 50).toFixed(1)}%"></i></span>`;
function rkTable(L, live) {
  const max = Math.max(...L.map((g) => Math.abs(g.v)), 0);
  return `<table class="rk"><thead><tr><th>#</th><th>ชื่อ</th><th class="bar-h"></th><th class="r">${live ? "กำไรรวม" : "เฉลี่ยต่อไม้"}</th><th class="r">ไม้</th>${live ? '<th class="r w">ชนะ</th><th class="r w">กำไร ÷ ขาดทุน</th><th class="r w">เฉลี่ยต่อไม้</th>' : '<th class="r w">ผลสอบเป็นบวก</th><th class="r w">ผ่าน / ทดลอง</th>'}</tr></thead><tbody>
    ${L.map((g, i) => `<tr data-key="${esc(g.key)}" tabindex="0" class="${g.key === Rk.st.pick ? "sel" : ""}"><td class="mu">${i + 1}</td><td class="nm"><b>${esc(g.name)}</b>${g.sub ? ` <small class="mu">${esc(g.sub)}</small>` : ""}</td><td class="bar-h">${rkBar(g.v, max)}</td><td class="r ${ud(g.v)}"><b>${Rk.f(g.v)}</b></td><td class="r ${g.few ? "wn" : ""}" ${g.few ? 'title="ไม้ยังน้อย"' : ""}>${fnum(g.n, 0)}</td>
      ${live ? `<td class="r w">${fnum(g.win / g.n * 100, 0)}%</td><td class="r w">${g.dn ? fnum(g.up / g.dn, 2) : "–"}</td><td class="r w ${ud(g.avg)}">${Rk.f(g.avg)}</td>` : `<td class="r w">${fnum(g.good / g.tests * 100, 0)}% <small class="mu">จาก ${fnum(g.tests, 0)}</small></td><td class="r w">${g.ok || "–"}</td>`}</tr>`).join("")}</tbody></table>`;
}
// market x timeframe: one coloured cell per pair
function rkCross(rows) {
  const L = Rk.sum(rows, "sym"), tfs = TF_ORDER.filter((t) => rows.some((x) => x.tf === t)), cell = {};
  L.forEach((g) => { const own = rows.filter((x) => x.sym === g.key); cell[g.key] = Object.fromEntries(Rk.sum(own, "tf").map((c) => [c.key, c])); });
  const max = Math.max(...L.flatMap((g) => Object.values(cell[g.key]).map((c) => Math.abs(c.v))), 0) || 1;
  return `<table class="rk cx"><thead><tr><th>สินทรัพย์</th><th class="r">รวม</th>${tfs.map((t) => `<th>${tfName(t)}</th>`).join("")}</tr></thead><tbody>${L.map((g) => `<tr data-key="${esc(g.key)}" tabindex="0" class="${g.key === Rk.st.pick ? "sel" : ""}"><td><b>${esc(g.name)}</b></td><td class="r ${ud(g.v)}"><b>${Rk.f(g.v)}</b></td>
    ${tfs.map((t) => { const c = cell[g.key][t]; return c ? `<td class="c ${c.v < 0 ? "dn" : "up"}" style="--a:${(0.15 + 0.85 * Math.sqrt(Math.abs(c.v) / max)).toFixed(2)}"><b>${Rk.f(c.v)}</b><small>${fnum(c.n, 0)} ไม้</small></td>` : '<td class="c mu">·</td>'; }).join("")}</tr>`).join("")}</tbody></table>`;
}
// everything about one row of the ranking
function rkDetail(rows, dim, key) {
  const own = rows.filter((x) => x[dim] === key), live = Rk.st.src === "live", g = Rk.sum(own, dim)[0]; if (!g) return pfNone("ไม่มีข้อมูล");
  const dims = (live ? ["tf", "sym", "sys", "pf", "side"] : ["tf", "sym", "sys"]).filter((k) => k !== dim && !(k === "pf" && (Rk.st.pf || dim === "sys")));
  const tiles = live ? [["กำไรรวม", Rk.f(g.v), ud(g.v)], ["ไม้", fnum(g.n, 0)], ["ชนะ", fnum(g.win / g.n * 100, 0) + "%"], ["เฉลี่ยต่อไม้", Rk.f(g.avg), ud(g.avg)]]
    : [["เฉลี่ยต่อไม้", Rk.f(g.v), ud(g.v)], ["ไม้ที่สอบ", fnum(g.n, 0)], ["ชุดที่สอบ", fnum(g.tests, 0)], ["ผ่าน / ทดลอง", g.ok]];
  let a = 0; const E = live ? [0, ...own.map((x) => (a += Rk.val(x)))] : [];
  const lean = live && g.v > 0 && g.big > g.v / 2 && g.n > 1;     // one trade carries the result
  return `<h3>${esc(g.name)} <small>${esc(g.sub)}</small></h3><div class="kv">${tiles.map(([k, v, c]) => `<div><small>${k}</small><b class="${c || ""}">${v}</b></div>`).join("")}</div>
    ${E.length > 2 ? `<div class="rks">${pfSparkE(E, 300, 60)}</div>` : ""}
    ${g.few ? `<p class="nt warn">มีแค่ ${fnum(g.n, 0)} ไม้ ยังสรุปไม่ได้ว่าดีหรือแย่จริง</p>` : ""}${lean ? `<p class="nt warn">กำไรพึ่งไม้ใหญ่ไม้เดียว (${Rk.f(g.big)})</p>` : ""}
    ${dims.map((k) => { const L = Rk.sum(own, k), max = Math.max(...L.map((x) => Math.abs(x.v)), 0); if (!L.length) return "";
      const show = L.length > 6 ? [...L.slice(0, 3), ...L.slice(-3)] : L;
      return `<h4>แยกตาม${RK_DIM[k]}${L.length > 6 ? ` <small>ดีสุด 3 แย่สุด 3 จาก ${L.length}</small>` : ""}</h4>${show.map((x) => `<div class="rr"><span>${esc(x.name)}<small>${fnum(x.n, 0)} ไม้</small></span>${rkBar(x.v, max)}<b class="${ud(x.v)}">${Rk.f(x.v)}</b></div>`).join("")}`; }).join("")}`;
}

async function renderRank(view) {
  const token = ++Pf.seq, alive = () => token === Pf.seq && route() === "rank", st = Rk.st;
  if (!PFS.every((p) => Pf.data[p.k])) { Pf.allAt = Date.now(); await Pf.loadAll(); if (!alive()) return; renderStrip(); }
  const table = async (k) => { try { return await pfTable(k); } catch { return null; } };
  const load = async () => {      // the exam tables: the "tested" source itself; for the trades they give the systems' readable names and families
    if (st.src === "test") return table(st.pf);
    await Promise.all(["IL", "P1", "P2", "P3", "P4", "P5"].filter((k) => Pf.data[k]?.ok && Pf.data[k].trades.length).map(table));
  };
  let named = PFS.every((p) => !Pf.data[p.k]?.trades?.length || ["TL", "P6"].includes(p.k) || Pf.sys[p.k]);     // first picture at once, names a moment later
  const draw = async () => {
    const live = st.src === "live", dims = live ? RK_LIVE : RK_TEST;
    if (!live && (!st.pf || st.pf === "P6")) st.pf = "TL";
    if (st.dim !== "cross" && !dims.includes(st.dim)) st.dim = "sym";
    const box = $("#rkBody"); if (box) box.classList.add("busy");
    if (live && st.dim !== "fam" && !named) { named = true; load().then(() => { if (alive() && Rk.st.src === "live" && !$(".syspop")) draw(); }); } else await load();
    if (!alive()) return;
    const rows = live ? Rk.live() : Rk.test(), dim = st.dim === "cross" ? "sym" : st.dim, L = Rk.sum(rows, dim), locked = PFS.some((p) => Pf.data[p.k]?.locked);
    if (!L.some((g) => g.key === st.pick)) st.pick = L[0]?.key ?? null;
    const opt = (v, n, c) => `<option value="${v}" ${v === c ? "selected" : ""}>${n}</option>`;
    const card = (k, q) => { const A = Rk.sum(rows, k), B = A.filter((g) => !g.few), top = live ? A[0] : B[0] || A[0], low = live ? A[A.length - 1] : B[B.length - 1]; if (!top) return "";
      return `<button class="wn-c" data-go="${k}" data-key="${esc(top.key)}"><small>${q}</small><b>${esc(top.name)}</b><strong class="${ud(top.v)}">${Rk.f(top.v)}</strong><small>${fnum(top.n, 0)} ไม้${live ? ` · ชนะ ${fnum(top.win / top.n * 100, 0)}%` : ""}${top.few ? ' · <span class="wt">ไม้ยังน้อย</span>' : ""}</small>${low && low !== top ? `<small class="lo">แย่สุด ${esc(low.name)} <span class="${ud(low.v)}">${Rk.f(low.v)}</span></small>` : ""}</button>`; };
    const sum = rows.reduce((a, x) => a + (live ? Rk.val(x) : 0), 0);
    view.innerHTML = `<div class="pfp rank" id="pfp">
      <div class="fl"><span class="segs" id="rkSrc"><a href="javascript:void 0" data-v="live" class="${live ? "on" : ""}">เทรดจริง (เดโม่)</a><a href="javascript:void 0" data-v="test" class="${live ? "" : "on"}">ผลสอบย้อนหลัง</a></span>
        <select id="rkPf" aria-label="เลือกพอร์ต">${live ? opt("", "ทุกพอร์ต", st.pf) : ""}${PFS.filter((p) => live || p.k !== "P6").map((p) => opt(p.k, p.n, st.pf)).join("")}</select>
        ${live ? `<select id="rkDays" aria-label="เลือกช่วงเวลา">${opt("", "ตั้งแต่เริ่ม", String(st.days))}${opt("30", "30 วันล่าสุด", String(st.days))}${opt("7", "7 วันล่าสุด", String(st.days))}</select>
        <select id="rkUnit" aria-label="เลือกหน่วย">${opt("usd", "หน่วย USD", st.unit)}${opt("pct", "หน่วย % ของทุนพอร์ต", st.unit)}</select><span class="rt mu">ปิดแล้ว ${fnum(rows.length, 0)} ไม้ รวม <b class="${ud(sum)}">${Rk.f(sum)}</b></span>` : `<span class="rt mu">${fnum(rows.length, 0)} ชุดที่มีไม้ในช่วงสอบ</span>`}</div>
      ${!rows.length ? pfNone(!live ? (Pf.data[st.pf]?.locked ? "พอร์ตนี้ยังล็อกอยู่" : "ยังโหลดผลสอบไม่ได้") : "ช่วงนี้ไม่มีไม้ที่ปิด", !live ? "แตะพอร์ตที่แถบบนเพื่อใส่กุญแจ หรือกด โหลดใหม่" : "ลองเลือกช่วงเวลาหรือพอร์ตอื่น") : `
      <div class="wn3">${card("sym", live ? "สินทรัพย์ที่กำไรมากสุด" : "สินทรัพย์ที่ผลสอบดีสุด")}${card("tf", live ? "ไทม์เฟรมที่กำไรมากสุด" : "ไทม์เฟรมที่ผลสอบดีสุด")}${card("sys", live ? "ระบบที่กำไรมากสุด" : "ระบบที่ผลสอบดีสุด")}</div>
      <div class="fl dm"><span class="segs" id="rkDim">${dims.filter((k) => Rk.sum(rows, k).length && !(k === "pf" && st.pf)).map((k) => `<a href="javascript:void 0" data-v="${k}" class="${k === st.dim ? "on" : ""}">${RK_DIM[k]}</a>`).join("")}${rows.some((x) => x.sym) ? `<a href="javascript:void 0" data-v="cross" class="${st.dim === "cross" ? "on" : ""}">สินทรัพย์ × ไทม์เฟรม</a>` : ""}</span></div>
      <div class="h2c" id="rkBody"><section><div class="sc">${st.dim === "cross" ? rkCross(rows) : rkTable(L, live)}
        <p class="nt">${live ? `นับเฉพาะไม้ที่ปิดแล้ว ตัวเลขไม้สีเหลืองคือมีไม่ถึง ${RK_FEW} ไม้ อันดับยังเปลี่ยนได้ง่าย${!st.pf && st.unit === "usd" ? " · แต่ละพอร์ตใช้ทุนไม่เท่ากัน เลือกหน่วย % เพื่อเทียบอย่างยุติธรรม" : ""}` : "ผลสอบกับราคาในอดีตหลังหักต้นทุน อันดับ 1 จากการลองหลายร้อยแบบมีโชคปนอยู่เสมอ ไม่ใช่คำแนะนำให้เลือกใช้เฉพาะตัวนั้น · กลุ่มที่มีไม่ถึง 100 ไม้อยู่ท้ายตาราง"}${live && locked ? " · บางพอร์ตยังล็อกอยู่ จึงยังไม่ถูกนับ" : ""}</p></div></section>
      <section class="wide"><div class="sc" id="rkDet">${rkDetail(rows, dim, st.pick)}</div></section></div>`}</div>`;
    const set = (o) => { Object.assign(st, o); draw(); };
    $("#rkSrc").onclick = (e) => { const b = e.target.closest("[data-v]"); if (b) { e.preventDefault(); set({ src: b.dataset.v, pf: "", pick: null }); } };
    $("#rkPf").onchange = (e) => set({ pf: e.target.value, pick: null });
    if (live) { $("#rkDays").onchange = (e) => set({ days: +e.target.value || "" }); $("#rkUnit").onchange = (e) => set({ unit: e.target.value }); }
    if (!rows.length) return;
    $("#rkDim").onclick = (e) => { const b = e.target.closest("[data-v]"); if (b) { e.preventDefault(); const x = $("#rkDim").scrollLeft; Object.assign(st, { dim: b.dataset.v, pick: null }); draw().then(() => { if ($("#rkDim")) $("#rkDim").scrollLeft = x; }); } };
    $$(".wn-c", view).forEach((b) => b.onclick = () => set({ dim: b.dataset.go, pick: b.dataset.key }));
    const pick = (e) => { const r = e.target.closest("tr[data-key]"); if (!r) return;
      st.pick = r.dataset.key; $$("tr.sel", view).forEach((x) => x.classList.remove("sel")); r.classList.add("sel");
      const html = rkDetail(rows, dim, st.pick); $("#rkDet").innerHTML = html;
      if (!$("#rkDet").offsetWidth) pfSheet(`<div class="sh"><h3>${RK_DIM[dim]}</h3><button class="ibtn" data-x aria-label="ปิด">✕</button></div><div class="sb rksh">${html}</div>`); };
    $("#rkBody").onclick = pick; $("#rkBody").onkeydown = (e) => { if (e.key === "Enter") pick(e); };
  };
  view.innerHTML = '<div class="empty"><div class="spinner"></div></div>';
  await draw();
  clearInterval(Pf.timer);
  Pf.timer = setInterval(async () => { if (!alive()) return clearInterval(Pf.timer); if (document.hidden) return; const n = () => PFS.map((p) => Pf.data[p.k]?.trades.length).join(), was = n(); Pf.allAt = Date.now(); await Pf.loadAll(); if (alive()) { renderStrip(); if (n() !== was && !$(".syspop")) draw(); } }, 120000);
}
