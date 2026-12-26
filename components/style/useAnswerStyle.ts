"use client";
// The learned answer style (lib/style/model.ts), saved in this browser and shared by all PDFs.
import { create } from "zustand";
import { EMPTY, describe, learn, parseModel, predict, type Evidence, type LearnEvent, type StyleModel } from "@/lib/style/model";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";

const KEY = "kf:answer-style";
const ON = "kf:answer-style-on";
const save = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* storage blocked */
  }
};

interface State {
  ready: boolean;
  on: boolean;
  model: StyleModel;
  load: () => void;
  setOn: (v: boolean) => void;
  teach: (ev: Evidence, weight: number, event: Omit<LearnEvent, "at">) => void;
  countAnswer: () => void;
  reset: () => void;
}

export const useAnswerStyle = create<State>((set, get) => ({
  ready: false,
  on: true,
  model: EMPTY,
  load: () => {
    let model = EMPTY;
    let on = true;
    try {
      model = parseModel(JSON.parse(localStorage.getItem(KEY) ?? "null"));
      on = localStorage.getItem(ON) !== "false";
    } catch {
      /* fresh */
    }
    set({ ready: true, model, on });
  },
  setOn: (v) => {
    set({ on: v });
    save(ON, v);
  },
  teach: (ev, weight, event) => {
    if (!get().on || Object.keys(ev).length === 0) return;
    const before = describe(predict(get().model).style).join(" · ");
    const model = learn(get().model, ev, weight, event);
    set({ model });
    save(KEY, model);
    const after = describe(predict(model).style).join(" · ");
    // Log to the PS 3 timeline only when what the AI will do actually changes.
    const ws = useWorkspaceStore.getState();
    if (after !== before && ws.study) ws.log("style_learned", after ? `Learned your answer style: ${after}` : "Answer style back to default", "ai");
  },
  countAnswer: () => {
    const model = { ...get().model, answers: get().model.answers + 1 };
    set({ model });
    save(KEY, model);
  },
  reset: () => {
    set({ model: EMPTY });
    save(KEY, EMPTY);
  },
}));

/** The style to request now (empty when off or nothing learned yet). */
export function currentStyle() {
  const s = useAnswerStyle.getState();
  return s.on ? predict(s.model).style : {};
}
