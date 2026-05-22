import { useState, useEffect, useCallback } from "react";
import { Settings, RefreshCw, X, Eye, EyeOff } from "lucide-react";

const TOGGL_BASE = "/toggl-api";

function basicAuth(token: string) {
  return "Basic " + btoa(`${token}:api_token`);
}

function getMonthRange() {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  // start_date = первый день месяца 00:00:00 UTC
  const start = new Date(Date.UTC(y, m, 1)).toISOString();
  // end_date = первый день следующего месяца 00:00:00 UTC (не включительно)
  const end = new Date(Date.UTC(y, m + 1, 1)).toISOString();
  return {
    start,
    end,
    daysInMonth,
    dayOfMonth: now.getDate(),
    monthName: now.toLocaleDateString("en-US", { month: "long", year: "numeric" }),
  };
}

interface TimeEntry {
  id: number;
  duration: number; // секунды; отрицательное = таймер запущен прямо сейчас
  start: string;
}

async function fetchEntries(token: string): Promise<TimeEntry[]> {
  const { start, end } = getMonthRange();
  const url = `${TOGGL_BASE}/me/time_entries?start_date=${start}&end_date=${end}`;

  try {
    const res = await fetch(url, {
      headers: { Authorization: basicAuth(token) }
    });

    const contentType = res.headers.get("content-type");
    if (!contentType?.includes("application/json")) {
      const text = await res.text();
      console.error("Non-JSON response:", text.substring(0, 200));
      throw new Error("This app needs to run locally. In terminal: pnpm dev, then open localhost:5173");
    }

    if (res.status === 401 || res.status === 403) throw new Error("Invalid API token");
    if (!res.ok) throw new Error(`API Error: ${res.status}`);

    return res.json();
  } catch (err) {
    if (err instanceof SyntaxError) {
      throw new Error("This app needs to run locally. In terminal: pnpm dev, then open localhost:5173");
    }
    throw err;
  }
}

function formatMoney(amount: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatHours(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

const STORAGE_KEY = "toggl_widget_v1";

interface Config {
  token: string;
  rate: string;
}

function loadConfig(): Config {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { token: "", rate: "" };
}

function saveConfig(c: Config) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(c));
}

const MONO = "'JetBrains Mono', monospace";
const SANS = "'Inter', sans-serif";

export default function App() {
  const [config, setConfig] = useState<Config>(loadConfig);
  const [draft, setDraft] = useState<Config>(loadConfig);
  const [settingsOpen, setSettingsOpen] = useState(() => !loadConfig().token);
  const [showToken, setShowToken] = useState(false);
  const [totalSeconds, setTotalSeconds] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const { daysInMonth, dayOfMonth, monthName } = getMonthRange();
  const monthProgress = dayOfMonth / daysInMonth;
  const hourlyRate = parseFloat(config.rate) || 0;
  const totalHours = totalSeconds / 3600;
  const earned = totalHours * hourlyRate;

  const fetchData = useCallback(async () => {
    if (!config.token) return;
    setLoading(true);
    setError(null);
    try {
      const entries = await fetchEntries(config.token);
      const now = Date.now() / 1000;
  const secs = entries.reduce((acc, e) => {
    // Отрицательный duration — активный таймер: считаем от момента старта до сейчас
    const d = e.duration < 0 ? Math.floor(now + e.duration) : e.duration;
    return acc + d;
  }, 0);
      setTotalSeconds(secs);
      setLastUpdated(new Date());
    } catch (e: any) {
      setError(e.message ?? "Failed to load data");
    } finally {
      setLoading(false);
    }
  }, [config.token]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Set document title and favicon
  useEffect(() => {
    document.title = "Stick";

    // Set favicon
    let link = document.querySelector("link[rel~='icon']") as HTMLLinkElement;
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    link.href = "/src/imports/AppIcon256.png";
  }, []);

  function applySettings() {
    setConfig(draft);
    saveConfig(draft);
    setSettingsOpen(false);
  }

  const canApply = draft.token.trim().length > 0 && parseFloat(draft.rate) > 0;

  return (
    <div
      className="size-full flex items-center justify-center bg-[#0b0d13]"
      style={{ fontFamily: SANS }}
    >
      <div className="relative w-[380px]">

        {/* ── Main card ── */}
        <div className="rounded-2xl bg-[#12141e] border border-white/[0.06] shadow-[0_32px_80px_rgba(0,0,0,0.6)] overflow-hidden">

          {/* Header */}
          <div className="px-6 pt-6 pb-3 flex items-start justify-between">
            <div>
              <p className="text-[10px] uppercase tracking-[0.18em] text-white/25 font-medium mb-1">
                Earned This Month
              </p>
              <p className="text-white/40 text-[13px] capitalize">{monthName}</p>
            </div>
            <div className="flex items-center gap-1 mt-0.5">
              <button
                onClick={fetchData}
                disabled={loading || !config.token}
                title="Refresh"
                className="w-8 h-8 flex items-center justify-center rounded-lg text-white/25 hover:text-white/60 hover:bg-white/[0.05] transition-all disabled:opacity-25 disabled:cursor-not-allowed"
              >
                <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
              </button>
              <button
                onClick={() => { setDraft(config); setSettingsOpen(true); }}
                title="Settings"
                className="w-8 h-8 flex items-center justify-center rounded-lg text-white/25 hover:text-white/60 hover:bg-white/[0.05] transition-all"
              >
                <Settings size={13} />
              </button>
            </div>
          </div>

          {/* Divider */}
          <div className="mx-6 h-px bg-white/[0.04]" />

          {/* Earnings number */}
          <div className="px-6 pt-6 pb-2">
            {error ? (
              <div className="py-3">
                <p className="text-red-400/90 text-sm font-medium mb-2">{error}</p>
                {error.includes("locally") && (
                  <div className="mt-3 p-3 rounded-lg bg-white/[0.03] border border-white/[0.08]">
                    <p className="text-[10px] uppercase tracking-[0.16em] text-white/30 font-medium mb-2">
                      How to run locally:
                    </p>
                    <ol className="text-[11px] text-white/50 space-y-1" style={{ fontFamily: MONO }}>
                      <li>1. Open terminal in project folder</li>
                      <li>2. Run: pnpm dev</li>
                      <li>3. Open: http://localhost:5173</li>
                    </ol>
                  </div>
                )}
              </div>
            ) : !config.token ? (
              <p className="text-white/20 text-sm py-3">Enter API token in settings →</p>
            ) : (
              <div
                className={`text-[52px] font-bold leading-none tabular-nums transition-opacity duration-300 ${
                  loading && totalSeconds === 0 ? "opacity-20" : "opacity-100"
                }`}
                style={{ fontFamily: MONO, color: "#4ade80" }}
              >
                {loading && totalSeconds === 0
                  ? "——"
                  : formatMoney(earned)}
              </div>
            )}
          </div>

          {/* Stats */}
          {config.token && !error && (
            <div className="px-6 pt-4 pb-5 flex items-end gap-6">
              <div>
                <p className="text-[9px] uppercase tracking-[0.16em] text-white/20 font-medium mb-1.5">
                  Hours
                </p>
                <p className="text-white/55 text-[15px]" style={{ fontFamily: MONO }}>
                  {formatHours(totalSeconds)}
                </p>
              </div>
              <div>
                <p className="text-[9px] uppercase tracking-[0.16em] text-white/20 font-medium mb-1.5">
                  Rate/h
                </p>
                <p className="text-white/55 text-[15px]" style={{ fontFamily: MONO }}>
                  {hourlyRate > 0 ? hourlyRate.toLocaleString("en-US") : "—"}
                </p>
              </div>
              <div className="ml-auto text-right">
                <p className="text-[9px] uppercase tracking-[0.16em] text-white/20 font-medium mb-1.5">
                  Progress
                </p>
                <p className="text-white/40 text-[13px]" style={{ fontFamily: MONO }}>
                  {dayOfMonth} / {daysInMonth} days
                </p>
              </div>
            </div>
          )}

          {/* Progress bar */}
          <div className="px-6 pb-4">
            <div className="h-[2px] rounded-full bg-white/[0.05] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-700 ease-out"
                style={{
                  width: `${monthProgress * 100}%`,
                  background: "linear-gradient(90deg, #22c55e 0%, #4ade80 100%)",
                  opacity: 0.5,
                }}
              />
            </div>
          </div>

          {/* Last updated */}
          <div className="px-6 pb-5 -mt-1 min-h-[28px]">
            {lastUpdated && (
              <p className="text-[10px] text-white/15" style={{ fontFamily: MONO }}>
                updated {lastUpdated.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}
              </p>
            )}
          </div>
        </div>

        {/* ── Settings panel ── */}
        {settingsOpen && (
          <div className="absolute inset-0 rounded-2xl bg-[#12141e] border border-white/[0.06] shadow-[0_32px_80px_rgba(0,0,0,0.6)] p-6 flex flex-col">
            <div className="flex items-center justify-between mb-7">
              <p className="text-white/80 text-sm font-semibold tracking-wide">Settings</p>
              {config.token && (
                <button
                  onClick={() => setSettingsOpen(false)}
                  className="text-white/25 hover:text-white/60 transition-colors"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            <div className="flex flex-col gap-5 flex-1">
              {/* API token */}
              <div>
                <label
                  className="text-[9px] uppercase tracking-[0.18em] text-white/25 font-medium block mb-2"
                  style={{ fontFamily: SANS }}
                >
                  Toggl API Token
                </label>
                <div className="relative">
                  <input
                    type={showToken ? "text" : "password"}
                    value={draft.token}
                    onChange={(e) => setDraft({ ...draft, token: e.target.value })}
                    placeholder="Paste token"
                    className="w-full bg-white/[0.04] border border-white/[0.08] rounded-xl px-4 py-2.5 text-white/70 text-[13px] placeholder:text-white/15 outline-none focus:border-[#4ade80]/30 focus:bg-white/[0.06] transition-all pr-10"
                    style={{ fontFamily: MONO }}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken(!showToken)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-white/20 hover:text-white/50 transition-colors"
                  >
                    {showToken ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                </div>
                <p className="text-[10px] text-white/18 mt-1.5 leading-relaxed" style={{ color: "rgba(255,255,255,0.18)" }}>
                  toggl.com → Profile Settings → API Token
                </p>
              </div>

              {/* Rate */}
              <div>
                <label
                  className="text-[9px] uppercase tracking-[0.18em] text-white/25 font-medium block mb-2"
                  style={{ fontFamily: SANS }}
                >
                  Hourly Rate (USD)
                </label>
                <input
                  type="number"
                  value={draft.rate}
                  onChange={(e) => setDraft({ ...draft, rate: e.target.value })}
                  placeholder="75"
                  min="0"
                  step="5"
                  className="w-full bg-white/[0.04] border border-white/[0.08] rounded-xl px-4 py-2.5 text-white/70 text-[13px] placeholder:text-white/15 outline-none focus:border-[#4ade80]/30 focus:bg-white/[0.06] transition-all"
                  style={{ fontFamily: MONO }}
                />
              </div>

            </div>

            <button
              type="button"
              onClick={applySettings}
              disabled={!canApply}
              className="w-full mt-6 py-3 rounded-xl text-[13px] font-semibold transition-all disabled:opacity-25 disabled:cursor-not-allowed"
              style={{
                background: canApply ? "#4ade80" : "#4ade80",
                color: "#0b0d13",
                fontFamily: SANS,
              }}
            >
              Apply
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
