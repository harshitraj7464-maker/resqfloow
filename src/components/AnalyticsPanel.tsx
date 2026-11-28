import { useMemo } from "react";
import { Activity, CheckCircle2, Clock, Download, Siren, Users } from "lucide-react";
import { EmergencyRecord, EmergencySeverity } from "../types/sos";
import { ACTIVE_STATUSES } from "../services/stateMachine";
import { statusLabel } from "../services/stateMachine";

const SEV_ORDER: EmergencySeverity[] = ["CRITICAL", "HIGH", "MEDIUM", "LOW"];
const SEV_COLOR: Record<EmergencySeverity, string> = {
  CRITICAL: "#ef4444",
  HIGH: "#fb923c",
  MEDIUM: "#fbbf24",
  LOW: "#60a5fa",
};

function fmtDuration(min: number): string {
  if (!Number.isFinite(min) || min <= 0) return "—";
  if (min < 60) return `${Math.round(min)} min`;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}

function Bars({
  rows,
  color = "#1570ef",
}: {
  rows: Array<{ label: string; value: number; color?: string }>;
  color?: string;
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (rows.length === 0) return <p className="text-xs text-slate-400">No data yet.</p>;
  return (
    <div className="space-y-2.5">
      {rows.map((r) => (
        <div key={r.label}>
          <div className="mb-1 flex justify-between text-xs">
            <span className="truncate pr-2 text-slate-300">{r.label}</span>
            <span className="font-semibold tabular-nums text-white">{r.value}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[#172552]">
            <div
              className="h-full rounded-full transition-all duration-700"
              style={{
                width: `${(r.value / max) * 100}%`,
                background: r.color ?? `linear-gradient(90deg, ${color}, #22d3ee)`,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function Columns({ values, labels, highlight }: { values: number[]; labels: string[]; highlight?: number }) {
  const max = Math.max(1, ...values);
  return (
    <div>
      <div className="flex h-32 items-end gap-[3px]">
        {values.map((v, i) => (
          <div
            key={i}
            title={`${labels[i]}: ${v}`}
            className="flex-1 rounded-t-sm transition-all duration-700"
            style={{
              height: `${Math.max(v > 0 ? 6 : 2, (v / max) * 100)}%`,
              background:
                i === highlight
                  ? "linear-gradient(180deg,#22d3ee,#1570ef)"
                  : v > 0
                  ? "linear-gradient(180deg,#5aa8ff,#1248a3)"
                  : "#172552",
            }}
          />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-slate-500">
        <span>{labels[0]}</span>
        <span>{labels[Math.floor(labels.length / 2)]}</span>
        <span>{labels[labels.length - 1]}</span>
      </div>
    </div>
  );
}

export default function AnalyticsPanel({ emergencies }: { emergencies: EmergencyRecord[] }) {
  const a = useMemo(() => {
    const total = emergencies.length;
    const active = emergencies.filter((e) => ACTIVE_STATUSES.has(e.status));
    const resolved = emergencies.filter((e) => e.status === "RESOLVED");
    const cancelled = emergencies.filter((e) => e.status === "CANCELLED").length;
    const unassigned = emergencies.filter((e) => e.status === "UNABLE_TO_ASSIGN").length;

    const durations = resolved
      .map((e) => (e.resolved_at ? (Date.parse(e.resolved_at) - Date.parse(e.created_at)) / 60000 : NaN))
      .filter((n) => Number.isFinite(n) && n >= 0);
    const avgResolve = durations.length ? durations.reduce((s, n) => s + n, 0) / durations.length : 0;
    const closed = resolved.length + cancelled + unassigned;
    const resolutionRate = closed ? Math.round((resolved.length / closed) * 100) : 0;
    const people = emergencies.reduce((s, e) => s + (e.people_affected || 0), 0);

    const byType = new Map<string, number>();
    emergencies.forEach((e) => byType.set(e.emergency_type, (byType.get(e.emergency_type) ?? 0) + 1));
    const types = [...byType.entries()].sort((x, y) => y[1] - x[1]).slice(0, 6);

    const byStatus = new Map<string, number>();
    emergencies.forEach((e) => byStatus.set(e.status, (byStatus.get(e.status) ?? 0) + 1));

    const hours = Array.from({ length: 24 }, () => 0);
    emergencies.forEach((e) => {
      const h = new Date(e.created_at).getHours();
      if (Number.isFinite(h)) hours[h]++;
    });
    const peakHour = hours.indexOf(Math.max(...hours));

    const days: number[] = Array.from({ length: 7 }, () => 0);
    const dayLabels: string[] = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      dayLabels.push(d.toLocaleDateString([], { weekday: "short" }));
    }
    emergencies.forEach((e) => {
      const d = new Date(e.created_at);
      d.setHours(0, 0, 0, 0);
      const diff = Math.round((today.getTime() - d.getTime()) / 86400000);
      if (diff >= 0 && diff < 7) days[6 - diff]++;
    });

    return { total, active, resolved, durations, avgResolve, resolutionRate, people, types, byStatus, hours, peakHour, days, dayLabels };
  }, [emergencies]);

  const exportCsv = () => {
    const cols = ["id", "created_at", "status", "severity", "emergency_type", "people_affected", "requester_name", "assigned_volunteer_name", "latitude", "longitude", "resolved_at"] as const;
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = emergencies.map((e) => cols.map((c) => esc((e as unknown as Record<string, unknown>)[c])).join(","));
    const blob = new Blob([[cols.join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `resqflow-sos-report-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const kpis = [
    { label: "Total SOS", value: String(a.total), sub: `${a.active.length} active now`, icon: Siren, tone: "from-red-500 to-orange-400" },
    { label: "Resolved", value: String(a.resolved.length), sub: `${a.resolutionRate}% resolution rate`, icon: CheckCircle2, tone: "from-emerald-500 to-teal-400" },
    { label: "Avg. time to resolve", value: fmtDuration(a.avgResolve), sub: `${a.durations.length} closed case(s)`, icon: Clock, tone: "from-blue-600 to-cyan-400" },
    { label: "People affected", value: String(a.people), sub: "across all reports", icon: Users, tone: "from-violet-500 to-blue-500" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-300">
          <Activity className="h-4 w-4 text-cyan-300" /> Operations Analytics
        </h2>
        <button type="button" className="btn2 !px-3 !py-1.5 text-xs" onClick={exportCsv} disabled={a.total === 0}>
          <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV report
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map(({ label, value, sub, icon: Icon, tone }) => (
          <div key={label} className="card p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase text-slate-400">{label}</span>
              <span className={`grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br ${tone}`}>
                <Icon className="h-3.5 w-3.5 text-white" />
              </span>
            </div>
            <div className="mt-1.5 text-2xl font-bold tabular-nums text-white">{value}</div>
            <div className="text-[11px] text-slate-400">{sub}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400">Open reports by severity</h3>
          <Bars
            rows={SEV_ORDER.map((sev) => ({
              label: sev,
              value: a.active.filter((e) => e.severity === sev).length,
              color: SEV_COLOR[sev],
            }))}
          />
        </div>
        <div className="card p-4">
          <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400">Incidents by workflow status</h3>
          <Bars
            color="#10b981"
            rows={[...a.byStatus.entries()].map(([st, n]) => ({ label: statusLabel(st as EmergencyRecord["status"]), value: n }))}
          />
        </div>
        <div className="card p-4">
          <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400">Top emergency types</h3>
          <Bars rows={a.types.map(([label, value]) => ({ label, value }))} />
        </div>
        <div className="card p-4">
          <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400">SOS in the last 7 days</h3>
          <Columns values={a.days} labels={a.dayLabels} highlight={6} />
        </div>
        <div className="card p-4 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Busiest hours of the day</h3>
            {a.total > 0 && (
              <span className="text-[11px] text-cyan-300">
                Peak: {String(a.peakHour).padStart(2, "0")}:00–{String((a.peakHour + 1) % 24).padStart(2, "0")}:00
              </span>
            )}
          </div>
          <Columns
            values={a.hours}
            labels={Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}h`)}
            highlight={a.total > 0 ? a.peakHour : undefined}
          />
        </div>
      </div>
    </div>
  );
}
