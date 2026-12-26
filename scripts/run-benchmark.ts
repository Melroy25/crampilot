// CLI benchmark: node scripts/run-benchmark.ts  → prints the same metrics the /eval page computes.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createEngine, rulesOnlyClassify, type ModelFile } from "../lib/ambiguity/engine.ts";
import { judgeResolution, score, type BenchItem, type Prediction } from "../lib/ambiguity/benchmark.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const model = JSON.parse(readFileSync(join(root, "lib/ambiguity/model.json"), "utf8")) as ModelFile;
const bench = JSON.parse(readFileSync(join(root, "data/ambiguity-benchmark.json"), "utf8")) as { items: BenchItem[] };
const engine = createEngine(model);

const unified: Prediction[] = bench.items.map((it) => {
  const r = engine.analyze(it.prompt, it.context);
  const top = r.interpretations[0];
  return {
    id: it.id, prompt: it.prompt, label: it.label, pred: r.cls, score: r.score, gate: r.gate,
    topInterpretation: top, resolvedPrompt: r.resolvedPrompt, expected: it.expected,
    classCorrect: r.cls === it.label, resolutionCorrect: judgeResolution(it, r.gate, r.resolvedPrompt, top?.id), latencyMs: r.latencyMs,
  };
});
const baseline: Prediction[] = bench.items.map((it) => {
  const pred = rulesOnlyClassify(it.prompt);
  const gate = pred === "NONE" ? "run" : "clarify";
  return { id: it.id, prompt: it.prompt, label: it.label, pred, score: pred === "NONE" ? 0 : 1, gate, expected: it.expected, classCorrect: pred === it.label, resolutionCorrect: judgeResolution(it, gate, null), latencyMs: 0 };
});
const noGate: Prediction[] = bench.items.map((it) => ({ id: it.id, prompt: it.prompt, label: it.label, pred: "NONE", score: 0, gate: "run", expected: it.expected, classCorrect: it.label === "NONE", resolutionCorrect: judgeResolution(it, "run", null), latencyMs: 0 }));

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
for (const rep of [score("No gate (prompt-and-wait)", noGate), score("Keyword rules baseline", baseline), score("KNOWFLOW trained + context", unified)]) {
  console.log(`\n=== ${rep.engine} (n=${rep.n}) ===`);
  console.log(`macro-F1 ${rep.macroF1.toFixed(3)} | acc ${pct(rep.accuracy)} | detect F1 ${rep.detection.f1.toFixed(3)} [${rep.detection.f1CI.map((v) => v.toFixed(2)).join(", ")}] | clear FPR ${pct(rep.clearFPR)} | resolution ${pct(rep.resolutionAcc)}`);
  for (const c of rep.perClass) console.log(`  ${c.cls.padEnd(22)} P ${c.precision.toFixed(2)} R ${c.recall.toFixed(2)} F1 ${c.f1.toFixed(2)} (n=${c.support})`);
  if (rep.engine.startsWith("KNOWFLOW")) {
    const fails = rep.predictions.filter((p) => !p.classCorrect || !p.resolutionCorrect);
    console.log(`  failures (${fails.length}):`);
    for (const f of fails) console.log(`   ${f.id.padEnd(4)} ${f.label} → ${f.pred} gate=${f.gate} (exp ${f.expected.gate}) s=${f.score} :: ${f.prompt}`);
    writeFileSync(join(root, "docs/benchmark-latest.json"), JSON.stringify({ ...rep, predictions: rep.predictions }, null, 1));
  }
}
