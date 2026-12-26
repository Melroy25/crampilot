"use client";
import { useEffect, useState } from "react";
import {
  Bot,
  Check,
  FileText,
  GitPullRequestArrow,
  History,
  Loader2,
  MousePointerClick,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Undo2,
  Wand2,
  X,
} from "lucide-react";
import { useWorkspaceStore, selectArtifact } from "@/store/useWorkspaceStore";
import type { Artifact, Proposal, ProposalPatch, TimelineEvent } from "@/types/workspace";
import { Button, Empty, Pill, SourcePill, Tabs } from "@/components/ui/primitives";
import { FlagChips, HumanBadge } from "./bits";
import { allArtifacts, artifactLabel } from "@/lib/study/artifacts";
import { artifactBody, retrieve } from "@/lib/study/proposals";
import { openSourceFor } from "./SourceViewer";
import { keyPhrases } from "@/lib/study/text";
import { clock, cn } from "@/lib/utils";

export function ControlsPanel() {
  const rightTab = useWorkspaceStore((s) => s.rightTab);
  const setRightTab = useWorkspaceStore((s) => s.setRightTab);
  const pending = useWorkspaceStore((s) => s.proposals.filter((p) => p.status === "pending").length);
  return (
    <section className="flex h-full min-h-0 flex-col rounded-3xl border border-slate-200/80 bg-surface shadow-[var(--shadow-soft)]">
      <Tabs
        className="px-3 pt-2"
        value={rightTab}
        onChange={setRightTab}
        tabs={[
          { id: "inspector", label: "Inspector" },
          { id: "proposals", label: "Proposals", badge: pending ? <span className="rounded-full bg-blue-600 px-1.5 text-[10px] text-white">{pending}</span> : undefined },
          { id: "timeline", label: "Timeline" },
        ]}
      />
      <div data-adapt-region="panel" className="scroll-thin min-h-0 flex-1 overflow-y-auto p-4">
        {rightTab === "inspector" ? <Inspector /> : rightTab === "proposals" ? <Proposals /> : <Timeline />}
      </div>
    </section>
  );
}

/* ------------------------------ Inspector ------------------------------ */

function fieldsOf(a: Artifact): ProposalPatch {
  switch (a.kind) {
    case "node":
      return { label: a.label, summary: a.summary };
    case "card":
      return { title: a.title, bullets: a.bullets };
    case "example":
      return { title: a.title, problem: a.problem };
    case "recall":
      return { question: a.question, answer: a.answer };
  }
}

const inputCls = "w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px] outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-500/10";

function Inspector() {
  const a = useWorkspaceStore(selectArtifact);
  const { humanEdit, undo, past } = useWorkspaceStore();
  const [draft, setDraft] = useState<ProposalPatch>({});
  const [saved, setSaved] = useState(false);
  const { requestProposal, loading } = useProposalRequest();

  useEffect(() => {
    if (a) setDraft(fieldsOf(a));
    setSaved(false);
  }, [a?.id, a?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!a)
    return <Empty icon={<MousePointerClick className="h-5 w-5" />} title="Select an item" hint="Click any node or card to edit." />;

  const dirty = JSON.stringify(draft) !== JSON.stringify(fieldsOf(a));
  const set = (k: keyof ProposalPatch, v: string | string[]) => setDraft((d) => ({ ...d, [k]: v }));

  return (
    <div className="space-y-4">
      <div>
        <p className="font-semibold">{artifactLabel(a)}</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {a.lastEditedBy === "human" ? <HumanBadge /> : <Pill tone="slate" icon={<Bot className="h-3 w-3" />}>AI</Pill>}
          <SourcePill pages={a.sources} onClick={() => openSourceFor(a.sources, artifactBody(a))} />
        </div>
      </div>
      {a.flags.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-3">
          <p className="mb-1.5 text-xs font-medium text-amber-800">Clarify terms</p>
          <FlagChips flags={a.flags} />
        </div>
      )}

      <div className="space-y-3">
        {"label" in draft && draft.label !== undefined && (
          <Field label="Label">
            <input className={inputCls} value={draft.label} onChange={(e) => set("label", e.target.value)} />
          </Field>
        )}
        {draft.title !== undefined && (
          <Field label="Title">
            <input className={inputCls} value={draft.title} onChange={(e) => set("title", e.target.value)} />
          </Field>
        )}
        {draft.summary !== undefined && (
          <Field label="Summary">
            <textarea rows={5} className={inputCls} value={draft.summary} onChange={(e) => set("summary", e.target.value)} />
          </Field>
        )}
        {draft.bullets !== undefined && (
          <Field label="Points">
            <textarea rows={7} className={inputCls} value={draft.bullets.join("\n")} onChange={(e) => set("bullets", e.target.value.split("\n"))} />
          </Field>
        )}
        {draft.problem !== undefined && (
          <Field label="Problem">
            <textarea rows={4} className={inputCls} value={draft.problem} onChange={(e) => set("problem", e.target.value)} />
          </Field>
        )}
        {draft.question !== undefined && (
          <Field label="Question">
            <textarea rows={3} className={inputCls} value={draft.question} onChange={(e) => set("question", e.target.value)} />
          </Field>
        )}
        {draft.answer !== undefined && (
          <Field label="Answer">
            <input className={inputCls} value={draft.answer} onChange={(e) => set("answer", e.target.value)} />
          </Field>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          size="sm"
          disabled={!dirty}
          onClick={() => {
            humanEdit(a.id, { ...draft, bullets: draft.bullets?.map((b) => b.trim()).filter(Boolean) });
            setSaved(true);
          }}
        >
          <Save className="h-3.5 w-3.5" /> Save
        </Button>
        <Button size="sm" disabled={loading} onClick={() => void requestProposal(`Refine ${artifactLabel(a)} with clearer mechanism`, a)}>
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />} Improve
        </Button>
        {past.length > 0 && (
          <Button size="sm" variant="ghost" onClick={undo}>
            <Undo2 className="h-3.5 w-3.5" /> Undo
          </Button>
        )}
      </div>
      {saved && (
        <p className="flex items-center gap-1.5 text-xs text-emerald-700">
          <ShieldCheck className="h-3.5 w-3.5" /> Saved
        </p>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-slate-600">{label}</span>
      {children}
    </label>
  );
}

/* ------------------------------ Proposal requests ------------------------------ */

function useProposalRequest() {
  const [loading, setLoading] = useState(false);
  const requestProposal = async (instruction: string, target: Artifact | null, extra: Partial<Proposal> = {}, exclude: string[] = []) => {
    const s = useWorkspaceStore.getState();
    if (!s.study) return null;
    const pages = s.activeDocId ? (s.pages[s.activeDocId] ?? []) : [];
    setLoading(true);
    try {
      const res = await fetch("/api/agent/propose", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...s.aiHeaders() },
        body: JSON.stringify({
          instruction,
          target,
          evidence: retrieve(pages, `${instruction} ${target ? artifactLabel(target) : ""}`, 8),
          existingLabels: s.study.nodes.map((n) => n.label),
          exclude,
          parentId: target?.kind === "node" ? target.id : s.study.nodes[0]?.id,
        }),
      }).then((r) => r.json());
      if (res.proposal) s.submitProposals([{ ...res.proposal, instruction, ...extra }]);
      return res.proposal ?? null;
    } finally {
      setLoading(false);
    }
  };
  return { requestProposal, loading };
}

/* ------------------------------ Proposals ------------------------------ */

function Proposals() {
  const proposals = useWorkspaceStore((s) => s.proposals);
  const { approve, reject, undoProposal } = useWorkspaceStore();
  const { requestProposal, loading } = useProposalRequest();
  const [scanning, setScanning] = useState(false);
  const pending = proposals.filter((p) => p.status === "pending").reverse();
  const done = proposals.filter((p) => p.status !== "pending").reverse().slice(0, 10);

  const suggest = async () => {
    const s = useWorkspaceStore.getState();
    if (!s.study) return;
    setScanning(true);
    const pages = s.activeDocId ? (s.pages[s.activeDocId] ?? []) : [];
    const have = new Set(s.study.nodes.map((n) => n.label.toLowerCase()));
    const missing = keyPhrases(pages, 16).find((k) => !have.has(k.label.toLowerCase()) && ![...have].some((h) => h.includes(k.term)));
    if (missing) await requestProposal(`Add a node about ${missing.term}`, null);
    const longest = [...s.study.nodes.slice(1)].sort((a, b) => b.summary.length - a.summary.length)[0];
    if (longest) await requestProposal(`Simplify ${longest.label}`, longest);
    const card = allArtifacts(s.study).find((a) => a.kind === "card" && a.layer === "nuance");
    if (card) await requestProposal(`Expand ${artifactLabel(card)} with one more limitation`, card);
    setScanning(false);
  };

  const alternative = async (p: Proposal) => {
    const s = useWorkspaceStore.getState();
    const target = allArtifacts(s.study!).find((a) => a.id === p.targetId) ?? null;
    reject(p.id);
    const prev = s.proposals.filter((x) => x.targetId === p.targetId).map((x) => x.after);
    await requestProposal(p.instruction ?? p.title, p.op === "add" ? null : target, { alternativeOf: p.id }, prev);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-500">AI suggestions</span>
        <Button size="sm" onClick={() => void suggest()} disabled={scanning || loading}>
          {scanning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5 text-violet-500" />} Suggest
        </Button>
      </div>

      {pending.length === 0 && done.length === 0 && (
        <Empty icon={<GitPullRequestArrow className="h-5 w-5" />} title="No suggestions yet" hint="Click Suggest or ask for an edit in chat." />
      )}

      {pending.map((p) => (
        <ProposalCard key={p.id} p={p}>
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="primary" onClick={() => approve(p.id)}>
              <Check className="h-3.5 w-3.5" /> Apply
            </Button>
            <Button size="sm" onClick={() => reject(p.id)}>
              <X className="h-3.5 w-3.5" /> Dismiss
            </Button>
            <button
              onClick={() => void alternative(p)}
              disabled={loading}
              title="Try another version"
              aria-label="Try another version"
              className="ml-auto rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </ProposalCard>
      ))}

      {done.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">History</p>
          {done.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 px-3 py-2">
              <span className="min-w-0">
                <span className="block truncate text-xs font-medium text-slate-700">{p.title}</span>
                <span className="text-[11px] text-slate-400">{STATUS_LABEL[p.status]}</span>
              </span>
              {(p.status === "approved" || p.status === "auto_applied") && (
                <Button size="sm" variant="ghost" onClick={() => undoProposal(p.id)}>
                  <Undo2 className="h-3.5 w-3.5" /> Undo
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const STATUS_LABEL: Record<Proposal["status"], string> = {
  pending: "Pending",
  approved: "Applied",
  rejected: "Dismissed",
  auto_applied: "Auto-applied",
  undone: "Undone",
  blocked: "Blocked",
};

function ProposalCard({ p, children }: { p: Proposal; children: React.ReactNode }) {
  const select = useWorkspaceStore((s) => s.select);
  return (
    <div className="animate-[var(--animate-pop)] space-y-2.5 rounded-2xl border border-slate-200 p-3">
      <div className="flex items-start justify-between gap-2">
        <button onClick={() => p.targetId && select(p.targetId)} className="text-left text-sm font-semibold hover:text-blue-700">
          {p.title}
        </button>
        <div className="flex shrink-0 items-center gap-1">
          {p.sourcePages.length > 0 && (
            <button onClick={() => openSourceFor(p.sourcePages, p.after)} title="View source page" className="rounded-full hover:brightness-95">
              <Pill tone="blue" icon={<FileText className="h-3 w-3" />}>p. {p.sourcePages.join(", ")}</Pill>
            </button>
          )}
          {p.touchesHumanEdit && <Pill tone="teal" icon={<ShieldAlert className="h-3 w-3" />}>Edited</Pill>}
        </div>
      </div>
      {p.op === "update" && (
        <div className="rounded-xl bg-rose-50/60 px-2.5 py-2">
          <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide text-rose-700">Current</p>
          <p className="whitespace-pre-line text-xs leading-relaxed text-rose-900/80">{p.before}</p>
        </div>
      )}
      <div className="rounded-xl bg-emerald-50/60 px-2.5 py-2">
        <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700">{p.op === "add" ? "New" : "Suggested"}</p>
        <p className="whitespace-pre-line text-xs leading-relaxed text-emerald-900/85">{p.after}</p>
      </div>
      {children}
    </div>
  );
}

/* ------------------------------ Timeline ------------------------------ */

const DOT_TONE: Record<TimelineEvent["actor"], string> = {
  human: "bg-emerald-500",
  ai: "bg-blue-500",
  system: "bg-slate-400",
};

function Timeline() {
  const timeline = useWorkspaceStore((s) => s.timeline);
  const rollback = useWorkspaceStore((s) => s.rollback);
  const list = [...timeline].reverse().slice(0, 60);

  if (list.length === 0) {
    return <Empty icon={<History className="h-5 w-5" />} title="No activity yet" hint="Your edits and AI actions appear here." />;
  }

  return (
    <ol className="divide-y divide-slate-100">
      {list.map((e) => (
        <li key={e.id} className="group flex items-start justify-between gap-2.5 py-2.5 first:pt-0">
          <span className="flex min-w-0 items-start gap-2.5">
            <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", DOT_TONE[e.actor])} />
            <span className="min-w-0">
              <span className="block text-xs leading-relaxed text-slate-700">{e.label}</span>
              <span className="block text-[11px] text-slate-400">{clock(e.at)}</span>
            </span>
          </span>
          {e.snapshotId && (
            <button
              onClick={() => rollback(e.snapshotId!)}
              title="Restore this state"
              className="mt-0.5 shrink-0 rounded-lg border border-slate-200 px-2 py-0.5 text-[11px] text-slate-500 opacity-70 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700 group-hover:opacity-100"
            >
              Restore
            </button>
          )}
        </li>
      ))}
    </ol>
  );
}
