"use client";
// Earned-autonomy track record (lib/study/trust.ts), saved in this browser.
import { create } from "zustand";
import {
  emptyTrust,
  parseTrust,
  TRUST,
  type Outcome,
  type TrustRule,
  type TrustState,
  type TrustType,
} from "@/lib/study/trust";

const KEY = "kf:trust";
const save = (s: TrustState) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage blocked: lasts for this tab */
  }
};
const pick = (s: TrustState): TrustState => ({
  history: s.history,
  autoSeen: s.autoSeen,
  rules: s.rules,
  dismissed: s.dismissed,
});

interface Store extends TrustState {
  load: () => void;
  record: (t: TrustType, o: Outcome["o"], safety: boolean) => void;
  sawAuto: (t: TrustType) => void;
  setRule: (t: TrustType, rule: TrustRule | null) => void;
  dismiss: (t: TrustType) => void;
  reset: () => void;
}

export const useTrust = create<Store>((set, get) => ({
  ...emptyTrust(),
  load: () => {
    try {
      set(parseTrust(JSON.parse(localStorage.getItem(KEY) ?? "null")));
    } catch {
      /* fresh */
    }
  },
  record: (t, o, safety) => {
    set({
      history: {
        ...get().history,
        [t]: [...get().history[t], { o, safety, at: Date.now() }].slice(
          -TRUST.keep,
        ),
      },
    });
    save(pick(get()));
  },
  sawAuto: (t) => {
    set({ autoSeen: { ...get().autoSeen, [t]: get().autoSeen[t] + 1 } });
    save(pick(get()));
  },
  setRule: (t, rule) => {
    const rules = { ...get().rules };
    if (rule) rules[t] = rule;
    else delete rules[t];
    set({
      rules,
      dismissed: { ...get().dismissed, [t]: get().history[t].length },
    });
    save(pick(get()));
  },
  dismiss: (t) => {
    set({ dismissed: { ...get().dismissed, [t]: get().history[t].length } });
    save(pick(get()));
  },
  reset: () => {
    set(emptyTrust());
    save(emptyTrust());
  },
}));
