"use client";
// Autonomy switch shown in the shared header while in the workspace.
import { Bot, Lock, Users } from "lucide-react";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";
import type { AutonomyMode } from "@/types/workspace";
import { cn } from "@/lib/utils";

const MODES: { id: AutonomyMode; label: string; icon: typeof Lock; hint: string }[] = [
  { id: "human_control", label: "Human", icon: Lock, hint: "Every AI change waits for your approval" },
  { id: "collaborative", label: "Collab", icon: Users, hint: "Small, safe additions apply automatically — everything else waits" },
  { id: "supervised", label: "Auto", icon: Bot, hint: "AI applies changes itself — pauses on risky ones or your own edits" },
];

export function AutonomySwitch() {
  const autonomy = useWorkspaceStore((s) => s.autonomy);
  const setAutonomy = useWorkspaceStore((s) => s.setAutonomy);
  return (
    <div className="flex rounded-full border border-slate-200 bg-slate-50 p-0.5" role="radiogroup" aria-label="Control mode">
      {MODES.map((m) => (
        <button
          key={m.id}
          role="radio"
          aria-checked={autonomy === m.id}
          title={m.hint}
          onClick={() => setAutonomy(m.id)}
          className={cn(
            "flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium transition-all",
            autonomy === m.id ? "bg-blue-600 text-white shadow-sm shadow-blue-600/30" : "text-slate-600 hover:text-slate-900",
          )}
        >
          <m.icon className="h-3 w-3" />
          <span className="hidden sm:inline">{m.label}</span>
        </button>
      ))}
    </div>
  );
}
