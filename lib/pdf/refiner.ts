// Background AI re-reading of hard pages (handwriting / weak scans).
// During upload, pages that Tesseract read poorly while the free vision quota was exhausted are stored as small
// JPEGs. This worker re-reads them one at a time at the pace the free tier allows, saves the improved text,
// and rebuilds the study canvas (human edits are always kept). It runs whenever the app is open.
"use client";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";
import { deleteImage, loadImage, loadPages, pendingImagePages, savePages } from "@/lib/persistence/local";
import { visionOcr, ocrToText } from "./ocr";
import { extractionReport } from "./clientParser";
import { keyPhrases } from "@/lib/study/text";
import { cleanPages } from "@/lib/study/clean";
import type { PdfDoc, PdfPage } from "@/types/workspace";

let running = false;
let timer: ReturnType<typeof setTimeout> | null = null;
const failures = new Map<string, number>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const REBUILD_EVERY = 5;

/** Start (or nudge) the background worker. Safe to call often. */
export function kickRefiner(delayMs = 0) {
  if (typeof window === "undefined" || timer || running) return;
  timer = setTimeout(() => {
    timer = null;
    void run();
  }, delayMs);
}

/** Resume any document that was paused (e.g. AI was unavailable last time). */
export function resumeRefiner() {
  const st = useWorkspaceStore.getState();
  for (const d of st.docs) if (d.refine?.paused && d.refine.done < d.refine.total) st.upsertDoc({ ...d, refine: { ...d.refine, paused: false } });
  kickRefiner(1500);
}

function finish(doc: PdfDoc, pages: PdfPage[]) {
  const st = useWorkspaceStore.getState();
  const cur = st.docs.find((d) => d.id === doc.id);
  if (!cur) return;
  st.upsertDoc({
    ...cur,
    refine: { total: cur.refine?.total ?? 0, done: cur.refine?.total ?? 0 },
    contentVersion: Date.now(),
    keyTerms: keyPhrases(cleanPages(pages).slice(0, 300), 6).map((k) => k.term),
    extraction: extractionReport(pages),
  });
  if (st.activeDocId === doc.id) st.regenerate({ quiet: true });
}

async function run() {
  if (running) return;
  running = true;
  try {
    // Only one browser tab works the queue (Web Locks); other tabs just show progress.
    if (typeof navigator !== "undefined" && navigator.locks) {
      await navigator.locks.request("kf-refiner", { ifAvailable: true }, async (lock) => {
        if (lock) await work();
      });
    } else {
      await work();
    }
  } finally {
    running = false;
  }
}

async function work() {
  {
    for (;;) {
      const st = useWorkspaceStore.getState();
      const doc = st.docs.find((d) => d.refine && d.refine.done < d.refine.total && !d.refine.paused && d.status === "indexed");
      if (!doc) break;

      const queue = await pendingImagePages(doc.id);
      if (!queue.length) {
        finish(doc, (await loadPages(doc.id)) ?? []);
        continue;
      }
      const pageNo = queue[0];
      const image = await loadImage(doc.id, pageNo);
      if (!image) {
        await deleteImage(doc.id, pageNo);
        continue;
      }

      const r = await visionOcr(image, pageNo, st.aiHeaders());
      if (r.status === "rate") {
        await sleep(25_000); // free-tier quota refills every minute
        continue;
      }
      if (r.status === "unavailable") {
        const d = useWorkspaceStore.getState().docs.find((x) => x.id === doc.id);
        if (d?.refine) useWorkspaceStore.getState().upsertDoc({ ...d, refine: { ...d.refine, paused: true } });
        break;
      }

      const key = `${doc.id}:${pageNo}`;
      if (r.status === "fail") {
        const n = (failures.get(key) ?? 0) + 1;
        failures.set(key, n);
        if (n < 3) {
          await sleep(4000);
          continue;
        }
      }

      // Save improved text (or give up on this page after 3 failures, keeping what we had).
      const pages = (await loadPages(doc.id)) ?? [];
      const cur = pages.find((p) => p.page === pageNo);
      let updated: PdfPage | null = null;
      if (r.status === "ok") {
        const text = ocrToText(r.result).trim();
        updated = {
          docId: doc.id,
          page: pageNo,
          text: text || cur?.text || "",
          source: "ocr",
          ocr: { engine: r.result.engine, headings: r.result.headings, tables: r.result.tables, equations: r.result.equations, confidence: cur?.ocr?.confidence, note: "AI re-read", pending: false },
        };
      } else if (cur?.ocr) {
        updated = { ...cur, ocr: { ...cur.ocr, pending: false, note: `${cur.ocr.note ?? ""} · AI re-read failed` } };
      }
      if (updated) await savePages(doc.id, [updated]);
      await deleteImage(doc.id, pageNo);
      failures.delete(key);

      const merged = updated ? pages.map((p) => (p.page === pageNo ? updated! : p)) : pages;
      const st2 = useWorkspaceStore.getState();
      st2.setPages(doc.id, merged);
      const d2 = st2.docs.find((x) => x.id === doc.id);
      if (!d2?.refine) continue;
      const done = Math.min(d2.refine.total, d2.refine.done + 1);
      if (done >= d2.refine.total) {
        finish(d2, merged);
        continue;
      }
      const rebuild = done % REBUILD_EVERY === 0;
      st2.upsertDoc({ ...d2, refine: { ...d2.refine, done }, contentVersion: rebuild ? Date.now() : d2.contentVersion });
      if (rebuild && st2.activeDocId === doc.id) st2.regenerate({ quiet: true });
    }
  }
}
