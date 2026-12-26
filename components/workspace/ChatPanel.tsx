"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { AtSign, Check, ChevronDown, CircleHelp, Copy, FileText, Folder, Mic, MicOff, MessageSquare, Pencil, Send, Slash, Square, SquarePen, Trash2, Volume2, VolumeX, X } from "lucide-react";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";
import { COMMANDS, useAgent } from "./useAgent";
import { useSpeech } from "./useSpeech";
import { AmbiguityClarificationCard, AutoResolveBadge, GateClearBadge } from "@/components/ambiguity/AmbiguityClarificationCard";
import { SourcePill } from "@/components/ui/primitives";
import { openSourceFor } from "./SourceViewer";
import { cn } from "@/lib/utils";
import { AnswerFeedback } from "@/components/style/AnswerFeedback";
import { StylePanel } from "@/components/style/StylePanel";
import { useAnswerStyle } from "@/components/style/useAnswerStyle";
import { observe } from "@/lib/style/model";
import { effectOf } from "./useAgent";

/** Behaviour signal (PS 4 style): listening to or copying an answer means it worked for you. */
function liked(text: string, how: string) {
  const seen = observe(text);
  useAnswerStyle.getState().teach(seen, 0.5, { source: "behaviour", signal: how, effect: effectOf(seen, 0.5) });
}

export function ChatPanel({ autoFocus }: { autoFocus?: boolean }) {
  const chats = useWorkspaceStore((s) => s.chats);
  const activeChatId = useWorkspaceStore((s) => s.activeChatId);
  const chat = useWorkspaceStore((s) => s.chat);
  const busy = useWorkspaceStore((s) => s.busy);
  const docs = useWorkspaceStore((s) => s.docs);
  const folders = useWorkspaceStore((s) => s.folders);
  const tagged = useWorkspaceStore((s) => s.taggedDocIds);
  const ambGate = useWorkspaceStore((s) => s.ambGate);
  const isSample = useWorkspaceStore((s) => s.activeDocId === "sample_backprop");
  const { tagDoc, untagDoc, openDoc, clearChat, newChat, selectChat, renameChat, deleteChat, setTab, select } = useWorkspaceStore.getState();
  const { send, choose, revertAuto, stop } = useAgent();
  const [text, setText] = useState("");
  const [mention, setMention] = useState<string | null>(null);
  const [chatsOpen, setChatsOpen] = useState(false);
  const [editingChat, setEditingChat] = useState<{ id: string; title: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const chatMenuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const { listening, listen, speak, speakingId, supported } = useSpeech((t) => setText(t));

  const activeChat = chats.find((c) => c.id === activeChatId) ?? chats[0];

  useEffect(() => {
    if (!chatsOpen) return;
    const onPointer = (e: PointerEvent) => {
      if (!chatMenuRef.current?.contains(e.target as Node)) {
        setChatsOpen(false);
        setEditingChat(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setChatsOpen(false);
        setEditingChat(null);
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [chatsOpen]);

  const copyText = (id: string, body: string, isAnswer?: boolean) => {
    void navigator.clipboard?.writeText(body).catch(() => {});
    setCopiedId(id);
    if (isAnswer) liked(body, "Copied an answer");
    setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1500);
  };

  useEffect(() => {
    void endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chat.length, busy]);
  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  const starters = isSample
    ? ["What is this chapter about?", "How does backpropagation use the chain rule?", "/amb Simplify normalization", "/amb Explain this"]
    : ["What is this document about?", "Explain the main idea simply", "/amb Summarize everything", "/amb Explain this"];

  const mentionOptions = useMemo(() => {
    if (mention === null) return [];
    const q = mention.toLowerCase();
    const ds = docs.filter((d) => d.status === "indexed" && d.name.toLowerCase().includes(q)).map((d) => ({ type: "doc" as const, id: d.id, name: d.name }));
    const fs = folders.filter((f) => f.name.toLowerCase().includes(q) && docs.some((d) => d.folderId === f.id && d.status === "indexed")).map((f) => ({ type: "folder" as const, id: f.id, name: f.name }));
    return [...ds, ...fs].slice(0, 6);
  }, [mention, docs, folders]);

  const commandOptions = useMemo(() => {
    if (!text.startsWith("/") || text.includes("\n")) return [];
    const q = text.toLowerCase();
    if (/^\/amb .+/.test(q) && !/^\/amb (o|of|off)$/.test(q)) return [];
    return COMMANDS.filter((c) => c.cmd.startsWith(q) || q.startsWith(c.cmd.trim()));
  }, [text]);

  const pickTag = async (o: (typeof mentionOptions)[number]) => {
    if (o.type === "doc") {
      await openDoc(o.id);
      tagDoc(o.id);
    } else {
      const inFolder = docs.filter((d) => d.folderId === o.id && d.status === "indexed");
      if (inFolder[0]) await openDoc(inFolder[0].id);
      inFolder.forEach((d) => tagDoc(d.id));
    }
    setText((t) => t.replace(/@[^\s@]*$/, ""));
    setMention(null);
    inputRef.current?.focus();
  };

  const pickCommand = (c: (typeof COMMANDS)[number]) => {
    if (c.insert) {
      setText(c.cmd);
      inputRef.current?.focus();
      return;
    }
    setText("");
    void send(c.cmd);
  };

  const submit = () => {
    const t = text.trim();
    if (!t || busy) return;
    setText("");
    setMention(null);
    void send(t);
  };

  return (
    <section className="flex h-full min-h-0 flex-col rounded-3xl border border-slate-200/80 bg-surface shadow-[var(--shadow-soft)]">
      <header className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-2.5">
        <div ref={chatMenuRef} className="relative flex min-w-0 items-center gap-1">
          <button
            onClick={() => setChatsOpen((o) => !o)}
            aria-expanded={chatsOpen}
            aria-label="Switch chat"
            title="Chats"
            className="flex min-w-0 max-w-[165px] items-center gap-1.5 rounded-xl px-2 py-1 text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
          >
            <MessageSquare className="h-4 w-4 shrink-0 text-slate-500" />
            <span className="truncate">{activeChat?.title ?? "New chat"}</span>
            <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform", chatsOpen && "rotate-180")} />
          </button>
          <button
            onClick={() => {
              newChat();
              setChatsOpen(false);
              inputRef.current?.focus();
            }}
            aria-label="New chat"
            title="New chat"
            className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
          >
            <SquarePen className="h-3.5 w-3.5" />
          </button>

          {chatsOpen && (
            <div className="absolute left-0 top-full z-30 mt-2 w-72 rounded-2xl border border-slate-200 bg-surface p-1.5 shadow-[var(--shadow-lift)] animate-[var(--animate-pop)]">
              <button
                onClick={() => {
                  newChat();
                  setChatsOpen(false);
                  inputRef.current?.focus();
                }}
                className="mb-1 flex w-full items-center gap-2 rounded-xl bg-blue-50 px-2.5 py-2 text-xs font-medium text-blue-700 transition hover:bg-blue-100/70"
              >
                <SquarePen className="h-3.5 w-3.5" /> New chat
              </button>
              <div className="scroll-thin max-h-60 space-y-0.5 overflow-y-auto">
                {chats.map((c) =>
                  editingChat?.id === c.id ? (
                    <form
                      key={c.id}
                      className="flex items-center gap-1 px-1 py-0.5"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (editingChat.title.trim()) renameChat(c.id, editingChat.title);
                        setEditingChat(null);
                      }}
                    >
                      <input
                        autoFocus
                        value={editingChat.title}
                        onChange={(e) => setEditingChat({ ...editingChat, title: e.target.value })}
                        onKeyDown={(e) => e.key === "Escape" && setEditingChat(null)}
                        aria-label="Rename chat"
                        className="h-7 min-w-0 flex-1 rounded-lg border border-blue-400 bg-surface px-2 text-xs outline-none"
                      />
                      <button
                        type="submit"
                        aria-label="Save chat name"
                        className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-blue-600 text-white hover:bg-blue-500"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingChat(null)}
                        aria-label="Cancel rename"
                        className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  ) : (
                    <div
                      key={c.id}
                      className={cn(
                        "group flex items-center gap-1 rounded-xl pr-1 transition",
                        c.id === activeChat?.id ? "bg-slate-100 text-slate-900" : "text-slate-600 hover:bg-slate-50",
                      )}
                    >
                      <button
                        onClick={() => {
                          selectChat(c.id);
                          setChatsOpen(false);
                        }}
                        className={cn("flex min-w-0 flex-1 items-center justify-between gap-2 px-2.5 py-2 text-left text-xs", c.id === activeChat?.id && "font-medium")}
                      >
                        <span className="truncate">{c.title}</span>
                        <span className="shrink-0 text-[10px] text-slate-400">{c.messages.length}</span>
                      </button>
                      <button
                        onClick={() => setEditingChat({ id: c.id, title: c.title })}
                        aria-label={`Rename ${c.title}`}
                        title="Rename chat"
                        className="rounded-lg p-1 text-slate-400 opacity-70 transition hover:bg-slate-200/70 hover:text-slate-700 group-hover:opacity-100"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        onClick={() => deleteChat(c.id)}
                        aria-label={`Delete ${c.title}`}
                        title="Delete chat"
                        className="rounded-lg p-1 text-slate-400 opacity-70 transition hover:bg-rose-100/70 hover:text-rose-600 group-hover:opacity-100"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ),
                )}
              </div>
            </div>
          )}
        </div>
        <span className="flex shrink-0 items-center gap-1">
          <StylePanel />
          <button
            onClick={() => void send(ambGate ? "/amb off" : "/amb")}
            aria-pressed={ambGate}
            title={ambGate ? "Ambiguity check is on (/amb off)" : "Ambiguity check is off (/amb)"}
            className={cn(
              "flex items-center rounded-full border px-2.5 py-1 text-[11px] font-medium transition",
              ambGate ? "border-violet-300 bg-violet-600 text-white shadow-sm shadow-violet-600/30" : "border-slate-200 text-slate-500 hover:border-violet-300 hover:text-violet-700",
            )}
          >
            Ambiguity
          </button>
          {chat.length > 0 && (
            <button onClick={clearChat} className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="Clear messages" title="Clear messages">
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </span>
      </header>

      <div data-adapt-region="chat" className="scroll-thin min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {chat.length === 0 && (
          <div className="space-y-3 p-2 pt-6 text-center">
            <p className="text-sm font-medium text-slate-700">Chat with your PDF</p>
            <p className="text-xs text-slate-500">
              Type <span className="rounded bg-violet-50 px-1 font-mono text-violet-700">/amb</span> to check messages for ambiguity first.
            </p>
            <div className="flex flex-wrap justify-center gap-1.5 pt-2">
              {starters.map((s) => (
                <button
                  key={s}
                  onClick={() => void send(s)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs transition",
                    s.startsWith("/amb") ? "border-violet-200 text-violet-700 hover:bg-violet-50" : "border-slate-200 text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700",
                  )}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {chat.map((m) => {
          if (m.role === "user")
            return (
              <div key={m.id} className="ml-6 animate-[var(--animate-fade-in)] rounded-2xl rounded-tr-md bg-slate-100 px-3.5 py-2.5 text-[13px] text-slate-800">
                {m.gated && <CircleHelp className="mb-0.5 mr-1 inline h-3.5 w-3.5 text-violet-500" aria-label="Checked by the ambiguity gate" />}
                {m.text}
                {m.tags?.length ? (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {m.tags.map((t) => (
                      <span key={t} className="inline-flex items-center gap-1 rounded-md bg-surface px-1.5 py-0.5 text-[11px] text-slate-500">
                        <FileText className="h-3 w-3" />@{t}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          if (m.role === "system" && m.ambiguity?.gate === "run") return <GateClearBadge key={m.id} result={m.ambiguity} />;
          if (m.role === "system" && m.ambiguity)
            return <AutoResolveBadge key={m.id} result={m.ambiguity} reverted={m.autoReverted} onRevert={() => revertAuto(m.id)} />;
          if (m.role === "system")
            return (
              <p key={m.id} className="whitespace-pre-line rounded-xl bg-violet-50/60 px-3 py-2 text-center text-[12px] text-violet-800">
                {m.text}
              </p>
            );
          if (m.ambiguity && m.ambiguity.gate === "clarify")
            return <AmbiguityClarificationCard key={m.id} result={m.ambiguity} chosen={m.clarification?.chosen} onChoose={(it) => void choose(m.id, it)} />;
          return (
            <div key={m.id} className="mr-4 animate-[var(--animate-fade-in)] rounded-2xl rounded-tl-md border border-blue-100 bg-blue-50/50 px-3.5 py-2.5 text-[13px] leading-relaxed text-slate-700">
              {m.status === "streaming" ? (
                <span className="flex items-center gap-1 py-1">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-blue-400" style={{ animationDelay: `${i * 120}ms` }} />
                  ))}
                </span>
              ) : (
                <>
                  <p onCopy={() => { if (m.question) liked(m.text, "Copied an answer"); }} className={cn("whitespace-pre-line", m.status === "aborted" && "italic text-slate-400")}>{m.text}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {m.citations?.length ? (
                      <SourcePill
                        pages={m.citations}
                        onClick={() => {
                          // "I drafted …" notes point at a proposal: show where the proposed text comes from.
                          const prop = m.proposalIds?.length ? useWorkspaceStore.getState().proposals.find((x) => x.id === m.proposalIds![0]) : undefined;
                          openSourceFor(m.citations!, prop?.after ?? m.text, prop ? "Where this change comes from" : "Where this answer comes from");
                        }}
                      />
                    ) : null}
                    {m.topic && (
                      <button
                        onClick={() => {
                          const n = useWorkspaceStore.getState().study?.nodes.find((x) => x.label === m.topic);
                          if (n) {
                            setTab("map");
                            select(n.id);
                          }
                        }}
                        className="rounded-full border border-slate-200 bg-surface px-2 py-0.5 text-[11px] text-slate-600 hover:border-blue-300"
                      >
                        On map: {m.topic}
                      </button>
                    )}
                    {m.proposalIds?.length ? (
                      <button onClick={() => useWorkspaceStore.getState().setRightTab("proposals")} className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-700">
                        View proposal
                      </button>
                    ) : null}
                    {m.text && (
                      <span className="ml-auto flex items-center gap-0.5">
                        <button
                          onClick={() => copyText(m.id, m.text, Boolean(m.question))}
                          className="flex items-center gap-1 rounded-full px-1.5 py-1 text-[11px] text-slate-400 transition hover:bg-surface hover:text-slate-700"
                          aria-label="Copy"
                          title="Copy"
                        >
                          {copiedId === m.id ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          onClick={() => {
                            if (speakingId !== m.id && m.question) liked(m.text, "Listened to an answer");
                            void speak(m.id, m.text);
                          }}
                          className={cn(
                            "rounded-full p-1 transition hover:bg-surface hover:text-slate-700",
                            speakingId === m.id ? "text-blue-600" : "text-slate-400",
                          )}
                          aria-label={speakingId === m.id ? "Stop speaking" : "Speak aloud"}
                          title={speakingId === m.id ? "Stop" : "Speak aloud"}
                        >
                          {speakingId === m.id ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                        </button>
                      </span>
                    )}
                  </div>
                  <AnswerFeedback m={m} />
                </>
              )}
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      <div className="border-t border-slate-100 p-3">
        {tagged.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {tagged.map((id) => (
              <span key={id} className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                <FileText className="h-3 w-3" /> @{docs.find((d) => d.id === id)?.name ?? id}
                <button onClick={() => untagDoc(id)} className="rounded-full hover:bg-blue-100" aria-label="Remove tag">
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}
        <div
          className={cn(
            "relative rounded-2xl border bg-surface focus-within:ring-4",
            ambGate ? "border-violet-300 focus-within:border-violet-400 focus-within:ring-violet-500/10" : "border-slate-200 focus-within:border-blue-400 focus-within:ring-blue-500/10",
          )}
        >
          {(mentionOptions.length > 0 || commandOptions.length > 0) && (
            <div className="absolute bottom-full left-0 z-10 mb-2 w-full overflow-hidden rounded-2xl border border-slate-200 bg-surface p-1 shadow-[var(--shadow-lift)]">
              {commandOptions.map((c) => (
                <button key={c.cmd} onClick={() => pickCommand(c)} className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-sm hover:bg-violet-50">
                  <Slash className="h-3.5 w-3.5 text-violet-500" />
                  <span className="font-mono text-[13px] text-violet-700">{c.insert ? "/amb <message>" : c.cmd}</span>
                  <span className="ml-auto truncate text-[11px] text-slate-400">{c.hint}</span>
                </button>
              ))}
              {mentionOptions.map((o) => (
                <button key={o.type + o.id} onClick={() => void pickTag(o)} className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-sm hover:bg-slate-50">
                  {o.type === "doc" ? <FileText className="h-4 w-4 text-blue-500" /> : <Folder className="h-4 w-4 text-amber-500" />}
                  <span className="truncate">{o.name}</span>
                  <span className="ml-auto text-[11px] text-slate-400">{o.type}</span>
                </button>
              ))}
            </div>
          )}
          <textarea
            ref={inputRef}
            value={text}
            rows={2}
            onChange={(e) => {
              setText(e.target.value);
              const m = e.target.value.match(/@([^\s@]*)$/);
              setMention(m ? m[1] : null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (mentionOptions.length && mention !== null) void pickTag(mentionOptions[0]);
                else if (commandOptions.length && !COMMANDS.some((c) => c.cmd.trim() === text.trim())) pickCommand(commandOptions[0]);
                else submit();
              }
              if (e.key === "Escape") {
                setMention(null);
                if (text.startsWith("/")) setText("");
              }
            }}
            placeholder={listening ? "Listening…" : ambGate ? "Ambiguity gate on — type a message…" : "Message… ( / commands · @ tag a PDF )"}
            className="block w-full resize-none bg-transparent px-3.5 pt-3 text-[13px] outline-none placeholder:text-slate-400"
          />
          <div className="flex items-center justify-between px-2 pb-2">
            <div className="flex items-center gap-0.5">
              <button onClick={() => { setText((t) => `${t}${t && !t.endsWith(" ") ? " " : ""}@`); setMention(""); inputRef.current?.focus(); }} className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Tag a PDF" title="Tag a PDF">
                <AtSign className="h-4 w-4" />
              </button>
              {supported && (
                <button onClick={listen} className={cn("rounded-full p-1.5 transition", listening ? "bg-rose-50 text-rose-600" : "text-slate-400 hover:bg-slate-100 hover:text-slate-700")} aria-label="Voice input" title="Voice input">
                  {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
              )}
            </div>
            {busy ? (
              <button onClick={stop} className="flex h-8 items-center gap-1.5 rounded-xl bg-ink px-3 text-xs font-medium text-ink-fg hover:bg-ink/85">
                <Square className="h-3 w-3 fill-current" /> Stop
              </button>
            ) : (
              <button onClick={submit} disabled={!text.trim()} data-adapt-reason="Type a question in the box first." className={cn("flex h-8 items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-white transition disabled:opacity-40", ambGate ? "bg-violet-600 hover:bg-violet-500" : "bg-blue-600 hover:bg-blue-500")}>
                Send <Send className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
