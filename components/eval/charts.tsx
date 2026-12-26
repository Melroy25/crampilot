"use client";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Kpi({ label, value, sub, delta, good }: { label: string; value: string; sub?: ReactNode; delta?: string; good?: boolean }) {
  return (
    <div className="rounded-3xl border border-slate-200/80 bg-surface p-5 shadow-[var(--shadow-soft)]">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-1 text-3xl font-bold tracking-tight tabular-nums">{value}</p>
      {delta && (
        <span className={cn("mt-2 inline-block rounded-full px-2 py-0.5 text-xs font-medium", good ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600")}>{delta}</span>
      )}
      {sub && <p className="mt-2 text-xs text-slate-500">{sub}</p>}
    </div>
  );
}

export interface BarGroup {
  label: string;
  baseline: number | null;
  unified: number | null;
  max?: number;
  format?: (v: number) => string;
  lowerIsBetter?: boolean;
}

export function CompareBars({ groups, height = 220 }: { groups: BarGroup[]; height?: number }) {
  return (
    <div>
      <div className="mb-3 flex items-center justify-end gap-4 text-xs text-slate-500">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-slate-400" /> Baseline</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-gradient-to-b from-blue-500 to-violet-600" /> CramPilot</span>
      </div>
      <div className="flex items-end justify-around gap-4 border-b border-slate-200" style={{ height }}>
        {groups.map((g) => {
          const max = g.max ?? Math.max(g.baseline ?? 0, g.unified ?? 0, 1e-9);
          const f = g.format ?? ((v: number) => `${Math.round(v * 100)}%`);
          return (
            <div key={g.label} className="flex h-full flex-1 items-end justify-center gap-2">
              {(["baseline", "unified"] as const).map((k) => {
                const v = g[k];
                return (
                  <div key={k} className="flex h-full w-full max-w-12 flex-col items-center justify-end">
                    <span className="mb-1 text-[11px] font-semibold tabular-nums text-slate-600">{v == null ? "—" : f(v)}</span>
                    <div
                      className={cn("w-full rounded-t-lg transition-all duration-700", k === "baseline" ? "bg-slate-300" : "bg-gradient-to-b from-blue-500 to-violet-600")}
                      style={{ height: v == null ? 2 : `${Math.max(1.5, (v / max) * 100) * 0.85}%` }}
                    />
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex justify-around gap-4">
        {groups.map((g) => (
          <p key={g.label} className="flex-1 text-center text-xs text-slate-600">
            {g.label}
            {g.lowerIsBetter && <span className="block text-[10px] text-slate-400">lower is better</span>}
          </p>
        ))}
      </div>
    </div>
  );
}

export function ConfusionMatrix({ labels, m }: { labels: string[]; m: number[][] }) {
  const max = Math.max(1, ...m.flat());
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-1 text-xs">
        <thead>
          <tr>
            <th className="text-left text-[10px] font-medium text-slate-400">true ↓ / pred →</th>
            {labels.map((l) => (
              <th key={l} className="px-1 font-medium text-slate-500">{l}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {m.map((row, i) => (
            <tr key={labels[i]}>
              <td className="pr-2 font-medium text-slate-600">{labels[i]}</td>
              {row.map((v, j) => {
                const a = v / max;
                const diag = i === j;
                return (
                  <td
                    key={j}
                    className="h-9 rounded-lg text-center font-semibold tabular-nums"
                    style={{
                      background: v === 0 ? "var(--color-slate-50)" : diag ? `rgba(59,130,246,${0.15 + a * 0.75})` : `rgba(244,63,94,${0.12 + a * 0.5})`,
                      color: diag && a > 0.5 ? "white" : v === 0 ? "var(--color-slate-300)" : "var(--color-slate-900)",
                    }}
                  >
                    {v}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Section({ title, sub, right, children, className }: { title: string; sub?: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn("rounded-3xl border border-slate-200/80 bg-surface p-5 shadow-[var(--shadow-soft)]", className)}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">{title}</h3>
          {sub && <p className="text-xs text-slate-500">{sub}</p>}
        </div>
        {right}
      </div>
      {children}
    </div>
  );
}

export function Method({ items }: { items: { metric: string; why: string; limits: string }[] }) {
  return (
    <details className="group rounded-3xl border border-slate-200/80 bg-surface p-5 shadow-[var(--shadow-soft)]">
      <summary className="cursor-pointer list-none text-sm font-semibold">
        <span className="mr-1 inline-block transition group-open:rotate-90">›</span> Metric definitions & justification
      </summary>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {items.map((it) => (
          <div key={it.metric} className="rounded-2xl bg-slate-50 p-3 text-xs">
            <p className="font-semibold text-slate-800">{it.metric}</p>
            <p className="mt-1 text-slate-600">{it.why}</p>
            <p className="mt-1 text-slate-400">Limits: {it.limits}</p>
          </div>
        ))}
      </div>
    </details>
  );
}
