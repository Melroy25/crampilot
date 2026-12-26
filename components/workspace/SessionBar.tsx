"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Flag, Timer } from "lucide-react";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";

/** Floating bar shown while an evaluation session is running. */
export function SessionBar() {
  const session = useWorkspaceStore((s) => s.session);
  const router = useRouter();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!session || session.endedAt) return null;
  const s = Math.floor((now - session.startedAt) / 1000);
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return (
    <div className="fixed bottom-10 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-full border border-slate-200 bg-surface/95 py-1.5 pl-4 pr-1.5 text-sm shadow-[var(--shadow-lift)] backdrop-blur">
      <span className={`h-2 w-2 animate-pulse rounded-full ${session.mode === "baseline" ? "bg-slate-500" : "bg-violet-500"}`} />
      <span className="font-medium">{session.mode === "baseline" ? "Baseline" : "Unified"} session</span>
      <span className="text-slate-400">·</span>
      <span className="text-slate-500">{session.participant}</span>
      <span className="flex items-center gap-1 font-mono tabular-nums text-slate-700">
        <Timer className="h-3.5 w-3.5" /> {mm}:{ss}
      </span>
      <button onClick={() => router.push("/eval?finish=1")} className="flex items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-xs font-medium text-ink-fg hover:bg-ink/85">
        <Flag className="h-3.5 w-3.5" /> Finish & take quiz
      </button>
    </div>
  );
}
