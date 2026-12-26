# Evaluation plan & evidence

Everything below is reproducible. The Evaluation Lab (`/eval`) computes every number live from the benchmark run or from stored session logs. Nothing is pre-filled.

## PS 6 · Ambiguity identification & resolution

**Definition of ambiguity.** A prompt is ambiguous when ≥ 2 plausible readings would change the agent's output. There are four types (`REFERENTIAL`, `LEXICAL_POLYSEMY`, `SCOPE_UNDERSPECIFIED`, `EDIT_CONFLICT`), and `NONE` covers prompts that are clear given the prompt plus explicit UI context. Precedence: edit conflict > referential > lexical > scope.

**Correct resolution.** The gate must take the expected action. *Run* for clear prompts. *Auto-resolve* when context grounds the reading, and then to the expected referent or word sense. *Clarify* when nothing grounds it or a human edit is at stake.

**Success.** Higher macro-F1 and detection F1 than a keyword baseline, a lower false-positive rate on clear prompts, and correct resolution.

**Method.** 60 hand-labeled, held-out prompts (`data/ambiguity-benchmark.json`). The classifier is trained only on template-generated prompts (`data/ambiguity-train.json`), and exact collisions are dropped. Baselines: (a) no gate (prompt-and-wait), (b) keyword rules.

**Results** (local engine, `npm run bench`, n = 60):

| System | Macro-F1 | Detection F1 [95% CI] | Clear-prompt FPR | Resolution acc. |
|---|---|---|---|---|
| No gate (prompt-and-wait) | 0.100 | 0.000 | 0.0% | 33.3% |
| Keyword rules | 0.642 | 0.747 [0.63, 0.85] | 60.0% | 51.7% |
| **Trained + context (ours)** | **0.942** | **0.951 [0.88, 0.99]** | **15.0%** | **91.7%** |

**Failure cases** (6/60, all visible in `/eval`):
- R1, R2, R9: bare pronouns in long questions ("Why does *it* get smaller…") were classified as clear, so the referential recall is 0.70.
- N2, N5, N10: "loss" or "gradient" inside clearly-ML prompts were flagged as lexical, which makes up the 3/20 clear-prompt false positives.

**Limitations.** One annotator. English only. n = 60 gives wide CIs (they are reported). Training templates and the benchmark were written by the same team, so the results may be optimistic. Calibration (ECE 0.008) is measured on in-distribution validation data only.

## PS 1 · Knowledge internalization

**Success.** Equal or higher comprehension and decision quality with lower mental workload than a plain chat over the same PDF.

**Method.** Within-subjects, two conditions (Baseline chat vs. Unified workspace) with counterbalanced order. A fixed study time, then the same auto-generated quiz in both conditions: comprehension cloze items plus applied-judgment "which claim does the source support" items. After that, raw NASA-TLX (6 subscales, 1–7) and Trust/Control (1–7).

**Metrics.** Comprehension %, decision %, raw-TLX, study time, teach-back score, and time to first insight (first teach-back ≥ 60). Groups are compared with Welch's t-test and Cohen's d. Export/import of JSON logs allows pooling across devices and third-party re-analysis.

**Limitations.** Auto-generated distractors can be easy. Self-reported workload. Order and learning effects (counterbalance them).

## PS 3 · Human-agent interaction

**Definition of "good".** Effective (proposals accepted, fewer rework turns), trustworthy and controllable (Trust and Control ratings), low effort (TLX), and safe (human edits never silently overwritten).

**Metrics.** Approval/rejection ratio, auto-applied count, alternatives requested, undo/rollback counts, rework turns (both conditions), human-edit preservation (live), Trust and Control vs. the baseline.

**Invariant test.** 60 randomized AI overwrite attempts run through the real `decide()` policy and the real `guardedApply()` guard. Current result: 60/60 preserved, with 0 policy auto-applies on protected content. This is a software check, not user evidence.
