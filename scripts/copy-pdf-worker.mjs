// Copies the pdf.js worker into /public so the browser can load it without bundler tricks.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const candidates = [
  "node_modules/pdfjs-dist/build/pdf.worker.min.mjs",
  "node_modules/pdfjs-dist/build/pdf.worker.mjs",
];
mkdirSync(join(root, "public"), { recursive: true });
const src = candidates.map((c) => join(root, c)).find((p) => existsSync(p));
if (src) {
  copyFileSync(src, join(root, "public", "pdf.worker.min.mjs"));
  console.log("[pdf-worker] copied", src);
} else {
  console.warn("[pdf-worker] pdfjs-dist worker not found; skipping");
}
