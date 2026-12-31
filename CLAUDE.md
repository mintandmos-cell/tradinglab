# TradingLab — runbook for Claude

The user (Thai, trades manually in MetaTrader 5) asked Claude to keep the trading systems in this
project up to date for 20 Exness symbols (2 Nov 2026: EURUSD GBPUSD USDJPY GBPJPY AUDUSD USDCAD · XAUUSD XAGUSD USOIL ·
NAS100(USTEC) US500 DE30 JP225 · GOOGL MSFT AMZN META AAPL (NVDA replaced 24 Nov 2026) · BTCUSD ETHUSD — SOL/XRP/LTC are disabled on the user's Exness), using
walk-forward, robustness tests and Monte Carlo, long and short (exits: see below). Reply to the user in Thai.

## How it runs (no PC needed)
- GitHub repo (this folder) + **GitHub Actions** `.github/workflows/tradinglab.yml`:
  - every 10 minutes (cron 1,11,21… — GitHub delays a lone hourly cron by ~40 min): `python -m app.cloud scan` → free data (Yahoo / Binance mirror) → new signals + forward tracking → ntfy push → rebuild site → **GitHub Pages**.
  - Research is QUARTERLY (user's rule, 27 Oct 2026): cron 1 Jan/Apr/Jul/Oct 09:30 Bangkok; the Saturday cron only runs it if this
    quarter's research is missing (mode "due" in `plan`). "Run workflow" button (mode research) any time: job `plan` (prefetch prices → cache) → matrix job `part`
    (8 symbols × 3 TF, `python -m app.cloud part SYM TF`, offline `TL_OFFLINE=1`) → job `run` (`app.cloud merge` = gates/status + scan + site).
    Research has its own concurrency group so queued hourly scans never cancel it. Mode `test` = one ntfy test push.
  - push to `main` touching app/web/research/settings: rebuild the site only.
  - The bot commits `data/signals.json` and `data/research/**`. Secrets: `NTFY_TOPIC`, `TWELVE_DATA_KEY` (+ optional `TELEGRAM_*`), variable `ACCOUNT_BALANCE`.
- The local server (`start_server.bat`, port 8800) is optional: interactive Lab and MT5 broker data.
- Exits (user's rule, 26 Oct 2026): **only TP, SL or an opposite signal** (exit at the next bar's open and reverse, reason "Rev").
  No time limit and no Friday close — `research.exit_max_hold` / `exit_friday_close` stay false unless the user asks again
  (the code for both is kept: `engine.week_guard` / `friday_cutoff`). A reversal signal carries `reverse_of` and tells the user to close the old order.
- Sizing (user, 24 Nov 2026, replaces 23 Nov's 1 %): EVERY signal risks 0.5 % (`risk_per_trade_pct` = `portfolio_risk_pct` = 0.5), kept 0.25 %,
  max 1 % per asset, total ACTIVE heat 4 %, clusters 0.5-2 %; below the minimum lot the robot trades the min lot only when it risks
  <= `min_lot_ceiling_pct` (default 0.5, XAUUSD/XAGUSD H4 1.0, D1 2.0; XPTUSD/USOIL/UKOIL/JP225 D1 1.0 — `sizing.min_lot_ceiling`), else skips (alerts say which). OLD (23 Nov): EVERY signal risked 1% (`risk_per_trade_pct` = `portfolio_risk_pct` = 1.0),
  max 2% open risk per asset (`max_symbol_risk_pct`, also settings.autotrade), cluster caps doubled; user accepts ~16 % stress DD
  (MC: 1 % -> 1-y p95 DD ~9 %); TRIALs stay 0.1 %; guards 25/30 % unchanged; data/settings.json is in the robot's CODE_PATHS; target asked 100%/yr — told the user that needs ~1% risk and 60-80% historical DD. Of `account_balance` (5000 USD; cloud = variable
  `ACCOUNT_BALANCE`). Lots appear in the push, the signal cards and the chart labels; below 0.01 lot the push says what 0.01 would risk.
  The user's manual is the "คู่มือ" page (`renderGuide` / `manualChapters` in `web/app.js`) — keep it in sync with behaviour changes
  (chapters 6–8 explain the testing method step by step, ACTIVE/WATCH/OFF, references and limitations).
- UI rules from the user (27 Oct 2026 redesign): icon-only left rail (phone: pinned icon bar on top), page order
  กราฟ → ระบบเทรด → Strategy Lab | สัญญาณ → พอร์ต MT5 → เครื่องคำนวณ | ตั้งค่า → คู่มือ (2 Nov 2026 reorganisation: 3 nav groups
  `NAV_GROUPS`; พอร์ต MT5 = `renderPort`: robot account, open risk per asset class, positions, closes, symbol tiles); the app opens
  on the chart with the last symbol / TF / system. Every symbol list is grouped by asset class in one order (`ASSET_GROUPS`,
  `SYM_ORDER`, `sortSyms`, `symGroups`: FX · metals/oil · indices · US stocks · crypto) — rail, tiles, calculator, Lab select.
  Systems catalogue has family filter chips. lightweight-charts is vendored (`web/vendor/`, unpkg fallback).
  Chart, Systems and Lab are "workspaces" (no page scroll): title + tabs on top, main view in the middle, right rail
  (H1/H4/D1 → system number picker → symbol abbreviations grouped FX · CMD · IDX · STK · CRY), details strip at the bottom.
  Chart: latest candle centred, tabs chart / latest trades. Systems: equity curve / system details (indicators, params, rules
  from `app/strategy_docs.py`) / catalogue. Lab: step-by-step results of one system, default = the symbol's best; the
  "re-run research now" button lives only here. Page must not pinch-zoom on iPad (only charts zoom).
  Back button (Android, user's rule): closes the open popup (`Back` in web/app.js); pages never add history entries (`go()` replaces),
  so with nothing open, back leaves the app.
  ⚡ quick pick at the top of the rail = ACTIVE → WATCH candidates (any strategy/TF) sorted by status then t (`research.picks`, static `picks.json`).
- Live prices (display only, never used for signals): forming candle updated every 1 s — BTC/ETH from the Binance WebSocket, FX/gold/indices
  from Finnhub (user pastes a free key in Settings; OANDA symbols). Device prefs (theme, home page, candle colours, bars, live, key) live in
  browser localStorage `tl.prefs` with a backup code. Cross-device sync (user's request): `data/sync.json` = those prefs + personal
  settings ENCRYPTED (AES-GCM, PBKDF2-SHA256 600k, passphrase given to the user in chat 27 Oct 2026; repo is public, never commit
  keys in plain text). Browser `Sync` object reads it via the GitHub API and writes it back with a GitHub token kept inside the blob.
  The chart tail is replaced by real recent H1 candles from the live feed's family (Binance klines for BTC/ETH; Twelve Data with the
  user's optional free key for FX/gold) — `recentBars` / `aggregate` in `web/app.js`. H4/D1 are cut on the BROKER clock everywhere
  (`data.resample` via `utc_to_server`, JS `bucketStart`), like MT5: H4 = 00/04/08… server time (Exness = GMT+0, a day = UTC day).
- Auto-trader on the PC (user's requests 28 Oct 2026; DEMO 10,000 USD, maybe real later): `app/autotrader.py` + `autotrade.bat` drive MT5
  from outside through the MetaTrader5 package (no EA). ONE SIGNAL, THREE PLACES: each UTC hour + 5 s it `ghsync.pull`s latest.json +
  signals.json from GitHub, runs the cloud's own `scanner.scan_once` on MT5 candles (same ids, same alert text pushed at once), then
  `ghsync.publish`es the new signals to GitHub (contents API, token = local.json `github_token` or the PC's git credential) -> site
  rebuild (push path data/signals.json) and the cloud scan finds the id and does not alert again; the cloud commit step unions
  signals.json by id (`tools/merge_signals.py`: for one id the PC's copy wins — its SL/TP are what MT5 holds; the cloud scan
  first fetches origin/main's pc_status + signals (`cloud._sync_remote`), and `ghsync.publish` replaces a cloud copy with the PC's). New ACTIVE signals are executed: market order, visible SL (signal's sl_dist), TP rr x
  SL, comment `TL{no}-{TF}`, magic 5600000, stop-and-reverse, retry 10 min. It ALSO trades
  every fresh ACTIVE signal the cloud alerted (polls GitHub every 2 min, `follow_alerts`: outcome open, not capped, before
  up to 4 candles after the signal bar; once per id via state `done`) - the cloud's feed can show a borderline signal the MT5 candles don't. Risk = signal risk x `risk_scale` (1.0) on the MT5
  balance; below min lot -> min lot (`min_lot_always` "*"); signals the alert marks `capped` are skipped (`follow_cap`). Anti-wipeout
  guard only (user dropped 6 %/3 %): total DD 25 % pause / 30 % close-all, daily 0 = off. Refuses REAL accounts unless `allow_live`.
  While its heartbeat (data/autotrade_state.json) is fresh the local server's scanner loop stays quiet. Scanner skips `force_off`
  systems at once. PRIORITY (28 Oct 2026, user: never miss entries / phone, MT5, web must agree): the PC is the authority -
  after each hourly scan it writes the heartbeat data/pc_status.json to GitHub (`ghsync.put_status`, [skip ci]); the cloud scan
  skips new signals for candles the PC already scanned (`scanner.pc_covered`, PC seen < 2 h). Signals carry `origin` pc|cloud
  (shown in the push). Missed candles: `scan_once` also emits a `late` catch-up when the backtest's open trade came from a
  signal 1-2 bars back. The robot follows open signals up to 4 candles after the signal bar but never chases: skip if price ran
  > `max_chase_r` (0.5 R) in favour or within 0.1 R of SL. The static web reads signals.json + pc_status.json live from the GitHub
  API (`ghLive`), falling back to the Pages copy; the Signals page shows PC online/offline. GitHub cron really fires every
  ~45-50 min, not 10. REMOTE UPDATES: between candles (min 20-50, nothing pending) it exits with code 3 when origin/main has new
  code under app/ tools/ requirements.txt; autotrade.bat loops (pull + restart) - so pushing a fix to main updates the PC. Keep the
  bat itself stable (cmd reads a running .bat by offset). LIVE MT5 CLOCK: bars from the running terminal are converted with the
  server offset measured from the newest tick (`data.mt5_utc_offset`; Exness = UTC+0, unlike the NY-close history files that
  `settings.mt5_server_time` describes) and MT5 bars are never merged with an old cache. Chart: an open alerted signal's levels
  win over the chart's own backtest position (`openPosition`). SAME LEVELS EVERYWHERE (user, 28 Oct 2026): the robot places the
  alert's exact SL/TP prices (`alert_levels`, lots sized on the real distance); forward tracking (`scanner._track`) uses the
  alerted SL/TP too. The robot publishes its MT5 positions + recent closes (with signal_id, reason SL/TP) in pc_status.json
  whenever they change (`watch_positions`, closes pushed to ntfy); the Signals page shows them (robot KPI, table, card banner).
  The card button 'ฉันเปิดเอง' is only a manual-account log. AUDIT 28 Oct 2026: `sync_exits` closes a robot position whose signal
  the PC's tracking exited by 'Rev'; a capped reverse still closes the old position; a failed hourly scan is retried (last_hour
  only advances on success); scans report `checked` + `errors` (incl. stale H1 data) in pc_status / cloud_state and the web
  warns; data/cloud_state.json is committed by the bot so the static site knows the cloud's last scan; the web caches GitHub
  API reads 3 min (60 req/h limit). PC folder: D:\Backtest\TradingLab (bridge root D:\Backtest).
  Never help hide automation from a prop firm (The5ers needs written approval for automated trading).
- NEW WEB APP (user, 25 Dec 2026, design 5 "พอร์ตอยู่บน"; replaces the icon rail, the `all` route and the old page order above):
  `web/port.js` + `web/port.css` = strip of 8 portfolios (TL IL P1-P6, sparkline each, always visible) + route `#/p?pf=&tab=&sym=&tf=`
  with 4 tabs (orders + live chart with entries / exits · calendar history · equity · tested systems with one dot per gate).
  The 4 tabs are ONE icon bar in the shell (`#ptabs`, `renderTabs`): left rail on iPad / computer, row under the strip on a phone;
  user, 25 Dec: tabs never move between pages - never put them back inside a page. M15 button is off until the robot's candles exist.
  NAVIGATION (user, 25 Dec 2026, later): every page sits in the ONE left rail (`renderTabs`): ภาพรวม (route `home`, all portfolios) · วิเคราะห์ (route `rank`, 25 Dec: ranking by market / TF / system … in `Rk` of port.js; closed trades and exam results never mixed; every grouping must sum to the closed-trade total) · the 4 tabs ·
  signals / health / calc · guide / settings / reload; phone = 5 icons + "เพิ่มเติม" (`openMore`). No menu button elsewhere. chart / systems / lab are
  reached only from a TL system's popup (`pfSystemSheet`), back with `#tbBack`. Long pages are split with `subTabs`, never stacked.
  FIT TO SCREEN (user): nothing scrolls the document; order / history / equity / overview fill the screen, only long lists scroll inside. Check 1180x820,
  820x1180, 1133x744, 390x844, 1536x864 after every layout change. `dropClosed`: free-feed bars while Exness is closed are never drawn ("ตลาดปิด").
  Money rule (user, 25 Dec 2026): money put in + total = balance, on every page (`Pf.total`, `Pf.gap` = booked but not in the trade record).
  DATA: `app/webfeed.py` (robot, every 60 s) force-moves the side branch `pc-live` (live.json quotes + positions, m15.json) and
  writes data/pc_trades.csv on main (rebuilt 25 Dec 2026 from the git history of pc_status.json until the robot writes its own); `app/web_table.py` -> site data/web_systems.json. IL / FP: status, trades and
  report/web/*_systems.json of the PRIVATE repos, read in the browser with the user's token - never copy them to this public repo.
  Test: `python -m tests.check_webfeed`.
- SYSTEM CHART (user, 31 Dec 2026): a tap on a row of tab "ระบบ" opens that system on its market / TF (`#/p?pf=&tab=systems&sys=&sym=&tf=`, `pfSystemChart`)
  with its indicators and its BACKTEST entries / exits (past + running); the normal chart (tab 1) shows only REAL MT5 trades - never mix them. Too many
  systems to prepare, so `web/sysrun.js` (Pyodide module worker) + `web/sysrun.py` run the repos' own strategy code in the browser; IL / FP code and params
  are read with the user's token and stay there. `Trace` records the indicator calls. IL / FP params = `params` + row field 14 of report/web/*_systems.json.
  M5 candles: `.github/workflows/bars-m5.yml` -> side branch `bars-m5` (Yahoo / Binance moved onto the Exness level, display only, never for signals).
  A new file a strategy needs must be added to `SYS_FILES` in port.js.
- Settings: `data/settings.json` = shared research config (committed). `data/local.json` = balance, ntfy topic, PIN, MT5 path (git-ignored). Never commit secrets.

- ALL PORTFOLIOS PAGE (user, 13 Dec 2026): route `all` ("ทุกพอร์ต", nav group 2) = TL (pc_status) + IntradayLab + FourPort P1–P5.
  IL/FP repos are private: the page reads report/forward/{IL,P1..P5}_status.json and *_trades.csv (IL: report/forward_trades.csv)
  with a read-only fine-grained token the user pastes on that page (`local.priv_token`, synced encrypted, never committed).
  The IL and FP robots publish their status when positions change and nightly. PC MOVE (13 Dec 2026): TL + IL robots now run
  on the "mint" PC (TL at D:\Backtest\TradingLab, IL at C:\Users\panot\IntradayLab, FourPort at D:\FourPort); mint-tru retired
  (settings `pc_move`; the robot with local `pc_main` keeps running).

## Real-trading upgrades (user: "do everything", 2 Nov 2026)
- COSTS: `data/exness/costs.json` (PC task `cost_stats` -> `autotrader.broker_costs`: 75th pct of the H1 bars' spread over ~3 y,
  swap_long/short + swap_mode + triple day) -> `config.broker_costs` merges into `symbol_spec` (spread, swap in price/night).
  `engine.rollover_weights` / `swap_r`: swap charged per rollover (21:00 UTC; crypto daily, others Mon-Fri with the triple day),
  only charges, credits ignored; trades carry `swap_r` (included in `r` and `cost_r`). Random benchmark pays it too.
- TRAILING: param `trail_atr` (0 = off); trend families also try every no-TP combo with `TRAIL_ATR` 3.0 (grids up to 32).
  The stop follows the best price of COMPLETED bars only (backtest `simulate(trail=)`, tracking `scanner._track` -> `stop_now`,
  robot `trail_positions` moves the MT5 SL after each hourly scan; only tightens). Exit reason "Trail".
- 500 SYSTEMS (user, 3 Nov 2026): `app/strategies_mr.py` = 391 pullback / mean-reversion systems #127-#517 (24 triggers x 17
  market filters minus 5 pairs that failed tests/check_strategies, `DROPPED`; ids `mr_{trigger}_{filter}`, families Pullback /
  Mean reversion, grid 8 = 1 signal param x SL 1.5/2.5 x TP 1.0/1.5). `python -m tests.check_strategies mr_` checks one family.
  Research matrix: 20 symbols x 3 TF x 4 chunks = 240 jobs. latest.json keeps SLIM candidates (`research.slim`); full records in
  `data/research/cands/{SYM}.json.gz` (`research.candidates`, Lab page via /api/research/candidates = site data/research/{SYM}.json).
  Full site payload build covers the 109 core systems + MR systems that are not OFF.
- TESTING UPGRADES (user, 3 Nov 2026): `research.swap_mode` "free" (MT5 deals showed the Pro account books NO swap;
  `config.symbol_spec` zeroes swaps) | "charged"; robot `swap_watch` checks booked swaps daily (push + pc_status swap_watch).
  Entry cost = spread of the entry bar's UTC hour (`engine.cost_by_bar`, PC export `spread_by_hour_p75`). Gates use the
  t of MONTHLY OOS R (`research.monthly_t`, `t_of`, settings t_basis) on the OOS BEFORE the sealed holdout (`split_oos`,
  `oos_sel`; `holdout_months` 12 = 9th gate "holdout expectancy >= 0", < 3 trades = cannot judge). MC = block bootstrap
  (`run_mc(method="block")`, ~1 month of trades per block).
- SWAP AUTO + COMPARISON (user, 3 Nov 2026): `config.swap_mode()` = env TL_SWAP_MODE > flag file data/exness/swap_charged.json
  (the robot's daily `swap_watch` pushes it via `ghsync.put_file` the first day MT5 books a swap; the push re-runs research,
  workflow plan checks commits for that file name — never put that file name in a commit message) > settings. Comparison run:
  Run workflow -> research, variant = swap -> parts with TL_SWAP_MODE=charged -> `app.cloud compare` (`app/compare.py`) judges
  them in a temp research folder and writes only data/research/compare/swap_charged.json; Lab step 8 shows free vs swap.
  Run it AFTER the live run (it compares against latest.json at merge time; re-judge with mode merge + from_run + variant swap).
- YEARLY RESEARCH (user, 9 Nov 2026 — replaces the quarterly rule): research + live parameter set once a year, cut-off
  1 Jan 00:00 UTC (`research.period_months` 12, `research_cutoff`), live set locked 12 months (`walkforward` lock,
  `merge_symbol` until = next 1 Jan) — same rhythm as the 12-month OOS folds. Switch-over: `research.cutoff_floor`
  2026-10-01 keeps the Oct 2026 run as the cut-off until 1 Jan 2027. Workflow cron 1 Jan 09:30 BKK + Saturday "due"
  check (this year's run missing); settings research.schedule "yearly". "Quarter" fields in latest.json (`quarter`) now hold
  the yearly cut-off / until. Wherever this file still says quarterly / quarter, read "research period (1 year)".
- FORWARD PROMOTION (user, 9 Nov 2026, rule fixed before results): `app/promotion.py` — a TRIAL becomes ACTIVE (normal risk,
  push, source "forward") when its forward record with the SAME params has >= 30 closed trades over >= 3 months, expectancy
  >= 0.05 R and trade t >= Sidak for every trial ever registered (`data/research/trial_registry.json`, filled at each merge,
  + trial keys in signals.json); stays while t >= need - 1 and exp > 0; kill switch / force_off still apply. Stateless,
  recomputed in `scanner.scan_once`; site `promotion.json`, Signals page table (`promoHtml`). settings `promotion`.
- SWAP PER SYMBOL (9 Nov 2026): Exness books swap on US stocks (AAPL since 5 Nov) but not on FX / metals / crypto / DE30.
  data/exness/swap_charged.json = {symbols, groups}; `config.swap_mode(settings, sym)` charges only those (a charged stock =
  the Stocks group). Robot `swap_watch` adds new symbols daily and commits with "[research]" in the message, which makes the
  workflow run the research (push events carry no file list for API commits, so the file-name check never fired).
  Never write "[research]" in a commit message unless a research run is wanted.
- 30 MARKETS (user, 9 Nov 2026, for the trend PORTFOLIO test): + NZDUSD USDCHF EURJPY AUDJPY EURGBP EURAUD · XPTUSD XCUUSD
  (Yahoo HG=F x `yahoo_mult` 2204.62 lb->t) · UKOIL XNGUSD. Clusters eur_cross / industrial / natgas. Research matrix =
  30 symbols x 8 strategy chunks, every TF in one job (`app.cloud part SYM ALL k/8`). Free tail is NOT glued when its price
  scale differs > 5 % (`with_history`). Non-USD quotes are sized with the PC's tick values (costs.json) or the USD pair
  (`sizing.value_per_price_unit`; web uses symbols.json `usd_per_unit`). History of new symbols comes from a PC task
  (export_history + cost_stats) issued only after the PC has restarted on the new code.
- NEW IDEAS + BOOK + HEALTH (user, 9 Nov 2026): `app/strategies_xs.py` #518 xs_mom (vol-adjusted momentum ranked vs the
  other markets, peers via `data.get_bars`, own symbol from `df.attrs["symbol"]` set in get_bars), #519 xs_mom_group,
  #520 ens_trend (5 classic rules vote). `app/book.py` simulates the live book and live+all-trials together on OOS trades
  with caps + the -25/-30 % guard after every research merge -> data/research/book.json (พอร์ต MT5 page `bookHtml`).
  `app/health.py` runs after every cloud scan -> data/research/health.json (+ push for new problems, 12 h re-push;
  พอร์ต MT5 banner `healthHtml`).
- AUDIT 10 Nov 2026 (user: check everything): (1) `data.jumpy_until` / `gap_ratio_by_year` — Exness FX history before 2009
  (XPTUSD before 2020) opens bars away from the previous close (gap ratio 5-20 % of the bar range vs 1-3 % normal) and paid
  mean-reversion systems a fake edge (NZDUSD: 9 "ACTIVE" MR systems, +0.5 R/trade 2002-2007, ~0 after); `_seed_exness` now
  starts after the last jumpy year (max(4 %, 1.8 x median of the newest 5 years)); NZDUSD is in `force_off` until the re-run
  is reviewed — remove it then. (2) swap scales with price (`swap_ref_price`, `engine.swap_r(entry=)`). (3) hour-of-day
  systems (`clock_sensitive`: session_breakout, ny_open_breakout) are tested only from `config.clock_ok_from` (history is 1 h
  off UTC in part of each year before 2020). (4) `tools/check_history` hole detector had a unit bug (never fired) — fixed.
  (5) xs peer cache refreshes with new bars. (6) cloud/web sizing uses the broker's minimum lot (costs.json volume_min ->
  symbols.json `min_lot`). (7) `.github/workflows/ticker.yml`: self-chaining hourly dispatch of the scan at hh:03 UTC (GitHub
  cron fired 4 times in 32 h); a dispatched scan shares the `tradinglab` concurrency group. (8) research merge streams per
  symbol and refuses incomplete / cancelled parts. Pages deploy sometimes fails when two runs deploy at once (harmless).
- LIBRARY V2 (user, 11 Nov 2026): 700 systems = 7 families x 100 (Trend following, Momentum, Volatility breakout, Pullback,
  Mean reversion, Session / liquidity, Price action). `app/strategies_v2.py` = 390 trigger x filter systems #521-#910 for the
  five small families (pre-registered order, `DROPPED` = 9 that failed tests/check_strategies, replaced by the next combo);
  Pullback / MR cut to 100 each by `tools/select_library.py` (signal-timing diversity only, never returns) ->
  `app/library_v2.py` KEEP; the 193 cut ones go to `RETIRED` and stay in the trial ledger (luck gate unchanged — user agreed
  not to reset it). EXIT MODES inside every system's grid (`strategies.grid`, param `exit_mode`): 1 = SL + TP (opposite
  signals ignored while in a trade), 2 = SL + opposite signal (stop-and-reverse, no TP), 3 = trailing SL (`TRAIL_GRID` 2 / 3
  ATR) + opposite signal; 0 = old rule for params chosen before v2. `engine.uses_reverse` decides the Rev exit everywhere
  (engine, random benchmark, scanner tracking). Signals are cached per signal-param set (`run(sig_cache=)`). Promotion
  field counts only trials trading since `promotion.since` 2026-11-11. Pre-registration: data/research/library_v2.md.
- 41 MARKETS + SESSION H1 (user, 11 Nov 2026 evening, "do now what was planned for 1 Jan"): + AUDNZD AUDCAD EURCHF GBPCHF
  CHFJPY NZDJPY · UK100 FR40 HK50 AUS200 · XALUSD (clusters jpy_cross / eur_cross / aud_cross / world_equity / industrial;
  HKD sized at the 7.8 peg). Research matrix 41 symbols x 6 chunks = 246 jobs. Session / liquidity systems carry
  `tfs = ("H1",)` (research_part skips other TFs, `expected_candidates` counts 1900 per symbol). The user accepted: gold's
  minimum lot risking ~0.8 % on the demo, and old positions of systems no longer live running out on their own rules.
- OUTAGE ALERT (user, 13 Nov 2026): FAST = the robot moves the side branch `pc-heartbeat` every 5 min (`ghsync.beat`, a
  parentless commit, main untouched); `ticker.yml` reads its commit date every 5 min while it waits and pushes "🔌" once when
  the silence passes 15 min (power cut / internet lost / PC down); the robot itself pushes "✅ back online" with its first
  beat after a gap > 15 min (state `last_beat`). SLOW = `health.py` pc_offline (heartbeat older than 70 min) repeats it with
  the open positions, every 6 h. Cloud tracking uses broker candles only
  while the PC is online (`scanner._broker_only`, 12 Nov: a free-feed candle closed a USOIL signal at a TP Exness never hit).
- SAME CANDLES EVERYWHERE (user, 4 Nov 2026: chart vs MT5 did not match): settings `mt5_server_time` = "utc" (Exness MT5 is
  GMT+0) -> H4 = 00/04/08 UTC, D1 = UTC day, Sunday-evening FX bars kept (`data.market_hours`, JS `marketOpen`); old
  data/history files keep `history_server_time` "ny_close". The PC pushes the last 1500 closed MT5 H1 bars of every symbol after
  each hourly scan in ONE commit (`autotrader.publish_bars` -> `ghsync.put_files`, git data API) to data/exness/recent/{SYM}_H1.csv;
  `data._seed_exness` appends them (cloud scan, charts, tracking use Exness bars); the web chart reads them from raw GitHub
  (`exnessBars`/`recentBars`), free feeds only after the last Exness bar, shifted by the measured basis; live ticks shifted too.
  `history_source` = "exness@YYYY-MM/<clock>".
- DATA QUALITY (3 Nov 2026): `tools/check_history.py` -> data/research/data_quality.json (holes, snap-back spikes, flat, bad
  bars per year). `data._seed_exness` starts after the last thin month (<= 120 bars) and after the last 7-day hole
  (BTCUSD 2014-2017 was sparse -> starts Feb 2018); `history_source` = "exness@YYYY-MM" so a new start re-judges.
- Lab step 8: long/short split (`research.sides_split`) + buy-and-hold over the OOS span (`research.buy_hold`) + swap compare.
  Robustness noise test 30 sims (`research.noise_sims`). SLIPPAGE: cloud scan copies the PC's fills into
  data/research/fills_log.json (`fills.collect`); with >= 50 fills and >= 10 for a symbol, `config.symbol_spec` uses the p75
  real slippage (never below half the estimate); พอร์ต MT5 page shows it.
- WFA WINDOWS PER TF (user, 3 Nov 2026, later the same day — replaces the expanding default): settings research.wfa =
  H1 rolling IS 24 m / OOS 12 m, H4 and D1 rolling IS 36 m / OOS 12 m; folds counted BACKWARDS from the cut-off (the last fold
  ends at the start of the current quarter); live set re-picked each quarterly run (lock 3 months, hysteresis). Robustness
  variants per TF: IS +12 m, IS -12 m, OOS 6 m, expanding. Short histories (stocks / indices since 2019) leave few D1 OOS trades.
- WFA (user, 3 Nov 2026, fixed before results): in-sample = all history before each quarter (`is_mode` expanding, >= 24 m);
  pick on a plateau (`plateau_weight` 0.5: own IS t + mean t of grid neighbours, `walkforward.neighbours`); keep last quarter's
  set unless another scores >= `switch_margin` 0.5 better. Robustness WF variants: expanding 36/3, 24/6, rolling 12/3, 24/3.
- TEST LEDGER (user, 2 Nov 2026): `data/research/trial_ledger.json` = every SYM|strategy|TF ever tested (>= 10 OOS trades),
  never delete entries; `research.ghost_tests` adds ledger tests missing from today's candidates (deleted / retired systems) to
  the luck-gate count, `record_tests` runs at every merge. Portfolio count = every strategy x TF ever tested.
- LUCK GATE: `research.effective_tests` = Li & Ji eigenvalue count of independent tests from weekly OOS R correlations
  (settings research.effective_trials); n = M_eff x (raw incl. retired) / usable. Same for the portfolio test (monthly R).
- TRIALS: `trial_systems` per symbol = WATCH candidates failing ONLY the luck gate (max 2, H4/D1 first), status "TRIAL",
  risk `trials.risk_pct` 0.1, no push, robot trades them on DEMO accounts only (`trade_trials`, `_tradable`).
- RISK: `cluster_risk_pct` caps open ACTIVE risk per group of markets that move together (`scanner.CLUSTERS`, capped + note).
  Kill switch: `scanner.kill_switch` -> `data/research/auto_off.json` when a live system's forward DD > `kill_dd_mult` (2) x its
  OOS max_dd_r (>= 5 closed trades this quarter); skipped like force_off, push sent once.
- EXECUTION: robot records each fill (`fills` in pc_status: slippage points vs quote, drift in R vs the signal entry, delay);
  พอร์ต MT5 page shows them, cluster risk and auto-stopped systems. Lab step 7 shows losing-streak stats (`streakHtml`).

- AUDIT 24 Nov 2026 (user: "do items 1-9, then research both systems at once, don't wait for 1 Jan"; pre-registered in
  data/research/audit_2026-11-24.md BEFORE the run): (1) `research.holdout_uses` / data/research/holdout_ledger.json counts
  every merge that looked at a cut-off's sealed holdout (9 looks at the 1 Oct 2026 one before the ledger); new gate
  "fresh" = live params on the bars after the cut-off (`fresh_check`, computed in research_part for exp > 0 candidates):
  first look -> < 5 trades passes; from the 2nd look it needs >= `fresh_min_trades` 5 and exp >= 0; failing only luck and/or
  fresh-for-lack-of-trades = TRIAL (`trial_eligible`). Gates now carry `key` (only_mt_failed uses keys). (2) US stocks =
  5 largest US companies on 31 Mar 2019 that Exness offers: MSFT AAPL AMZN GOOGL META (NVDA out; GOOGL history via a PC
  task after the robot restarted). (3) gate "excess" = OOS exp - random benchmark mean (same long/short mix) >=
  `min_excess_r` 0.05. (4) data/news/us_high_impact.csv (NFP/CPI/FOMC 2018-2027, BLS + Fed, UTC): long system only shows
  `news_split` (Lab step 8), no blocking. (7) `kept_risk_pct` 0.5 for carried-over systems (merge_symbol + scanner).
  (8) `max_total_risk_pct` 5 = all open ACTIVE alerts (scanner capped, book.simulate); robot `max_total_risk_pct` 10 /
  `trial_total_risk_pct` 4 on its own positions. (9) robot logs `spread_pts` at each order; `fills.calibration`
  spread_ratio vs the tested spread of that UTC hour -> `spread_mult` (>= 10 fills/symbol, >= 50 total, > 1 only) scales
  spec spread in `symbol_spec`. Keep the news calendar filled (BLS/Fed schedules) — the intraday robot warns 45 days ahead.

- AUDIT 25 Dec 2026 (user: check all code before the 1 Jan round; data/research/audit_2026-12-25.md): in-sample picks count only
  trades CLOSED before the window ends (`walkforward.pick`); `data.extend_history` (every cloud scan) keeps the Exness bars
  between the export and the PC's 1500-bar file in data/exness/bridge/{SYM}_H1.csv.gz (health check `history_gap`);
  `autotrader._positions` raises `NoAnswer` when MT5 returns None - never treat None as "no positions".

## Layout
- `app/data.py` — MT5 (broker-exact, when the terminal is running) else Yahoo (FX/futures proxies) / Binance.
  With the repo secret `TWELVE_DATA_KEY` (user's request 27 Oct 2026) the newest FX/gold H1 bars come from Twelve Data spot
  (`data.with_twelve`, fetched at most once per hour per symbol, cache in data/cache, falls back to Yahoo); `data.price_source` labels it. H1 cached in `data/cache`, H4/D1 resampled.
  Long history: `data/history/{SYM}_H1.csv.gz` (from `export_mt5_history.bat` on the PC; Dukascopy blocks GitHub runners — `tools/fetch_history.js`
  / workflow History kept for manual retry) is joined with Yahoo bars by `with_history` (ratio-scaled at the overlap). A push touching
  `data/history/` makes the cloud run the full research. MT5 bar times are broker server time ("NY close" = New York + 7 h); `server_to_utc`
  (`settings.mt5_server_time`) converts them to UTC everywhere (seed files and live MT5), so FX weeks open Sunday 21/22 UTC.
- `app/strategies.py` — strategy library (signal at bar close, enter next open; shared ATR SL / R:R TP / max-hold exits);
  `app/strategies_trend.py` adds 69 trend systems (#58-#126) -> 109 active, of which 100 trend / breakout / momentum.
- Method name (user asked for one, 2 Nov 2026): **QWG — Quarterly Walk-Forward Gauntlet** (WF OOS by quarter -> random-entry
  benchmark -> 8 robustness tests -> Monte Carlo -> Šidák multiple-testing gate).
- Exness data (user's rule 2 Nov 2026: backtest on the broker's own prices): the PC robot runs jobs from `data/pc_tasks.json`
  (one step per 2-min poll: symbol list -> data/exness/symbols.json, H1 history -> data/history_exness/{SYM}_H1.csv.gz in UTC,
  report data/exness/task_report.json). `data._seed` prefers these files over data/history; free feeds only extend the tail.
- `app/engine.py` — backtest in R; `app/walkforward.py` — rolling WF + random-entry benchmark; `app/robustness.py` — 8 stress tests; `app/montecarlo.py`.
- `app/research.py` — every strategy × TF × symbol goes through **every** step (WF OOS, random benchmark, 8 robustness tests, MC) via
  `research_part` → `merge`. QUARTER RULES (user, 27 Oct 2026): every candidate is cut at the same research cut-off = start of the
  current quarter on the broker clock (`research_cutoff`, `data.period_start`); WF OOS folds are calendar quarters; live params = best
  in the 12 months before the cut-off, traded unchanged for the quarter. EVERY ACTIVE candidate is traded (`systems` list per symbol,
  several per symbol/TF allowed, MT5 account is Hedging). A mid-quarter re-run (new strategies, button) uses the same cut-off; systems
  already ACTIVE this quarter are kept (`kept`) ONLY when the multiple-testing gate is the one gate they now fail AND the price
  history is the same (`history_source` exness|mt5|free; user, 2 Nov 2026 — the old rule kept systems failing 6/8 gates after the
  switch to Exness prices). Same rule for portfolio systems (`portfolio.history`). `tools/rejudge.py` re-judges latest.json
  from its stored candidates without re-running tests; new ones must pass.
  Early stop only via `force_off` ("SYM" or "SYM:strategy:TF", Monday forward check). Open risk of all systems of one symbol is capped at
  `max_symbol_risk_pct` (0.75%): extra signals are recorded with `capped` (no push). Push title/comment carry the system tag `TL{no}-{TF}`. Summaries →
  `data/research/latest.json` (+ `history/`); heavy per-candidate data (`oos_eq`, folds) → `data/research/oos/{SYM}_{TF}.json.gz` (`research.heavy`). Status ACTIVE / WATCH / OFF via gates in `data/settings.json → research.gates` (incl. `min_robust_score`, and `multiple_testing`: OOS t must also beat the Šidák-adjusted threshold for the number of candidates compared — the best of ~20 OOS results is picked, so luck must be priced in). Robustness noise test = 10 sims.
- `app/scanner.py` — signals on closed bars, forward tracking with the same rules, ntfy/Telegram push.
- `app/charts.py` (`system_payload`: any strategy on any chart, view-only — chart page picker + equity curve; static build writes `site/data/sys/{SYM}_{TF}_{strategy}.json`), `app/export.py` (static site → `site/`), `app/cloud.py` (Actions entry), `app/server.py` + `web/` (same front-end; `window.TL_STATIC` switches it to static JSON).

## Monday session ("อัปเดตระบบ", "เก็บข้อมูลวิเคราะห์แล้วปรับระบบ", …) — finish within the day
1. `git pull --rebase` (gets the bot's signals + Saturday research). If `data/signals.json` conflicts, take the remote version.
2. Research is quarterly; only re-run mid-quarter if the user asks or the library changed (same cut-off, so results only add systems). Cloud: dispatch the workflow with mode research (~1–2 h). Locally
   `.venv\Scripts\python -W ignore -m app.research` runs all parts in sequence (many hours with 50 strategies).
   Skip if `generated` in `data/research/latest.json` is after this quarter's cut-off and the user did not ask.
3. Read `data/research/latest.json` (incl. `robustness`), the newest `data/research/history/` files, and forward results in `data/signals.json`
   (`outcome`, `outcome_r`, `system_status`, `user_status`).
4. For every ACTIVE system (each entry of `systems`) compare forward-test R with its research OOS: after ≥ 20 forward trades, if forward
   expectancy is below the Monte Carlo 5th-percentile expectancy (`mc_1y.confidence` of that candidate), add "SYM:strategy:TF" to
   `force_off` in `data/settings.json` and say why.
5. Prepend a dated section to `data/research/ai_notes.md` (Thai, short): changes vs `previous` (status/strategy/TF/params/risk/robustness),
   forward-test health, concrete next steps. Shown on the "ระบบเทรด" page.
6. Commit (`data/research`, `data/settings.json`, any code) and `git push` → Actions rebuilds the site; the hourly scanner uses the new systems.
7. Report to the user in a few lines; do not claim profitability the data does not show.

## Improving the strategy library — rules
- Library: 40 active strategies (Oct 2026: 4 → 10 → 20 → 50; then 17 losers retired to `RETIRED` and 7 research-backed added, #51–57).
  System numbers are STABLE (`STRATEGIES[id]["no"]`, used in MT5 comments) — never renumber. Retired candidates stay counted in
  the Šidák gate (`research.n_retired_candidates`). Trend / breakout / momentum families also try rr = 0 (no TP: exit by SL or
  opposite signal; user's choice 27 Oct 2026) — grids up to 24 combos for those.
- Portfolio test (user's choice 27 Oct 2026): `research.portfolio_research` pools each strategy × TF across all symbols (monthly R,
  gates: ≥36 months, monthly t ≥ Šidák for all candidates ever, ≥60% symbols positive, pooled MC PF@95% ≥ 1, median random pct ≥ 75,
  mean robustness ≥ 50). ACTIVE portfolio systems are appended to every symbol's `systems` with `source: "portfolio"`.
  They risk `portfolio_risk_pct` (0.10%, user's choice 27 Oct 2026) per trade instead of 0.25%.
  The multiple-testing gate then asks OOS t ≥ ~3.4. More strategies make passing harder, not easier — say so when the user asks for more.
  `python -m tests.check_strategies` must pass for every strategy (no look-ahead: future price changes never alter past signals;
  random-walk mean R ≈ 0; every grid combo runs). Volume-based indicators are avoided (Yahoo FX volume is empty).
- New strategy = economic rationale first (written in `rationale`), ≤ 3 signal params, grid ≤ 16 combos (24 with the no-TP option). Every addition raises the trial count; mention it.
- Judge only on walk-forward OOS + random benchmark + robustness + MC of OOS trades. Never tune on OOS results, never re-run folds until something passes.
- Never lower `research.gates` or change exit rules on your own to manufacture signals.
- Keep costs realistic (spread + slippage + commission per symbol in `app/config.py` / `symbol_overrides`).
- After code changes: `python -m app.research XAUUSD`, `python -m app.export`, and check the pages (local server and `site/` via a static server).
- Nothing here is investment advice; the user executes trades themself.
- PC AWAY (user, 25 Dec 2026): `away` {from, to} in data/settings.json (and config.json of FourPort / IntradayLab) = the PC is
  switched off by plan: robots open nothing new in the span, health `pc_offline` is info only. 29 Dec 2026 - 4 Jan 2027: the
  TradingLab round stays on the cloud on 1 Jan; IntradayLab + FourPort run theirs on Sat 9 Jan 2027 (first Saturday the PC is on).
