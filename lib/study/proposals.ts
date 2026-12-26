// Agent proposal generation (PS 3). Isomorphic; the API route uses this as the deterministic local tier.
import type { Artifact, Proposal, ProposalPatch, RecallCard, RiskLevel, StudyNode } from "../../types/workspace.ts";
import { similarity, splitSentences, tokenize } from "./text.ts";
import { cleanPages } from "./clean.ts";
import type { PdfPage } from "../../types/workspace.ts";

export interface Evidence {
  text: string;
  page: number;
}

export interface ProposeRequest {
  instruction: string;
  target: Artifact | null;
  evidence: Evidence[];
  existingLabels: string[];
  exclude?: string[]; // texts already proposed (for "Request Alternative")
  parentId?: string | null;
}

const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 9)}`;
const trim = (s: string, n = 200) => (s.length > n ? s.slice(0, n).replace(/\s+\S*$/, "") + "…" : s);

export function retrieve(pages: { page: number; text: string }[], query: string, k = 8): Evidence[] {
  pages = cleanPages(pages as PdfPage[]);
  const sents = pages.flatMap((p) => splitSentences(p.text).map((text) => ({ text, page: p.page })));
  return sents
    .map((s) => ({ s, score: similarity(query, s.text) }))
    .filter((r) => r.score > 0.04)
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
    .map((r) => r.s);
}

export function simplifySentence(s: string) {
  let out = s.split(/[;:]|,\s(?:which|because|whereas|so|while)\b/)[0].trim();
  const w = out.split(/\s+/);
  if (w.length > 20) out = w.slice(0, 20).join(" ") + "…";
  return out.replace(/[.,]?$/, ".");
}

export function artifactBody(a: Artifact): string {
  switch (a.kind) {
    case "node":
      return a.summary;
    case "card":
      return a.bullets.map((b) => `• ${b}`).join("\n");
    case "example":
      return a.problem;
    case "recall":
      return `${a.question}\n→ ${a.answer}`;
  }
}

const label = (a: Artifact) => (a.kind === "node" ? a.label : a.kind === "card" ? a.title : a.kind === "example" ? a.title : "Flashcard");

export function intentOf(instruction: string) {
  const t = instruction.toLowerCase();
  if (/\b(flashcards?|recall card|quiz card)\b/.test(t) && /\b(add|create|make|generate|turn)\b/.test(t)) return "add_recall" as const;
  if (/\b(add|create|insert)\b.*\b(node|concept)\b|\bnew node\b|\badd a node\b/.test(t)) return "add_node" as const;
  if (/\b(simplif\w*|shorter|shorten|plainer|concise|condense|easier|eli5)\b/.test(t)) return "simplify" as const;
  if (/\b(expand|elaborate|more detail|deeper|add (an? )?(bullet|detail|example|point))\b/.test(t)) return "expand" as const;
  if (/\b(translate)\b/.test(t)) return "translate" as const;
  if (/\b(disambiguat\w*|clarify term)\b/.test(t)) return "disambiguate" as const;
  return "refine" as const;
}

/** Deterministic, evidence-grounded proposal. Returns null when the local tier cannot do the task honestly. */
export function localPropose(req: ProposeRequest): Omit<Proposal, "touchesHumanEdit" | "prior"> | null {
  const intent = intentOf(req.instruction);
  const exclude = new Set(req.exclude ?? []);
  const ev = req.evidence.filter((e) => !exclude.has(e.text) && ![...exclude].some((x) => x.includes(e.text.slice(0, 60))));
  const now = Date.now();
  const base = { id: uid("p"), status: "pending" as const, createdAt: now, engine: "local" as const };

  if (intent === "translate") return null;

  if (intent === "add_node" || (!req.target && intent !== "add_recall")) {
    const about = req.instruction.match(/\b(?:about|on|for|called)\s+([a-z][\w\s-]{2,40}?)(?:\s+(?:under|below|to|in)\b|[.?!]|$)/i)?.[1]?.trim();
    const existing = new Set(req.existingLabels.map((l) => l.toLowerCase()));
    const conceptFromEv = (() => {
      const freq = new Map<string, number>();
      for (const e of ev) for (const t of tokenize(e.text)) if (t.length > 5 && !existing.has(t)) freq.set(t, (freq.get(t) ?? 0) + 1);
      return [...freq.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    })();
    const name = about ?? conceptFromEv;
    if (!name) return null;
    const best = ev.find((e) => e.text.toLowerCase().includes(name.toLowerCase().split(" ")[0])) ?? ev[0];
    if (!best) return null;
    const lbl = name.replace(/\b\w/g, (c) => c.toUpperCase());
    if (existing.has(lbl.toLowerCase())) return null;
    const node: StudyNode = {
      kind: "node",
      id: uid("n"),
      label: lbl,
      summary: trim(best.text),
      level: 2,
      x: Math.round(Math.random() * 600),
      y: 520,
      sources: [best.page],
      flags: [],
      lastEditedBy: "ai",
      updatedAt: now,
    };
    return {
      ...base,
      op: "add",
      targetKind: "node",
      targetId: req.parentId ?? "",
      title: `Add concept: ${lbl}`,
      before: "—",
      after: `${lbl}: ${node.summary}`,
      patch: {},
      newArtifact: node,
      sourcePages: [best.page],
      risk: "low",
      rationale: `Grounded in p. ${best.page}; not yet on the map.`,
    };
  }

  if (intent === "add_recall") {
    const best = ev[0];
    if (!best) return null;
    const key = tokenize(best.text).sort((a, b) => b.length - a.length)[0];
    if (!key) return null;
    const card: RecallCard = {
      kind: "recall",
      id: uid("r"),
      question: trim(best.text.replace(new RegExp(`\\b${key}\\b`, "i"), "_____")),
      answer: key,
      sources: [best.page],
      flags: [],
      lastEditedBy: "ai",
      updatedAt: now,
      stage: 0,
      dueAt: now,
      history: [],
    };
    return { ...base, op: "add", targetKind: "recall", targetId: "", title: `Add flashcard: “${key}”`, before: "—", after: `${card.question}\n→ ${card.answer}`, patch: {}, newArtifact: card, sourcePages: [best.page], risk: "low", rationale: `Cloze card from p. ${best.page}.` };
  }

  const target = req.target!;
  const before = artifactBody(target);
  const notSame = ev.filter((e) => !before.includes(e.text.slice(0, 50)));
  const tl = label(target).toLowerCase().split(" · ")[0];
  const onTopic = notSame.filter((e) => e.text.toLowerCase().includes(tl));
  const pool = onTopic.length ? onTopic : notSame.length ? notSame : ev;
  if (!pool.length) return null;
  let patch: ProposalPatch = {};
  let after = "";
  let risk: RiskLevel = "medium";
  let pages: number[] = [];
  let rationale = "";

  if (target.kind === "node") {
    if (intent === "simplify" && simplifySentence(target.summary).length < target.summary.length * 0.9) {
      after = simplifySentence(target.summary);
      pages = target.sources;
      risk = "low";
      rationale = "Same claim, trimmed to its core clause.";
    } else if (intent === "simplify") {
      const src = pool.find((e) => /\b(is|are|means|refers)\b/i.test(e.text)) ?? pool[0];
      after = simplifySentence(src.text);
      pages = [src.page];
      risk = "low";
      rationale = `Shorter, definition-first phrasing from p. ${src.page}.`;
    } else if (intent === "expand") {
      const add = pool[0];
      after = trim(`${target.summary.replace(/…$/, "")} ${add.text}`, 360);
      pages = [...new Set([...target.sources, add.page])];
      risk = "low";
      rationale = `Adds supporting detail from p. ${add.page}.`;
    } else {
      const mech = pool.find((e) => /\b(because|therefore|by|chain rule|computes?|step|leads to)\b/i.test(e.text)) ?? pool[0];
      after = trim(mech.text, 260);
      pages = [mech.page];
      risk = /\b(rewrite|replace|regenerate|redo)\b/i.test(req.instruction) ? "high" : "medium";
      rationale = `More mechanistic explanation grounded in p. ${mech.page}.`;
    }
    patch = { summary: after };
  } else if (target.kind === "card") {
    if (intent === "simplify") {
      const bullets = target.bullets.map(simplifySentence);
      after = bullets.map((b) => `• ${b}`).join("\n");
      patch = { bullets };
      pages = target.sources;
      risk = "low";
      rationale = "Same claims, trimmed to their core clause.";
    } else {
      const add = pool.filter((e) => !target.bullets.some((b) => similarity(b, e.text) > 0.6)).slice(0, intent === "expand" ? 1 : 2);
      if (!add.length) return null;
      const bullets = intent === "expand" ? [...target.bullets, trim(add[0].text, 170)] : [...target.bullets.slice(0, Math.max(1, target.bullets.length - add.length)), ...add.map((a) => trim(a.text, 170))];
      after = bullets.map((b) => `• ${b}`).join("\n");
      patch = { bullets };
      pages = [...new Set(add.map((a) => a.page))];
      risk = intent === "expand" ? "low" : "medium";
      rationale = intent === "expand" ? `Adds 1 bullet from p. ${pages.join(", ")}.` : `Swaps weakest bullets for better-grounded ones (p. ${pages.join(", ")}).`;
    }
  } else if (target.kind === "example") {
    const src = pool[0];
    after = intent === "simplify" ? simplifySentence(target.problem) : trim(src.text, 240);
    patch = { problem: after };
    pages = intent === "simplify" ? target.sources : [src.page];
    rationale = "Clearer problem statement.";
  } else {
    const src = pool[0];
    const key = tokenize(src.text).sort((a, b) => b.length - a.length)[0] ?? target.answer;
    after = `${trim(src.text.replace(new RegExp(`\\b${key}\\b`, "i"), "_____"))}\n→ ${key}`;
    patch = { question: after.split("\n→ ")[0], answer: key };
    pages = [src.page];
    rationale = `New cloze from p. ${src.page}.`;
  }

  return {
    ...base,
    op: "update",
    targetKind: target.kind,
    targetId: target.id,
    title: `${intent === "simplify" ? "Simplify" : intent === "expand" ? "Expand" : "Refine"} “${label(target)}”`,
    before,
    after,
    patch,
    sourcePages: pages,
    risk,
    rationale,
  };
}
