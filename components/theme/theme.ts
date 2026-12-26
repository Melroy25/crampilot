"use client";
// Color themes: Light, Dark, Reading, Midnight, Forest, plus System fallback.
// Classes on <html> are set before first paint by THEME_SCRIPT (app/layout.tsx).
import { useEffect, useState } from "react";

export type ThemeMode = "light" | "dark" | "reading" | "midnight" | "forest" | "system";
export type ThemeChoice = Exclude<ThemeMode, "system">;

export const THEME_OPTIONS: { id: ThemeChoice; label: string; hint: string; swatch: string }[] = [
  { id: "light", label: "Light", hint: "Crisp daylight", swatch: "bg-[#f6f8fb] border-slate-300" },
  { id: "dark", label: "Dark", hint: "Balanced slate", swatch: "bg-[#1e2433] border-slate-600" },
  { id: "reading", label: "Reading", hint: "Warm paper", swatch: "bg-[#f4eee1] border-[#c5b69d]" },
  { id: "midnight", label: "Midnight", hint: "Deep indigo night", swatch: "bg-[#070a12] border-[#324370]" },
  { id: "forest", label: "Forest", hint: "Calm deep pine", swatch: "bg-[#091311] border-[#35574f]" },
];

const VALID = new Set<ThemeMode>(["light", "dark", "reading", "midnight", "forest", "system"]);
const KEY = "kf:theme";
const EVT = "kf:theme-change";

/** Runs inline in <head>: no flash of the wrong theme. */
export const THEME_SCRIPT = `(function(){try{var m=JSON.parse(localStorage.getItem("${KEY}")||'"system"');var r=document.documentElement.classList;var dark=m==="dark"||m==="midnight"||m==="forest"||(m!=="light"&&m!=="reading"&&matchMedia("(prefers-color-scheme: dark)").matches);r.toggle("dark",dark);r.toggle("reading",m==="reading");r.toggle("midnight",m==="midnight");r.toggle("forest",m==="forest");}catch(e){}})();`;

export function readMode(): ThemeMode {
  try {
    const m = JSON.parse(localStorage.getItem(KEY) ?? '"system"') as ThemeMode;
    return VALID.has(m) ? m : "system";
  } catch {
    return "system";
  }
}

export function resolveTheme(mode: ThemeMode, systemDark: boolean): ThemeChoice {
  if (mode === "system") return systemDark ? "dark" : "light";
  return mode;
}

function applyClasses(mode: ThemeMode) {
  const dark = mode === "dark" || mode === "midnight" || mode === "forest" || (mode === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  const cl = document.documentElement.classList;
  cl.toggle("dark", dark);
  cl.toggle("reading", mode === "reading");
  cl.toggle("midnight", mode === "midnight");
  cl.toggle("forest", mode === "forest");
}

export function applyMode(mode: ThemeMode) {
  try {
    localStorage.setItem(KEY, JSON.stringify(mode));
  } catch {
    /* storage blocked */
  }
  const root = document.documentElement;
  root.classList.add("theme-switching");
  applyClasses(mode);
  window.dispatchEvent(new Event(EVT));
  setTimeout(() => root.classList.remove("theme-switching"), 300);
}

/** Reactive active theme (reads stored mode + resolves "system"). */
export function useThemeMode(): { mode: ThemeMode; active: ThemeChoice } {
  const [state, setState] = useState<{ mode: ThemeMode; active: ThemeChoice }>({ mode: "light", active: "light" });
  useEffect(() => {
    const sync = () => {
      const m = readMode();
      const sysDark = matchMedia("(prefers-color-scheme: dark)").matches;
      setState({ mode: m, active: resolveTheme(m, sysDark) });
    };
    sync();
    const mo = new MutationObserver(sync);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    window.addEventListener(EVT, sync);
    window.addEventListener("storage", sync);
    return () => {
      mo.disconnect();
      window.removeEventListener(EVT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return state;
}

/** True while a dark-based theme is showing. */
export function useIsDark() {
  const { active } = useThemeMode();
  return active === "dark" || active === "midnight" || active === "forest";
}

/** Keeps "system" in step with the OS setting while the app is open. */
export function useSystemThemeSync() {
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const on = () => readMode() === "system" && applyClasses("system");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
}
