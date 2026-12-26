"use client";
// Shared top navigation bar: optional control switch on the left, links in the center, theme, settings & fullscreen on the right.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Maximize2, Menu, Minimize2, Settings, SlidersHorizontal, X, Zap } from "lucide-react";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/", label: "Library" },
  { href: "/workspace", label: "Workspace" },
  { href: "/docs", label: "Guide" },
];

export function TopNav({ right, wide = false }: { right?: ReactNode; wide?: boolean }) {
  const path = usePathname();
  const openSettings = useWorkspaceStore((s) => s.setSettingsOpen);
  const [menu, setMenu] = useState(false);
  const [fs, setFs] = useState(false);
  const hadNativeFs = useRef(false);

  useEffect(() => setMenu(false), [path]);

  const enterFullscreen = useCallback(() => {
    setFs(true);
    setMenu(false);
    try {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } catch {
      /* fullscreen API optional */
    }
  }, []);

  const exitFullscreen = useCallback(() => {
    setFs(false);
    hadNativeFs.current = false;
    try {
      if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      if (document.fullscreenElement) {
        hadNativeFs.current = true;
        setFs(true);
      } else if (hadNativeFs.current) {
        hadNativeFs.current = false;
        setFs(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && fs) exitFullscreen();
    };
    document.addEventListener("fullscreenchange", onFsChange);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      window.removeEventListener("keydown", onKey);
    };
  }, [fs, exitFullscreen]);

  const isActive = (href: string) => (href === "/" ? path === "/" || path.startsWith("/library") : path.startsWith(href));

  if (fs) {
    return (
      <button
        onClick={exitFullscreen}
        aria-label="Exit fullscreen"
        title="Exit fullscreen (Esc)"
        className="fixed bottom-3 right-3 z-40 flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-surface/90 px-2.5 py-1 text-xs font-medium text-slate-600 shadow-sm backdrop-blur transition hover:text-slate-900 lg:bottom-auto lg:top-2"
      >
        <Minimize2 className="h-3.5 w-3.5" />
        <span>Exit · Esc</span>
      </button>
    );
  }

  return (
    <header className="sticky top-0 z-30 shrink-0 border-b border-slate-200/70 bg-surface/80 backdrop-blur-xl">
      <div className={cn("flex h-12 items-center justify-between gap-3 md:grid md:grid-cols-[1fr_auto_1fr] md:gap-4", wide ? "px-4 sm:px-5" : "mx-auto max-w-7xl px-4 sm:px-6")}>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setMenu(!menu)}
            aria-label={menu ? "Close menu" : "Open menu"}
            aria-expanded={menu}
            className="grid h-8 w-8 place-items-center rounded-xl border border-slate-200 text-slate-600 md:hidden"
          >
            {menu ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
          {right ? (
            <div className="hidden md:block">{right}</div>
          ) : (
            <Link href="/" className="hidden items-center gap-2 md:flex">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-amber-500 text-slate-950 shadow-sm shadow-amber-500/30">
                <Zap className="h-4 w-4 fill-slate-950" />
              </span>
              <span className="text-sm font-bold tracking-tight text-slate-900">
                Cram<span className="text-amber-600">Pilot</span>
              </span>
            </Link>
          )}
        </div>

        <nav className="hidden items-center justify-center gap-1 md:flex">
          {LINKS.map((l) => {
            const active = isActive(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                className={cn("relative rounded-full px-3 py-1 text-[13px] transition-colors", active ? "font-medium text-blue-700" : "text-slate-600 hover:text-slate-900")}
              >
                {l.label}
                {active && <span className="absolute inset-x-3 -bottom-[10px] h-0.5 rounded-full bg-blue-600" />}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center justify-end gap-1.5">
          <ThemeToggle />
          <button
            onClick={() => openSettings(true)}
            aria-label="Settings"
            className="hidden h-8 items-center gap-1.5 rounded-xl border border-slate-200 px-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 sm:flex"
          >
            <Settings className="h-3.5 w-3.5" /> <span className="hidden lg:inline">Settings</span>
          </button>
          <button
            onClick={enterFullscreen}
            aria-label="Fullscreen"
            title="Fullscreen (Esc to exit)"
            className="grid h-8 w-8 place-items-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          {right && (
            <button
              onClick={() => setMenu(!menu)}
              aria-label="Mode controls"
              className="grid h-8 w-8 place-items-center rounded-xl border border-slate-200 text-slate-600 md:hidden"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
      {menu && (
        <div className="border-t border-slate-200/70 bg-surface px-4 pb-4 pt-2 animate-[var(--animate-fade-in)] md:hidden">
          <nav className="grid gap-1">
            {LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className={cn("rounded-xl px-3 py-2 text-sm", isActive(l.href) ? "bg-blue-50 font-medium text-blue-700" : "text-slate-700 hover:bg-slate-50")}
              >
                {l.label}
              </Link>
            ))}
            <button onClick={() => (setMenu(false), openSettings(true))} className="flex items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 sm:hidden">
              <Settings className="h-4 w-4" /> Settings
            </button>
          </nav>
          {right && <div className="mt-2 flex justify-center overflow-x-auto">{right}</div>}
        </div>
      )}
    </header>
  );
}
