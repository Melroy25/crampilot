// PS4 bridge — behaviour-adaptive UI, ported from AttuneUI's friction engine.
// Pure TS (no React/DOM): the thresholds and the "what did this click mean" rules.

export const RULES = {
  rageCount: 3, // clicks…
  rageMs: 1000, // …within this long…
  rageRadius: 40, // …this close together
  halo: 24, // a non-click this close to a control is a near miss
  small: 44, // controls under this size count as hard to hit
  missNeeded: 2, // near misses on one control before it grows
  missWindowMs: 30_000,
  deadNeeded: 2, // dead clicks on one label before we point at the real button
  deadWindowMs: 6_000,
  pointRadius: 180, // how far to look for the real button
  textClicks: 4, // clicks on one text block (a triple click selects text, so 4)
  textMs: 2_500,
  thrashReversals: 4, // scroll direction changes…
  thrashMs: 2_000, // …within this long
  thrashMinPx: 12, // ignore jitter
} as const;

export const TEXT_STEPS = [1, 1.125, 1.25, 1.375] as const;

export interface Click {
  t: number;
  x: number;
  y: number;
  key: string | null; // control or block that was hit
}

export type Sensed = "Rage click" | "Dead click" | "Near miss" | "Text taps" | "Scroll thrash";

/** 3 clicks within 1 s inside 40 px, counting this one. */
export function isRage(earlier: Click[], c: Click): boolean {
  const near = earlier.filter((e) => c.t - e.t <= RULES.rageMs && Math.hypot(e.x - c.x, e.y - c.y) <= RULES.rageRadius);
  return near.length >= RULES.rageCount - 1;
}

/** How many recent events share this key inside the window (this one included). */
export function countRecent(events: { t: number; key: string }[], key: string, now: number, windowMs: number): number {
  return events.filter((e) => e.key === key && now - e.t <= windowMs).length;
}

/** Shortest distance from a point to a rectangle (0 inside). */
export function distanceToRect(x: number, y: number, r: { left: number; top: number; right: number; bottom: number }): number {
  const dx = Math.max(r.left - x, 0, x - r.right);
  const dy = Math.max(r.top - y, 0, y - r.bottom);
  return Math.hypot(dx, dy);
}

export const isSmall = (w: number, h: number) => w < RULES.small || h < RULES.small;

/** Next text size step, or null at the largest. */
export function biggerText(scale: number): number | null {
  const i = TEXT_STEPS.findIndex((s) => s >= scale - 0.001);
  return TEXT_STEPS[i + 1] ?? null;
}

export function smallerText(scale: number): number {
  const i = TEXT_STEPS.findIndex((s) => s >= scale - 0.001);
  return TEXT_STEPS[Math.max(i - 1, 0)];
}

/** Scroll thrash: counts direction reversals; returns true when it fires (and resets). */
export class ThrashMeter {
  private dir = 0;
  private last = 0;
  private reversals: number[] = [];
  constructor(start: number) {
    this.last = start;
  }
  push(pos: number, t: number): boolean {
    const delta = pos - this.last;
    if (Math.abs(delta) < RULES.thrashMinPx) return false;
    this.last = pos;
    const d = Math.sign(delta);
    if (this.dir !== 0 && d !== this.dir) {
      this.reversals = [...this.reversals.filter((r) => t - r <= RULES.thrashMs), t];
      if (this.reversals.length >= RULES.thrashReversals) {
        this.reversals = [];
        this.dir = d;
        return true;
      }
    }
    this.dir = d;
    return false;
  }
}

/** Storage is untrusted: keep only what fits. */
export function parseSaved(v: unknown): { controls: string[]; regions: Record<string, number>; blocked: string[] } {
  const o = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  const strings = (x: unknown) =>
    Array.isArray(x) ? [...new Set(x.filter((s): s is string => typeof s === "string" && s.length > 0 && s.length <= 120))].slice(-40) : [];
  const regions: Record<string, number> = {};
  const r = (typeof o.regions === "object" && o.regions !== null ? o.regions : {}) as Record<string, unknown>;
  for (const [k, s] of Object.entries(r)) {
    if (/^[a-z]{2,20}$/.test(k) && TEXT_STEPS.includes(s as never) && s !== 1) regions[k] = s as number;
  }
  return { controls: strings(o.controls), regions, blocked: strings(o.blocked) };
}
