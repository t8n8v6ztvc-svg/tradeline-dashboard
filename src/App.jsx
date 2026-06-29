import React, { useState, useEffect, useMemo } from "react";
import {
  LayoutDashboard,
  BookOpen,
  BarChart3,
  Radio,
  Newspaper,
  Settings,
  Sun,
  Moon,
  TrendingUp,
  TrendingDown,
  Search,
  Bell,
  ChevronRight,
  Plus,
  X,
  ChevronDown,
  Calendar,
  ChevronLeft,
} from "lucide-react";

/* ---------------------------------------------------------
   THEME TOKENS
--------------------------------------------------------- */
const themes = {
  dark: {
    canvas: "#0B0F17",
    panel: "#131A26",
    elevated: "#1C2433",
    border: "#232C3D",
    text: "#E8EDF5",
    textMuted: "#7C8AA0",
    textFaint: "#4A5468",
    accent: "#4D8FFF",
    accentSoft: "rgba(77,143,255,0.12)",
    bull: "#3DD68C",
    bullSoft: "rgba(61,214,140,0.12)",
    bear: "#F2475C",
    bearSoft: "rgba(242,71,92,0.12)",
    warn: "#F2B84B",
  },
  light: {
    canvas: "#F7F8FA",
    panel: "#FFFFFF",
    elevated: "#EEF1F5",
    border: "#E1E5EB",
    text: "#1A2030",
    textMuted: "#697586",
    textFaint: "#9AA3B0",
    accent: "#2E6FE0",
    accentSoft: "rgba(46,111,224,0.08)",
    bull: "#1FA968",
    bullSoft: "rgba(31,169,104,0.10)",
    bear: "#D8334A",
    bearSoft: "rgba(216,51,74,0.08)",
    warn: "#B8821F",
  },
};

const fontStack = {
  display: "'Inter', -apple-system, sans-serif",
  data: "'JetBrains Mono', 'SF Mono', monospace",
};

/* ---------------------------------------------------------
   ASSET-CLASS CALCULATION LOGIC
   Each asset class has genuinely different P&L math.
   These are the only functions that should ever compute P&L.
--------------------------------------------------------- */

// Standard futures contract specs (point value = $ gained/lost per 1.00 move per contract)
const FUTURES_SPECS = {
  ES: { name: "E-mini S&P 500", pointValue: 50, tickSize: 0.25 },
  NQ: { name: "E-mini Nasdaq-100", pointValue: 20, tickSize: 0.25 },
  YM: { name: "E-mini Dow", pointValue: 5, tickSize: 1 },
  CL: { name: "Crude Oil", pointValue: 1000, tickSize: 0.01 },
  GC: { name: "Gold", pointValue: 100, tickSize: 0.1 },
  ZB: { name: "30-Yr T-Bond", pointValue: 1000, tickSize: 0.03125 },
};

function calcStockPnl({ side, entry, exit, shares }) {
  if (exit == null) return null;
  const dir = side === "Long" ? 1 : -1;
  return (exit - entry) * shares * dir;
}

function calcOptionsPnl({ side, entryPremium, exitPremium, contracts }) {
  // Side here refers to opening action: "Long" = bought to open (debit),
  // "Short" = sold to open (credit). P&L is on premium, not underlying.
  if (exitPremium == null) return null;
  const dir = side === "Long" ? 1 : -1;
  return (exitPremium - entryPremium) * contracts * 100 * dir;
}

function calcFuturesPnl({ side, entry, exit, contracts, symbol }) {
  if (exit == null) return null;
  const spec = FUTURES_SPECS[symbol] || { pointValue: 1 };
  const dir = side === "Long" ? 1 : -1;
  return (exit - entry) * spec.pointValue * contracts * dir;
}

function calcPnl(trade) {
  if (trade.assetType === "stock") return calcStockPnl(trade);
  if (trade.assetType === "option") return calcOptionsPnl(trade);
  if (trade.assetType === "futures") return calcFuturesPnl(trade);
  return null;
}

function calcRR({ entry, stop, target, side }) {
  if (!entry || !stop || !target) return null;
  const risk = Math.abs(entry - stop);
  const reward = Math.abs(target - entry);
  if (risk === 0) return null;
  return reward / risk;
}

/* ---------------------------------------------------------
   MOCK DATA
--------------------------------------------------------- */
const watchlist = [
  { symbol: "AMD", price: 533.10, change: 4.02, assetType: "stock" },
  { symbol: "COIN", price: 167.18, change: 1.37, assetType: "stock" },
  { symbol: "NVDA", price: 142.85, change: -0.64, assetType: "stock" },
  { symbol: "SPY", price: 612.40, change: 0.21, assetType: "stock" },
  { symbol: "ES", price: 6142.25, change: 0.18, assetType: "futures" },
];

/* ---------------------------------------------------------
   LIVE MARKET DATA LAYER
   Single place that knows how to fetch a real quote. Everything
   else in the app calls fetchQuote() / useLiveQuotes() and never
   talks to the backend URL or response shape directly — so
   swapping the backend or provider later only means changing the
   internals of this one section, not every component that shows
   a price.

   Stocks only for now (what the backend actually serves live).
   Options/futures stay on simulated numbers until a data source
   for those is wired up — useLiveQuotes() below only fetches for
   symbols whose assetType is "stock".
--------------------------------------------------------- */
const BACKEND_URL = "https://tradeline-backend-production.up.railway.app";

async function fetchQuote(symbol) {
  const res = await fetch(`${BACKEND_URL}/api/quote/${encodeURIComponent(symbol)}`);
  if (!res.ok) throw new Error(`Quote fetch failed for ${symbol}: ${res.status}`);
  return res.json(); // { symbol, price, high, low, open, previousClose, changePct, timestamp, cached }
}

// Polls the backend for live quotes on a fixed list of stock symbols.
// Returns { quotes, loading, error } where quotes is keyed by symbol.
function useLiveQuotes(symbols, { pollMs = 30000 } = {}) {
  const [quotes, setQuotes] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;

    async function loadAll() {
      try {
        const results = await Promise.all(
          symbols.map(async (sym) => {
            try {
              const data = await fetchQuote(sym);
              return [sym, data];
            } catch (e) {
              // One bad symbol shouldn't take down the whole watchlist —
              // surface it as a per-symbol null instead of failing everything.
              return [sym, null];
            }
          })
        );
        if (cancelled) return;
        setQuotes(Object.fromEntries(results));
        setError(null);
      } catch (e) {
        if (!cancelled) setError(e.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadAll();
    const interval = setInterval(loadAll, pollMs);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbols.join(","), pollMs]);

  return { quotes, loading, error };
}

// Full journal dataset across all three asset classes — P&L is always derived, never hardcoded
const journalTradesRaw = [
  {
    id: 1, assetType: "stock", symbol: "AMD", side: "Long",
    entry: 510.20, exit: 533.10, shares: 50,
    stop: 495.00, target: 555.00,
    entryDate: "2026-06-20", exitDate: "2026-06-24",
    setup: "EMA Reclaim", notes: "Held through pullback to 21EMA, scaled out at T1.",
  },
  {
    id: 2, assetType: "stock", symbol: "TSLA", side: "Short",
    entry: 248.10, exit: 241.55, shares: 30,
    stop: 254.00, target: 235.00,
    entryDate: "2026-06-21", exitDate: "2026-06-23",
    setup: "Failed Breakout", notes: "Rejected at R1 pivot, clean short.",
  },
  {
    id: 3, assetType: "stock", symbol: "COIN", side: "Long",
    entry: 171.40, exit: 167.18, shares: 40,
    stop: 165.00, target: 185.00,
    entryDate: "2026-06-19", exitDate: "2026-06-22",
    setup: "MACD Cross", notes: "Stopped near breakeven, momentum faded faster than expected.",
  },
  {
    id: 4, assetType: "stock", symbol: "NVDA", side: "Long",
    entry: 138.90, exit: 142.85, shares: 80,
    stop: 134.00, target: 148.00,
    entryDate: "2026-06-17", exitDate: "2026-06-20",
    setup: "EMA Reclaim", notes: null,
  },
  {
    id: 5, assetType: "option", symbol: "AAPL", side: "Long",
    optionType: "Call", strike: 200, expiry: "2026-07-17",
    entryPremium: 4.20, exitPremium: 6.80, contracts: 5,
    entryIV: 28.4, exitIV: 24.1, delta: 0.52, theta: -0.08,
    entryDate: "2026-06-15", exitDate: "2026-06-23",
    setup: "Earnings Run-up", notes: "IV crushed slightly but delta gain outweighed it.",
  },
  {
    id: 6, assetType: "option", symbol: "SPY", side: "Short",
    optionType: "Put", strike: 595, expiry: "2026-07-03",
    entryPremium: 3.10, exitPremium: 1.85, contracts: 8,
    entryIV: 16.2, exitIV: 13.9, delta: -0.31, theta: 0.06,
    entryDate: "2026-06-18", exitDate: "2026-06-24",
    setup: "Premium Selling", notes: "Sold into IV spike, theta decay worked in our favor.",
  },
  {
    id: 7, assetType: "option", symbol: "TSLA", side: "Long",
    optionType: "Put", strike: 240, expiry: "2026-06-26",
    entryPremium: 5.60, exitPremium: 3.95, contracts: 3,
    entryIV: 41.0, exitIV: 38.2, delta: -0.44, theta: -0.21,
    entryDate: "2026-06-22", exitDate: "2026-06-24",
    setup: "Failed Breakout", notes: "Theta decay ate into the directional win near expiry.",
  },
  {
    id: 8, assetType: "futures", symbol: "ES", side: "Long",
    entry: 6118.50, exit: 6142.25, contracts: 2,
    stop: 6100.00, target: 6160.00,
    entryDate: "2026-06-24", exitDate: "2026-06-25",
    setup: "Session Range Break", notes: "Broke overnight high, rode to target.",
  },
  {
    id: 9, assetType: "futures", symbol: "CL", side: "Short",
    entry: 71.40, exit: 72.15, contracts: 1,
    stop: 72.50, target: 69.00,
    entryDate: "2026-06-23", exitDate: "2026-06-24",
    setup: "Pivot Rejection", notes: "Stopped out on inventory data surprise.",
  },
  {
    id: 10, assetType: "futures", symbol: "GC", side: "Long",
    entry: 2384.20, exit: 2401.80, contracts: 1,
    stop: 2370.00, target: 2410.00,
    entryDate: "2026-06-19", exitDate: "2026-06-21",
    setup: "Session Range Break", notes: null,
  },
];

const journalTrades = journalTradesRaw.map((tr) => ({ ...tr, pnl: calcPnl(tr) }));

const alertPreview = [
  { symbol: "AMD", side: "BUY", score: 87, confidence: "VERY HIGH", price: 533.10 },
  { symbol: "COIN", side: "SELL", score: 28, confidence: "HIGH", price: 167.18 },
];

const equityCurve = [98000, 98400, 98250, 99100, 99800, 99500, 100200, 100850, 101040];

/* ---------------------------------------------------------
   PRIMITIVES
--------------------------------------------------------- */
function StatCard({ t, label, value, sub, trend }) {
  const trendColor = trend === "up" ? t.bull : trend === "down" ? t.bear : t.textMuted;
  return (
    <div
      style={{
        background: t.panel,
        border: `1px solid ${t.border}`,
        borderRadius: 10,
        padding: "16px 18px",
        flex: 1,
        minWidth: 0,
      }}
    >
      <div style={{ fontSize: 12, color: t.textMuted, fontFamily: fontStack.display, marginBottom: 8, letterSpacing: 0.2 }}>
        {label}
      </div>
      <div style={{ fontSize: 24, color: t.text, fontFamily: fontStack.data, fontWeight: 600, lineHeight: 1 }}>
        {value}
      </div>
      {sub && (
        <div style={{ fontSize: 12, color: trendColor, fontFamily: fontStack.data, marginTop: 6, display: "flex", alignItems: "center", gap: 4 }}>
          {trend === "up" && <TrendingUp size={12} />}
          {trend === "down" && <TrendingDown size={12} />}
          {sub}
        </div>
      )}
    </div>
  );
}

function Panel({ t, title, action, children, style }) {
  return (
    <div
      style={{
        background: t.panel,
        border: `1px solid ${t.border}`,
        borderRadius: 10,
        overflow: "hidden",
        ...style,
      }}
    >
      {title && (
        <div
          style={{
            padding: "14px 18px",
            borderBottom: `1px solid ${t.border}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 600, color: t.text, fontFamily: fontStack.display }}>{title}</div>
          {action}
        </div>
      )}
      <div style={{ padding: 18 }}>{children}</div>
    </div>
  );
}

// Defined once at module scope (not inside a form component) so React sees
// the same component identity across renders. Defining a component inside
// another component's function body recreates it on every render, which
// makes React unmount/remount its children — for an input, that means
// losing focus and cursor position on every keystroke.
function Field({ t, label, children }) {
  return (
    <div>
      <label
        style={{
          fontSize: 11,
          color: t.textMuted,
          fontFamily: fontStack.display,
          marginBottom: 4,
          display: "block",
          textTransform: "uppercase",
          letterSpacing: 0.3,
        }}
      >
        {label}
      </label>
      {children}
    </div>
  );
}

function MiniEquityChart({ t, data }) {
  const w = 100,
    h = 100;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * w;
    const y = h - ((v - min) / range) * h;
    return `${x},${y}`;
  });
  const linePath = `M${pts.join(" L")}`;
  const areaPath = `${linePath} L${w},${h} L0,${h} Z`;
  const up = data[data.length - 1] >= data[0];
  const color = up ? t.bull : t.bear;
  const gradId = "eqGrad" + (up ? "Up" : "Down");

  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ width: "100%", height: 160, display: "block" }}>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.35" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path d={linePath} fill="none" stroke={color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function SideTag({ t, side }) {
  const isBuy = side === "BUY" || side === "Long";
  const color = isBuy ? t.bull : t.bear;
  const bg = isBuy ? t.bullSoft : t.bearSoft;
  return (
    <span
      style={{
        color,
        background: bg,
        fontFamily: fontStack.data,
        fontSize: 11,
        fontWeight: 700,
        padding: "3px 8px",
        borderRadius: 5,
        letterSpacing: 0.3,
      }}
    >
      {side.toUpperCase()}
    </span>
  );
}

/* ---------------------------------------------------------
   NAV
--------------------------------------------------------- */
const navItems = [
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { key: "journal", label: "Trade Journal", icon: BookOpen },
  { key: "calendar", label: "Calendar", icon: Calendar },
  { key: "stats", label: "Stats", icon: BarChart3 },
  { key: "alerts", label: "Alerts / Scanner", icon: Radio },
  { key: "news", label: "News", icon: Newspaper },
  { key: "settings", label: "Watchlist / Settings", icon: Settings },
];

function Sidebar({ t, active, setActive, themeMode, setThemeMode }) {
  return (
    <div
      style={{
        width: 232,
        flexShrink: 0,
        background: t.panel,
        borderRight: `1px solid ${t.border}`,
        display: "flex",
        flexDirection: "column",
        height: "100vh",
      }}
    >
      <div style={{ padding: "20px 18px", display: "flex", alignItems: "center", gap: 10 }}>
        <div
          style={{
            width: 28,
            height: 28,
            borderRadius: 7,
            background: t.accent,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: fontStack.data,
            fontWeight: 700,
            color: "#fff",
            fontSize: 14,
          }}
        >
          T
        </div>
        <div style={{ fontFamily: fontStack.display, fontWeight: 700, fontSize: 15, color: t.text, letterSpacing: -0.2 }}>
          Tradeline
        </div>
      </div>

      <div style={{ flex: 1, padding: "8px 10px", display: "flex", flexDirection: "column", gap: 2 }}>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.key;
          return (
            <button
              key={item.key}
              onClick={() => setActive(item.key)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                padding: "9px 12px",
                borderRadius: 7,
                border: "none",
                background: isActive ? t.accentSoft : "transparent",
                color: isActive ? t.accent : t.textMuted,
                fontFamily: fontStack.display,
                fontSize: 13.5,
                fontWeight: isActive ? 600 : 500,
                cursor: "pointer",
                textAlign: "left",
                width: "100%",
                transition: "background 0.15s, color 0.15s",
              }}
            >
              <Icon size={16} strokeWidth={2} />
              {item.label}
            </button>
          );
        })}
      </div>

      <div style={{ padding: 14, borderTop: `1px solid ${t.border}` }}>
        <button
          onClick={() => setThemeMode(themeMode === "dark" ? "light" : "dark")}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            width: "100%",
            padding: "9px 12px",
            borderRadius: 7,
            border: `1px solid ${t.border}`,
            background: t.elevated,
            color: t.textMuted,
            fontFamily: fontStack.display,
            fontSize: 12.5,
            fontWeight: 500,
            cursor: "pointer",
          }}
        >
          {themeMode === "dark" ? <Sun size={14} /> : <Moon size={14} />}
          {themeMode === "dark" ? "Light mode" : "Dark mode"}
        </button>
      </div>
    </div>
  );
}

function TopBar({ t, title }) {
  return (
    <div
      style={{
        height: 60,
        borderBottom: `1px solid ${t.border}`,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 24px",
        flexShrink: 0,
      }}
    >
      <div style={{ fontFamily: fontStack.display, fontWeight: 700, fontSize: 18, color: t.text }}>{title}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            fontFamily: fontStack.data,
            fontSize: 11.5,
            color: t.bull,
          }}
        >
          <span style={{ width: 6, height: 6, borderRadius: "50%", background: t.bull, display: "inline-block" }} />
          SCAN ACTIVE
        </div>
        <Search size={16} color={t.textMuted} style={{ cursor: "pointer" }} />
        <Bell size={16} color={t.textMuted} style={{ cursor: "pointer" }} />
        <div
          style={{
            width: 30,
            height: 30,
            borderRadius: "50%",
            background: t.elevated,
            border: `1px solid ${t.border}`,
          }}
        />
      </div>
    </div>
  );
}

/* ---------------------------------------------------------
   DASHBOARD PAGE
--------------------------------------------------------- */
function DashboardPage({ t, trades }) {
  const recent = trades.filter((tr) => tr.pnl != null).slice(0, 4);
  const [chartSymbol, setChartSymbol] = useState(watchlist[0].symbol);
  const [chartInterval, setChartInterval] = useState("60");

  const stockSymbols = useMemo(() => watchlist.filter((w) => w.assetType === "stock").map((w) => w.symbol), []);
  const { quotes, loading: quotesLoading } = useLiveQuotes(stockSymbols);
  const { allItems: liveNewsItems } = useLiveNews(stockSymbols);

  // Real stats computed from actual logged trades — same function the
  // Stats page uses, so the Dashboard's headline numbers and the Stats
  // page can never drift out of sync with each other.
  const stats = useMemo(() => computeStats(trades), [trades]);
  const openPositions = useMemo(() => trades.filter((tr) => tr.pnl == null), [trades]);
  const openByType = useMemo(() => {
    const counts = { stock: 0, option: 0, futures: 0 };
    openPositions.forEach((tr) => { counts[tr.assetType] = (counts[tr.assetType] || 0) + 1; });
    return counts;
  }, [openPositions]);
  const openSummary = ["stock", "option", "futures"]
    .filter((type) => openByType[type] > 0)
    .map((type) => `${openByType[type]} ${type}${openByType[type] > 1 ? "s" : ""}`)
    .join(", ") || "None open";

  const intervalOptions = [
    { value: "15", label: "15m" },
    { value: "30", label: "30m" },
    { value: "60", label: "1H" },
    { value: "D", label: "1D" },
  ];

  return (
    <div style={{ padding: 24, display: "flex", flexDirection: "column", gap: 18 }}>
      {/* stat row */}
      <div style={{ display: "flex", gap: 14 }}>
        <StatCard
          t={t}
          label="TOTAL P&L"
          value={fmtMoney(stats.totalPnl)}
          sub={`${stats.closedCount} closed trade${stats.closedCount === 1 ? "" : "s"}`}
          trend={stats.totalPnl >= 0 ? "up" : "down"}
        />
        <StatCard
          t={t}
          label="WIN RATE"
          value={stats.closedCount > 0 ? `${stats.winRate.toFixed(1)}%` : "—"}
          sub={stats.closedCount > 0 ? `${stats.winCount}W / ${stats.lossCount}L` : "No closed trades yet"}
          trend={stats.closedCount > 0 ? (stats.winRate >= 50 ? "up" : "down") : undefined}
        />
        <StatCard t={t} label="OPEN POSITIONS" value={String(openPositions.length)} sub={openSummary} />
        <StatCard t={t} label="TODAY'S ALERTS" value="7" sub="2 high confidence" trend="up" />
      </div>

      <div style={{ display: "flex", gap: 18 }}>
        {/* performance + chart */}
        <div style={{ flex: 1.4, display: "flex", flexDirection: "column", gap: 18 }}>
          <Panel t={t} title="Performance">
            <MiniEquityChart t={t} data={equityCurve} />
            <div style={{ display: "flex", gap: 24, marginTop: 14, paddingTop: 14, borderTop: `1px solid ${t.border}` }}>
              <div>
                <div style={{ fontSize: 20, fontFamily: fontStack.data, color: t.bull, fontWeight: 600 }}>+$3,040</div>
                <div style={{ fontSize: 11, color: t.textMuted, fontFamily: fontStack.display, marginTop: 2 }}>EQUITY GAIN (30D)</div>
              </div>
              <div>
                <div style={{ fontSize: 20, fontFamily: fontStack.data, color: t.text, fontWeight: 600 }}>1.84</div>
                <div style={{ fontSize: 11, color: t.textMuted, fontFamily: fontStack.display, marginTop: 2 }}>AVG R:R</div>
              </div>
              <div>
                <div style={{ fontSize: 20, fontFamily: fontStack.data, color: t.text, fontWeight: 600 }}>$101,040</div>
                <div style={{ fontSize: 11, color: t.textMuted, fontFamily: fontStack.display, marginTop: 2 }}>ACCOUNT EQUITY</div>
              </div>
            </div>
          </Panel>

          <Panel
            t={t}
            title="Market"
            action={
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <select
                  value={chartSymbol}
                  onChange={(e) => setChartSymbol(e.target.value)}
                  style={{
                    background: t.elevated, border: `1px solid ${t.border}`, borderRadius: 6,
                    padding: "5px 8px", color: t.text, fontFamily: fontStack.data, fontSize: 12, outline: "none",
                  }}
                >
                  {watchlist.map((w) => (
                    <option key={w.symbol} value={w.symbol}>{w.symbol}</option>
                  ))}
                </select>
                <div style={{ display: "flex", gap: 2, background: t.elevated, borderRadius: 6, padding: 2 }}>
                  {intervalOptions.map((opt) => (
                    <button
                      key={opt.value}
                      onClick={() => setChartInterval(opt.value)}
                      style={{
                        background: chartInterval === opt.value ? t.accent : "transparent",
                        color: chartInterval === opt.value ? "#fff" : t.textMuted,
                        border: "none",
                        borderRadius: 4,
                        padding: "4px 8px",
                        fontFamily: fontStack.data,
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            }
          >
            <TradingViewAdvancedWidget
              symbol={chartSymbol}
              dark={t.canvas === themes.dark.canvas}
              interval={chartInterval}
              height={320}
            />
          </Panel>

          <Panel
            t={t}
            title="Watchlist"
            action={
              <span style={{ fontSize: 10.5, color: t.textFaint, fontFamily: fontStack.display }}>
                {quotesLoading ? "Loading live prices…" : "Stocks live · Futures simulated"}
              </span>
            }
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              {watchlist.map((w) => {
                const live = w.assetType === "stock" ? quotes[w.symbol] : null;
                const price = live && live.price != null ? live.price : w.price;
                const change = live ? live.changePct : w.change;
                const isLive = Boolean(live && live.price != null);
                return (
                  <div
                    key={w.symbol}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "9px 4px",
                      borderBottom: `1px solid ${t.border}`,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span style={{ fontFamily: fontStack.data, fontWeight: 700, fontSize: 13, color: t.text }}>{w.symbol}</span>
                      <span
                        style={{
                          fontFamily: fontStack.display,
                          fontSize: 10.5,
                          color: t.textFaint,
                          textTransform: "uppercase",
                          background: t.elevated,
                          padding: "2px 6px",
                          borderRadius: 4,
                        }}
                      >
                        {w.assetType}
                      </span>
                      {isLive && (
                        <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10, color: t.bull, fontFamily: fontStack.data }}>
                          <span style={{ width: 5, height: 5, borderRadius: "50%", background: t.bull, display: "inline-block" }} />
                          LIVE
                        </span>
                      )}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                      <span style={{ fontFamily: fontStack.data, fontSize: 13, color: t.text }}>${price.toFixed(2)}</span>
                      <span
                        style={{
                          fontFamily: fontStack.data,
                          fontSize: 12.5,
                          color: change == null ? t.textMuted : change >= 0 ? t.bull : t.bear,
                          minWidth: 56,
                          textAlign: "right",
                        }}
                      >
                        {change == null ? "—" : `${change >= 0 ? "+" : ""}${change.toFixed(2)}%`}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </Panel>
        </div>

        {/* right column: trades + alerts */}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 18 }}>
          <Panel t={t} title="Recent Trades" action={<ChevronRight size={15} color={t.textMuted} />}>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {recent.map((tr) => (
                <div key={tr.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontFamily: fontStack.data, fontWeight: 700, fontSize: 12.5, color: t.text }}>{tr.symbol}</span>
                    <SideTag t={t} side={tr.side} />
                  </div>
                  <span
                    style={{
                      fontFamily: fontStack.data,
                      fontSize: 12.5,
                      fontWeight: 600,
                      color: tr.pnl >= 0 ? t.bull : t.bear,
                    }}
                  >
                    {fmtMoney(tr.pnl)}
                  </span>
                </div>
              ))}
            </div>
          </Panel>

          <Panel t={t} title="Live Alert Feed" action={<ChevronRight size={15} color={t.textMuted} />}>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {alertPreview.map((a, i) => {
                const isBuy = a.side === "BUY";
                const color = isBuy ? t.bull : t.bear;
                return (
                  <div
                    key={i}
                    style={{
                      borderLeft: `3px solid ${color}`,
                      background: isBuy ? t.bullSoft : t.bearSoft,
                      borderRadius: 6,
                      padding: "10px 12px",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontFamily: fontStack.data, fontWeight: 700, fontSize: 13, color: t.text }}>{a.symbol}</span>
                        <SideTag t={t} side={a.side} />
                      </div>
                      <span style={{ fontFamily: fontStack.data, fontSize: 12, color: t.text }}>${a.price.toFixed(2)}</span>
                    </div>
                    <div style={{ fontFamily: fontStack.display, fontSize: 11, color: t.textMuted, marginTop: 4 }}>
                      Score {a.score}/100 · {a.confidence}
                    </div>
                  </div>
                );
              })}
            </div>
          </Panel>

          <Panel t={t} title="Latest News" action={<ChevronRight size={15} color={t.textMuted} />}>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {liveNewsItems.length === 0 ? (
                <div style={{ fontSize: 12, color: t.textMuted, fontFamily: fontStack.display }}>Loading headlines…</div>
              ) : (
                liveNewsItems.slice(0, 3).map((item) => (
                  <div key={item.id}>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ fontFamily: fontStack.display, fontSize: 12.5, color: t.text, lineHeight: 1.35, textDecoration: "none", display: "block" }}
                    >
                      {item.headline}
                    </a>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 6 }}>
                      <span
                        style={{
                          fontFamily: fontStack.data, fontWeight: 700, fontSize: 11,
                          color: t.accent, background: t.accentSoft, padding: "1px 6px", borderRadius: 4,
                        }}
                      >
                        {item.symbol}
                      </span>
                      <span style={{ fontSize: 11, color: t.textFaint, fontFamily: fontStack.display }}>
                        {item.source} · {timeAgo(item.timestamp)}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------
   SHARED UI BITS FOR JOURNAL
--------------------------------------------------------- */
function TabBar({ t, tabs, active, onChange }) {
  return (
    <div style={{ display: "flex", gap: 4, borderBottom: `1px solid ${t.border}` }}>
      {tabs.map((tab) => {
        const isActive = active === tab.key;
        return (
          <button
            key={tab.key}
            onClick={() => onChange(tab.key)}
            style={{
              background: "none",
              border: "none",
              padding: "10px 4px",
              marginRight: 18,
              fontFamily: fontStack.display,
              fontSize: 13,
              fontWeight: isActive ? 600 : 500,
              color: isActive ? t.text : t.textMuted,
              borderBottom: isActive ? `2px solid ${t.accent}` : "2px solid transparent",
              cursor: "pointer",
            }}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

function fmtMoney(v, opts = {}) {
  if (v == null || Number.isNaN(v)) return "—";
  const sign = v >= 0 ? "+" : "-";
  return `${opts.noSign ? "" : sign}$${Math.abs(v).toFixed(2)}`;
}

// Market timezone — trading hours, scan timestamps, and "today" detection
// are all anchored to US Eastern Time regardless of the viewer's browser
// timezone, since that's the timezone the market itself runs on.
const MARKET_TZ = "America/New_York";

// toISOString() always returns UTC, so naively slicing it for a date
// string can report the wrong calendar day near midnight ET (e.g. 11pm
// EST on the 25th is already the 26th in UTC). This formats "today" (or
// any Date) as YYYY-MM-DD in the market timezone instead.
function todayInMarketTz(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: MARKET_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const map = {};
  parts.forEach((p) => (map[p.type] = p.value));
  return `${map.year}-${map.month}-${map.day}`;
}

function fmtDate(d) {
  if (!d) return "—";
  const dt = new Date(d + "T00:00:00");
  return dt.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: MARKET_TZ });
}

// For Date objects already constructed in local time (e.g. calendar grid
// cells via `new Date(year, month, day)`), format as YYYY-MM-DD directly
// from the local fields. Using toISOString() here would convert through
// UTC first, which silently shifts the date backward for anyone west of
// UTC (including Eastern Time) whenever the local time is near midnight.
function localDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function pillStyle(t, color, bg) {
  return {
    color,
    background: bg,
    fontFamily: fontStack.data,
    fontSize: 10.5,
    fontWeight: 700,
    padding: "2px 7px",
    borderRadius: 5,
    letterSpacing: 0.2,
    textTransform: "uppercase",
  };
}

function AssetTypeBadge({ t, type }) {
  const labels = { stock: "Stock", option: "Option", futures: "Futures" };
  return <span style={{ ...pillStyle(t, t.textMuted, t.elevated) }}>{labels[type]}</span>;
}

/* ---------------------------------------------------------
   TRADE DETAIL DRAWER
--------------------------------------------------------- */
function TradeDetail({ t, trade, onClose }) {
  const pnl = trade.pnl;
  const isOption = trade.assetType === "option";
  const isFutures = trade.assetType === "futures";
  const rr = !isOption ? calcRR({ entry: trade.entry, stop: trade.stop, target: trade.target }) : null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.5)",
        display: "flex",
        justifyContent: "flex-end",
        zIndex: 50,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 440,
          maxWidth: "100%",
          height: "100%",
          background: t.panel,
          borderLeft: `1px solid ${t.border}`,
          overflowY: "auto",
          padding: 24,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 18 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
              <span style={{ fontFamily: fontStack.data, fontWeight: 700, fontSize: 22, color: t.text }}>{trade.symbol}</span>
              <SideTag t={t} side={trade.side} />
              <AssetTypeBadge t={t} type={trade.assetType} />
            </div>
            {isOption && (
              <div style={{ fontFamily: fontStack.data, fontSize: 12.5, color: t.textMuted }}>
                {trade.optionType} ${trade.strike} exp {fmtDate(trade.expiry)}
              </div>
            )}
            {isFutures && (
              <div style={{ fontFamily: fontStack.data, fontSize: 12.5, color: t.textMuted }}>
                {FUTURES_SPECS[trade.symbol]?.name || trade.symbol} · {trade.contracts} contract{trade.contracts > 1 ? "s" : ""}
              </div>
            )}
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: t.textMuted }}>
            <X size={18} />
          </button>
        </div>

        <div style={{ display: "flex", gap: 20, paddingBottom: 16, borderBottom: `1px solid ${t.border}`, marginBottom: 16, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontSize: 20, fontFamily: fontStack.data, fontWeight: 700, color: pnl >= 0 ? t.bull : t.bear }}>
              {fmtMoney(pnl)}
            </div>
            <div style={{ fontSize: 11, color: t.textMuted, marginTop: 2 }}>P&L</div>
          </div>
          {rr != null && (
            <div>
              <div style={{ fontSize: 20, fontFamily: fontStack.data, fontWeight: 700, color: t.text }}>{rr.toFixed(2)}</div>
              <div style={{ fontSize: 11, color: t.textMuted, marginTop: 2 }}>R:R</div>
            </div>
          )}
          <div>
            <div style={{ fontSize: 20, fontFamily: fontStack.data, fontWeight: 700, color: t.text }}>
              {fmtDate(trade.entryDate)} → {fmtDate(trade.exitDate)}
            </div>
            <div style={{ fontSize: 11, color: t.textMuted, marginTop: 2 }}>HOLD PERIOD</div>
          </div>
        </div>

        {/* TradingView live chart */}
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 11, color: t.textMuted, fontFamily: fontStack.display, marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.3 }}>
            Live Chart
          </div>
          <TradingViewWidget symbol={trade.symbol} dark={t === themes.dark} />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 16 }}>
          {!isOption ? (
            <>
              <DetailField t={t} label="Entry" value={`$${trade.entry.toFixed(2)}`} />
              <DetailField t={t} label="Exit" value={trade.exit != null ? `$${trade.exit.toFixed(2)}` : "Open"} />
              <DetailField t={t} label="Stop" value={trade.stop != null ? `$${trade.stop.toFixed(2)}` : "—"} />
              <DetailField t={t} label="Target" value={trade.target != null ? `$${trade.target.toFixed(2)}` : "—"} />
              <DetailField t={t} label={isFutures ? "Contracts" : "Shares"} value={trade.contracts ?? trade.shares} />
              {isFutures && (
                <DetailField t={t} label="Point Value" value={`$${FUTURES_SPECS[trade.symbol]?.pointValue || 1}/pt`} />
              )}
            </>
          ) : (
            <>
              <DetailField t={t} label="Entry Premium" value={`$${trade.entryPremium.toFixed(2)}`} />
              <DetailField t={t} label="Exit Premium" value={trade.exitPremium != null ? `$${trade.exitPremium.toFixed(2)}` : "Open"} />
              <DetailField t={t} label="Contracts" value={trade.contracts} />
              <DetailField t={t} label="Strike" value={`$${trade.strike}`} />
              <DetailField t={t} label="Delta" value={trade.delta?.toFixed(2)} />
              <DetailField t={t} label="Theta" value={trade.theta?.toFixed(2)} />
              <DetailField t={t} label="IV (entry → exit)" value={`${trade.entryIV}% → ${trade.exitIV ?? "—"}%`} />
            </>
          )}
        </div>

        <div style={{ marginBottom: 8 }}>
          <div style={{ fontSize: 11, color: t.textMuted, fontFamily: fontStack.display, marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.3 }}>
            Setup
          </div>
          <span style={pillStyle(t, t.accent, t.accentSoft)}>{trade.setup}</span>
        </div>

        {trade.notes && (
          <div style={{ marginTop: 16 }}>
            <div style={{ fontSize: 11, color: t.textMuted, fontFamily: fontStack.display, marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.3 }}>
              Notes
            </div>
            <div style={{ fontSize: 13, color: t.text, fontFamily: fontStack.display, lineHeight: 1.5 }}>{trade.notes}</div>
          </div>
        )}
      </div>
    </div>
  );
}

function DetailField({ t, label, value }) {
  return (
    <div>
      <div style={{ fontSize: 11, color: t.textMuted, fontFamily: fontStack.display, marginBottom: 3 }}>{label}</div>
      <div style={{ fontSize: 14, color: t.text, fontFamily: fontStack.data, fontWeight: 600 }}>{value}</div>
    </div>
  );
}

/* ---------------------------------------------------------
   TRADINGVIEW EMBED
--------------------------------------------------------- */
function TradingViewWidget({ symbol, dark = true }) {
  const containerId = `tv_${symbol}_${Math.random().toString(36).slice(2, 9)}`;
  useEffect(() => {
    const script = document.createElement("script");
    script.src = "https://s3.tradingview.com/external-embedding/embed-widget-symbol-overview.js";
    script.async = true;
    script.innerHTML = JSON.stringify({
      symbols: [[symbol]],
      chartOnly: true,
      width: "100%",
      height: 220,
      locale: "en",
      colorTheme: dark ? "dark" : "light",
      autosize: true,
      showVolume: false,
      hideDateRanges: false,
      isTransparent: true,
    });
    const container = document.getElementById(containerId);
    if (container) container.appendChild(script);
    return () => {
      if (container) container.innerHTML = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol, dark]);

  return (
    <div
      id={containerId}
      style={{
        width: "100%",
        height: 220,
        borderRadius: 8,
        overflow: "hidden",
        border: `1px solid ${dark ? "#232C3D" : "#E1E5EB"}`,
      }}
    />
  );
}

/* ---------------------------------------------------------
   TRADINGVIEW ADVANCED CHART — Dashboard only.
   Unlike the mini chart above, this supports intraday
   intervals (15m/30m/1H) via TradingView's full chart widget.
   Kept off the Journal/Alerts/News mini-chart spots so those
   compact layouts don't need to resize.

   Implemented as a direct <iframe> against TradingView's embed
   endpoint rather than injecting their loader script into a
   manually-managed DOM node. The script-injection approach is
   fragile inside React: React owns that container in its virtual
   DOM too, so re-renders (symbol change, theme toggle, parent
   state updates) can wipe out the manually-inserted script/iframe
   before — or instead of — the effect re-running, and the failure
   is silent. A plain iframe is a normal JSX element React fully
   owns, so there's no DOM tug-of-war.
--------------------------------------------------------- */
function TradingViewAdvancedWidget({ symbol, dark = true, height = 360, interval = "60" }) {
  // Bare tickers resolve fine on TradingView's iframe endpoint for
  // common US equities; if a symbol needs an explicit exchange this
  // is the one place to add that mapping later.
  const embedUrl = `https://s.tradingview.com/widgetembed/?frameElementId=tv_${symbol}&symbol=${encodeURIComponent(
    symbol
  )}&interval=${encodeURIComponent(interval)}&theme=${dark ? "dark" : "light"}&style=1&timezone=America%2FNew_York&withdateranges=1&hide_side_toolbar=1&allow_symbol_change=0&locale=en`;

  return (
    <div
      style={{
        width: "100%",
        height,
        borderRadius: 8,
        overflow: "hidden",
        border: `1px solid ${dark ? "#232C3D" : "#E1E5EB"}`,
      }}
    >
      <iframe
        key={`${symbol}-${interval}-${dark}`}
        src={embedUrl}
        style={{ width: "100%", height: "100%", border: "none" }}
        title={`${symbol} chart`}
        allowtransparency="true"
        scrolling="no"
      />
    </div>
  );
}

/* ---------------------------------------------------------
   LOG TRADE FORM
--------------------------------------------------------- */
function LogTradeForm({ t, onClose, onSave }) {
  const [assetType, setAssetType] = useState("stock");
  const [validationError, setValidationError] = useState(null);
  const [form, setForm] = useState({
    symbol: "",
    side: "Long",
    entry: "",
    exit: "",
    shares: "",
    contracts: "",
    stop: "",
    target: "",
    optionType: "Call",
    strike: "",
    expiry: "",
    entryPremium: "",
    exitPremium: "",
    setup: "",
    notes: "",
  });

  const update = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const previewPnl = useMemo(() => {
    try {
      if (assetType === "stock") {
        const entry = parseFloat(form.entry), exit = parseFloat(form.exit), shares = parseFloat(form.shares);
        if ([entry, exit, shares].some(Number.isNaN)) return null;
        return calcStockPnl({ side: form.side, entry, exit, shares });
      }
      if (assetType === "option") {
        const entryPremium = parseFloat(form.entryPremium), exitPremium = parseFloat(form.exitPremium), contracts = parseFloat(form.contracts);
        if ([entryPremium, exitPremium, contracts].some(Number.isNaN)) return null;
        return calcOptionsPnl({ side: form.side, entryPremium, exitPremium, contracts });
      }
      if (assetType === "futures") {
        const entry = parseFloat(form.entry), exit = parseFloat(form.exit), contracts = parseFloat(form.contracts);
        if ([entry, exit, contracts].some(Number.isNaN)) return null;
        return calcFuturesPnl({ side: form.side, entry, exit, contracts, symbol: form.symbol.toUpperCase() });
      }
    } catch {
      return null;
    }
    return null;
  }, [assetType, form]);

  const inputStyle = {
    width: "100%",
    background: t.elevated,
    border: `1px solid ${t.border}`,
    borderRadius: 6,
    padding: "8px 10px",
    color: t.text,
    fontFamily: fontStack.data,
    fontSize: 13,
    outline: "none",
  };
  const labelStyle = { fontSize: 11, color: t.textMuted, fontFamily: fontStack.display, marginBottom: 4, display: "block", textTransform: "uppercase", letterSpacing: 0.3 };

  // parseFloat("") is NaN, not null — and NaN slips past the `== null`
  // guards already in calcStockPnl/calcOptionsPnl/calcFuturesPnl, producing
  // a NaN result instead of a clean "still open, no P&L yet" null. This
  // helper makes "blank field" consistently become null everywhere.
  function toNumOrNull(v) {
    if (v === "" || v == null) return null;
    const n = parseFloat(v);
    return Number.isNaN(n) ? null : n;
  }

  function handleSave() {
    if (!form.symbol) {
      setValidationError("Enter a symbol before saving.");
      return;
    }
    // Entry price is fundamental to any trade — downstream display code
    // (trade detail view, journal table) assumes it's always a real number,
    // so block save rather than create a trade that would crash elsewhere.
    const entryField = assetType === "option" ? form.entryPremium : form.entry;
    if (toNumOrNull(entryField) == null) {
      setValidationError(assetType === "option" ? "Enter a valid entry premium before saving." : "Enter a valid entry price before saving.");
      return;
    }
    setValidationError(null);

    const base = {
      id: Date.now(),
      assetType,
      symbol: form.symbol.toUpperCase(),
      side: form.side,
      setup: form.setup || "Discretionary",
      notes: form.notes || null,
      entryDate: todayInMarketTz(),
      exitDate: form.exit || form.exitPremium ? todayInMarketTz() : null,
    };
    let trade;
    if (assetType === "stock") {
      trade = { ...base, entry: toNumOrNull(form.entry), exit: toNumOrNull(form.exit), shares: toNumOrNull(form.shares), stop: toNumOrNull(form.stop), target: toNumOrNull(form.target) };
    } else if (assetType === "option") {
      trade = { ...base, optionType: form.optionType, strike: toNumOrNull(form.strike), expiry: form.expiry, entryPremium: toNumOrNull(form.entryPremium), exitPremium: toNumOrNull(form.exitPremium), contracts: toNumOrNull(form.contracts), entryIV: null, exitIV: null, delta: null, theta: null };
    } else {
      trade = { ...base, entry: toNumOrNull(form.entry), exit: toNumOrNull(form.exit), contracts: toNumOrNull(form.contracts), stop: toNumOrNull(form.stop), target: toNumOrNull(form.target) };
    }
    trade.pnl = calcPnl(trade);
    onSave(trade);
  }

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50 }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: 480, maxHeight: "85vh", overflowY: "auto", background: t.panel, border: `1px solid ${t.border}`, borderRadius: 12, padding: 24 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <div style={{ fontFamily: fontStack.display, fontWeight: 700, fontSize: 16, color: t.text }}>Log Trade</div>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: t.textMuted }}>
            <X size={18} />
          </button>
        </div>

        <TabBar
          t={t}
          tabs={[{ key: "stock", label: "Stock" }, { key: "option", label: "Option" }, { key: "futures", label: "Futures" }]}
          active={assetType}
          onChange={setAssetType}
        />

        <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 16 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field t={t} label="Symbol">
              <input style={inputStyle} value={form.symbol} onChange={(e) => update("symbol", e.target.value)} placeholder="AAPL" />
            </Field>
            <Field t={t} label="Side">
              <select style={inputStyle} value={form.side} onChange={(e) => update("side", e.target.value)}>
                <option value="Long">Long</option>
                <option value="Short">Short</option>
              </select>
            </Field>
          </div>

          {assetType === "option" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <Field t={t} label="Option Type">
                <select style={inputStyle} value={form.optionType} onChange={(e) => update("optionType", e.target.value)}>
                  <option value="Call">Call</option>
                  <option value="Put">Put</option>
                </select>
              </Field>
              <Field t={t} label="Strike">
                <input style={inputStyle} value={form.strike} onChange={(e) => update("strike", e.target.value)} placeholder="200" />
              </Field>
              <Field t={t} label="Expiry">
                <input type="date" style={inputStyle} value={form.expiry} onChange={(e) => update("expiry", e.target.value)} />
              </Field>
              <Field t={t} label="Contracts">
                <input style={inputStyle} value={form.contracts} onChange={(e) => update("contracts", e.target.value)} placeholder="5" />
              </Field>
              <Field t={t} label="Entry Premium">
                <input style={inputStyle} value={form.entryPremium} onChange={(e) => update("entryPremium", e.target.value)} placeholder="4.20" />
              </Field>
              <Field t={t} label="Exit Premium">
                <input style={inputStyle} value={form.exitPremium} onChange={(e) => update("exitPremium", e.target.value)} placeholder="6.80" />
              </Field>
            </div>
          )}

          {assetType === "stock" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <Field t={t} label="Entry Price">
                <input style={inputStyle} value={form.entry} onChange={(e) => update("entry", e.target.value)} placeholder="510.20" />
              </Field>
              <Field t={t} label="Exit Price">
                <input style={inputStyle} value={form.exit} onChange={(e) => update("exit", e.target.value)} placeholder="533.10" />
              </Field>
              <Field t={t} label="Shares">
                <input style={inputStyle} value={form.shares} onChange={(e) => update("shares", e.target.value)} placeholder="50" />
              </Field>
              <Field t={t} label="Stop">
                <input style={inputStyle} value={form.stop} onChange={(e) => update("stop", e.target.value)} placeholder="495.00" />
              </Field>
              <Field t={t} label="Target">
                <input style={inputStyle} value={form.target} onChange={(e) => update("target", e.target.value)} placeholder="555.00" />
              </Field>
            </div>
          )}

          {assetType === "futures" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <Field t={t} label="Entry Price">
                <input style={inputStyle} value={form.entry} onChange={(e) => update("entry", e.target.value)} placeholder="6118.50" />
              </Field>
              <Field t={t} label="Exit Price">
                <input style={inputStyle} value={form.exit} onChange={(e) => update("exit", e.target.value)} placeholder="6142.25" />
              </Field>
              <Field t={t} label="Contracts">
                <input style={inputStyle} value={form.contracts} onChange={(e) => update("contracts", e.target.value)} placeholder="2" />
              </Field>
              <Field t={t} label="Stop">
                <input style={inputStyle} value={form.stop} onChange={(e) => update("stop", e.target.value)} placeholder="6100.00" />
              </Field>
              <Field t={t} label="Target">
                <input style={inputStyle} value={form.target} onChange={(e) => update("target", e.target.value)} placeholder="6160.00" />
              </Field>
              {form.symbol && FUTURES_SPECS[form.symbol.toUpperCase()] && (
                <div style={{ gridColumn: "1 / -1", fontSize: 11.5, color: t.textMuted, fontFamily: fontStack.data }}>
                  {FUTURES_SPECS[form.symbol.toUpperCase()].name} · ${FUTURES_SPECS[form.symbol.toUpperCase()].pointValue}/point
                </div>
              )}
            </div>
          )}

          <Field t={t} label="Setup Tag">
            <input style={inputStyle} value={form.setup} onChange={(e) => update("setup", e.target.value)} placeholder="EMA Reclaim" />
          </Field>
          <Field t={t} label="Notes">
            <textarea style={{ ...inputStyle, fontFamily: fontStack.display, minHeight: 60, resize: "vertical" }} value={form.notes} onChange={(e) => update("notes", e.target.value)} placeholder="What worked, what didn't..." />
          </Field>

          {validationError && (
            <div style={{ color: t.bear, fontSize: 12.5, fontFamily: fontStack.display, marginTop: -4 }}>
              {validationError}
            </div>
          )}

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 12, borderTop: `1px solid ${t.border}` }}>
            <div>
              <div style={{ fontSize: 11, color: t.textMuted, fontFamily: fontStack.display }}>CALCULATED P&L</div>
              <div style={{ fontSize: 20, fontFamily: fontStack.data, fontWeight: 700, color: previewPnl == null ? t.textFaint : previewPnl >= 0 ? t.bull : t.bear }}>
                {previewPnl == null ? "—" : fmtMoney(previewPnl)}
              </div>
            </div>
            <button
              onClick={handleSave}
              style={{ background: t.accent, color: "#fff", border: "none", borderRadius: 7, padding: "10px 20px", fontFamily: fontStack.display, fontWeight: 600, fontSize: 13, cursor: "pointer" }}
            >
              Save Trade
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------
   TRADE JOURNAL PAGE
--------------------------------------------------------- */
function JournalPage({ t, trades, addTrade }) {
  const [assetTab, setAssetTab] = useState("all");
  const [selectedTrade, setSelectedTrade] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [search, setSearch] = useState("");

  const filtered = trades.filter((tr) => {
    if (assetTab !== "all" && tr.assetType !== assetTab) return false;
    if (search && !tr.symbol.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const tabs = [
    { key: "all", label: "All" },
    { key: "stock", label: "Stocks" },
    { key: "option", label: "Options" },
    { key: "futures", label: "Futures" },
  ];

  return (
    <div style={{ padding: 24 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <TabBar t={t} tabs={tabs} active={assetTab} onChange={setAssetTab} />
        <button
          onClick={() => setShowForm(true)}
          style={{
            display: "flex", alignItems: "center", gap: 6,
            background: t.accent, color: "#fff", border: "none", borderRadius: 7,
            padding: "8px 14px", fontFamily: fontStack.display, fontWeight: 600, fontSize: 13, cursor: "pointer",
            flexShrink: 0, marginLeft: 16,
          }}
        >
          <Plus size={15} /> Log Trade
        </button>
      </div>

      <div style={{ display: "flex", gap: 10, marginBottom: 16 }}>
        <div style={{ position: "relative", flex: 1, maxWidth: 240 }}>
          <Search size={14} color={t.textFaint} style={{ position: "absolute", left: 10, top: 9 }} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search symbol..."
            style={{
              width: "100%", background: t.elevated, border: `1px solid ${t.border}`, borderRadius: 7,
              padding: "8px 10px 8px 32px", color: t.text, fontFamily: fontStack.data, fontSize: 13, outline: "none",
            }}
          />
        </div>
      </div>

      <Panel t={t} style={{ padding: 0 }}>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${t.border}` }}>
                {["Date", "Symbol", "Type", "Side", "Entry", "Exit", "Size", "Setup", "P&L"].map((h) => (
                  <th
                    key={h}
                    style={{
                      textAlign: h === "P&L" ? "right" : "left",
                      padding: "10px 16px",
                      fontSize: 11,
                      color: t.textMuted,
                      fontFamily: fontStack.display,
                      fontWeight: 600,
                      textTransform: "uppercase",
                      letterSpacing: 0.3,
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((tr) => {
                const entryDisplay = tr.assetType === "option" ? `$${tr.entryPremium.toFixed(2)}` : `$${tr.entry.toFixed(2)}`;
                const exitVal = tr.assetType === "option" ? tr.exitPremium : tr.exit;
                const exitDisplay = exitVal != null ? `$${exitVal.toFixed(2)}` : "Open";
                const sizeDisplay = tr.assetType === "stock" ? `${tr.shares} sh` : `${tr.contracts} ct`;
                return (
                  <tr
                    key={tr.id}
                    onClick={() => setSelectedTrade(tr)}
                    style={{ borderBottom: `1px solid ${t.border}`, cursor: "pointer" }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = t.elevated)}
                    onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                  >
                    <td style={{ padding: "11px 16px", fontSize: 12.5, color: t.textMuted, fontFamily: fontStack.data }}>{fmtDate(tr.entryDate)}</td>
                    <td style={{ padding: "11px 16px", fontSize: 13, color: t.text, fontFamily: fontStack.data, fontWeight: 700 }}>{tr.symbol}</td>
                    <td style={{ padding: "11px 16px" }}><AssetTypeBadge t={t} type={tr.assetType} /></td>
                    <td style={{ padding: "11px 16px" }}>
                      <span style={{ fontFamily: fontStack.data, fontSize: 12, fontWeight: 700, color: tr.side === "Long" ? t.bull : t.bear }}>
                        {tr.side}
                      </span>
                    </td>
                    <td style={{ padding: "11px 16px", fontSize: 12.5, color: t.text, fontFamily: fontStack.data }}>{entryDisplay}</td>
                    <td style={{ padding: "11px 16px", fontSize: 12.5, color: t.text, fontFamily: fontStack.data }}>{exitDisplay}</td>
                    <td style={{ padding: "11px 16px", fontSize: 12.5, color: t.textMuted, fontFamily: fontStack.data }}>{sizeDisplay}</td>
                    <td style={{ padding: "11px 16px", fontSize: 12, color: t.textMuted, fontFamily: fontStack.display }}>{tr.setup}</td>
                    <td style={{ padding: "11px 16px", fontSize: 13, fontWeight: 700, textAlign: "right", fontFamily: fontStack.data, color: tr.pnl == null ? t.textFaint : tr.pnl >= 0 ? t.bull : t.bear }}>
                      {fmtMoney(tr.pnl)}
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={9} style={{ padding: 32, textAlign: "center", color: t.textMuted, fontFamily: fontStack.display, fontSize: 13 }}>
                    No trades match this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      {selectedTrade && <TradeDetail t={t} trade={selectedTrade} onClose={() => setSelectedTrade(null)} />}
      {showForm && (
        <LogTradeForm
          t={t}
          onClose={() => setShowForm(false)}
          onSave={(trade) => {
            addTrade(trade);
            setShowForm(false);
          }}
        />
      )}
    </div>
  );
}

/* ---------------------------------------------------------
   STATS CALCULATIONS
--------------------------------------------------------- */
function computeStats(trades) {
  const closed = trades.filter((tr) => tr.pnl != null);
  const wins = closed.filter((tr) => tr.pnl > 0);
  const losses = closed.filter((tr) => tr.pnl < 0);

  const totalPnl = closed.reduce((sum, tr) => sum + tr.pnl, 0);
  const winRate = closed.length ? (wins.length / closed.length) * 100 : 0;

  const grossWin = wins.reduce((sum, tr) => sum + tr.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((sum, tr) => sum + tr.pnl, 0));
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : 0;

  // R:R only computed for trades with explicit stop/target (stock + futures) — options risk isn't a simple stop distance
  const rrTrades = closed.filter((tr) => tr.assetType !== "option" && tr.stop != null && tr.target != null);
  const avgRR = rrTrades.length
    ? rrTrades.reduce((sum, tr) => sum + calcRR({ entry: tr.entry, stop: tr.stop, target: tr.target }), 0) / rrTrades.length
    : null;

  const avgWin = wins.length ? grossWin / wins.length : 0;
  const avgLoss = losses.length ? grossLoss / losses.length : 0;

  // Breakdown by symbol
  const bySymbol = {};
  closed.forEach((tr) => {
    bySymbol[tr.symbol] = (bySymbol[tr.symbol] || 0) + tr.pnl;
  });

  // Breakdown by setup
  const bySetup = {};
  closed.forEach((tr) => {
    const key = tr.setup || "Discretionary";
    bySetup[key] = (bySetup[key] || 0) + tr.pnl;
  });

  // Breakdown by asset type
  const byAssetType = { stock: 0, option: 0, futures: 0 };
  closed.forEach((tr) => {
    byAssetType[tr.assetType] = (byAssetType[tr.assetType] || 0) + tr.pnl;
  });

  const best = closed.length ? closed.reduce((a, b) => (b.pnl > a.pnl ? b : a)) : null;
  const worst = closed.length ? closed.reduce((a, b) => (b.pnl < a.pnl ? b : a)) : null;

  return { totalPnl, winRate, profitFactor, avgRR, avgWin, avgLoss, bySymbol, bySetup, byAssetType, best, worst, closedCount: closed.length, winCount: wins.length, lossCount: losses.length };
}

function BreakdownBar({ t, label, value, maxAbs }) {
  const pct = maxAbs > 0 ? (Math.abs(value) / maxAbs) * 100 : 0;
  const isPos = value >= 0;
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
        <span style={{ fontSize: 12.5, color: t.text, fontFamily: fontStack.display }}>{label}</span>
        <span style={{ fontSize: 12.5, fontFamily: fontStack.data, fontWeight: 700, color: isPos ? t.bull : t.bear }}>
          {fmtMoney(value)}
        </span>
      </div>
      <div style={{ height: 6, background: t.elevated, borderRadius: 3, overflow: "hidden" }}>
        <div
          style={{
            height: "100%",
            width: `${pct}%`,
            background: isPos ? t.bull : t.bear,
            borderRadius: 3,
            transition: "width 0.3s",
          }}
        />
      </div>
    </div>
  );
}

/* ---------------------------------------------------------
   STATS PAGE
--------------------------------------------------------- */
function StatsPage({ t, trades }) {
  const [assetTab, setAssetTab] = useState("all");

  const filteredTrades = useMemo(
    () => (assetTab === "all" ? trades : trades.filter((tr) => tr.assetType === assetTab)),
    [assetTab, trades]
  );

  const stats = useMemo(() => computeStats(filteredTrades), [filteredTrades]);

  const tabs = [
    { key: "all", label: "All" },
    { key: "stock", label: "Stocks" },
    { key: "option", label: "Options" },
    { key: "futures", label: "Futures" },
  ];

  const symbolEntries = Object.entries(stats.bySymbol).sort((a, b) => b[1] - a[1]);
  const setupEntries = Object.entries(stats.bySetup).sort((a, b) => b[1] - a[1]);
  const maxSymbolAbs = Math.max(...symbolEntries.map(([, v]) => Math.abs(v)), 1);
  const maxSetupAbs = Math.max(...setupEntries.map(([, v]) => Math.abs(v)), 1);

  const assetTypeLabels = { stock: "Stocks", option: "Options", futures: "Futures" };
  const assetEntries = Object.entries(stats.byAssetType);
  const maxAssetAbs = Math.max(...assetEntries.map(([, v]) => Math.abs(v)), 1);

  return (
    <div style={{ padding: 24 }}>
      <div style={{ marginBottom: 16 }}>
        <TabBar t={t} tabs={tabs} active={assetTab} onChange={setAssetTab} />
      </div>

      <div style={{ display: "flex", gap: 14, marginBottom: 18 }}>
        <StatCard
          t={t}
          label="TOTAL P&L"
          value={fmtMoney(stats.totalPnl)}
          sub={`${stats.closedCount} closed trades`}
          trend={stats.totalPnl >= 0 ? "up" : "down"}
        />
        <StatCard
          t={t}
          label="WIN RATE"
          value={`${stats.winRate.toFixed(1)}%`}
          sub={`${stats.winCount}W / ${stats.lossCount}L`}
          trend={stats.winRate >= 50 ? "up" : "down"}
        />
        <StatCard
          t={t}
          label="PROFIT FACTOR"
          value={stats.profitFactor === Infinity ? "∞" : stats.profitFactor.toFixed(2)}
          sub={stats.profitFactor >= 1 ? "Profitable edge" : "Below breakeven"}
          trend={stats.profitFactor >= 1 ? "up" : "down"}
        />
        <StatCard
          t={t}
          label="AVG R:R"
          value={stats.avgRR != null ? stats.avgRR.toFixed(2) : "—"}
          sub={stats.avgRR != null ? "Stocks + Futures" : "N/A for options"}
        />
      </div>

      <div style={{ display: "flex", gap: 18 }}>
        <div style={{ flex: 1.3, display: "flex", flexDirection: "column", gap: 18 }}>
          <Panel t={t} title="Equity Curve">
            <MiniEquityChart t={t} data={equityCurve} />
          </Panel>

          <Panel t={t} title="P&L by Symbol">
            {symbolEntries.length === 0 ? (
              <div style={{ color: t.textMuted, fontSize: 13, fontFamily: fontStack.display }}>No closed trades yet.</div>
            ) : (
              symbolEntries.map(([sym, val]) => (
                <BreakdownBar key={sym} t={t} label={sym} value={val} maxAbs={maxSymbolAbs} />
              ))
            )}
          </Panel>

          <Panel t={t} title="P&L by Setup">
            {setupEntries.length === 0 ? (
              <div style={{ color: t.textMuted, fontSize: 13, fontFamily: fontStack.display }}>No closed trades yet.</div>
            ) : (
              setupEntries.map(([setup, val]) => (
                <BreakdownBar key={setup} t={t} label={setup} value={val} maxAbs={maxSetupAbs} />
              ))
            )}
          </Panel>
        </div>

        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 18 }}>
          <Panel t={t} title="P&L by Asset Type">
            {assetEntries.map(([type, val]) => (
              <BreakdownBar key={type} t={t} label={assetTypeLabels[type]} value={val} maxAbs={maxAssetAbs} />
            ))}
          </Panel>

          <Panel t={t} title="Avg Win / Loss">
            <div style={{ display: "flex", gap: 20 }}>
              <div>
                <div style={{ fontSize: 18, fontFamily: fontStack.data, fontWeight: 700, color: t.bull }}>
                  {fmtMoney(stats.avgWin)}
                </div>
                <div style={{ fontSize: 11, color: t.textMuted, marginTop: 2 }}>AVG WIN</div>
              </div>
              <div>
                <div style={{ fontSize: 18, fontFamily: fontStack.data, fontWeight: 700, color: t.bear }}>
                  {fmtMoney(-stats.avgLoss)}
                </div>
                <div style={{ fontSize: 11, color: t.textMuted, marginTop: 2 }}>AVG LOSS</div>
              </div>
            </div>
          </Panel>

          <Panel t={t} title="Best Trade">
            {stats.best ? (
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                  <span style={{ fontFamily: fontStack.data, fontWeight: 700, fontSize: 14, color: t.text }}>{stats.best.symbol}</span>
                  <AssetTypeBadge t={t} type={stats.best.assetType} />
                </div>
                <div style={{ fontSize: 18, fontFamily: fontStack.data, fontWeight: 700, color: t.bull }}>{fmtMoney(stats.best.pnl)}</div>
                <div style={{ fontSize: 11.5, color: t.textMuted, marginTop: 4 }}>{stats.best.setup}</div>
              </div>
            ) : (
              <div style={{ color: t.textMuted, fontSize: 13 }}>—</div>
            )}
          </Panel>

          <Panel t={t} title="Worst Trade">
            {stats.worst ? (
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                  <span style={{ fontFamily: fontStack.data, fontWeight: 700, fontSize: 14, color: t.text }}>{stats.worst.symbol}</span>
                  <AssetTypeBadge t={t} type={stats.worst.assetType} />
                </div>
                <div style={{ fontSize: 18, fontFamily: fontStack.data, fontWeight: 700, color: t.bear }}>{fmtMoney(stats.worst.pnl)}</div>
                <div style={{ fontSize: 11.5, color: t.textMuted, marginTop: 4 }}>{stats.worst.setup}</div>
              </div>
            ) : (
              <div style={{ color: t.textMuted, fontSize: 13 }}>—</div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------
   ALERTS / SCANNER — MOCK SIGNAL DATA
   Each asset type surfaces genuinely different fields.
   Reasons are NOT hardcoded — they're derived below from each
   signal's actual numbers, checked for consistency with side,
   so a BUY can never list a bearish reason and vice versa.
--------------------------------------------------------- */
const stockSignalsRaw = [
  {
    id: "s1", assetType: "stock", symbol: "AMD", side: "BUY", price: 533.10, changePct: 4.02,
    score: 87, confidence: "VERY HIGH", volume: 22804170, relVol: 0.74,
    entry: 533.10, stop: 477.77, targets: [588.43, 625.32, 680.65],
    rsi: 52.5, adx: 23.0, stochK: 79.1,
    ema9: 510.61, ema21: 488.6, ema50: 423.0,
    pivots: { r2: 542.63, r1: 527.55, p: 517.43, s1: 502.35, s2: 492.23 },
    atr: 36.89, week52Pos: 71.2, cmf: 0.132,
    scannedAt: "3:43 PM ET",
  },
  {
    id: "s2", assetType: "stock", symbol: "COIN", side: "SELL", price: 167.18, changePct: 1.37,
    score: 28, confidence: "HIGH", volume: 2373140, relVol: 0.29,
    entry: 167.18, stop: 183.01, targets: [151.35, 140.80, 124.97],
    rsi: 36.4, adx: 22.9, stochK: 49.8,
    ema9: 165.54, ema21: 171.1, ema50: 180.12,
    pivots: { r2: 177.33, r1: 171.12, p: 167.90, s1: 161.69, s2: 158.47 },
    atr: 10.55, week52Pos: 38.6, cmf: -0.175,
    scannedAt: "10:53 AM ET",
  },
  {
    id: "s3", assetType: "stock", symbol: "NVDA", side: "BUY", price: 142.85, changePct: 1.92,
    score: 74, confidence: "HIGH", volume: 184320000, relVol: 1.12,
    entry: 142.85, stop: 134.20, targets: [151.00, 158.40, 167.90],
    rsi: 61.2, adx: 28.4, stochK: 71.5,
    ema9: 139.80, ema21: 135.10, ema50: 128.40,
    pivots: { r2: 146.10, r1: 144.30, p: 141.90, s1: 139.50, s2: 137.10 },
    atr: 4.62, week52Pos: 64.8, cmf: 0.091,
    scannedAt: "2:15 PM ET",
  },
];

const optionSignalsRaw = [
  {
    id: "o1", assetType: "option", symbol: "AAPL", side: "BUY", optionType: "Call",
    underlyingPrice: 211.40, strike: 215, expiry: "2026-07-17", dte: 21,
    score: 81, confidence: "HIGH",
    premium: 4.85, iv: 27.8, ivRank: 42, volume: 8420, openInterest: 31200,
    delta: 0.48, theta: -0.09, gamma: 0.021, vega: 0.14,
    scannedAt: "1:20 PM ET",
  },
  {
    id: "o2", assetType: "option", symbol: "SPY", side: "SELL", optionType: "Put",
    underlyingPrice: 612.40, strike: 600, expiry: "2026-07-03", dte: 7,
    score: 69, confidence: "MODERATE",
    premium: 2.10, iv: 15.4, ivRank: 78, volume: 14200, openInterest: 52800,
    delta: -0.22, theta: 0.11, gamma: 0.018, vega: 0.06,
    scannedAt: "11:05 AM ET",
  },
];

const futuresSignalsRaw = [
  {
    id: "f1", assetType: "futures", symbol: "ES", side: "BUY", price: 6142.25, changePct: 0.41,
    score: 79, confidence: "HIGH", volume: 1284000, relVol: 0.95,
    entry: 6142.25, stop: 6118.00, targets: [6160.00, 6178.50, 6201.00],
    contractMonth: "Sep 2026", pointValue: 50,
    sessionHigh: 6148.75, sessionLow: 6109.50, rsi: 58.2,
    ema9: 6131.40, ema21: 6118.90, atr: 22.10,
    scannedAt: "9:42 AM ET",
  },
  {
    id: "f2", assetType: "futures", symbol: "CL", side: "SELL", price: 71.85, changePct: -0.62,
    score: 64, confidence: "MODERATE", volume: 312000, relVol: 0.81,
    entry: 71.85, stop: 72.90, targets: [70.20, 69.00, 67.40],
    contractMonth: "Aug 2026", pointValue: 1000,
    sessionHigh: 72.40, sessionLow: 71.60, rsi: 41.0,
    ema9: 72.30, ema21: 72.95, atr: 1.28,
    scannedAt: "9:38 AM ET",
  },
];

/* ---------------------------------------------------------
   REASON DERIVATION
   Every reason is computed from the signal's own numbers and
   gated by direction: a BUY only ever surfaces bullish-leaning
   reasons, a SELL only bearish-leaning ones. If a signal has
   too few direction-consistent reasons, it falls back to a
   neutral "mixed signals" note rather than inventing one.
--------------------------------------------------------- */
function deriveStockReasons(sig) {
  const isBuy = sig.side === "BUY";
  const reasons = [];

  // EMA trend structure
  if (isBuy && sig.price > sig.ema50) reasons.push("Price above 50 EMA");
  if (!isBuy && sig.price < sig.ema50) reasons.push("Price below 50 EMA");
  if (isBuy && sig.ema9 > sig.ema21) reasons.push("Short-term EMA trending above long-term (bullish structure)");
  if (!isBuy && sig.ema9 < sig.ema21) reasons.push("Short-term EMA trending below long-term (bearish structure)");

  // RSI momentum (avoid overbought/oversold extremes as a reason to chase)
  if (isBuy && sig.rsi >= 50 && sig.rsi < 70) reasons.push("RSI confirms upward momentum without being overbought");
  if (!isBuy && sig.rsi <= 50 && sig.rsi > 30) reasons.push("RSI confirms downward momentum without being oversold");

  // CMF — money flow direction must match call direction
  if (isBuy && sig.cmf > 0) reasons.push("Strong buying pressure (CMF)");
  if (!isBuy && sig.cmf < 0) reasons.push("Strong selling pressure (CMF)");

  // Relative volume
  if (sig.relVol >= 1) reasons.push(`Volume running ${sig.relVol.toFixed(2)}x average, confirming participation`);

  // ADX trend strength (direction-neutral, just confirms a trend exists)
  if (sig.adx >= 25) reasons.push("ADX confirms a trending (not choppy) market");

  if (reasons.length === 0) {
    reasons.push("Indicators are mixed — score reflects weak directional agreement");
  }
  return reasons.slice(0, 3);
}

function deriveOptionReasons(sig) {
  const isBuyingPremium = sig.side === "BUY"; // buying calls/puts = long premium
  const reasons = [];

  if (isBuyingPremium && sig.ivRank < 50) reasons.push("IV rank below 50 — premium isn't overpriced for buying");
  if (!isBuyingPremium && sig.ivRank >= 50) reasons.push("IV rank elevated — favorable for selling premium");

  if (isBuyingPremium && sig.theta < 0) reasons.push(`Theta decay of ${sig.theta.toFixed(2)}/day is a real cost — sized for ${sig.dte} DTE`);
  if (!isBuyingPremium && sig.theta > 0) reasons.push("Theta decay working in the seller's favor as expiry approaches");

  if (Math.abs(sig.delta) >= 0.4 && Math.abs(sig.delta) <= 0.6) {
    reasons.push("Delta near 0.50 — balanced directional exposure");
  }

  if (reasons.length === 0) {
    reasons.push("Setup is borderline — confirm IV and theta before sizing");
  }
  return reasons.slice(0, 3);
}

function deriveFuturesReasons(sig) {
  const isBuy = sig.side === "BUY";
  const reasons = [];

  if (isBuy && sig.price > sig.sessionHigh) reasons.push("Broke above the prior session high");
  if (!isBuy && sig.price < sig.sessionLow) reasons.push("Broke below the prior session low");
  if (isBuy && sig.rsi >= 50) reasons.push("RSI trending above 50, supporting upside continuation");
  if (!isBuy && sig.rsi <= 50) reasons.push("RSI trending below 50, supporting downside continuation");
  if (isBuy && sig.ema9 > sig.ema21) reasons.push("Short-term EMA above long-term — momentum aligned with the long");
  if (!isBuy && sig.ema9 < sig.ema21) reasons.push("Short-term EMA below long-term — momentum aligned with the short");

  if (reasons.length === 0) {
    reasons.push("Price action is inside the prior session range — lower-conviction setup");
  }
  return reasons.slice(0, 3);
}

const stockSignals = stockSignalsRaw.map((s) => ({ ...s, reasons: deriveStockReasons(s) }));
const optionSignals = optionSignalsRaw.map((s) => ({ ...s, reasons: deriveOptionReasons(s) }));
const futuresSignals = futuresSignalsRaw.map((s) => ({ ...s, reasons: deriveFuturesReasons(s) }));

const allSignals = [...stockSignals, ...optionSignals, ...futuresSignals];

/* ---------------------------------------------------------
   SIGNAL CARD
--------------------------------------------------------- */
function ScoreBadge({ t, score, confidence, side }) {
  const isBuy = side === "BUY";
  const color = isBuy ? t.bull : t.bear;
  return (
    <div style={{ textAlign: "right" }}>
      <div style={{ fontFamily: fontStack.data, fontSize: 18, fontWeight: 700, color }}>{score}/100</div>
      <div style={{ fontFamily: fontStack.display, fontSize: 10, color: t.textMuted, textTransform: "uppercase", letterSpacing: 0.3 }}>
        {confidence}
      </div>
    </div>
  );
}

function ReasonsList({ t, reasons }) {
  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ fontSize: 10.5, color: t.textMuted, fontFamily: fontStack.display, textTransform: "uppercase", letterSpacing: 0.3, marginBottom: 5 }}>
        Key Reasons
      </div>
      {reasons.map((r, i) => (
        <div key={i} style={{ fontSize: 12, color: t.text, fontFamily: fontStack.display, marginBottom: 2 }}>
          • {r}
        </div>
      ))}
    </div>
  );
}

function MetricGrid({ t, items }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginTop: 10 }}>
      {items.map(([label, value]) => (
        <div key={label}>
          <div style={{ fontSize: 10, color: t.textMuted, fontFamily: fontStack.display, textTransform: "uppercase", letterSpacing: 0.2 }}>
            {label}
          </div>
          <div style={{ fontSize: 12.5, color: t.text, fontFamily: fontStack.data, fontWeight: 600, marginTop: 2 }}>{value}</div>
        </div>
      ))}
    </div>
  );
}

function SignalCard({ t, sig, onOpenChart, relatedNews = [], livePrice = null }) {
  const isBuy = sig.side === "BUY";
  const color = isBuy ? t.bull : t.bear;
  const bg = isBuy ? t.bullSoft : t.bearSoft;
  const topNews = relatedNews[0];
  const hasLivePrice = sig.assetType === "stock" && livePrice && livePrice.price != null;
  const priceDrift = hasLivePrice ? livePrice.price - sig.price : null;

  return (
    <div
      style={{
        background: t.panel,
        border: `1px solid ${t.border}`,
        borderLeft: `3px solid ${color}`,
        borderRadius: 10,
        padding: "16px 18px",
        marginBottom: 14,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span
              style={{ fontFamily: fontStack.data, fontWeight: 700, fontSize: 18, color: t.text, cursor: "pointer" }}
              onClick={() => onOpenChart(sig.symbol)}
            >
              {sig.symbol}
            </span>
            <span style={{ ...pillStyle(t, color, bg) }}>{sig.side}</span>
            <AssetTypeBadge t={t} type={sig.assetType} />
            {sig.assetType === "option" && (
              <span style={pillStyle(t, t.textMuted, t.elevated)}>{sig.optionType}</span>
            )}
          </div>
          <div style={{ fontFamily: fontStack.data, fontSize: 13, color: t.textMuted, marginTop: 6 }}>
            {sig.assetType === "option" ? (
              <>${sig.underlyingPrice.toFixed(2)} underlying · ${sig.strike} strike · {sig.dte} DTE</>
            ) : (
              <>
                <span style={{ color: t.textFaint }}>Scanned at ${sig.price.toFixed(2)}</span>{" "}
                <span style={{ color: sig.changePct >= 0 ? t.bull : t.bear }}>
                  {sig.changePct >= 0 ? "+" : ""}{sig.changePct.toFixed(2)}%
                </span>
                {hasLivePrice && (
                  <>
                    {" · "}
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: t.bull }}>
                      <span style={{ width: 5, height: 5, borderRadius: "50%", background: t.bull, display: "inline-block" }} />
                      Now ${livePrice.price.toFixed(2)}
                    </span>
                    {Math.abs(priceDrift) > 0.01 && (
                      <span style={{ color: t.textFaint }}>
                        {" "}({priceDrift >= 0 ? "+" : ""}{priceDrift.toFixed(2)} since scan)
                      </span>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        </div>
        <ScoreBadge t={t} score={sig.score} confidence={sig.confidence} side={sig.side} />
      </div>

      {/* Asset-type specific metric blocks */}
      {sig.assetType === "stock" && (
        <>
          <MetricGrid
            t={t}
            items={[
              ["Entry", `$${sig.entry.toFixed(2)}`],
              ["Stop Loss", `$${sig.stop.toFixed(2)}`],
              ["R:R", calcRR({ entry: sig.entry, stop: sig.stop, target: sig.targets[0] }).toFixed(2)],
              ["T1 / T2 / T3", `${sig.targets[0]} / ${sig.targets[1]} / ${sig.targets[2]}`],
              ["Volume", `${(sig.volume / 1e6).toFixed(1)}M (${sig.relVol.toFixed(2)}x avg)`],
              ["RSI / ADX / Stoch", `${sig.rsi} / ${sig.adx} / ${sig.stochK}`],
              ["EMA 9/21/50", `${sig.ema9} / ${sig.ema21} / ${sig.ema50}`],
              ["Pivot (P)", `$${sig.pivots.p.toFixed(2)}`],
              ["ATR(14)", `$${sig.atr.toFixed(2)}`],
              ["52-Wk Position", `${sig.week52Pos.toFixed(1)}%`],
              ["CMF", sig.cmf.toFixed(3)],
            ]}
          />
        </>
      )}

      {sig.assetType === "option" && (
        <MetricGrid
          t={t}
          items={[
            ["Premium", `$${sig.premium.toFixed(2)}`],
            ["IV / IV Rank", `${sig.iv}% / ${sig.ivRank}`],
            ["Delta", sig.delta.toFixed(2)],
            ["Theta", sig.theta.toFixed(2)],
            ["Gamma", sig.gamma.toFixed(3)],
            ["Vega", sig.vega.toFixed(2)],
            ["Volume", sig.volume.toLocaleString()],
            ["Open Interest", sig.openInterest.toLocaleString()],
            ["Expiry", fmtDate(sig.expiry)],
          ]}
        />
      )}

      {sig.assetType === "futures" && (
        <MetricGrid
          t={t}
          items={[
            ["Entry", `$${sig.entry.toFixed(2)}`],
            ["Stop Loss", `$${sig.stop.toFixed(2)}`],
            ["R:R", calcRR({ entry: sig.entry, stop: sig.stop, target: sig.targets[0] }).toFixed(2)],
            ["T1 / T2 / T3", `${sig.targets[0]} / ${sig.targets[1]} / ${sig.targets[2]}`],
            ["Contract", `${sig.contractMonth} · $${sig.pointValue}/pt`],
            ["Session Hi/Lo", `${sig.sessionHigh} / ${sig.sessionLow}`],
            ["RSI", sig.rsi],
            ["EMA 9/21", `${sig.ema9} / ${sig.ema21}`],
            ["ATR(14)", sig.atr.toFixed(2)],
          ]}
        />
      )}

      <ReasonsList t={t} reasons={sig.reasons} />

      {topNews && (
        <div
          style={{
            marginTop: 10,
            display: "flex",
            alignItems: "center",
            gap: 8,
            background: t.elevated,
            borderRadius: 7,
            padding: "8px 10px",
          }}
        >
          <span style={{ ...pillStyle(t, t.accent, t.accentSoft), flexShrink: 0 }}>News</span>
          <a
            href={topNews.url}
            target="_blank"
            rel="noopener noreferrer"
            style={{ fontSize: 12, color: t.text, fontFamily: fontStack.display, lineHeight: 1.3, textDecoration: "none" }}
          >
            {topNews.headline}
          </a>
        </div>
      )}

      <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${t.border}`, fontSize: 10.5, color: t.textFaint, fontFamily: fontStack.display }}>
        Signal generated {sig.scannedAt} · Not financial advice
      </div>
    </div>
  );
}

/* ---------------------------------------------------------
   ALERTS / SCANNER PAGE
--------------------------------------------------------- */
function AlertsPage({ t }) {
  const [assetTab, setAssetTab] = useState("all");
  const [sideFilter, setSideFilter] = useState("all");
  const [minScore, setMinScore] = useState(0);
  const [chartSymbol, setChartSymbol] = useState(null);
  const [lastScan, setLastScan] = useState(new Date());

  // Simulated scan timer — fixed watchlist, scanned on an interval
  useEffect(() => {
    const interval = setInterval(() => setLastScan(new Date()), 60000);
    return () => clearInterval(interval);
  }, []);

  // Live news catalysts for the stock signals on this page (options/futures
  // tickers like underlying symbols or contract codes aren't covered by the
  // news endpoint the same way, so this only fetches for stock-type signals).
  const stockSignalSymbols = useMemo(() => [...new Set(stockSignals.map((s) => s.symbol))], []);
  const { newsBySymbol } = useLiveNews(stockSignalSymbols);

  // Live current prices, shown alongside each signal's original scanned
  // price so the drift between "when this fired" and "right now" is visible
  // rather than silently replacing one frozen number with another.
  const { quotes: liveQuotes } = useLiveQuotes(stockSignalSymbols);

  const tabs = [
    { key: "all", label: "All" },
    { key: "stock", label: "Stocks" },
    { key: "option", label: "Options" },
    { key: "futures", label: "Futures" },
  ];

  const filtered = allSignals.filter((sig) => {
    if (assetTab !== "all" && sig.assetType !== assetTab) return false;
    if (sideFilter !== "all" && sig.side !== sideFilter) return false;
    if (sig.score < minScore) return false;
    return true;
  });

  return (
    <div style={{ padding: 24 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <TabBar t={t} tabs={tabs} active={assetTab} onChange={setAssetTab} />
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: fontStack.data, fontSize: 11.5, color: t.bull }}>
          <span style={{ width: 6, height: 6, borderRadius: "50%", background: t.bull, display: "inline-block" }} />
          Last scan: {lastScan.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: MARKET_TZ })} ET
        </div>
      </div>

      <div style={{ display: "flex", gap: 10, marginBottom: 18, alignItems: "center" }}>
        <select
          value={sideFilter}
          onChange={(e) => setSideFilter(e.target.value)}
          style={{
            background: t.elevated, border: `1px solid ${t.border}`, borderRadius: 7,
            padding: "7px 10px", color: t.text, fontFamily: fontStack.data, fontSize: 12.5, outline: "none",
          }}
        >
          <option value="all">All Signals</option>
          <option value="BUY">Buy Only</option>
          <option value="SELL">Sell Only</option>
        </select>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 12, color: t.textMuted, fontFamily: fontStack.display }}>Min score</span>
          <input
            type="range"
            min={0}
            max={100}
            value={minScore}
            onChange={(e) => setMinScore(parseInt(e.target.value))}
            style={{ width: 100 }}
          />
          <span style={{ fontSize: 12, color: t.text, fontFamily: fontStack.data, minWidth: 28 }}>{minScore}</span>
        </div>
      </div>

      <div style={{ maxWidth: 640 }}>
        {filtered.length === 0 ? (
          <div style={{ color: t.textMuted, fontFamily: fontStack.display, fontSize: 13, padding: 32, textAlign: "center" }}>
            No signals match this filter.
          </div>
        ) : (
          filtered.map((sig) => (
            <SignalCard
              key={sig.id}
              t={t}
              sig={sig}
              onOpenChart={setChartSymbol}
              relatedNews={newsBySymbol[sig.symbol] || []}
              livePrice={liveQuotes[sig.symbol] || null}
            />
          ))
        )}
      </div>

      {chartSymbol && (
        <div
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50 }}
          onClick={() => setChartSymbol(null)}
        >
          <div onClick={(e) => e.stopPropagation()} style={{ width: 520, background: t.panel, border: `1px solid ${t.border}`, borderRadius: 12, padding: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <span style={{ fontFamily: fontStack.data, fontWeight: 700, fontSize: 16, color: t.text }}>{chartSymbol}</span>
              <button onClick={() => setChartSymbol(null)} style={{ background: "none", border: "none", cursor: "pointer", color: t.textMuted }}>
                <X size={18} />
              </button>
            </div>
            <TradingViewWidget symbol={chartSymbol} dark={t.canvas === themes.dark.canvas} />
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------
   TRADE CALENDAR
--------------------------------------------------------- */
function groupTradesByDay(trades) {
  const map = {};
  trades.forEach((tr) => {
    if (tr.pnl == null || !tr.exitDate) return; // only closed trades land on the calendar
    const key = tr.exitDate; // YYYY-MM-DD
    if (!map[key]) map[key] = [];
    map[key].push(tr);
  });
  return map;
}

const assetTypeDotColor = (t, type) => {
  if (type === "stock") return t.accent;
  if (type === "option") return t.warn;
  return t.bull; // futures
};

function CalendarDayCell({ t, date, dayTrades, view, isToday, onClick }) {
  const hasTrades = dayTrades && dayTrades.length > 0;
  const dayPnl = hasTrades ? dayTrades.reduce((sum, tr) => sum + tr.pnl, 0) : null;
  const isPos = dayPnl != null && dayPnl >= 0;

  const bg = !hasTrades ? "transparent" : isPos ? t.bullSoft : t.bearSoft;
  const borderColor = !hasTrades ? t.border : isPos ? t.bull : t.bear;

  const assetTypesPresent = hasTrades ? [...new Set(dayTrades.map((tr) => tr.assetType))] : [];

  return (
    <div
      onClick={() => hasTrades && onClick(date, dayTrades)}
      style={{
        border: `1px solid ${hasTrades ? borderColor : t.border}`,
        background: bg,
        borderRadius: 8,
        padding: "8px 10px",
        minHeight: 64,
        cursor: hasTrades ? "pointer" : "default",
        opacity: date ? 1 : 0,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        position: "relative",
      }}
    >
      {date && (
        <>
          <div
            style={{
              fontSize: 11.5,
              fontFamily: fontStack.data,
              color: isToday ? t.accent : t.textMuted,
              fontWeight: isToday ? 700 : 500,
            }}
          >
            {date.getDate()}
          </div>

          {view === "pnl" && hasTrades && (
            <div
              style={{
                fontSize: 12.5,
                fontFamily: fontStack.data,
                fontWeight: 700,
                color: isPos ? t.bull : t.bear,
              }}
            >
              {fmtMoney(dayPnl)}
            </div>
          )}

          {view === "events" && hasTrades && (
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ fontSize: 11.5, fontFamily: fontStack.data, color: t.text, fontWeight: 600 }}>
                {dayTrades.length} trade{dayTrades.length > 1 ? "s" : ""}
              </div>
              <div style={{ display: "flex", gap: 3 }}>
                {assetTypesPresent.map((type) => (
                  <span
                    key={type}
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: "50%",
                      background: assetTypeDotColor(t, type),
                      display: "inline-block",
                    }}
                  />
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function DayDetailPanel({ t, date, dayTrades, onClose }) {
  const totalPnl = dayTrades.reduce((sum, tr) => sum + tr.pnl, 0);
  return (
    <div
      style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50 }}
      onClick={onClose}
    >
      <div onClick={(e) => e.stopPropagation()} style={{ width: 420, maxHeight: "80vh", overflowY: "auto", background: t.panel, border: `1px solid ${t.border}`, borderRadius: 12, padding: 22 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <div>
            <div style={{ fontFamily: fontStack.display, fontWeight: 700, fontSize: 16, color: t.text }}>
              {date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
            </div>
            <div style={{ fontFamily: fontStack.data, fontSize: 18, fontWeight: 700, color: totalPnl >= 0 ? t.bull : t.bear, marginTop: 4 }}>
              {fmtMoney(totalPnl)}
            </div>
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: t.textMuted }}>
            <X size={18} />
          </button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {dayTrades.map((tr) => (
            <div key={tr.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 10px", background: t.elevated, borderRadius: 7 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontFamily: fontStack.data, fontWeight: 700, fontSize: 13, color: t.text }}>{tr.symbol}</span>
                <SideTag t={t} side={tr.side} />
                <AssetTypeBadge t={t} type={tr.assetType} />
              </div>
              <span style={{ fontFamily: fontStack.data, fontSize: 13, fontWeight: 700, color: tr.pnl >= 0 ? t.bull : t.bear }}>
                {fmtMoney(tr.pnl)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function CalendarPage({ t, trades }) {
  const [view, setView] = useState("pnl");
  const [cursor, setCursor] = useState(new Date(2026, 5, 1)); // June 2026
  const [selectedDay, setSelectedDay] = useState(null);

  const byDay = useMemo(() => groupTradesByDay(trades), [trades]);

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const firstOfMonth = new Date(year, month, 1);
  const startWeekday = firstOfMonth.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const cells = [];
  for (let i = 0; i < startWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));

  const todayKey = todayInMarketTz();
  const monthLabel = cursor.toLocaleDateString("en-US", { month: "long", year: "numeric" });

  const monthTrades = Object.entries(byDay).filter(([key]) => key.startsWith(`${year}-${String(month + 1).padStart(2, "0")}`));
  const monthPnl = monthTrades.reduce((sum, [, dayTr]) => sum + dayTr.reduce((s, tr) => s + tr.pnl, 0), 0);
  const winDays = monthTrades.filter(([, dayTr]) => dayTr.reduce((s, tr) => s + tr.pnl, 0) >= 0).length;

  return (
    <div style={{ padding: 24 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <TabBar
          t={t}
          tabs={[{ key: "pnl", label: "PNL" }, { key: "events", label: "Events" }]}
          active={view}
          onChange={setView}
        />
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <button onClick={() => setCursor(new Date(year, month - 1, 1))} style={{ background: t.elevated, border: `1px solid ${t.border}`, borderRadius: 6, padding: 6, cursor: "pointer", color: t.text, display: "flex" }}>
            <ChevronLeft size={15} />
          </button>
          <span style={{ fontFamily: fontStack.display, fontWeight: 600, fontSize: 14, color: t.text, minWidth: 130, textAlign: "center" }}>
            {monthLabel}
          </span>
          <button onClick={() => setCursor(new Date(year, month + 1, 1))} style={{ background: t.elevated, border: `1px solid ${t.border}`, borderRadius: 6, padding: 6, cursor: "pointer", color: t.text, display: "flex" }}>
            <ChevronRight size={15} />
          </button>
        </div>
      </div>

      <div style={{ display: "flex", gap: 14, marginBottom: 16 }}>
        <StatCard t={t} label="MONTH P&L" value={fmtMoney(monthPnl)} trend={monthPnl >= 0 ? "up" : "down"} />
        <StatCard t={t} label="TRADING DAYS" value={monthTrades.length} />
        <StatCard t={t} label="WIN DAYS" value={`${winDays}/${monthTrades.length || 0}`} />
      </div>

      <Panel t={t}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 6, marginBottom: 8 }}>
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
            <div key={d} style={{ fontSize: 10.5, color: t.textMuted, fontFamily: fontStack.display, textTransform: "uppercase", letterSpacing: 0.3, textAlign: "center" }}>
              {d}
            </div>
          ))}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 6 }}>
          {cells.map((date, i) => {
            const key = date ? localDateKey(date) : `empty-${i}`;
            const dayTrades = date ? byDay[key] : null;
            return (
              <CalendarDayCell
                key={key}
                t={t}
                date={date}
                dayTrades={dayTrades}
                view={view}
                isToday={key === todayKey}
                onClick={(d, tr) => setSelectedDay({ date: d, trades: tr })}
              />
            );
          })}
        </div>
      </Panel>

      {view === "events" && (
        <div style={{ display: "flex", gap: 14, marginTop: 12, fontSize: 11.5, color: t.textMuted, fontFamily: fontStack.display }}>
          <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: t.accent, display: "inline-block" }} /> Stock
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: t.warn, display: "inline-block" }} /> Option
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: t.bull, display: "inline-block" }} /> Futures
          </span>
        </div>
      )}

      {selectedDay && (
        <DayDetailPanel t={t} date={selectedDay.date} dayTrades={selectedDay.trades} onClose={() => setSelectedDay(null)} />
      )}
    </div>
  );
}

/* ---------------------------------------------------------
   NEWS — SAMPLE HEADLINES (curated for demo reliability,
   not a live feed; swap in a real news API later)
--------------------------------------------------------- */
/* ---------------------------------------------------------
   LIVE NEWS DATA LAYER
   Same pattern as useLiveQuotes — one place that knows how to
   fetch real news, everything else just calls useLiveNews().
   No sentiment tagging: Finnhub's free tier doesn't score
   sentiment, and guessing it from headline keywords would be
   exactly the kind of "looks real but isn't" shortcut this
   project has been built to avoid. Headlines are shown as-is.
--------------------------------------------------------- */
async function fetchNews(symbol) {
  const res = await fetch(`${BACKEND_URL}/api/news/${encodeURIComponent(symbol)}`);
  if (!res.ok) throw new Error(`News fetch failed for ${symbol}: ${res.status}`);
  const data = await res.json();
  return data.items || [];
}

function useLiveNews(symbols, { pollMs = 5 * 60 * 1000 } = {}) {
  const [newsBySymbol, setNewsBySymbol] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function loadAll() {
      try {
        const results = await Promise.all(
          symbols.map(async (sym) => {
            try {
              const items = await fetchNews(sym);
              return [sym, items];
            } catch (e) {
              // One symbol's news failing shouldn't blank the whole feed
              return [sym, []];
            }
          })
        );
        if (cancelled) return;
        setNewsBySymbol(Object.fromEntries(results));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadAll();
    const interval = setInterval(loadAll, pollMs);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbols.join(","), pollMs]);

  // Flattened, de-duplicated, newest-first across all watched symbols
  const allItems = useMemo(() => {
    const seen = new Set();
    const flat = Object.values(newsBySymbol).flat();
    const deduped = flat.filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
    return deduped.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  }, [newsBySymbol]);

  return { newsBySymbol, allItems, loading };
}

function timeAgo(timestamp) {
  if (!timestamp) return "";
  const diffMs = Date.now() - timestamp;
  const hrs = Math.floor(diffMs / (1000 * 60 * 60));
  if (hrs < 1) return "Just now";
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

/* ---------------------------------------------------------
   NEWS PAGE
--------------------------------------------------------- */
function NewsCard({ t, item, onSymbolClick }) {
  return (
    <div
      style={{
        background: t.panel,
        border: `1px solid ${t.border}`,
        borderRadius: 10,
        padding: "14px 16px",
        marginBottom: 10,
      }}
    >
      <a
        href={item.url}
        target="_blank"
        rel="noopener noreferrer"
        style={{
          fontFamily: fontStack.display,
          fontSize: 13.5,
          color: t.text,
          lineHeight: 1.4,
          textDecoration: "none",
          display: "block",
        }}
      >
        {item.headline}
      </a>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10 }}>
        <span
          onClick={() => onSymbolClick && onSymbolClick(item.symbol)}
          style={{
            fontFamily: fontStack.data,
            fontWeight: 700,
            fontSize: 11.5,
            color: t.accent,
            background: t.accentSoft,
            padding: "2px 7px",
            borderRadius: 5,
            cursor: onSymbolClick ? "pointer" : "default",
          }}
        >
          {item.symbol}
        </span>
        <span style={{ fontSize: 11.5, color: t.textFaint, fontFamily: fontStack.display }}>
          {item.source} · {timeAgo(item.timestamp)}
        </span>
      </div>
    </div>
  );
}

function NewsPage({ t }) {
  const [symbolFilter, setSymbolFilter] = useState(null);

  const stockSymbols = useMemo(() => watchlist.filter((w) => w.assetType === "stock").map((w) => w.symbol), []);
  const { newsBySymbol, allItems, loading } = useLiveNews(stockSymbols);

  const filtered = useMemo(() => {
    if (!symbolFilter) return allItems;
    return allItems.filter((n) => n.symbol === symbolFilter);
  }, [allItems, symbolFilter]);

  return (
    <div style={{ padding: 24 }}>
      <div style={{ display: "flex", gap: 18 }}>
        <div style={{ flex: 1.4 }}>
          <div style={{ display: "flex", gap: 10, marginBottom: 16, alignItems: "center" }}>
            <span style={{ fontSize: 11.5, color: t.textFaint, fontFamily: fontStack.display }}>
              {loading ? "Loading live headlines…" : `${allItems.length} headlines from the last 7 days`}
            </span>

            {symbolFilter && (
              <button
                onClick={() => setSymbolFilter(null)}
                style={{
                  display: "flex", alignItems: "center", gap: 4,
                  background: t.accentSoft, color: t.accent, border: "none", borderRadius: 7,
                  padding: "6px 10px", fontFamily: fontStack.data, fontSize: 12, fontWeight: 700, cursor: "pointer",
                }}
              >
                {symbolFilter} <X size={12} />
              </button>
            )}
          </div>

          {filtered.length === 0 ? (
            <div style={{ color: t.textMuted, fontFamily: fontStack.display, fontSize: 13, padding: 32, textAlign: "center" }}>
              {loading ? "Fetching headlines…" : "No headlines found."}
            </div>
          ) : (
            filtered.map((item) => (
              <NewsCard key={item.id} t={t} item={item} onSymbolClick={setSymbolFilter} />
            ))
          )}
        </div>

        <div style={{ flex: 1, maxWidth: 280 }}>
          <Panel t={t} title="By Symbol">
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {stockSymbols.map((sym) => {
                const count = (newsBySymbol[sym] || []).length;
                return (
                  <button
                    key={sym}
                    onClick={() => setSymbolFilter(symbolFilter === sym ? null : sym)}
                    style={{
                      display: "flex", justifyContent: "space-between", alignItems: "center",
                      background: symbolFilter === sym ? t.accentSoft : "transparent",
                      border: "none", borderRadius: 6, padding: "8px 10px", cursor: "pointer", width: "100%", textAlign: "left",
                    }}
                  >
                    <span style={{ fontFamily: fontStack.data, fontWeight: 700, fontSize: 13, color: symbolFilter === sym ? t.accent : t.text }}>
                      {sym}
                    </span>
                    <span style={{ fontFamily: fontStack.data, fontSize: 11.5, color: t.textMuted }}>{count}</span>
                  </button>
                );
              })}
            </div>
          </Panel>

          <div style={{ marginTop: 14, fontSize: 11, color: t.textFaint, fontFamily: fontStack.display, lineHeight: 1.5 }}>
            Live headlines for your watchlist's stock symbols, refreshed every 5 minutes. Options/futures symbols don't have a news feed wired up yet.
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------
   WATCHLIST / SETTINGS PAGE
--------------------------------------------------------- */
function Toggle({ t, checked, onChange }) {
  return (
    <button
      onClick={() => onChange(!checked)}
      style={{
        width: 38,
        height: 22,
        borderRadius: 11,
        border: "none",
        background: checked ? t.accent : t.elevated,
        position: "relative",
        cursor: "pointer",
        flexShrink: 0,
        transition: "background 0.15s",
      }}
    >
      <span
        style={{
          position: "absolute",
          top: 2,
          left: checked ? 18 : 2,
          width: 18,
          height: 18,
          borderRadius: "50%",
          background: "#fff",
          transition: "left 0.15s",
        }}
      />
    </button>
  );
}

function SettingsRow({ t, label, sub, children }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 0", borderBottom: `1px solid ${t.border}` }}>
      <div>
        <div style={{ fontSize: 13.5, color: t.text, fontFamily: fontStack.display, fontWeight: 500 }}>{label}</div>
        {sub && <div style={{ fontSize: 12, color: t.textMuted, fontFamily: fontStack.display, marginTop: 2 }}>{sub}</div>}
      </div>
      {children}
    </div>
  );
}

const initialWatchlistConfig = {
  stock: ["AMD", "COIN", "NVDA", "SPY", "TSLA", "AAPL"],
  option: [
    { symbol: "AAPL", optionType: "Call", strike: 215, expiry: "2026-07-17" },
    { symbol: "SPY", optionType: "Put", strike: 600, expiry: "2026-07-03" },
  ],
  futures: ["ES", "CL", "GC"],
};

function WatchlistPage({ t, resetTrades, tradeCount }) {
  const [assetTab, setAssetTab] = useState("stock");
  const [config, setConfig] = useState(initialWatchlistConfig);
  const [newSymbol, setNewSymbol] = useState("");
  const [newOption, setNewOption] = useState({ symbol: "", optionType: "Call", strike: "", expiry: "" });
  const [scanFreq, setScanFreq] = useState(15);
  const [smsEnabled, setSmsEnabled] = useState(true);
  const [emailEnabled, setEmailEnabled] = useState(true);
  const [phone, setPhone] = useState("(555) 010-2284");
  const [email, setEmail] = useState("trader@example.com");

  const tabs = [
    { key: "stock", label: "Stocks" },
    { key: "option", label: "Options" },
    { key: "futures", label: "Futures" },
  ];

  const inputStyle = {
    background: t.elevated, border: `1px solid ${t.border}`, borderRadius: 6,
    padding: "7px 10px", color: t.text, fontFamily: fontStack.data, fontSize: 12.5, outline: "none",
  };

  function addSimpleSymbol() {
    const sym = newSymbol.trim().toUpperCase();
    if (!sym) return;
    if (assetTab === "futures" && !FUTURES_SPECS[sym]) {
      // still allow it, just note no known spec
    }
    setConfig((c) => ({ ...c, [assetTab]: [...new Set([...c[assetTab], sym])] }));
    setNewSymbol("");
  }

  function removeSimpleSymbol(sym) {
    setConfig((c) => ({ ...c, [assetTab]: c[assetTab].filter((s) => s !== sym) }));
  }

  function addOption() {
    if (!newOption.symbol || !newOption.strike || !newOption.expiry) return;
    setConfig((c) => ({
      ...c,
      option: [...c.option, { ...newOption, symbol: newOption.symbol.toUpperCase(), strike: parseFloat(newOption.strike) }],
    }));
    setNewOption({ symbol: "", optionType: "Call", strike: "", expiry: "" });
  }

  function removeOption(idx) {
    setConfig((c) => ({ ...c, option: c.option.filter((_, i) => i !== idx) }));
  }

  return (
    <div style={{ padding: 24 }}>
      <div style={{ display: "flex", gap: 18 }}>
        {/* Watchlist management */}
        <div style={{ flex: 1.3 }}>
          <Panel t={t} title="Watchlist">
            <TabBar t={t} tabs={tabs} active={assetTab} onChange={setAssetTab} />

            <div style={{ marginTop: 16 }}>
              {assetTab !== "option" ? (
                <>
                  <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
                    <input
                      style={{ ...inputStyle, flex: 1 }}
                      placeholder={assetTab === "futures" ? "Symbol (e.g. ES, CL, GC)" : "Symbol (e.g. AAPL)"}
                      value={newSymbol}
                      onChange={(e) => setNewSymbol(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && addSimpleSymbol()}
                    />
                    <button
                      onClick={addSimpleSymbol}
                      style={{ background: t.accent, color: "#fff", border: "none", borderRadius: 6, padding: "0 14px", fontFamily: fontStack.display, fontWeight: 600, fontSize: 12.5, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}
                    >
                      <Plus size={14} /> Add
                    </button>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    {config[assetTab].map((sym) => (
                      <div key={sym} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 4px", borderBottom: `1px solid ${t.border}` }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <span style={{ fontFamily: fontStack.data, fontWeight: 700, fontSize: 13, color: t.text }}>{sym}</span>
                          {assetTab === "futures" && FUTURES_SPECS[sym] && (
                            <span style={{ fontSize: 11.5, color: t.textMuted, fontFamily: fontStack.display }}>
                              {FUTURES_SPECS[sym].name} · ${FUTURES_SPECS[sym].pointValue}/pt
                            </span>
                          )}
                        </div>
                        <button onClick={() => removeSimpleSymbol(sym)} style={{ background: "none", border: "none", cursor: "pointer", color: t.textFaint }}>
                          <X size={14} />
                        </button>
                      </div>
                    ))}
                    {config[assetTab].length === 0 && (
                      <div style={{ color: t.textMuted, fontSize: 13, fontFamily: fontStack.display, padding: "8px 4px" }}>No symbols yet.</div>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 14 }}>
                    <input style={inputStyle} placeholder="Symbol" value={newOption.symbol} onChange={(e) => setNewOption((o) => ({ ...o, symbol: e.target.value }))} />
                    <select style={inputStyle} value={newOption.optionType} onChange={(e) => setNewOption((o) => ({ ...o, optionType: e.target.value }))}>
                      <option value="Call">Call</option>
                      <option value="Put">Put</option>
                    </select>
                    <input style={inputStyle} placeholder="Strike" value={newOption.strike} onChange={(e) => setNewOption((o) => ({ ...o, strike: e.target.value }))} />
                    <input type="date" style={inputStyle} value={newOption.expiry} onChange={(e) => setNewOption((o) => ({ ...o, expiry: e.target.value }))} />
                    <button
                      onClick={addOption}
                      style={{ gridColumn: "1 / -1", background: t.accent, color: "#fff", border: "none", borderRadius: 6, padding: "8px 0", fontFamily: fontStack.display, fontWeight: 600, fontSize: 12.5, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 4 }}
                    >
                      <Plus size={14} /> Add Option
                    </button>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    {config.option.map((opt, i) => (
                      <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 4px", borderBottom: `1px solid ${t.border}` }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ fontFamily: fontStack.data, fontWeight: 700, fontSize: 13, color: t.text }}>{opt.symbol}</span>
                          <span style={{ fontSize: 12, color: t.textMuted, fontFamily: fontStack.data }}>
                            {opt.optionType} ${opt.strike} · exp {fmtDate(opt.expiry)}
                          </span>
                        </div>
                        <button onClick={() => removeOption(i)} style={{ background: "none", border: "none", cursor: "pointer", color: t.textFaint }}>
                          <X size={14} />
                        </button>
                      </div>
                    ))}
                    {config.option.length === 0 && (
                      <div style={{ color: t.textMuted, fontSize: 13, fontFamily: fontStack.display, padding: "8px 4px" }}>No option positions yet.</div>
                    )}
                  </div>
                </>
              )}
            </div>
          </Panel>
        </div>

        {/* Scan + alert settings */}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 18 }}>
          <Panel t={t} title="Scan Settings">
            <SettingsRow t={t} label="Scan frequency" sub="How often the scanner checks your watchlist">
              <select
                value={scanFreq}
                onChange={(e) => setScanFreq(parseInt(e.target.value))}
                style={inputStyle}
              >
                <option value={5}>Every 5 min</option>
                <option value={15}>Every 15 min</option>
                <option value={30}>Every 30 min</option>
                <option value={60}>Every hour</option>
              </select>
            </SettingsRow>
            <SettingsRow t={t} label="Market hours only" sub="Pause scanning outside 9:30am–4pm ET">
              <Toggle t={t} checked={true} onChange={() => {}} />
            </SettingsRow>
          </Panel>

          <Panel t={t} title="Alert Channels">
            <SettingsRow t={t} label="SMS alerts" sub="Sent via Twilio">
              <Toggle t={t} checked={smsEnabled} onChange={setSmsEnabled} />
            </SettingsRow>
            {smsEnabled && (
              <div style={{ padding: "10px 0" }}>
                <input style={{ ...inputStyle, width: "100%" }} value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
            )}
            <SettingsRow t={t} label="Email alerts" sub="Sent via Resend">
              <Toggle t={t} checked={emailEnabled} onChange={setEmailEnabled} />
            </SettingsRow>
            {emailEnabled && (
              <div style={{ padding: "10px 0" }}>
                <input style={{ ...inputStyle, width: "100%" }} value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
            )}
          </Panel>

          <Panel t={t} title="Alert Threshold">
            <SettingsRow t={t} label="Minimum signal score" sub="Only notify above this score">
              <select style={inputStyle} defaultValue={60}>
                <option value={40}>40+</option>
                <option value={60}>60+</option>
                <option value={75}>75+</option>
                <option value={85}>85+ (high conviction only)</option>
              </select>
            </SettingsRow>
          </Panel>

          {resetTrades && <DemoDataPanel t={t} resetTrades={resetTrades} tradeCount={tradeCount} />}
        </div>
      </div>
    </div>
  );
}

function DemoDataPanel({ t, resetTrades, tradeCount }) {
  const [confirming, setConfirming] = useState(false);

  return (
    <Panel t={t} title="Demo Data">
      <SettingsRow t={t} label="Logged trades" sub={`${tradeCount} trade${tradeCount === 1 ? "" : "s"} saved on this device`}>
        {!confirming ? (
          <button
            onClick={() => setConfirming(true)}
            style={{
              background: t.elevated, border: `1px solid ${t.border}`, borderRadius: 6,
              padding: "7px 12px", color: t.textMuted, fontFamily: fontStack.display, fontSize: 12.5, fontWeight: 600, cursor: "pointer",
            }}
          >
            Reset to demo data
          </button>
        ) : (
          <div style={{ display: "flex", gap: 6 }}>
            <button
              onClick={() => {
                resetTrades();
                setConfirming(false);
              }}
              style={{
                background: t.bear, border: "none", borderRadius: 6,
                padding: "7px 12px", color: "#fff", fontFamily: fontStack.display, fontSize: 12.5, fontWeight: 600, cursor: "pointer",
              }}
            >
              Confirm reset
            </button>
            <button
              onClick={() => setConfirming(false)}
              style={{
                background: "transparent", border: `1px solid ${t.border}`, borderRadius: 6,
                padding: "7px 12px", color: t.textMuted, fontFamily: fontStack.display, fontSize: 12.5, fontWeight: 600, cursor: "pointer",
              }}
            >
              Cancel
            </button>
          </div>
        )}
      </SettingsRow>
      <div style={{ fontSize: 11, color: t.textFaint, fontFamily: fontStack.display, marginTop: 8, lineHeight: 1.5 }}>
        Trades are saved on this device only. Resetting clears anything logged since the demo data and restores the original sample trades — useful for starting fresh before a pitch.
      </div>
    </Panel>
  );
}

/* ---------------------------------------------------------
   PERSISTENCE (localStorage)
   Demo-scoped: trades survive a page refresh on this computer/
   browser, which is what matters for a live pitch. Not a real
   database — switching to one later would only mean replacing
   these two functions, not touching any component that uses
   trades/addTrade.
--------------------------------------------------------- */
const TRADES_STORAGE_KEY = "tradeline_trades_v1";

function loadStoredTrades() {
  try {
    const raw = localStorage.getItem(TRADES_STORAGE_KEY);
    if (!raw) return journalTrades; // first-ever load, no saved data yet
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return journalTrades; // corrupted/unexpected shape
    return parsed;
  } catch (e) {
    // Bad JSON, browser storage disabled, or anything else going wrong —
    // fail safe to the seed data rather than crashing the whole app.
    console.warn("Could not load saved trades, starting fresh:", e.message);
    return journalTrades;
  }
}

function saveTradesToStorage(trades) {
  try {
    localStorage.setItem(TRADES_STORAGE_KEY, JSON.stringify(trades));
  } catch (e) {
    console.warn("Could not save trades (storage may be full or disabled):", e.message);
  }
}

/* ---------------------------------------------------------
   APP
--------------------------------------------------------- */
export default function App() {
  const [active, setActive] = useState("dashboard");
  const [themeMode, setThemeMode] = useState("dark");
  const [trades, setTrades] = useState(loadStoredTrades);
  const t = themes[themeMode];

  // Persist on every change. Runs after loadStoredTrades on mount too,
  // which just re-saves what was already there — harmless.
  useEffect(() => {
    saveTradesToStorage(trades);
  }, [trades]);

  const addTrade = (trade) => setTrades((prev) => [trade, ...prev]);
  const resetTrades = () => {
    setTrades(journalTrades);
    saveTradesToStorage(journalTrades);
  };

  const pageTitle = navItems.find((n) => n.key === active)?.label || "Dashboard";

  return (
    <div
      style={{
        display: "flex",
        height: "100vh",
        background: t.canvas,
        fontFamily: fontStack.display,
        overflow: "hidden",
      }}
    >
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&display=swap');
        * { box-sizing: border-box; }
        body { margin: 0; }
        ::-webkit-scrollbar { width: 8px; height: 8px; }
        ::-webkit-scrollbar-thumb { background: ${t.border}; border-radius: 4px; }
        ::-webkit-scrollbar-track { background: transparent; }
        button:focus-visible { outline: 2px solid ${t.accent}; outline-offset: 1px; }
      `}</style>

      <Sidebar t={t} active={active} setActive={setActive} themeMode={themeMode} setThemeMode={setThemeMode} />

      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <TopBar t={t} title={pageTitle} />
        <div style={{ flex: 1, overflowY: "auto" }}>
          {active === "dashboard" && <DashboardPage t={t} trades={trades} />}
          {active === "journal" && <JournalPage t={t} trades={trades} addTrade={addTrade} />}
          {active === "stats" && <StatsPage t={t} trades={trades} />}
          {active === "alerts" && <AlertsPage t={t} />}
          {active === "calendar" && <CalendarPage t={t} trades={trades} />}
          {active === "news" && <NewsPage t={t} />}
          {active === "settings" && <WatchlistPage t={t} resetTrades={resetTrades} tradeCount={trades.length} />}
        </div>
      </div>
    </div>
  );
}
