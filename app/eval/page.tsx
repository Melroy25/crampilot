"use client";
import { Suspense, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BrainCircuit, Download, HelpCircle, Play, SlidersHorizontal, Trash2, Upload } from "lucide-react";
import { TopNav } from "@/components/TopNav";
import { Button } from "@/components/ui/primitives";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";
import { Ps1Tab } from "@/components/eval/Ps1Tab";
import { Ps3Tab } from "@/components/eval/Ps3Tab";
import { Ps6Tab } from "@/components/eval/Ps6Tab";
import { FinishSession } from "@/components/eval/SessionFlow";
import type { SessionLog } from "@/types/workspace";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "ps1", label: "PS 1 · Knowledge & NASA-TLX", icon: BrainCircuit },
  { id: "ps3", label: "PS 3 · Control & Trust", icon: SlidersHorizontal },
  { id: "ps6", label: "PS 6 · Ambiguity F1 & FPR", icon: HelpCircle },
] as const;

function Eval() {
  const params = useSearchParams();
  const router = useRouter();
  const session = useWorkspaceStore((s) => s.session);
  const sessions = useWorkspaceStore((s) => s.sessions);
  const { importSessions, deleteSession } = useWorkspaceStore.getState();
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>((params.get("tab") as "ps1") ?? "ps1");
  const [runSignal, setRunSignal] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const finishing = params.get("finish") === "1" && session && !session.endedAt;

  const exportJson = () => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), sessions }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `crampilot-sessions-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="min-h-screen">
      <TopNav />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div className="reveal flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="flex flex-wrap items-center gap-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Evaluation Lab
              <span className="rounded-full border border-slate-200 bg-surface px-2.5 py-0.5 text-xs font-medium text-slate-500">{sessions.length} sessions logged</span>
            </h1>
            <p className="mt-1 text-sm text-slate-500">Every number here is computed live from benchmark runs and recorded sessions.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input ref={fileRef} type="file" accept="application/json" hidden onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                const j = JSON.parse(await f.text()) as { sessions?: SessionLog[] };
                importSessions(j.sessions ?? []);
              } catch {}
              e.target.value = "";
            }} />
            <Button size="sm" variant="ghost" onClick={() => fileRef.current?.click()}><Upload className="h-3.5 w-3.5" /> Import</Button>
            <Button size="sm" variant="ghost" onClick={exportJson} disabled={!sessions.length}><Download className="h-3.5 w-3.5" /> Export logs</Button>
            <Button variant="purple" onClick={() => { setTab("ps6"); setRunSignal((n) => n + 1); }}>
              <Play className="h-4 w-4" /> Run 60-prompt PS 6 benchmark
            </Button>
          </div>
        </div>

        {finishing ? (
          <FinishSession onDone={() => router.replace("/eval?tab=ps1")} />
        ) : (
          <>
            <div className="grid gap-2 rounded-3xl border border-slate-200/80 bg-surface p-1.5 shadow-[var(--shadow-soft)] md:grid-cols-3">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={cn("flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-medium transition", tab === t.id ? "bg-blue-50 text-blue-700 ring-1 ring-blue-200" : "text-slate-600 hover:bg-slate-50")}
                >
                  <t.icon className="h-4 w-4" /> {t.label}
                </button>
              ))}
            </div>
            {tab === "ps1" ? <Ps1Tab /> : tab === "ps3" ? <Ps3Tab /> : <Ps6Tab runSignal={runSignal} />}

            {tab !== "ps6" && sessions.length > 0 && (
              <details className="rounded-3xl border border-slate-200/80 bg-surface p-5 text-sm shadow-[var(--shadow-soft)]">
                <summary className="cursor-pointer font-semibold">Raw session log ({sessions.length})</summary>
                <div className="mt-3 divide-y divide-slate-100 text-xs">
                  {sessions.map((s) => (
                    <div key={s.id} className="flex items-center gap-3 py-2">
                      <span className={cn("rounded-full px-2 py-0.5", s.mode === "unified" ? "bg-violet-50 text-violet-700" : "bg-slate-100 text-slate-600")}>{s.mode}</span>
                      <span className="w-14 font-medium">{s.participant}</span>
                      <span className="flex-1 truncate text-slate-500">
                        quiz {s.quizScore?.toFixed(0) ?? "—"}% · decision {s.decisionScore?.toFixed(0) ?? "—"}% · trust {s.trust ?? "—"} · control {s.control ?? "—"} · {s.messages} msgs · {s.proposals.created} proposals
                      </span>
                      <span className="text-slate-400">{new Date(s.startedAt).toLocaleString()}</span>
                      <button onClick={() => deleteSession(s.id)} className="rounded-full p-1 text-slate-300 hover:bg-rose-50 hover:text-rose-500" aria-label="Delete session">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </>
        )}
        <p className="pb-6 text-center text-xs text-slate-400">All numbers on this page are computed from stored session logs or live benchmark runs. Nothing is pre-filled.</p>
      </main>
    </div>
  );
}

export default function EvalPage() {
  return (
    <Suspense fallback={null}>
      <Eval />
    </Suspense>
  );
}
