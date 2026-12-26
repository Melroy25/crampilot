// Cleans page text before it becomes study material:
//  • drops OCR text that is mostly noise (weak Tesseract reads awaiting AI re-reading)
//  • removes running headers / footers / notebook templates that repeat on many pages
//    (e.g. "Quick Work  Page No.: 12  Date: 06/05/2026  M T W T F S S")
// Pure and memoized per pages array.
import type { PdfPage } from "../../types/workspace.ts";

const cache = new WeakMap<PdfPage[], PdfPage[]>();
const UNUSABLE_CONFIDENCE = 60;

const norm = (l: string) =>
  l
    .toLowerCase()
    .replace(/\d+/g, "#")
    .replace(/[^a-z#]+/g, ""); // ignore spacing/punctuation: "M T W T F S S" == "MTWTFSS"

export function isNoisyOcr(p: PdfPage) {
  if (!p.ocr) return false;
  const weakLocal = p.ocr.engine === "tesseract" && (p.ocr.confidence ?? 100) < UNUSABLE_CONFIDENCE;
  return weakLocal || (p.ocr.pending === true && (p.ocr.confidence ?? 0) < UNUSABLE_CONFIDENCE);
}

export function cleanPages(pages: PdfPage[]): PdfPage[] {
  const hit = cache.get(pages);
  if (hit) return hit;
  const usable = pages.map((p) => (isNoisyOcr(p) ? { ...p, text: "" } : p));
  const withText = usable.filter((p) => p.text.trim()).length;
  let out = usable;
  if (withText >= 4) {
    const counts = new Map<string, number>();
    for (const p of usable) {
      const seen = new Set<string>();
      for (const line of p.text.split("\n")) {
        const k = norm(line);
        if (k.length >= 6 && k.length <= 90 && !seen.has(k)) {
          seen.add(k);
          counts.set(k, (counts.get(k) ?? 0) + 1);
        }
      }
    }
    const threshold = Math.max(3, Math.ceil(withText * 0.4));
    const boiler = new Set([...counts].filter(([, c]) => c >= threshold).map(([k]) => k));
    if (boiler.size) out = usable.map((p) => ({ ...p, text: p.text.split("\n").filter((l) => !boiler.has(norm(l))).join("\n") }));
  }
  cache.set(pages, out);
  return out;
}
