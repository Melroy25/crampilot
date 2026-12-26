import Link from "next/link";
import { ArrowRight, CheckCircle2, ChevronRight, HelpCircle, Layers, Sparkles } from "lucide-react";
import { TopNav } from "@/components/TopNav";
import { FEATURES, FAQ, OVERVIEW, WORKFLOW } from "@/lib/guide";

export default function GuidePage() {
  return (
    <div className="min-h-screen">
      <TopNav />
      <main className="mx-auto grid max-w-6xl gap-8 px-4 py-8 sm:px-6 sm:py-10 lg:grid-cols-[220px_1fr]">
        <nav className="hidden lg:block" aria-label="Guide navigation">
          <div className="sticky top-24 space-y-1 text-sm">
            <a href="#overview" className="block rounded-lg px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100">
              Overview
            </a>
            <a href="#workflow" className="block rounded-lg px-2.5 py-1.5 text-slate-600 hover:bg-slate-100">
              How it works
            </a>
            <div className="pb-1 pt-3 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Capabilities</div>
            {FEATURES.map((f) => (
              <a key={f.id} href={`#${f.id}`} className="block truncate rounded-lg px-2.5 py-1.5 text-slate-600 hover:bg-slate-100">
                {f.title}
              </a>
            ))}
            <a href="#faq" className="block rounded-lg px-2.5 py-1.5 text-slate-600 hover:bg-slate-100">
              FAQ
            </a>
          </div>
        </nav>

        <div className="min-w-0 space-y-8">
          <header className="reveal">
            <h1 className="text-3xl font-bold tracking-tight text-slate-900">Guide</h1>
            <p className="mt-1 text-sm text-slate-500">What this workspace is and everything you can do with your PDFs.</p>
          </header>

          <nav className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 lg:hidden" aria-label="Guide sections">
            {[{ id: "overview", title: "Overview" }, { id: "workflow", title: "How it works" }, ...FEATURES, { id: "faq", title: "FAQ" }].map((f) => (
              <a key={f.id} href={`#${f.id}`} className="shrink-0 whitespace-nowrap rounded-full border border-slate-200 bg-surface px-3 py-1 text-xs text-slate-600">
                {f.title}
              </a>
            ))}
          </nav>

          <section id="overview" className="reveal scroll-mt-24 rounded-3xl border border-slate-200/80 bg-surface p-6 shadow-[var(--shadow-soft)]">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-600">
              <Sparkles className="h-3.5 w-3.5" /> Overview
            </div>
            <h2 className="mt-1.5 text-xl font-semibold text-slate-900">{OVERVIEW.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{OVERVIEW.summary}</p>
            <ul className="mt-4 grid gap-2 sm:grid-cols-3">
              {OVERVIEW.highlights.map((item) => (
                <li key={item} className="flex items-start gap-2 rounded-2xl border border-slate-100 bg-slate-50/70 p-3 text-xs leading-relaxed text-slate-700">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>

          <section id="workflow" className="reveal scroll-mt-24">
            <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-slate-900">
              <Layers className="h-4 w-4 text-blue-600" /> How it works
            </h2>
            <ol className="grid gap-3 md:grid-cols-2">
              {WORKFLOW.map((w, i) => (
                <li key={w.step} className="flex gap-3 rounded-2xl border border-slate-200/80 bg-surface p-4 shadow-[var(--shadow-soft)]">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-blue-600 text-xs font-bold text-white">{i + 1}</span>
                  <span>
                    <span className="block text-sm font-semibold text-slate-900">
                      {w.step} <span className="font-normal text-slate-400">· {w.where}</span>
                    </span>
                    <span className="mt-0.5 block text-sm text-slate-600">{w.detail}</span>
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <div className="space-y-4">
            {FEATURES.map((f) => (
              <section key={f.id} id={f.id} className="reveal scroll-mt-24 rounded-3xl border border-slate-200/80 bg-surface p-5 shadow-[var(--shadow-soft)] sm:p-6">
                <span className="inline-block rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                  {f.category}
                </span>
                <h2 className="mt-2 text-lg font-semibold text-slate-900">{f.title}</h2>
                <p className="mt-1 text-sm text-slate-600">{f.summary}</p>
                <ul className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-sm text-slate-700">
                  {f.capabilities.map((c) => (
                    <li key={c} className="flex gap-2">
                      <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-blue-500" />
                      <span>{c}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>

          <section id="faq" className="reveal scroll-mt-24">
            <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-slate-900">
              <HelpCircle className="h-4 w-4 text-slate-500" /> Frequently asked questions
            </h2>
            <div className="space-y-2.5">
              {FAQ.map((f) => (
                <div key={f.q} className="rounded-2xl border border-slate-200/80 bg-surface p-4 text-sm shadow-[var(--shadow-soft)]">
                  <p className="font-medium text-slate-900">{f.q}</p>
                  <p className="mt-1 text-slate-600">{f.a}</p>
                </div>
              ))}
            </div>
          </section>

          <div className="flex justify-center pb-6">
            <Link href="/" className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-blue-500">
              Open Library <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
