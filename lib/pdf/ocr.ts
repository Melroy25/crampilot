// OCR for scanned / handwritten PDF pages — pages are never silently skipped, mixed or hallucinated.
//  • "auto" (default): each page goes to a free vision LLM (Qwen 3.8 on Groq → Gemini fallback) AND in-browser
//    Tesseract. Vision text is kept only if it agrees with Tesseract and wasn't truncated (or Tesseract is weak,
//    e.g. handwriting). If vision is out of free quota and Tesseract is weak, the page image is queued and re-read
//    by the background refiner (lib/pdf/refiner.ts) as quota allows.
//  • "local": Tesseract only (offline, private).
"use client";
import type { PDFPageProxy } from "pdfjs-dist";

export type OcrEngine = "auto" | "local" | "off";

export interface OcrResult {
  text: string;
  headings: string[];
  tables: string[][][];
  equations: string[];
  engine: string;
  confidence?: number;
  agreement?: number;
  note?: string;
  /** Page image to re-read with AI later (Tesseract was weak and vision had no quota). */
  pendingImage?: Blob;
}

/** Tesseract confidence at or above this is trusted as-is (clean print). Below → handwriting / poor scan. */
export const GOOD_LOCAL_CONFIDENCE = 85;
/** Below this, Tesseract output is mostly noise and is kept out of study material until AI re-reads it. */
export const UNUSABLE_LOCAL_CONFIDENCE = 60;

/* ------------------------------ rendering ------------------------------ */

export async function renderPage(page: PDFPageProxy, maxWidth = 1800): Promise<HTMLCanvasElement> {
  const base = page.getViewport({ scale: 1 });
  const scale = Math.min(3, maxWidth / base.width);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // intent "print" renders without requestAnimationFrame, so OCR keeps going in background tabs.
  await page.render({ canvasContext: ctx, viewport, intent: "print" }).promise;
  return canvas;
}

/** Downscaled JPEG for vision (≈1k px wide keeps image tokens low on free tiers). */
const VISION_WIDTH = 1024;
async function visionJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  const w = Math.min(VISION_WIDTH, canvas.width);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = Math.round((canvas.height * w) / canvas.width);
  c.getContext("2d")!.drawImage(canvas, 0, 0, c.width, c.height);
  let q = 0.85;
  let blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/jpeg", q));
  while (blob.size > 2_500_000 && q > 0.4) blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/jpeg", (q -= 0.15)));
  c.width = c.height = 0;
  return blob;
}

const blobToBase64 = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).split(",")[1] ?? "");
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(b);
  });

/* ------------------------------ concurrency ------------------------------ */

function semaphore(n: number) {
  let active = 0;
  const queue: (() => void)[] = [];
  return async <T>(fn: () => Promise<T>): Promise<T> => {
    if (active >= n) await new Promise<void>((r) => queue.push(r));
    active++;
    try {
      return await fn();
    } finally {
      active--;
      queue.shift()?.();
    }
  };
}
const visionGate = semaphore(2);
const VISION_MIN_GAP_MS = 2200; // ≈27 requests/min max
let nextVisionAt = 0;
const visionSlot = <T,>(fn: () => Promise<T>) =>
  visionGate(async () => {
    const wait = nextVisionAt - Date.now();
    nextVisionAt = Math.max(Date.now(), nextVisionAt) + VISION_MIN_GAP_MS;
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    return fn();
  });
const localSlot = semaphore(3);

/* ------------------------------ vision OCR ------------------------------ */

let visionDisabledUntil = 0;
let visionCooldownUntil = 0;
const VISION_COOLDOWN_MS = 20_000;

export type VisionStatus = { status: "ok"; result: OcrResult & { truncated: boolean } } | { status: "rate" } | { status: "unavailable" } | { status: "fail" };

/** One vision OCR call for a page image. Never retries — callers decide (ingest → fall back; refiner → wait). */
export async function visionOcr(image: Blob, pageNo: number, headers: Record<string, string>, signal?: AbortSignal): Promise<VisionStatus> {
  if (Date.now() < visionDisabledUntil) return { status: "unavailable" };
  if (Date.now() < visionCooldownUntil) return { status: "rate" };
  const b64 = await blobToBase64(image);
  const res = await visionSlot(() =>
    fetch("/api/ocr", { method: "POST", signal, headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify({ image: b64, mime: "image/jpeg", page: pageNo }) }),
  ).catch(() => null);
  if (!res) return { status: "fail" };
  if (res.status === 429) {
    visionCooldownUntil = Date.now() + VISION_COOLDOWN_MS;
    return { status: "rate" };
  }
  if (res.status === 503) {
    visionDisabledUntil = Date.now() + 5 * 60_000;
    return { status: "unavailable" };
  }
  if (!res.ok) return { status: "fail" };
  const j = (await res.json().catch(() => null)) as (Partial<OcrResult> & { truncated?: boolean }) | null;
  if (!j || typeof j.text !== "string") return { status: "fail" };
  return {
    status: "ok",
    result: {
      text: j.text,
      headings: Array.isArray(j.headings) ? j.headings.filter((h) => typeof h === "string") : [],
      tables: Array.isArray(j.tables) ? j.tables : [],
      equations: Array.isArray(j.equations) ? j.equations.filter((e) => typeof e === "string") : [],
      engine: j.engine ?? "vision",
      truncated: Boolean(j.truncated),
    },
  };
}

/* ------------------------------ local OCR (tesseract.js) ------------------------------ */

type TScheduler = { addJob: (a: "recognize", img: HTMLCanvasElement) => Promise<{ data: { text: string; confidence: number } }> };
let schedulerPromise: Promise<TScheduler> | null = null;

async function scheduler(): Promise<TScheduler> {
  if (!schedulerPromise) {
    schedulerPromise = (async () => {
      const T = await import("tesseract.js");
      const s = T.createScheduler();
      const workers = Math.min(3, Math.max(1, Math.floor((navigator.hardwareConcurrency || 4) / 2)));
      for (let i = 0; i < workers; i++) s.addWorker(await T.createWorker("eng"));
      return s as unknown as TScheduler;
    })();
  }
  return schedulerPromise;
}

async function ocrLocal(canvas: HTMLCanvasElement): Promise<OcrResult> {
  const s = await scheduler();
  const { data } = await localSlot(() => s.addJob("recognize", canvas));
  const text = data.text.replace(/[ \t]+\n/g, "\n").trim();
  const headings = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 3 && l.length < 70 && !/[.,;]$/.test(l) && (/^[A-Z0-9][A-Z0-9 .:&-]+$/.test(l) || /^(\d+(\.\d+)*|chapter|unit|module)\b/i.test(l)));
  return { text, headings: headings.slice(0, 8), tables: [], equations: [], engine: "tesseract", confidence: Math.round(data.confidence) };
}

/* ------------------------------ verification ------------------------------ */

const words = (s: string) => s.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [];

/** Word-overlap F1 between vision and Tesseract text: skipped AND invented lines both lower it. */
export function agreement(vision: string, local: string) {
  const v = words(vision);
  const l = words(local);
  if (l.length < 8 || v.length < 8) return undefined;
  const vs = new Set(v);
  const ls = new Set(l);
  const recall = l.filter((w) => vs.has(w)).length / l.length;
  const precision = v.filter((w) => ls.has(w)).length / v.length;
  return Math.round(((2 * recall * precision) / Math.max(1e-9, recall + precision)) * 100) / 100;
}

export const MIN_AGREEMENT = 0.55;

/* ------------------------------ public ------------------------------ */

/** Fraction of "ink" pixels on a page — used to skip blank pages without spending AI quota. */
function inkRatio(canvas: HTMLCanvasElement) {
  const w = 120;
  const h = Math.max(1, Math.round((canvas.height * w) / canvas.width));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(canvas, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  let ink = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11 < 150) ink++;
  c.width = c.height = 0;
  return ink / (w * h);
}

export async function ocrPage(page: PDFPageProxy, pageNo: number, engine: OcrEngine, headers: Record<string, string>, signal?: AbortSignal): Promise<OcrResult | null> {
  if (engine === "off") return null;
  const canvas = await renderPage(page, 1800);
  try {
    if (inkRatio(canvas) < 0.002) return { text: "", headings: [], tables: [], equations: [], engine: "blank", note: "blank page" };
    if (engine === "local") return await ocrLocal(canvas);

    const image = await visionJpeg(canvas);
    const [v, local] = await Promise.all([visionOcr(image, pageNo, headers, signal), ocrLocal(canvas).catch(() => null)]);
    const vision = v.status === "ok" && v.result.text.trim() ? v.result : null;
    const weakLocal = !local || (local.confidence ?? 0) < GOOD_LOCAL_CONFIDENCE || words(local.text).length < 8;

    if (!vision) {
      // Vision out of quota / failed. Clean print → trust Tesseract. Weak → queue the page for AI re-reading.
      const note = v.status === "rate" ? "vision quota" : v.status === "unavailable" ? "vision unavailable" : "vision failed";
      if (!local) return v.status === "rate" || v.status === "fail" ? { text: "", headings: [], tables: [], equations: [], engine: "none", note, pendingImage: image } : null;
      return weakLocal && v.status !== "unavailable" ? { ...local, note: `${note} → queued for AI re-read`, pendingImage: image } : { ...local, note: `${note} → tesseract` };
    }
    if (!local || words(local.text).length < 8) return { ...vision, note: "vision (too little text to cross-check)" };
    const agree = agreement(vision.text, local.text);
    if (vision.truncated && !weakLocal) return { ...local, agreement: agree, note: "vision output truncated → tesseract" };
    if (agree !== undefined && agree < MIN_AGREEMENT && !weakLocal) return { ...local, agreement: agree, note: `vision disagreed (${Math.round(agree * 100)}%) → tesseract` };
    return { ...vision, confidence: local.confidence, agreement: agree, note: weakLocal ? "vision (handwriting / weak scan)" : "vision verified by tesseract" };
  } finally {
    canvas.width = canvas.height = 0;
  }
}

/** Flatten structured OCR JSON into searchable page text (tables + equations included). */
export function ocrToText(r: Pick<OcrResult, "text" | "tables" | "equations">) {
  const tables = r.tables.map((t) => (Array.isArray(t) ? t.map((row) => (Array.isArray(row) ? row.join(" | ") : String(row))).join("\n") : "")).join("\n\n");
  return [r.text, tables, r.equations.join("\n")].filter((s) => s.trim()).join("\n\n");
}
