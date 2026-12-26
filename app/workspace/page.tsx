"use client";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { FileText, LayoutGrid, Loader2, MessageSquare, SlidersHorizontal, UploadCloud } from "lucide-react";
import { cn } from "@/lib/utils";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";
import { TopNav } from "@/components/TopNav";
import { AutonomySwitch } from "@/components/workspace/WorkspaceTopBar";
import { ChatPanel } from "@/components/workspace/ChatPanel";
import { StudyCanvas } from "@/components/workspace/StudyCanvas";
import { ControlsPanel } from "@/components/workspace/ControlsPanel";
import { SessionBar } from "@/components/workspace/SessionBar";
import { BaselineWorkspace } from "@/components/workspace/BaselineWorkspace";
import { SourceViewer } from "@/components/workspace/SourceViewer";
import { readLS } from "@/lib/persistence/local";

function Workspace() {
  const params = useSearchParams();
  const hydrated = useWorkspaceStore((s) => s.hydrated);
  const study = useWorkspaceStore((s) => s.study);
  const activeDocId = useWorkspaceStore((s) => s.activeDocId);
  const docs = useWorkspaceStore((s) => s.docs);
  const session = useWorkspaceStore((s) => s.session);
  const openDoc = useWorkspaceStore((s) => s.openDoc);
  const undo = useWorkspaceStore((s) => s.undo);
  const redo = useWorkspaceStore((s) => s.redo);

  // Below the laptop breakpoint the three panels become tabs.
  const [pane, setPane] = useState<"chat" | "study" | "controls">(params.get("focus") === "chat" ? "chat" : "study");
  const ready = useMemo(() => docs.filter((d) => d.status === "indexed"), [docs]);
  // Reopen the last document you studied, else the most recent one.
  useEffect(() => {
    if (!hydrated || activeDocId) return;
    const last = readLS<string | null>("kf:active-doc", null);
    const pick = ready.find((d) => d.id === last) ?? [...ready].sort((a, b) => b.addedAt - a.addedAt)[0];
    if (pick) void openDoc(pick.id);
  }, [hydrated, activeDocId, ready, openDoc]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  if (hydrated && ready.length === 0)
    return (
      <div className="flex h-screen flex-col bg-canvas">
        <TopNav wide />
        <div className="grid flex-1 place-items-center p-6">
          <div className="max-w-md rounded-3xl border border-slate-200/80 bg-surface p-8 text-center shadow-[var(--shadow-soft)]">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-blue-50 text-blue-600">
              <FileText className="h-6 w-6" />
            </span>
            <h1 className="mt-4 text-lg font-semibold">Add a PDF to start studying</h1>
            <p className="mt-1 text-sm text-slate-500">Upload a PDF in the Library to start studying.</p>
            <Link href="/" className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-500">
              <UploadCloud className="h-4 w-4" /> Open Library
            </Link>
          </div>
        </div>
      </div>
    );

  if (!hydrated || !study)
    return (
      <div className="grid h-screen place-items-center text-slate-400">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );

  if (session?.mode === "baseline" && !session.endedAt)
    return (
      <>
        <BaselineWorkspace />
        <SessionBar />
      </>
    );

  return (
    <div className="flex h-[100dvh] flex-col bg-canvas">
      <TopNav wide right={<AutonomySwitch />} />
      <nav className="flex shrink-0 gap-1 border-b border-slate-200/70 bg-surface/80 p-1.5 backdrop-blur lg:hidden" aria-label="Workspace panels">
        {(
          [
            ["chat", "Chat", MessageSquare],
            ["study", "Study", LayoutGrid],
            ["controls", "Controls", SlidersHorizontal],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            onClick={() => setPane(id)}
            className={cn("flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-sm transition", pane === id ? "bg-blue-50 font-medium text-blue-700" : "text-slate-500 hover:text-slate-800")}
          >
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </nav>
      <main className="grid min-h-0 flex-1 grid-cols-1 gap-4 p-3 sm:p-4 lg:grid-cols-[minmax(300px,1fr)_minmax(0,1.9fr)_minmax(320px,1.1fr)]">
        <div className={cn("min-h-0 animate-[var(--animate-fade-in)] lg:block", pane === "chat" ? "block" : "hidden")}>
          <ChatPanel autoFocus={params.get("focus") === "chat"} />
        </div>
        <div className={cn("min-h-0 animate-[var(--animate-fade-in)] lg:block", pane === "study" ? "block" : "hidden")}>
          <StudyCanvas />
        </div>
        <div className={cn("min-h-0 animate-[var(--animate-fade-in)] lg:block", pane === "controls" ? "block" : "hidden")}>
          <ControlsPanel />
        </div>
      </main>
      <SessionBar />
      <SourceViewer />
    </div>
  );
}

export default function WorkspacePage() {
  return (
    <Suspense fallback={null}>
      <Workspace />
    </Suspense>
  );
}
