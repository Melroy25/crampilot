// Benchmark scorer for PS 6. Computes everything from real predictions — nothing is hard-coded.
import type { AmbiguityClass, AmbiguityContext, AmbiguityGate } from "../../types/workspace.ts";

export const CLASSES: AmbiguityClass[] = ["NONE", "REFERENTIAL", "LEXICAL_POLYSEMY", "SCOPE_UNDERSPECIFIED", "EDIT_CONFLICT"];

export interface BenchItem {
  id: string;
  label: AmbiguityClass;
  prompt: string;
  context: AmbiguityContext;
  expected: { gate: AmbiguityGate; referent?: string; senseId?: string };
}

export interface Prediction {
  id: string;
  prompt: string;
  label: AmbiguityClass;
  pred: AmbiguityClass;
  score: number;
  gate: AmbiguityGate;
  topInterpretation?: { id: string; label: string; rewrite: string };
  resolvedPrompt?: string | null;
  expected: BenchItem["expected"];
  classCorrect: boolean;
  resolutionCorrect: boolean;
  latencyMs: number;
}

export interface ClassMetric {
  cls: AmbiguityClass;
  support: number;
  precision: number;
  recall: number;
  f1: number;
}

export interface BenchReport {
  engine: string;
  ranAt: number;
  n: number;
  confusion: number[][]; // [true][pred]
  perClass: ClassMetric[];
  accuracy: number; // = micro-F1 for single-label
  macroF1: number;
  detection: { precision: number; recall: number; f1: number; f1CI: [number, number] };
  clearFPR: number;
  clearFPRCI: [number, number];
  resolutionAcc: number;
  resolutionAccAmbiguous: number;
  meanLatencyMs: number;
  predictions: Prediction[];
}

const safe = (a: number, b: number) => (b === 0 ? 0 : a / b);
const f1 = (p: number, r: number) => (p + r === 0 ? 0 : (2 * p * r) / (p + r));

export function judgeResolution(item: BenchItem, gate: AmbiguityGate, resolved: string | null | undefined, topId?: string) {
  if (gate !== item.expected.gate) return false;
  if (gate === "auto_resolve") {
    if (item.expected.referent && !(resolved ?? "").includes(item.expected.referent)) return false;
    if (item.expected.senseId && topId !== item.expected.senseId) return false;
  }
  return true;
}

function wilson(k: number, n: number, z = 1.96): [number, number] {
  if (n === 0) return [0, 0];
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = p + (z * z) / (2 * n);
  const m = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [Math.max(0, (c - m) / d), Math.min(1, (c + m) / d)];
}

function detectionF1(preds: Prediction[]) {
  const tp = preds.filter((p) => p.label !== "NONE" && p.pred !== "NONE").length;
  const fp = preds.filter((p) => p.label === "NONE" && p.pred !== "NONE").length;
  const fn = preds.filter((p) => p.label !== "NONE" && p.pred === "NONE").length;
  const precision = safe(tp, tp + fp);
  const recall = safe(tp, tp + fn);
  return { precision, recall, f1: f1(precision, recall) };
}

export function score(engineName: string, preds: Prediction[]): BenchReport {
  const idx = (c: AmbiguityClass) => CLASSES.indexOf(c);
  const confusion = CLASSES.map(() => CLASSES.map(() => 0));
  for (const p of preds) confusion[idx(p.label)][idx(p.pred)]++;
  const perClass = CLASSES.map((c, i) => {
    const tp = confusion[i][i];
    const support = confusion[i].reduce((a, b) => a + b, 0);
    const predicted = confusion.reduce((a, row) => a + row[i], 0);
    const precision = safe(tp, predicted);
    const recall = safe(tp, support);
    return { cls: c, support, precision, recall, f1: f1(precision, recall) };
  });
  const det = detectionF1(preds);

  // Bootstrap 95% CI for detection F1 (seeded, 1000 resamples)
  let s = 42;
  const r = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const boots: number[] = [];
  for (let b = 0; b < 1000; b++) boots.push(detectionF1(preds.map(() => preds[Math.floor(r() * preds.length)])).f1);
  boots.sort((a, b) => a - b);

  const clear = preds.filter((p) => p.label === "NONE");
  const fpClear = clear.filter((p) => p.gate !== "run").length;
  const amb = preds.filter((p) => p.label !== "NONE");
  return {
    engine: engineName,
    ranAt: Date.now(),
    n: preds.length,
    confusion,
    perClass,
    accuracy: safe(preds.filter((p) => p.classCorrect).length, preds.length),
    macroF1: perClass.reduce((a, b) => a + b.f1, 0) / perClass.length,
    detection: { ...det, f1CI: [boots[25], boots[974]] },
    clearFPR: safe(fpClear, clear.length),
    clearFPRCI: wilson(fpClear, clear.length),
    resolutionAcc: safe(preds.filter((p) => p.resolutionCorrect).length, preds.length),
    resolutionAccAmbiguous: safe(amb.filter((p) => p.resolutionCorrect).length, amb.length),
    meanLatencyMs: preds.reduce((a, b) => a + b.latencyMs, 0) / Math.max(1, preds.length),
    predictions: preds,
  };
}
