"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, AtSign, Check, CheckCircle2, Download, FileText, Folder as FolderIcon, FolderPlus, Loader2, MoreHorizontal, Pencil, RotateCcw, Search, Trash2, UploadCloud, X } from "lucide-react";
import { TopNav } from "@/components/TopNav";
import { Button, Card, Empty, Pill, Meter } from "@/components/ui/primitives";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";
import { parsePdf, ocrSummary, extractionReport } from "@/lib/pdf/clientParser";
import { kickRefiner } from "@/lib/pdf/refiner";
import { savePages, saveImage, saveFile, deletePages, estimateUsage } from "@/lib/persistence/local";
import { keyPhrases } from "@/lib/study/text";
import { cleanPages } from "@/lib/study/clean";
import type { PdfDoc } from "@/types/workspace";
import { cn, formatBytes, timeAgo, uid } from "@/lib/utils";

interface Job {
  docId: string;
  name: string;
  size: number;
  done: number;
  total: number;
  ctrl: AbortController;
}

export function LibraryView() {
  const router = useRouter();
  const { docs, folders, upsertDoc, removeDocById, addFolder, renameFolder, removeFolder, setPages, tagDoc, openDoc } = useWorkspaceStore();
  const ocrMode = useWorkspaceStore((s) => s.ocrMode);
  const [folder, setFolder] = useState<string | "all">("all");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"recent" | "name" | "size">("recent");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [drag, setDrag] = useState(false);
  const [usage, setUsage] = useState(0);
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [editingFolder, setEditingFolder] = useState<{ id: string; name: string } | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [rescanId, setRescanId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const rescanRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void estimateUsage().then(setUsage);
  }, [docs.length, jobs.length]);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [menu]);

  const visible = useMemo(() => {
    let list = docs.filter((d) => folder === "all" || d.folderId === folder);
    if (q.trim()) {
      const t = q.toLowerCase();
      list = list.filter((d) => d.name.toLowerCase().includes(t) || d.keyTerms.some((k) => k.includes(t)));
    }
    return [...list].sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name) : sort === "size" ? b.sizeBytes - a.sizeBytes : b.addedAt - a.addedAt));
  }, [docs, folder, q, sort]);

  async function ingest(files: FileList | File[], replaceId?: string) {
    for (const file of Array.from(files)) {
      if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") continue;
      const prev = replaceId ? useWorkspaceStore.getState().docs.find((d) => d.id === replaceId) : undefined;
      const docId = prev?.id ?? uid("doc");
      if (prev) await deletePages(docId).catch(() => {});
      const ctrl = new AbortController();
      const base: PdfDoc = {
        id: docId,
        name: file.name,
        sizeBytes: file.size,
        pageCount: 0,
        indexedPages: 0,
        folderId: prev?.folderId ?? (folder === "all" ? null : folder),
        addedAt: prev?.addedAt ?? Date.now(),
        status: "indexing",
        keyTerms: [],
      };
      upsertDoc(base);
      setJobs((j) => [...j, { docId, name: file.name, size: file.size, done: 0, total: 0, ctrl }]);
      let pendingCount = 0;
      try {
        const { pageCount, pages } = await parsePdf(file, {
          docId,
          batchSize: file.size > 50 * 1024 * 1024 ? 6 : 10,
          ocr: useWorkspaceStore.getState().ocrMode,
          aiHeaders: useWorkspaceStore.getState().aiHeaders(),
          signal: ctrl.signal,
          onBatch: (batch) => savePages(docId, batch),
          onPending: async (page, image) => {
            pendingCount++;
            await saveImage(docId, page, image);
          },
          onProgress: ({ done, total }) => {
            setJobs((j) => j.map((x) => (x.docId === docId ? { ...x, done, total } : x)));
            const cur = useWorkspaceStore.getState().docs.find((d) => d.id === docId);
            if (cur && (done % 30 === 0 || done === total)) upsertDoc({ ...cur, pageCount: total, indexedPages: done });
          },
        });
        setPages(docId, pages);
        // Keep the original file on this device so a source page can be shown later (storage full → text view only).
        void saveFile(docId, file).catch(() => {});
        const textChars = pages.reduce((a, p) => a + p.text.length, 0);
        const ok = textChars > 50 || pendingCount > 0;
        upsertDoc({
          ...base,
          pageCount,
          indexedPages: pageCount,
          status: ok ? "indexed" : "error",
          error: ok ? undefined : "No readable text",
          keyTerms: keyPhrases(cleanPages(pages).slice(0, 300), 6).map((k) => k.term),
          ocr: ocrSummary(pages),
          extraction: extractionReport(pages),
          refine: pendingCount ? { total: pendingCount, done: 0 } : undefined,
          contentVersion: Date.now(),
        });
        if (pendingCount) kickRefiner(500);
      } catch (e) {
        const aborted = (e as Error).name === "AbortError";
        if (aborted) await removeDocById(docId);
        else upsertDoc({ ...base, status: "error", error: "Couldn't open this PDF" });
      } finally {
        setJobs((j) => j.filter((x) => x.docId !== docId));
      }
    }
  }

  const openCanvas = async (id: string) => {
    await openDoc(id);
    router.push("/workspace");
  };
  const askInChat = async (id: string) => {
    await openDoc(id);
    tagDoc(id);
    router.push("/workspace?focus=chat");
  };
  const exportText = async (d: PdfDoc) => {
    const pages = await useWorkspaceStore.getState().ensurePages(d.id);
    const data = {
      document: d.name,
      pages: pages.map((p) => ({ page: p.page, source: p.source ?? "text", text: p.text, headings: p.ocr?.headings ?? [], tables: p.ocr?.tables ?? [], read: p.ocr?.note })),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${d.name.replace(/\.pdf$/i, "")}.text.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const rescan = (id: string) => {
    setRescanId(id);
    rescanRef.current?.click();
  };

  const countIn = (fid: string) => docs.filter((d) => d.folderId === fid).length;

  return (
    <div className="min-h-screen">
      <TopNav />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <header className="reveal">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Library</h1>
          <p className="mt-1 text-sm text-slate-500">Your PDFs are read in this browser and stay on this device.</p>
        </header>
        <div
          style={{ "--d": 1 } as React.CSSProperties}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            void ingest(e.dataTransfer.files);
          }}
          onClick={() => inputRef.current?.click()}
          className={cn(
            "reveal cursor-pointer rounded-3xl border-2 border-dashed bg-surface/60 px-4 py-8 text-center transition-all sm:px-6 sm:py-10",
            drag ? "border-blue-400 bg-blue-50/60 ring-8 ring-blue-500/5" : "border-slate-200 hover:border-blue-300 hover:bg-surface",
          )}
        >
          <input ref={inputRef} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => e.target.files && void ingest(e.target.files)} />
          <input
            ref={rescanRef}
            type="file"
            accept="application/pdf,.pdf"
            hidden
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => {
              if (e.target.files && rescanId) void ingest(e.target.files, rescanId);
              e.target.value = "";
              setRescanId(null);
            }}
          />
          <UploadCloud className="mx-auto h-9 w-9 text-slate-400" />
          <p className="mt-3 text-lg font-semibold">Drop your PDFs here</p>
          <p className="mt-1 text-sm text-slate-500">Textbooks, papers, scanned or handwritten notes — even 200+ MB</p>

          {jobs.length > 0 && (
            <div className="mx-auto mt-6 max-w-xl space-y-2" onClick={(e) => e.stopPropagation()}>
              {jobs.map((j) => (
                <div key={j.docId} className="rounded-2xl border border-slate-200 bg-surface p-4 text-left shadow-sm">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="truncate font-medium">{j.name}</span>
                    <button onClick={() => j.ctrl.abort()} className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Cancel" title="Cancel">
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="mt-2">
                    <Meter value={j.total ? j.done / j.total : 0.02} tone="blue" />
                  </div>
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    {j.total ? `Reading page ${j.done} of ${j.total}` : "Opening…"}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
          <Card className="h-fit space-y-4 p-3 lg:p-4">
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Folders</span>
                <Button size="sm" variant="ghost" onClick={() => { setEditingFolder(null); setNewFolder(""); }}>
                  <FolderPlus className="h-3.5 w-3.5" /> New
                </Button>
              </div>
              {newFolder !== null && (
                <form
                  className="mb-2 flex items-center gap-1"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (newFolder.trim()) addFolder(newFolder.trim());
                    setNewFolder(null);
                  }}
                >
                  <input
                    autoFocus
                    value={newFolder}
                    onChange={(e) => setNewFolder(e.target.value)}
                    onKeyDown={(e) => e.key === "Escape" && setNewFolder(null)}
                    onBlur={() => setNewFolder(null)}
                    placeholder="Folder name"
                    className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 bg-surface px-2 text-sm outline-none focus:border-blue-400"
                  />
                  <button
                    type="submit"
                    onMouseDown={(e) => e.preventDefault()}
                    aria-label="Create folder"
                    title="Create folder"
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue-600 text-white hover:bg-blue-500"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setNewFolder(null)}
                    aria-label="Cancel"
                    title="Cancel"
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </form>
              )}
              {/* Phones: one scrollable row of folders; laptops: the usual list. */}
              <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:mx-0 lg:block lg:space-y-0.5 lg:overflow-visible lg:px-0 lg:pb-0">
                <button
                  onClick={() => setFolder("all")}
                  className={cn("flex shrink-0 items-center justify-between gap-3 whitespace-nowrap rounded-xl px-2.5 py-2 text-sm transition lg:w-full", folder === "all" ? "bg-blue-50 font-medium text-blue-700" : "text-slate-600 hover:bg-slate-50")}
                >
                  <span className="flex items-center gap-2">
                    <FolderIcon className="h-4 w-4" /> All Documents
                  </span>
                  <span className="text-xs text-slate-400">{docs.length}</span>
                </button>
                {folders.map((f) =>
                  editingFolder?.id === f.id ? (
                    <form
                      key={f.id}
                      className="flex shrink-0 items-center gap-1 py-0.5 lg:w-full"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (editingFolder.name.trim()) renameFolder(f.id, editingFolder.name.trim());
                        setEditingFolder(null);
                      }}
                    >
                      <input
                        autoFocus
                        value={editingFolder.name}
                        onChange={(e) => setEditingFolder({ ...editingFolder, name: e.target.value })}
                        onKeyDown={(e) => e.key === "Escape" && setEditingFolder(null)}
                        onBlur={() => setEditingFolder(null)}
                        aria-label="Edit folder name"
                        className="h-8 min-w-0 flex-1 rounded-lg border border-blue-400 bg-surface px-2 text-sm outline-none"
                      />
                      <button
                        type="submit"
                        onMouseDown={(e) => e.preventDefault()}
                        aria-label="Save folder name"
                        title="Save"
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-blue-600 text-white hover:bg-blue-500"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => setEditingFolder(null)}
                        aria-label="Cancel rename"
                        title="Cancel"
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  ) : (
                    <div
                      key={f.id}
                      className={cn("group flex shrink-0 items-center gap-1 rounded-xl pr-1 transition lg:w-full", folder === f.id ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-slate-50")}
                    >
                      <button
                        onClick={() => setFolder(f.id)}
                        className={cn("flex min-w-0 flex-1 items-center justify-between gap-2 whitespace-nowrap px-2.5 py-2 text-left text-sm", folder === f.id && "font-medium")}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <FolderIcon className="h-4 w-4 shrink-0" />
                          <span className="truncate">{f.name}</span>
                        </span>
                        <span className="text-xs text-slate-400">{countIn(f.id)}</span>
                      </button>
                      <button
                        onClick={() => {
                          setNewFolder(null);
                          setEditingFolder({ id: f.id, name: f.name });
                        }}
                        aria-label={`Rename ${f.name}`}
                        title="Rename folder"
                        className="rounded-lg p-1 text-slate-400 opacity-70 transition hover:bg-slate-200/60 hover:text-slate-700 group-hover:opacity-100"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => {
                          removeFolder(f.id);
                          if (folder === f.id) setFolder("all");
                        }}
                        aria-label={`Delete ${f.name}`}
                        title="Delete folder"
                        className="rounded-lg p-1 text-slate-400 opacity-70 transition hover:bg-rose-100/70 hover:text-rose-600 group-hover:opacity-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ),
                )}
              </div>
            </div>
            <p className="hidden border-t border-slate-100 pt-3 text-xs text-slate-500 lg:block">
              {formatBytes(usage)} on this device
            </p>
          </Card>

          <div>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">
                Your PDFs <span className="text-slate-400">({visible.length})</span>
              </h2>
              <div className="flex w-full items-center gap-2 sm:w-auto">
                <label className="relative flex-1 sm:flex-none">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" className="h-9 w-full rounded-xl border sm:w-52 border-slate-200 bg-surface pl-9 pr-3 text-sm outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-500/10" />
                </label>
                <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="h-9 rounded-xl border border-slate-200 bg-surface px-3 text-sm outline-none">
                  <option value="recent">Recent</option>
                  <option value="name">Name</option>
                  <option value="size">Size</option>
                </select>
              </div>
            </div>

            {visible.length === 0 ? (
              <Card>
                <Empty icon={<FileText className="h-5 w-5" />} title="No PDFs here yet" hint="Drop a PDF above to start." />
              </Card>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {visible.map((d) => {
                  const improving = d.refine && d.refine.done < d.refine.total;
                  return (
                    <Card key={d.id} className="relative flex flex-col p-5 transition hover:shadow-[var(--shadow-lift)]">
                      <div className="flex items-start justify-between">
                        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-slate-50 text-slate-500">
                          <FileText className="h-6 w-6" />
                        </span>
                        {!d.isSample && (
                          <div className="relative">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setMenu(menu === d.id ? null : d.id);
                              }}
                              className="rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                              aria-label="More options"
                              title="More"
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </button>
                            {menu === d.id && (
                              <div className="absolute right-0 top-9 z-20 w-40 rounded-2xl border border-slate-200 bg-surface p-1 text-sm shadow-[var(--shadow-lift)]" onClick={(e) => e.stopPropagation()}>
                                {d.status === "indexed" && (
                                  <button onClick={() => { setMenu(null); void exportText(d); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left hover:bg-slate-50">
                                    <Download className="h-4 w-4 text-slate-500" /> Export text
                                  </button>
                                )}
                                <button onClick={() => { setMenu(null); rescan(d.id); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left hover:bg-slate-50">
                                  <RotateCcw className="h-4 w-4 text-slate-500" /> Re-scan
                                </button>
                                <button onClick={() => { setMenu(null); void removeDocById(d.id); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-rose-600 hover:bg-rose-50">
                                  <Trash2 className="h-4 w-4" /> Delete
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                      <h3 className="mt-3 truncate font-semibold" title={d.name}>
                        {d.name}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {d.pageCount || "…"} {d.pageCount === 1 ? "page" : "pages"} · {formatBytes(d.sizeBytes)} · {timeAgo(d.addedAt)}
                      </p>
                      <div className="mb-4 mt-3 flex flex-wrap gap-1.5">
                        {d.status === "indexing" && <Pill tone="blue" icon={<Loader2 className="h-3 w-3 animate-spin" />}>Reading…</Pill>}
                        {d.status === "indexed" && !improving && <Pill tone="emerald" icon={<CheckCircle2 className="h-3 w-3" />}>{d.isSample ? "Sample" : "Ready"}</Pill>}
                        {d.status === "indexed" && improving && (
                          <Pill tone="violet" icon={d.refine?.paused ? <AlertCircle className="h-3 w-3" /> : <Loader2 className="h-3 w-3 animate-spin" />}>
                            {d.refine?.paused ? "Ready · AI needed for some pages" : `Improving text ${d.refine!.done}/${d.refine!.total}`}
                          </Pill>
                        )}
                        {d.status === "error" && <Pill tone="rose" icon={<AlertCircle className="h-3 w-3" />}>{d.error ?? "Couldn't read"}</Pill>}
                        {d.keyTerms.slice(0, 2).map((k) => (
                          <Pill key={k}>{k}</Pill>
                        ))}
                      </div>
                      <div className="mt-auto flex gap-2 border-t border-slate-100 pt-4">
                        {d.status === "error" ? (
                          <Button className="flex-1" size="sm" variant="purple" onClick={() => rescan(d.id)}>
                            <RotateCcw className="h-3.5 w-3.5" /> Re-scan
                          </Button>
                        ) : (
                          <>
                            <Button className="flex-1" size="sm" disabled={d.status !== "indexed"} onClick={() => void askInChat(d.id)}>
                              <AtSign className="h-3.5 w-3.5" /> Ask in Chat
                            </Button>
                            <Button className="flex-1" size="sm" variant="primary" disabled={d.status !== "indexed"} onClick={() => void openCanvas(d.id)}>
                              Study
                            </Button>
                          </>
                        )}
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
            {ocrMode === "local" && <p className="mt-4 text-center text-xs text-slate-400">Private mode is on: scanned pages are read on this device only.</p>}
          </div>
        </div>
      </main>
    </div>
  );
}
