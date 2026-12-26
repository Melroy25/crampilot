import "server-only";
import type { AmbiguityClass, AmbiguityContext } from "@/types/workspace";
import { generateJSON, isLive, type ResolvedProvider } from "@/lib/ai/provider";

const SYSTEM = `You are an ambiguity classifier sitting between a student and a study agent.
Classify the user's prompt into exactly one class:
- NONE: intent, target and terms are recoverable from the prompt plus the given UI context.
- REFERENTIAL: an anaphor/deictic (this, it, that, the one above...) whose referent is not in the prompt.
- LEXICAL_POLYSEMY: a term with several domain senses and no disambiguating cue in the prompt.
- SCOPE_UNDERSPECIFIED: an action whose target/extent/format is unspecified.
- EDIT_CONFLICT: an edit that would overwrite human-authored content, or contradictory constraints.
Precedence: EDIT_CONFLICT > REFERENTIAL > LEXICAL_POLYSEMY > SCOPE_UNDERSPECIFIED.
Return JSON: {"cls": "<CLASS>", "confidence": <0..1>}`;

const CLASSES: AmbiguityClass[] = ["NONE", "REFERENTIAL", "LEXICAL_POLYSEMY", "SCOPE_UNDERSPECIFIED", "EDIT_CONFLICT"];

/** Fast-tier LLM opinion as a probability distribution, or null when no live provider/failed. */
export async function llmDistribution(p: ResolvedProvider, prompt: string, ctx: AmbiguityContext) {
  if (!isLive(p)) return null;
  const r = await generateJSON<{ cls: AmbiguityClass; confidence: number }>(
    p,
    "fast",
    SYSTEM,
    `Context: ${JSON.stringify({ selected: ctx.selected ?? null, recentTopic: ctx.recentTopic ?? null, domain: ctx.domain ?? null })}\nPrompt: ${prompt}`,
  );
  if (!r || !CLASSES.includes(r.cls)) return null;
  const c = Math.min(1, Math.max(0.2, Number(r.confidence) || 0.7));
  return Object.fromEntries(CLASSES.map((k) => [k, k === r.cls ? c : (1 - c) / 4])) as Record<AmbiguityClass, number>;
}
