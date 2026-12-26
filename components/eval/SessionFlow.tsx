"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ClipboardCheck, Play, Users } from "lucide-react";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";
import { buildQuiz, type QuizItem } from "@/lib/study/generator";
import type { EvalMode, NasaTlx } from "@/types/workspace";
import { Button, Pill } from "@/components/ui/primitives";
import { Section } from "./charts";
import { cn } from "@/lib/utils";

/* ------------------------------ Start a session ------------------------------ */

export function StartSession() {
  const router = useRouter();
  const allDocs = useWorkspaceStore((s) => s.docs);
  const docs = allDocs.filter((d) => d.status === "indexed");
  const activeDocId = useWorkspaceStore((s) => s.activeDocId);
  const { openDoc, startSession, clearChat } = useWorkspaceStore.getState();
  const sessions = useWorkspaceStore((s) => s.sessions);
  const [participant, setParticipant] = useState("");
  const [doc, setDoc] = useState(activeDocId ?? docs[0]?.id ?? "");
  const nextMode: EvalMode = sessions.filter((s) => s.mode === "baseline").length <= sessions.filter((s) => s.mode === "unified").length ? "baseline" : "unified";

  const start = async (mode: EvalMode) => {
    await openDoc(doc);
    clearChat();
    startSession(mode, participant.trim() || `P${String(sessions.length + 1).padStart(2, "0")}`);
    router.push("/workspace");
  };

  return (
    <Section title="Run a study session" sub="Within-subjects: each participant does one Baseline and one Unified session (counterbalance the order).">
      <div className="grid gap-3 md:grid-cols-[1fr_1.4fr_auto_auto] md:items-end">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">Participant ID</span>
          <input value={participant} onChange={(e) => setParticipant(e.target.value)} placeholder={`P${String(sessions.length + 1).padStart(2, "0")}`} className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-blue-400" />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600">Study material</span>
          <select value={doc} onChange={(e) => setDoc(e.target.value)} className="h-10 w-full rounded-xl border border-slate-200 bg-surface px-3 text-sm outline-none">
            {docs.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </label>
        <Button size="lg" onClick={() => void start("baseline")} className={cn(nextMode === "baseline" && "ring-2 ring-slate-300")}>
          <Play className="h-4 w-4" /> Baseline
        </Button>
        <Button size="lg" variant="primary" onClick={() => void start("unified")} className={cn(nextMode === "unified" && "ring-2 ring-blue-300")}>
          <Play className="h-4 w-4" /> Unified
        </Button>
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Protocol: study for a fixed time (e.g. 10 min) → <b>Finish & take quiz</b> → same comprehension + decision quiz, NASA-TLX and Trust/Control ratings in both conditions.
      </p>
    </Section>
  );
}

/* ------------------------------ Finish: quiz + TLX + trust ------------------------------ */

const TLX: { k: keyof NasaTlx; label: string; lo: string; hi: string }[] = [
  { k: "mental", label: "Mental demand", lo: "Very low", hi: "Very high" },
  { k: "physical", label: "Physical demand", lo: "Very low", hi: "Very high" },
  { k: "temporal", label: "Temporal demand", lo: "Very low", hi: "Very high" },
  { k: "performance", label: "Performance", lo: "Perfect", hi: "Failure" },
  { k: "effort", label: "Effort", lo: "Very low", hi: "Very high" },
  { k: "frustration", label: "Frustration", lo: "Very low", hi: "Very high" },
];

function Scale({ value, onChange, lo, hi }: { value: number; onChange: (v: number) => void; lo: string; hi: string }) {
  return (
    <div>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5, 6, 7].map((n) => (
          <button key={n} onClick={() => onChange(n)} className={cn("h-9 flex-1 rounded-xl border text-sm font-medium transition", value === n ? "border-blue-500 bg-blue-600 text-white" : "border-slate-200 text-slate-600 hover:border-blue-300")}>
            {n}
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-slate-400">
        <span>{lo}</span>
        <span>{hi}</span>
      </div>
    </div>
  );
}

export function FinishSession({ onDone }: { onDone: () => void }) {
  const session = useWorkspaceStore((s) => s.session);
  const docs = useWorkspaceStore((s) => s.docs);
  const { ensurePages, finishSession } = useWorkspaceStore.getState();
  const [quiz, setQuiz] = useState<QuizItem[]>([]);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [tlx, setTlx] = useState<NasaTlx>({ mental: 0, physical: 0, temporal: 0, performance: 0, effort: 0, frustration: 0 });
  const [trust, setTrust] = useState(0);
  const [control, setControl] = useState(0);
  const [endedAt] = useState(() => Date.now());

  useEffect(() => {
    const d = docs.find((x) => x.name === session?.docTitle) ?? docs[0];
    if (d) void ensurePages(d.id).then((p) => setQuiz(buildQuiz(p, 6)));
  }, [session?.docTitle, docs, ensurePages]);

  const complete = useMemo(() => quiz.length > 0 && quiz.every((q) => answers[q.id] !== undefined) && Object.values(tlx).every((v) => v > 0) && trust > 0 && control > 0, [quiz, answers, tlx, trust, control]);
  if (!session) return null;

  const submit = () => {
    const graded = quiz.map((q) => ({ q: q.id, kind: q.kind, correct: answers[q.id] === q.correct }));
    const comp = graded.filter((g) => g.kind === "comprehension");
    const dec = graded.filter((g) => g.kind === "decision");
    finishSession({
      endedAt,
      quizAnswers: graded.map(({ q, correct }) => ({ q, correct })),
      quizScore: comp.length ? (100 * comp.filter((g) => g.correct).length) / comp.length : undefined,
      decisionScore: dec.length ? (100 * dec.filter((g) => g.correct).length) / dec.length : undefined,
      tlx,
      trust,
      control,
    });
    onDone();
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between rounded-3xl border border-blue-200/70 bg-blue-50/50 px-5 py-4">
        <div>
          <p className="text-sm font-semibold text-blue-900">
            Finish {session.mode} session · {session.participant}
          </p>
          <p className="text-xs text-blue-800/70">Studied for {Math.round((endedAt - session.startedAt) / 60000)} min · answer without looking at the material</p>
        </div>
        <Pill tone={session.mode === "unified" ? "violet" : "slate"}>{session.mode}</Pill>
      </div>

      <Section title="Comprehension & decision quiz" sub="Generated from the PDF · identical in both conditions">
        <div className="space-y-4">
          {quiz.map((q, i) => (
            <div key={q.id}>
              <p className="text-sm text-slate-800">
                <span className="mr-1 font-semibold text-slate-400">{i + 1}.</span> {q.question}
                {q.kind === "decision" && <Pill tone="amber" className="ml-2">decision</Pill>}
              </p>
              <div className="mt-2 grid gap-1.5 md:grid-cols-2">
                {q.options.map((o, j) => (
                  <button key={j} onClick={() => setAnswers((a) => ({ ...a, [q.id]: j }))} className={cn("rounded-xl border px-3 py-2 text-left text-xs transition", answers[q.id] === j ? "border-blue-500 bg-blue-50 text-blue-800" : "border-slate-200 text-slate-600 hover:border-slate-300")}>
                    {o}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="NASA-TLX (raw)" sub="Rate this session · 1–7">
          <div className="space-y-3">
            {TLX.map((t) => (
              <div key={t.k}>
                <p className="mb-1 text-xs font-medium text-slate-700">{t.label}</p>
                <Scale value={tlx[t.k]} onChange={(v) => setTlx((x) => ({ ...x, [t.k]: v }))} lo={t.lo} hi={t.hi} />
              </div>
            ))}
          </div>
        </Section>
        <Section title="Trust & control" sub="1 = strongly disagree · 7 = strongly agree">
          <div className="space-y-5">
            <div>
              <p className="mb-1 text-xs font-medium text-slate-700">I could trust the assistant’s output.</p>
              <Scale value={trust} onChange={setTrust} lo="Disagree" hi="Agree" />
            </div>
            <div>
              <p className="mb-1 text-xs font-medium text-slate-700">I felt in control of what the assistant changed.</p>
              <Scale value={control} onChange={setControl} lo="Disagree" hi="Agree" />
            </div>
          </div>
          <Button variant="primary" size="lg" className="mt-8 w-full" disabled={!complete} onClick={submit}>
            <ClipboardCheck className="h-4 w-4" /> Save session
          </Button>
          {!complete && <p className="mt-2 text-center text-[11px] text-slate-400">Answer every item to save</p>}
        </Section>
      </div>
    </div>
  );
}

export function ActiveSessionBanner() {
  const session = useWorkspaceStore((s) => s.session);
  const router = useRouter();
  if (!session) return null;
  return (
    <div className="flex items-center justify-between rounded-3xl border border-amber-200 bg-amber-50/60 px-5 py-3 text-sm">
      <span className="flex items-center gap-2 text-amber-900">
        <Users className="h-4 w-4" /> {session.mode} session for {session.participant} is running
      </span>
      <span className="flex gap-2">
        <Button size="sm" onClick={() => router.push("/workspace")}>Resume</Button>
        <Button size="sm" variant="primary" onClick={() => router.push("/eval?finish=1")}>
          <CheckCircle2 className="h-3.5 w-3.5" /> Finish
        </Button>
      </span>
    </div>
  );
}
