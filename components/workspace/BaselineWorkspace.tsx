"use client";
// Evaluation control condition: plain prompt-and-wait chat over the same PDF.
// No scaffolding (PS 1), no ambiguity gate (PS 6), no inspector/proposals (PS 3).
import { useEffect, useRef, useState } from "react";
import { Send, Square } from "lucide-react";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";
import { retrieve } from "@/lib/study/proposals";
import { TopNav } from "@/components/TopNav";
import { SourcePill } from "@/components/ui/primitives";
import { uid } from "@/lib/utils";

interface Msg { id: string; role: "user" | "assistant"; text: string; pages?: number[] }
// Same overview rule as the unified chat (components/workspace/useAgent.ts), so both conditions get the same evidence.
const OVERVIEW_RE = /\b(summar\w*|overview|key (ideas|points|concepts)|main (idea|ideas|points|topics)|what is (this|the) (document|chapter|pdf|paper) about|whole document|section by section|tl;?dr)\b/i;
const REWORK_RE = /^(no\b|nope|not (that|this|what)|i meant|actually|wrong|that's not|thats not)/i;

export function BaselineWorkspace() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const ctrl = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const doc = useWorkspaceStore((s) => s.docs.find((d) => d.id === s.activeDocId));
  useEffect(() => {
    void end.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs.length, busy]);

  /** Overview questions get the whole document's concepts; everything else gets word-matched excerpts. */
  const evidenceFor = (q: string, pages: ReturnType<typeof useWorkspaceStore.getState>["pages"][string]) => {
    const study = useWorkspaceStore.getState().study;
    if (OVERVIEW_RE.test(q) && study)
      return [
        ...study.nodes.filter((n) => n.summary).map((n) => ({ text: `${n.label}: ${n.summary}`, page: n.sources[0] ?? 1 })),
        ...(study.cards.find((c) => c.layer === "skeleton")?.bullets ?? []).map((b, i) => ({ text: b, page: study.cards[0]?.sources[i] ?? study.cards[0]?.sources[0] ?? 1 })),
      ].slice(0, 14);
    return retrieve(pages, q, 8);
  };

  const send = async () => {
    const q = text.trim();
    if (!q || busy) return;
    const s = useWorkspaceStore.getState();
    if (msgs.length && REWORK_RE.test(q)) s.bump((x) => ({ ...x, reworkTurns: x.reworkTurns + 1 }));
    s.bump((x) => ({ ...x, messages: x.messages + 1 }));
    setText("");
    setMsgs((m) => [...m, { id: uid("m"), role: "user", text: q }]);
    setBusy(true);
    ctrl.current = new AbortController();
    try {
      const pages = s.activeDocId ? (s.pages[s.activeDocId] ?? []) : [];
      const res = await fetch("/api/agent/answer", {
        method: "POST",
        signal: ctrl.current.signal,
        headers: { "Content-Type": "application/json", ...s.aiHeaders() },
        body: JSON.stringify({ question: q, evidence: evidenceFor(q, pages) }),
      }).then((r) => r.json());
      setMsgs((m) => [...m, { id: uid("m"), role: "assistant", text: res.text, pages: res.citations }]);
    } catch {
      setMsgs((m) => [...m, { id: uid("m"), role: "assistant", text: "Stopped." }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-screen flex-col bg-surface">
      <TopNav wide right={<span className="hidden rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600 md:inline">Baseline condition</span>} />
      <div className="border-b border-slate-100 px-5 py-2 text-center text-sm text-slate-500">
        Plain chat · {doc?.name}
      </div>
      <div className="scroll-thin flex-1 overflow-y-auto">
        <div className="mx-auto max-w-2xl space-y-4 px-5 py-8">
          {msgs.length === 0 && <p className="pt-20 text-center text-sm text-slate-400">Ask anything about the document.</p>}
          {msgs.map((m) => (
            <div key={m.id} className={m.role === "user" ? "ml-12 rounded-2xl bg-slate-100 px-4 py-3 text-sm" : "mr-12 text-sm leading-relaxed text-slate-700"}>
              {m.text}
              {m.pages?.length ? (
                <div className="mt-2">
                  <SourcePill pages={m.pages} />
                </div>
              ) : null}
            </div>
          ))}
          {busy && <p className="text-sm text-slate-400">Thinking…</p>}
          <div ref={end} />
        </div>
      </div>
      <div className="mx-auto mb-20 flex w-full max-w-2xl gap-2 px-5">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void send()}
          placeholder="Message…"
          className="h-11 flex-1 rounded-xl border border-slate-200 px-4 text-sm outline-none focus:border-slate-400"
        />
        {busy ? (
          <button onClick={() => ctrl.current?.abort()} className="grid h-11 w-11 place-items-center rounded-xl bg-ink text-ink-fg">
            <Square className="h-4 w-4 fill-current" />
          </button>
        ) : (
          <button onClick={() => void send()} className="grid h-11 w-11 place-items-center rounded-xl bg-ink text-ink-fg">
            <Send className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
