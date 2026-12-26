import { NextResponse } from "next/server";
import bench from "@/data/ambiguity-benchmark.json";
import { engine, modelInfo } from "@/lib/ambiguity/default";
import { rulesOnlyClassify } from "@/lib/ambiguity/engine";
import { judgeResolution, score, type BenchItem, type Prediction } from "@/lib/ambiguity/benchmark";
import { llmDistribution } from "@/lib/ambiguity/llm";
import { isLive, resolveProvider } from "@/lib/ai/provider";

export const maxDuration = 300;

/** Runs the 60-prompt labeled benchmark live. mode: "unified" (trained + context [+ LLM]) | "baseline" (keyword rules). */
export async function POST(req: Request) {
  const { mode = "unified", useLLM = false } = ((await req.json().catch(() => ({}))) ?? {}) as { mode?: "unified" | "baseline"; useLLM?: boolean };
  const items = (bench as { items: BenchItem[] }).items;
  const provider = resolveProvider(req.headers);
  const llm = useLLM && isLive(provider);

  const preds: Prediction[] = [];
  for (const it of items) {
    if (mode === "baseline") {
      const t0 = performance.now();
      const pred = rulesOnlyClassify(it.prompt);
      const gate = pred === "NONE" ? "run" : "clarify";
      preds.push({ id: it.id, prompt: it.prompt, label: it.label, pred, score: pred === "NONE" ? 0 : 1, gate, expected: it.expected, classCorrect: pred === it.label, resolutionCorrect: judgeResolution(it, gate, null), latencyMs: Math.round((performance.now() - t0) * 10) / 10 });
      continue;
    }
    const t0 = performance.now();
    const blend = llm ? await llmDistribution(provider, it.prompt, it.context) : null;
    const r = engine.analyze(it.prompt, it.context, blend);
    const top = r.interpretations[0];
    preds.push({
      id: it.id,
      prompt: it.prompt,
      label: it.label,
      pred: r.cls,
      score: r.score,
      gate: r.gate,
      topInterpretation: top ? { id: top.id, label: top.label, rewrite: top.rewrite } : undefined,
      resolvedPrompt: r.resolvedPrompt,
      expected: it.expected,
      classCorrect: r.cls === it.label,
      resolutionCorrect: judgeResolution(it, r.gate, r.resolvedPrompt, top?.id),
      latencyMs: Math.round((performance.now() - t0) * 10) / 10,
    });
  }
  const name = mode === "baseline" ? "Keyword-rules baseline" : llm ? `Trained classifier + context + ${provider.fastModel}` : "Trained classifier + context (local)";
  return NextResponse.json({ ...score(name, preds), model: modelInfo });
}
