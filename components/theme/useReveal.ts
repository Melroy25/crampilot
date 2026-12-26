"use client";
// Plays .reveal entrance animations when an element scrolls into view (not all at page load).
// Content is only hidden once this has run (html.reveal-ready), so nothing disappears without JS.
// An element is only marked after React has hydrated it, so its class never differs from the server HTML.
import { useEffect } from "react";

const hydrated = (el: Element) => Object.keys(el).some((k) => k.startsWith("__reactFiber"));

export function useReveal() {
  useEffect(() => {
    const root = document.documentElement;
    const started = Date.now();
    const watched = new WeakSet<Element>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.05 },
    );
    let waiting = false;
    const scan = () => {
      waiting = false;
      document.querySelectorAll(".reveal:not(.in)").forEach((el) => {
        if (watched.has(el)) return;
        // Not hydrated yet: look again shortly (after 5 s, stop waiting).
        if (!hydrated(el) && Date.now() - started < 5000) return void (waiting = true);
        watched.add(el);
        io.observe(el);
      });
      if (waiting) setTimeout(scan, 120);
    };
    scan();
    root.classList.add("reveal-ready");
    let t: ReturnType<typeof setTimeout> | undefined;
    const mo = new MutationObserver(() => {
      clearTimeout(t);
      t = setTimeout(scan, 50);
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
      clearTimeout(t);
    };
  }, []);
}
