// Answer-style preference model. Pure TS, no React.
// Each style dimension is a small Dirichlet (one count per option). Evidence from feedback, follow-up wording
// and behaviour (read aloud, copy) adds weighted counts; older evidence decays so recent taste wins.
// A dimension is only applied once one option is clearly ahead: enough evidence and P >= threshold.

export const DIMS = {
  length: ["short", "medium", "detailed"],
  format: ["paragraphs", "bullets", "steps"],
  level: ["simple", "standard", "technical"],
  example: ["no", "yes"],
} as const;
export type Dim = keyof typeof DIMS;
export type Option<D extends Dim> = (typeof DIMS)[D][number];
export type Style = { [D in Dim]?: Option<D> };
export type Counts = { [D in Dim]: number[] };

export const LEARN = { prior: 0.5, decay: 0.95, minEvidence: 1.5, threshold: 0.6, maxEvents: 40 };

export interface LearnEvent {
  at: number;
  source: "feedback" | "request" | "wording" | "behaviour";
  signal: string; // plain words: what the user did
  effect: string; // plain words: what it taught the model
}
export interface StyleModel {
  counts: Counts;
  events: LearnEvent[];
  answers: number; // answers given with a learned style
}

const zeros = (): Counts => ({ length: [0, 0, 0], format: [0, 0, 0], level: [0, 0, 0], example: [0, 0] });
export const EMPTY: StyleModel = { counts: zeros(), events: [], answers: 0 };

export type Evidence = Style; // which option each touched dimension should move towards

/** Posterior probabilities for one dimension. */
export function probs(m: StyleModel, d: Dim): number[] {
  const c = m.counts[d];
  const total = c.reduce((a, b) => a + b, 0) + LEARN.prior * c.length;
  return c.map((x) => (x + LEARN.prior) / total);
}
export const evidenceOf = (m: StyleModel, d: Dim) => m.counts[d].reduce((a, b) => a + b, 0);

/** What the model would ask the AI for now, with its confidence per dimension. */
export function predict(m: StyleModel): { style: Style; confidence: Partial<Record<Dim, number>> } {
  const style: Record<string, string> = {};
  const confidence: Partial<Record<Dim, number>> = {};
  for (const d of Object.keys(DIMS) as Dim[]) {
    const p = probs(m, d);
    const best = p.indexOf(Math.max(...p));
    if (evidenceOf(m, d) >= LEARN.minEvidence && p[best] >= LEARN.threshold) {
      style[d] = DIMS[d][best];
      confidence[d] = p[best];
    }
  }
  return { style: style as Style, confidence };
}

/** Adds weighted evidence (negative weight = "less of this"). Everything else decays a little. */
export function learn(m: StyleModel, ev: Evidence, weight: number, event: Omit<LearnEvent, "at">, now = Date.now()): StyleModel {
  const counts = zeros();
  for (const d of Object.keys(DIMS) as Dim[]) {
    const opts = DIMS[d] as readonly string[];
    counts[d] = m.counts[d].map((x) => x * LEARN.decay);
    const want = ev[d];
    if (want === undefined) continue;
    const i = opts.indexOf(want);
    if (i >= 0) counts[d][i] = Math.max(0, counts[d][i] + weight);
  }
  return { ...m, counts, events: [...m.events, { ...event, at: now }].slice(-LEARN.maxEvents) };
}

/** Style wording in the user's own message ("in short", "bullet points", "step by step"…). */
const WORDING: { re: RegExp; ev: Evidence; label: string }[] = [
  { re: /\b(in short|briefly|brief|short(er)? (answer|version|please)|tl;?dr|in (one|a few|1|2) (line|sentence)s?|keep it short|too long|concise)\b/i, ev: { length: "short" }, label: "short answers" },
  { re: /\b(in detail|detailed|elaborate|more detail|explain (more|further|fully)|in depth|deep dive|too short)\b/i, ev: { length: "detailed" }, label: "detailed answers" },
  { re: /\b(bullet(s| points?)?|as a list|in points|point ?wise|key points)\b/i, ev: { format: "bullets" }, label: "bullet points" },
  { re: /\b(step[- ]by[- ]step|steps|walk me through|procedure)\b/i, ev: { format: "steps" }, label: "step-by-step" },
  { re: /\b(simple|simply|simpler|easy words|eli5|like i'?m (5|five|a kid)|layman|beginner|plain english)\b/i, ev: { level: "simple" }, label: "simple wording" },
  { re: /\b(technical(ly)?|formal(ly)?|precise(ly)?|rigorous|with (the )?math|equations?|derivation)\b/i, ev: { level: "technical" }, label: "technical wording" },
  { re: /\b(example|for instance|e\.g\.|real[- ]life|analogy)\b/i, ev: { example: "yes" }, label: "examples" },
];

/** What a message's wording says about style. `afterAnswer`: a follow-up straight after an answer counts more. */
export function fromWording(text: string): { ev: Evidence; labels: string[] } {
  const ev: Record<string, string> = {};
  const labels: string[] = [];
  for (const w of WORDING)
    if (w.re.test(text)) {
      Object.assign(ev, w.ev);
      labels.push(w.label);
    }
  return { ev: ev as Evidence, labels };
}

export const ADJUSTMENTS = [
  { id: "shorter", label: "Shorter", ev: { length: "short" } as Evidence },
  { id: "detail", label: "More detail", ev: { length: "detailed" } as Evidence },
  { id: "bullets", label: "Bullets", ev: { format: "bullets" } as Evidence },
  { id: "steps", label: "Steps", ev: { format: "steps" } as Evidence },
  { id: "simpler", label: "Simpler", ev: { level: "simple" } as Evidence },
  { id: "example", label: "Add example", ev: { example: "yes" } as Evidence },
] as const;

export const WORDS: Record<string, string> = {
  short: "Short", medium: "Medium length", detailed: "Detailed", paragraphs: "Paragraphs", bullets: "Bullet points", steps: "Step by step",
  simple: "Simple words", standard: "Standard", technical: "Technical", yes: "With an example", no: "No examples",
};
export const describe = (s: Style) =>
  (Object.keys(DIMS) as Dim[]).filter((d) => s[d] && !(d === "example" && s[d] === "no")).map((d) => WORDS[s[d] as string]);

/** Instructions for the AI. */
export function instructions(s: Style): string {
  const out: string[] = [];
  if (s.length === "short") out.push("Keep it short: 2–3 sentences or at most 4 bullets (~50 words).");
  if (s.length === "medium") out.push("Medium length (~100 words).");
  if (s.length === "detailed") out.push("Be thorough: up to ~220 words, cover the why and the how.");
  if (s.format === "bullets") out.push('Format as "- " bullet points.');
  if (s.format === "steps") out.push('Format as numbered steps "1. ", "2. ".');
  if (s.format === "paragraphs") out.push("Write in short paragraphs, no bullets.");
  if (s.level === "simple") out.push("Use simple everyday words, define any jargon, like explaining to a beginner.");
  if (s.level === "technical") out.push("Use precise technical terms and formal definitions.");
  if (s.example === "yes") out.push('End with one concrete example, starting "Example:".');
  return out.join(" ");
}

/** Offline: shape extracted sentences the same way the AI would. */
export function shapeOffline(sentences: string[], s: Style): string {
  const n = s.length === "short" ? 2 : s.length === "detailed" ? 6 : 3;
  const picked = sentences.slice(0, n);
  if (s.format === "bullets") return picked.map((x) => `- ${x}`).join("\n");
  if (s.format === "steps") return picked.map((x, i) => `${i + 1}. ${x}`).join("\n");
  return picked.join(" ");
}

/** Storage is untrusted. */
export function parseModel(v: unknown): StyleModel {
  const o = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  const c = (typeof o.counts === "object" && o.counts !== null ? o.counts : {}) as Record<string, unknown>;
  const counts = zeros();
  for (const d of Object.keys(DIMS) as Dim[]) {
    const arr = c[d];
    if (Array.isArray(arr) && arr.length === counts[d].length && arr.every((x) => typeof x === "number" && Number.isFinite(x) && x >= 0 && x < 1e4))
      counts[d] = arr as number[];
  }
  const events = Array.isArray(o.events)
    ? (o.events as LearnEvent[]).filter((e) => e && typeof e.signal === "string" && typeof e.effect === "string" && Number.isFinite(e.at)).slice(-LEARN.maxEvents)
    : [];
  const answers = typeof o.answers === "number" && Number.isFinite(o.answers) ? o.answers : 0;
  return { counts, events, answers };
}

/** What an answer actually looked like — so a 👍, 👎, read-aloud or copy can teach something. */
export function observe(text: string): Evidence {
  const words = text.split(/\s+/).filter(Boolean).length;
  const bullets = (text.match(/^\s*[-•]\s/gm) ?? []).length;
  const steps = (text.match(/^\s*\d+[.)]\s/gm) ?? []).length;
  return {
    length: words < 70 ? "short" : words < 150 ? "medium" : "detailed",
    format: steps >= 2 ? "steps" : bullets >= 2 ? "bullets" : "paragraphs",
    ...(/\b(example:|for example|e\.g\.)/i.test(text) ? { example: "yes" as const } : {}),
  };
}
