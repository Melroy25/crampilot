// Lightweight, dependency-free NLP helpers used by the on-device study generator.

export const STOPWORDS = new Set(
  `a about above after again against all also am an and any are as at be because been before being below between both but by can could did do does doing down during each either few for from further had has have having he her here hers him his how i if in into is it its itself just let me more most my no nor not now of off on once only or other our ours out over own per same she should so some such than that the their them then there these they this those through to too under until up upon very was we were what when where which while who whom why will with within without would you your yours yet may might must shall one two three use used using uses via thus hence however therefore e.g i.e etc fig figure table section chapter page also often many much new well like make made see shown show given every removes remove requires require prevents prevent slows slow maintained maintain speeds speed trades trade satisfy satisfies states means called known includes including contains produces dissociate dissociates becomes gives keeps moves splits written happens happen occurs occur oscillate oscillates travel travels passes pass separate separates`.split(
    /\s+/,
  ),
);

/**
 * Sentence splitter that also understands notes: besides . ! ? it breaks on blank lines, bullets, numbered
 * items and lines that end without a continuing lowercase/comma (typical of handwritten or slide text).
 */
export function splitSentences(text: string): string[] {
  const blocks = text
    .replace(/\r/g, "")
    .split(/\n{2,}|\n(?=\s*(?:[-•*▪●→]|\d+[.)]\s|[a-z][.)]\s))|(?<=[^a-z,;:(\-\s])\n/);
  return blocks
    .flatMap((b) => b.replace(/\s+/g, " ").split(/(?<=[.!?])\s+(?=[A-Z0-9(“"])/))
    .map((s) => s.replace(/^[-•*▪●→]\s*/, "").trim())
    .filter((s) => s.length > 25 && s.length < 420 && /[a-z]{3}/i.test(s));
}

/** A token that looks like a real word (filters OCR noise such as "ee", "rr", "tll"). */
export function isWordLike(t: string) {
  if (t.length < 3 || !/^[a-z][a-z-]*[a-z]$/.test(t)) return false;
  if (/(.)\1\1/.test(t)) return false;
  if (t.length <= 4) return true; // short acronyms like sql, cnn, acid
  const vowels = (t.match(/[aeiouy]/g) ?? []).length / t.length;
  return vowels >= 0.2 && vowels <= 0.75;
}

export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z][a-z0-9-]{1,}/g) ?? []).filter((t) => !STOPWORDS.has(t));
}

export function words(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9']+/g) ?? [];
}

const titleCase = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());

// Generic academic nouns that make poor concept labels on their own.
const GENERIC = new Set(
  "function functions layer layers output outputs input inputs value values weight weights network networks set number time result results step steps process data example examples method methods approach case cases way problem problems term terms model models system systems information point points part parts form level type types order rate size small large first second previous next average distribution direction opposite position positions matrix single common choices behaves applies computed compute computes training".split(" "),
);

/** TF-IDF key-phrase extraction over pages (unigrams + bigrams). */
export function keyPhrases(pages: { page: number; text: string }[], k = 12) {
  const df = new Map<string, number>();
  const tf = new Map<string, number>();
  const where = new Map<string, Map<number, number>>();

  for (const p of pages) {
    const toks = tokenize(p.text);
    const grams: string[] = [...toks];
    // Bigrams only from tokens that are truly adjacent in the text (no stopword or punctuation between).
    for (const chunk of p.text.toLowerCase().split(/[.,;:()!?"]/)) {
      const raw = chunk.match(/[a-z][a-z0-9-]+/g) ?? [];
      for (let i = 0; i < raw.length - 1; i++) {
        if (!STOPWORDS.has(raw[i]) && !STOPWORDS.has(raw[i + 1]) && raw[i].length > 1) grams.push(`${raw[i]} ${raw[i + 1]}`);
      }
    }
    const seen = new Set<string>();
    for (const g of grams) {
      tf.set(g, (tf.get(g) ?? 0) + 1);
      if (!where.has(g)) where.set(g, new Map());
      const w = where.get(g)!;
      w.set(p.page, (w.get(p.page) ?? 0) + 1);
      if (!seen.has(g)) {
        seen.add(g);
        df.set(g, (df.get(g) ?? 0) + 1);
      }
    }
  }
  const N = Math.max(1, pages.filter((p) => p.text.trim()).length);
  const scored = [...tf.entries()]
    .filter(([g, c]) => c >= 2 && g.length > 3)
    // Terms on almost every page are running headers / templates, not concepts.
    .filter(([g]) => N < 5 || (df.get(g) ?? 0) / N < 0.6)
    .filter(([g]) => {
      const parts = g.split(" ");
      if (!parts.every(isWordLike)) return false;
      if (parts.length === 1) return !GENERIC.has(g) && g.length > 4;
      return !(GENERIC.has(parts[0]) && GENERIC.has(parts[1])) && !/^(stores?|uses?|using|called|makes?)$/.test(parts[0]);
    })
    .map(([g, c]) => {
      const idf = Math.log(1 + N / (df.get(g) ?? 1));
      const bigramBoost = g.includes(" ") ? 2.6 : 1;
      return { term: g, score: c * idf * bigramBoost };
    })
    .sort((a, b) => b.score - a.score);

  // Remove unigrams that are swallowed by a higher-ranked bigram
  const out: { term: string; label: string; score: number; pages: number[] }[] = [];
  for (const s of scored) {
    if (out.length >= k) break;
    const clash = out.findIndex((o) => o.term.includes(s.term) || s.term.includes(o.term));
    if (clash >= 0) {
      // A more specific bigram replaces a bare unigram it contains ("gradient" → "gradient descent").
      const o = out[clash];
      if (!o.term.includes(" ") && s.term.includes(" ") && s.score > o.score * 0.35 && !out.some((x) => x.term === s.term)) {
        const pg2 = [...(where.get(s.term)?.entries() ?? [])].sort((a, b) => b[1] - a[1]).map(([p]) => p);
        out[clash] = { term: s.term, label: titleCase(s.term), score: o.score, pages: pg2.slice(0, 3).sort((a, b) => a - b) };
      }
      continue;
    }
    const pg = [...(where.get(s.term)?.entries() ?? [])].sort((a, b) => b[1] - a[1]).map(([p]) => p);
    out.push({ term: s.term, label: titleCase(s.term), score: s.score, pages: pg.slice(0, 3).sort((a, b) => a - b) });
  }
  return out;
}

export interface SentenceRef {
  text: string;
  page: number;
}

export function sentencesWithPages(pages: { page: number; text: string }[]): SentenceRef[] {
  return pages.flatMap((p) => splitSentences(p.text).map((text) => ({ text, page: p.page })));
}

export const CUES = {
  definition: /\b(is (a|an|the)|are (a|the)?|refers to|is defined as|defined as|denotes|means|describes)\b/i,
  mechanism:
    /\b(first|then|next|finally|step|because|therefore|leads to|results in|causes|so that|computes?|propagat\w*|updates?|applies|multipl\w*|by (computing|applying|taking))\b/i,
  nuance:
    /\b(however|although|but|except|unless|limitation|caveat|fails?|problem|vanish\w*|explod\w*|edge case|trade-?off|in contrast|whereas|only if|sensitive)\b/i,
  causal: /\b(because|therefore|so|thus|hence|leads to|results in|causes|which means|due to|as a result)\b/i,
};

export function similarity(a: string, b: string) {
  const A = new Set(tokenize(a));
  const B = new Set(tokenize(b));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / Math.sqrt(A.size * B.size);
}

export function stem(w: string) {
  return w.replace(/(ations?|ing|ed|es|s|ly)$/, "");
}
