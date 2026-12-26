"use client";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";
import type { SessionLog } from "@/types/workspace";
import { describe, fmt, welch } from "@/lib/eval/stats";
import { CompareBars, Kpi, Method, Section } from "./charts";
import { ActiveSessionBanner, StartSession } from "./SessionFlow";
import { mean } from "@/lib/utils";

const tlxRaw = (s: SessionLog) => (s.tlx ? (s.tlx.mental + s.tlx.physical + s.tlx.temporal + s.tlx.performance + s.tlx.effort + s.tlx.frustration) / 6 : NaN);
const minutes = (s: SessionLog) => ((s.endedAt ?? s.startedAt) - s.startedAt) / 60000;

export function metricRows(sessions: SessionLog[]) {
  const by = (m: "baseline" | "unified") => sessions.filter((s) => s.mode === m && s.endedAt);
  const B = by("baseline");
  const U = by("unified");
  const rows = [
    { key: "Comprehension (%)", f: (s: SessionLog) => s.quizScore ?? NaN, higher: true },
    { key: "Decision quality (%)", f: (s: SessionLog) => s.decisionScore ?? NaN, higher: true },
    { key: "NASA-TLX raw (1–7)", f: tlxRaw, higher: false },
    { key: "Study time (min)", f: minutes, higher: false },
    { key: "Rework turns", f: (s: SessionLog) => s.reworkTurns, higher: false },
  ];
  return {
    B,
    U,
    rows: rows.map((r) => {
      const b = B.map(r.f).filter(Number.isFinite);
      const u = U.map(r.f).filter(Number.isFinite);
      return { ...r, b: describe(b), u: describe(u), test: welch(b, u) };
    }),
  };
}

export function Ps1Tab() {
  const sessions = useWorkspaceStore((s) => s.sessions);
  const { B, U, rows } = metricRows(sessions);
  const comp = rows[0];
  const dec = rows[1];
  const tlx = rows[2];
  const tb = U.flatMap((s) => s.teachBackScores);
  const firstInsight = U.map((s) => s.firstInsightMs).filter((x): x is number => typeof x === "number");
  const delta = (a: number, b: number) => (Number.isFinite(a) && Number.isFinite(b) ? b - a : NaN);

  return (
    <div className="space-y-5">
      <ActiveSessionBanner />
      <StartSession />

      <div className="grid gap-4 md:grid-cols-4">
        <Kpi label="Sessions logged" value={`${B.length + U.length}`} sub={`${B.length} baseline · ${U.length} unified`} />
        <Kpi label="Comprehension · unified" value={comp.u.n ? `${fmt(comp.u.mean, 0)}%` : "—"} delta={comp.b.n && comp.u.n ? `${fmt(delta(comp.b.mean, comp.u.mean), 0)} pts vs baseline` : undefined} good={delta(comp.b.mean, comp.u.mean) > 0} sub={comp.test ? `Welch p = ${comp.test.p.toFixed(3)} · d = ${comp.test.d.toFixed(2)}` : "Needs ≥2 sessions per condition for a test"} />
        <Kpi label="NASA-TLX · unified" value={tlx.u.n ? fmt(tlx.u.mean, 2) : "—"} delta={tlx.b.n && tlx.u.n ? `${fmt(((tlx.u.mean - tlx.b.mean) / tlx.b.mean) * 100, 0)}% vs baseline` : undefined} good={tlx.u.mean < tlx.b.mean} sub={tlx.test ? `Welch p = ${tlx.test.p.toFixed(3)}` : "Lower = less mental effort"} />
        <Kpi label="Teach-back · unified" value={tb.length ? fmt(mean(tb), 0) : "—"} sub={firstInsight.length ? `Time to first insight ${fmt(mean(firstInsight) / 60000, 1)} min` : "Score ≥ 60 marks first insight"} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <Section title="Baseline vs. unified" sub="Means across recorded sessions">
          {B.length + U.length === 0 ? (
            <p className="py-16 text-center text-sm text-slate-400">No sessions yet. Run a Baseline and a Unified session above.</p>
          ) : (
            <CompareBars
              groups={[
                { label: "Comprehension", baseline: comp.b.n ? comp.b.mean / 100 : null, unified: comp.u.n ? comp.u.mean / 100 : null, max: 1 },
                { label: "Decision quality", baseline: dec.b.n ? dec.b.mean / 100 : null, unified: dec.u.n ? dec.u.mean / 100 : null, max: 1 },
                { label: "NASA-TLX", baseline: tlx.b.n ? tlx.b.mean : null, unified: tlx.u.n ? tlx.u.mean : null, max: 7, format: (v) => v.toFixed(1), lowerIsBetter: true },
              ]}
            />
          )}
        </Section>
        <Section title="Statistics" sub="Welch t-test (two-sided), Cohen's d">
          <table className="w-full text-xs">
            <thead className="text-slate-400">
              <tr>
                <th className="text-left font-medium">Metric</th>
                <th className="font-medium">Baseline</th>
                <th className="font-medium">Unified</th>
                <th className="font-medium">p</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="border-t border-slate-100 text-center tabular-nums">
                  <td className="py-2 text-left text-slate-700">{r.key}</td>
                  <td>{r.b.n ? `${fmt(r.b.mean)} ± ${fmt(r.b.sd)}` : "—"}<span className="block text-[10px] text-slate-400">n={r.b.n}</span></td>
                  <td>{r.u.n ? `${fmt(r.u.mean)} ± ${fmt(r.u.sd)}` : "—"}<span className="block text-[10px] text-slate-400">n={r.u.n}</span></td>
                  <td className={r.test && r.test.p < 0.05 ? "font-semibold text-emerald-600" : "text-slate-500"}>{r.test ? r.test.p.toFixed(3) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      </div>

      <Method
        items={[
          { metric: "Comprehension (%)", why: "Cloze MCQs generated from definitional sentences in the PDF; same items in both conditions. Measures retained understanding, not reading speed.", limits: "Auto-generated distractors can be easy; small item count per session." },
          { metric: "Decision quality (%)", why: "Applied-judgment items: pick the claim the source supports among concept-swapped/negated variants — tests reasoning about trade-offs and limits.", limits: "Proxy for real decisions; single document." },
          { metric: "NASA-TLX raw", why: "Validated subjective workload scale (Hart & Staveland). Raw-TLX (unweighted mean of 6 subscales) is widely used and correlates with weighted TLX.", limits: "Self-report; we use a 1–7 scale instead of 0–100." },
          { metric: "Time to first insight", why: "Minutes until the first Teach-Back scored ≥ 60 — when the learner could first explain a concept causally.", limits: "Only defined in Unified (Baseline has no teach-back)." },
          { metric: "Teach-back score", why: "Coverage of key terms from the source passage (70%), causal connectives (20%), adequate length (10%). Deterministic → reproducible.", limits: "Lexical overlap, not semantic grading." },
          { metric: "Baseline", why: "Plain prompt-and-wait chat over the same PDF with the same retrieval — no scaffolding, ambiguity gate or proposals.", limits: "Order/learning effects: counterbalance condition order across participants." },
        ]}
      />
    </div>
  );
}
