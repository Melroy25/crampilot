// PS 3 · Earned autonomy: the agent's track record per kind of change, and when to offer more (or less) autonomy.
// Pure TS. Safety rules (your edits, claims not in the PDF, high risk) always win over earned trust.

import type { AutonomyMode, Proposal } from "@/types/workspace";

export type TrustType = "rewrite" | "concept" | "flashcard";
export type TrustRule = "auto" | "ask";
export interface Outcome {
  o: "approved" | "rejected" | "undone";
  safety: boolean; // it waited because of a safety rule, not because of the mode
  at: number;
}
export interface TrustState {
  history: Record<TrustType, Outcome[]>;
  autoSeen: Record<TrustType, number>; // how often this kind was auto-applied
  rules: Partial<Record<TrustType, TrustRule>>;
  dismissed: Partial<Record<TrustType, number>>; // history length when "Not now" was pressed
}

export const TRUST = { window: 3, keep: 20 } as const;
export const TYPE_LABEL: Record<TrustType, { many: string; one: string }> = {
  rewrite: { many: "rewrites", one: "Rewrites & edits" },
  concept: { many: "new concepts", one: "New concepts" },
  flashcard: { many: "new flashcards", one: "New flashcards" },
};

export const emptyTrust = (): TrustState => ({
  history: { rewrite: [], concept: [], flashcard: [] },
  autoSeen: { rewrite: 0, concept: 0, flashcard: 0 },
  rules: {},
  dismissed: {},
});

export const typeOf = (p: Pick<Proposal, "op" | "targetKind">): TrustType =>
  p.op === "add"
    ? p.targetKind === "recall"
      ? "flashcard"
      : "concept"
    : "rewrite";

/** Would this kind of change apply by itself right now (ignoring per-proposal safety)? */
export function wouldAutoApply(
  t: TrustType,
  mode: AutonomyMode,
  rule?: TrustRule,
) {
  if (mode === "human_control") return false;
  if (rule) return rule === "auto";
  return mode === "supervised" || t !== "rewrite";
}

export interface Offer {
  type: TrustType;
  rule: TrustRule;
  text: string;
}

/** At most one offer at a time: the kind of change with the clearest recent evidence. */
export function offerFor(s: TrustState, mode: AutonomyMode): Offer | null {
  if (mode === "human_control") return null;
  for (const t of Object.keys(s.history) as TrustType[]) {
    const h = s.history[t];
    // Needs a full window of new decisions since the last answer to an offer.
    if (
      h.length < TRUST.window ||
      (s.dismissed[t] ?? -Infinity) + TRUST.window > h.length
    )
      continue;
    const last = h.slice(-TRUST.window);
    const auto = wouldAutoApply(t, mode, s.rules[t]);
    if (!auto && last.every((x) => x.o === "approved" && !x.safety))
      return {
        type: t,
        rule: "auto",
        text: `You approved your last ${TRUST.window} ${TYPE_LABEL[t].many}. Let ${TYPE_LABEL[t].many} apply automatically?`,
      };
    const bad = last.filter((x) => x.o !== "approved").length;
    if (auto && bad >= 2 && (s.rules[t] === "auto" || s.autoSeen[t] > 0))
      return {
        type: t,
        rule: "ask",
        text: `You rejected or undid ${bad} of your last ${TRUST.window} ${TYPE_LABEL[t].many}. Ask you first for ${TYPE_LABEL[t].many}?`,
      };
  }
  return null;
}

export const approvalRate = (h: Outcome[]) =>
  h.length ? h.filter((x) => x.o === "approved").length / h.length : 0;

/** Storage is untrusted. */
export function parseTrust(v: unknown): TrustState {
  const base = emptyTrust();
  const o = (
    typeof v === "object" && v !== null ? v : {}
  ) as Partial<TrustState>;
  for (const t of Object.keys(base.history) as TrustType[]) {
    const h = o.history?.[t];
    if (Array.isArray(h))
      base.history[t] = h
        .filter(
          (x) =>
            x &&
            ["approved", "rejected", "undone"].includes(x.o) &&
            Number.isFinite(x.at),
        )
        .map((x) => ({ o: x.o, safety: x.safety === true, at: x.at }))
        .slice(-TRUST.keep);
    const n = o.autoSeen?.[t];
    if (typeof n === "number" && n >= 0) base.autoSeen[t] = n;
    const r = o.rules?.[t];
    if (r === "auto" || r === "ask") base.rules[t] = r;
    const d = o.dismissed?.[t];
    if (typeof d === "number" && d >= 0) base.dismissed[t] = d;
  }
  return base;
}
