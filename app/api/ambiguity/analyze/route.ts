import { NextResponse } from "next/server";
import { engine } from "@/lib/ambiguity/default";
import { llmDistribution } from "@/lib/ambiguity/llm";
import { resolveProvider } from "@/lib/ai/provider";
import type { AmbiguityContext } from "@/types/workspace";

/** The local model is "confident" when its top class has at least this probability; then no LLM call is made. */
const ESCALATE_BELOW = 0.9;

/**
 * PS 6 middleware. Rule features + trained classifier (always, on-device, free).
 * Uncertainty-triggered escalation: the fast-tier LLM is consulted only when the local model is unsure,
 * which keeps free-tier quota for the prompts that need it.
 * Gates: score < 0.30 → run · 0.30–0.64 → auto-resolve (reversible) · ≥ 0.65 → clarify with chips.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { prompt?: string; context?: AmbiguityContext; useLLM?: boolean } | null;
  if (!body?.prompt?.trim()) return NextResponse.json({ error: "prompt required" }, { status: 400 });
  const ctx = body.context ?? {};
  const { probs } = engine.probs(body.prompt, ctx);
  const confident = Math.max(...Object.values(probs)) >= ESCALATE_BELOW;
  const blend = body.useLLM === false || confident ? null : await llmDistribution(resolveProvider(req.headers), body.prompt, ctx);
  return NextResponse.json(engine.analyze(body.prompt, ctx, blend));
}
