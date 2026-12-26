<div align="center">

# CramPilot ⚡

**Your Last-Minute AI Study & Exam Helper — Local-First PDF Mastery, Ambiguity-Aware AI & Human-in-Control Learning**

![CramPilot Cover](docs/cover.jpg)

[![Showcase Video](https://img.shields.io/badge/Watch-Showcase_Video-F59E0B?style=for-the-badge&logo=youtube&logoColor=11100E)](docs/crampilot_showcase.mp4)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![React 19](https://img.shields.io/badge/React-19-38BDF8?style=for-the-badge&logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org)

</div>

---

## Why CramPilot?

Cramming from 200-page PDFs or messy handwritten notes the night before an exam fails when you rely on passive reading or generic chatbots that guess blindly and overwrite your edits. **CramPilot** runs completely **local-first in your browser** (zero accounts, zero cloud lock-in, works out of the box with **zero API keys**) and unifies four engineering tracks:

| Track | Problem & Solution | Verified Metric / Behavior |
| :--- | :--- | :--- |
| **PS 1 · Rapid Knowledge Internalization** | Dense PDFs take too long to digest passively. Parses PDFs on-device (`pdfjs-dist` + `tesseract.js` OCR) into a **5-stage active learning loop** with exact `PDF p.` citations. | Concept Map (`@xyflow/react`) → Scaffolding → Worked Examples → Teach-Back Recall → Leitner Spaced Flashcards |
| **PS 3 · Human–Agent Interaction** | AI assistants silently overwrite manual edits. Explicit **Human / Collab / Auto** modes, human-owned edit locks, reversible **Proposal** cards, and Snapshot Timeline (`Ctrl+Z`/`Ctrl+Shift+Z`). | **60/60** randomized overwrite attempts preserved in live invariant test |
| **PS 4 · Behaviour-Adaptive UI & Style Learning** | Static UIs ignore friction and formatting preference. Passive sensors detect rage/dead clicks, near misses, and scroll thrash; a **Bayesian style model** learns bullets/steps/prose/length preferences from feedback. | Transparent, reversible adaptations + resettable style profile |
| **PS 6 · Ambiguity Detection & Resolution** | Vague prompts (*"explain this"*, *"make it shorter"*) or edit conflicts cause hallucinations. A trained **5-class classifier** gates every prompt before execution (`NONE`, `REFERENTIAL`, `LEXICAL_POLYSEMY`, `SCOPE_UNDERSPECIFIED`, `EDIT_CONFLICT`). | **`0.942` Macro-F1** · **`0.951` Detection F1** · **`91.7%` Resolution Acc.** · **`15.0%` Clear FPR** *(n = 60)* |

---

## Verified Benchmark (`npm run bench`, n = 60)

| System | Macro-F1 | Detection F1 [95% CI] | Clear-Prompt FPR | Resolution Accuracy |
| :--- | :---: | :---: | :---: | :---: |
| No gate (prompt-and-wait) | `0.100` | `0.000 [0.00, 0.00]` | `0.0%` | `33.3%` |
| Keyword rules baseline | `0.642` | `0.747 [0.63, 0.85]` | `60.0%` | `51.7%` |
| **CramPilot trained + context** | **`0.942`** | **`0.951 [0.88, 0.99]`** | **`15.0%`** | **`91.7%`** |

> Reproducible live inside the in-app **Evaluation Lab** (`/eval`, accessible from Settings), alongside Welch's t-test session comparisons and NASA-TLX workload tracking.

---

## Core Features

- **Local-First PDF Library (`/`):** Upload typed, scanned, or handwritten PDFs; organize into folders; search titles and key phrases; export extracted JSON; re-scan documents anytime.
- **5-Stage Study Canvas (`/workspace`):** Interactive Visual Concept Map (`@xyflow/react`), Progressive Scaffolding (Skeleton / Mechanism / Nuance), Worked Examples with prediction checks, scored Teach-Back recall, and Spaced Recall flashcards.
- **Multi-Thread Chat & Source Viewer:** Separate chat threads per PDF, `@` mentions, `/amb` ambiguity toggle, voice dictation & read-aloud, and click-to-highlight `PDF p.` citation viewer.
- **On-Device & Cross-Checked OCR:** Runs `tesseract.js` locally (Private mode) or cross-checked with AI vision (optional free-tier Gemini / Groq / xAI keys).
- **5 Curated Themes & Fullscreen:** Light, Dark, warm **Reading** paper, Midnight, and Forest palettes + distraction-free Fullscreen (`Esc` to exit).

---

## Quick Start

```bash
npm install
npm run dev
```

Open **`http://localhost:3000`**. Everything works immediately in **Local / Mock** mode with **zero API keys required**.

Optional live AI upgrade: copy `.env.example` to `.env.local` and supply `GEMINI_API_KEY`, `GROQ_API_KEY`, or `XAI_API_KEY` (or paste per-session inside **Settings → Advanced · AI provider**).

| Script | Description |
| :--- | :--- |
| `npm run dev` | Start Next.js 15 dev server |
| `npm run lint` | TypeScript strict check (`tsc --noEmit`) |
| `npm run bench` | Run 60-prompt PS 6 ambiguity benchmark |
| `npm run train` | Retrain the PS 6 ambiguity classifier |
| `npm run build` | Build optimized production bundle |

---

## Credits

Rebranded, verified, and packaged as **CramPilot** — built on the **KnowFlow × Nexus** (`Keerthana857/Exam_Feature`) Next.js 15 study workspace architecture.
