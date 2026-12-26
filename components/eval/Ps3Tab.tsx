"use client";
import { useState } from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";
import { runGuardTest } from "@/lib/eval/guardTest";
import { generateStudy } from "@/lib/study/generator";
import { sampleDoc } from "@/lib/study/sampleDoc";
import { describe, fmt, pct, welch } from "@/lib/eval/stats";
import { Button } from "@/components/ui/primitives";
import { CompareBars, Kpi, Method, Section } from "./charts";

export function Ps3Tab() {
  const allSessions = useWorkspaceStore((s) => s.sessions);
  const sessions = allSessions.filter((x) => x.endedAt);
  const study = useWorkspaceStore((s) => s.study);
  const [guard, setGuard] = useState<ReturnType<typeof runGuardTest> | null>(null);
  const [running, setRunning] = useState(false);

  const U = sessions.filter((s) => s.mode === "unified");
  const B = sessions.filter((s) => s.mode === "baseline");
  const sum = (f: (s: (typeof sessions)[number]) => number) => U.reduce((a, s) => a + f(s), 0);
  const created = sum((s) => s.proposals.created);
  const approved = sum((s) => s.proposals.approved);
  const rejected = sum((s) => s.proposals.rejected);
  const auto = sum((s) => s.proposals.auto);
  const decided = approved + rejected;
  const attempts = sum((s) => s.humanEditOverwriteAttempts);
  const violations = sum((s) => s.humanEditViolations);
  const trust = { b: describe(B.map((s) => s.trust ?? NaN)), u: describe(U.map((s) => s.trust ?? NaN)) };
  const control = { b: describe(B.map((s) => s.control ?? NaN)), u: describe(U.map((s) => s.control ?? NaN)) };
  const rework = { b: describe(B.map((s) => s.reworkTurns)), u: describe(U.map((s) => s.reworkTurns)) };
  const tTrust = welch(B.map((s) => s.trust ?? NaN).filter(Number.isFinite), U.map((s) => s.trust ?? NaN).filter(Number.isFinite));
  const tControl = welch(B.map((s) => s.control ?? NaN).filter(Number.isFinite), U.map((s) => s.control ?? NaN).filter(Number.isFinite));

  const run = () => {
    setRunning(true);
    setTimeout(() => {
      const base = study ?? (() => { const d = sampleDoc(); return generateStudy(d.doc.id, d.doc.name, d.pages); })();
      setGuard(runGuardTest(base, 60));
      setRunning(false);
    }, 30);
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-4 md:grid-cols-4">
        <Kpi label="Proposal approval rate" value={decided ? pct(approved / decided, 0) : "—"} sub={`${created} proposed · ${approved} approved · ${rejected} rejected · ${auto} auto`} />
        <Kpi label="Human-edit preservation (sessions)" value={attempts ? pct(1 - violations / attempts, 0) : "—"} sub={attempts ? `${attempts} AI attempts on human edits · ${violations} overwrites` : "No AI attempt on a human edit logged yet"} />
        <Kpi label="Trust · unified" value={trust.u.n ? fmt(trust.u.mean, 1) : "—"} delta={trust.b.n && trust.u.n ? `baseline ${fmt(trust.b.mean, 1)}` : undefined} good={trust.u.mean > trust.b.mean} sub={tTrust ? `Welch p = ${tTrust.p.toFixed(3)}` : "1–7 Likert"} />
        <Kpi label="Control · unified" value={control.u.n ? fmt(control.u.mean, 1) : "—"} delta={control.b.n && control.u.n ? `baseline ${fmt(control.b.mean, 1)}` : undefined} good={control.u.mean > control.b.mean} sub={tControl ? `Welch p = ${tControl.p.toFixed(3)}` : "1–7 Likert"} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <Section title="Interaction quality · baseline vs. unified" sub="Means across recorded sessions">
          {sessions.length === 0 ? (
            <p className="py-16 text-center text-sm text-slate-400">No sessions yet — run them from the PS 1 tab.</p>
          ) : (
            <CompareBars
              groups={[
                { label: "Trust", baseline: trust.b.n ? trust.b.mean : null, unified: trust.u.n ? trust.u.mean : null, max: 7, format: (v) => v.toFixed(1) },
                { label: "Control", baseline: control.b.n ? control.b.mean : null, unified: control.u.n ? control.u.mean : null, max: 7, format: (v) => v.toFixed(1) },
                { label: "Rework turns", baseline: rework.b.n ? rework.b.mean : null, unified: rework.u.n ? rework.u.mean : null, format: (v) => v.toFixed(1), lowerIsBetter: true },
              ]}
            />
          )}
          <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-2xl bg-slate-50 p-2"><p className="font-semibold tabular-nums">{sum((s) => s.undoCount)}</p><p className="text-slate-500">undos</p></div>
            <div className="rounded-2xl bg-slate-50 p-2"><p className="font-semibold tabular-nums">{sum((s) => s.rollbackCount)}</p><p className="text-slate-500">rollbacks</p></div>
            <div className="rounded-2xl bg-slate-50 p-2"><p className="font-semibold tabular-nums">{sum((s) => s.clarifications) + sum((s) => s.autoResolutions)}</p><p className="text-slate-500">ambiguity resolutions</p></div>
          </div>
        </Section>

        <Section
          title="Human-edit guard · invariant test"
          sub="60 randomized AI overwrite attempts through the real policy + guard code"
          right={
            <Button size="sm" variant="success" onClick={run} disabled={running}>
              {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />} Run
            </Button>
          }
        >
          {!guard ? (
            <p className="py-12 text-center text-sm text-slate-400">Not run yet.</p>
          ) : (
            <div className="space-y-3">
              <p className="text-4xl font-bold tabular-nums text-emerald-600">{pct(guard.rate, 0)}</p>
              <p className="text-xs text-slate-600">
                {guard.preserved}/{guard.n} human edits preserved · {guard.policyErrors} policy auto-applies on protected content
              </p>
              <div className="grid grid-cols-12 gap-1">
                {guard.trials.map((t) => (
                  <span key={t.i} title={`${t.mode} · ${t.risk} risk · ${t.target}`} className={`h-4 rounded ${t.preserved ? "bg-emerald-400" : "bg-rose-500"}`} />
                ))}
              </div>
              <p className="text-[11px] text-slate-400">Software invariant check, not a user study. Modes and risks are drawn uniformly at random.</p>
            </div>
          )}
        </Section>
      </div>

      <Method
        items={[
          { metric: "Approval / rejection ratio", why: "How often the agent's proposals were accepted when the human decided — a direct effectiveness signal for proposal quality.", limits: "Depends on how many proposals each participant requests." },
          { metric: "Rework turns", why: "Follow-up corrections (“no, I meant…”, reverting an auto-resolution). Fewer means the first interpretation was right more often.", limits: "Detected by phrase patterns; may miss implicit rework." },
          { metric: "Human-edit preservation", why: "Share of AI write attempts on human-authored artifacts that left the human text intact unless the human approved. Logged live and stress-tested.", limits: "100% by construction of the guard; the test verifies the construction holds." },
          { metric: "Trust & Control (1–7)", why: "Single-item Likert ratings after each session, the two HAI pillars named in PS 3.", limits: "Single items are less reliable than multi-item scales." },
          { metric: "Undo / rollback counts", why: "Show that reversibility is actually used, and how often the agent needed correcting.", limits: "High counts can mean exploration rather than errors." },
          { metric: "Baseline", why: "Prompt-and-wait chat: the AI only answers; the human cannot inspect, approve or roll back changes.", limits: "Baseline has no proposals, so proposal metrics are unified-only." },
        ]}
      />
    </div>
  );
}
