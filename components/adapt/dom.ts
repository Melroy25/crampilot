"use client";
// DOM helpers for the behaviour layer: what counts as a control, its stable key, text blocks.
import { distanceToRect } from "@/lib/adapt/rules";

export const CONTROL_SEL =
  'button,a[href],input:not([type=hidden]),textarea,select,summary,label,[role=button],[role=switch],[role=tab],[role=menuitem],[role=checkbox],[contenteditable=true]';
const TEXT_SEL = "p,li,h1,h2,h3,h4,h5,h6,blockquote,td,dd,pre,[data-adapt-text]";

export const ignored = (el: Element | null) => !!el?.closest("[data-adapt-ignore]");

/** The control under the click: a real control, or something styled to be clicked (cursor: pointer). */
export function controlOf(target: Element): HTMLElement | null {
  const real = target.closest<HTMLElement>(CONTROL_SEL);
  if (real) return real;
  let el: HTMLElement | null = target as HTMLElement;
  if (!el || getComputedStyle(el).cursor !== "pointer") return null;
  // climb to the outermost element that still shows the pointer
  while (el.parentElement && getComputedStyle(el.parentElement).cursor === "pointer" && el.parentElement !== document.body) el = el.parentElement;
  return el;
}

const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, 48);

/** Survives re-renders and reloads: the control's label, else its place in the page. */
export function keyOf(el: HTMLElement): string {
  const label = clean(el.getAttribute("aria-label")) || clean(el.getAttribute("title")) || clean(el.textContent) || clean((el as HTMLInputElement).placeholder);
  if (label) return `${el.tagName.toLowerCase()}|${label}`;
  const path: string[] = [];
  let cur: Element | null = el;
  for (let i = 0; cur && cur !== document.body && i < 6; i++) {
    const parent: Element | null = cur.parentElement;
    path.unshift(`${cur.tagName.toLowerCase()}${parent ? Array.prototype.indexOf.call(parent.children, cur) : 0}`);
    cur = parent;
  }
  return `path|${path.join(">")}`;
}

export const isDisabled = (el: HTMLElement) =>
  (el as HTMLButtonElement).disabled === true || el.getAttribute("aria-disabled") === "true";

export function visible(el: HTMLElement): DOMRect | null {
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return null;
  return r;
}

/** The closest visible control to a point, within `max` px. */
export function nearestControl(x: number, y: number, max: number): { el: HTMLElement; dist: number; rect: DOMRect } | null {
  let best: { el: HTMLElement; dist: number; rect: DOMRect } | null = null;
  for (const el of document.querySelectorAll<HTMLElement>(CONTROL_SEL)) {
    if (ignored(el) || isDisabled(el)) continue;
    const rect = visible(el);
    if (!rect) continue;
    const dist = distanceToRect(x, y, rect);
    if (dist <= max && (!best || dist < best.dist)) best = { el, dist, rect };
  }
  return best;
}

/** A paragraph-like block of reading text under the click. */
export function textBlockOf(target: Element): HTMLElement | null {
  const block = target.closest<HTMLElement>(TEXT_SEL);
  if (block && clean(block.innerText).length >= 12) return block;
  const el = target as HTMLElement;
  return el.innerText && el.innerText.trim().length >= 40 && el.children.length < 6 ? el : null;
}

/** Something that looks like a button but isn't: a short label with a pill/badge style. */
export function chipOf(target: Element): HTMLElement | null {
  let el: HTMLElement | null = target as HTMLElement;
  for (let i = 0; el && i < 3; i++, el = el.parentElement) {
    const r = el.getBoundingClientRect();
    const text = clean(el.innerText);
    if (!text || text.length > 40 || r.width > 280 || r.height > 64) continue;
    const s = getComputedStyle(el);
    const filled = s.backgroundColor !== "rgba(0, 0, 0, 0)" && s.backgroundColor !== "transparent";
    const bordered = parseFloat(s.borderTopWidth) > 0;
    if (parseFloat(s.borderTopLeftRadius) > 0 && (filled || bordered)) return el;
  }
  return null;
}

/** The named area for text size (chat, canvas, panel), if the block sits in one. */
export const regionOf = (el: Element) => el.closest<HTMLElement>("[data-adapt-region]");

export const labelOf = (el: HTMLElement) =>
  clean(el.getAttribute("aria-label")) || clean(el.getAttribute("title")) || clean(el.textContent) || clean((el as HTMLInputElement).placeholder) || "this control";
