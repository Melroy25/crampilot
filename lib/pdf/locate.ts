// Finds where a quoted sentence sits on a PDF page, so the source viewer can highlight it.
// Pure TS. Works on pdf.js text items (page view) or on the page's extracted text (text view).

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[‐-―−]/g, "-")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const words = (s: string) => norm(s).split(" ").filter(Boolean);

/** [start, end) in a normalised string, or null. Exact first, then by the quote's first and last words. */
function findRange(full: string, quote: string): [number, number] | null {
  const q = norm(quote);
  if (q.length < 8) return null;
  const at = full.indexOf(q);
  if (at >= 0) return [at, at + q.length];
  const w = q.split(" ");
  for (const n of [6, 4]) {
    if (w.length < n * 2) continue;
    const head = w.slice(0, n).join(" ");
    const tail = w.slice(-n).join(" ");
    const s = full.indexOf(head);
    const e = s >= 0 ? full.indexOf(tail, s + head.length) : -1;
    if (s >= 0 && e > s && e + tail.length - s < q.length * 1.6)
      return [s, e + tail.length];
  }
  return null;
}

/** A text item to highlight, and which part of it (0–1 of its width). */
export interface Hit {
  i: number;
  from: number;
  to: number;
}

/** The text items (and parts of them) to highlight for `quote`. */
export function locateItems(items: string[], quote: string): Hit[] {
  let full = "";
  const spans: { i: number; start: number; end: number }[] = [];
  items.forEach((str, i) => {
    const n = norm(str);
    if (!n) return;
    spans.push({ i, start: full.length, end: full.length + n.length });
    full += `${n} `;
  });
  const r = findRange(full, quote);
  if (r)
    return spans
      .filter((s) => s.end > r[0] && s.start < r[1])
      .map((s) => {
        const len = Math.max(1, s.end - s.start);
        return {
          i: s.i,
          from: Math.max(0, (r[0] - s.start) / len),
          to: Math.min(1, (r[1] - s.start) / len),
        };
      });
  // Loose match: the longest run of neighbouring items whose words are mostly in the quote.
  const qw = new Set(words(quote).filter((w) => w.length > 2));
  let best: number[] = [];
  let run: number[] = [];
  items.forEach((str, i) => {
    const iw = words(str).filter((w) => w.length > 2);
    const hit =
      iw.length >= 2 && iw.filter((w) => qw.has(w)).length / iw.length >= 0.7;
    if (hit) run.push(i);
    else if (iw.length) run = [];
    if (run.length > best.length) best = [...run];
  });
  const covered = best
    .flatMap((i) => words(items[i]))
    .filter((w) => qw.has(w)).length;
  return covered >= Math.min(6, qw.size * 0.5)
    ? best.map((i) => ({ i, from: 0, to: 1 }))
    : [];
}

/** Character range of `quote` inside plain `text` (for the text view), or null. */
export function locateText(
  text: string,
  quote: string,
): [number, number] | null {
  // Map each kept character of the normalised text back to its position in `text`.
  const map: number[] = [];
  let full = "";
  let space = true;
  for (let i = 0; i < text.length; i++) {
    const c = text[i].toLowerCase().replace(/[‐-―−]/, "-");
    if (/[a-z0-9]/.test(c)) {
      full += c;
      map.push(i);
      space = false;
    } else if (!space) {
      full += " ";
      map.push(i);
      space = true;
    }
  }
  const r = findRange(full, quote);
  if (!r) return null;
  return [
    map[r[0]],
    (map[Math.min(r[1], map.length) - 1] ?? text.length - 1) + 1,
  ];
}
