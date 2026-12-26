import { NextResponse } from "next/server";
import { isLive, resolveProvider, visionJSON } from "@/lib/ai/provider";

export const maxDuration = 60;

const SYSTEM = `You are a precise OCR engine for scanned textbook and lecture pages.
Transcribe ALL readable text exactly as written, in natural reading order (handle multi-column layouts).
Do not summarize, translate, correct or invent text. Skip page decorations only.
Return JSON:
{"text": string,            // full page text, paragraphs separated by blank lines
 "headings": string[],      // section/chapter headings on the page, in order
 "tables": string[][][],    // each table as rows of cells
 "equations": string[],     // formulas as plain text / LaTeX
 "language": string}`;

export interface OcrJson {
  text: string;
  headings?: string[];
  tables?: string[][][];
  equations?: string[];
  language?: string;
}

/** Vision OCR for one rendered page image (JPEG/PNG base64, < 4 MB). */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { image?: string; mime?: string; page?: number } | null;
  if (!body?.image) return NextResponse.json({ error: "image required" }, { status: 400 });
  const provider = resolveProvider(req.headers);
  if (!isLive(provider)) return NextResponse.json({ error: "no vision provider configured" }, { status: 503 });
  const r = await visionJSON<OcrJson>(provider, SYSTEM, `Transcribe page ${body.page ?? ""}.`, body.image, body.mime ?? "image/jpeg");
  if (!r.data?.text && r.rateLimited) return NextResponse.json({ error: "rate limited" }, { status: 429, headers: { "Retry-After": "8" } });
  if (!r.data) return NextResponse.json({ error: "vision OCR failed" }, { status: 502 });
  return NextResponse.json({ ...r.data, engine: r.servedBy, truncated: Boolean(r.truncated) });
}
