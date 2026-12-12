import {describe, expect, it} from 'vitest';
import * as fc from 'fast-check';
import {
  AttemptRecord,
  CarryMode,
  DEFAULT_CONFIG,
  DigitCount,
  DigitOption,
  Operation,
  PracticeConfig,
  ProblemGenerationError,
  buildMentalHint,
  computeAnswer,
  createSeededRng,
  doesPairSatisfyConfig,
  generateChainProblem,
  generateChoices,
  generateProblem,
  getAllowedDigitCounts,
  getDigitLength,
  hasCarryOrBorrow,
  tryGenerateChainProblem,
  tryGenerateProblem,
  validatePracticeConfig,
} from '@/lib/math-engine';

function makeConfig(overrides: Partial<PracticeConfig> = {}): PracticeConfig {
  return {
    ...DEFAULT_CONFIG,
    operations: [...DEFAULT_CONFIG.operations],
    ...overrides,
  };
}

describe('validatePracticeConfig — mathematical feasibility & explicit errors', () => {
  it('rejects empty operations with NO_OPERATIONS', () => {
    const result = validatePracticeConfig(makeConfig({operations: []}));
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === 'NO_OPERATIONS')).toBe(true);
  });

  it('rejects fixed 1-digit minus 2-digit when allowNegative is false', () => {
    const cfg = makeConfig({
      operations: ['sub'],
      digitsA: 1,
      digitsB: 2,
      allowNegative: false,
    });
    const result = validatePracticeConfig(cfg);
    expect(result.valid).toBe(false);
    expect(result.errors[0]?.code).toBe('SUBTRACTION_NEGATIVE_REQUIRED');
    expect(() => generateProblem(cfg)).toThrow(ProblemGenerationError);
  });

  it('accepts fixed 1-digit minus 2-digit when allowNegative is true', () => {
    const cfg = makeConfig({
      operations: ['sub'],
      digitsA: 1,
      digitsB: 2,
      allowNegative: true,
    });
    expect(validatePracticeConfig(cfg).valid).toBe(true);
    const problem = generateProblem(cfg, [], {seed: 'neg-ok'});
    expect(problem.digitsA).toBe(1);
    expect(problem.digitsB).toBe(2);
    expect(problem.answer).toBe(problem.a - problem.b);
    expect(problem.answer).toBeLessThan(0);
  });

  it('rejects 1-digit minus random(2..4) when allowNegative is false', () => {
    const cfg = makeConfig({
      operations: ['add', 'sub'],
      digitsA: 1,
      digitsB: 'random',
      randomMin: 2,
      randomMax: 4,
      allowNegative: false,
    });
    const result = validatePracticeConfig(cfg);
    expect(result.valid).toBe(false);
    expect(result.errors[0]?.code).toBe('SUBTRACTION_NEGATIVE_REQUIRED');
  });

  it('rejects 1-digit minus 1-digit when carryMode is with-carry', () => {
    for (const allowNegative of [false, true]) {
      const cfg = makeConfig({
        operations: ['sub'],
        digitsA: 1,
        digitsB: 1,
        carryMode: 'with-carry',
        allowNegative,
      });
      const result = validatePracticeConfig(cfg);
      expect(result.valid).toBe(false);
      expect(result.errors[0]?.code).toBe('SUBTRACTION_BORROW_IMPOSSIBLE');
      expect(tryGenerateProblem(cfg).ok).toBe(false);
    }
  });

  it('accepts 2-digit minus 1-digit with mandatory borrow and always borrows', () => {
    const cfg = makeConfig({
      operations: ['sub'],
      digitsA: 2,
      digitsB: 1,
      carryMode: 'with-carry',
      allowNegative: false,
    });
    expect(validatePracticeConfig(cfg).valid).toBe(true);
    for (let i = 0; i < 40; i++) {
      const p = generateProblem(cfg, [], {seed: `sub-borrow-${i}`});
      expect(p.a).toBeGreaterThanOrEqual(p.b);
      expect(p.digitsA).toBe(2);
      expect(p.digitsB).toBe(1);
      expect(hasCarryOrBorrow(p.a, p.b, 'sub')).toBe(true);
    }
  });

  it('satisfies rare 4-digit x 4-digit multiplication with no-carry constructively', () => {
    const cfg = makeConfig({
      operations: ['mul'],
      digitsA: 4,
      digitsB: 4,
      carryMode: 'no-carry',
    });
    expect(validatePracticeConfig(cfg).valid).toBe(true);
    for (let i = 0; i < 25; i++) {
      const p = generateProblem(cfg, [], {seed: `mul-nocarry-${i}`});
      expect(p.digitsA).toBe(4);
      expect(p.digitsB).toBe(4);
      expect(hasCarryOrBorrow(p.a, p.b, 'mul')).toBe(false);
      expect(p.answer).toBe(p.a * p.b);
    }
  });

  it('rejects Chain mode when only multiplication is selected', () => {
    const cfg = makeConfig({
      mode: 'chain',
      operations: ['mul'],
    });
    const result = validatePracticeConfig(cfg);
    expect(result.valid).toBe(false);
    expect(result.errors[0]?.code).toBe('CHAIN_OPERATION_UNSUPPORTED');
    expect(tryGenerateChainProblem(cfg).ok).toBe(false);
  });

  it('rejects Chain mode sub-only underflow when allowNegative is false', () => {
    const cfg = makeConfig({
      mode: 'chain',
      operations: ['sub'],
      digitsA: 1,
      digitsB: 2,
      chainSteps: 4,
      allowNegative: false,
    });
    const result = validatePracticeConfig(cfg);
    expect(result.valid).toBe(false);
    expect(result.errors[0]?.code).toBe('CHAIN_SUBTRACTION_UNDERFLOW');
  });

  it('generates valid non-negative sub-only Chain problems when feasible', () => {
    const cfg = makeConfig({
      mode: 'chain',
      operations: ['sub'],
      digitsA: 2,
      digitsB: 1,
      chainSteps: 5,
      allowNegative: false,
    });
    expect(validatePracticeConfig(cfg).valid).toBe(true);
    for (let i = 0; i < 20; i++) {
      const chain = generateChainProblem(cfg, {seed: `chain-sub-${i}`});
      expect(chain.steps).toHaveLength(5);
      expect(chain.steps[0].op).toBe('start');
      for (let s = 1; s < chain.steps.length; s++) {
        expect(chain.steps[s].op).toBe('sub');
        expect(chain.steps[s].runningTotal).toBeGreaterThanOrEqual(0);
      }
      expect(chain.answer).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('Deterministic seeding & reproducibility', () => {
  it('generates identical MathProblem for identical seed and config', () => {
    const cfg = makeConfig({
      operations: ['add', 'sub', 'mul'],
      digitsA: 'random',
      digitsB: 'random',
      randomMin: 1,
      randomMax: 3,
      answerMode: 'mixed',
      choiceCount: 6,
    });
    const p1 = generateProblem(cfg, [], {seed: 'repro-seed-42'});
    const p2 = generateProblem(cfg, [], {seed: 'repro-seed-42'});
    expect(p1).toEqual(p2);
  });

  it('generates identical ChainProblem for identical seed and config', () => {
    const cfg = makeConfig({
      mode: 'chain',
      operations: ['add', 'sub'],
      digitsA: 3,
      digitsB: 2,
      chainSteps: 5,
    });
    const c1 = generateChainProblem(cfg, {seed: 'chain-seed-99'});
    const c2 = generateChainProblem(cfg, {seed: 'chain-seed-99'});
    expect(c1).toEqual(c2);
  });
});

describe('Adaptive review constraint enforcement', () => {
  const mixedInvalidHistory: AttemptRecord[] = [
    {
      id: 'h1',
      a: 12,
      b: 45,
      op: 'sub',
      correctAnswer: -33,
      userAnswer: -23,
      isCorrect: false,
      skipped: false,
      durationMs: 6000,
      digitsA: 2,
      digitsB: 2,
      timestamp: 1000,
    },
    {
      id: 'h2',
      a: 11,
      b: 12,
      op: 'add',
      correctAnswer: 23,
      userAnswer: 25,
      isCorrect: false,
      skipped: false,
      durationMs: 7000,
      digitsA: 2,
      digitsB: 2,
      timestamp: 1001,
    },
    {
      id: 'h3',
      a: 4,
      b: 3,
      op: 'mul',
      correctAnswer: 12,
      userAnswer: 14,
      isCorrect: false,
      skipped: false,
      durationMs: 5500,
      digitsA: 1,
      digitsB: 1,
      timestamp: 1002,
    },
    {
      id: 'h4',
      a: 5,
      b: 9,
      op: 'sub',
      correctAnswer: -4,
      userAnswer: -3,
      isCorrect: false,
      skipped: false,
      durationMs: 8000,
      digitsA: 1,
      digitsB: 1,
      timestamp: 1003,
    },
  ];

  it('never re-surfaces history items that violate active allowNegative, digit, or carry constraints', () => {
    const cfg = makeConfig({
      operations: ['sub'],
      digitsA: 2,
      digitsB: 2,
      allowNegative: false,
      carryMode: 'with-carry',
      adaptiveFocus: true,
    });

    for (let i = 0; i < 60; i++) {
      const p = generateProblem(cfg, mixedInvalidHistory, {seed: `review-guard-${i}`});
      expect(doesPairSatisfyConfig(p.a, p.b, p.op, cfg)).toBe(true);
      expect(p.answer).toBeGreaterThanOrEqual(0);
      expect(hasCarryOrBorrow(p.a, p.b, 'sub')).toBe(true);
    }
  });

  it('re-surfaces compatible weak items when they satisfy active constraints', () => {
    const validWeakHistory: AttemptRecord[] = Array.from({length: 6}, (_, idx) => ({
      id: `ok-${idx}`,
      a: 42 + idx,
      b: 19,
      op: 'sub',
      correctAnswer: 42 + idx - 19,
      userAnswer: 0,
      isCorrect: false,
      skipped: false,
      durationMs: 6500,
      digitsA: 2,
      digitsB: 2,
      timestamp: 2000 + idx,
    }));

    const cfg = makeConfig({
      operations: ['sub'],
      digitsA: 2,
      digitsB: 2,
      allowNegative: false,
      carryMode: 'with-carry',
      adaptiveFocus: true,
    });

    let reviewHits = 0;
    for (let i = 0; i < 80; i++) {
      const p = generateProblem(cfg, validWeakHistory, {seed: `review-hit-${i}`});
      expect(doesPairSatisfyConfig(p.a, p.b, p.op, cfg)).toBe(true);
      if (p.isReview) reviewHits += 1;
    }
    expect(reviewHits).toBeGreaterThan(0);
  });
});

describe('generateChoices & buildMentalHint edge cases', () => {
  it('handles answer = 0, negative answers, and 4-digit x 4-digit products cleanly', () => {
    const cases: Array<[number, number, Operation, number, 4 | 6, boolean]> = [
      [5, 5, 'sub', 0, 4, false],
      [5, 5, 'sub', 0, 6, false],
      [12, 57, 'sub', -45, 6, true],
      [9999, 9999, 'mul', 99_980_001, 6, false],
      [2, 3, 'add', 5, 6, false],
    ];

    for (const [a, b, op, answer, count, allowNeg] of cases) {
      const choices = generateChoices(
        a,
        b,
        op,
        answer,
        count,
        allowNeg,
        createSeededRng(`${a}-${b}-${op}-${count}`),
      );
      expect(choices).toHaveLength(count);
      expect(new Set(choices).size).toBe(count);
      expect(choices.filter((c) => c === answer)).toHaveLength(1);
      if (!allowNeg && answer >= 0) {
        expect(choices.every((c) => c >= 0)).toBe(true);
      }
      if (Math.abs(answer) >= 25) {
        const expectedLastDigit = Math.abs(answer) % 10;
        for (const c of choices) {
          if (Math.sign(c) === Math.sign(answer)) {
            expect(Math.abs(c) % 10).toBe(expectedLastDigit);
          }
        }
      }
    }
  });

  it('produces valid final-step hints for +, -, and x shortcuts', () => {
    const samples: Array<[number, number, Operation]> = [
      [27, 19, 'add'],
      [142, 35, 'add'],
      [7, 6, 'add'],
      [83, 29, 'sub'],
      [14, 38, 'sub'],
      [95, 42, 'sub'],
      [48, 5, 'mul'],
      [37, 9, 'mul'],
      [24, 11, 'mul'],
      [7, 234, 'mul'],
    ];

    for (const [a, b, op] of samples) {
      const answer = computeAnswer(a, b, op);
      const hint = buildMentalHint({
        id: 'hint-test',
        a,
        b,
        op,
        answer,
        choices: [answer, answer + 10, answer + 20, answer + 30],
        questionType: 'choice',
        digitsA: getDigitLength(a),
        digitsB: getDigitLength(b),
        createdAt: 0,
      });
      expect(hint.title.length).toBeGreaterThan(0);
      expect(hint.steps.length).toBeGreaterThan(0);
      const lastStep = hint.steps[hint.steps.length - 1];
      expect(lastStep.isFinal).toBe(true);
      const expectedStr = answer < 0 ? `−${Math.abs(answer)}` : String(answer);
      expect(lastStep.text).toContain(expectedStr);
    }
  });
});

describe('Property-based invariants (fast-check)', () => {
  const digitCountArb: fc.Arbitrary<DigitCount> = fc.constantFrom<DigitCount>(1, 2, 3, 4);
  const digitOptionArb: fc.Arbitrary<DigitOption> = fc.constantFrom<DigitOption>(
    1,
    2,
    3,
    4,
    'random',
  );
  const opsArb: fc.Arbitrary<Operation[]> = fc.subarray(['add', 'sub', 'mul'] as Operation[], {
    minLength: 1,
  });
  const carryModeArb: fc.Arbitrary<CarryMode> = fc.constantFrom(
    'any',
    'no-carry',
    'with-carry',
  );

  it('every valid pair configuration satisfies arithmetic, digit, sign, carry, and choice invariants', () => {
    fc.assert(
      fc.property(
        opsArb,
        digitOptionArb,
        digitOptionArb,
        digitCountArb,
        digitCountArb,
        carryModeArb,
        fc.boolean(),
        fc.constantFrom<4 | 6>(4, 6),
        fc.integer({min: 1, max: 1_000_000}),
        (operations, digitsA, digitsB, r1, r2, carryMode, allowNegative, choiceCount, seed) => {
          const randomMin = Math.min(r1, r2) as DigitCount;
          const randomMax = Math.max(r1, r2) as DigitCount;
          const cfg = makeConfig({
            mode: 'relaxed',
            operations,
            digitsA,
            digitsB,
            randomMin,
            randomMax,
            carryMode,
            allowNegative,
            choiceCount,
            adaptiveFocus: false,
          });

          const validation = validatePracticeConfig(cfg);
          if (!validation.valid) {
            expect(() => generateProblem(cfg, [], {seed})).toThrow(
              ProblemGenerationError,
            );
            return;
          }

          const p = generateProblem(cfg, [], {seed});
          const allowedA = getAllowedDigitCounts(digitsA, randomMin, randomMax);
          const allowedB = getAllowedDigitCounts(digitsB, randomMin, randomMax);

          expect(operations).toContain(p.op);
          expect(allowedA).toContain(p.digitsA);
          expect(allowedB).toContain(p.digitsB);
          expect(getDigitLength(p.a)).toBe(p.digitsA);
          expect(getDigitLength(p.b)).toBe(p.digitsB);
          expect(p.answer).toBe(computeAnswer(p.a, p.b, p.op));

          if (p.op === 'sub' && !allowNegative) {
            expect(p.answer).toBeGreaterThanOrEqual(0);
          }
          if (carryMode === 'with-carry') {
            expect(hasCarryOrBorrow(p.a, p.b, p.op)).toBe(true);
          }
          if (carryMode === 'no-carry') {
            expect(hasCarryOrBorrow(p.a, p.b, p.op)).toBe(false);
          }

          expect(p.choices).toHaveLength(choiceCount);
          expect(new Set(p.choices).size).toBe(choiceCount);
          expect(p.choices.filter((c) => c === p.answer)).toHaveLength(1);
          if (!allowNegative && p.answer >= 0) {
            expect(p.choices.every((c) => c >= 0)).toBe(true);
          }
        },
      ),
      {numRuns: 300},
    );
  });

  it('every valid Chain configuration satisfies running total, sign, digit, and choice invariants', () => {
    fc.assert(
      fc.property(
        opsArb,
        digitOptionArb,
        digitOptionArb,
        digitCountArb,
        digitCountArb,
        fc.constantFrom<3 | 4 | 5 | 7>(3, 4, 5, 7),
        fc.boolean(),
        fc.constantFrom<4 | 6>(4, 6),
        fc.integer({min: 1, max: 1_000_000}),
        (operations, digitsA, digitsB, r1, r2, chainSteps, allowNegative, choiceCount, seed) => {
          const randomMin = Math.min(r1, r2) as DigitCount;
          const randomMax = Math.max(r1, r2) as DigitCount;
          const cfg = makeConfig({
            mode: 'chain',
            operations,
            digitsA,
            digitsB,
            randomMin,
            randomMax,
            chainSteps,
            allowNegative,
            choiceCount,
          });

          const validation = validatePracticeConfig(cfg);
          if (!validation.valid) {
            expect(() => generateChainProblem(cfg, {seed})).toThrow(
              ProblemGenerationError,
            );
            return;
          }

          const chain = generateChainProblem(cfg, {seed});
          const allowedA = getAllowedDigitCounts(digitsA, randomMin, randomMax);
          const allowedB = getAllowedDigitCounts(digitsB, randomMin, randomMax);

          expect(chain.steps).toHaveLength(chainSteps);
          expect(chain.steps[0].op).toBe('start');
          expect(allowedA).toContain(getDigitLength(chain.steps[0].value));

          let running = chain.steps[0].value;
          expect(chain.steps[0].runningTotal).toBe(running);

          for (let i = 1; i < chain.steps.length; i++) {
            const step = chain.steps[i];
            expect(allowedB).toContain(getDigitLength(step.value));
            if (step.op === 'add') {
              expect(operations).toContain('add');
              running += step.value;
            } else {
              expect(step.op).toBe('sub');
              expect(operations).toContain('sub');
              running -= step.value;
            }
            expect(step.runningTotal).toBe(running);
            if (!allowNegative) {
              expect(step.runningTotal).toBeGreaterThanOrEqual(0);
            }
          }

          expect(chain.answer).toBe(running);
          expect(chain.choices).toHaveLength(choiceCount);
          expect(new Set(chain.choices).size).toBe(choiceCount);
          expect(chain.choices.filter((c) => c === chain.answer)).toHaveLength(1);
          if (!allowNegative && chain.answer >= 0) {
            expect(chain.choices.every((c) => c >= 0)).toBe(true);
          }
        },
      ),
      {numRuns: 200},
    );
  });
});
