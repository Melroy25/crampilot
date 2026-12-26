"use client";
import { useEffect, useRef, useState } from "react";
import { BookOpen, Check, ChevronDown, Moon, Sparkles, Sun, Trees } from "lucide-react";
import { applyMode, THEME_OPTIONS, useThemeMode, type ThemeChoice } from "./theme";
import { cn } from "@/lib/utils";

const ICONS: Record<ThemeChoice, typeof Sun> = {
  light: Sun,
  dark: Moon,
  reading: BookOpen,
  midnight: Sparkles,
  forest: Trees,
};

export function ThemeToggle({ className }: { className?: string }) {
  const { active } = useThemeMode();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const ActiveIcon = ICONS[active];
  const current = THEME_OPTIONS.find((t) => t.id === active) ?? THEME_OPTIONS[0];

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label={`Theme: ${current.label}`}
        aria-expanded={open}
        aria-haspopup="menu"
        title={`Theme: ${current.label}`}
        className={cn(
          "flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-surface px-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50",
          open && "border-blue-400 ring-2 ring-blue-500/15",
          className,
        )}
      >
        <ActiveIcon className="h-3.5 w-3.5 text-slate-600" />
        <span className="hidden sm:inline">{current.label}</span>
        <ChevronDown className={cn("h-3 w-3 text-slate-400 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Color theme"
          className="absolute right-0 top-full z-40 mt-2 w-56 rounded-2xl border border-slate-200 bg-surface p-1.5 shadow-[var(--shadow-lift)] animate-[var(--animate-pop)]"
        >
          <p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Theme</p>
          {THEME_OPTIONS.map((opt) => {
            const Icon = ICONS[opt.id];
            const selected = active === opt.id;
            return (
              <button
                key={opt.id}
                role="menuitemradio"
                aria-checked={selected}
                onClick={() => {
                  applyMode(opt.id);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm transition",
                  selected ? "bg-blue-50 font-medium text-blue-700" : "text-slate-700 hover:bg-slate-50",
                )}
              >
                <span className={cn("h-4 w-4 shrink-0 rounded-full border", opt.swatch)} />
                <Icon className="h-3.5 w-3.5 shrink-0 opacity-75" />
                <span className="min-w-0 flex-1">
                  <span className="block leading-tight">{opt.label}</span>
                  <span className="block text-[11px] font-normal text-slate-400">{opt.hint}</span>
                </span>
                {selected && <Check className="h-3.5 w-3.5 shrink-0 text-blue-600" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
