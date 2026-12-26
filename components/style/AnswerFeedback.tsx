"use client";
// Under each answer: 👍 / 👎 and one-click adjustments. Each one teaches the answer-style model,
// and an adjustment also re-answers the same question in that style straight away.
import { useState } from "react";
import { SlidersHorizontal, ThumbsDown, ThumbsUp, Wand2 } from "lucide-react";
import { ADJUSTMENTS, observe } from "@/lib/style/model";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";
import type { ChatMessage } from "@/types/workspace";
import { effectOf, useAgent } from "@/components/workspace/useAgent";
import { cn } from "@/lib/utils";
import { useAnswerStyle } from "./useAnswerStyle";

export function AnswerFeedback({ m }: { m: ChatMessage }) {
  const on = useAnswerStyle((s) => s.on);
  const busy = useWorkspaceStore((s) => s.busy);
  const { execute } = useAgent();
  const [open, setOpen] = useState(false);
  if (!on || !m.question || m.status !== "done") return null;
  const teach = useAnswerStyle.getState().teach;
  const seen = observe(m.text);

  const rate = (v: "up" | "down") => {
    if (m.feedback === v) return;
    useWorkspaceStore.getState().patchMessage(m.id, { feedback: v });
    const w = v === "up" ? 1 : -1;
    teach(seen, w, { source: "feedback", signal: v === "up" ? "Liked an answer" : "Disliked an answer", effect: effectOf(seen, w) });
    if (v === "down") setOpen(true);
  };

  const adjust = (a: (typeof ADJUSTMENTS)[number]) => {
    if (busy) return;
    teach(a.ev, 2, { source: "request", signal: `Clicked “${a.label}” on an answer`, effect: effectOf(a.ev, 2) });
    setOpen(false);
    useWorkspaceStore.getState().pushMessage({ role: "user", text: `${a.label}, please` });
    void execute(m.question!, { style: a.ev });
  };

  return (
    <div className="mt-1.5">
      {m.styled?.length ? (
        <p className="mb-1 flex items-center gap-1 text-[11px] text-amber-700" title="Shaped by what the app learned about how you like answers">
          <Wand2 className="h-3 w-3" /> Styled for you: {m.styled.join(" · ")}
        </p>
      ) : null}
      <div className="flex items-center gap-0.5">
        <button onClick={() => rate("up")} aria-label="Good answer" title="Good answer" className={cn("rounded-full p-1 hover:bg-surface", m.feedback === "up" ? "text-emerald-600" : "text-slate-400 hover:text-slate-700")}>
          <ThumbsUp className="h-3.5 w-3.5" />
        </button>
        <button onClick={() => rate("down")} aria-label="Not helpful" title="Not helpful" className={cn("rounded-full p-1 hover:bg-surface", m.feedback === "down" ? "text-rose-600" : "text-slate-400 hover:text-slate-700")}>
          <ThumbsDown className="h-3.5 w-3.5" />
        </button>
        <button onClick={() => setOpen(!open)} className={cn("ml-1 flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] hover:bg-surface", open ? "text-blue-700" : "text-slate-400 hover:text-slate-700")}>
          <SlidersHorizontal className="h-3 w-3" /> Adjust
        </button>
      </div>
      {open && (
        <div className="mt-1 flex flex-wrap gap-1">
          {ADJUSTMENTS.map((a) => (
            <button key={a.id} onClick={() => adjust(a)} disabled={busy} className="rounded-full border border-slate-200 bg-surface px-2 py-0.5 text-[11px] text-slate-600 hover:border-blue-300 hover:text-blue-700 disabled:opacity-50">
              {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
