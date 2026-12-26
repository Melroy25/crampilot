// Shared domain types for KNOWFLOW × NEXUS (PS 1 + PS 3 + PS 6)

export type Author = "human" | "ai" | "system";
export type AutonomyMode = "human_control" | "collaborative" | "supervised";
export type StudyTab = "map" | "scaffold" | "example" | "teach" | "recall";
export type RiskLevel = "low" | "medium" | "high";

/* ---------------------------------- PDFs ---------------------------------- */

export interface Folder {
  id: string;
  name: string;
}

export interface PdfDoc {
  id: string;
  name: string;
  sizeBytes: number;
  pageCount: number;
  indexedPages: number;
  folderId: string | null;
  addedAt: number;
  status: "indexing" | "indexed" | "error";
  error?: string;
  ocr?: { pages: number; engines: Record<string, number>; avgConfidence?: number };
  extraction?: { pages: number; textLayer: number; ocr: number; empty: number; emptyPages: number[]; avgAgreement?: number; fallbacks: number };
  /** Background AI re-reading of hard pages (handwriting / poor scans). */
  refine?: { total: number; done: number; paused?: boolean };
  /** Bumped whenever page text changes, so study canvases rebuild. */
  contentVersion?: number;
  keyTerms: string[];
  isSample?: boolean;
}

export interface PdfPage {
  docId: string;
  page: number; // 1-based
  text: string;
  source?: "text" | "ocr" | "empty";
  ocr?: { engine: string; headings: string[]; tables: string[][][]; equations: string[]; confidence?: number; agreement?: number; note?: string; pending?: boolean };
}

/* ------------------------------- Study artifacts ------------------------------- */

export interface TermFlag {
  term: string;
  senses: string[];
  resolvedSense?: string;
}

interface ArtifactBase {
  id: string;
  sources: number[]; // PDF page numbers
  flags: TermFlag[];
  lastEditedBy: Author;
  updatedAt: number;
}

export interface StudyNode extends ArtifactBase {
  kind: "node";
  label: string;
  summary: string;
  level: 0 | 1 | 2;
  x: number;
  y: number;
}

export interface StudyEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
}

export type ScaffoldLayer = "skeleton" | "mechanism" | "nuance";

export interface ScaffoldCard extends ArtifactBase {
  kind: "card";
  layer: ScaffoldLayer;
  title: string;
  bullets: string[];
}

export interface WorkedStep {
  id: string;
  text: string;
  check: { question: string; answer: string };
}

export interface WorkedExample extends ArtifactBase {
  kind: "example";
  title: string;
  problem: string;
  steps: WorkedStep[];
}

export interface RecallCard extends ArtifactBase {
  kind: "recall";
  question: string;
  answer: string;
  stage: 0 | 1 | 2 | 3; // 0 = new, 1 = 1-day, 2 = 3-day, 3 = 7-day (mastered)
  dueAt: number;
  history: { at: number; correct: boolean }[];
}

export type Artifact = StudyNode | ScaffoldCard | WorkedExample | RecallCard;
export type ArtifactKind = Artifact["kind"];

export interface TeachBackAttempt {
  id: string;
  at: number;
  concept: string;
  response: string;
  score: number; // 0..100
  covered: string[];
  missing: string[];
  feedback: string;
}

export interface StudyState {
  docId: string;
  title: string;
  nodes: StudyNode[];
  edges: StudyEdge[];
  cards: ScaffoldCard[];
  example: WorkedExample | null;
  recall: RecallCard[];
  teachBack: TeachBackAttempt[];
  contentVersion?: number;
}

/* ------------------------------- PS 3 Proposals ------------------------------- */

export type ProposalStatus = "pending" | "approved" | "rejected" | "auto_applied" | "undone" | "blocked";

export interface ProposalPatch {
  label?: string;
  summary?: string;
  title?: string;
  bullets?: string[];
  problem?: string;
  question?: string;
  answer?: string;
}

export interface Proposal {
  id: string;
  op: "update" | "add";
  targetKind: ArtifactKind;
  targetId: string;
  title: string;
  before: string;
  after: string;
  patch: ProposalPatch;
  newArtifact?: Artifact; // for op = add
  sourcePages: number[];
  risk: RiskLevel;
  rationale: string;
  touchesHumanEdit: boolean;
  status: ProposalStatus;
  createdAt: number;
  decidedAt?: number;
  prior?: Artifact; // artifact before the change, for per-proposal undo
  alternativeOf?: string;
  instruction?: string;
  engine: "local" | "llm";
  claims?: import("@/lib/study/claims").Claim[]; // Claim Check: each new sentence vs the PDF
  earned?: boolean; // auto-applied because of earned autonomy
}

export type TimelineType =
  | "ingest"
  | "human_edit"
  | "ambiguity_clarified"
  | "ambiguity_auto"
  | "proposal_created"
  | "proposal_approved"
  | "proposal_rejected"
  | "proposal_auto_applied"
  | "proposal_blocked"
  | "undo"
  | "rollback"
  | "mode_change"
  | "teach_back"
  | "recall"
  | "ui_adapted"
  | "style_learned";

export interface TimelineEvent {
  id: string;
  at: number;
  type: TimelineType;
  label: string;
  actor: Author;
  snapshotId?: string;
}

export interface Snapshot {
  id: string;
  at: number;
  study: StudyState;
}

/* ------------------------------- PS 6 Ambiguity ------------------------------- */

export type AmbiguityClass =
  | "NONE"
  | "REFERENTIAL"
  | "LEXICAL_POLYSEMY"
  | "SCOPE_UNDERSPECIFIED"
  | "EDIT_CONFLICT";

export const AMBIGUITY_CLASSES: AmbiguityClass[] = [
  "NONE",
  "REFERENTIAL",
  "LEXICAL_POLYSEMY",
  "SCOPE_UNDERSPECIFIED",
  "EDIT_CONFLICT",
];

export type AmbiguityGate = "run" | "auto_resolve" | "clarify";

export interface AmbiguityContext {
  selected?: { kind: ArtifactKind; label: string; lastEditedBy: Author } | null;
  recentTopic?: string | null;
  docTitle?: string | null;
  docTerms?: string[];
  domain?: string | null; // e.g. "ml", "databases", "os"
  taggedDoc?: string | null;
}

export interface Interpretation {
  id: string;
  label: string;
  rewrite: string;
  probability: number;
}

export interface AmbiguityResult {
  cls: AmbiguityClass;
  score: number; // calibrated 0..1
  gate: AmbiguityGate;
  probs: Record<AmbiguityClass, number>;
  trigger: string | null; // the span that triggered ambiguity
  reason: string;
  interpretations: Interpretation[];
  resolvedPrompt: string | null; // for auto-resolve
  engine: "local" | "local+llm";
  latencyMs: number;
}

/* ---------------------------------- Chat ---------------------------------- */

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
  at: number;
  tags?: string[];
  ambiguity?: AmbiguityResult;
  clarification?: { resolved: boolean; chosen?: string };
  citations?: number[];
  topic?: string;
  autoReverted?: boolean;
  proposalIds?: string[];
  gated?: boolean; // this message went through the ambiguity gate
  styled?: string[]; // learned answer style used for this answer (plain words)
  feedback?: "up" | "down";
  question?: string; // the question this answer replied to (for "Shorter", "Bullets"… re-asks)
  status?: "streaming" | "done" | "aborted" | "paused";
}

export interface ChatThread {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

/* --------------------------------- Providers --------------------------------- */

export type ProviderId = "mock" | "gemini" | "groq" | "xai";

export interface ProviderSettings {
  provider: ProviderId;
  apiKey: string;
  fastModel: string;
  smartModel: string;
  explicit?: boolean; // false → use the server default provider
}

export interface ServerAI {
  provider: ProviderId;
  fastModel: string;
  smartModel: string;
  live: boolean;
}

/* ---------------------------------- Eval ---------------------------------- */

export type EvalMode = "baseline" | "unified";

export interface NasaTlx {
  mental: number;
  physical: number;
  temporal: number;
  performance: number; // 1 = perfect, 7 = failure (standard TLX direction)
  effort: number;
  frustration: number;
}

export interface SessionLog {
  id: string;
  mode: EvalMode;
  participant: string;
  docTitle: string;
  startedAt: number;
  endedAt?: number;
  firstInsightMs?: number; // time to first correct comprehension answer / teach-back >= 60
  quizScore?: number; // 0..100
  quizAnswers?: { q: string; correct: boolean }[];
  decisionScore?: number; // 0..100 (scenario decision items)
  teachBackScores: number[];
  tlx?: NasaTlx;
  trust?: number; // 1..7
  control?: number; // 1..7
  proposals: { created: number; approved: number; rejected: number; auto: number; blocked: number; alternatives: number };
  undoCount: number;
  rollbackCount: number;
  reworkTurns: number; // follow-up corrections in chat
  humanEdits: number;
  humanEditOverwriteAttempts: number;
  humanEditViolations: number;
  clarifications: number;
  autoResolutions: number;
  messages: number;
}
