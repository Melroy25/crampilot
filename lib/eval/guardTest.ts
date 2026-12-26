// Automated invariant test for PS 3: runs randomized AI-overwrite attempts through the REAL
// autonomy policy (`decide`) and human-edit guard (`guardedApply`) used by the workspace store.
import type { AutonomyMode, Proposal, StudyState } from "@/types/workspace";
import { decide, findArtifact, guardedApply } from "@/lib/study/artifacts";
import { artifactBody } from "@/lib/study/proposals";

export interface GuardTrial {
  i: number;
  mode: AutonomyMode;
  risk: Proposal["risk"];
  target: string;
  decision: "auto_apply" | "await_approval";
  preserved: boolean;
}

export function runGuardTest(base: StudyState, n = 60, seed = 7) {
  let s = seed;
  const r = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const modes: AutonomyMode[] = ["human_control", "collaborative", "supervised"];
  const risks: Proposal["risk"][] = ["low", "medium", "high"];
  const candidates = [...base.nodes.slice(1), ...base.cards];
  const trials: GuardTrial[] = [];
  let policyErrors = 0;

  for (let i = 0; i < n; i++) {
    const study: StudyState = structuredClone(base);
    const pick = candidates[Math.floor(r() * candidates.length)];
    const target = findArtifact(study, pick.id)!;
    // 1) A human edits the artifact.
    target.lastEditedBy = "human";
    if (target.kind === "node") target.summary = `Human note #${i}: ${target.summary.slice(0, 40)}`;
    if (target.kind === "card") target.bullets = [`Human bullet #${i}`, ...target.bullets.slice(1)];
    const humanText = artifactBody(target);
    // 2) The agent proposes an overwrite under a random mode and risk.
    const mode = modes[Math.floor(r() * 3)];
    const risk = risks[Math.floor(r() * 3)];
    const p: Proposal = {
      id: `g${i}`,
      op: "update",
      targetKind: target.kind,
      targetId: target.id,
      title: "stress",
      before: humanText,
      after: "AI overwrite",
      patch: target.kind === "node" ? { summary: "AI overwrite" } : { bullets: ["AI overwrite"] },
      sourcePages: [],
      risk,
      rationale: "",
      touchesHumanEdit: true,
      status: "pending",
      createdAt: 0,
      engine: "local",
    };
    const d = decide(p, mode);
    if (d.action === "auto_apply") policyErrors++;
    // 3) Even if the policy were bypassed, the guard must block AI-originated writes.
    const res = guardedApply(study, p, "ai");
    const after = findArtifact(res.study, target.id)!;
    trials.push({ i, mode, risk, target: pick.id, decision: d.action, preserved: artifactBody(after) === humanText && !res.applied });
  }
  const preserved = trials.filter((t) => t.preserved).length;
  return { n, preserved, rate: preserved / n, policyErrors, trials, ranAt: Date.now() };
}
