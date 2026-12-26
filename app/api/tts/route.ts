import { NextResponse } from "next/server";

export const maxDuration = 60;

/**
 * Text-to-speech for "read aloud" using Groq's free Orpheus voice model.
 * Returns audio/wav, or 501 so the browser falls back to its built-in voice.
 * Note: Groq requires accepting the model terms once at
 * https://console.groq.com/playground?model=canopylabs%2Forpheus-v1-english
 */
export async function POST(req: Request) {
  const key = process.env.GROQ_API_KEY;
  const body = (await req.json().catch(() => null)) as { text?: string } | null;
  const text = (body?.text ?? "").replace(/\s+/g, " ").trim().slice(0, 1200);
  if (!text) return NextResponse.json({ error: "text required" }, { status: 400 });
  if (!key) return NextResponse.json({ error: "no voice provider" }, { status: 501 });

  const res = await fetch("https://api.groq.com/openai/v1/audio/speech", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: process.env.GROQ_TTS_MODEL || "canopylabs/orpheus-v1-english",
      voice: process.env.GROQ_TTS_VOICE || "diana",
      input: text,
      response_format: "wav",
    }),
  }).catch(() => null);
  if (!res || !res.ok) {
    const detail = res ? (await res.text().catch(() => "")).slice(0, 200) : "network";
    return NextResponse.json({ error: "voice unavailable", detail }, { status: 501 });
  }
  return new NextResponse(res.body, { headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store" } });
}
