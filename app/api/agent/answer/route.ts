import { NextResponse } from "next/server";
import { generateJSON, isLive, resolveProvider } from "@/lib/ai/provider";
import type { Evidence } from "@/lib/study/proposals";
import { DIMS, instructions, shapeOffline, type Dim, type Style } from "@/lib/style/model";

/** Request bodies are untrusted: keep only known style options. */
function cleanStyle(v: unknown): Style {
  const o = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  const out: Record<string, string> = {};
  for (const d of Object.keys(DIMS) as Dim[]) if ((DIMS[d] as readonly string[]).includes(o[d] as string)) out[d] = o[d] as string;
  return out as Style;
}

const SYSTEM = (doc: string | null, style: string) => `You are KNOWFLOW, a friendly, concise study tutor inside a PDF study app.
${doc ? `The student is studying "${doc}".` : ""}
- For questions about the material, answer from the EXCERPTS and cite the pages you used.
- For summaries / overviews, synthesize across all excerpts (they cover the whole document).
- If the excerpts don't contain the answer, say you couldn't find it in the PDF, then give a short general explanation clearly marked as general knowledge.
- For greetings or general chat, reply naturally in 1–2 sentences (no citations).
- Plain text only, no markdown headings. Use short paragraphs or "- " bullets. Max ~120 words.
${style ? `- THIS STUDENT'S PREFERRED STYLE (learned from their feedback — follow it, it overrides the length/format rules above unless they ask otherwise): ${style}
` : ""}Return JSON: {"answer": string, "pages": number[]}  (pages = only the excerpt pages you actually used)`;

const GREETING = /^(hi|hii+|hello|hey|yo|good (morning|afternoon|evening)|thanks|thank you|ok|okay|cool)\b[!. ]*$/i;

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as {
    question: string;
    evidence: Evidence[];
    history?: { role: string; text: string }[];
    docTitle?: string | null;
    style?: unknown;
  } | null;
  if (!body?.question) return NextResponse.json({ error: "question required" }, { status: 400 });
  const provider = resolveProvider(req.headers);
  const ev = body.evidence ?? [];
  const style = cleanStyle(body.style);

  if (isLive(provider)) {
    const history = (body.history ?? []).map((h) => `${h.role === "user" ? "Student" : "Tutor"}: ${h.text}`).join("\n");
    const r = await generateJSON<{ answer: string; pages: number[] }>(
      provider,
      "smart",
      SYSTEM(body.docTitle ?? null, instructions(style)),
      `${history ? `Conversation so far:\n${history}\n\n` : ""}EXCERPTS:\n${ev.map((e) => `[p.${e.page}] ${e.text}`).join("\n") || "(none)"}\n\nStudent: ${body.question}`,
    );
    if (r?.answer) {
      const valid = new Set(ev.map((e) => e.page));
      const pages = (r.pages ?? []).filter((p) => Number.isFinite(p) && valid.has(p));
      // Put inline "- item - item" bullets on their own lines.
      const raw = r.answer.trim();
      const text = /^[-•]\s/.test(raw) && !raw.includes("\n") ? raw.replace(/\s+[-•]\s+(?=[A-Z(])/g, "\n- ").replace(/^•\s+/, "- ") : raw;
      return NextResponse.json({ text, citations: [...new Set(pages)], engine: "llm" });
    }
  }

  // Offline fallback: friendly reply for small talk, otherwise the best-matching sentences from the PDF.
  if (GREETING.test(body.question.trim()))
    return NextResponse.json({ text: `Hi! Ask me anything about ${body.docTitle ?? "your PDF"} — or type /amb to turn on the ambiguity gate.`, citations: [], engine: "local" });
  const n = style.length === "detailed" ? 6 : style.length === "short" ? 2 : 3;
  const top = ev.slice(0, n).sort((a, b) => a.page - b.page);
  return NextResponse.json({
    text: top.length ? shapeOffline(top.map((e) => e.text), style) : "I couldn't find that in this PDF. Try asking about a concept from the map.",
    citations: [...new Set(top.map((e) => e.page))],
    engine: "local",
  });
}
