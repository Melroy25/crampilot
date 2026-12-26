// PS 6 ambiguity middleware: trained classifier → calibrated uncertainty → context grounding → threshold gate.
// Pure & isomorphic (browser, API route, Node benchmark script).
import type { AmbiguityClass, AmbiguityContext, AmbiguityGate, AmbiguityResult, Interpretation } from "../../types/workspace.ts";
import { featurize, type RuleSignals } from "./features.ts";
import { POLYSEMY, rankSenses } from "./lexicon.ts";

export const THRESHOLDS = { run: 0.3, clarify: 0.65 } as const;
export const GROUNDING_DISCOUNT = 0.6;

const CLASSES: AmbiguityClass[] = ["NONE", "REFERENTIAL", "LEXICAL_POLYSEMY", "SCOPE_UNDERSPECIFIED", "EDIT_CONFLICT"];

export interface ModelFile {
  classes: AmbiguityClass[];
  temperature: number;
  weights: number[][]; // [featureIndex, w_class0..w_class4]
  metrics?: Record<string, unknown>;
  trainedAt?: string;
}

export interface Engine {
  probs: (prompt: string, ctx?: AmbiguityContext) => { probs: Record<AmbiguityClass, number>; sig: RuleSignals };
  analyze: (prompt: string, ctx?: AmbiguityContext, blend?: Partial<Record<AmbiguityClass, number>> | null) => AmbiguityResult;
}

const softmax = (z: number[], T: number) => {
  const m = Math.max(...z);
  const e = z.map((v) => Math.exp((v - m) / T));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / s);
};

const REF_RE = /\b(this|that|it|these|those|them|they|there|the (part|one) above|the previous one|the last one|the other one|the second one|the first one|the same thing|what you just said)\b/i;

export function createEngine(model: ModelFile): Engine {
  const W = new Map<number, number[]>();
  for (const row of model.weights) W.set(row[0], row.slice(1));

  const probs = (prompt: string, ctx: AmbiguityContext = {}) => {
    const { idx, val, sig } = featurize(prompt, ctx);
    const z = [0, 0, 0, 0, 0];
    idx.forEach((j, n) => {
      const w = W.get(j);
      if (w) for (let k = 0; k < 5; k++) z[k] += w[k] * val[n];
    });
    const p = softmax(z, model.temperature);
    return { probs: Object.fromEntries(model.classes.map((c, i) => [c, p[i]])) as Record<AmbiguityClass, number>, sig };
  };

  const analyze = (prompt: string, ctx: AmbiguityContext = {}, blend?: Partial<Record<AmbiguityClass, number>> | null): AmbiguityResult => {
    const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
    const { probs: local, sig } = probs(prompt, ctx);
    // Optional ensemble with an LLM fast-tier distribution (50/50 average of probabilities).
    const p = blend ? (Object.fromEntries(CLASSES.map((c) => [c, 0.5 * local[c] + 0.5 * (blend[c] ?? 0)])) as Record<AmbiguityClass, number>) : local;
    let cls = CLASSES.reduce((a, b) => (p[b] > p[a] ? b : a), "NONE" as AmbiguityClass);
    let score = 1 - p.NONE; // calibrated probability that the prompt is ambiguous
    // Safety rule: "explain this" with nothing selected and no topic named always asks, even if the classifier says clear.
    const vague = unclearReferent(prompt, ctx);
    if (vague && cls !== "EDIT_CONFLICT") cls = "REFERENTIAL";
    const built = buildInterpretations(cls, prompt, ctx, sig);
    if (cls !== "NONE" && built.grounded) score *= GROUNDING_DISCOUNT; // context-grounded → lower uncertainty
    if (cls === "EDIT_CONFLICT") score = Math.max(score, THRESHOLDS.clarify + 0.05); // human edits are never silently resolved
    if (vague) score = Math.max(score, THRESHOLDS.clarify + 0.05);
    score = Math.round(Math.min(1, Math.max(0, score)) * 100) / 100;

    let gate: AmbiguityGate = "run";
    if (cls !== "NONE") {
      if (score >= THRESHOLDS.clarify) gate = "clarify";
      else if (score >= THRESHOLDS.run) gate = built.grounded && built.resolved ? "auto_resolve" : "clarify";
      else gate = built.grounded && built.resolved ? "auto_resolve" : "run";
    }
    const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
    return {
      cls,
      score,
      gate,
      probs: p,
      trigger: built.trigger,
      reason: built.reason,
      interpretations: built.items,
      resolvedPrompt: gate === "auto_resolve" ? built.resolved : null,
      engine: blend ? "local+llm" : "local",
      latencyMs: Math.round((t1 - t0) * 10) / 10,
    };
  };

  return { probs, analyze };
}

/* ------------------------------ interpretations & grounding ------------------------------ */

function normalize(items: Omit<Interpretation, "id">[]): Interpretation[] {
  const s = items.reduce((a, b) => a + b.probability, 0) || 1;
  return items.map((it, i) => ({ ...it, id: `i${i}`, probability: Math.round((it.probability / s) * 100) / 100 }));
}

// Words that carry no topic: the request verb, filler and chat shorthand.
const FILLER = new Set(
  "a an the can could would will you u pls plz please me i we to of for in on about and or is are was be do does did what whats what's how why which where when who explain explaining describe tell show give say simplify simpler simply more again mean means meaning meant work works working happen happens elaborate detail details summarize summarise expand clarify rewrite rephrase help understand get mention mentioned pdf".split(" "),
);
const PRONOUNS = new Set(["this", "that", "it", "these", "those", "them", "they", "there", "its", "it's"]);

/** A short request whose only subject is "this/it/that", with no node selected and no topic named. */
export function unclearReferent(prompt: string, ctx: AmbiguityContext): boolean {
  if (ctx.selected) return false;
  const lower = prompt.toLowerCase();
  const words = lower.match(/[a-z']+/g) ?? [];
  if (words.length === 0 || words.length > 12 || !words.some((w) => PRONOUNS.has(w))) return false;
  if ((ctx.docTerms ?? []).some((t) => t && lower.includes(t.toLowerCase()))) return false;
  return words.every((w) => FILLER.has(w) || PRONOUNS.has(w));
}

function buildInterpretations(cls: AmbiguityClass, prompt: string, ctx: AmbiguityContext, sig: RuleSignals) {
  const sel = ctx.selected?.label ?? null;
  const recent = ctx.recentTopic ?? null;
  const out = { items: [] as Interpretation[], grounded: false, resolved: null as string | null, trigger: null as string | null, reason: "" };

  if (cls === "REFERENTIAL") {
    const m = prompt.match(REF_RE);
    out.trigger = m?.[0] ?? null;
    const cands = [sel, recent, ...(ctx.docTerms ?? []).slice(0, 3).map((t) => t.replace(/\b\w/g, (c) => c.toUpperCase()))].filter(Boolean) as string[];
    const uniq = [...new Set(cands)].slice(0, 3);
    // "this" is grounded by a selected node, or by a topic the prompt itself names. The last topic is only offered as a choice.
    const named = (ctx.docTerms ?? []).find((t) => t && prompt.toLowerCase().includes(t.toLowerCase())) ?? null;
    out.grounded = Boolean(sel || named);
    const referent = sel ?? named;
    out.resolved = sel && m ? prompt.replace(REF_RE, `“${sel}”`) : named ? prompt : null;
    out.reason = out.grounded ? `“${out.trigger}” → ${referent} (from ${sel ? "selection" : "your message"})` : `“${out.trigger ?? "this"}” has no referent: select a node or name it`;
    out.items = normalize(
      uniq.length
        ? uniq.map((u, i) => ({ label: `“${out.trigger ?? "this"}” = ${u}`, rewrite: m ? prompt.replace(REF_RE, `“${u}”`) : `${prompt} (about ${u})`, probability: i === 0 && out.grounded ? 0.6 : 0.3 }))
        : [{ label: "The selected node", rewrite: prompt, probability: 0.5 }, { label: "The whole document", rewrite: `${prompt} (whole document)`, probability: 0.5 }],
    );
  } else if (cls === "LEXICAL_POLYSEMY") {
    const term = sig.polyTerm ?? Object.keys(POLYSEMY).find((t) => prompt.toLowerCase().includes(t)) ?? null;
    out.trigger = term;
    if (term) {
      const ctxText = [ctx.domain ?? "", ...(ctx.docTerms ?? []), ctx.docTitle ?? "", recent ?? "", sel ?? ""].join(" ");
      const ranked = rankSenses(term, ctxText, ctx.domain);
      out.grounded = ranked[0].p >= 0.55;
      const top = ranked[0].sense;
      out.resolved = out.grounded ? `${prompt.replace(/[.?!]$/, "")} — meaning ${top.label}` : null;
      out.reason = out.grounded ? `“${term}” resolved to ${top.label} from document context` : `“${term}” has ${ranked.length} senses; context does not decide`;
      const items = ranked.slice(0, 2).map((r) => ({ label: r.sense.label, rewrite: `${prompt.replace(/[.?!]$/, "")} — meaning ${r.sense.label}`, probability: r.p, senseId: r.sense.id }));
      out.items = normalize([...items, { label: "Compare both", rewrite: `Compare the senses of “${term}”: ${ranked.slice(0, 2).map((r) => r.sense.label).join(" vs ")}`, probability: 0.15 }]).map((it, i) => ({ ...it, id: (items[i] as { senseId?: string } | undefined)?.senseId ?? it.id }));
    }
  } else if (cls === "SCOPE_UNDERSPECIFIED") {
    out.trigger = prompt.trim().split(/\s+/)[0] ?? null;
    out.grounded = Boolean(sel);
    out.resolved = sel ? `${prompt.replace(/[.?!]$/, "")} — only for “${sel}”, in 3 bullets` : null;
    out.reason = sel ? `Scope narrowed to the selected item “${sel}”` : "No target, extent or format given";
    out.items = normalize([
      ...(sel ? [{ label: `Only “${sel}”`, rewrite: `${prompt.replace(/[.?!]$/, "")} — only for “${sel}”, in 3 bullets`, probability: 0.55 }] : []),
      { label: "Key ideas · 5 bullets", rewrite: `${prompt.replace(/[.?!]$/, "")} — the whole document as 5 key bullets`, probability: 0.3 },
      { label: "Section by section", rewrite: `${prompt.replace(/[.?!]$/, "")} — one line per section with page numbers`, probability: 0.2 },
    ]);
  } else if (cls === "EDIT_CONFLICT") {
    out.trigger = (prompt.match(/\b(rewrite|replace|overwrite|regenerate|redo|change|update|edit|revise|delete|remove|fix|keep|shorter|simpler)\b/i) ?? [null])[0];
    out.grounded = false;
    out.reason = sig.ctxSelectedHuman || sig.mine ? "Target contains human-authored content" : "Request has contradictory constraints";
    out.items = normalize([
      { label: "Propose as suggestion (keep my edit)", rewrite: `${prompt} [MODE: proposal-only, never overwrite human text]`, probability: 0.55 },
      { label: "Merge into my edit", rewrite: `${prompt} [MODE: merge, preserve human sentences]`, probability: 0.3 },
      { label: "Replace my edit (explicit)", rewrite: `${prompt} [MODE: replace — human confirmed]`, probability: 0.15 },
    ]);
  } else {
    out.reason = "Clear intent, target and terms";
  }
  return out;
}

/* ------------------------------ Rules-only baseline (for comparison) ------------------------------ */

/** A naive keyword baseline — what a typical hand-rolled check would do. Used only in the benchmark. */
export function rulesOnlyClassify(prompt: string): AmbiguityClass {
  const t = ` ${prompt.toLowerCase()} `;
  if (/\b(rewrite|replace|overwrite|delete)\b/.test(t)) return "EDIT_CONFLICT";
  if (/\b(this|that|it|these|those|them)\b/.test(t)) return "REFERENTIAL";
  if (Object.keys(POLYSEMY).some((term) => t.includes(` ${term}`))) return "LEXICAL_POLYSEMY";
  if (prompt.trim().split(/\s+/).length <= 4) return "SCOPE_UNDERSPECIFIED";
  return "NONE";
}
