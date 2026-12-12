# Technical Roadmap — HitungMas (Currently Branded `HitungMental`)

> **Living Architectural Document** — Grounded in direct repository inspection and governing the incremental transformation of HitungMas / HitungMental into a robust, adaptive, local-first **Numerical Fluency Training System**.

---

## 1. Project Objectives

HitungMas is evolving from a focused mental arithmetic practice web application (`HitungMental`) into a measurable, adaptive **Numerical Fluency Training System** designed to develop and quantify:

1. **Numerical fluency** — rapid, flexible command of number relationships rather than rote paper algorithms.
2. **Mental calculation speed** — accurate latency tracking separated from guessing and interface friction.
3. **Arithmetic accuracy** — independent measurement of first-attempt correctness vs. assisted/skipped responses.
4. **Cognitive flexibility & strategy selection** — teaching and ranking multiple mathematically valid mental strategies (left-to-right, compensation, make-ten, distributive, doubling/halving, complements).
5. **Working memory** — deliberate training via Flash Memory (equation veiling), Audio-Only mode, and Flash Anzan (running-total Chain sequences).
6. **Long-term numerical skill retention** — spaced repetition and decay-aware mastery tracking across distinct numerical skills rather than coarse operation totals.

The system must answer six core diagnostic questions deterministically (without depending on an LLM for correctness or learner assessment):
- What specific numerical skill is being tested?
- How difficult is the problem along cognitive dimensions?
- How consistently does the learner perform?
- How quickly does the learner solve comparable problems?
- Which specific skills need targeted reinforcement?
- Is the learner genuinely improving over time?

---

## 2. Current Architecture (Audited State)

### Technology Stack (Preserved)
- **Framework**: Next.js `15.4.9` (App Router, `output: 'standalone'`)
- **UI Runtime**: React `19.2.1`, React DOM `19.2.1`, TypeScript `5.9.3` (strict mode)
- **Styling**: Tailwind CSS `4.1.11` (`@tailwindcss/postcss`, `@custom-variant dark`)
- **Motion & Icons**: `motion` `12.23.24`, `lucide-react` `0.553.0`
- **Linting & Testing**: ESLint `9.39.1` (`eslint-config-next` `16.0.8`), Vitest + `fast-check` (added in Sprint 0)

### Current Module Responsibilities
- `app/layout.tsx` & `app/globals.css`: Indonesian root layout (`lang="id"`), `Plus Jakarta Sans` + `IBM Plex Mono` fonts, dual-theme light/dark base styles.
- `app/page.tsx`: Entry point rendering `<MentalMathTrainer />`.
- `components/MentalMathTrainer.tsx`: Monolithic client workspace containing the top bar, two-zone educational sandbox (interactive stage + configuration deck), Relaxed / 60s Sprint / Flash Anzan (Chain) flows, Choice (4/6 anti-guessing options) / Essay / Mixed inputs, Flash Memory veil, Indonesian Web Speech API audio, progressive `Cara Mental` hints, keyboard shortcuts, and `localStorage` lifecycle.
- `components/FluencyPanel.tsx`: Unboxed KPI strip (Total Soal, Akurasi, Runtunan Terbaik, Rata-rata Waktu), per-operation fluency cards with bottleneck detection (`Perlu Fokus`), and recent 15-item history table.
- `lib/math-engine.ts`: Deterministic problem generator, carry/borrow analyzer, anti-guessing multiple-choice distractor generator, Flash Anzan chain generator, single-path `buildMentalHint()`, and speech formatting helpers.
- `lib/storage.ts` *(Sprint 0)*: Safe, hydration-gated `localStorage` loader/writer, legacy configuration migration (`v1`/`v2` → `v3`), schema sanitization, and independent `bestStreak` persistence.
- `lib/timer.ts` *(Sprint 0)*: Monotonic `performance.now()` latency calculations and drift-free absolute-deadline Sprint 60s countdown helpers.
- `hooks/use-mobile.ts` & `lib/utils.ts`: Viewport breakpoint hook (`useSyncExternalStore`) and Tailwind class merging utility.

### Known Limitations Prior to Sprints 1–5
- **Monolithic UI component**: `MentalMathTrainer.tsx` (~2,550 lines) couples session reducer logic, timers, configuration controls, and rendering.
- **Coarse skill model**: Attempts are aggregated only by operation (`add`, `sub`, `mul`) rather than specific mental skills (e.g., `compensation`, `borrowing`, `distributive`) or multi-dimensional difficulty.
- **Single-strategy hints**: `buildMentalHint()` returns only one heuristic pathway instead of ranking multiple valid strategies by cognitive load.
- **100-item `localStorage` ceiling**: History is capped at 100 attempts in `localStorage`, preventing long-term retention modeling and multi-week progress trends.
- **Heuristic adaptive review**: Current adaptive review samples missed/slow items probabilistically (`30%`) without mastery estimation, spacing intervals, or recency decay.

---

## 3. Target Modular Architecture

The codebase will evolve incrementally—avoiding premature abstraction—toward the following domain-separated layout:

```
HitungMas/
├── app/
├── components/
│   └── ui/
├── features/
│   ├── practice/
│   │   ├── components/
│   │   ├── hooks/
│   │   └── session-reducer.ts
│   ├── dashboard/
│   └── settings/
├── engines/
│   ├── problems/       # Engine 1: Blueprints, constraints, skill tags, distractors
│   ├── strategies/     # Engine 2: Multi-strategy catalog & cognitive-load ranker
│   ├── adaptive/       # Engine 3: Mastery estimation, spacing & difficulty selection
│   └── analytics/      # Engine 4: Fluency index, consistency, retention & trends
├── domain/
│   ├── types.ts
│   └── contracts.ts
├── storage/
│   ├── indexed-db.ts
│   ├── local-settings.ts
│   └── migrations.ts
└── tests/
    ├── problems/
    ├── strategies/
    ├── adaptive/
    └── analytics/
```

---

## 4. Core Subsystem Specifications

### Engine 1: Problem Engine (`engines/problems/`)
- **Problem Blueprint System**: Structured specifications defining operation, operand digit ranges, carry/borrow constraints, sign constraints, numerical patterns (e.g., near-10, special factors), and presentation mode.
- **Multi-Dimensional Difficulty Vector**: Quantifies operand magnitude, digit count, carry/borrow count, structural shortcut availability, step count, visual/flash exposure, and time pressure.
- **Skill Taxonomy**:
  - *Addition*: `add.make-ten`, `add.compensation`, `add.left-to-right`, `add.carrying`
  - *Subtraction*: `sub.counting-up`, `sub.compensation`, `sub.complements`, `sub.borrowing`
  - *Multiplication*: `mul.special-factors`, `mul.distributive`, `mul.doubling-halving`, `mul.near-base`
  - *Future Advanced*: division, squares, near-squares, mixed operations.
- **Hard Invariants**:
  - Explicit validation errors for impossible configurations; zero silent constraint violations.
  - Independent arithmetic answer verification.
  - Seeded PRNG reproducibility (`same seed + same config => identical problem`).
  - Unique distractors with the exact correct answer appearing once and respecting sign bounds.

### Engine 2: Mental Calculation Strategy Engine (`engines/strategies/`)
- Evolves `buildMentalHint()` into a catalog of pure strategy generators (Make Ten, Compensation, Left-to-Right, Distributive, Doubling & Halving, Counting Up, Complements, Special Factors).
- For any valid problem, generates all applicable mathematically verified strategies, scores each by estimated working-memory load (step count, intermediate digit width, carry transitions), and ranks the cleanest mental route first while letting the learner inspect alternatives.

### Engine 3: Adaptive Mastery & Scheduling Engine (`engines/adaptive/`)
- Tracks per-skill mastery using deterministic probabilistic / Bayesian-style estimates (e.g., Beta-Binomial accuracy + log-normal/median latency baselines + forgetting-curve decay), separating:
  - Accuracy vs. Speed
  - Independent solves vs. Hint-assisted solves
  - Consistency (latency variance) vs. Peak speed
- Selects next problems balancing Zone of Proximal Development (new/borderline skills), spaced review of decaying skills, and confidence reinforcement—strictly respecting user-configured constraints.

### Engine 4: Fluency Analytics Engine (`engines/analytics/`)
- Pure deterministic aggregators transforming session & attempt histories into:
  - Per-skill mastery heatmaps and bottleneck diagnostics
  - Accuracy vs. speed quadrant analysis (fast-accurate, slow-accurate, fast-guessing, struggling)
  - Rolling trend comparisons (7-day / 30-day / all-time)
  - Chain/Flash Anzan working-memory span progression
  - Exportable/importable local JSON snapshots.

---

## 5. Domain Models & Contracts

### Sprint 0 Canonical Types (Existing + Hardened)
- `PracticeConfig`: User-selected operations (`'add' | 'sub' | 'mul'`), operand digits (`1 | 2 | 3 | 4 | 'random'`), random bounds, display format, mode (`'relaxed' | 'sprint60' | 'chain'`), answer mode (`'choice' | 'essay' | 'mixed'`), anti-guessing `choiceCount` (`4 | 6`), `autoSubmit`, `allowNegative`, `flashMs`, `carryMode`, `audioEnabled`, `audioOnly`, `adaptiveFocus`, `chainSteps`, `chainSpeedMs`.
- `ConfigValidationResult`: `{ valid: true; errors: [] } | { valid: false; errors: ConfigValidationError[] }` with machine-readable codes (`NO_OPERATIONS`, `SUBTRACTION_NEGATIVE_REQUIRED`, `SUBTRACTION_BORROW_IMPOSSIBLE`, `CHAIN_OPERATION_UNSUPPORTED`, `CHAIN_SUBTRACTION_UNDERFLOW`) and Indonesian user messages.
- `MathProblem` & `ChainProblem`: Deterministic arithmetic items with verified `answer`, unique `choices`, and optional seed reproducibility.
- `AttemptRecord`: Immutable attempt telemetry preserving backward compatibility with `hitungmental_history_v1` (no fabricated historical fields).

### Planned Domain Extensions (Sprints 1–4)
- `SkillId`, `DifficultyProfile`, `StrategyPlan`, `SkillMasteryState`, `PracticeSessionSummary`, `StorageSchemaVersion`.

---

## 6. Engineering Constraints

1. **Local-First & Deterministic**: All generation, validation, strategy derivation, adaptive scheduling, and analytics run locally in TypeScript with zero mandatory network or LLM dependencies.
2. **Preserve Working UX & Visual Identity**: Maintain Indonesian UI copy, crisp white + dark dual-theme styling (`@custom-variant dark`), `Plus Jakarta Sans` + `IBM Plex Mono` (`tabular-nums`), unboxed typographic metadata, Start-button session gating, and all existing cognitive training modes.
3. **Zero Silent Failure**: Impossible problem configurations return structured errors; storage hydration never overwrites persisted state; corrupted storage degrades safely to defaults without crashing.
4. **Honest Metrics & Data Integrity**: Never fabricate historical skill/hint metadata for legacy records; separate unassisted accuracy from hint-assisted attempts; keep monotonic timing distinct from wall-clock timestamps.
5. **Incremental Refactoring**: Respect small, verifiable sprint boundaries; never rewrite stable code unnecessarily.

---

## 7. Identified Risks & Mitigations

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| `localStorage` mount race overwrites user data | High (silent data loss on every reload) | **Fixed in Sprint 0**: Hydration-gated persistence effects + pure storage module tested in Vitest. |
| Impossible or rare carry/negative constraints silently violated | High (breaks mathematical trust) | **Fixed in Sprint 0**: Exact feasibility validator + constructive carry/no-carry generators + inline UI conflict warning blocking Start. |
| `setInterval` drift & inconsistent Sprint 60s wrong-answer flow | Medium (unfair Sprint scores, duplicate logs) | **Fixed in Sprint 0**: Absolute deadline countdown + `performance.now()` latency + unified Sprint auto-advance. |
| 100-item `localStorage` cap loses long-term streaks & trends | Medium (limits retention analytics) | Sprint 0 persists `bestStreak` independently; Sprint 4 migrates full attempt logs to IndexedDB with non-destructive migration. |
| Monolithic `MentalMathTrainer.tsx` slows feature iteration | Medium (regression risk in Sprints 1–5) | Incremental extraction into `features/practice/session-reducer.ts` and focused sub-components in Sprint 1–2. |
| Browser speech synthesis inconsistencies across OS/browsers | Low (audio glitches) | Keep defensive `try/catch` guards and explicit cancel on stop/mode-switch/unmount. |

---

## 8. Six-Sprint Implementation Roadmap

### Sprint 0 — Stabilization, Mathematical Correctness & Testing Foundation *(Current Scope)*
- Audit live repository and verify all persistence, math, and timer defects.
- Author permanent `TECHNICAL_ROADMAP.md`.
- Fix `localStorage` hydration race condition, legacy config fallback, and independent `bestStreak` persistence.
- Implement exact configuration feasibility validation, strict negative/carry enforcement with constructive generation, constrained adaptive review, seedable PRNG, and distractor/Chain edge-case hardening.
- Display clear inline configuration conflict warnings in UI and block Start when invalid.
- Switch to `performance.now()` response latency, absolute-deadline Sprint 60s countdown, and unified Sprint wrong-answer auto-advance for Essay & Choice.
- Introduce Vitest + `fast-check` automated test suite and `typecheck` / `test` scripts; verify `lint`, `typecheck`, `test`, and `build`.

### Sprint 1 — Modular Problem Engine & Skill Taxonomy (`engines/problems/`)
- Introduce `domain/types.ts` and `engines/problems/` with Problem Blueprints, multi-dimensional difficulty scoring, and initial skill tags for `+`, `−`, `×`.
- Extract session state transitions from `MentalMathTrainer.tsx` into `features/practice/session-reducer.ts` with pure reducer unit tests.
- Track hint usage (`hintsRevealedCount`) and attempt-level skill tags on new attempts (without mutating legacy records).

### Sprint 2 — Mental Calculation Strategy Engine (`engines/strategies/`)
- Replace single-path `buildMentalHint()` with a ranked multi-strategy catalog (Make Ten, Compensation, Left-to-Right, Distributive, Doubling/Halving, Counting Up, Complements, Special Factors).
- Add mathematical verification tests ensuring every step of every strategy evaluates truthfully to the final answer.
- Allow learners to toggle alternative strategies inside the progressive `Cara Mental` panel.

### Sprint 3 — Adaptive Mastery & Spaced Review Engine (`engines/adaptive/`)
- Implement deterministic per-skill mastery estimation (accuracy, consistency, unassisted solve ratio, speed baseline, forgetting decay).
- Replace 30% heuristic review with constraint-aware adaptive scheduling that surfaces due skills while strictly honoring active digit/carry/negative filters.
- Add simulation tests proving convergence and stability under varying learner accuracy/speed profiles.

### Sprint 4 — IndexedDB Persistence & Migration Layer (`storage/`)
- Build `storage/indexed-db.ts` and `storage/migrations.ts` to store unbounded attempt/session history locally while keeping fast synchronous settings in `localStorage`.
- Non-destructively migrate existing `hitungmental_history_v1` and `hitungmental_best_streak_v1` records on first load, plus JSON backup export/import.

### Sprint 5 — Fluency Analytics Dashboard & Advanced Arithmetic (`engines/analytics/` & `features/dashboard/`)
- Build skill-level fluency breakdowns, accuracy-vs-speed diagnostics, longitudinal trend views, and retention alerts inside the existing `#riwayat` fluency section.
- Extend Problem & Strategy Engines cleanly to optional advanced drills (exact integer division, squares, near-squares, mixed operations) behind explicit user toggles.

---

## 9. Acceptance Criteria (Sprint 0)

- [x] Permanent `TECHNICAL_ROADMAP.md` committed in repository root reflecting actual files and dependencies.
- [ ] Zero `localStorage` overwrites prior to hydration; reload preserves config, history, theme, and `bestStreak` (including streaks beyond 100 attempts).
- [ ] Every mathematically impossible configuration is explicitly rejected by `validatePracticeConfig()`, surfaced via an accessible inline warning in UI, and blocks session Start.
- [ ] Zero silent violations of `allowNegative === false`, `carryMode`, or operand digit constraints across both fresh generation and adaptive review.
- [ ] Identical seeds + configs produce identical problems; distractors are always unique, match `choiceCount`, respect sign bounds, and contain `answer` exactly once.
- [ ] Monotonic `performance.now()` latency timing and drift-free absolute-deadline Sprint 60s countdown behave consistently across Choice, Essay, Mixed, and Chain modes.
- [ ] `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` all pass cleanly with zero suppressed errors.

---

## 10. Testing Strategy

1. **Deterministic Unit Tests (`tests/`)**:
   - Configuration validation matrix covering valid and impossible combinations across `+`, `−`, `×`, fixed/random digits, `allowNegative`, `carryMode`, and `chain` mode.
   - Subtraction ordering, non-negative enforcement, carry/borrow exactness, adaptive review constraint filtering, seeded reproducibility, and `buildMentalHint` correctness.
   - Storage hydration, legacy key migration, corruption resilience, hydration-guard anti-overwrite check, and `bestStreak` reconciliation.
   - Monotonic latency calculation and absolute-deadline Sprint timer progression/expiration under simulated jumps and tab delays.
2. **Property-Based Tests (`fast-check`)**:
   - Fuzz thousands of valid `(config, seed)` inputs verifying arithmetic exactness (`a op b === answer`), exact operand digit counts, carry/borrow invariants, non-negative invariants, choice uniqueness, exact-once answer presence, and Chain running-total invariants.
3. **Static & Build Gates**:
   - `npm run typecheck` (`tsc --noEmit`)
   - `npm run lint` (`eslint .`)
   - `npm test` (`vitest run`)
   - `npm run build` (`next build`)
