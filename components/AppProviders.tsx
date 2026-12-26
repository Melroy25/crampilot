"use client";
import { useEffect, type ReactNode } from "react";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";
import { SettingsModal } from "@/components/SettingsModal";
import { AdaptiveLayer } from "@/components/adapt/AdaptiveLayer";
import { useAnswerStyle } from "@/components/style/useAnswerStyle";
import { useTrust } from "@/store/useTrust";
import { useSystemThemeSync } from "@/components/theme/theme";
import { useReveal } from "@/components/theme/useReveal";
import { resumeRefiner } from "@/lib/pdf/refiner";

export function AppProviders({ children }: { children: ReactNode }) {
  const hydrate = useWorkspaceStore((s) => s.hydrate);
  const hydrated = useWorkspaceStore((s) => s.hydrated);
  useEffect(() => hydrate(), [hydrate]);
  useSystemThemeSync();
  useReveal();
  const loadStyle = useAnswerStyle((s) => s.load);
  useEffect(() => loadStyle(), [loadStyle]);
  const loadTrust = useTrust((s) => s.load);
  useEffect(() => loadTrust(), [loadTrust]);
  // Keep improving hard-to-read pages in the background while the app is open.
  useEffect(() => {
    if (hydrated) resumeRefiner();
  }, [hydrated]);
  return (
    <>
      {children}
      <SettingsModal />
      <AdaptiveLayer />
    </>
  );
}
