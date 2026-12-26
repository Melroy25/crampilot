# Study Workspace — User Guide

## What this workspace is

A local-first PDF study and synthesis workspace. Your documents are parsed directly in your browser and stay on your device, turning dense textbooks, papers, and handwritten notes into interactive concept maps, layered explanations, practice prompts, and source-verified AI assistance.

- All PDFs and study notes are stored locally on your device.
- Every AI answer and suggested edit links back to the exact PDF page.
- You choose how much autonomy the AI has: Human, Collab, or Auto.

## How it works

1. **Organize & upload** (Library) — Create folders, drop in typed, scanned, or handwritten PDFs, and search or sort your collection.
2. **Study in 5 stages** (Workspace · Center) — Explore the Visual Map, unlock Scaffolding layers, step through Worked Examples, practice Teach-Back, and review with Spaced Recall.
3. **Chat & clarify** (Workspace · Chat) — Ask questions grounded in your PDFs, toggle Ambiguity (/amb) to catch unclear prompts, and customize answer style.
4. **Review & stay in control** (Workspace · Controls) — Edit any card yourself, approve or cherry-pick AI proposals, switch between Human / Collab / Auto modes, and roll back via Timeline.

## Library & Folders (Documents)

Manage your PDFs locally with fast browser-based reading and OCR support.

- Upload PDFs of any size (including large textbooks, scanned pages, and handwritten notes) without uploading the file to an external server.
- Create, rename, and delete folders to organize documents by subject or project.
- Search across titles and extracted key terms, sort by recent/name/size, export extracted page text as JSON, or re-scan any file.

## 5-Stage Study Canvas (Learning)

Move from high-level structure to active recall on one interactive canvas.

- 1. Visual Map: Interactive concept graph linking main topics and subtopics, each grounded with PDF page citations.
- 2. Scaffolding: Three progressive layers — Skeleton (core intuition), Mechanism (how it works), and Nuance (limits and edge cases).
- 3. Worked Example: Step-by-step walkthrough from the document where you predict each step before revealing the explanation.
- 4. Teach-Back: Explain concepts in your own words (typing or voice) and see which key ideas you covered or missed.
- 5. Spaced Recall: Fill-in-the-blank flashcards scheduled at 1, 3, and 7-day intervals based on your confidence.

## Document Chat, Ambiguity & Style (Assistant)

Ask questions directly against your PDFs with clear citations and adaptive formatting.

- Every answer retrieves relevant passages from your active or @-tagged PDFs and cites exact page numbers.
- Ambiguity check (/amb): Detects vague prompts or conflicting edits and either resolves them from context or asks a quick clarifying question.
- Style preferences: Automatically adapts answer length, format (bullets, steps, prose), and detail based on your feedback or explicit requests.
- Supports @ mentions for specific documents or folders, voice dictation, and read-aloud playback.

## Source Verification (Verification)

Inspect the original PDF page behind any answer, card, or suggested edit.

- Click any “PDF p.” pill to open the original PDF page in an inline viewer.
- Matching sentences are highlighted directly on the page (or shown alongside the scanned page image).
- Claim Check verifies each sentence in an AI edit proposal against your document before you approve it.

## Inspector, Proposals & Control Modes (Control)

Collaborate with the AI without ever losing ownership of your notes.

- Inspector: Click any node or card to edit it directly. Saved edits are protected so the AI cannot overwrite them without your approval.
- Control modes (top center): Choose Human (approve every change), Collab (safe additions apply automatically), or Auto (AI applies changes except risky or human-edited items).
- Proposals & Cherry-pick: View before/after diffs, pick individual sentences to keep, approve, reject, or request an alternative.
- Timeline & Undo: Browse a full history of edits and decisions, roll back to any snapshot, or use Ctrl+Z / Ctrl+Shift+Z.

## Themes & Settings (Workspace)

Tailor the look, AI connection, and privacy behavior to your preferences.

- Theme switcher (top right): Choose Light, Dark, Reading (warm paper), Midnight, or Forest palettes at any time.
- Settings: Configure scanned-PDF privacy (AI-assisted vs. strictly on-device), toggle the Ambiguity check, manage adaptive UI behavior, or connect your own AI API key.

## Frequently asked questions

- **Where are my PDFs stored?** PDF files, extracted text, folders, and study progress are stored locally in your browser (IndexedDB and localStorage).
- **Why does a scanned or handwritten PDF show “Improving text”?** Complex scanned or handwritten pages are queued and refined in the background; keep the tab open and the study canvas updates automatically as pages finish.
- **How do I rebuild a study map or re-read a PDF?** Use the refresh button on the Study Canvas to regenerate artifacts (your manual edits are preserved), or open the ⋯ menu on a Library card to Re-scan.
