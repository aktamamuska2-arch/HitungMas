export type Operation = 'add' | 'sub' | 'mul';

export type DigitCount = 1 | 2 | 3 | 4;
export type DigitOption = DigitCount | 'random';
export type DisplayFormat = 'horizontal' | 'vertical';
export type PracticeMode = 'relaxed' | 'sprint60' | 'chain';
export type AnswerMode = 'choice' | 'essay' | 'mixed';
export type CarryMode = 'any' | 'no-carry' | 'with-carry';
export type FlashDurationMs = 0 | 1500 | 2500 | 4000;

export type Rng = () => number;

export interface GenerateOptions {
  seed?: number | string;
  rng?: Rng;
  now?: number;
}

export type ConfigValidationErrorCode =
  | 'NO_OPERATIONS'
  | 'SUBTRACTION_NEGATIVE_REQUIRED'
  | 'SUBTRACTION_BORROW_IMPOSSIBLE'
  | 'CHAIN_OPERATION_UNSUPPORTED'
  | 'CHAIN_SUBTRACTION_UNDERFLOW';

export interface ConfigValidationError {
  code: ConfigValidationErrorCode;
  message: string;
  operation?: Operation;
}

export interface ConfigValidationResult {
  valid: boolean;
  errors: ConfigValidationError[];
}

export class ProblemGenerationError extends Error {
  readonly errors: ConfigValidationError[];

  constructor(errors: ConfigValidationError[]) {
    super(errors.map((e) => e.message).join(' '));
    this.name = 'ProblemGenerationError';
    this.errors = errors;
  }
}

export interface PracticeConfig {
  operations: Operation[];
  digitsA: DigitOption;
  digitsB: DigitOption;
  randomMin: DigitCount;
  randomMax: DigitCount;
  format: DisplayFormat;
  mode: PracticeMode;
  answerMode: AnswerMode;
  choiceCount: 4 | 6;
  autoSubmit: boolean;
  allowNegative: boolean;
  // Mental-math cognitive training instruments
  flashMs: FlashDurationMs;
  carryMode: CarryMode;
  audioEnabled: boolean;
  audioOnly: boolean;
  adaptiveFocus: boolean;
  chainSteps: 3 | 4 | 5 | 7;
  chainSpeedMs: 1200 | 2000 | 3000;
}

export interface MathProblem {
  id: string;
  a: number;
  b: number;
  op: Operation;
  answer: number;
  choices: number[];
  questionType: 'choice' | 'essay';
  digitsA: number;
  digitsB: number;
  isReview?: boolean;
  createdAt: number;
}

export interface ChainStep {
  op: 'start' | 'add' | 'sub';
  value: number;
  runningTotal: number;
}

export interface ChainProblem {
  id: string;
  steps: ChainStep[];
  answer: number;
  choices: number[];
  questionType: 'choice' | 'essay';
  createdAt: number;
}

export interface AttemptRecord {
  id: string;
  a: number;
  b: number;
  op: Operation;
  correctAnswer: number;
  userAnswer: number | null;
  isCorrect: boolean;
  skipped: boolean;
  durationMs: number;
  digitsA: number;
  digitsB: number;
  mode?: PracticeMode;
  expressionLabel?: string;
  timestamp: number;
}

export interface MentalHintStep {
  text: string;
  isFinal?: boolean;
}

export const OPERATION_META: Record<
  Operation,
  {symbol: string; label: string; shortLabel: string; spoken: string}
> = {
  add: {symbol: '+', label: 'Pertambahan', shortLabel: 'Tambah', spoken: 'ditambah'},
  sub: {symbol: '−', label: 'Pengurangan', shortLabel: 'Kurang', spoken: 'dikurangi'},
  mul: {symbol: '×', label: 'Perkalian', shortLabel: 'Kali', spoken: 'dikali'},
};

export const DEFAULT_CONFIG: PracticeConfig = {
  operations: ['add', 'sub', 'mul'],
  digitsA: 2,
  digitsB: 2,
  randomMin: 1,
  randomMax: 3,
  format: 'vertical',
  mode: 'relaxed',
  answerMode: 'choice',
  choiceCount: 4,
  autoSubmit: true,
  allowNegative: false,
  flashMs: 0,
  carryMode: 'any',
  audioEnabled: false,
  audioOnly: false,
  adaptiveFocus: true,
  chainSteps: 4,
  chainSpeedMs: 2000,
};

export function createSeededRng(seed: number | string): Rng {
  let hash = 2166136261 >>> 0;
  const text = String(seed);
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let state = hash >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function resolveRng(options?: GenerateOptions): Rng {
  if (options?.rng) return options.rng;
  if (options?.seed !== undefined) return createSeededRng(options.seed);
  return Math.random;
}

function randomInt(min: number, max: number, rng: Rng = Math.random): number {
  const low = Math.ceil(min);
  const high = Math.floor(max);
  if (high <= low) return low;
  return Math.floor(rng() * (high - low + 1)) + low;
}

function minValueForDigits(digits: number): number {
  return digits <= 1 ? 1 : Math.pow(10, digits - 1);
}

function maxValueForDigits(digits: number): number {
  return Math.pow(10, Math.max(1, digits)) - 1;
}

export function getDigitLength(n: number): number {
  return String(Math.abs(Math.trunc(n))).length;
}

export function computeAnswer(a: number, b: number, op: Operation): number {
  if (op === 'add') return a + b;
  if (op === 'sub') return a - b;
  return a * b;
}

export function generateNumberWithDigits(
  digits: number,
  rng: Rng = Math.random,
): number {
  return randomInt(minValueForDigits(digits), maxValueForDigits(digits), rng);
}

export function getAllowedDigitCounts(
  option: DigitOption,
  randomMin: DigitCount,
  randomMax: DigitCount,
): DigitCount[] {
  if (option !== 'random') {
    return [option];
  }
  const low = Math.min(randomMin, randomMax);
  const high = Math.max(randomMin, randomMax);
  const counts: DigitCount[] = [];
  for (let d = low; d <= high; d++) {
    counts.push(d as DigitCount);
  }
  return counts;
}

function getFeasibleDigitPairs(
  config: PracticeConfig,
  op: Operation,
): Array<[DigitCount, DigitCount]> {
  const allowedA = getAllowedDigitCounts(
    config.digitsA,
    config.randomMin,
    config.randomMax,
  );
  const allowedB = getAllowedDigitCounts(
    config.digitsB,
    config.randomMin,
    config.randomMax,
  );
  const pairs: Array<[DigitCount, DigitCount]> = [];

  for (const dA of allowedA) {
    for (const dB of allowedB) {
      if (op === 'sub') {
        if (!config.allowNegative && dA < dB) continue;
        if (config.carryMode === 'with-carry' && Math.max(dA, dB) < 2) continue;
      }
      pairs.push([dA, dB]);
    }
  }
  return pairs;
}

export function validatePracticeConfig(
  config: PracticeConfig,
): ConfigValidationResult {
  const errors: ConfigValidationError[] = [];

  if (!Array.isArray(config.operations) || config.operations.length === 0) {
    errors.push({
      code: 'NO_OPERATIONS',
      message: 'Pilih minimal satu jenis operasi (+, −, atau ×).',
    });
    return {valid: false, errors};
  }

  const allowedA = getAllowedDigitCounts(
    config.digitsA,
    config.randomMin,
    config.randomMax,
  );
  const allowedB = getAllowedDigitCounts(
    config.digitsB,
    config.randomMin,
    config.randomMax,
  );

  if (config.mode === 'chain') {
    const hasAdd = config.operations.includes('add');
    const hasSub = config.operations.includes('sub');

    if (!hasAdd && !hasSub) {
      errors.push({
        code: 'CHAIN_OPERATION_UNSUPPORTED',
        operation: 'mul',
        message:
          'Mode Berantai (Flash Anzan) hanya mendukung Pertambahan (+) atau Pengurangan (−). Aktifkan + atau −, atau pindah ke mode Santai/Tes 60d.',
      });
      return {valid: false, errors};
    }

    if (!hasAdd && hasSub && !config.allowNegative) {
      const maxStart = maxValueForDigits(Math.max(...allowedA));
      const minStep = minValueForDigits(Math.min(...allowedB));
      const requiredStart = (config.chainSteps - 1) * minStep;
      if (maxStart < requiredStart) {
        errors.push({
          code: 'CHAIN_SUBTRACTION_UNDERFLOW',
          operation: 'sub',
          message:
            'Mode Berantai khusus Pengurangan tanpa hasil negatif tidak cukup untuk jumlah langkah dan digit ini. Tambahkan operasi Tambah (+), perbesar digit pertama, atau izinkan hasil negatif.',
        });
      }
    }

    return {valid: errors.length === 0, errors};
  }

  if (config.operations.includes('sub')) {
    let hasNonNegativePair = false;
    let hasBorrowPair = false;

    for (const dA of allowedA) {
      for (const dB of allowedB) {
        const signOk = config.allowNegative || dA >= dB;
        if (signOk) {
          hasNonNegativePair = true;
          if (Math.max(dA, dB) >= 2) {
            hasBorrowPair = true;
          }
        }
      }
    }

    if (!hasNonNegativePair) {
      errors.push({
        code: 'SUBTRACTION_NEGATIVE_REQUIRED',
        operation: 'sub',
        message:
          'Pengurangan dengan digit pertama lebih kecil dari digit kedua selalu menghasilkan bilangan negatif. Perbesar digit pertama, aktifkan "Izinkan hasil negatif", atau matikan Pengurangan.',
      });
    } else if (config.carryMode === 'with-carry' && !hasBorrowPair) {
      errors.push({
        code: 'SUBTRACTION_BORROW_IMPOSSIBLE',
        operation: 'sub',
        message:
          'Pengurangan 1 digit − 1 digit tidak pernah melibatkan pinjaman (borrow). Ubah Simpan/Pinjam ke "Semua" atau "Tanpa", atau gunakan minimal 2 digit.',
      });
    }
  }

  return {valid: errors.length === 0, errors};
}

export function hasCarryOrBorrow(a: number, b: number, op: Operation): boolean {
  if (op === 'add') {
    let x = Math.abs(a);
    let y = Math.abs(b);
    while (x > 0 || y > 0) {
      if ((x % 10) + (y % 10) >= 10) return true;
      x = Math.floor(x / 10);
      y = Math.floor(y / 10);
    }
    return false;
  }

  if (op === 'sub') {
    const big = Math.max(Math.abs(a), Math.abs(b));
    const small = Math.min(Math.abs(a), Math.abs(b));
    let x = big;
    let y = small;
    while (x > 0 || y > 0) {
      if (x % 10 < y % 10) return true;
      x = Math.floor(x / 10);
      y = Math.floor(y / 10);
    }
    return false;
  }

  // Multiplication: check if any single digit pair product >= 10
  const digitsA = String(Math.abs(a)).split('').map(Number);
  const digitsB = String(Math.abs(b)).split('').map(Number);
  for (const da of digitsA) {
    for (const db of digitsB) {
      if (da * db >= 10) return true;
    }
  }
  return false;
}

export function doesPairSatisfyConfig(
  a: number,
  b: number,
  op: Operation,
  config: PracticeConfig,
): boolean {
  if (!config.operations.includes(op)) return false;
  if (a <= 0 || b <= 0 || !Number.isInteger(a) || !Number.isInteger(b)) {
    return false;
  }

  const allowedA = getAllowedDigitCounts(
    config.digitsA,
    config.randomMin,
    config.randomMax,
  );
  const allowedB = getAllowedDigitCounts(
    config.digitsB,
    config.randomMin,
    config.randomMax,
  );

  if (
    !allowedA.includes(getDigitLength(a) as DigitCount) ||
    !allowedB.includes(getDigitLength(b) as DigitCount)
  ) {
    return false;
  }

  if (op === 'sub' && !config.allowNegative && a < b) {
    return false;
  }

  if (config.carryMode === 'with-carry' && !hasCarryOrBorrow(a, b, op)) {
    return false;
  }
  if (config.carryMode === 'no-carry' && hasCarryOrBorrow(a, b, op)) {
    return false;
  }

  return true;
}

function digitsToNumber(digitsLsbFirst: number[]): number {
  let value = 0;
  let place = 1;
  for (const d of digitsLsbFirst) {
    value += d * place;
    place *= 10;
  }
  return value;
}

function constructAddNoCarry(dA: number, dB: number, rng: Rng): [number, number] {
  const digitsA: number[] = [];
  const digitsB: number[] = [];
  const maxD = Math.max(dA, dB);

  for (let p = 0; p < maxD; p++) {
    const hasA = p < dA;
    const hasB = p < dB;
    const minA = p === dA - 1 ? 1 : 0;
    const minB = p === dB - 1 ? 1 : 0;

    if (hasA && hasB) {
      if (rng() < 0.5) {
        const da = randomInt(minA, 9 - minB, rng);
        const db = randomInt(minB, 9 - da, rng);
        digitsA.push(da);
        digitsB.push(db);
      } else {
        const db = randomInt(minB, 9 - minA, rng);
        const da = randomInt(minA, 9 - db, rng);
        digitsA.push(da);
        digitsB.push(db);
      }
    } else if (hasA) {
      digitsA.push(randomInt(minA, 9, rng));
    } else if (hasB) {
      digitsB.push(randomInt(minB, 9, rng));
    }
  }

  return [digitsToNumber(digitsA), digitsToNumber(digitsB)];
}

function constructAddWithCarry(dA: number, dB: number, rng: Rng): [number, number] {
  const digitsA: number[] = Array.from({length: dA}, (_, p) =>
    randomInt(p === dA - 1 ? 1 : 0, 9, rng),
  );
  const digitsB: number[] = Array.from({length: dB}, (_, p) =>
    randomInt(p === dB - 1 ? 1 : 0, 9, rng),
  );

  const overlap = Math.min(dA, dB);
  const carryPos = randomInt(0, overlap - 1, rng);
  const da = randomInt(1, 9, rng);
  const db = randomInt(10 - da, 9, rng);
  digitsA[carryPos] = da;
  digitsB[carryPos] = db;

  return [digitsToNumber(digitsA), digitsToNumber(digitsB)];
}

function constructSubNoCarry(
  dA: number,
  dB: number,
  allowNegative: boolean,
  rng: Rng,
): [number, number] {
  const dBig = Math.max(dA, dB);
  const dSmall = Math.min(dA, dB);
  const bigDigits: number[] = [];
  const smallDigits: number[] = [];

  for (let p = 0; p < dBig; p++) {
    const minBig = p === dBig - 1 ? 1 : 0;
    if (p < dSmall) {
      const minSmall = p === dSmall - 1 ? 1 : 0;
      const ds = randomInt(minSmall, 9, rng);
      const db = randomInt(Math.max(minBig, ds), 9, rng);
      smallDigits.push(ds);
      bigDigits.push(db);
    } else {
      bigDigits.push(randomInt(minBig, 9, rng));
    }
  }

  const big = digitsToNumber(bigDigits);
  const small = digitsToNumber(smallDigits);

  if (dA > dB) return [big, small];
  if (dA < dB) return [small, big];
  if (allowNegative && rng() < 0.5) return [small, big];
  return [big, small];
}

function constructSubWithCarry(
  dA: number,
  dB: number,
  allowNegative: boolean,
  rng: Rng,
): [number, number] {
  const dBig = Math.max(dA, dB);
  const dSmall = Math.min(dA, dB);
  const bigDigits: number[] = Array.from({length: dBig}, (_, p) =>
    randomInt(p === dBig - 1 ? 1 : 0, 9, rng),
  );
  const smallDigits: number[] = Array.from({length: dSmall}, (_, p) =>
    randomInt(p === dSmall - 1 ? 1 : 0, 9, rng),
  );

  // Guarantee big > small at the most significant digit
  if (dBig === dSmall) {
    const dsTop = randomInt(1, 8, rng);
    const dbTop = randomInt(dsTop + 1, 9, rng);
    smallDigits[dSmall - 1] = dsTop;
    bigDigits[dBig - 1] = dbTop;
  }

  // Guarantee at least one borrow at a strictly lower place
  const maxBorrowPos = Math.min(dBig - 2, dSmall - 1);
  const borrowPos = randomInt(0, maxBorrowPos, rng);
  const minSmallAtPos = borrowPos === dSmall - 1 ? 1 : 0;
  const dsBorrow = randomInt(Math.max(1, minSmallAtPos), 9, rng);
  const dbBorrow = randomInt(0, dsBorrow - 1, rng);
  smallDigits[borrowPos] = dsBorrow;
  bigDigits[borrowPos] = dbBorrow;

  const big = digitsToNumber(bigDigits);
  const small = digitsToNumber(smallDigits);

  if (dA > dB) return [big, small];
  if (dA < dB) return [small, big];
  if (allowNegative && rng() < 0.5) return [small, big];
  return [big, small];
}

const MUL_NO_CARRY_CAPS: ReadonlyArray<[number, number]> = [
  [1, 9],
  [2, 4],
  [3, 3],
  [4, 2],
  [9, 1],
];

function constructMulNoCarry(dA: number, dB: number, rng: Rng): [number, number] {
  const [capA, capB] = MUL_NO_CARRY_CAPS[randomInt(0, MUL_NO_CARRY_CAPS.length - 1, rng)];
  const digitsA: number[] = Array.from({length: dA}, (_, p) =>
    randomInt(p === dA - 1 ? 1 : 0, capA, rng),
  );
  const digitsB: number[] = Array.from({length: dB}, (_, p) =>
    randomInt(p === dB - 1 ? 1 : 0, capB, rng),
  );
  return [digitsToNumber(digitsA), digitsToNumber(digitsB)];
}

function constructMulWithCarry(dA: number, dB: number, rng: Rng): [number, number] {
  const digitsA: number[] = Array.from({length: dA}, (_, p) =>
    randomInt(p === dA - 1 ? 1 : 0, 9, rng),
  );
  const digitsB: number[] = Array.from({length: dB}, (_, p) =>
    randomInt(p === dB - 1 ? 1 : 0, 9, rng),
  );
  const posA = randomInt(0, dA - 1, rng);
  const posB = randomInt(0, dB - 1, rng);
  const da = randomInt(2, 9, rng);
  const minDb = Math.ceil(10 / da);
  const db = randomInt(minDb, 9, rng);
  digitsA[posA] = da;
  digitsB[posB] = db;
  return [digitsToNumber(digitsA), digitsToNumber(digitsB)];
}

function generateConstrainedPair(
  op: Operation,
  dA: DigitCount,
  dB: DigitCount,
  config: PracticeConfig,
  rng: Rng,
): [number, number] {
  // Natural uniform sampling first (preserves natural distribution for common cases)
  const maxNaturalAttempts = config.carryMode === 'any' ? 1 : 24;
  for (let attempt = 0; attempt < maxNaturalAttempts; attempt++) {
    let a = generateNumberWithDigits(dA, rng);
    let b = generateNumberWithDigits(dB, rng);

    if (op === 'sub' && !config.allowNegative && a < b && dA === dB) {
      [a, b] = [b, a];
    }

    if (doesPairSatisfyConfig(a, b, op, config)) {
      return [a, b];
    }
  }

  // Exact deterministic constructive fallback guarantees 100% satisfaction for rare valid constraints
  if (op === 'add') {
    return config.carryMode === 'no-carry'
      ? constructAddNoCarry(dA, dB, rng)
      : constructAddWithCarry(dA, dB, rng);
  }

  if (op === 'sub') {
    return config.carryMode === 'no-carry'
      ? constructSubNoCarry(dA, dB, config.allowNegative, rng)
      : constructSubWithCarry(dA, dB, config.allowNegative, rng);
  }

  return config.carryMode === 'no-carry'
    ? constructMulNoCarry(dA, dB, rng)
    : constructMulWithCarry(dA, dB, rng);
}

function resolveQuestionType(
  answerMode: AnswerMode,
  rng: Rng = Math.random,
): 'choice' | 'essay' {
  if (answerMode === 'mixed') {
    return rng() < 0.5 ? 'choice' : 'essay';
  }
  return answerMode;
}

function buildProblemId(prefix: string, options: GenerateOptions | undefined, rng: Rng): string {
  const token = Math.floor(rng() * 1_679_616)
    .toString(36)
    .padStart(4, '0');
  if (options?.seed !== undefined) {
    return `${prefix}-s-${token}`;
  }
  const stamp = options?.now ?? Date.now();
  return `${prefix}-${stamp}-${token}`;
}

export function generateProblem(
  config: PracticeConfig,
  history: AttemptRecord[] = [],
  options?: GenerateOptions,
): MathProblem {
  const validation = validatePracticeConfig({
    ...config,
    mode: config.mode === 'chain' ? 'relaxed' : config.mode,
  });
  if (!validation.valid) {
    throw new ProblemGenerationError(validation.errors);
  }

  const rng = resolveRng(options);
  const createdAt =
    options?.now ?? (options?.seed !== undefined ? 0 : Date.now());

  // Adaptive spaced repetition: re-surface missed or slow problems strictly matching active constraints
  if (config.adaptiveFocus && history.length >= 4 && rng() < 0.3) {
    const recentPool = history.slice(0, 60).filter(
      (item) =>
        item.mode !== 'chain' &&
        (!item.isCorrect || item.durationMs >= 4500) &&
        doesPairSatisfyConfig(item.a, item.b, item.op, config),
    );

    if (recentPool.length > 0) {
      const last = history[0];
      const filtered = recentPool.filter(
        (item) =>
          !(last && item.a === last.a && item.b === last.b && item.op === last.op),
      );
      const source = filtered.length > 0 ? filtered : recentPool;
      const picked = source[randomInt(0, source.length - 1, rng)];

      let a = picked.a;
      let b = picked.b;
      const op = picked.op;

      if (rng() < 0.4) {
        const candA = a + randomInt(-2, 2, rng);
        const candB = b + randomInt(-2, 2, rng);
        if (doesPairSatisfyConfig(candA, candB, op, config)) {
          a = candA;
          b = candB;
        } else if (
          op === 'sub' &&
          !config.allowNegative &&
          candA < candB &&
          doesPairSatisfyConfig(candB, candA, op, config)
        ) {
          a = candB;
          b = candA;
        }
      }

      const answer = computeAnswer(a, b, op);
      return {
        id: buildProblemId('p', options, rng),
        a,
        b,
        op,
        answer,
        choices: generateChoices(
          a,
          b,
          op,
          answer,
          config.choiceCount,
          config.allowNegative,
          rng,
        ),
        questionType: resolveQuestionType(config.answerMode, rng),
        digitsA: getDigitLength(a),
        digitsB: getDigitLength(b),
        isReview: true,
        createdAt,
      };
    }
  }

  const op = config.operations[randomInt(0, config.operations.length - 1, rng)];
  const feasiblePairs = getFeasibleDigitPairs(config, op);
  const [dA, dB] = feasiblePairs[randomInt(0, feasiblePairs.length - 1, rng)];
  const [a, b] = generateConstrainedPair(op, dA, dB, config, rng);

  if (!doesPairSatisfyConfig(a, b, op, config)) {
    throw new ProblemGenerationError([
      {
        code: 'SUBTRACTION_NEGATIVE_REQUIRED',
        operation: op,
        message: 'Konfigurasi soal tidak dapat dipenuhi tanpa melanggar batasan aktif.',
      },
    ]);
  }

  const answer = computeAnswer(a, b, op);

  return {
    id: buildProblemId('p', options, rng),
    a,
    b,
    op,
    answer,
    choices: generateChoices(
      a,
      b,
      op,
      answer,
      config.choiceCount,
      config.allowNegative,
      rng,
    ),
    questionType: resolveQuestionType(config.answerMode, rng),
    digitsA: getDigitLength(a),
    digitsB: getDigitLength(b),
    isReview: false,
    createdAt,
  };
}

export function tryGenerateProblem(
  config: PracticeConfig,
  history: AttemptRecord[] = [],
  options?: GenerateOptions,
):
  | {ok: true; problem: MathProblem}
  | {ok: false; errors: ConfigValidationError[]} {
  const validation = validatePracticeConfig({
    ...config,
    mode: config.mode === 'chain' ? 'relaxed' : config.mode,
  });
  if (!validation.valid) {
    return {ok: false, errors: validation.errors};
  }
  return {ok: true, problem: generateProblem(config, history, options)};
}

export function generateChainProblem(
  config: PracticeConfig,
  options?: GenerateOptions,
): ChainProblem {
  const validation = validatePracticeConfig({...config, mode: 'chain'});
  if (!validation.valid) {
    throw new ProblemGenerationError(validation.errors);
  }

  const rng = resolveRng(options);
  const createdAt =
    options?.now ?? (options?.seed !== undefined ? 0 : Date.now());

  const canAdd = config.operations.includes('add');
  const canSub = config.operations.includes('sub');
  const stepCount = config.chainSteps;
  const allowedA = getAllowedDigitCounts(
    config.digitsA,
    config.randomMin,
    config.randomMax,
  );
  const allowedB = getAllowedDigitCounts(
    config.digitsB,
    config.randomMin,
    config.randomMax,
  );

  const steps: ChainStep[] = [];
  let running = 0;

  if (!canAdd && canSub && !config.allowNegative) {
    // Sub-only chain with non-negative running total invariant
    const minStepVal = minValueForDigits(Math.min(...allowedB));
    const minRequiredStart = (stepCount - 1) * minStepVal;
    const validStartDigits = allowedA.filter(
      (d) => maxValueForDigits(d) >= minRequiredStart,
    );
    const startD = validStartDigits[randomInt(0, validStartDigits.length - 1, rng)];
    const startMin = Math.max(minValueForDigits(startD), minRequiredStart);
    const startMax = maxValueForDigits(startD);
    running = randomInt(startMin, startMax, rng);
    steps.push({op: 'start', value: running, runningTotal: running});

    for (let i = 1; i < stepCount; i++) {
      const remainingAfter = stepCount - 1 - i;
      const reserve = remainingAfter * minStepVal;
      const maxAllowed = running - reserve;
      const eligibleDigits = allowedB.filter(
        (d) => minValueForDigits(d) <= maxAllowed,
      );
      const stepD = eligibleDigits[randomInt(0, eligibleDigits.length - 1, rng)];
      const stepMin = minValueForDigits(stepD);
      const stepMax = Math.min(maxValueForDigits(stepD), maxAllowed);
      const val = randomInt(stepMin, stepMax, rng);
      running -= val;
      steps.push({op: 'sub', value: val, runningTotal: running});
    }
  } else {
    for (let i = 0; i < stepCount; i++) {
      const digitsPool = i === 0 ? allowedA : allowedB;
      const d = digitsPool[randomInt(0, digitsPool.length - 1, rng)];
      const val = generateNumberWithDigits(d, rng);

      if (i === 0) {
        running = val;
        steps.push({op: 'start', value: val, runningTotal: running});
      } else if (!canAdd && canSub) {
        running -= val;
        steps.push({op: 'sub', value: val, runningTotal: running});
      } else if (canAdd && !canSub) {
        running += val;
        steps.push({op: 'add', value: val, runningTotal: running});
      } else {
        const wantSub = rng() < 0.4;
        if (wantSub && (config.allowNegative || running - val >= 0)) {
          running -= val;
          steps.push({op: 'sub', value: val, runningTotal: running});
        } else {
          running += val;
          steps.push({op: 'add', value: val, runningTotal: running});
        }
      }
    }
  }

  const lastVal = steps[steps.length - 1]?.value ?? 10;
  return {
    id: buildProblemId('chain', options, rng),
    steps,
    answer: running,
    choices: generateChoices(
      Math.abs(running),
      lastVal,
      'add',
      running,
      config.choiceCount,
      config.allowNegative,
      rng,
    ),
    questionType: resolveQuestionType(config.answerMode, rng),
    createdAt,
  };
}

export function tryGenerateChainProblem(
  config: PracticeConfig,
  options?: GenerateOptions,
):
  | {ok: true; problem: ChainProblem}
  | {ok: false; errors: ConfigValidationError[]} {
  const validation = validatePracticeConfig({...config, mode: 'chain'});
  if (!validation.valid) {
    return {ok: false, errors: validation.errors};
  }
  return {ok: true, problem: generateChainProblem(config, options)};
}

function shuffleArray<T>(arr: T[], rng: Rng = Math.random): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function generateChoices(
  a: number,
  b: number,
  op: Operation,
  answer: number,
  choiceCount: 4 | 6 = 4,
  allowNegative: boolean = false,
  rng: Rng = Math.random,
): number[] {
  const allowNeg = allowNegative || answer < 0;
  const absAns = Math.abs(answer);
  const distractorTarget = choiceCount - 1;

  // 1) For >= 25, every distractor shares the exact same last digit (zero last-digit leak)
  // 2) For mul with even / multiple-of-20 answer, parity / tens-parity never leaks
  // 3) For < 25, tight consecutive clustering prevents magnitude estimation leaks
  let baseStep = 10;
  if (absAns < 25) {
    baseStep = op === 'mul' && absAns >= 6 && answer % 2 === 0 ? 2 : 1;
  } else if (op === 'mul' && answer % 20 === 0 && absAns >= 80) {
    baseStep = 20;
  } else {
    baseStep = 10;
  }

  // Randomize the true answer's rank among sorted options (eliminates "pick the middle" bias)
  const maxStepsBelow = allowNeg
    ? distractorTarget
    : Math.min(distractorTarget, Math.floor(answer / baseStep));

  const maxRank = Math.min(distractorTarget, maxStepsBelow);
  const targetRank = maxRank > 0 ? randomInt(0, maxRank, rng) : 0;

  const belowCount = targetRank;
  const aboveCount = distractorTarget - belowCount;

  const picked = new Set<number>();

  const buildSideOffsets = (count: number, direction: -1 | 1) => {
    const result: number[] = [];
    if (count <= 0) return result;

    const includeHundredSlip =
      absAns >= 300 && baseStep >= 10 && count >= 2 && rng() < 0.35;

    let multiplier = 1;
    let skipsUsed = 0;
    while (result.length < count) {
      if (
        result.length > 0 &&
        skipsUsed === 0 &&
        absAns >= 60 &&
        rng() < 0.3
      ) {
        multiplier += 1;
        skipsUsed += 1;
      }

      const candidate =
        includeHundredSlip && result.length === count - 1
          ? answer + direction * 100
          : answer + direction * multiplier * baseStep;

      const validSign = allowNeg || candidate >= 0;
      const validZero = !(absAns >= 10 && candidate === 0);

      if (
        Number.isSafeInteger(candidate) &&
        validSign &&
        validZero &&
        candidate !== answer &&
        !picked.has(candidate)
      ) {
        picked.add(candidate);
        result.push(candidate);
      }

      multiplier += 1;
      if (multiplier > 25) break;
    }
    return result;
  };

  buildSideOffsets(belowCount, -1);
  buildSideOffsets(aboveCount, 1);

  let fallbackMul = 1;
  while (picked.size < distractorTarget) {
    const up = answer + fallbackMul * baseStep;
    const down = answer - fallbackMul * baseStep;
    if (
      Number.isSafeInteger(up) &&
      (allowNeg || up >= 0) &&
      up !== answer &&
      !picked.has(up)
    ) {
      picked.add(up);
    }
    if (
      picked.size < distractorTarget &&
      Number.isSafeInteger(down) &&
      (allowNeg || down >= 0) &&
      !(absAns >= 10 && down === 0) &&
      down !== answer &&
      !picked.has(down)
    ) {
      picked.add(down);
    }
    fallbackMul += 1;
  }

  return shuffleArray([answer, ...Array.from(picked).slice(0, distractorTarget)], rng);
}

function splitPlaceValues(n: number): number[] {
  const str = String(Math.abs(n));
  const parts: number[] = [];
  for (let i = 0; i < str.length; i++) {
    const digit = Number(str[i]);
    if (digit !== 0) {
      parts.push(digit * Math.pow(10, str.length - 1 - i));
    }
  }
  return parts;
}

export function buildMentalHint(problem: MathProblem): {
  title: string;
  steps: MentalHintStep[];
} {
  const {a, b, op, answer} = problem;

  if (op === 'add') {
    const mod10 = b % 10;
    if (b >= 10 && (mod10 === 8 || mod10 === 9)) {
      const rounded = b + (10 - mod10);
      const diff = 10 - mod10;
      const step1 = a + rounded;
      return {
        title: 'Bulatkan lalu kurangi selisihnya',
        steps: [
          {text: `Bulatkan ${b} ke atas menjadi ${rounded} (+${diff})`},
          {text: `Tambahkan dulu: ${a} + ${rounded} = ${step1}`},
          {text: `Kurangi kelebihannya: ${step1} − ${diff} = ${answer}`, isFinal: true},
        ],
      };
    }

    const parts = splitPlaceValues(b);
    if (parts.length > 1) {
      let running = a;
      const steps: MentalHintStep[] = [
        {text: `Pecah ${b} dari kiri ke kanan: ${parts.join(' + ')}`},
      ];
      parts.forEach((p, idx) => {
        const next = running + p;
        const isLast = idx === parts.length - 1;
        steps.push({
          text: `${running} + ${p} = ${next}`,
          isFinal: isLast,
        });
        running = next;
      });
      return {
        title: 'Hitung dari kiri ke kanan (tanpa menyimpan)',
        steps,
      };
    }

    const toTen = 10 - (a % 10);
    if (toTen < b && a % 10 !== 0) {
      const rest = b - toTen;
      return {
        title: 'Lengkapi ke kelipatan 10 terdekat',
        steps: [
          {text: `Pecah ${b} menjadi ${toTen} + ${rest}`},
          {text: `Genapkan puluhan: ${a} + ${toTen} = ${a + toTen}`},
          {text: `Tambahkan sisanya: ${a + toTen} + ${rest} = ${answer}`, isFinal: true},
        ],
      };
    }

    return {
      title: 'Penjumlahan langsung',
      steps: [
        {
          text: `Mulai dari ${Math.max(a, b)}, lalu tambahkan ${Math.min(a, b)} = ${answer}`,
          isFinal: true,
        },
      ],
    };
  }

  if (op === 'sub') {
    if (a < b) {
      return {
        title: 'Balik pengurangan lalu beri tanda negatif',
        steps: [
          {text: `Tukar urutan agar mudah: hitung ${b} − ${a}`},
          {text: `Selisihnya ${b - a}, karena ${a} < ${b} maka hasilnya −${b - a}`, isFinal: true},
        ],
      };
    }

    const mod10 = b % 10;
    if (b >= 10 && (mod10 === 8 || mod10 === 9)) {
      const rounded = b + (10 - mod10);
      const diff = 10 - mod10;
      const step1 = a - rounded;
      return {
        title: 'Bulatkan pengurang lalu tambah kembaliannya',
        steps: [
          {text: `Bulatkan ${b} menjadi ${rounded} (kelebihan ${diff})`},
          {text: `Kurangi dulu: ${a} − ${rounded} = ${step1}`},
          {text: `Kembalikan selisihnya: ${step1} + ${diff} = ${answer}`, isFinal: true},
        ],
      };
    }

    const parts = splitPlaceValues(b);
    if (parts.length > 1) {
      let running = a;
      const steps: MentalHintStep[] = [
        {text: `Pecah ${b} menjadi ${parts.join(' + ')}`},
      ];
      parts.forEach((p, idx) => {
        const next = running - p;
        const isLast = idx === parts.length - 1;
        steps.push({
          text: `${running} − ${p} = ${next}`,
          isFinal: isLast,
        });
        running = next;
      });
      return {
        title: 'Kurangi bertahap dari kiri ke kanan',
        steps,
      };
    }

    return {
      title: 'Pengurangan langsung',
      steps: [{text: `Hitung mundur ${b} dari ${a} = ${answer}`, isFinal: true}],
    };
  }

  if (b === 5 || a === 5) {
    const other = a === 5 ? b : a;
    return {
      title: 'Trik kali 5 (kali 10 lalu bagi 2)',
      steps: [
        {text: `Kalikan ${other} dengan 10 = ${other * 10}`},
        {text: `Bagi dua: ${other * 10} ÷ 2 = ${answer}`, isFinal: true},
      ],
    };
  }

  if (b === 9 || a === 9) {
    const other = a === 9 ? b : a;
    return {
      title: 'Trik kali 9 (kali 10 lalu kurangi bilangan asal)',
      steps: [
        {text: `${other} × 10 = ${other * 10}`},
        {text: `${other * 10} − ${other} = ${answer}`, isFinal: true},
      ],
    };
  }

  if (b === 11 || a === 11) {
    const other = a === 11 ? b : a;
    return {
      title: 'Trik kali 11 (kali 10 lalu tambah bilangan asal)',
      steps: [
        {text: `${other} × 10 = ${other * 10}`},
        {text: `${other * 10} + ${other} = ${answer}`, isFinal: true},
      ],
    };
  }

  const primary = a >= b ? b : a;
  const target = a >= b ? a : b;
  const parts = splitPlaceValues(target);

  if (parts.length > 1) {
    const products = parts.map((p) => primary * p);
    const steps: MentalHintStep[] = [
      {text: `Pecah ${target} dari depan: ${parts.join(' + ')}`},
      {
        text: parts.map((p, i) => `${primary} × ${p} = ${products[i]}`).join(' ; '),
      },
      {
        text: `Jumlahkan: ${products.join(' + ')} = ${answer}`,
        isFinal: true,
      },
    ];
    return {
      title: 'Perkalian dari kiri ke kanan (distributif)',
      steps,
    };
  }

  return {
    title: 'Perkalian dasar',
    steps: [{text: `${a} × ${b} = ${answer}`, isFinal: true}],
  };
}

export function formatProblemSpeech(problem: MathProblem): string {
  return `${problem.a} ${OPERATION_META[problem.op].spoken} ${problem.b}`;
}

export function formatChainStepSpeech(step: ChainStep): string {
  if (step.op === 'start') return `${step.value}`;
  if (step.op === 'add') return `tambah ${step.value}`;
  return `kurang ${step.value}`;
}

export function speakIndonesian(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'id-ID';
    utterance.rate = 1.0;
    const voices = window.speechSynthesis.getVoices();
    const idVoice = voices.find((v) => v.lang.toLowerCase().startsWith('id'));
    if (idVoice) {
      utterance.voice = idVoice;
    }
    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore speech synthesis failures on restricted devices
  }
}
