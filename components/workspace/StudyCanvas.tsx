"use client";
import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Brain, Check, CheckCircle2, ChevronDown, ChevronRight, Eye, Lightbulb, Loader2, Mic, RefreshCw, Repeat2, Sparkles, XCircle, Network } from "lucide-react";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";
import type { RecallCard, ScaffoldCard, StudyTab } from "@/types/workspace";
import { Button, Empty, Pill, SourcePill, Tabs } from "@/components/ui/primitives";
import { openSourceFor } from "./SourceViewer";
import { FlagChips, HumanBadge } from "./bits";
import { scoreTeachBack } from "@/lib/study/generator";
import { useSpeech } from "./useSpeech";
import { cn } from "@/lib/utils";

const EMPTY_CARDS: ScaffoldCard[] = [];
const EMPTY_RECALL: RecallCard[] = [];

const VisualMap = dynamic(() => import("./VisualMap").then((m) => m.VisualMap), { ssr: false, loading: () => <div className="dot-grid h-full" /> });

const TABS: { id: StudyTab; label: string }[] = [
  { id: "map", label: "1. Visual Map" },
  { id: "scaffold", label: "2. Scaffolding" },
  { id: "example", label: "3. Worked Example" },
  { id: "teach", label: "4. Teach-Back" },
  { id: "recall", label: "5. Spaced Recall" },
];

/** Document picker in the canvas header (the page header stays identical everywhere). */
function DocPicker() {
  const docs = useWorkspaceStore((s) => s.docs);
  const activeDocId = useWorkspaceStore((s) => s.activeDocId);
  const openDoc = useWorkspaceStore((s) => s.openDoc);
  const doc = docs.find((d) => d.id === activeDocId);
  return (
    <div className="flex min-w-0 items-center gap-2">
      <label className="relative flex min-w-0 items-center">
        <select
          value={activeDocId ?? ""}
          onChange={(e) => void openDoc(e.target.value)}
          className="w-full min-w-0 max-w-[260px] cursor-pointer appearance-none truncate rounded-xl bg-transparent py-1 pl-1 pr-6 text-sm font-semibold text-slate-800 outline-none hover:bg-slate-50"
          title="Switch document"
        >
          {docs.filter((d) => d.status === "indexed").map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-1 h-3.5 w-3.5 text-slate-400" />
      </label>
      {doc && (
        <span className="hidden shrink-0 whitespace-nowrap text-xs font-normal text-slate-400 xl:inline">
          {doc.pageCount} {doc.pageCount === 1 ? "page" : "pages"}
        </span>
      )}
    </div>
  );
}

export function StudyCanvas() {
  const tab = useWorkspaceStore((s) => s.tab);
  const setTab = useWorkspaceStore((s) => s.setTab);
  const study = useWorkspaceStore((s) => s.study);
  const activeDocId = useWorkspaceStore((s) => s.activeDocId);
  const ensurePages = useWorkspaceStore((s) => s.ensurePages);
  const regenerate = useWorkspaceStore((s) => s.regenerate);
  const refine = useWorkspaceStore((s) => s.docs.find((d) => d.id === s.activeDocId)?.refine);
  const due = study?.recall.filter((r) => r.dueAt <= Date.now() && r.stage < 3).length ?? 0;
  const improving = refine && refine.done < refine.total && !refine.paused;
  const [refreshing, setRefreshing] = useState(false);
  const [refreshed, setRefreshed] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      if (activeDocId) await ensurePages(activeDocId);
      regenerate();
      setRefreshTick((n) => n + 1);
      setRefreshed(true);
      await new Promise((r) => setTimeout(r, 350));
      setRefreshing(false);
      setTimeout(() => setRefreshed(false), 2500);
    } catch {
      setRefreshing(false);
    }
  };

  return (
    <section className="flex h-full min-h-0 flex-col rounded-3xl border border-slate-200/80 bg-surface shadow-[var(--shadow-soft)]">
      <header className="flex items-center justify-between gap-2 px-4 pt-3">
        <span className="flex min-w-0 items-center gap-2">
          <Network className="h-4 w-4 shrink-0 text-blue-600" />
          <DocPicker />
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {improving && (
            <span className="flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] text-violet-700" title="Hard-to-read pages are being re-read with AI. The canvas updates automatically.">
              <Loader2 className="h-3 w-3 animate-spin" /> Improving text {refine.done}/{refine.total}
            </span>
          )}
          {refreshed && (
            <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 animate-[var(--animate-fade-in)]">
              <Check className="h-3 w-3" /> Refreshed
            </span>
          )}
          <button
            onClick={() => void handleRefresh()}
            disabled={!study || refreshing}
            aria-label="Refresh study canvas"
            title="Rebuild from the PDF (your edits are kept)"
            className="rounded-full p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin text-blue-600")} />
          </button>
        </span>
      </header>
      <Tabs
        className="px-2"
        value={tab}
        onChange={setTab}
        tabs={TABS.map((t) => ({ ...t, badge: t.id === "recall" && due ? <span className="rounded-full bg-blue-600 px-1.5 text-[10px] text-white">{due}</span> : undefined }))}
      />
      <div className="min-h-0 flex-1 overflow-hidden rounded-b-3xl">
        {!study ? (
          <Empty icon={<Brain className="h-5 w-5" />} title="No document open" hint="Open a PDF from the Library." />
        ) : study.nodes.length <= 1 && tab === "map" ? (
          <Empty
            icon={improving ? <Loader2 className="h-5 w-5 animate-spin" /> : <Brain className="h-5 w-5" />}
            title={improving ? "Reading your pages…" : "Not enough readable text yet"}
            hint={improving ? "Handwritten pages are being read with AI. The map fills in automatically." : "Try Re-scan from the Library, or open another PDF."}
          />
        ) : tab === "map" ? (
          <VisualMap key={refreshTick} />
        ) : tab === "scaffold" ? (
          <ScaffoldView />
        ) : tab === "example" ? (
          <ExampleView />
        ) : tab === "teach" ? (
          <TeachBackView />
        ) : (
          <RecallView />
        )}
      </div>
    </section>
  );
}

/* ------------------------------ 2. Scaffolding ------------------------------ */

const LAYER_META: Record<ScaffoldCard["layer"], { n: number; tone: string; dot: string }> = {
  skeleton: { n: 1, tone: "text-sky-700 bg-sky-50", dot: "bg-sky-500" },
  mechanism: { n: 2, tone: "text-blue-700 bg-blue-50", dot: "bg-blue-600" },
  nuance: { n: 3, tone: "text-indigo-700 bg-indigo-50", dot: "bg-indigo-500" },
};

function ScaffoldView() {
  const cards = useWorkspaceStore((s) => s.study?.cards ?? EMPTY_CARDS);
  const title = useWorkspaceStore((s) => s.study?.title);
  const selectedId = useWorkspaceStore((s) => s.selectedId);
  const select = useWorkspaceStore((s) => s.select);
  const [open, setOpen] = useState<Record<string, boolean>>({ c_skeleton: true });
  return (
    <div data-adapt-region="canvas" className="scroll-thin h-full space-y-3 overflow-y-auto p-4">
      <div>
        <h3 className="font-semibold">Progressive scaffolding</h3>
        <p className="text-xs text-slate-500">{title} · reveal one layer at a time</p>
      </div>
      {cards.map((c) => {
        const m = LAYER_META[c.layer];
        const isOpen = open[c.id] ?? selectedId === c.id;
        const sel = selectedId === c.id;
        return (
          <div
            key={c.id}
            onClick={() => select(c.id)}
            className={cn(
              "cursor-pointer rounded-2xl border bg-surface p-4 transition-all",
              sel ? "border-blue-500 ring-4 ring-blue-500/15" : "border-slate-200 hover:border-slate-300 hover:shadow-[var(--shadow-soft)]",
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className={cn("grid h-7 w-7 place-items-center rounded-xl text-xs font-bold", m.tone)}>{m.n}</span>
                <div>
                  <p className="text-sm font-semibold">{c.title}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                {c.lastEditedBy === "human" && <HumanBadge compact />}
                <SourcePill pages={c.sources} onClick={() => openSourceFor(c.sources, c.bullets.join(" "))} />
              </div>
            </div>
            {c.flags.length > 0 && (
              <div className="mt-2">
                <FlagChips flags={c.flags} />
              </div>
            )}
            {isOpen ? (
              <ul className="mt-3 space-y-1.5">
                {c.bullets.map((b, i) => (
                  <li key={i} className="flex gap-2 text-[13px] leading-relaxed text-slate-700">
                    <span className={cn("mt-2 h-1.5 w-1.5 shrink-0 rounded-full", m.dot)} />
                    {b}
                  </li>
                ))}
              </ul>
            ) : (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen((o) => ({ ...o, [c.id]: true }));
                }}
                className="mt-3 flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
              >
                <Eye className="h-3.5 w-3.5" /> Reveal layer {m.n}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------ 3. Worked example ------------------------------ */

function ExampleView() {
  const ex = useWorkspaceStore((s) => s.study?.example);
  const selectedId = useWorkspaceStore((s) => s.selectedId);
  const select = useWorkspaceStore((s) => s.select);
  const [shown, setShown] = useState(1);
  const [guess, setGuess] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  if (!ex) return <Empty icon={<Lightbulb className="h-5 w-5" />} title="No worked example found in this PDF" />;
  const sel = selectedId === ex.id;
  return (
    <div data-adapt-region="canvas" className="scroll-thin h-full space-y-3 overflow-y-auto p-4">
      <div onClick={() => select(ex.id)} className={cn("cursor-pointer rounded-2xl border p-4 transition", sel ? "border-blue-500 ring-4 ring-blue-500/15" : "border-slate-200 hover:border-slate-300")}>
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-sm font-semibold">
            <Lightbulb className="h-4 w-4 text-amber-500" /> {ex.title}
          </span>
          <span className="flex gap-1.5">
            {ex.lastEditedBy === "human" && <HumanBadge compact />}
            <SourcePill pages={ex.sources} onClick={() => openSourceFor(ex.sources, ex.problem)} />
          </span>
        </div>
        <p className="mt-2 text-[13px] text-slate-700">{ex.problem}</p>
        {ex.flags.length > 0 && (
          <div className="mt-2">
            <FlagChips flags={ex.flags} />
          </div>
        )}
      </div>
      <ol className="space-y-2">
        {ex.steps.slice(0, shown).map((s, i) => (
          <li key={s.id} className="animate-[var(--animate-fade-in)] rounded-2xl border border-slate-200 p-3.5">
            <div className="flex gap-3">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-blue-50 text-xs font-bold text-blue-700">{i + 1}</span>
              <p className="text-[13px] leading-relaxed text-slate-700">{s.text}</p>
            </div>
            <div className="ml-9 mt-2.5 rounded-xl bg-violet-50/60 p-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-violet-700">Causal check</p>
              <p className="mt-0.5 text-xs text-slate-700">{s.check.question}</p>
              {revealed[s.id] ? (
                <p className="mt-1.5 text-xs text-emerald-700">✓ {s.check.answer}</p>
              ) : (
                <div className="mt-1.5 flex gap-1.5">
                  <input
                    value={guess[s.id] ?? ""}
                    onChange={(e) => setGuess((g) => ({ ...g, [s.id]: e.target.value }))}
                    placeholder="Predict first…"
                    className="h-7 flex-1 rounded-lg border border-violet-200 bg-surface px-2 text-xs outline-none focus:border-violet-400"
                  />
                  <button
                    onClick={() => {
                      setRevealed((r) => ({ ...r, [s.id]: true }));
                      if (i + 1 === shown) setShown((n) => Math.min(ex.steps.length, n + 1));
                    }}
                    className="h-7 rounded-lg bg-violet-600 px-2.5 text-xs font-medium text-white hover:bg-violet-500"
                  >
                    Check
                  </button>
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
      {shown < ex.steps.length && (
        <Button size="sm" variant="ghost" onClick={() => setShown((n) => n + 1)}>
          Next step <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      )}
    </div>
  );
}

/* ------------------------------ 4. Teach-back ------------------------------ */

function TeachBackView() {
  const study = useWorkspaceStore((s) => s.study);
  const selectedId = useWorkspaceStore((s) => s.selectedId);
  const activeDocId = useWorkspaceStore((s) => s.activeDocId);
  const pages = useWorkspaceStore((s) => (activeDocId ? s.pages[activeDocId] : undefined));
  const addTeachBack = useWorkspaceStore((s) => s.addTeachBack);
  const concepts = useMemo(() => study?.nodes.slice(1) ?? [], [study?.nodes]);
  const preferred = concepts.find((c) => c.id === selectedId)?.label ?? concepts[0]?.label ?? "";
  const [concept, setConcept] = useState(preferred);
  const [text, setText] = useState("");
  const { listening, listen, supported } = useSpeech((t) => setText(t));
  const attempts = study?.teachBack ?? [];
  const last = attempts[attempts.length - 1];
  const cur = concept || preferred;

  return (
    <div data-adapt-region="canvas" className="scroll-thin h-full space-y-4 overflow-y-auto p-4">
      <div>
        <h3 className="font-semibold">Explain it back</h3>
        <p className="text-xs text-slate-500">Teach the concept in your own words — scored against the PDF.</p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {concepts.map((c) => (
          <button key={c.id} onClick={() => setConcept(c.label)} className={cn("rounded-full border px-3 py-1 text-xs transition", cur === c.label ? "border-blue-500 bg-blue-50 font-medium text-blue-700" : "border-slate-200 text-slate-600 hover:border-slate-300")}>
            {c.label}
          </button>
        ))}
      </div>
      <div className="rounded-2xl border border-slate-200 focus-within:border-blue-400 focus-within:ring-4 focus-within:ring-blue-500/10">
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} placeholder={`Explain “${cur}” as if teaching a friend…`} className="block w-full resize-none rounded-2xl bg-transparent p-3.5 text-[13px] outline-none" />
        <div className="flex items-center justify-between px-3 pb-3">
          {supported ? (
            <button onClick={listen} className={cn("flex items-center gap-1 rounded-full px-2.5 py-1 text-xs", listening ? "bg-rose-50 text-rose-600" : "text-slate-500 hover:bg-slate-100")}>
              <Mic className="h-3.5 w-3.5" /> {listening ? "Listening…" : "Speak"}
            </button>
          ) : (
            <span />
          )}
          <Button
            size="sm"
            variant="primary"
            disabled={text.trim().split(/\s+/).length < 5 || !pages}
            onClick={() => {
              const node = concepts.find((c) => c.label === cur);
              addTeachBack(scoreTeachBack(cur, text, pages ?? [], node?.summary));
              setText("");
            }}
          >
            <Sparkles className="h-3.5 w-3.5" /> Score my explanation
          </Button>
        </div>
      </div>
      {last && (
        <div className="animate-[var(--animate-pop)] rounded-2xl border border-slate-200 p-4">
          <div className="flex items-center gap-4">
            <ScoreRing value={last.score} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{last.concept}</p>
              <p className="text-xs text-slate-600">{last.feedback}</p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {last.covered.map((t) => (
              <Pill key={t} tone="emerald" icon={<CheckCircle2 className="h-3 w-3" />}>{t}</Pill>
            ))}
            {last.missing.map((t) => (
              <Pill key={t} tone="rose" icon={<XCircle className="h-3 w-3" />}>{t}</Pill>
            ))}
          </div>
        </div>
      )}
      {attempts.length > 1 && (
        <div className="space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">History</p>
          {attempts.slice(0, -1).reverse().slice(0, 5).map((a) => (
            <div key={a.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-1.5 text-xs">
              <span className="truncate text-slate-600">{a.concept}</span>
              <span className="font-semibold tabular-nums">{a.score}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ScoreRing({ value }: { value: number }) {
  const r = 22;
  const c = 2 * Math.PI * r;
  const color = value >= 75 ? "#10b981" : value >= 50 ? "#3b82f6" : "#f59e0b";
  return (
    <svg width="60" height="60" viewBox="0 0 60 60" className="shrink-0">
      <circle cx="30" cy="30" r={r} fill="none" strokeWidth="6" style={{ stroke: "var(--color-slate-100)" }} />
      <circle cx="30" cy="30" r={r} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} transform="rotate(-90 30 30)" style={{ transition: "stroke-dashoffset .6s" }} />
      <text x="30" y="34" textAnchor="middle" className="fill-slate-800 text-[13px] font-bold">{value}</text>
    </svg>
  );
}

/* ------------------------------ 5. Spaced recall ------------------------------ */

const STAGES = ["New", "1 day", "3 days", "7 days"];

function RecallView() {
  const recall = useWorkspaceStore((s) => s.study?.recall ?? EMPTY_RECALL);
  const grade = useWorkspaceStore((s) => s.gradeRecall);
  const select = useWorkspaceStore((s) => s.select);
  const selectedId = useWorkspaceStore((s) => s.selectedId);
  const [flipped, setFlipped] = useState(false);
  const [now] = useState(() => Date.now());
  const due = recall.filter((r) => r.dueAt <= now + 1000 && r.stage < 3);
  const card = due[0];

  return (
    <div data-adapt-region="canvas" className="scroll-thin h-full space-y-4 overflow-y-auto p-4">
      <div className="grid grid-cols-4 gap-2">
        {STAGES.map((s, i) => (
          <div key={s} className="rounded-2xl border border-slate-200 p-3 text-center">
            <p className="text-lg font-semibold tabular-nums">{recall.filter((r) => r.stage === i).length}</p>
            <p className="text-[11px] text-slate-500">{s}</p>
          </div>
        ))}
      </div>
      {card ? (
        <div
          onClick={() => {
            setFlipped((f) => !f);
            select(card.id);
          }}
          className={cn("cursor-pointer rounded-3xl border bg-gradient-to-b from-surface to-slate-50 p-6 text-center transition", selectedId === card.id ? "border-blue-500 ring-4 ring-blue-500/15" : "border-slate-200")}
        >
          <div className="flex justify-between">
            <Pill tone="blue" icon={<Repeat2 className="h-3 w-3" />}>{STAGES[card.stage]}</Pill>
            <SourcePill pages={card.sources} onClick={() => openSourceFor(card.sources, "")} />
          </div>
          <p className="mt-5 text-[15px] leading-relaxed text-slate-800">{card.question}</p>
          {flipped ? (
            <>
              <p className="mt-4 text-lg font-semibold text-blue-700">{card.answer}</p>
              <div className="mt-5 flex justify-center gap-2" onClick={(e) => e.stopPropagation()}>
                <Button variant="danger" onClick={() => { grade(card.id, false); setFlipped(false); }}>
                  <XCircle className="h-4 w-4" /> Missed
                </Button>
                <Button variant="success" onClick={() => { grade(card.id, true); setFlipped(false); }}>
                  <CheckCircle2 className="h-4 w-4" /> Got it
                </Button>
              </div>
            </>
          ) : (
            <p className="mt-5 text-xs text-slate-400">Recall the answer, then tap to flip</p>
          )}
        </div>
      ) : (
        <Empty icon={<CheckCircle2 className="h-5 w-5" />} title="Nothing due right now" hint="Cards return after 1, 3 and 7 days." />
      )}
    </div>
  );
}
