import { NextResponse } from "next/server";
import { generateJSON, isLive, resolveProvider } from "@/lib/ai/provider";
import { artifactBody, localPropose, type ProposeRequest } from "@/lib/study/proposals";
import type { Proposal, RiskLevel } from "@/types/workspace";

const SYSTEM = `You are NEXUS, a study agent that edits a shared study canvas WITH a human.
You never apply changes yourself — you return ONE structured proposal for the human to review.
Ground every claim in the provided evidence sentences and cite their page numbers.
Return JSON: {"title": string (≤60 chars), "after": string, "bullets"?: string[], "rationale": string (≤120 chars), "risk": "low"|"medium"|"high", "sourcePages": number[]}.
Risk: low = additive or cosmetic; medium = rewrites meaning; high = removes content or large rewrite.`;

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as ProposeRequest | null;
  if (!body?.instruction) return NextResponse.json({ error: "instruction required" }, { status: 400 });
  const provider = resolveProvider(req.headers);

  // Smart tier: LLM proposal for updates to an existing artifact.
  if (isLive(provider) && body.target && body.target.kind !== "recall") {
    const t = body.target;
    const r = await generateJSON<{ title: string; after: string; bullets?: string[]; rationale: string; risk: RiskLevel; sourcePages: number[] }>(
      provider,
      "smart",
      SYSTEM,
      `Instruction: ${body.instruction}\nTarget (${t.kind}): ${JSON.stringify({ text: artifactBody(t) })}\n${t.kind === "card" ? "Return the full new bullet list in `bullets`.\n" : ""}Evidence:\n${body.evidence.map((e) => `[p.${e.page}] ${e.text}`).join("\n")}${body.exclude?.length ? `\nDo NOT repeat these earlier drafts:\n${body.exclude.join("\n")}` : ""}`,
    );
    if (r?.after || r?.bullets?.length) {
      const bullets = t.kind === "card" ? (r.bullets?.length ? r.bullets : r.after.split(/\n+/).map((s) => s.replace(/^[•\-*]\s*/, "")).filter(Boolean)) : undefined;
      const proposal: Omit<Proposal, "touchesHumanEdit" | "prior"> = {
        id: `p_${Math.random().toString(36).slice(2, 9)}`,
        op: "update",
        targetKind: t.kind,
        targetId: t.id,
        title: r.title?.slice(0, 80) || "Refine",
        before: artifactBody(t),
        after: bullets ? bullets.map((b) => `• ${b}`).join("\n") : r.after,
        patch: t.kind === "node" ? { summary: r.after } : t.kind === "card" ? { bullets } : { problem: r.after },
        sourcePages: (r.sourcePages ?? []).filter((n) => Number.isFinite(n)).slice(0, 4),
        risk: (["low", "medium", "high"] as const).includes(r.risk) ? r.risk : "medium",
        rationale: r.rationale?.slice(0, 160) ?? "",
        status: "pending",
        createdAt: Date.now(),
        engine: "llm",
      };
      return NextResponse.json({ proposal });
    }
  }

  const proposal = localPropose(body);
  if (!proposal)
    return NextResponse.json({
      proposal: null,
      message: /translat/i.test(body.instruction) ? "Translation needs a live model — add a key in Settings." : "Not enough grounded evidence in the PDF for that change.",
    });
  return NextResponse.json({ proposal });
}
