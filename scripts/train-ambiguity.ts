// Trains the PS 6 on-device ambiguity classifier (multinomial logistic regression + temperature scaling).
// Run: npm run train   (Node >= 22.18 strips TypeScript types natively)
//
// Data: a template-generated TRAINING corpus (data/ambiguity-train.json, written by this script).
// The 60-prompt benchmark (data/ambiguity-benchmark.json) is hand-written separately and is NEVER used here;
// any training prompt that collides with a benchmark prompt is dropped.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { featurize, FEATURE_DIM, DENSE_NAMES, HASH_DIM } from "../lib/ambiguity/features.ts";
import { POLYSEMY } from "../lib/ambiguity/lexicon.ts";

type Cls = "NONE" | "REFERENTIAL" | "LEXICAL_POLYSEMY" | "SCOPE_UNDERSPECIFIED" | "EDIT_CONFLICT";
const CLASSES: Cls[] = ["NONE", "REFERENTIAL", "LEXICAL_POLYSEMY", "SCOPE_UNDERSPECIFIED", "EDIT_CONFLICT"];
interface Ctx {
  selected?: { kind: "node" | "card" | "example" | "recall"; label: string; lastEditedBy: "human" | "ai" | "system" } | null;
  recentTopic?: string | null;
  domain?: string | null;
  docTerms?: string[];
}
interface Ex { prompt: string; context: Ctx; label: Cls }

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/* ------------------------------ deterministic RNG ------------------------------ */
let seed = 1337;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pick = <T>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const end = () => pick([".", "?", "", "!", "."]);

/* ------------------------------ vocab ------------------------------ */
const CONCEPTS = [
  "gradient descent", "the softmax layer", "dropout", "weight decay", "the loss curve", "SQL joins", "B-tree indexes", "the attention head",
  "the Adam optimizer", "cross-validation", "the confusion matrix", "overfitting", "the output layer", "mini-batch sampling", "early stopping",
  "ReLU units", "the encoder", "database indexing", "foreign keys", "learning rate schedules", "the chain rule", "the hidden layer",
  "residual connections", "the decoder", "max pooling", "the validation set", "the Raft protocol", "eventual consistency", "two-phase commit",
  "the forward pass", "weight initialization", "the sigmoid function", "data augmentation", "feature maps", "the training loop",
];
const NODE_LABELS = ["Gradient Descent", "Loss Functions", "Softmax", "Dropout", "Optimizers", "Chain Rule", "Indexes", "Encoder", "Replication", "Pooling"];
const CARD_LABELS = ["Skeleton · Core intuition", "Mechanism · Step-by-step flow", "Nuance · Edge cases & limits"];
const DOMAINS: { domain: string; terms: string[] }[] = [
  { domain: "ml", terms: ["neural", "gradient", "training", "layer"] },
  { domain: "databases", terms: ["schema", "sql", "table", "query"] },
  { domain: "distributed", terms: ["replica", "consensus", "cluster"] },
  { domain: "os", terms: ["process", "scheduler", "syscall"] },
];
const POLY_TERMS = Object.keys(POLYSEMY);

const ctxNone = (): Ctx => ({});
const ctxSel = (who: "human" | "ai"): Ctx => {
  const kind = pick(["node", "card"] as const);
  return { selected: { kind, label: kind === "node" ? pick(NODE_LABELS) : pick(CARD_LABELS), lastEditedBy: who } };
};
const ctxRecent = (): Ctx => ({ recentTopic: pick(NODE_LABELS) });
const ctxDomain = (): Ctx => {
  const d = pick(DOMAINS);
  return { domain: d.domain, docTerms: d.terms };
};
const randomCtx = (): Ctx => pick([ctxNone, ctxNone, () => ctxSel("ai"), ctxRecent, ctxDomain])();

/* ------------------------------ templates ------------------------------ */
const gen: Ex[] = [];
const add = (prompt: string, label: Cls, context: Ctx = randomCtx()) => gen.push({ prompt: cap(prompt.trim()), label, context });

// REFERENTIAL — referent missing from the prompt
const REFS = ["this", "that", "it", "these", "those", "them", "the previous one", "the last one", "the other one", "the one above", "what you just said", "the earlier point", "the same thing", "this part", "that bit", "the former", "the latter"];
const REF_VERBS = ["explain", "clarify", "break down", "elaborate on", "go deeper into", "tell me more about", "give an example of", "rephrase", "unpack", "illustrate", "walk me through", "visualize", "simplify"];
const REF_Q = [
  "why does {r} happen", "how is {r} computed", "where does {r} come from", "is {r} always true", "what would change if we removed {r}",
  "can you show {r} on the map", "does {r} apply to {c}", "how does {r} relate to {c}", "what causes {r}", "when would {r} fail",
  "who introduced {r}", "can I skip {r}", "is {r} on the exam", "how important is {r}", "what's wrong with {r}", "should I memorize {r}",
];
for (let i = 0; i < 260; i++) {
  const r = pick(REFS);
  const s = rnd() < 0.45 ? `${pick(REF_VERBS)} ${r}${end()}` : pick(REF_Q).replace("{r}", r).replace("{c}", pick(CONCEPTS)) + "?";
  add(s, "REFERENTIAL", pick([ctxNone, ctxNone, () => ctxSel("ai"), ctxRecent, ctxDomain])());
}

// LEXICAL_POLYSEMY — polysemous term, no cue in the prompt
const LEX_Q = ["what is {t}", "explain {t}", "define {t}", "how does {t} work", "give me an overview of {t}", "what's the role of {t}", "tell me about {t}", "describe {t}", "why do we need {t}", "how do you compute {t}", "what does {t} mean", "is {t} important", "summarize {t}", "what are the types of {t}", "how should I think about {t}"];
const LEX_SUFFIX = ["", " simply", " in one line", " for the exam", " quickly", " in plain words", " please", " with an analogy"];
for (let i = 0; i < 260; i++) {
  const t = pick(POLY_TERMS);
  const s = pick(LEX_Q).replace("{t}", rnd() < 0.5 ? t : `the ${t}`) + pick(LEX_SUFFIX) + end();
  add(s, "LEXICAL_POLYSEMY", pick([ctxNone, ctxNone, ctxDomain, () => ctxSel("ai")])());
}

// SCOPE_UNDERSPECIFIED — vague action/extent/format
const SCOPE_V = ["summarize", "simplify", "improve", "fix up", "shorten", "expand", "clean up", "polish", "rework", "condense", "organize", "tidy up", "make better", "elaborate", "quiz me", "help me study", "explain more", "add examples", "add more detail", "highlight key points", "review", "go over", "make notes", "break down"];
const SCOPE_O = ["", " everything", " the notes", " the material", " stuff", " things", " the content", " some parts", " a bit", " the whole thing", " anything important", " in general", " overall", " some of the stuff", " what matters"];
for (let i = 0; i < 260; i++) {
  add(`${pick(SCOPE_V)}${pick(SCOPE_O)}${end()}`, "SCOPE_UNDERSPECIFIED", pick([ctxNone, ctxNone, ctxNone, () => ctxSel("ai"), ctxDomain])());
}

// EDIT_CONFLICT — would overwrite human edits, or contradictory constraints
const EDIT_V = ["rewrite", "replace", "overwrite", "regenerate", "redo", "change", "update", "edit", "revise", "refresh", "reword", "rephrase", "fix"];
const ARTIFACT = ["the selected card", "the current node", "the summary", "the bullets", "the worked example", "this node", "this card", "these bullets", "the node text", "the layer", "the explanation", "the flashcard"];
const MINE = ["my notes", "my edit", "my version", "my wording", "my bullets", "my summary", "my explanation", "what I wrote", "the text I typed", "my changes"];
const PAIRS: [string, string][] = [["shorter", "more detailed"], ["simpler", "more technical"], ["brief", "comprehensive"], ["formal", "casual"], ["concise", "exhaustive"], ["shorter", "longer"]];
for (let i = 0; i < 110; i++) add(`${pick(EDIT_V)} ${pick(ARTIFACT)}${pick(["", " completely", " from scratch", " with your version", " using the textbook", " in your own words"])}${end()}`, "EDIT_CONFLICT", ctxSel("human"));
for (let i = 0; i < 80; i++) add(`${pick(["replace", "overwrite", "delete", "throw away", "discard", "swap out"])} ${pick(MINE)}${pick(["", " with yours", " with the textbook definition", " and use the AI version", " with something better", ` about ${pick(CONCEPTS)}`])}${end()}`, "EDIT_CONFLICT", randomCtx());
for (let i = 0; i < 70; i++) {
  const [a, b] = pick(PAIRS);
  add(pick([`make it ${a} but ${b}`, `make the ${pick(["summary", "card", "node", "notes"])} ${a} and also ${b}`, `I want this ${a} yet ${b}`, `${a} please, but also ${b}`]) + end(), "EDIT_CONFLICT", randomCtx());
}
for (let i = 0; i < 40; i++) add(`keep ${pick(MINE)} but ${pick(["change", "remove", "delete", "replace"])} ${pick(["the explanation", "everything else", "the whole meaning", "all of the content"])}${end()}`, "EDIT_CONFLICT", randomCtx());

// NONE — clear prompts (incl. hard negatives: pronouns with antecedents, polysemous terms WITH cues, edits on AI content)
const NONE_Q = ["explain {c}", "what is {c}", "how does {c} work", "define {c}", "why do we use {c}", "compare {c} and {c2}", "give an example of {c}", "list the steps of {c}", "what are the limitations of {c}", "how is {c} different from {c2}", "draw a map of {c}", "create flashcards about {c}"];
const NONE_C = ["", " in 3 bullet points", " with a concrete example", " step by step", " in two sentences", " for a beginner", ` using page ${40 + Math.floor(rnd() * 9)}`, " as a short table", " in under 50 words", " with the formula"];
for (let i = 0; i < 300; i++) {
  const c = pick(CONCEPTS);
  let c2 = pick(CONCEPTS);
  if (c2 === c) c2 = pick(CONCEPTS);
  add(pick(NONE_Q).replace("{c}", c).replace("{c2}", c2) + pick(NONE_C) + end(), "NONE", randomCtx());
}
for (let i = 0; i < 160; i++) {
  const t = pick(POLY_TERMS);
  const sense = pick(POLYSEMY[t]);
  const cue = pick(sense.cues.filter((x) => x !== t));
  add(pick([`explain ${t} in ${cue}`, `how does ${t} work in the context of ${cue}`, `what is ${cue} ${t}`, `define ${t} as used in ${cue}`, `give an example of ${t} for ${cue}`, `why does ${t} matter for ${cue}`]) + end(), "NONE", randomCtx());
}
for (let i = 0; i < 80; i++) {
  const c = pick(CONCEPTS);
  add(pick([`explain ${c} and why it matters`, `what is ${c} and how is it used`, `describe ${c} and where it fails`, `show ${c} and its main formula`, `define ${c} and give two examples of it`]) + end(), "NONE", randomCtx());
}
for (let i = 0; i < 70; i++) {
  const ctx = ctxSel("ai");
  add(pick([`rewrite the ${ctx.selected!.label} ${ctx.selected!.kind} more concisely`, `translate the ${ctx.selected!.label} ${ctx.selected!.kind} into French`, `add two bullets about ${pick(CONCEPTS)} to the selected card`, `rename the selected node to ${pick(NODE_LABELS)}`, `shorten the ${ctx.selected!.label} summary to one sentence`]) + end(), "NONE", ctx);
}
for (let i = 0; i < 60; i++) {
  add(pick([`summarize pages ${40 + Math.floor(rnd() * 5)} to ${45 + Math.floor(rnd() * 4)} in ${2 + Math.floor(rnd() * 4)} bullets`, `create ${3 + Math.floor(rnd() * 6)} flashcards on ${pick(CONCEPTS)}`, `quiz me with 5 questions on ${pick(CONCEPTS)}`, `add a node about ${pick(CONCEPTS)} under ${pick(NODE_LABELS)}`, `simplify the explanation of ${pick(CONCEPTS)} for a high-school student`]) + end(), "NONE", randomCtx());
}

/* ------------------------------ leakage guard ------------------------------ */
const bench = JSON.parse(readFileSync(join(root, "data/ambiguity-benchmark.json"), "utf8")) as { items: { prompt: string }[] };
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const benchKeys = new Set(bench.items.map((b) => key(b.prompt)));
const seen = new Set<string>();
const data = gen.filter((e) => {
  const k = key(e.prompt) + JSON.stringify(e.context);
  if (benchKeys.has(key(e.prompt)) || seen.has(k)) return false;
  seen.add(k);
  return true;
});
const leaked = gen.filter((e) => benchKeys.has(key(e.prompt))).length;
writeFileSync(join(root, "data/ambiguity-train.json"), JSON.stringify({ generatedBy: "scripts/train-ambiguity.ts", seed: 1337, count: data.length, items: data }, null, 1));

/* ------------------------------ split ------------------------------ */
for (let i = data.length - 1; i > 0; i--) {
  const j = Math.floor(rnd() * (i + 1));
  [data[i], data[j]] = [data[j], data[i]];
}
const nVal = Math.floor(data.length * 0.2);
const val = data.slice(0, nVal);
const train = data.slice(nVal);
const X = (d: Ex[]) => d.map((e) => featurize(e.prompt, e.context));
const Xtr = X(train);
const Xva = X(val);
const ytr = train.map((e) => CLASSES.indexOf(e.label));
const yva = val.map((e) => CLASSES.indexOf(e.label));

/* ------------------------------ softmax regression (SGD + L2) ------------------------------ */
const K = CLASSES.length;
const W: Float64Array[] = Array.from({ length: K }, () => new Float64Array(FEATURE_DIM));
const logits = (x: { idx: number[]; val: number[] }) => W.map((w) => x.idx.reduce((a, j, n) => a + w[j] * x.val[n], 0));
const softmax = (z: number[], T = 1) => {
  const m = Math.max(...z);
  const e = z.map((v) => Math.exp((v - m) / T));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / s);
};
const EPOCHS = 40;
const L2 = 1e-4;
const order = Xtr.map((_, i) => i);
for (let ep = 0; ep < EPOCHS; ep++) {
  const lr = 0.35 / (1 + ep * 0.15);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  for (const i of order) {
    const x = Xtr[i];
    const p = softmax(logits(x));
    for (let k = 0; k < K; k++) {
      const g = p[k] - (ytr[i] === k ? 1 : 0);
      const w = W[k];
      x.idx.forEach((j, n) => {
        w[j] -= lr * (g * x.val[n] + L2 * w[j]);
      });
    }
  }
}

/* ------------------------------ temperature scaling on validation ------------------------------ */
const nll = (T: number) => -Xva.reduce((a, x, i) => a + Math.log(Math.max(1e-9, softmax(logits(x), T)[yva[i]])), 0) / Xva.length;
let bestT = 1;
let bestN = Infinity;
for (let T = 0.5; T <= 4.01; T += 0.05) {
  const v = nll(T);
  if (v < bestN) {
    bestN = v;
    bestT = Math.round(T * 100) / 100;
  }
}
const acc = (Xs: typeof Xtr, ys: number[]) => Xs.filter((x, i) => {
  const p = softmax(logits(x));
  return p.indexOf(Math.max(...p)) === ys[i];
}).length / Xs.length;

// Expected calibration error (10 bins) on validation
const ece = (() => {
  const bins = Array.from({ length: 10 }, () => ({ n: 0, conf: 0, acc: 0 }));
  Xva.forEach((x, i) => {
    const p = softmax(logits(x), bestT);
    const c = Math.max(...p);
    const b = bins[Math.min(9, Math.floor(c * 10))];
    b.n++;
    b.conf += c;
    b.acc += p.indexOf(c) === yva[i] ? 1 : 0;
  });
  return bins.reduce((a, b) => a + (b.n ? (b.n / Xva.length) * Math.abs(b.acc / b.n - b.conf / b.n) : 0), 0);
})();

const model = {
  version: 1,
  trainedAt: new Date().toISOString(),
  classes: CLASSES,
  hashDim: HASH_DIM,
  dense: DENSE_NAMES,
  temperature: bestT,
  metrics: {
    trainSize: train.length,
    valSize: val.length,
    trainAcc: Math.round(acc(Xtr, ytr) * 1000) / 1000,
    valAcc: Math.round(acc(Xva, yva) * 1000) / 1000,
    valNLL: Math.round(bestN * 1000) / 1000,
    valECE: Math.round(ece * 1000) / 1000,
    benchmarkLeakageDropped: leaked,
    classCounts: Object.fromEntries(CLASSES.map((c) => [c, data.filter((d) => d.label === c).length])),
  },
  // Sparse weights: only non-negligible entries are kept → [featureIndex, w0..w4]
  weights: (() => {
    const rows: number[][] = [];
    for (let j = 0; j < FEATURE_DIM; j++) {
      const ws = W.map((w) => Math.round(w[j] * 10000) / 10000);
      if (ws.some((v) => Math.abs(v) >= 0.0005)) rows.push([j, ...ws]);
    }
    return rows;
  })(),
};
writeFileSync(join(root, "lib/ambiguity/model.json"), JSON.stringify(model));
console.log("[train] examples:", data.length, "| train", train.length, "| val", val.length, "| leakage dropped:", leaked);
console.log("[train] train acc", model.metrics.trainAcc, "| val acc", model.metrics.valAcc, "| T*", bestT, "| val NLL", model.metrics.valNLL, "| ECE", model.metrics.valECE);
console.log("[train] non-zero weight rows:", model.weights.length, "→ lib/ambiguity/model.json");
