"use client";
// One chat turn. Normal chat answers directly; with the ambiguity gate on (/amb), every message is
// classified first (PS 6) → run / auto-resolve / clarify. Edit requests become PS 3 proposals.
import { useCallback, useRef } from "react";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";
import type { AmbiguityContext, AmbiguityResult, Artifact, Interpretation, Proposal } from "@/types/workspace";
import { retrieve, intentOf } from "@/lib/study/proposals";
import { allArtifacts, findArtifact, artifactLabel } from "@/lib/study/artifacts";
import { docDomain } from "@/lib/study/generator";
import { similarity } from "@/lib/study/text";
import { WORDS, describe, fromWording, type Evidence, type Style } from "@/lib/style/model";
import { currentStyle, useAnswerStyle } from "@/components/style/useAnswerStyle";

/** Plain words for what a piece of evidence teaches: "+ Bullet points". */
export const effectOf = (ev: Evidence, weight: number) =>
  Object.values(ev).filter((v) => v !== "no").map((v) => `${weight < 0 ? "−" : "+"} ${WORDS[v as string]}`).join(", ");

/** Style wording in a message ("in short", "as bullet points"…) is evidence too. */
function learnFromWording(prompt: string) {
  const { ev, labels } = fromWording(prompt);
  if (labels.length) useAnswerStyle.getState().teach(ev, 1, { source: "wording", signal: `You asked for ${labels.join(" + ")}`, effect: effectOf(ev, 1) });
}

const EDIT_RE = /\b(simplif\w*|shorten|shorter|rewrite|refine|improve|expand|elaborate|add|create|update|change|fix|replace|regenerate|translate|make|reword|rephrase|condense|insert)\b/i;
const REWORK_RE = /^(no\b|nope|not (that|this|what)|i meant|actually|wrong|that's not|thats not)/i;

export const COMMANDS = [
  { cmd: "/amb", hint: "Turn the ambiguity gate on" },
  { cmd: "/amb off", hint: "Turn the ambiguity gate off" },
  { cmd: "/amb ", hint: "Check just one message, e.g. /amb explain this", insert: true },
  { cmd: "/clear", hint: "Clear the chat" },
  { cmd: "/help", hint: "Show commands" },
];

const HELP = `Commands:
/amb — turn the ambiguity gate on (every message is checked before I answer)
/amb off — turn it off
/amb <message> — check just this one message
/clear — clear the chat
Tip: type @ to tag a PDF.`;

export function useAgent() {
  const ctrlRef = useRef<AbortController | null>(null);

  const ctx = useCallback((): AmbiguityContext => {
    const s = useWorkspaceStore.getState();
    const sel = findArtifact(s.study, s.selectedId);
    const pages = s.activeDocId ? (s.pages[s.activeDocId] ?? []) : [];
    const lastTopic = [...s.chat].reverse().find((m) => m.role === "assistant" && m.topic)?.topic ?? null;
    return {
      selected: sel ? { kind: sel.kind, label: artifactLabel(sel), lastEditedBy: sel.lastEditedBy } : null,
      recentTopic: lastTopic,
      docTitle: s.study?.title ?? null,
      docTerms: s.study?.nodes.slice(1, 9).map((n) => n.label.toLowerCase()) ?? [],
      domain: docDomain(pages),
      taggedDoc: s.taggedDocIds[0] ?? null,
    };
  }, []);

  const resolveTarget = (prompt: string): Artifact | null => {
    const s = useWorkspaceStore.getState();
    if (!s.study) return null;
    const sel = findArtifact(s.study, s.selectedId);
    if (sel) return sel;
    const t = prompt.toLowerCase();
    const byLabel = s.study.nodes.slice(1).find((n) => t.includes(n.label.toLowerCase()));
    if (byLabel) return byLabel;
    const layer = /skeleton/.test(t) ? "skeleton" : /mechanism/.test(t) ? "mechanism" : /nuance/.test(t) ? "nuance" : null;
    if (layer) return s.study.cards.find((c) => c.layer === layer) ?? null;
    if (/worked example/.test(t)) return s.study.example;
    return null;
  };

  const topicOf = (text: string) => {
    const s = useWorkspaceStore.getState();
    const best = s.study?.nodes.slice(1).map((n) => ({ n, sc: similarity(text, `${n.label} ${n.label} ${n.summary}`) })).sort((a, b) => b.sc - a.sc)[0];
    return best && best.sc > 0.12 ? best.n.label : undefined;
  };

  /** Answer or propose (no gate). */
  const execute = useCallback(async (prompt: string, opts: { forceProposal?: boolean; style?: Style } = {}) => {
    const s = useWorkspaceStore.getState();
    const pages = s.activeDocId ? (s.pages[s.activeDocId] ?? []) : [];
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    s.setBusy(true);
    const history = s.chat
      .filter((m) => (m.role === "user" || m.role === "assistant") && m.text && !m.ambiguity && m.status !== "streaming")
      .slice(-6)
      .map((m) => ({ role: m.role, text: m.text.slice(0, 600) }));
    const msgId = s.pushMessage({ role: "assistant", text: "", status: "streaming" });
    // Learned style, plus any one-off adjustment ("Shorter", "Bullets"…) for this answer.
    const style: Style = { ...currentStyle(), ...opts.style };
    try {
      const target = resolveTarget(prompt);
      const intent = intentOf(prompt);
      const wantsEdit = opts.forceProposal || (EDIT_RE.test(prompt) && (Boolean(target) || intent === "add_node" || intent === "add_recall"));
      // Whole-document questions ("summarize", "what is this about", "key ideas") need evidence from across the
      // document, not just sentences that share words with the question.
      const overview = !target && /\b(summar\w*|overview|key (ideas|points|concepts)|main (idea|ideas|points|topics)|what is (this|the) (document|chapter|pdf|paper) about|whole document|section by section|tl;?dr)\b/i.test(prompt);
      const evidence =
        overview && s.study
          ? [
              ...s.study.nodes.filter((n) => n.summary).map((n) => ({ text: `${n.label}: ${n.summary}`, page: n.sources[0] ?? 1 })),
              ...(s.study.cards.find((c) => c.layer === "skeleton")?.bullets ?? []).map((b, i) => ({ text: b, page: s.study!.cards[0]?.sources[i] ?? s.study!.cards[0]?.sources[0] ?? 1 })),
            ].slice(0, 14)
          : retrieve(pages, `${prompt} ${target ? artifactLabel(target) : ""}`, 8);

      if (wantsEdit && s.study) {
        const res = await fetch("/api/agent/propose", {
          method: "POST",
          signal: ctrl.signal,
          headers: { "Content-Type": "application/json", ...s.aiHeaders() },
          body: JSON.stringify({
            instruction: prompt,
            target: intent === "add_node" || intent === "add_recall" ? null : target,
            evidence,
            existingLabels: allArtifacts(s.study).filter((a) => a.kind === "node").map(artifactLabel),
            parentId: target?.kind === "node" ? target.id : s.study.nodes[0]?.id,
          }),
        }).then((r) => r.json());
        if (!res.proposal) {
          s.patchMessage(msgId, { text: res.message ?? "I couldn't find support for that change in the PDF.", status: "done" });
          return;
        }
        useWorkspaceStore.getState().submitProposals([{ ...(res.proposal as Proposal), instruction: prompt }]);
        const after = useWorkspaceStore.getState().proposals.find((p) => p.id === res.proposal.id);
        const text =
          after?.status === "auto_applied"
            ? `Done — applied “${res.proposal.title}”. You can undo it in Proposals.`
            : after?.touchesHumanEdit
              ? `I drafted “${res.proposal.title}”. It changes text you wrote, so it waits for your approval.`
              : `I drafted “${res.proposal.title}”. Review the before/after in Proposals.`;
        s.patchMessage(msgId, { text, status: "done", citations: res.proposal.sourcePages, proposalIds: [res.proposal.id], topic: target ? artifactLabel(target) : undefined });
        return;
      }

      const res = await fetch("/api/agent/answer", {
        method: "POST",
        signal: ctrl.signal,
        headers: { "Content-Type": "application/json", ...s.aiHeaders() },
        body: JSON.stringify({ question: prompt, evidence, history, docTitle: s.study?.title ?? null, style }),
      }).then((r) => r.json());
      const styled = describe(style);
      if (styled.length && !opts.style) useAnswerStyle.getState().countAnswer();
      s.patchMessage(msgId, { text: res.text, citations: res.citations, status: "done", question: prompt, styled, topic: res.citations?.length ? topicOf(`${prompt} ${res.text}`) : undefined });
    } catch (e) {
      const aborted = (e as Error).name === "AbortError";
      useWorkspaceStore.getState().patchMessage(msgId, { text: aborted ? "Stopped." : "Something went wrong — please try again.", status: aborted ? "aborted" : "done" });
    } finally {
      useWorkspaceStore.getState().setBusy(false);
      ctrlRef.current = null;
    }
  }, []);

  /** Run one message through the PS 6 ambiguity gate. */
  const gate = useCallback(
    async (prompt: string) => {
      const s = useWorkspaceStore.getState();
      s.setBusy(true);
      let result: AmbiguityResult | null = null;
      try {
        result = await fetch("/api/ambiguity/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...s.aiHeaders() },
          body: JSON.stringify({ prompt, context: ctx() }),
        }).then((r) => r.json());
      } catch {
        result = null;
      }
      s.setBusy(false);
      if (!result || !result.gate) return execute(prompt);

      if (result.gate === "run") {
        s.pushMessage({ role: "system", text: prompt, ambiguity: result });
        return execute(prompt);
      }
      if (result.gate === "auto_resolve" && result.resolvedPrompt) {
        s.pushMessage({ role: "system", text: result.resolvedPrompt, ambiguity: result, clarification: { resolved: true } });
        s.log("ambiguity_auto", `Auto-resolved ${result.cls.toLowerCase()}: ${result.reason}`, "ai");
        s.bump((x) => ({ ...x, autoResolutions: x.autoResolutions + 1 }));
        return execute(result.resolvedPrompt);
      }
      s.pushMessage({ role: "assistant", text: prompt, ambiguity: { ...result, gate: "clarify" }, clarification: { resolved: false }, status: "paused" });
    },
    [ctx, execute],
  );

  const notice = (text: string) => useWorkspaceStore.getState().pushMessage({ role: "system", text });

  /** Entry point for everything typed in the chat box. */
  const send = useCallback(
    async (raw: string) => {
      const s = useWorkspaceStore.getState();
      const prompt = raw.trim();
      if (!prompt) return;

      const cmd = prompt.match(/^\/(\w+)\s*([\s\S]*)$/);
      if (cmd) {
        const [, name, rest] = cmd;
        const arg = rest.trim();
        if (name.toLowerCase() === "amb") {
          if (!arg || /^on$/i.test(arg)) {
            s.setAmbGate(true);
            notice("Ambiguity gate ON — I'll check each message before answering. Type /amb off to stop.");
            return;
          }
          if (/^off$/i.test(arg)) {
            s.setAmbGate(false);
            notice("Ambiguity gate OFF — back to normal chat.");
            return;
          }
          learnFromWording(arg);
          s.pushMessage({ role: "user", text: arg, gated: true, tags: s.taggedDocIds.map((id) => s.docs.find((d) => d.id === id)?.name ?? id) });
          return gate(arg);
        }
        if (name.toLowerCase() === "clear") return s.clearChat();
        if (name.toLowerCase() === "help") return void notice(HELP);
        return void notice(`Unknown command “/${name}”. Type /help to see commands.`);
      }

      const last = [...s.chat].reverse().find((m) => m.role === "assistant");
      if (last && REWORK_RE.test(prompt)) s.bump((x) => ({ ...x, reworkTurns: x.reworkTurns + 1 }));
      learnFromWording(prompt);
      s.pushMessage({ role: "user", text: prompt, gated: s.ambGate, tags: s.taggedDocIds.map((id) => s.docs.find((d) => d.id === id)?.name ?? id) });
      return s.ambGate ? gate(prompt) : execute(prompt);
    },
    [gate, execute],
  );

  const choose = useCallback(
    (messageId: string, it: Interpretation) => {
      const s = useWorkspaceStore.getState();
      const m = s.chat.find((x) => x.id === messageId);
      if (!m?.ambiguity) return;
      s.patchMessage(messageId, { clarification: { resolved: true, chosen: it.id }, status: "done" });
      s.log("ambiguity_clarified", `Clarified ${m.ambiguity.cls.toLowerCase()} → ${it.label}`, "human");
      s.bump((x) => ({ ...x, clarifications: x.clarifications + 1 }));
      const isEditConflict = m.ambiguity.cls === "EDIT_CONFLICT";
      return execute(isEditConflict ? m.text + (it.label.startsWith("Merge") ? " — expand, keep existing text" : "") : it.rewrite, { forceProposal: isEditConflict });
    },
    [execute],
  );

  /** User rejects an auto-resolution → turn it into an explicit clarification. */
  const revertAuto = useCallback((messageId: string) => {
    const s = useWorkspaceStore.getState();
    const m = s.chat.find((x) => x.id === messageId);
    if (!m?.ambiguity) return;
    ctrlRef.current?.abort();
    s.patchMessage(messageId, { autoReverted: true });
    s.pushMessage({ role: "assistant", text: m.text, ambiguity: { ...m.ambiguity, gate: "clarify" }, clarification: { resolved: false }, status: "paused" });
    s.bump((x) => ({ ...x, reworkTurns: x.reworkTurns + 1 }));
  }, []);

  const stop = useCallback(() => ctrlRef.current?.abort(), []);

  return { send, choose, revertAuto, stop, execute };
}
