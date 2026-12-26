// Pure functions for reading/patching study artifacts + the PS 3 autonomy policy and human-edit guard.
import type { Artifact, AutonomyMode, Proposal, ProposalPatch, StudyState } from "@/types/workspace";

export function allArtifacts(s: StudyState): Artifact[] {
  return [...s.nodes, ...s.cards, ...(s.example ? [s.example] : []), ...s.recall];
}

export function findArtifact(s: StudyState | null, id: string | null): Artifact | null {
  if (!s || !id) return null;
  return allArtifacts(s).find((a) => a.id === id) ?? null;
}

export function artifactLabel(a: Artifact): string {
  switch (a.kind) {
    case "node":
      return a.label;
    case "card":
      return a.title;
    case "example":
      return a.title;
    case "recall":
      return a.question.slice(0, 48) + "…";
  }
}

export function artifactText(a: Artifact): string {
  switch (a.kind) {
    case "node":
      return a.summary;
    case "card":
      return a.bullets.map((b) => `• ${b}`).join("\n");
    case "example":
      return `${a.problem}\n${a.steps.map((s, i) => `${i + 1}. ${s.text}`).join("\n")}`;
    case "recall":
      return `${a.question}\n→ ${a.answer}`;
  }
}

export function patchArtifact<T extends Artifact>(a: T, patch: ProposalPatch): T {
  const next = { ...a } as Artifact;
  if (next.kind === "node") {
    if (patch.label !== undefined) next.label = patch.label;
    if (patch.summary !== undefined) next.summary = patch.summary;
  } else if (next.kind === "card") {
    if (patch.title !== undefined) next.title = patch.title;
    if (patch.bullets !== undefined) next.bullets = patch.bullets;
  } else if (next.kind === "example") {
    if (patch.title !== undefined) next.title = patch.title;
    if (patch.problem !== undefined) next.problem = patch.problem;
  } else if (next.kind === "recall") {
    if (patch.question !== undefined) next.question = patch.question;
    if (patch.answer !== undefined) next.answer = patch.answer;
  }
  return next as T;
}

export function replaceArtifact(s: StudyState, a: Artifact): StudyState {
  switch (a.kind) {
    case "node":
      return { ...s, nodes: s.nodes.map((n) => (n.id === a.id ? a : n)) };
    case "card":
      return { ...s, cards: s.cards.map((c) => (c.id === a.id ? a : c)) };
    case "example":
      return { ...s, example: a };
    case "recall":
      return { ...s, recall: s.recall.map((r) => (r.id === a.id ? a : r)) };
  }
}

export function addArtifact(s: StudyState, a: Artifact, parentId?: string): StudyState {
  switch (a.kind) {
    case "node": {
      const edges = parentId ? [...s.edges, { id: `e_${parentId}_${a.id}`, source: parentId, target: a.id }] : s.edges;
      return { ...s, nodes: [...s.nodes, a], edges };
    }
    case "card":
      return { ...s, cards: [...s.cards, a] };
    case "example":
      return { ...s, example: a };
    case "recall":
      return { ...s, recall: [...s.recall, a] };
  }
}

export function removeArtifact(s: StudyState, id: string): StudyState {
  return {
    ...s,
    nodes: s.nodes.filter((n) => n.id !== id),
    edges: s.edges.filter((e) => e.source !== id && e.target !== id),
    cards: s.cards.filter((c) => c.id !== id),
    recall: s.recall.filter((r) => r.id !== id),
    example: s.example?.id === id ? null : s.example,
  };
}

/* ------------------------------- Autonomy policy ------------------------------- */

export type PolicyDecision = { action: "auto_apply" | "await_approval"; reason: string };

/**
 * Genuine autonomy rules (PS 3):
 *  - human_control: every proposal waits for approval.
 *  - collaborative: only LOW-risk ADDITIONS that don't touch human edits auto-apply (with instant undo).
 *  - supervised: everything auto-applies EXCEPT high-risk or anything touching a human edit.
 * In every mode, anything touching a human-edited artifact requires explicit human approval.
 */
/** decide() reason when a change applies because of earned autonomy. */
export const EARNED_REASON = "Earned trust: you approved the last ones";

export function decide(
  p: Pick<Proposal, "risk" | "op" | "touchesHumanEdit"> & { claims?: Proposal["claims"] },
  mode: AutonomyMode,
  earned?: "auto" | "ask",
): PolicyDecision {
  if (p.touchesHumanEdit) return { action: "await_approval", reason: "Touches a human edit — protected" };
  if (mode === "human_control") return { action: "await_approval", reason: "Human Control: approval required" };
  // Claim Check: content the PDF doesn't back is never applied without a human look.
  if ((p.claims ?? []).some((c) => c.state !== "found")) return { action: "await_approval", reason: "Has claims not found in the PDF" };
  // Earned autonomy: a rule you accepted for this kind of change (high risk still waits).
  if (earned === "ask") return { action: "await_approval", reason: "You asked to review these first" };
  if (earned === "auto" && p.risk !== "high") return { action: "auto_apply", reason: EARNED_REASON };
  if (mode === "collaborative")
    return p.risk === "low" && p.op === "add"
      ? { action: "auto_apply", reason: "Low-risk addition auto-applied (undo available)" }
      : { action: "await_approval", reason: "Collaborative: edits need approval" };
  return p.risk === "high"
    ? { action: "await_approval", reason: "Supervised: high-risk paused" }
    : { action: "auto_apply", reason: "Supervised: auto-applied (undo available)" };
}

/**
 * Human-edit guard. AI-originated writes (`by: "ai"`) can never overwrite an artifact whose
 * lastEditedBy is "human". Only an explicit human approval (`by: "human"`) passes.
 */
export function guardedApply(
  s: StudyState,
  p: Proposal,
  by: "ai" | "human",
): { study: StudyState; applied: boolean; blocked: boolean } {
  if (p.op === "add" && p.newArtifact) {
    return { study: addArtifact(s, p.newArtifact, p.targetId || undefined), applied: true, blocked: false };
  }
  const target = findArtifact(s, p.targetId);
  if (!target) return { study: s, applied: false, blocked: false };
  if (target.lastEditedBy === "human" && by === "ai") return { study: s, applied: false, blocked: true };
  const patched = patchArtifact(target, p.patch);
  patched.updatedAt = Date.now();
  // Content a human approved stays human-owned & protected.
  patched.lastEditedBy = target.lastEditedBy === "human" ? "human" : "ai";
  return { study: replaceArtifact(s, patched), applied: true, blocked: false };
}
