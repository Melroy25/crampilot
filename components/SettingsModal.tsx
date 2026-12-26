"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, ChevronRight, CircleHelp, Eye, FlaskConical, KeyRound, Loader2, MousePointerClick, ScanText, Sparkles, X, XCircle } from "lucide-react";
import { useAdapt } from "@/components/adapt/useAdapt";
import { useAnswerStyle } from "@/components/style/useAnswerStyle";
import { describe, predict } from "@/lib/style/model";
import { Palette, Wand2 } from "lucide-react";
import { applyMode, THEME_OPTIONS, useThemeMode, type ThemeMode } from "@/components/theme/theme";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";
import { PROVIDERS } from "@/lib/ai/models";
import type { ProviderId } from "@/types/workspace";
import { Button, Pill } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={cn("relative h-6 w-11 shrink-0 rounded-full transition", on ? "bg-violet-600" : "bg-slate-300")}
    >
      <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-surface shadow transition-all", on ? "left-[22px]" : "left-0.5")} />
    </button>
  );
}

function Row({ icon, title, sub, children }: { icon: React.ReactNode; title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3.5">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-slate-50 text-slate-500">{icon}</span>
        <div>
          <p className="text-sm font-medium text-slate-800">{title}</p>
          <p className="text-xs text-slate-500">{sub}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

export function SettingsModal() {
  const router = useRouter();
  const open = useWorkspaceStore((s) => s.settingsOpen);
  const setOpen = useWorkspaceStore((s) => s.setSettingsOpen);
  const settings = useWorkspaceStore((s) => s.settings);
  const setSettings = useWorkspaceStore((s) => s.setSettings);
  const aiHeaders = useWorkspaceStore((s) => s.aiHeaders);
  const serverAI = useWorkspaceStore((s) => s.serverAI);
  const ambGate = useWorkspaceStore((s) => s.ambGate);
  const setAmbGate = useWorkspaceStore((s) => s.setAmbGate);
  const ocrMode = useWorkspaceStore((s) => s.ocrMode);
  const setOcrMode = useWorkspaceStore((s) => s.setOcrMode);
  const adaptOn = useAdapt((s) => s.on);
  const setAdaptOn = useAdapt((s) => s.setOn);
  const xray = useAdapt((s) => s.xray);
  const setXray = useAdapt((s) => s.setXray);
  const adaptCount = useAdapt((s) => s.log.filter((e) => !e.undone).length);
  const resetAdapt = useAdapt((s) => s.reset);
  const styleOn = useAnswerStyle((s) => s.on);
  const setStyleOn = useAnswerStyle((s) => s.setOn);
  const styleModel = useAnswerStyle((s) => s.model);
  const resetStyle = useAnswerStyle((s) => s.reset);
  const learnedStyle = describe(predict(styleModel).style);
  const { mode: theme } = useThemeMode();
  const [test, setTest] = useState<{ state: "idle" | "loading" | "ok" | "fail"; msg?: string }>({ state: "idle" });

  if (!open) return null;
  const live = settings.explicit ? settings.provider !== "mock" : !!serverAI?.live;

  const runTest = async () => {
    setTest({ state: "loading" });
    try {
      const r = await fetch("/api/ai/test", { method: "POST", headers: aiHeaders() }).then((r) => r.json());
      setTest({ state: r.ok ? "ok" : "fail", msg: r.ok ? `Connected${r.latencyMs ? ` · ${r.latencyMs} ms` : ""}` : "Couldn't connect — check the key" });
    } catch {
      setTest({ state: "fail", msg: "Network error" });
    }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4 backdrop-blur-sm animate-[var(--animate-fade-in)]" onClick={() => setOpen(false)}>
      <div className="scroll-thin max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-slate-200/80 bg-surface p-5 sm:p-6 shadow-[var(--shadow-lift)] animate-[var(--animate-pop)]" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Settings</h2>
          <button onClick={() => setOpen(false)} className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Evaluation Lab */}
        <button
          onClick={() => {
            setOpen(false);
            router.push("/eval");
          }}
          className="group flex w-full items-center gap-3 rounded-2xl border border-violet-200 bg-gradient-to-r from-violet-50 to-blue-50 p-4 text-left transition hover:shadow-[var(--shadow-soft)]"
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface text-violet-600 shadow-sm">
            <FlaskConical className="h-5 w-5" />
          </span>
          <span className="flex-1">
            <span className="block text-sm font-semibold text-slate-900">Evaluation Lab</span>
            <span className="text-xs text-slate-600">Run the ambiguity benchmark and baseline-vs-unified study sessions.</span>
          </span>
          <ArrowRight className="h-4 w-4 text-violet-600 transition group-hover:translate-x-0.5" />
        </button>

        <div className="mt-2 divide-y divide-slate-100">
          <Row icon={<Palette className="h-4 w-4" />} title="Appearance" sub="Light, dark, reading, or night palettes.">
            <div className="flex flex-wrap justify-end gap-1 rounded-2xl border border-slate-200 bg-slate-50 p-1">
              {([...THEME_OPTIONS.map((t) => ({ id: t.id as ThemeMode, label: t.label })), { id: "system" as ThemeMode, label: "System" }]).map((m) => (
                <button
                  key={m.id}
                  onClick={() => applyMode(m.id)}
                  className={cn("rounded-full px-2.5 py-1 text-xs font-medium transition", theme === m.id ? "bg-surface text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800")}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </Row>

          <Row icon={<CircleHelp className="h-4 w-4" />} title="Ambiguity gate" sub="Check each chat message before answering (same as /amb).">
            <Toggle on={ambGate} onChange={setAmbGate} label="Ambiguity gate" />
          </Row>

          <Row icon={<MousePointerClick className="h-4 w-4" />} title="Adapts to how you use it" sub={adaptOn ? `On · ${adaptCount} change${adaptCount === 1 ? "" : "s"} so far` : "Off — the layout stays fixed"}>
            <span className="flex items-center gap-2">
              {adaptCount > 0 && (
                <button onClick={resetAdapt} className="text-xs text-slate-500 hover:text-slate-800 hover:underline">
                  Reset
                </button>
              )}
              <Toggle on={adaptOn} onChange={setAdaptOn} label="Adapts to how you use it" />
            </span>
          </Row>
          {adaptOn && (
            <Row icon={<Eye className="h-4 w-4" />} title="Show what it notices" sub="Marks rage clicks, dead clicks and misses where they happen.">
              <Toggle on={xray} onChange={setXray} label="Show what it notices" />
            </Row>
          )}

          <Row icon={<Wand2 className="h-4 w-4" />} title="Learn my answer style" sub={!styleOn ? "Off — answers use the default style" : learnedStyle.length ? `Learned: ${learnedStyle.join(" · ")}` : "Learns from 👍 👎, Adjust and how you ask"}>
            <span className="flex items-center gap-2">
              {styleModel.events.length > 0 && (
                <button onClick={resetStyle} className="text-xs text-slate-500 hover:text-slate-800 hover:underline">
                  Reset
                </button>
              )}
              <Toggle on={styleOn} onChange={setStyleOn} label="Learn my answer style" />
            </span>
          </Row>

          <Row icon={<ScanText className="h-4 w-4" />} title="Scanned & handwritten PDFs" sub={ocrMode === "auto" ? "Best quality: pages are read with AI." : "Private: pages never leave this device."}>
            <div className="flex shrink-0 rounded-full border border-slate-200 bg-slate-50 p-0.5">
              {(["auto", "local"] as const).map((m) => (
                <button key={m} onClick={() => setOcrMode(m)} className={cn("rounded-full px-3 py-1 text-xs font-medium transition", ocrMode === m ? "bg-surface text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800")}>
                  {m === "auto" ? "Best quality" : "Private"}
                </button>
              ))}
            </div>
          </Row>

          <Row icon={<Sparkles className="h-4 w-4" />} title="AI" sub={live ? "Connected — free tier" : "Offline mode (built-in models)"}>
            <span className="flex items-center gap-2">
              {test.state === "ok" && <CheckCircle2 className="h-4 w-4 text-emerald-500" />}
              {test.state === "fail" && <XCircle className="h-4 w-4 text-rose-500" />}
              <Button size="sm" onClick={runTest} disabled={test.state === "loading"}>
                {test.state === "loading" && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Test
              </Button>
            </span>
          </Row>
          {test.msg && <p className={cn("pb-2 text-right text-xs", test.state === "ok" ? "text-emerald-600" : "text-rose-600")}>{test.msg}</p>}
        </div>

        {/* Advanced */}
        <details className="group mt-2 rounded-2xl border border-slate-200">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium text-slate-700">
            <ChevronRight className="h-4 w-4 transition group-open:rotate-90" /> Advanced · AI provider
          </summary>
          <div className="space-y-3 px-4 pb-4">
            <button
              onClick={() => {
                setSettings({ explicit: false, apiKey: "" });
                setTest({ state: "idle" });
              }}
              className={cn("flex w-full items-center justify-between rounded-xl border p-3 text-left", !settings.explicit ? "border-blue-500 bg-blue-50/60" : "border-slate-200 hover:border-slate-300")}
            >
              <span>
                <span className="block text-sm font-medium">Recommended</span>
                <span className="text-xs text-slate-500">Free AI configured on the server</span>
              </span>
              {serverAI?.live && <Pill tone="emerald">On</Pill>}
            </button>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(PROVIDERS) as ProviderId[]).map((id) => (
                <button
                  key={id}
                  onClick={() => {
                    setSettings({ provider: id });
                    setTest({ state: "idle" });
                  }}
                  className={cn("rounded-xl border p-2.5 text-left", settings.explicit && settings.provider === id ? "border-blue-500 bg-blue-50/60" : "border-slate-200 hover:border-slate-300")}
                >
                  <span className="flex items-center justify-between text-sm font-medium">
                    {id === "mock" ? "Offline" : PROVIDERS[id].label}
                    {id === "xai" ? <Pill tone="amber">Paid</Pill> : <Pill tone="emerald">Free</Pill>}
                  </span>
                </button>
              ))}
            </div>
            {settings.explicit && settings.provider !== "mock" && (
              <>
                <label className="block">
                  <span className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-600">
                    <KeyRound className="h-3.5 w-3.5" /> Your API key (kept in this tab only)
                  </span>
                  <input
                    type="password"
                    value={settings.apiKey}
                    onChange={(e) => setSettings({ apiKey: e.target.value.trim() })}
                    placeholder={`${PROVIDERS[settings.provider].keyHint} — or leave empty`}
                    className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-500/10"
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(["fastModel", "smartModel"] as const).map((k) => (
                    <label key={k} className="block">
                      <span className="mb-1 block text-xs font-medium text-slate-600">{k === "fastModel" ? "Fast model" : "Smart model"}</span>
                      <input value={settings[k]} onChange={(e) => setSettings({ [k]: e.target.value })} className="h-9 w-full rounded-xl border border-slate-200 px-3 font-mono text-xs outline-none focus:border-blue-400" />
                    </label>
                  ))}
                </div>
              </>
            )}
          </div>
        </details>

        <div className="mt-5 flex justify-end">
          <Button variant="primary" onClick={() => setOpen(false)}>
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}
