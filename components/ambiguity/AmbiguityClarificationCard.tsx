"use client";
import { CheckCircle2, CircleHelp, RotateCcw, Sparkles } from "lucide-react";
import type { AmbiguityClass, AmbiguityResult, Interpretation } from "@/types/workspace";
import { Meter } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

export const CLASS_LABEL: Record<AmbiguityClass, string> = {
  NONE: "Clear",
  REFERENTIAL: "Referential",
  LEXICAL_POLYSEMY: "Lexical",
  SCOPE_UNDERSPECIFIED: "Scope",
  EDIT_CONFLICT: "Edit conflict",
};

export function AmbiguityClarificationCard({
  result,
  chosen,
  onChoose,
}: {
  result: AmbiguityResult;
  chosen?: string;
  onChoose: (i: Interpretation) => void;
}) {
  const resolved = Boolean(chosen);
  return (
    <div className="rounded-2xl border border-violet-200/80 bg-gradient-to-b from-violet-50/80 to-surface p-3.5 animate-[var(--animate-pop)]">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[13px] font-semibold text-violet-800">
          <CircleHelp className="h-4 w-4" /> {resolved ? "Clarified" : "Which did you mean?"}
        </span>
        <span className="rounded-full bg-surface px-2 py-0.5 font-mono text-[11px] font-semibold text-violet-700 ring-1 ring-violet-200">
          {result.score.toFixed(2)}
        </span>
      </div>
      <div className="mt-2 flex items-center gap-2 text-[11px] text-violet-700/80">
        <span className="rounded-full bg-violet-100 px-2 py-0.5 font-medium">{CLASS_LABEL[result.cls]}</span>
        <div className="flex-1">
          <Meter value={result.score} tone="violet" />
        </div>
      </div>
      <p className="mt-2 text-xs text-slate-600">{result.reason}</p>
      <div className="mt-3 space-y-1.5">
        {result.interpretations.map((it) => (
          <button
            key={it.id}
            disabled={resolved}
            onClick={() => onChoose(it)}
            className={cn(
              "flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-[13px] transition-all",
              chosen === it.id
                ? "border-violet-400 bg-violet-100/70 font-medium text-violet-800 ring-4 ring-violet-500/10"
                : resolved
                  ? "border-slate-100 bg-surface/60 text-slate-400"
                  : "border-slate-200 bg-surface text-slate-700 hover:border-violet-300 hover:bg-violet-50/50",
            )}
          >
            <span className="flex items-center gap-2">
              {chosen === it.id && <CheckCircle2 className="h-4 w-4 text-violet-600" />}
              {it.label}
            </span>
            <span className="text-[11px] tabular-nums text-slate-400">{Math.round(it.probability * 100)}%</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Gate ran and found no ambiguity → the message goes straight through. */
export function GateClearBadge({ result }: { result: AmbiguityResult }) {
  return (
    <div className="flex justify-end">
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-700">
        <CheckCircle2 className="h-3 w-3" /> Clear · no ambiguity <span className="font-mono opacity-70">{result.score.toFixed(2)}</span>
      </span>
    </div>
  );
}

export function AutoResolveBadge({ result, reverted, onRevert }: { result: AmbiguityResult; reverted?: boolean; onRevert: () => void }) {
  return (
    <div className={cn("flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs", reverted ? "border-slate-200 bg-slate-50 text-slate-500" : "border-emerald-200 bg-emerald-50/70 text-emerald-800")}>
      <span className="flex min-w-0 items-center gap-1.5">
        <Sparkles className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">
          Auto-resolved: {result.reason} <span className="font-mono opacity-70">({result.score.toFixed(2)})</span>
        </span>
      </span>
      {!reverted && (
        <button onClick={onRevert} className="flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 font-medium hover:bg-emerald-100">
          <RotateCcw className="h-3 w-3" /> Not this
        </button>
      )}
    </div>
  );
}
