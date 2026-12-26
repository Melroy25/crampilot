"use client";
// Chat header chip → what the app has learned about how you like answers, and why.
import { useEffect, useRef, useState } from "react";
import { RotateCcw, Wand2 } from "lucide-react";
import { DIMS, LEARN, WORDS, describe, evidenceOf, predict, probs, type Dim } from "@/lib/style/model";
import { cn } from "@/lib/utils";
import { useAnswerStyle } from "./useAnswerStyle";

const DIM_NAME: Record<Dim, string> = { length: "Length", format: "Format", level: "Wording", example: "Examples" };
const SOURCE: Record<string, string> = { feedback: "Feedback", request: "Adjust", wording: "Your words", behaviour: "Behaviour" };

export function StylePanel() {
  const { ready, on, model, setOn, reset } = useAnswerStyle();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  if (!ready) return null;
  const { style, confidence } = predict(model);
  const learned = describe(style);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        aria-label="Answer style"
        title={on && learned.length ? `Answer style: ${learned.join(" · ")}` : "Answer style"}
        className={cn(
          "flex h-7 w-7 items-center justify-center rounded-full border transition",
          on && learned.length ? "border-amber-200 bg-amber-50 text-amber-800" : "border-slate-200 text-slate-500 hover:text-slate-800",
        )}
      >
        <Wand2 className="h-3.5 w-3.5" />
      </button>
      {open && (
        <div className="absolute left-0 top-full z-30 mt-2 w-80 rounded-2xl border border-slate-200 bg-surface p-3 text-left shadow-[var(--shadow-lift)] animate-[var(--animate-pop)]">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">Your answer style</p>
            <button role="switch" aria-checked={on} onClick={() => setOn(!on)} className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", on ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-500")}>
              Learning {on ? "on" : "off"}
            </button>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {learned.length ? `Next answers: ${learned.join(" · ")}.` : "Nothing learned yet. Use 👍 👎 or Adjust under an answer, or just ask (“in short”, “as bullet points”)."}
          </p>

          <div className="mt-3 space-y-2">
            {(Object.keys(DIMS) as Dim[]).map((d) => {
              const p = probs(model, d);
              const ev = evidenceOf(model, d);
              return (
                <div key={d}>
                  <div className="flex justify-between text-[11px] text-slate-500">
                    <span className="font-medium text-slate-700">{DIM_NAME[d]}</span>
                    <span>{confidence[d] ? `${Math.round(confidence[d]! * 100)}% sure` : ev < LEARN.minEvidence ? "not enough signal" : "undecided"}</span>
                  </div>
                  <div className="mt-0.5 flex gap-1">
                    {DIMS[d].map((o, i) => (
                      <div key={o} className="flex-1" title={`${WORDS[o]}: ${Math.round(p[i] * 100)}%`}>
                        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                          <div className={cn("h-full rounded-full", style[d] === o ? "bg-amber-500" : "bg-slate-300")} style={{ width: `${Math.round(p[i] * 100)}%` }} />
                        </div>
                        <p className={cn("mt-0.5 truncate text-[10px]", style[d] === o ? "font-semibold text-amber-700" : "text-slate-400")}>{WORDS[o]}</p>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {model.events.length > 0 && (
            <>
              <p className="mt-3 text-[11px] font-medium uppercase tracking-wide text-slate-400">Why</p>
              <ul className="scroll-thin mt-1 max-h-36 space-y-1 overflow-y-auto">
                {[...model.events].reverse().map((e, i) => (
                  <li key={i} className="flex gap-2 text-[11px]">
                    <span className="shrink-0 rounded bg-slate-100 px-1 text-slate-500">{SOURCE[e.source]}</span>
                    <span className="text-slate-600">
                      {e.signal} <span className="text-slate-400">→</span> <span className="font-medium text-slate-800">{e.effect}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="mt-3 flex items-center justify-between text-[11px] text-slate-400">
            <span>{model.answers} answer{model.answers === 1 ? "" : "s"} styled for you</span>
            <button onClick={reset} className="flex items-center gap-1 hover:text-slate-700">
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
