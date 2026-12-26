// Client-side PDF ingestion with pdfjs-dist. Raw bytes never leave the browser.
// Guarantees: every page is processed exactly once, stored under its own page number (no cross-page mixing),
// and labelled text-layer / ocr / empty — nothing is skipped silently.
"use client";
import type { PdfDoc, PdfPage } from "@/types/workspace";
import { ocrPage, ocrToText, type OcrEngine } from "./ocr";

export interface ParseProgress {
  done: number;
  total: number;
  ocrDone: number;
  ocrTotal: number;
  engine?: string;
}

export interface ParseOptions {
  docId: string;
  batchSize?: number;
  ocr?: OcrEngine;
  aiHeaders?: Record<string, string>;
  onProgress?: (p: ParseProgress) => void;
  onBatch?: (pages: PdfPage[]) => Promise<void> | void;
  /** A page that needs AI re-reading later (handwriting / weak scan while vision was out of quota). */
  onPending?: (page: number, image: Blob) => Promise<void> | void;
  signal?: AbortSignal;
}

/** Pages with less text than this are image-only. */
const MIN_TEXT_CHARS = 40;
/** Pages that draw an image and carry less text than this are treated as scans with a stray text layer
 *  (e.g. "Scanned with CamScanner" watermarks or page-number footers). */
const IMAGE_PAGE_TEXT_CHARS = 400;

let pdfjsPromise: Promise<typeof import("pdfjs-dist")> | null = null;
async function pdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist").then((m) => {
      m.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      return m;
    });
  }
  return pdfjsPromise;
}
/** Shared pdf.js loader (also used by the source viewer). */
export const loadPdfjs = pdfjs;

export async function parsePdf(file: File, opts: ParseOptions): Promise<{ pageCount: number; pages: PdfPage[] }> {
  const lib = await pdfjs();
  const ocr = opts.ocr ?? "auto";
  const IMAGE_OPS = new Set([lib.OPS.paintImageXObject, lib.OPS.paintInlineImageXObject, lib.OPS.paintImageMaskXObject, lib.OPS.paintImageXObjectRepeat].filter((x) => typeof x === "number"));
  const url = URL.createObjectURL(file); // stream from disk; avoids a second 200 MB ArrayBuffer copy
  try {
    const doc = await lib.getDocument({ url, disableAutoFetch: true, disableStream: false, isEvalSupported: false }).promise;
    const total = doc.numPages;
    const byPage = new Map<number, PdfPage>();
    const prog: ParseProgress = { done: 0, total, ocrDone: 0, ocrTotal: 0 };
    opts.onProgress?.({ ...prog });
    const batchSize = opts.batchSize ?? 8;

    for (let start = 1; start <= total; start += batchSize) {
      if (opts.signal?.aborted) throw new DOMException("Aborted", "AbortError");
      const nums = Array.from({ length: Math.min(batchSize, total - start + 1) }, (_, i) => start + i);
      const batch = await Promise.all(
        nums.map(async (n): Promise<PdfPage> => {
          const page = await doc.getPage(n);
          try {
            const content = await page.getTextContent();
            const text = content.items
              .map((it) => ("str" in it ? it.str + (it.hasEOL ? "\n" : " ") : ""))
              .join("")
              .replace(/-\n(?=[a-z])/g, "")
              .replace(/[ \t]+/g, " ")
              .trim();
            const chars = text.replace(/\s/g, "").length;
            let needsOcr = chars < MIN_TEXT_CHARS;
            if (!needsOcr && chars < IMAGE_PAGE_TEXT_CHARS) {
              const ops = await page.getOperatorList();
              needsOcr = ops.fnArray.some((f) => IMAGE_OPS.has(f));
            }
            if (!needsOcr || ocr === "off") return { docId: opts.docId, page: n, text, source: chars ? "text" : "empty" };

            prog.ocrTotal++;
            opts.onProgress?.({ ...prog });
            const r = await ocrPage(page, n, ocr, opts.aiHeaders ?? {}, opts.signal).catch(() => null);
            prog.ocrDone++;
            prog.engine = r?.engine ?? prog.engine;
            opts.onProgress?.({ ...prog });
            const ocrText = r ? ocrToText(r) : "";
            const pending = Boolean(r?.pendingImage);
            if (r?.pendingImage) await opts.onPending?.(n, r.pendingImage);
            // Keep whichever is richer: OCR text, or the original text layer if OCR found less.
            const ocrChars = ocrText.replace(/\s/g, "").length;
            if (!r || (!pending && (ocrChars < chars || (chars === 0 && ocrChars < 10))))
              return { docId: opts.docId, page: n, text, source: chars ? "text" : "empty" };
            return {
              docId: opts.docId,
              page: n,
              text: ocrChars >= chars ? ocrText : text,
              source: "ocr",
              ocr: { engine: r.engine, headings: r.headings, tables: r.tables, equations: r.equations, confidence: r.confidence, agreement: r.agreement, note: r.note, pending },
            };
          } finally {
            page.cleanup();
          }
        }),
      );
      for (const p of batch) byPage.set(p.page, p);
      await opts.onBatch?.(batch);
      prog.done = Math.min(total, start + batch.length - 1);
      opts.onProgress?.({ ...prog });
      await new Promise((r) => setTimeout(r, 0));
    }
    await doc.destroy();
    // Integrity: exactly one entry per page, in order.
    const pages = Array.from({ length: total }, (_, i) => byPage.get(i + 1) ?? { docId: opts.docId, page: i + 1, text: "", source: "empty" as const });
    return { pageCount: total, pages };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Summarize OCR engines across pages for the library card. */
export function ocrSummary(pages: PdfPage[]): PdfDoc["ocr"] {
  const o = pages.filter((p) => p.ocr);
  if (!o.length) return undefined;
  const engines: Record<string, number> = {};
  for (const p of o) {
    const k = p.ocr!.engine.startsWith("tesseract") ? "tesseract" : p.ocr!.engine.split(":").pop()!.split("/").pop()!;
    engines[k] = (engines[k] ?? 0) + 1;
  }
  const conf = o.map((p) => p.ocr!.confidence).filter((c): c is number => typeof c === "number");
  return { pages: o.length, engines, avgConfidence: conf.length ? Math.round(conf.reduce((a, b) => a + b, 0) / conf.length) : undefined };
}

/** Per-document extraction report: nothing is skipped without being listed. */
export function extractionReport(pages: PdfPage[]): PdfDoc["extraction"] {
  const empty = pages.filter((p) => p.text.replace(/\s/g, "").length < 10);
  const agree = pages.map((p) => p.ocr?.agreement).filter((a): a is number => typeof a === "number");
  return {
    pages: pages.length,
    textLayer: pages.filter((p) => p.source === "text").length,
    ocr: pages.filter((p) => p.source === "ocr").length,
    empty: empty.length,
    emptyPages: empty.map((p) => p.page),
    avgAgreement: agree.length ? Math.round((agree.reduce((a, b) => a + b, 0) / agree.length) * 100) / 100 : undefined,
    fallbacks: pages.filter((p) => p.ocr?.note?.includes("disagreed") || p.ocr?.note?.includes("truncated")).length,
  };
}
