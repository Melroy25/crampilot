// Feature extraction for the PS 6 ambiguity classifier.
// Shared by the in-browser/API runtime AND the Node training script (run with native TS type-stripping),
// so it must only use relative `.ts` imports and erasable TypeScript.
import type { AmbiguityContext } from "../../types/workspace.ts";
import { POLYSEMY, POLYSEMY_TERMS, rankSenses } from "./lexicon.ts";

export const HASH_DIM = 2048;

export const REF_WORDS = ["this", "that", "it", "these", "those", "they", "them", "its", "there"];
export const REF_PHRASES = [
  "the above", "part above", "one above", "the previous", "the last one", "the other one", "the second one", "the first one",
  "what you just said", "the earlier", "same thing", "the former", "the latter", "we discussed", "you mentioned", "that step", "this part",
];
const DEICTIC_NOUNS = ["node", "card", "layer", "step", "example", "page", "chapter", "section", "summary", "bullet", "bullets", "flashcard", "map", "question"];
export const VAGUE_VERBS = [
  "summarize", "simplify", "improve", "fix", "shorten", "expand", "clean", "polish", "rework", "condense", "organize", "reorganize", "tidy",
  "better", "elaborate", "quiz", "study", "more", "highlight", "add", "explain", "help", "review", "go", "detail", "examples",
];
export const VAGUE_OBJECTS = ["everything", "stuff", "things", "the notes", "the material", "the content", "some parts", "a bit", "whole thing", "important", "some examples", "anything", "overall", "in general"];
export const EDIT_VERBS = ["rewrite", "replace", "overwrite", "regenerate", "redo", "change", "update", "edit", "revise", "delete", "remove", "refresh", "fix", "rephrase", "reword"];
export const MINE = ["my notes", "my edit", "my edits", "my version", "my wording", "my bullets", "i wrote", "i changed", "i edited", "my summary", "my explanation", "my changes", "i typed"];
export const CONFLICT_PAIRS: [string, string][] = [
  ["shorter", "more detail"], ["shorter", "detailed"], ["shorter", "longer"], ["simpler", "more technical"], ["simple", "technical"],
  ["keep", "remove"], ["keep", "change"], ["keep", "delete"], ["formal", "casual"], ["brief", "comprehensive"], ["concise", "exhaustive"], ["keep", "replace"],
];
const SCOPE_MARKERS = /\b(page|pages|p\.|chapter|section|layer|step|node|card|bullet|bullets|table|sentence|sentences|words|flashcards?|questions?|quiz on|about|on the|of the|for the)\b|\d+/;
const WH = /^(what|why|how|when|where|which|who|is|are|does|do|can|should|define|explain|compare|list|show|give|create|generate|add|translate|summarize|describe)\b/;

export interface RuleSignals {
  refWord: number;
  refPhrase: number;
  refBare: number; // pronoun not followed by a deictic noun
  deicticNoun: number;
  polyTerm: string | null;
  polyCueResolved: number;
  polyCtxResolved: number;
  vagueVerb: number;
  vagueObject: number;
  scopeMarker: number;
  shortPrompt: number;
  editVerb: number;
  mine: number;
  conflictPair: number;
  concreteTerm: number;
  ctxSelected: number;
  ctxSelectedHuman: number;
  ctxRecent: number;
  ctxDomain: number;
  question: number;
  wordCount: number;
}

export const norm = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9'\s-]/g, " ").replace(/\s+/g, " ").trim()} `;
const has = (t: string, w: string) => t.includes(` ${w} `);

export function signals(prompt: string, ctx: AmbiguityContext = {}): RuleSignals {
  const t = norm(prompt);
  const toks = t.trim().split(" ").filter(Boolean);
  const wc = toks.length;

  let refWord = 0;
  let refBare = 0;
  let deictic = 0;
  toks.forEach((w, i) => {
    if (!REF_WORDS.includes(w)) return;
    // "it" inside fixed idioms ("is it", "make it") still counts; "that" as complementizer ("so that", "that is") doesn't.
    if (w === "that" && i > 0 && ["so", "such", "than", "now"].includes(toks[i - 1])) return;
    if (w === "that" && i > 0 && /^(is|are|was|means|the|a)$/.test(toks[i + 1] ?? "") && i > 1) return;
    refWord++;
    const next = toks[i + 1] ?? "";
    if (DEICTIC_NOUNS.includes(next) || DEICTIC_NOUNS.includes(toks[i + 2] ?? "")) deictic++;
    else refBare++;
  });
  const refPhrase = REF_PHRASES.filter((p) => t.includes(` ${p} `) || t.includes(` ${p}`)).length;

  const docTerms = (ctx.docTerms ?? []).map((d) => d.toLowerCase());
  const concrete = docTerms.some((d) => d.length > 3 && t.includes(d)) ? 1 : 0;

  let polyTerm: string | null = null;
  let polyCue = 0;
  let polyCtx = 0;
  for (const term of POLYSEMY_TERMS) {
    if (!t.includes(` ${term} `) && !t.includes(` ${term}s `) && !t.includes(` ${term}?`)) continue;
    polyTerm = term;
    const senses = POLYSEMY[term];
    const cueHits = senses.map((s) => s.cues.filter((c) => c !== term && t.includes(c)).length);
    polyCue = Math.max(...cueHits) > 0 && cueHits.filter((h) => h > 0).length === 1 ? 1 : 0;
    // two different domain terms that are themselves polysemous but co-occur (e.g., "layer normalization") count as cues
    if (/\b(batch|layer|feature)\s+normalization\b|\bconvolution(al)?\b|\bneural\b|\bsql\b|\btransformers?\b|\bcpu\b|\bacid\b/.test(t)) polyCue = 1;
    const ctxText = [ctx.domain ?? "", ...(ctx.docTerms ?? []), ctx.docTitle ?? ""].join(" ");
    const ranked = rankSenses(term, ctxText, ctx.domain);
    polyCtx = ranked[0] && ranked[0].p >= 0.55 ? 1 : 0;
    break;
  }

  const vagueVerb = VAGUE_VERBS.filter((v) => has(t, v)).length;
  const vagueObject = VAGUE_OBJECTS.filter((o) => t.includes(` ${o}`)).length;
  const scopeMarker = SCOPE_MARKERS.test(t) ? 1 : 0;
  const editVerb = EDIT_VERBS.filter((v) => has(t, v)).length;
  const mine = MINE.filter((m) => t.includes(` ${m}`)).length;
  const conflictPair = CONFLICT_PAIRS.some(([a, b]) => t.includes(a) && t.includes(b)) ? 1 : 0;

  return {
    refWord,
    refPhrase,
    refBare,
    deicticNoun: deictic,
    polyTerm,
    polyCueResolved: polyCue,
    polyCtxResolved: polyCtx,
    vagueVerb,
    vagueObject,
    scopeMarker,
    shortPrompt: wc <= 4 ? 1 : 0,
    editVerb,
    mine,
    conflictPair,
    concreteTerm: concrete,
    ctxSelected: ctx.selected ? 1 : 0,
    ctxSelectedHuman: ctx.selected?.lastEditedBy === "human" ? 1 : 0,
    ctxRecent: ctx.recentTopic ? 1 : 0,
    ctxDomain: ctx.domain ? 1 : 0,
    question: WH.test(t.trim()) || prompt.trim().endsWith("?") ? 1 : 0,
    wordCount: wc,
  };
}

export const DENSE_NAMES = [
  "bias", "ref_word", "ref_phrase", "ref_bare", "deictic_noun", "poly_term", "poly_cue", "poly_ctx", "poly_unresolved",
  "vague_verb", "vague_object", "scope_marker", "no_scope_vague", "short", "edit_verb", "mine", "conflict_pair",
  "concrete_term", "ctx_selected", "ctx_selected_human", "edit_x_human", "edit_x_selected_ai", "ctx_recent", "ctx_domain",
  "question", "long", "ref_bare_x_ctx", "deictic_x_selected", "poly_x_cue_or_ctx",
];
export const FEATURE_DIM = HASH_DIM + DENSE_NAMES.length;

function fnv(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) % HASH_DIM;
}

/** Sparse feature vector: hashed uni/bi-grams (L2-normalized) + dense linguistic/context signals. */
export function featurize(prompt: string, ctx: AmbiguityContext = {}): { idx: number[]; val: number[]; sig: RuleSignals } {
  const sig = signals(prompt, ctx);
  const toks = norm(prompt).trim().split(" ").filter(Boolean);
  const grams = new Map<number, number>();
  toks.forEach((w, i) => {
    grams.set(fnv(`u:${w}`), 1);
    if (i < toks.length - 1) grams.set(fnv(`b:${w}_${toks[i + 1]}`), 1);
  });
  const n = Math.sqrt(grams.size || 1);
  const idx: number[] = [];
  const val: number[] = [];
  for (const [k] of grams) {
    idx.push(k);
    val.push(0.6 / n);
  }
  const c = (x: number) => Math.min(1, x);
  const dense = [
    1,
    c(sig.refWord),
    c(sig.refPhrase),
    c(sig.refBare),
    c(sig.deicticNoun),
    sig.polyTerm ? 1 : 0,
    sig.polyCueResolved,
    sig.polyCtxResolved,
    sig.polyTerm && !sig.polyCueResolved ? 1 : 0,
    c(sig.vagueVerb / 2),
    c(sig.vagueObject),
    sig.scopeMarker,
    sig.vagueVerb && !sig.scopeMarker && !sig.concreteTerm && !sig.polyTerm ? 1 : 0,
    sig.shortPrompt,
    c(sig.editVerb),
    c(sig.mine),
    sig.conflictPair,
    sig.concreteTerm,
    sig.ctxSelected,
    sig.ctxSelectedHuman,
    sig.editVerb && sig.ctxSelectedHuman ? 1 : 0,
    sig.editVerb && sig.ctxSelected && !sig.ctxSelectedHuman ? 1 : 0,
    sig.ctxRecent,
    sig.ctxDomain,
    sig.question,
    sig.wordCount >= 9 ? 1 : 0,
    sig.refBare && (sig.ctxSelected || sig.ctxRecent) ? 1 : 0,
    sig.deicticNoun && sig.ctxSelected ? 1 : 0,
    sig.polyTerm && (sig.polyCueResolved || sig.polyCtxResolved) ? 1 : 0,
  ];
  dense.forEach((v, i) => {
    if (v) {
      idx.push(HASH_DIM + i);
      val.push(v);
    }
  });
  return { idx, val, sig };
}
