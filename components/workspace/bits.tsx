"use client";
import { AlertTriangle, ShieldCheck } from "lucide-react";
import type { TermFlag } from "@/types/workspace";

export function FlagChips({ flags }: { flags: TermFlag[] }) {
  if (!flags.length) return null;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {flags.map((f) => (
        <span
          key={f.term}
          title={`“${f.term}” can mean: ${f.senses.join(" · ")}${f.resolvedSense ? `\nHere → ${f.resolvedSense}` : ""}`}
          className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700"
        >
          <AlertTriangle className="h-3 w-3" /> {f.term}
          {f.resolvedSense && <span className="font-normal text-amber-600/80">→ {f.resolvedSense.split(" (")[0]}</span>}
        </span>
      ))}
    </span>
  );
}

export function HumanBadge({ compact }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
      <ShieldCheck className="h-3 w-3" /> {compact ? "Human" : "Human-edited · protected"}
    </span>
  );
}
