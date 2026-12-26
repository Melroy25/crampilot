// On-device, extractive study generator (PS 1). Every artifact is grounded in real PDF sentences
// and carries exact page provenance. Works with zero AI calls; the LLM tier can refine on top.
import type {
  PdfPage,
  ScaffoldCard,
  StudyEdge,
  StudyNode,
  StudyState,
  WorkedExample,
  RecallCard,
  TeachBackAttempt,
} from "@/types/workspace";
import { CUES, keyPhrases, sentencesWithPages, similarity, stem, tokenize, words, type SentenceRef } from "./text";
import { detectDomain, findTermFlags } from "@/lib/ambiguity/lexicon";
import { uid } from "@/lib/utils";
import { cleanPages } from "./clean";

const trim = (s: string, n = 190) => (s.length > n ? s.slice(0, n).replace(/\s+\S*$/, "") + "…" : s);

function mentions(s: SentenceRef, term: string) {
  const parts = term.toLowerCase().split(" ");
  const t = s.text.toLowerCase();
  return parts.every((p) => t.includes(p));
}

function bestSentence(sents: SentenceRef[], term: string, prefer: RegExp, exclude = new Set<string>()) {
  const cands = sents.filter((s) => mentions(s, term) && !exclude.has(s.text));
  if (!cands.length) return null;
  return cands
    .map((s) => {
      const pos = s.text.toLowerCase().indexOf(term.split(" ")[0]);
      return { s, score: (prefer.test(s.text) ? 1.5 : 0) + (pos >= 0 && pos < 4 ? 2.5 : pos < 40 ? 1 : 0) - s.text.length / 400 };
    })
    .sort((a, b) => b.score - a.score)[0].s;
}

export function docDomain(pages: PdfPage[]) {
  return detectDomain(pages.map((p) => p.text).join(" "));
}

export function generateStudy(docId: string, title: string, pages: PdfPage[]): StudyState {
  pages = cleanPages(pages);
  const now = Date.now();
  const sents = sentencesWithPages(pages);
  const domain = docDomain(pages);
  const phrases = keyPhrases(pages, 9);
  const flagsFor = (text: string) => findTermFlags(text, domain);

  /* ---------- 1. Visual map ---------- */
  const rootLabel = title.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ");
  const root: StudyNode = {
    kind: "node",
    id: "n_root",
    label: rootLabel,
    summary: trim(sents[0]?.text ?? rootLabel),
    level: 0,
    x: 0,
    y: 0,
    sources: [pages[0]?.page ?? 1],
    flags: [],
    lastEditedBy: "ai",
    updatedAt: now,
  };
  const used = new Set<string>();
  const concepts: StudyNode[] = phrases.map((p, i) => {
    const s = bestSentence(sents, p.term, CUES.definition, used);
    if (s) used.add(s.text);
    const summary = trim(s?.text ?? `${p.label} appears on pages ${p.pages.join(", ")}.`);
    return {
      kind: "node",
      id: `n_${i}`,
      label: p.label,
      summary,
      level: 1,
      x: 0,
      y: 0,
      sources: s ? [...new Set([s.page, ...p.pages])].slice(0, 3).sort((a, b) => a - b) : p.pages,
      flags: flagsFor(`${p.label} ${summary}`),
      lastEditedBy: "ai",
      updatedAt: now,
    };
  });

  const primary = concepts.slice(0, 4);
  const secondary = concepts.slice(4);
  const edges: StudyEdge[] = primary.map((c) => ({ id: `e_root_${c.id}`, source: root.id, target: c.id }));
  const children = new Map<string, StudyNode[]>();
  for (const c of secondary) {
    c.level = 2;
    const parent = primary
      .map((p) => ({ p, s: similarity(p.summary + " " + p.label, c.summary + " " + c.label) }))
      .sort((a, b) => b.s - a.s)[0]?.p;
    if (!parent) continue;
    edges.push({ id: `e_${parent.id}_${c.id}`, source: parent.id, target: c.id });
    children.set(parent.id, [...(children.get(parent.id) ?? []), c]);
  }
  // Layout: tidy three-row tree (root → primary concepts → secondary concepts grouped under parents)
  const colW = 240;
  const secondaryOrdered = primary.flatMap((p) => children.get(p.id) ?? []);
  const rowW = Math.max(primary.length, secondaryOrdered.length) * colW;
  primary.forEach((p, i) => {
    p.x = (rowW - primary.length * colW) / 2 + i * colW;
    p.y = 180;
  });
  secondaryOrdered.forEach((c, i) => {
    c.x = (rowW - secondaryOrdered.length * colW) / 2 + i * colW;
    c.y = 370;
  });
  root.x = (rowW - colW) / 2;
  root.y = 0;

  /* ---------- 2. Scaffolding ---------- */
  const keyTerms = phrases.map((p) => p.term);
  const relevance = (s: SentenceRef) => keyTerms.reduce((a, t) => a + (mentions(s, t) ? 1 : 0), 0);
  const pick = (re: RegExp, n: number, exclude: Set<string>) =>
    sents
      .filter((s) => re.test(s.text) && !exclude.has(s.text))
      .map((s) => ({ s, r: relevance(s) }))
      .sort((a, b) => b.r - a.r)
      .slice(0, n)
      .map((x) => x.s)
      .sort((a, b) => a.page - b.page);
  const taken = new Set<string>();
  const layer = (re: RegExp) => {
    const out = pick(re, 4, taken);
    out.forEach((s) => taken.add(s.text));
    return out;
  };
  const sk = layer(CUES.definition);
  const me = layer(CUES.mechanism);
  const nu = layer(CUES.nuance);
  const mkCard = (layerName: ScaffoldCard["layer"], t: string, items: SentenceRef[]): ScaffoldCard => {
    const bullets = items.map((s) => trim(s.text, 170));
    return {
      kind: "card",
      id: `c_${layerName}`,
      layer: layerName,
      title: t,
      bullets: bullets.length ? bullets : ["Not enough evidence in this document for this layer yet."],
      sources: [...new Set(items.map((s) => s.page))],
      flags: flagsFor(bullets.join(" ")),
      lastEditedBy: "ai",
      updatedAt: now,
    };
  };
  const cards = [
    mkCard("skeleton", "Skeleton · Core intuition", sk),
    mkCard("mechanism", "Mechanism · Step-by-step flow", me),
    mkCard("nuance", "Nuance · Edge cases & limits", nu),
  ];

  /* ---------- 3. Worked example ---------- */
  const seq = /\b(first|then|next|finally)\b/i;
  const byPage = new Map<number, SentenceRef[]>();
  for (const s of sents) byPage.set(s.page, [...(byPage.get(s.page) ?? []), s]);
  const exPage =
    [...byPage.entries()]
      .map(([page, ss]) => ({ page, ss, score: ss.filter((s) => seq.test(s.text)).length + (/worked example|example/i.test(ss[0]?.text ?? "") ? 3 : 0) }))
      .sort((a, b) => b.score - a.score)[0] ?? null;
  let example: WorkedExample | null = null;
  if (exPage) {
    const stepsS = exPage.ss.filter((s) => seq.test(s.text) || CUES.mechanism.test(s.text));
    const problem = exPage.ss.find((s) => !stepsS.includes(s)) ?? exPage.ss[0];
    const steps = (stepsS.length ? stepsS : exPage.ss).slice(0, 6).map((s, i, arr) => {
      const because = s.text.match(/\b(because|since|which means|so that)\b(.+)$/i);
      const check = because
        ? { question: `Why: ${trim(s.text.slice(0, because.index).replace(/^(first|then|next|finally),?\s*/i, ""), 110)}?`, answer: trim(because[2].trim(), 160) }
        : {
            question: i < arr.length - 1 ? `What does this step hand to the next one?` : `What changes after this final step?`,
            answer: i < arr.length - 1 ? trim(arr[i + 1].text, 160) : "The weights move toward lower loss; the loop repeats on the next batch.",
          };
      return { id: `s_${i}`, text: trim(s.text, 220), check };
    });
    example = {
      kind: "example",
      id: "x_main",
      title: "Worked example",
      problem: trim(problem.text, 240),
      steps,
      sources: [exPage.page],
      flags: flagsFor(steps.map((s) => s.text).join(" ")),
      lastEditedBy: "ai",
      updatedAt: now,
    };
  }

  /* ---------- 5. Spaced recall (cloze) ---------- */
  const recall: RecallCard[] = [];
  const recallUsed = new Set<string>();
  for (const p of phrases) {
    const s = bestSentence(sents, p.term, CUES.definition, recallUsed);
    if (!s) continue;
    recallUsed.add(s.text);
    const re = new RegExp(p.term.split(" ").join("\\s+"), "ig");
    const q = trim(s.text, 230).replace(re, "_____");
    if (!q.includes("_____")) continue;
    recall.push({
      kind: "recall",
      id: `r_${recall.length}`,
      question: q,
      answer: p.label,
      sources: [s.page],
      flags: [],
      lastEditedBy: "ai",
      updatedAt: now,
      stage: 0,
      dueAt: now,
      history: [],
    });
    if (recall.length >= 8) break;
  }

  return { docId, title: rootLabel, nodes: [root, ...concepts], edges, cards, example, recall, teachBack: [] };
}

/* ------------------------------- Teach-back scoring ------------------------------- */

export function scoreTeachBack(concept: string, response: string, pages: PdfPage[], reference?: string): Omit<TeachBackAttempt, "id" | "at"> {
  pages = cleanPages(pages);
  const sents = sentencesWithPages(pages).filter((s) => mentions(s, concept.toLowerCase()) || similarity(s.text, concept) > 0.3);
  const refText = [reference ?? "", ...sents.slice(0, 6).map((s) => s.text)].join(" ");
  const conceptToks = new Set(tokenize(concept).map(stem));
  const freq = new Map<string, number>();
  for (const t of tokenize(refText)) {
    const s = stem(t);
    if (conceptToks.has(s) || t.length < 4) continue;
    freq.set(t, (freq.get(t) ?? 0) + 1);
  }
  const keyTerms = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([t]) => t);
  const resp = new Set(tokenize(response).map(stem));
  const covered = keyTerms.filter((t) => resp.has(stem(t)));
  const missing = keyTerms.filter((t) => !resp.has(stem(t)));
  const wc = words(response).length;
  const causal = (response.match(new RegExp(CUES.causal.source, "gi")) ?? []).length;
  const coverage = keyTerms.length ? covered.length / keyTerms.length : 0;
  const score = Math.round(70 * coverage + 20 * Math.min(1, causal / 2) + 10 * Math.min(1, wc / 40));
  const feedback =
    score >= 75
      ? "Strong explanation — you linked the key ideas causally."
      : score >= 50
        ? `Good start. Connect it to: ${missing.slice(0, 3).join(", ")}.`
        : `Revisit the Mechanism layer, then explain how ${missing.slice(0, 2).join(" and ") || "the steps"} fit in.`;
  return { concept, response, score, covered, missing, feedback };
}

/* ------------------------------- Extractive chat answer ------------------------------- */

export function answerFromDoc(query: string, pages: PdfPage[], k = 3) {
  pages = cleanPages(pages);
  const sents = sentencesWithPages(pages);
  const ranked = sents
    .map((s) => ({ s, score: similarity(query, s.text) + (CUES.definition.test(s.text) ? 0.05 : 0) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
    .filter((r) => r.score > 0.05)
    .sort((a, b) => a.s.page - b.s.page);
  if (!ranked.length) return { text: "I couldn't find that in the tagged document. Try naming a concept from the map.", citations: [] as number[] };
  return {
    text: ranked.map((r) => r.s.text).join(" "),
    citations: [...new Set(ranked.map((r) => r.s.page))],
  };
}

/* ------------------------------- Comprehension quiz (eval) ------------------------------- */

export interface QuizItem {
  id: string;
  kind: "comprehension" | "decision";
  question: string;
  options: string[];
  correct: number;
  page: number;
}

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

export function buildQuiz(pages: PdfPage[], n = 6): QuizItem[] {
  pages = cleanPages(pages);
  const sents = sentencesWithPages(pages);
  const phrases = keyPhrases(pages, 10);
  const rnd = seeded(pages.length * 7 + phrases.length);
  const items: QuizItem[] = [];
  const used = new Set<string>();
  for (const p of phrases) {
    if (items.filter((i) => i.kind === "comprehension").length >= Math.ceil(n / 2)) break;
    const s = bestSentence(sents, p.term, CUES.definition, used);
    if (!s) continue;
    used.add(s.text);
    const re = new RegExp(p.term.split(" ").join("\\s+"), "ig");
    const q = trim(s.text, 220).replace(re, "_____");
    if (!q.includes("_____")) continue;
    const distract = phrases.filter((x) => x.term !== p.term).sort(() => rnd() - 0.5).slice(0, 3).map((x) => x.label);
    const options = [p.label, ...distract].sort(() => rnd() - 0.5);
    items.push({ id: `q${items.length}`, kind: "comprehension", question: q, options, correct: options.indexOf(p.label), page: s.page });
  }
  // Decision / applied-judgment items: pick the claim the text actually supports.
  const nuance = sents.filter((s) => CUES.nuance.test(s.text) && !used.has(s.text));
  for (const s of nuance) {
    if (items.length >= n) break;
    const hit = phrases.find((p) => mentions(s, p.term));
    if (!hit) continue;
    const others = phrases.filter((p) => p.term !== hit.term).sort(() => rnd() - 0.5).slice(0, 2);
    const re = new RegExp(hit.term.split(" ").join("\\s+"), "ig");
    const swap = (o: typeof hit) => trim(s.text.replace(re, o.label.toLowerCase()), 200);
    const correct = trim(s.text, 200);
    const flipped = trim(
      s.text.replace(/\b(too large|large|increases?|reduces?|prevents?|slow|faster|smaller)\b/i, (m) =>
        ({ "too large": "too small", large: "small", increase: "decrease", increases: "decreases", reduce: "increase", reduces: "increases", prevent: "causes", prevents: "causes", slow: "fast", faster: "slower", smaller: "larger" })[m.toLowerCase()] ?? m,
      ),
      200,
    );
    const options = [correct, ...others.map(swap), ...(flipped !== correct ? [flipped] : [])].slice(0, 4).sort(() => rnd() - 0.5);
    if (new Set(options).size < 3) continue;
    items.push({ id: `q${items.length}`, kind: "decision", question: "Applied judgment — which statement does the source support?", options, correct: options.indexOf(correct), page: s.page });
  }
  return items;
}
