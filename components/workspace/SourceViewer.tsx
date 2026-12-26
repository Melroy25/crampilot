"use client";
// Click any "PDF p. N" pill → the real PDF page opens with the source sentence highlighted.
// Uses the original file kept on this device; falls back to the page's extracted text if it isn't there.
import { useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { ChevronLeft, ChevronRight, FileText, Loader2, X } from "lucide-react";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";
import { loadFile } from "@/lib/persistence/local";
import { loadPdfjs } from "@/lib/pdf/clientParser";
import { locateItems, locateText } from "@/lib/pdf/locate";
import { checkClaims, indexPdf } from "@/lib/study/claims";
import { cn } from "@/lib/utils";

interface SourceRequest {
  page: number;
  quotes: string[]; // PDF sentences to highlight on that page
  note?: string; // shown above the quotes, e.g. "Closest sentence in the PDF"
}

export const useSource = create<{
  req: SourceRequest | null;
  open: (r: SourceRequest) => void;
  close: () => void;
}>((set) => ({
  req: null,
  open: (req) => set({ req }),
  close: () => set({ req: null }),
}));

/** Open the source of `text`: the page among `pages` where most of its sentences are found, with them highlighted. */
export function openSourceFor(pages: number[], text: string, note?: string) {
  if (!pages.length) return;
  const s = useWorkspaceStore.getState();
  const docPages = s.activeDocId ? (s.pages[s.activeDocId] ?? []) : [];
  const claims =
    docPages.length && text
      ? checkClaims(text, indexPdf(docPages)).filter(
          (c) => c.state !== "missing" && c.page && c.source,
        )
      : [];
  const count = (p: number) => claims.filter((c) => c.page === p).length;
  const page = [...pages].sort((a, b) => count(b) - count(a))[0];
  useSource
    .getState()
    .open({
      page,
      quotes: [
        ...new Set(claims.filter((c) => c.page === page).map((c) => c.source!)),
      ],
      note,
    });
}

type Box = { left: number; top: number; width: number; height: number };

export function SourceViewer() {
  const req = useSource((s) => s.req);
  const close = useSource((s) => s.close);
  const docId = useWorkspaceStore((s) => s.activeDocId);
  const doc = useWorkspaceStore((s) =>
    s.docs.find((d) => d.id === s.activeDocId),
  );
  const storedPages = useWorkspaceStore((s) =>
    s.activeDocId ? s.pages[s.activeDocId] : undefined,
  );

  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [mode, setMode] = useState<"loading" | "page" | "text">("loading");
  const [page, setPage] = useState(1);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [hasText, setHasText] = useState(true);
  const [rendering, setRendering] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const firstBox = useRef<HTMLDivElement>(null);

  // Open the file once per request.
  useEffect(() => {
    if (!req || !docId) return;
    setPage(req.page);
    let cancelled = false;
    let url: string | null = null;
    let loaded: PDFDocumentProxy | null = null;
    (async () => {
      setMode("loading");
      const blob = await loadFile(docId);
      if (cancelled) return;
      if (!blob) return setMode("text");
      try {
        const lib = await loadPdfjs();
        url = URL.createObjectURL(blob);
        loaded = await lib.getDocument({ url, isEvalSupported: false }).promise;
        if (cancelled) return void loaded.destroy();
        setPdf(loaded);
        setMode("page");
      } catch {
        if (!cancelled) setMode("text");
      }
    })();
    return () => {
      cancelled = true;
      setPdf(null);
      void loaded?.destroy();
      if (url) URL.revokeObjectURL(url);
    };
  }, [req, docId]);

  const quotes = useMemo(
    () => (req && page === req.page ? req.quotes : []),
    [req, page],
  );

  // Draw the page and work out the highlight boxes.
  useEffect(() => {
    if (mode !== "page" || !pdf || !canvasRef.current || !wrapRef.current)
      return;
    let cancelled = false;
    let task: { cancel: () => void; promise: Promise<unknown> } | null = null;
    (async () => {
      setRendering(true);
      const lib = await loadPdfjs();
      const p = await pdf.getPage(Math.min(Math.max(page, 1), pdf.numPages));
      const width = Math.min(wrapRef.current!.clientWidth, 900);
      const viewport = p.getViewport({
        scale: width / p.getViewport({ scale: 1 }).width,
      });
      const dpr = window.devicePixelRatio || 1;
      const canvas = canvasRef.current!;
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      const ctx = canvas.getContext("2d")!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // "print" intent doesn't wait for animation frames, so it also draws in a background tab.
      task = p.render({ canvasContext: ctx, viewport, intent: "print" });
      // Highlights don't depend on the drawing: work them out at the same time.
      const [content] = await Promise.all([p.getTextContent(), task.promise.catch(() => {})]);
      if (cancelled) return;
      const items = content.items.filter(
        (
          it,
        ): it is (typeof content.items)[number] & {
          str: string;
          transform: number[];
          width: number;
        } => "str" in it,
      );
      setHasText(items.some((it) => it.str.trim().length > 0));
      const next: Box[] = [];
      for (const q of quotes)
        for (const h of locateItems(
          items.map((it) => it.str),
          q,
        )) {
          const it = items[h.i];
          const tx = lib.Util.transform(viewport.transform, it.transform);
          const fontH = Math.hypot(tx[2], tx[3]);
          const w = it.width * viewport.scale;
          next.push({
            left: tx[4] + w * h.from - 2,
            top: tx[5] - fontH * 1.05,
            width: w * (h.to - h.from) + 4,
            height: fontH * 1.35,
          });
        }
      if (!cancelled) {
        setBoxes(next);
        setRendering(false);
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [mode, pdf, page, quotes]);

  useEffect(() => {
    if (boxes.length)
      firstBox.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [boxes]);

  useEffect(() => {
    if (!req) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [req, close]);

  if (!req) return null;
  const total = pdf?.numPages ?? doc?.pageCount ?? storedPages?.length ?? 1;
  const pageText = storedPages?.find((x) => x.page === page)?.text ?? "";
  const textView =
    mode === "text" || (mode === "page" && !rendering && !hasText);
  const found = mode === "page" && boxes.length > 0;

  return (
    <div
      className="fixed inset-0 z-[90] grid place-items-center bg-black/40 p-3 backdrop-blur-sm animate-[var(--animate-fade-in)] sm:p-6"
      onClick={close}
    >
      <div
        className="flex max-h-full w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-surface shadow-[var(--shadow-lift)] animate-[var(--animate-pop)]"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
          <FileText className="h-4 w-4 shrink-0 text-blue-600" />
          <p className="min-w-0 flex-1 truncate text-sm font-semibold">
            {doc?.name ?? "PDF"}
          </p>
          <div className="flex items-center gap-1 text-xs text-slate-500">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              aria-label="Previous page"
              className="rounded-full p-1.5 hover:bg-slate-100 disabled:opacity-30"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="tabular-nums">
              Page {page} of {total}
            </span>
            <button
              onClick={() => setPage((p) => Math.min(total, p + 1))}
              disabled={page >= total}
              aria-label="Next page"
              className="rounded-full p-1.5 hover:bg-slate-100 disabled:opacity-30"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <button
            onClick={close}
            aria-label="Close"
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {quotes.length > 0 && (
          <div className="border-b border-slate-100 bg-amber-50/60 px-4 py-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700">
              {req.note ?? "Source sentence"}
            </p>
            {quotes.map((q, i) => (
              <p
                key={i}
                className="mt-0.5 text-xs leading-relaxed text-slate-700"
              >
                “{q}”
              </p>
            ))}
            <p className="mt-1 text-[11px] text-slate-500">
              {mode === "loading" || rendering
                ? "Finding it on the page…"
                : found
                  ? "Highlighted in yellow on the page below."
                  : "Couldn't pinpoint it on the page image — see the page text below."}
            </p>
          </div>
        )}

        <div
          ref={wrapRef}
          className="scroll-thin min-h-0 flex-1 overflow-auto bg-slate-100 p-3"
        >
          {mode === "loading" && (
            <div className="grid h-64 place-items-center text-slate-400">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          )}
          <div
            className={cn(
              "relative mx-auto w-fit bg-white shadow-sm",
              mode !== "page" && "hidden",
            )}
          >
            <canvas ref={canvasRef} className="block" />
            {boxes.map((b, i) => (
              <div
                key={i}
                ref={i === 0 ? firstBox : undefined}
                className="pointer-events-none absolute rounded-sm bg-yellow-300/55 mix-blend-multiply ring-2 ring-yellow-400/70 animate-[var(--animate-fade-in)]"
                style={{
                  left: b.left,
                  top: b.top,
                  width: b.width,
                  height: b.height,
                }}
              />
            ))}
          </div>
          {textView && (
            <div className="mx-auto mt-3 max-w-3xl rounded-2xl bg-surface p-4 shadow-sm">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                {mode === "text"
                  ? "Page text (the original file isn't stored for this upload — Re-scan it in the Library to see the real page)"
                  : "Text read from this page"}
              </p>
              <PageText text={pageText} quotes={quotes} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Extracted page text with the quotes marked. */
function PageText({ text, quotes }: { text: string; quotes: string[] }) {
  if (!text)
    return (
      <p className="text-sm text-slate-500">No text was read from this page.</p>
    );
  const ranges = quotes
    .map((q) => locateText(text, q))
    .filter((r): r is [number, number] => !!r)
    .sort((a, b) => a[0] - b[0]);
  const parts: React.ReactNode[] = [];
  let at = 0;
  ranges.forEach(([s, e], i) => {
    if (s < at) return;
    parts.push(text.slice(at, s));
    parts.push(
      <mark key={i} className="rounded bg-yellow-200 px-0.5 text-slate-900">
        {text.slice(s, e)}
      </mark>,
    );
    at = e;
  });
  parts.push(text.slice(at));
  return (
    <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
      {parts}
    </p>
  );
}
