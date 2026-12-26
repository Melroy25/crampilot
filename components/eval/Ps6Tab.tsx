"use client";
import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Play, XCircle } from "lucide-react";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";
import type { BenchReport } from "@/lib/ambiguity/benchmark";
import { readLS, writeLS } from "@/lib/persistence/local";
import { Button, Pill } from "@/components/ui/primitives";
import { CompareBars, ConfusionMatrix, Kpi, Method, Section } from "./charts";
import { pct } from "@/lib/eval/stats";
import { cn } from "@/lib/utils";

const SHORT = ["None", "Referential", "Lexical", "Scope", "Edit conflict"];
const KEY = "kf:bench:v1";
type Reports = { unified?: BenchReport & { model?: { trainedAt?: string; metrics?: Record<string, unknown> } }; baseline?: BenchReport };

export function Ps6Tab({ runSignal }: { runSignal: number }) {
  const settings = useWorkspaceStore((s) => s.settings);
  const serverAI = useWorkspaceStore((s) => s.serverAI);
  const llmAvailable = settings.explicit ? settings.provider !== "mock" : !!serverAI?.live;
  const aiHeaders = useWorkspaceStore((s) => s.aiHeaders);
  const [reports, setReports] = useState<Reports>({});
  const [running, setRunning] = useState(false);
  const [useLLM, setUseLLM] = useState(false);
  const [filter, setFilter] = useState<"fail" | "all">("fail");

  useEffect(() => setReports(readLS<Reports>(KEY, {})), []);

  const run = async () => {
    setRunning(true);
    try {
      const call = (mode: string) =>
        fetch("/api/ambiguity/benchmark", { method: "POST", headers: { "Content-Type": "application/json", ...aiHeaders() }, body: JSON.stringify({ mode, useLLM }) }).then((r) => r.json());
      const [baseline, unified] = await Promise.all([call("baseline"), call("unified")]);
      const next = { baseline, unified };
      setReports(next);
      writeLS(KEY, next);
    } finally {
      setRunning(false);
    }
  };

  useEffect(() => {
    if (runSignal > 0) void run();
  }, [runSignal]); // eslint-disable-line react-hooks/exhaustive-deps

  const u = reports.unified;
  const b = reports.baseline;
  const preds = (u?.predictions ?? []).filter((p) => filter === "all" || !p.classCorrect || !p.resolutionCorrect);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-violet-200/70 bg-violet-50/40 px-5 py-4">
        <div>
          <p className="text-sm font-semibold text-violet-900">60-prompt labeled benchmark · held out from training</p>
          <p className="text-xs text-violet-800/70">10 per ambiguous class + 20 clear prompts · each with workspace context & expected resolution</p>
        </div>
        <div className="flex items-center gap-3">
          {llmAvailable && (
            <label className="flex items-center gap-1.5 text-xs text-slate-600">
              <input type="checkbox" checked={useLLM} onChange={(e) => setUseLLM(e.target.checked)} className="accent-violet-600" /> Add AI second opinion
            </label>
          )}
          <Button variant="purple" onClick={() => void run()} disabled={running}>
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Run benchmark
          </Button>
        </div>
      </div>

      {!u ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-surface p-12 text-center text-sm text-slate-500">No run yet — press “Run benchmark”. Results are computed live, never stored constants.</div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-4">
            <Kpi label="Macro F1 (5 classes)" value={u.macroF1.toFixed(2)} delta={b ? `${u.macroF1 >= b.macroF1 ? "+" : ""}${(u.macroF1 - b.macroF1).toFixed(2)} vs keyword baseline` : undefined} good={!!b && u.macroF1 > b.macroF1} sub={`Accuracy ${pct(u.accuracy)}`} />
            <Kpi label="Detection F1 (ambiguous vs clear)" value={u.detection.f1.toFixed(2)} sub={`95% bootstrap CI ${u.detection.f1CI.map((x) => x.toFixed(2)).join("–")}`} />
            <Kpi label="Clear-prompt false-positive rate" value={pct(u.clearFPR)} delta={b ? `baseline ${pct(b.clearFPR)}` : undefined} good={!!b && u.clearFPR < b.clearFPR} sub={`Wilson 95% CI ${pct(u.clearFPRCI[0], 0)}–${pct(u.clearFPRCI[1], 0)} · n=20`} />
            <Kpi label="Resolution accuracy" value={pct(u.resolutionAcc)} sub={`Ambiguous only: ${pct(u.resolutionAccAmbiguous)} · ${u.meanLatencyMs.toFixed(1)} ms/prompt`} />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Section title="Baseline vs. unified gate" sub={`Same 60 prompts · baseline = keyword rules · run ${new Date(u.ranAt).toLocaleTimeString()}`}>
              <CompareBars
                groups={[
                  { label: "Macro F1", baseline: b?.macroF1 ?? null, unified: u.macroF1, max: 1, format: (v) => v.toFixed(2) },
                  { label: "Detection F1", baseline: b?.detection.f1 ?? null, unified: u.detection.f1, max: 1, format: (v) => v.toFixed(2) },
                  { label: "Clear FPR", baseline: b?.clearFPR ?? null, unified: u.clearFPR, max: 1, lowerIsBetter: true },
                  { label: "Resolution acc.", baseline: b?.resolutionAcc ?? null, unified: u.resolutionAcc, max: 1 },
                ]}
              />
              <p className="mt-3 text-[11px] text-slate-400">Engine: {u.engine}{u.model?.trainedAt ? ` · model trained ${new Date(u.model.trainedAt).toLocaleDateString()}` : ""}</p>
            </Section>

            <Section title="5-class confusion matrix" sub="Rows = ground truth · columns = prediction">
              <ConfusionMatrix labels={SHORT} m={u.confusion} />
              <table className="mt-4 w-full text-xs">
                <thead className="text-slate-400">
                  <tr>
                    <th className="text-left font-medium">Class</th>
                    <th className="font-medium">n</th>
                    <th className="font-medium">Precision</th>
                    <th className="font-medium">Recall</th>
                    <th className="font-medium">F1</th>
                  </tr>
                </thead>
                <tbody>
                  {u.perClass.map((c, i) => (
                    <tr key={c.cls} className="border-t border-slate-100 text-center tabular-nums">
                      <td className="py-1.5 text-left text-slate-700">{SHORT[i]}</td>
                      <td>{c.support}</td>
                      <td>{pct(c.precision)}</td>
                      <td>{pct(c.recall)}</td>
                      <td className="font-semibold">{c.f1.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>
          </div>

          <Section
            title="Inspect predictions"
            sub="Every row is reproducible with `npm run bench`"
            right={
              <div className="flex gap-1">
                {(["fail", "all"] as const).map((f) => (
                  <button key={f} onClick={() => setFilter(f)} className={cn("rounded-full px-3 py-1 text-xs", filter === f ? "bg-ink text-ink-fg" : "text-slate-500 hover:bg-slate-100")}>
                    {f === "fail" ? `Failures (${u.predictions.filter((p) => !p.classCorrect || !p.resolutionCorrect).length})` : "All 60"}
                  </button>
                ))}
              </div>
            }
          >
            <div className="divide-y divide-slate-100">
              {preds.map((p) => (
                <div key={p.id} className="grid grid-cols-[48px_1fr_auto] items-center gap-3 py-2 text-xs">
                  <span className="font-mono text-slate-400">{p.id}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-slate-800">{p.prompt}</span>
                    <span className="text-slate-400">
                      expected {p.label.toLowerCase()} → <b className={p.classCorrect ? "text-emerald-600" : "text-rose-600"}>{p.pred.toLowerCase()}</b> · gate {p.gate} (exp. {p.expected.gate}) · score {p.score.toFixed(2)}
                    </span>
                  </span>
                  <span className="flex gap-1">
                    <Pill tone={p.classCorrect ? "emerald" : "rose"} icon={p.classCorrect ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}>class</Pill>
                    <Pill tone={p.resolutionCorrect ? "emerald" : "rose"}>resolution</Pill>
                  </span>
                </div>
              ))}
              {preds.length === 0 && <p className="py-6 text-center text-xs text-slate-400">No failures in this run.</p>}
            </div>
          </Section>
        </>
      )}

      <Method
        items={[
          { metric: "Ambiguity (definition)", why: "A prompt is ambiguous if ≥2 readings change the output: unresolved referent, polysemous term, missing scope, or conflict with human-authored content.", limits: "Single-annotator labels; English only." },
          { metric: "Macro F1 over 5 classes", why: "Weights each ambiguity type equally, so rare-but-costly edit conflicts count as much as clear prompts.", limits: "n=60 → wide CIs; per-class n=10." },
          { metric: "Clear-prompt FPR", why: "PS 6 asks for behaviour when no ambiguity exists: over-asking adds friction. Share of the 20 clear prompts that did not run immediately.", limits: "Wilson CI reported because n=20 is small." },
          { metric: "Resolution accuracy", why: "Correct resolution = right gate (run / auto-resolve / clarify) AND, for auto-resolve, the expected referent or word sense.", limits: "Measures the system's choice, not user satisfaction." },
          { metric: "Baseline", why: "Keyword rules (pronoun / polysemous word / short prompt ⇒ ambiguous), the typical hand-rolled check. A no-gate prompt-and-wait system scores detection F1 = 0.", limits: "A stronger LLM-only baseline can be run by adding a key." },
          { metric: "Train/test separation", why: "Classifier trained on 1.6k template-generated prompts (data/ambiguity-train.json); exact benchmark collisions are removed before training.", limits: "Templates and benchmark were written by the same team → optimistic bias possible." },
        ]}
      />
    </div>
  );
}
