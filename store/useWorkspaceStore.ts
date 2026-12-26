"use client";
// Shared human–AI state: library, study artifacts, proposals, timeline snapshots, undo/redo, chat, settings, eval sessions.
import { create } from "zustand";
import type {
  Artifact,
  AutonomyMode,
  ChatMessage,
  ChatThread,
  EvalMode,
  Folder,
  PdfDoc,
  PdfPage,
  Proposal,
  ProviderSettings,
  SessionLog,
  Snapshot,
  StudyState,
  StudyTab,
  TeachBackAttempt,
  ServerAI,
  TimelineEvent,
  TimelineType,
  Author,
  ProposalPatch,
} from "@/types/workspace";
import { generateStudy } from "@/lib/study/generator";
import { sampleDoc, SAMPLE_DOC_ID } from "@/lib/study/sampleDoc";
import { checkClaims, indexPdf, unbacked, type PdfIndex } from "@/lib/study/claims";
import { typeOf } from "@/lib/study/trust";
import { useTrust } from "@/store/useTrust";
import { EARNED_REASON, decide, findArtifact, guardedApply, patchArtifact, removeArtifact, replaceArtifact, artifactLabel } from "@/lib/study/artifacts";
import { loadPages, deletePages, deleteFile, readLS, writeLS } from "@/lib/persistence/local";
import { PROVIDERS, PROVIDER_HEADERS } from "@/lib/ai/models";
import { uid } from "@/lib/utils";

const LS = {
  library: "kf:library:v1",
  study: (id: string) => `kf:study:v1:${id}`,
  collab: (id: string) => `kf:collab:v1:${id}`,
  autonomy: "kf:autonomy",
  sessions: "kf:sessions:v1",
  current: "kf:current-session",
  ambGate: "kf:amb-gate",
  ocrMode: "kf:ocr-engine",
};
const SS_SETTINGS = "kf:provider-settings";

const DEFAULT_FOLDERS: Folder[] = [
  { id: "f_ml", name: "Machine Learning" },
  { id: "f_db", name: "Database Systems" },
  { id: "f_papers", name: "Research Papers" },
];

export type RightTab = "inspector" | "proposals" | "timeline";

const emptyCounters = (): Omit<SessionLog, "id" | "mode" | "participant" | "docTitle" | "startedAt"> => ({
  teachBackScores: [],
  proposals: { created: 0, approved: 0, rejected: 0, auto: 0, blocked: 0, alternatives: 0 },
  undoCount: 0,
  rollbackCount: 0,
  reworkTurns: 0,
  humanEdits: 0,
  humanEditOverwriteAttempts: 0,
  humanEditViolations: 0,
  clarifications: 0,
  autoResolutions: 0,
  messages: 0,
});

interface State {
  hydrated: boolean;
  folders: Folder[];
  docs: PdfDoc[];
  pages: Record<string, PdfPage[]>;
  activeDocId: string | null;
  taggedDocIds: string[];

  study: StudyState | null;
  selectedId: string | null;
  tab: StudyTab;
  rightTab: RightTab;
  autonomy: AutonomyMode;
  proposals: Proposal[];
  timeline: TimelineEvent[];
  snapshots: Snapshot[];
  past: StudyState[];
  future: StudyState[];
  chats: ChatThread[];
  activeChatId: string | null;
  chat: ChatMessage[];
  busy: boolean;

  settings: ProviderSettings;
  settingsOpen: boolean;
  serverAI: ServerAI | null;
  /** PS 6: when on, every chat message passes the ambiguity gate first (toggle with /amb). */
  ambGate: boolean;
  /** How scanned / handwritten pages are read: "auto" = AI + on-device, "local" = on-device only. */
  ocrMode: "auto" | "local";

  session: SessionLog | null;
  sessions: SessionLog[];
}

interface Actions {
  hydrate: () => void;
  // library
  addFolder: (name: string) => void;
  renameFolder: (id: string, name: string) => void;
  removeFolder: (id: string) => void;
  upsertDoc: (doc: PdfDoc) => void;
  removeDocById: (id: string) => Promise<void>;
  setPages: (docId: string, pages: PdfPage[]) => void;
  ensurePages: (docId: string) => Promise<PdfPage[]>;
  tagDoc: (id: string) => void;
  untagDoc: (id: string) => void;
  // study
  openDoc: (docId: string) => Promise<void>;
  regenerate: (opts?: { quiet?: boolean }) => void;
  setAmbGate: (on: boolean) => void;
  setOcrMode: (m: "auto" | "local") => void;
  select: (id: string | null) => void;
  setTab: (t: StudyTab) => void;
  setRightTab: (t: RightTab) => void;
  humanEdit: (id: string, patch: ProposalPatch) => void;
  moveNode: (id: string, x: number, y: number) => void;
  undo: () => void;
  redo: () => void;
  rollback: (snapshotId: string) => void;
  setAutonomy: (m: AutonomyMode) => void;
  // proposals
  submitProposals: (ps: Proposal[]) => void;
  approve: (id: string) => void;
  approvePartial: (id: string, patch: Proposal["patch"], after: string, label: string) => void;
  reject: (id: string) => void;
  undoProposal: (id: string) => void;
  // learning loop
  addTeachBack: (a: Omit<TeachBackAttempt, "id" | "at">) => void;
  gradeRecall: (id: string, correct: boolean) => void;
  // chat
  newChat: (title?: string) => void;
  selectChat: (id: string) => void;
  renameChat: (id: string, title: string) => void;
  deleteChat: (id: string) => void;
  pushMessage: (m: Omit<ChatMessage, "id" | "at"> & { id?: string }) => string;
  patchMessage: (id: string, patch: Partial<ChatMessage>) => void;
  clearChat: () => void;
  setBusy: (b: boolean) => void;
  log: (type: TimelineType, label: string, actor: Author, withSnapshot?: boolean) => void;
  // settings
  setSettings: (s: Partial<ProviderSettings>) => void;
  setSettingsOpen: (o: boolean) => void;
  aiHeaders: () => Record<string, string>;
  // eval
  startSession: (mode: EvalMode, participant: string) => void;
  bump: (fn: (s: SessionLog) => SessionLog) => void;
  finishSession: (extra: Partial<SessionLog>) => SessionLog | null;
  deleteSession: (id: string) => void;
  importSessions: (s: SessionLog[]) => void;
}

const MAX_HISTORY = 50;
const MAX_SNAPSHOTS = 40;

/** It waited for a safety reason (your edit, claims not in the PDF, high risk), not because of the mode. */
const heldBySafety = (p: Proposal) => p.touchesHumanEdit || unbacked(p.claims) > 0 || p.risk === "high";

// One PDF index per open document (rebuilt only when its pages change).
let pdfCache: { key: string; ix: PdfIndex } | null = null;
function pdfIndex(docId: string | null, pages: PdfPage[]): PdfIndex | null {
  if (!docId || pages.length === 0) return null;
  const key = `${docId}:${pages.length}:${pages.reduce((n, p) => n + p.text.length, 0)}`;
  if (pdfCache?.key !== key) pdfCache = { key, ix: indexPdf(pages) };
  return pdfCache.ix;
}

export const useWorkspaceStore = create<State & Actions>()((set, get) => {
  const persistLibrary = () => {
    const { folders, docs } = get();
    writeLS(LS.library, { folders, docs: docs.filter((d) => !d.isSample) });
  };
  const persistStudy = () => {
    const { study, proposals, timeline, snapshots, chats, activeChatId, chat } = get();
    if (!study) return;
    writeLS(LS.study(study.docId), study);
    writeLS(LS.collab(study.docId), {
      proposals: proposals.slice(-80),
      timeline: timeline.slice(-200),
      snapshots: snapshots.slice(-MAX_SNAPSHOTS),
      chats: chats.slice(-30).map((c) => ({ ...c, messages: c.messages.slice(-60) })),
      activeChatId,
      chat: chat.slice(-60),
    });
  };
  const persistSession = () => {
    const { session } = get();
    writeLS(LS.current, session);
  };

  /** Commit a new study state, pushing the previous one onto the undo stack. */
  const commit = (next: StudyState) => {
    const prev = get().study;
    set({ study: next, past: prev ? [...get().past, prev].slice(-MAX_HISTORY) : get().past, future: [] });
    persistStudy();
  };

  const snapshot = (): string | undefined => {
    const s = get().study;
    if (!s) return undefined;
    const snap: Snapshot = { id: uid("snap"), at: Date.now(), study: structuredClone(s) };
    set({ snapshots: [...get().snapshots, snap].slice(-MAX_SNAPSHOTS) });
    return snap.id;
  };

  return {
    hydrated: false,
    folders: DEFAULT_FOLDERS,
    docs: [],
    pages: {},
    activeDocId: null,
    taggedDocIds: [],
    study: null,
    selectedId: null,
    tab: "map",
    rightTab: "inspector",
    autonomy: "collaborative",
    proposals: [],
    timeline: [],
    snapshots: [],
    past: [],
    future: [],
    chats: [],
    activeChatId: null,
    chat: [],
    busy: false,
    settings: { provider: "mock", apiKey: "", fastModel: PROVIDERS.mock.fast, smartModel: PROVIDERS.mock.smart },
    settingsOpen: false,
    serverAI: null,
    ambGate: false,
    ocrMode: "auto",
    session: null,
    sessions: [],

    hydrate: () => {
      if (get().hydrated) return;
      const lib = readLS<{ folders: Folder[]; docs: PdfDoc[] }>(LS.library, { folders: DEFAULT_FOLDERS, docs: [] });
      // No built-in sample document: the library starts empty (test PDFs load from the Library page).
      // Any doc stuck in "indexing" from a closed tab is marked partial.
      const docs = lib.docs.map((d) => (d.status === "indexing" ? { ...d, status: (d.indexedPages > 0 ? "indexed" : "error") as PdfDoc["status"], error: d.indexedPages > 0 ? undefined : "Interrupted" } : d));
      let settings = get().settings;
      try {
        const raw = sessionStorage.getItem(SS_SETTINGS);
        if (raw) settings = { ...settings, ...JSON.parse(raw) };
      } catch {}
      set({
        hydrated: true,
        folders: Array.isArray(lib.folders) ? lib.folders : DEFAULT_FOLDERS,
        docs,
        pages: {},
        autonomy: readLS<AutonomyMode>(LS.autonomy, "collaborative"),
        ambGate: readLS<boolean>(LS.ambGate, false),
        ocrMode: readLS<string>(LS.ocrMode, "auto") === "local" ? "local" : "auto",
        sessions: readLS<SessionLog[]>(LS.sessions, []),
        session: readLS<SessionLog | null>(LS.current, null),
        settings,
      });
      // Keep the library in sync across browser tabs (e.g. background "Improving text" progress).
      window.addEventListener("storage", (e) => {
        if (e.key !== LS.library || !e.newValue) return;
        try {
          const next = JSON.parse(e.newValue) as { folders: Folder[]; docs: PdfDoc[] };
          set({ folders: Array.isArray(next.folders) ? next.folders : get().folders, docs: next.docs });

        } catch {}
      });
      void fetch("/api/ai/status")
        .then((r) => r.json())
        .then((serverAI: ServerAI) => set({ serverAI }))
        .catch(() => {});
    },

    /* ------------------------------ library ------------------------------ */
    addFolder: (name) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      set({ folders: [...get().folders, { id: uid("f"), name: trimmed }] });
      persistLibrary();
    },
    renameFolder: (id, name) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      set({ folders: get().folders.map((f) => (f.id === id ? { ...f, name: trimmed } : f)) });
      persistLibrary();
    },
    removeFolder: (id) => {
      set({
        folders: get().folders.filter((f) => f.id !== id),
        docs: get().docs.map((d) => (d.folderId === id ? { ...d, folderId: null } : d)),
      });
      persistLibrary();
    },
    upsertDoc: (doc) => {
      const docs = get().docs;
      set({ docs: docs.some((d) => d.id === doc.id) ? docs.map((d) => (d.id === doc.id ? doc : d)) : [...docs, doc] });
      persistLibrary();
    },
    removeDocById: async (id) => {
      set({ docs: get().docs.filter((d) => d.id !== id), taggedDocIds: get().taggedDocIds.filter((t) => t !== id) });
      persistLibrary();
      await deletePages(id).catch(() => {});
      await deleteFile(id).catch(() => {});
      try {
        localStorage.removeItem(LS.study(id));
        localStorage.removeItem(LS.collab(id));
      } catch {}
    },
    setPages: (docId, pages) => set({ pages: { ...get().pages, [docId]: pages } }),
    ensurePages: async (docId) => {
      const cached = get().pages[docId];
      if (cached?.length) return cached;
      if (docId === SAMPLE_DOC_ID) return sampleDoc().pages;
      const pages = (await loadPages(docId)) ?? [];
      set({ pages: { ...get().pages, [docId]: pages } });
      return pages;
    },
    tagDoc: (id) => set({ taggedDocIds: [...new Set([...get().taggedDocIds, id])] }),
    untagDoc: (id) => set({ taggedDocIds: get().taggedDocIds.filter((t) => t !== id) }),

    /* ------------------------------ study ------------------------------ */
    openDoc: async (docId) => {
      const doc = get().docs.find((d) => d.id === docId);
      if (!doc) return;
      const pages = await get().ensurePages(docId);
      const saved = readLS<StudyState | null>(LS.study(docId), null);
      const collab = readLS<{ proposals: Proposal[]; timeline: TimelineEvent[]; snapshots: Snapshot[]; chats?: ChatThread[]; activeChatId?: string | null; chat?: ChatMessage[] } | null>(LS.collab(docId), null);
      const fresh = !saved;
      const study = saved ?? { ...generateStudy(docId, doc.name, pages), contentVersion: doc.contentVersion ?? 0 };
      const now = Date.now();
      const chats: ChatThread[] = collab?.chats?.length
        ? collab.chats
        : [{ id: uid("chat"), title: "New chat", createdAt: now, updatedAt: now, messages: collab?.chat ?? [] }];
      const activeChat = chats.find((c) => c.id === collab?.activeChatId) ?? chats[0];
      writeLS("kf:active-doc", docId);
      set({
        activeDocId: docId,
        taggedDocIds: [docId],
        study,
        selectedId: null,
        past: [],
        future: [],
        proposals: collab?.proposals ?? [],
        timeline: collab?.timeline ?? [],
        snapshots: collab?.snapshots ?? [],
        chats,
        activeChatId: activeChat.id,
        chat: activeChat.messages,
      });
      // Page text changed since this canvas was built (re-scan / improved handwriting) → rebuild, keeping human edits.
      if (saved && (saved.contentVersion ?? 0) !== (doc.contentVersion ?? 0)) get().regenerate({ quiet: true });
      if (fresh) {
        get().log("ingest", `Ingested @${doc.name} · ${pages.length} pages`, "system", true);
        persistStudy();
      }
    },
    regenerate: (opts) => {
      const { activeDocId, docs, pages } = get();
      const doc = docs.find((d) => d.id === activeDocId);
      if (!doc) return;
      const cur = get().study;
      const fresh: StudyState = { ...generateStudy(doc.id, doc.name, pages[doc.id] ?? []), contentVersion: doc.contentVersion ?? 0 };
      // Never discard human-edited artifacts on regeneration.
      if (cur) {
        for (const a of [...cur.nodes, ...cur.cards, ...(cur.example ? [cur.example] : []), ...cur.recall]) {
          if (a.lastEditedBy === "human" && findArtifact(fresh, a.id)) Object.assign(findArtifact(fresh, a.id)!, a);
        }
        fresh.teachBack = cur.teachBack;
        // Keep spaced-recall progress for cards that still exist unchanged.
        fresh.recall = fresh.recall.map((r) => {
          const old = cur.recall.find((o) => o.id === r.id && o.question === r.question);
          return old ? { ...r, stage: old.stage, dueAt: old.dueAt, history: old.history } : r;
        });
      }
      commit(fresh);
      get().log("ingest", opts?.quiet ? "Study canvas updated with improved page text" : "Regenerated study canvas (human edits kept)", "system", true);
    },
    setAmbGate: (on) => {
      set({ ambGate: on });
      writeLS(LS.ambGate, on);
    },
    setOcrMode: (m) => {
      set({ ocrMode: m });
      writeLS(LS.ocrMode, m);
    },
    select: (id) => set({ selectedId: id, rightTab: id ? "inspector" : get().rightTab }),
    setTab: (t) => set({ tab: t }),
    setRightTab: (t) => set({ rightTab: t }),

    humanEdit: (id, patch) => {
      const s = get().study;
      const a = findArtifact(s, id);
      if (!s || !a) return;
      const next = patchArtifact(a, patch);
      next.lastEditedBy = "human";
      next.updatedAt = Date.now();
      commit(replaceArtifact(s, next));
      get().log("human_edit", `Human edited “${artifactLabel(next)}”`, "human", true);
      get().bump((x) => ({ ...x, humanEdits: x.humanEdits + 1 }));
    },
    moveNode: (id, x, y) => {
      const s = get().study;
      if (!s) return;
      set({ study: { ...s, nodes: s.nodes.map((n) => (n.id === id ? { ...n, x, y } : n)) } });
      persistStudy();
    },
    undo: () => {
      const { past, study, future } = get();
      if (!past.length || !study) return;
      const prev = past[past.length - 1];
      set({ study: prev, past: past.slice(0, -1), future: [study, ...future] });
      persistStudy();
      get().log("undo", "Undo", "human");
      get().bump((x) => ({ ...x, undoCount: x.undoCount + 1 }));
    },
    redo: () => {
      const { past, study, future } = get();
      if (!future.length || !study) return;
      set({ study: future[0], past: [...past, study], future: future.slice(1) });
      persistStudy();
    },
    rollback: (snapshotId) => {
      const snap = get().snapshots.find((s) => s.id === snapshotId);
      if (!snap) return;
      commit(structuredClone(snap.study));
      get().log("rollback", `Rolled back to ${new Date(snap.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`, "human", true);
      get().bump((x) => ({ ...x, rollbackCount: x.rollbackCount + 1 }));
    },
    setAutonomy: (m) => {
      set({ autonomy: m });
      writeLS(LS.autonomy, m);
      const label = { human_control: "Human Control", collaborative: "Collaborative", supervised: "Supervised" }[m];
      get().log("mode_change", `Autonomy → ${label}`, "human");
    },

    /* ------------------------------ proposals ------------------------------ */
    submitProposals: (ps) => {
      for (const raw of ps) {
        const s = get().study;
        if (!s) return;
        const target = findArtifact(s, raw.targetId);
        const p: Proposal = {
          ...raw,
          touchesHumanEdit: raw.op === "update" && target?.lastEditedBy === "human",
          prior: target ? structuredClone(target) : undefined,
        };
        if (p.touchesHumanEdit) get().bump((x) => ({ ...x, humanEditOverwriteAttempts: x.humanEditOverwriteAttempts + 1 }));
        get().bump((x) => ({ ...x, proposals: { ...x.proposals, created: x.proposals.created + 1, alternatives: x.proposals.alternatives + (p.alternativeOf ? 1 : 0) } }));
        // Claim Check: compare each new sentence with the open PDF.
        const pdf = pdfIndex(get().activeDocId, get().activeDocId ? (get().pages[get().activeDocId!] ?? []) : []);
        if (pdf) p.claims = checkClaims(p.after, pdf);
        const kind = typeOf(p);
        const d = decide(p, get().autonomy, useTrust.getState().rules[kind]);
        if (d.action === "auto_apply") {
          const r = guardedApply(s, p, "ai");
          // Live invariant check: an AI-originated write must never change human-authored text.
          if (r.applied && p.prior?.lastEditedBy === "human") get().bump((x) => ({ ...x, humanEditViolations: x.humanEditViolations + 1 }));
          if (r.applied) {
            commit(r.study);
            const earned = d.reason === EARNED_REASON;
            set({ proposals: [...get().proposals, { ...p, status: "auto_applied", decidedAt: Date.now(), ...(earned && { earned }) }] });
            get().log("proposal_auto_applied", `Auto-applied${earned ? " (earned trust)" : ""}: ${p.title}`, "ai", true);
            useTrust.getState().sawAuto(kind);
            get().bump((x) => ({ ...x, proposals: { ...x.proposals, auto: x.proposals.auto + 1 } }));
            continue;
          }
          if (r.blocked) {
            get().bump((x) => ({ ...x, proposals: { ...x.proposals, blocked: x.proposals.blocked + 1 } }));
            get().log("proposal_blocked", `Guard blocked AI overwrite: ${p.title}`, "system");
          }
        }
        set({ proposals: [...get().proposals, { ...p, status: "pending" }], rightTab: "proposals" });
        get().log("proposal_created", `AI proposed: ${p.title}`, "ai");
      }
      persistStudy();
    },
    approve: (id) => {
      const p = get().proposals.find((x) => x.id === id);
      const s = get().study;
      if (!p || !s || p.status !== "pending") return;
      const target = findArtifact(s, p.targetId);
      const r = guardedApply(s, { ...p, prior: target ?? p.prior }, "human");
      if (r.applied) commit(r.study);
      set({ proposals: get().proposals.map((x) => (x.id === id ? { ...x, status: "approved", decidedAt: Date.now(), prior: target ?? x.prior } : x)) });
      get().log("proposal_approved", `Approved: ${p.title}`, "human", true);
      get().bump((x) => ({ ...x, proposals: { ...x.proposals, approved: x.proposals.approved + 1 } }));
      useTrust.getState().record(typeOf(p), "approved", heldBySafety(p));
    },
    approvePartial: (id, patch, after, label) => {
      const p = get().proposals.find((x) => x.id === id);
      const s = get().study;
      if (!p || !s || p.status !== "pending") return;
      const target = findArtifact(s, p.targetId);
      const picked = { ...p, patch, after };
      const r = guardedApply(s, { ...picked, prior: target ?? p.prior }, "human");
      if (r.applied) commit(r.study);
      set({ proposals: get().proposals.map((x) => (x.id === id ? { ...picked, status: "approved", decidedAt: Date.now(), prior: target ?? x.prior } : x)) });
      get().log("proposal_approved", `Approved ${label}: ${p.title}`, "human", true);
      get().bump((x) => ({ ...x, proposals: { ...x.proposals, approved: x.proposals.approved + 1 } }));
      useTrust.getState().record(typeOf(p), "approved", heldBySafety(p));
    },
    reject: (id) => {
      const p = get().proposals.find((x) => x.id === id);
      if (!p || p.status !== "pending") return;
      set({ proposals: get().proposals.map((x) => (x.id === id ? { ...x, status: "rejected", decidedAt: Date.now() } : x)) });
      get().log("proposal_rejected", `Rejected: ${p.title}`, "human");
      useTrust.getState().record(typeOf(p), "rejected", heldBySafety(p));
      get().bump((x) => ({ ...x, proposals: { ...x.proposals, rejected: x.proposals.rejected + 1 } }));
      persistStudy();
    },
    undoProposal: (id) => {
      const p = get().proposals.find((x) => x.id === id);
      const s = get().study;
      if (!p || !s || !(p.status === "approved" || p.status === "auto_applied")) return;
      let next = s;
      if (p.op === "add" && p.newArtifact) next = removeArtifact(s, p.newArtifact.id);
      else if (p.prior) next = replaceArtifact(s, p.prior as Artifact);
      commit(next);
      set({ proposals: get().proposals.map((x) => (x.id === id ? { ...x, status: "undone" } : x)) });
      get().log("undo", `Undid: ${p.title}`, "human", true);
      useTrust.getState().record(typeOf(p), "undone", false);
      get().bump((x) => ({ ...x, undoCount: x.undoCount + 1 }));
    },

    /* ------------------------------ learning loop ------------------------------ */
    addTeachBack: (a) => {
      const s = get().study;
      if (!s) return;
      const attempt = { ...a, id: uid("tb"), at: Date.now() };
      set({ study: { ...s, teachBack: [...s.teachBack, attempt] } });
      persistStudy();
      get().log("teach_back", `Teach-back “${a.concept}” · ${a.score}/100`, "human");
      get().bump((x) => ({
        ...x,
        teachBackScores: [...x.teachBackScores, a.score],
        firstInsightMs: x.firstInsightMs ?? (a.score >= 60 ? Date.now() - x.startedAt : undefined),
      }));
    },
    gradeRecall: (id, correct) => {
      const s = get().study;
      if (!s) return;
      const DAYS = [0, 1, 3, 7];
      const recall = s.recall.map((r) => {
        if (r.id !== id) return r;
        const stage = (correct ? Math.min(3, r.stage + 1) : 1) as 0 | 1 | 2 | 3;
        return { ...r, stage, dueAt: Date.now() + DAYS[stage] * 86400_000, history: [...r.history, { at: Date.now(), correct }] };
      });
      set({ study: { ...s, recall } });
      persistStudy();
      get().log("recall", `Recall ${correct ? "✓" : "✗"}`, "human");
    },

    /* ------------------------------ chat ------------------------------ */
    newChat: (title) => {
      const now = Date.now();
      const created: ChatThread = { id: uid("chat"), title: title?.trim() || "New chat", createdAt: now, updatedAt: now, messages: [] };
      set({ chats: [created, ...get().chats], activeChatId: created.id, chat: [] });
      persistStudy();
    },
    selectChat: (id) => {
      const found = get().chats.find((c) => c.id === id);
      if (!found) return;
      set({ activeChatId: found.id, chat: found.messages });
      persistStudy();
    },
    renameChat: (id, title) => {
      const trimmed = title.trim();
      if (!trimmed) return;
      set({ chats: get().chats.map((c) => (c.id === id ? { ...c, title: trimmed, updatedAt: Date.now() } : c)) });
      persistStudy();
    },
    deleteChat: (id) => {
      const remaining = get().chats.filter((c) => c.id !== id);
      const now = Date.now();
      const nextList = remaining.length ? remaining : [{ id: uid("chat"), title: "New chat", createdAt: now, updatedAt: now, messages: [] }];
      const nextActive = get().activeChatId === id ? nextList[0] : (nextList.find((c) => c.id === get().activeChatId) ?? nextList[0]);
      set({ chats: nextList, activeChatId: nextActive.id, chat: nextActive.messages });
      persistStudy();
    },
    pushMessage: (m) => {
      const id = m.id ?? uid("m");
      const now = Date.now();
      const msg: ChatMessage = { ...m, id, at: now };
      const { chats, activeChatId, chat } = get();
      const nextChat = [...chat, msg];
      let nextActiveId = activeChatId;
      let nextChats = chats;
      if (!nextActiveId || !chats.some((c) => c.id === nextActiveId)) {
        const autoTitle = m.role === "user" ? m.text.replace(/^\/amb\s+/i, "").trim().slice(0, 34) || "New chat" : "New chat";
        const created: ChatThread = { id: uid("chat"), title: autoTitle, createdAt: now, updatedAt: now, messages: nextChat };
        nextActiveId = created.id;
        nextChats = [created, ...chats];
      } else {
        nextChats = chats.map((c) => {
          if (c.id !== nextActiveId) return c;
          const autoTitle =
            c.title === "New chat" && c.messages.length === 0 && m.role === "user"
              ? m.text.replace(/^\/amb\s+/i, "").trim().slice(0, 34) || c.title
              : c.title;
          return { ...c, title: autoTitle, updatedAt: now, messages: nextChat };
        });
      }
      set({ chats: nextChats, activeChatId: nextActiveId, chat: nextChat });
      if (m.role === "user") get().bump((x) => ({ ...x, messages: x.messages + 1 }));
      persistStudy();
      return id;
    },
    patchMessage: (id, patch) => {
      const nextChat = get().chat.map((m) => (m.id === id ? { ...m, ...patch } : m));
      const activeId = get().activeChatId;
      const nextChats = get().chats.map((c) => (c.id === activeId ? { ...c, updatedAt: Date.now(), messages: nextChat } : c));
      set({ chat: nextChat, chats: nextChats });
      persistStudy();
    },
    clearChat: () => {
      const activeId = get().activeChatId;
      const nextChats = get().chats.map((c) => (c.id === activeId ? { ...c, updatedAt: Date.now(), messages: [] } : c));
      set({ chat: [], chats: nextChats });
      persistStudy();
    },
    setBusy: (b) => set({ busy: b }),
    log: (type, label, actor, withSnapshot) => {
      const snapshotId = withSnapshot ? snapshot() : undefined;
      set({ timeline: [...get().timeline, { id: uid("t"), at: Date.now(), type, label, actor, snapshotId }] });
      persistStudy();
    },

    /* ------------------------------ settings ------------------------------ */
    setSettings: (patch) => {
      const next = { ...get().settings, ...patch };
      if (patch.provider && patch.explicit === undefined) next.explicit = true;
      if (patch.provider && patch.provider !== get().settings.provider) {
        next.fastModel = PROVIDERS[patch.provider].fast;
        next.smartModel = PROVIDERS[patch.provider].smart;
        if (patch.apiKey === undefined) next.apiKey = "";
      }
      set({ settings: next });
      try {
        sessionStorage.setItem(SS_SETTINGS, JSON.stringify(next)); // per-session only, never localStorage
      } catch {}
    },
    setSettingsOpen: (o) => set({ settingsOpen: o }),
    aiHeaders: (): Record<string, string> => {
      const s = get().settings;
      if (!s.explicit) return {}; // let the server pick its configured default provider
      return {
        [PROVIDER_HEADERS.provider]: s.provider,
        [PROVIDER_HEADERS.key]: s.apiKey,
        [PROVIDER_HEADERS.fast]: s.provider === "mock" ? "" : s.fastModel,
        [PROVIDER_HEADERS.smart]: s.provider === "mock" ? "" : s.smartModel,
      };
    },

    /* ------------------------------ eval sessions ------------------------------ */
    startSession: (mode, participant) => {
      const doc = get().docs.find((d) => d.id === get().activeDocId) ?? get().docs[0];
      set({ session: { id: uid("sess"), mode, participant, docTitle: doc?.name ?? "—", startedAt: Date.now(), ...emptyCounters() } });
      // Unified condition = full system, so the ambiguity gate is on for the whole session.
      if (mode === "unified") get().setAmbGate(true);
      persistSession();
    },
    bump: (fn) => {
      const s = get().session;
      if (!s || s.endedAt) return;
      set({ session: fn(s) });
      persistSession();
    },
    finishSession: (extra) => {
      const s = get().session;
      if (!s) return null;
      const done: SessionLog = { ...s, ...extra, endedAt: s.endedAt ?? Date.now() };
      const sessions = [...get().sessions.filter((x) => x.id !== done.id), done];
      set({ session: null, sessions });
      writeLS(LS.sessions, sessions);
      writeLS(LS.current, null);
      return done;
    },
    deleteSession: (id) => {
      const sessions = get().sessions.filter((s) => s.id !== id);
      set({ sessions });
      writeLS(LS.sessions, sessions);
    },
    importSessions: (incoming) => {
      const byId = new Map(get().sessions.map((s) => [s.id, s]));
      for (const s of incoming) if (s?.id && s.mode) byId.set(s.id, s);
      const sessions = [...byId.values()];
      set({ sessions });
      writeLS(LS.sessions, sessions);
    },
  };
});

export const selectArtifact = (s: State) => findArtifact(s.study, s.selectedId);
