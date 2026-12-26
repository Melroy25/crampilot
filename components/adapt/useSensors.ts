"use client";
// Watches clicks and scrolling (never typed text) and turns friction into small, undoable UI changes.
import { useEffect } from "react";
import { RULES, ThrashMeter, biggerText, countRecent, isRage, isSmall, smallerText, type Click, type Sensed } from "@/lib/adapt/rules";
import { useWorkspaceStore } from "@/store/useWorkspaceStore";
import { useAdapt, type AdaptEntry } from "./useAdapt";
import { chipOf, controlOf, ignored, isDisabled, keyOf, labelOf, nearestControl, regionOf, textBlockOf } from "./dom";

export interface Overlays {
  pulse: (x: number, y: number, label: Sensed) => void;
  ring: (rect: DOMRect) => void;
  jump: (el: HTMLElement) => void;
}

const REGION_NAME: Record<string, string> = { chat: "chat", canvas: "study notes", panel: "side panel" };
const quote = (s: string) => `“${s.length > 28 ? `${s.slice(0, 27)}…` : s}”`;

/** Also written to the PS3 timeline, so behaviour changes are audited like any other AI action. */
function audit(change: string) {
  const ws = useWorkspaceStore.getState();
  if (ws.study) ws.log("ui_adapted", change, "ai");
}

/** PS3 link: in Human-control mode the app asks first; otherwise it applies and offers Undo. */
function propose(entry: Omit<AdaptEntry, "id" | "at">, apply: () => void, undo: () => void, question: string) {
  const a = useAdapt.getState();
  const commit = () => {
    apply();
    const id = a.record(entry);
    audit(entry.change);
    return id;
  };
  if (useWorkspaceStore.getState().autonomy === "human_control") {
    a.showToast({ id: `${Date.now()}`, sensed: entry.sensed, text: question, apply: () => void commit() });
    return;
  }
  const id = commit();
  a.showToast({ id, sensed: entry.sensed, text: entry.change, undo: () => (undo(), useAdapt.getState().markUndone(id)) });
}

function inform(entry: Omit<AdaptEntry, "id" | "at">) {
  const a = useAdapt.getState();
  const id = a.record(entry);
  a.showToast({ id, sensed: entry.sensed, text: entry.change });
}

export function useSensors(o: Overlays) {
  useEffect(() => {
    let clicks: Click[] = [];
    let misses: { t: number; key: string }[] = [];
    let deads: { t: number; key: string }[] = [];
    let taps: { t: number; el: HTMLElement }[] = [];
    const meters = new WeakMap<Element, ThrashMeter>();
    const lastJump = new WeakMap<Element, number>();
    const xray = (x: number, y: number, s: Sensed) => useAdapt.getState().xray && o.pulse(x, y, s);

    const enlarge = (el: HTMLElement, sensed: Sensed, trigger: string) => {
      const key = keyOf(el);
      const a = useAdapt.getState();
      if (a.controls.includes(key) || a.blocked.includes(key)) return;
      const label = quote(labelOf(el));
      propose(
        { kind: "enlarge", sensed, key, trigger, change: `Made ${label} bigger and easier to hit` },
        () => useAdapt.getState().addControl(key),
        () => useAdapt.getState().removeControl(key),
        `${label} seems hard to hit. Make it bigger?`,
      );
    };

    const enlargeText = (block: HTMLElement) => {
      const region = regionOf(block);
      const name = region?.dataset.adaptRegion;
      if (name) {
        const a = useAdapt.getState();
        const cur = a.regions[name] ?? 1;
        const next = biggerText(cur);
        if (!next || a.blocked.includes(`region:${name}`)) return;
        const where = REGION_NAME[name] ?? name;
        propose(
          { kind: "text", sensed: "Text taps", key: name, trigger: `Clicked the same text ${RULES.textClicks}× in a row`, change: `Made the ${where} text bigger (${Math.round(next * 100)}%)` },
          () => useAdapt.getState().setRegion(name, next),
          () => useAdapt.getState().setRegion(name, smallerText(next)),
          `Having trouble reading the ${where}? Make the text bigger?`,
        );
        return;
      }
      const cur = Number(block.dataset.adaptZoom || 1);
      const next = biggerText(cur);
      if (!next) return;
      const set = (s: number) => {
        block.dataset.adaptZoom = String(s);
        block.style.zoom = s === 1 ? "" : String(s);
      };
      propose(
        { kind: "text", sensed: "Text taps", key: "", trigger: `Clicked the same text ${RULES.textClicks}× in a row`, change: `Made this text bigger (${Math.round(next * 100)}%)` },
        () => set(next),
        () => set(cur),
        "Having trouble reading this? Make the text bigger?",
      );
    };

    const point = (chip: HTMLElement) => {
      const r = chip.getBoundingClientRect();
      const near = nearestControl(r.left + r.width / 2, r.top + r.height / 2, RULES.pointRadius);
      const label = quote(labelOf(chip));
      const trigger = `Clicked ${label} ${RULES.deadNeeded}× but it isn't a button`;
      if (near && !chip.contains(near.el)) {
        o.ring(near.rect);
        inform({ kind: "point", sensed: "Dead click", key: "", trigger, change: `${label} is a label — highlighted the button next to it: ${quote(labelOf(near.el))}` });
      } else inform({ kind: "point", sensed: "Dead click", key: "", trigger, change: `${label} is just a label, not a button` });
    };

    const explain = (el: HTMLElement) => {
      const why = el.getAttribute("data-adapt-reason") || el.getAttribute("title");
      const label = quote(labelOf(el));
      inform({
        kind: "explain", sensed: "Rage click", key: "", trigger: `Clicked ${label} ${RULES.rageCount}× fast while it was off`,
        change: `${label} is turned off right now. ${why && why !== labelOf(el) ? why : "It turns on once the step before it is done."}`,
      });
    };

    const onClick = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!useAdapt.getState().on || !e.isTrusted || !e.isPrimary || e.button !== 0 || !target || ignored(target)) return;
      const t = e.timeStamp;
      const { clientX: x, clientY: y } = e;
      const control = controlOf(target);
      const click: Click = { t, x, y, key: control ? keyOf(control) : null };
      const rage = isRage(clicks, click);
      clicks = [...clicks.filter((c) => t - c.t <= RULES.rageMs), click].slice(-6);

      if (control) {
        if (!rage) return;
        clicks = [];
        xray(x, y, "Rage click");
        if (isDisabled(control)) explain(control);
        else enlarge(control, "Rage click", `Clicked ${quote(labelOf(control))} ${RULES.rageCount}× in under a second`);
        return;
      }
      // A label was aimed at, even when a real button sits close by (same rule as AttuneUI).
      const chip = chipOf(target);
      if (chip) {
        const key = keyOf(chip);
        deads = [...deads, { t, key }].slice(-20);
        xray(x, y, "Dead click");
        if (countRecent(deads, key, t, RULES.deadWindowMs) >= RULES.deadNeeded) {
          deads = deads.filter((d) => d.key !== key);
          point(chip);
        }
        return;
      }
      const near = nearestControl(x, y, RULES.halo);
      if (near && isSmall(near.rect.width, near.rect.height)) {
        const key = keyOf(near.el);
        misses = [...misses, { t, key }].slice(-20);
        xray(x, y, "Near miss");
        if (countRecent(misses, key, t, RULES.missWindowMs) >= RULES.missNeeded) {
          misses = misses.filter((m) => m.key !== key);
          enlarge(near.el, "Near miss", `Just missed ${quote(labelOf(near.el))} ${RULES.missNeeded}×`);
        }
        return;
      }
      const block = textBlockOf(target);
      if (!block) return;
      taps = [...taps.filter((p) => t - p.t <= RULES.textMs && p.el === block), { t, el: block }];
      if (taps.length >= 2) xray(x, y, "Text taps");
      if (taps.length >= RULES.textClicks) {
        taps = [];
        getSelection()?.removeAllRanges();
        enlargeText(block);
      }
    };

    const onScroll = (e: Event) => {
      if (!useAdapt.getState().on) return;
      const el = (e.target === document ? document.scrollingElement : e.target) as HTMLElement | null;
      if (!el || ignored(el) || el.scrollHeight < el.clientHeight + 300) return;
      let m = meters.get(el);
      if (!m) meters.set(el, (m = new ThrashMeter(el.scrollTop)));
      if (!m.push(el.scrollTop, e.timeStamp)) return;
      if (e.timeStamp - (lastJump.get(el) ?? -1e9) < 15_000) return;
      lastJump.set(el, e.timeStamp);
      const r = el.getBoundingClientRect();
      xray(r.left + r.width / 2, r.top + Math.min(r.height / 2, 300), "Scroll thrash");
      o.jump(el);
      useAdapt.getState().record({ kind: "jump", sensed: "Scroll thrash", key: "", trigger: "Scrolled up and down quickly", change: "Showed Top / End buttons to jump straight there" });
    };

    // pointerdown, not click: disabled buttons never fire click, and this runs before the page reacts.
    document.addEventListener("pointerdown", onClick, true);
    document.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("pointerdown", onClick, true);
      document.removeEventListener("scroll", onScroll, true);
    };
  }, [o]);
}
