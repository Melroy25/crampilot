// PS 3 · Claim Check: every sentence an AI proposal adds is checked against the PDF text.
// Pure TS. A sentence is "found" when the PDF has a close sentence AND the claim brings no new key terms.

import { isWordLike, STOPWORDS, tokenize } from "./text";

export type ClaimState = "found" | "partly" | "missing";
export interface Claim {
  text: string; // the sentence as shown
  state: ClaimState;
  page: number | null; // page of the closest PDF sentence
  source: string | null; // that sentence (for the hover)
  newTerms: string[]; // words that never appear in the PDF
}

// Ordinary words that say nothing about facts; they are never counted as "new terms".
const PLAIN = new Set(
  "consequently overall simply simple single specific specifically certain different various typically usually generally mainly especially important main key larger smaller bigger better efficient efficiently effectively allow allows allowing enable enables enabling help helps support supports supporting within whose while instead rather both each other others itself themselves something someone everything also around across along toward towards including include includes called known way ways part parts thing things kind kinds type types able unable less more most much many several whole entire directly indirectly together further already still really clearly mostly largely partly fully only even though although whereas since unlike like similar similarly overall basic basically core central role roles perform performs performing function functions specialized specialised enabling distinct separate within inside outside".split(
    " ",
  ),
);

// Verbs of relation and other general wording: a paraphrase may use them without adding a fact.
const GENERAL = new Set(
  "consist comprise contain involve include originate arise derive result occur produce form create become remain require provide consider describe depend rely exist lead cause affect allow enable mean represent refer relate connect combine divide split join build make take give keep hold carry move change turn begin start end finish continue increase decrease reduce raise lower limit expand grow shrink store release control regulate maintain ensure explain show reveal suggest indicate demonstrate illustrate highlight emphasize summarize define determine identify classify compare contrast distinguish differ vary range follow precede appear seem tend focus base consistently essentially fundamentally primarily mostly commonly normally naturally overall respectively".split(
    " ",
  ),
);
const plainWord = (w: string) => {
  const base = w.replace(/(ies|es|s|ed|ing|d)$/, "");
  return (
    PLAIN.has(w) ||
    GENERAL.has(w) ||
    GENERAL.has(base) ||
    GENERAL.has(`${base}e`) ||
    GENERAL.has(w.replace(/ly$/, ""))
  );
};
const dashes = (t: string) => t.replace(/[‐-―−]/g, "-");

const norm = (w: string) =>
  w.toLowerCase().replace(/(ations?|ically|ies|ing|ed|es|s|ly)$/, "");
const CITE =
  /\[\s*p\.?\s*\d+(?:\s*[,–-]\s*\d+)*\s*\]|【[^】]*】|\(p\.?\s*\d+\)/gi;

/** Sentences of an AI text: one per bullet / line, then split on sentence ends. */
export function claimSentences(text: string): string[] {
  return text
    .split(/\n+/)
    .map((l) => l.replace(/^\s*(?:[-•*▪●→]|\d+[.)])\s*/, "").trim())
    .flatMap((l) => l.split(/(?<=[.!?])\s+(?=[A-Z0-9(“"])/))
    .map((s) => s.trim())
    .filter((s) => s.replace(CITE, "").trim().length >= 8);
}

export interface PdfIndex {
  sentences: { text: string; page: number; stems: Set<string> }[];
  vocab: Set<string>; // normalised words
  prefixes: Set<string>; // first 6 letters of longer words (catches prokaryotes ↔ prokaryotic)
}

export function indexPdf(pages: { page: number; text: string }[]): PdfIndex {
  const sentences = pages.flatMap((p) =>
    p.text
      .replace(/\s+/g, " ")
      .split(/(?<=[.!?])\s+/)
      .map((t) => ({ text: t.trim(), page: p.page, stems: stems(t) }))
      .filter((s) => s.text.length > 12),
  );
  const vocab = new Set<string>();
  const prefixes = new Set<string>();
  for (const p of pages)
    for (const w of dashes(p.text)
      .toLowerCase()
      .match(/[a-z][a-z-]+/g) ?? []) {
      vocab.add(norm(w));
      if (w.length >= 6) prefixes.add(w.slice(0, 6));
    }
  return { sentences, vocab, prefixes };
}

/** Word stems, so "proofreads" matches "proofreading" and "errors" matches "error". */
const stems = (t: string) =>
  new Set(
    tokenize(dashes(t))
      .map((w) => w.replace(/(ations?|ing|ers?|ed|es|s|ly)$/, ""))
      .filter((w) => w.length > 2),
  );
const overlap = (a: Set<string>, b: Set<string>) => {
  if (!a.size || !b.size) return 0;
  let n = 0;
  for (const x of a) if (b.has(x)) n++;
  return n / Math.sqrt(a.size * b.size);
};

const known = (w: string, ix: PdfIndex) =>
  ix.vocab.has(norm(w)) || (w.length >= 6 && ix.prefixes.has(w.slice(0, 6)));

/** Check one AI text against the PDF. */
export function checkClaims(text: string, ix: PdfIndex): Claim[] {
  return claimSentences(text).map((sentence) => {
    const plain = dashes(sentence).replace(CITE, " ");
    // Closest single PDF sentence, and the closest pair on one page (AI often merges two sentences).
    let best = {
      sim: 0,
      page: null as number | null,
      source: null as string | null,
    };
    const mine = stems(plain);
    ix.sentences.forEach((s, i) => {
      const next = ix.sentences[i + 1];
      const pair =
        next && next.page === s.page ? `${s.text} ${next.text}` : null;
      const a = overlap(mine, s.stems);
      const b = pair
        ? overlap(mine, new Set([...s.stems, ...next.stems])) * 0.95
        : 0;
      if (Math.max(a, b) > best.sim)
        best = {
          sim: Math.max(a, b),
          page: s.page,
          source: a >= b ? s.text : pair,
        };
    });
    const content = [
      ...new Set(
        (plain.toLowerCase().match(/[a-z][a-z-]+/g) ?? []).filter(
          (w) =>
            w.length >= 4 &&
            isWordLike(w) &&
            !STOPWORDS.has(w) &&
            !plainWord(w),
        ),
      ),
    ];
    const unknown = content.filter((w) => !known(w, ix));
    // Only technical-looking words count as new facts: long words, words with digits, or names (capitalised mid-sentence).
    const named = new Set(
      (plain.match(/(?<=\S\s+)[A-Z][a-zA-Z0-9-]+/g) ?? []).map((w) =>
        w.toLowerCase(),
      ),
    );
    const newTerms = unknown.filter(
      (w) => w.length >= 7 || /\d/.test(w) || named.has(w),
    );
    const ratio = content.length ? unknown.length / content.length : 0;
    const state: ClaimState =
      best.sim >= 0.3 && newTerms.length <= 1
        ? "found"
        : best.sim >= 0.2 && ratio <= 0.5
          ? "partly"
          : "missing";
    return {
      text: sentence,
      state,
      page: best.page,
      source: best.source,
      newTerms,
    };
  });
}

/** How many sentences are not fully backed by the PDF. */
export const unbacked = (claims?: Claim[]) =>
  (claims ?? []).filter((c) => c.state !== "found").length;
