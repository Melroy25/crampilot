"use client";
// PS4 bridge (AttuneUI): the app reshapes itself from how you click and scroll.
// Add-on only — it decorates existing elements with data attributes and never changes app state.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, RotateCcw, Sparkles, Undo2, X } from "lucide-react";
import type { Sensed } from "@/lib/adapt/rules";
import { cn } from "@/lib/utils";
import { CONTROL_SEL, keyOf } from "./dom";
import { useAdapt } from "./useAdapt";
import { useSensors, type Overlays } from "./useSensors";

type Mark = { id: number; x: number; y: number; label: Sensed };
let seq = 0;

/** Keeps the saved adaptations on screen as React re-renders the page. */
function useApply() {
  const on = useAdapt((s) => s.on);
  const controls = useAdapt((s) => s.controls);
  const regions = useAdapt((s) => s.regions);
  useEffect(() => {
    const wanted = new Set(on ? controls : []);
    const apply = () => {
      document.querySelectorAll<HTMLElement>("[data-adapt-big]").forEach((el) => {
        if (!wanted.has(keyOf(el))) el.removeAttribute("data-adapt-big");
      });
      if (wanted.size)
        document.querySelectorAll<HTMLElement>(CONTROL_SEL).forEach((el) => {
          if (el.hasAttribute("data-adapt-big") || !wanted.has(keyOf(el))) return;
          el.setAttribute("data-adapt-big", "");
          if (getComputedStyle(el).position === "static") el.setAttribute("data-adapt-rel", "");
        });
      document.querySelectorAll<HTMLElement>("[data-adapt-region]").forEach((el) => {
        const s = on ? regions[el.dataset.adaptRegion ?? ""] : undefined;
        el.style.zoom = s ? String(s) : "";
      });
    };
    apply();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const mo = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(apply, 200);
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      clearTimeout(timer);
    };
  }, [on, controls, regions]);
}

export function AdaptiveLayer() {
  const load = useAdapt((s) => s.load);
  const ready = useAdapt((s) => s.ready);
  useEffect(() => load(), [load]);
  useApply();

  const [marks, setMarks] = useState<Mark[]>([]);
  const [ring, setRing] = useState<{ id: number; rect: DOMRect } | null>(null);
  const [jump, setJump] = useState<{ id: number; el: HTMLElement; rect: DOMRect } | null>(null);

  const overlays = useMemo<Overlays>(
    () => ({
      pulse: (x, y, label) => {
        const id = ++seq;
        setMarks((m) => [...m, { id, x, y, label }]);
        setTimeout(() => setMarks((m) => m.filter((k) => k.id !== id)), 900);
      },
      ring: (rect) => {
        const id = ++seq;
        setRing({ id, rect });
        setTimeout(() => setRing((r) => (r?.id === id ? null : r)), 3200);
      },
      jump: (el) => {
        const id = ++seq;
        const rect = el === document.scrollingElement ? new DOMRect(0, 0, innerWidth, innerHeight) : el.getBoundingClientRect();
        setJump({ id, el, rect });
        setTimeout(() => setJump((j) => (j?.id === id ? null : j)), 9000);
      },
    }),
    [],
  );
  useSensors(overlays);

  if (!ready) return null;
  return (
    <div data-adapt-ignore>
      {/* X-Ray: what was sensed, where */}
      <div aria-hidden className="pointer-events-none fixed inset-0 z-[70]">
        {marks.map((m) => (
          <div key={m.id} className="absolute" style={{ left: m.x, top: m.y }}>
            <span className="adapt-pulse" />
            <span className="absolute left-4 top-3 whitespace-nowrap rounded-md bg-rose-600 px-1.5 py-0.5 text-[11px] font-bold text-white shadow">{m.label}</span>
          </div>
        ))}
        {ring && (
          <span
            key={ring.id}
            className="adapt-ring absolute rounded-xl"
            style={{ left: ring.rect.left - 6, top: ring.rect.top - 6, width: ring.rect.width + 12, height: ring.rect.height + 12 }}
          />
        )}
      </div>

      {jump && (
        <div
          className="fixed z-[65] flex gap-1 rounded-full border border-slate-200 bg-surface/95 p-1 shadow-[var(--shadow-lift)] animate-[var(--animate-pop)]"
          style={{ left: Math.max(8, jump.rect.right - 170), top: Math.min(innerHeight - 110, jump.rect.bottom - 64) }}
        >
          {(["Top", "End"] as const).map((w) => (
            <button
              key={w}
              onClick={() => {
                jump.el.scrollTo({ top: w === "Top" ? 0 : jump.el.scrollHeight, behavior: "smooth" });
                setJump(null);
              }}
              className="flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              {w === "Top" ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />} {w}
            </button>
          ))}
        </div>
      )}

      <Toast />
      <ActivityChip />
    </div>
  );
}

function Toast() {
  const toast = useAdapt((s) => s.toast);
  const show = useAdapt((s) => s.showToast);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    clearTimeout(timer.current);
    if (toast) timer.current = setTimeout(() => show(null), toast.apply ? 12_000 : 6_500);
    return () => clearTimeout(timer.current);
  }, [toast, show]);
  if (!toast) return null;
  return (
    <div key={toast.id} role="status" className="fixed left-1/2 top-20 z-[75] flex max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-3 rounded-2xl border border-violet-200 bg-surface py-2 pl-3 pr-2 text-sm shadow-[var(--shadow-lift)] animate-[var(--animate-pop)]">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-violet-50 text-violet-600">
        <Sparkles className="h-3.5 w-3.5" />
      </span>
      <span className="text-slate-700">{toast.text}</span>
      {toast.apply && (
        <button onClick={() => (toast.apply?.(), show(null))} className="flex items-center gap-1 rounded-full bg-violet-600 px-3 py-1 text-xs font-medium text-white hover:bg-violet-500">
          <Check className="h-3.5 w-3.5" /> Yes
        </button>
      )}
      {toast.undo && (
        <button onClick={() => (toast.undo?.(), show(null))} className="flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-violet-700 hover:bg-violet-50">
          <Undo2 className="h-3.5 w-3.5" /> Undo
        </button>
      )}
      <button onClick={() => show(null)} aria-label="Dismiss" className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

const ago = (t: number) => {
  const s = Math.round((Date.now() - t) / 1000);
  return s < 60 ? "just now" : s < 3600 ? `${Math.floor(s / 60)} min ago` : new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

function ActivityChip() {
  const log = useAdapt((s) => s.log);
  const on = useAdapt((s) => s.on);
  const open = useAdapt((s) => s.panelOpen);
  const setOpen = useAdapt((s) => s.setPanelOpen);
  const a = useAdapt();
  const live = log.filter((e) => !e.undone);
  const undo = useCallback(
    (id: string) => {
      const e = useAdapt.getState().log.find((x) => x.id === id);
      if (!e) return;
      if (e.kind === "enlarge") a.removeControl(e.key);
      if (e.kind === "text" && e.key) a.setRegion(e.key, 1);
      a.markUndone(id);
    },
    [a],
  );
  if (!on || log.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col items-end">
      {open && (
        <div className="mb-2 w-[min(360px,calc(100vw-32px))] rounded-2xl border border-slate-200 bg-surface p-3 shadow-[var(--shadow-lift)] animate-[var(--animate-pop)]">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-semibold">Adapted to you</p>
            <button onClick={() => a.reset()} className="flex items-center gap-1 rounded-full px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-800">
              <RotateCcw className="h-3 w-3" /> Reset all
            </button>
          </div>
          <ul className="scroll-thin max-h-72 space-y-2 overflow-y-auto">
            {[...log].reverse().map((e) => (
              <li key={e.id} className={cn("rounded-xl border border-slate-100 bg-slate-50/60 p-2.5", e.undone && "opacity-50")}>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-[11px] font-semibold text-rose-600">{e.sensed}</span>
                  <span className="text-[11px] text-slate-400">{ago(e.at)}</span>
                </div>
                <p className="mt-1 text-xs text-slate-500">{e.trigger}</p>
                <p className="text-xs font-medium text-slate-800">→ {e.change}</p>
                {(e.kind === "enlarge" || (e.kind === "text" && e.key)) && !e.undone && (
                  <button onClick={() => undo(e.id)} className="mt-1 flex items-center gap-1 text-[11px] font-medium text-violet-700 hover:underline">
                    <Undo2 className="h-3 w-3" /> Undo
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1.5 rounded-full border border-violet-200 bg-surface/95 px-3 py-1.5 text-xs font-medium text-violet-700 shadow-[var(--shadow-soft)] backdrop-blur hover:bg-violet-50"
      >
        <Sparkles className="h-3.5 w-3.5" /> Adapted · {live.length}
      </button>
    </div>
  );
}
