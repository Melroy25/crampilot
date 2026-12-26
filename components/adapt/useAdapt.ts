"use client";
// PS4 bridge: what the app has changed about itself, and why. Saved in this browser only.
import { create } from "zustand";
import { parseSaved, type Sensed } from "@/lib/adapt/rules";

export type AdaptKind = "enlarge" | "text" | "point" | "jump" | "explain";
export interface AdaptEntry {
  id: string;
  at: number;
  kind: AdaptKind;
  sensed: Sensed;
  key: string; // control key, region name, or "" for one-off help
  trigger: string; // what we saw
  change: string; // what we did
  undone?: boolean;
}
export interface Ask {
  id: string;
  text: string;
  sensed: Sensed;
  apply?: () => void; // manual mode: only applied on "Yes"
  undo?: () => void;
}

const LS = { on: "kf:adapt-on", xray: "kf:adapt-xray", saved: "kf:adapt", log: "kf:adapt-log" };
const read = (k: string) => {
  try {
    const v = localStorage.getItem(k);
    return v === null ? null : JSON.parse(v);
  } catch {
    return null;
  }
};
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* storage blocked: lasts for this tab */
  }
};

interface State {
  ready: boolean;
  on: boolean;
  xray: boolean;
  controls: string[]; // enlarged controls
  regions: Record<string, number>; // text size per area
  blocked: string[]; // undone by the user: never adapted again until Reset
  log: AdaptEntry[];
  toast: Ask | null;
  panelOpen: boolean;
  load: () => void;
  setOn: (v: boolean) => void;
  setXray: (v: boolean) => void;
  addControl: (key: string) => void;
  removeControl: (key: string, block?: boolean) => void;
  setRegion: (name: string, scale: number) => void;
  record: (e: Omit<AdaptEntry, "id" | "at">) => string;
  markUndone: (id: string) => void;
  showToast: (t: Ask | null) => void;
  setPanelOpen: (v: boolean) => void;
  reset: () => void;
}

const persist = (s: Pick<State, "controls" | "regions" | "blocked">) =>
  write(LS.saved, { controls: s.controls, regions: s.regions, blocked: s.blocked });

export const useAdapt = create<State>((set, get) => ({
  ready: false,
  on: true,
  xray: false,
  controls: [],
  regions: {},
  blocked: [],
  log: [],
  toast: null,
  panelOpen: false,
  load: () => {
    const saved = parseSaved(read(LS.saved));
    const log = Array.isArray(read(LS.log)) ? (read(LS.log) as AdaptEntry[]).filter((e) => e && typeof e.change === "string").slice(-50) : [];
    set({ ready: true, on: read(LS.on) !== false, xray: read(LS.xray) === true, ...saved, log });
  },
  setOn: (v) => {
    set({ on: v });
    write(LS.on, v);
  },
  setXray: (v) => {
    set({ xray: v });
    write(LS.xray, v);
  },
  addControl: (key) => {
    if (get().controls.includes(key)) return;
    set({ controls: [...get().controls, key].slice(-40) });
    persist(get());
  },
  removeControl: (key, block = true) => {
    set({ controls: get().controls.filter((k) => k !== key), blocked: block ? [...new Set([...get().blocked, key])] : get().blocked });
    persist(get());
  },
  setRegion: (name, scale) => {
    const regions = { ...get().regions };
    if (scale === 1) delete regions[name];
    else regions[name] = scale;
    set({ regions });
    persist(get());
  },
  record: (e) => {
    const id = `a${Date.now().toString(36)}${Math.floor(performance.now() % 1000)}`;
    const log = [...get().log, { ...e, id, at: Date.now() }].slice(-50);
    set({ log });
    write(LS.log, log);
    return id;
  },
  markUndone: (id) => {
    const log = get().log.map((e) => (e.id === id ? { ...e, undone: true } : e));
    set({ log });
    write(LS.log, log);
  },
  showToast: (t) => set({ toast: t }),
  setPanelOpen: (v) => set({ panelOpen: v }),
  reset: () => {
    set({ controls: [], regions: {}, blocked: [], log: [], toast: null });
    persist(get());
    write(LS.log, []);
  },
}));
