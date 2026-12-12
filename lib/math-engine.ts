export type Operation = 'add' | 'sub' | 'mul';

export type DigitCount = 1 | 2 | 3 | 4;
export type DigitOption = DigitCount | 'random';
export type DisplayFormat = 'horizontal' | 'vertical';
export type PracticeMode = 'relaxed' | 'sprint60' | 'chain';
export type AnswerMode = 'choice' | 'essay' | 'mixed';
export type CarryMode = 'any' | 'no-carry' | 'with-carry';
export type FlashDurationMs = 0 | 1500 | 2500 | 4000;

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

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function generateNumberWithDigits(digits: number): number {
  if (digits <= 1) {
    return randomInt(1, 9);
  }
  const min = Math.pow(10, digits - 1);
  const max = Math.pow(10, digits) - 1;
  return randomInt(min, max);
}

function resolveDigitCount(
  option: DigitOption,
  randomMin: DigitCount,
  randomMax: DigitCount,
): number {
  if (option !== 'random') {
    return option;
  }
  const low = Math.min(randomMin, randomMax);
  const high = Math.max(randomMin, randomMax);
  return randomInt(low, high);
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

function resolveQuestionType(answerMode: AnswerMode): 'choice' | 'essay' {
  if (answerMode === 'mixed') {
    return Math.random() < 0.5 ? 'choice' : 'essay';
  }
  return answerMode;
}

export function generateProblem(
  config: PracticeConfig,
  history: AttemptRecord[] = [],
): MathProblem {
  const ops =
    config.operations.length > 0 ? config.operations : (['add'] as Operation[]);

  // Adaptive spaced repetition: re-surface missed or slow problems (~30% chance when available)
  if (config.adaptiveFocus && history.length >= 4 && Math.random() < 0.3) {
    const recentPool = history.slice(0, 60).filter(
      (item) =>
        item.mode !== 'chain' &&
        ops.includes(item.op) &&
        (!item.isCorrect || item.durationMs >= 4500),
    );
    if (recentPool.length > 0) {
      // Avoid repeating the very last question immediately
      const last = history[0];
      const filtered = recentPool.filter(
        (item) => !(last && item.a === last.a && item.b === last.b && item.op === last.op),
      );
      const source = filtered.length > 0 ? filtered : recentPool;
      const picked = source[randomInt(0, source.length - 1)];

      // Slight variation or exact retry (60% exact retry for memory consolidation, 40% near-neighbor)
      let a = picked.a;
      let b = picked.b;
      const op = picked.op;
      if (Math.random() < 0.4) {
        const deltaA = randomInt(-2, 2);
        const deltaB = randomInt(-2, 2);
        const candA = a + deltaA;
        const candB = b + deltaB;
        if (candA > 0 && candB > 0 && String(candA).length === picked.digitsA && String(candB).length === picked.digitsB) {
          a = candA;
          b = candB;
          if (op === 'sub' && !config.allowNegative && a < b) {
            [a, b] = [b, a];
          }
        }
      }

      const answer = op === 'add' ? a + b : op === 'sub' ? a - b : a * b;
      return {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        a,
        b,
        op,
        answer,
        choices: generateChoices(a, b, op, answer, config.choiceCount),
        questionType: resolveQuestionType(config.answerMode),
        digitsA: String(a).length,
        digitsB: String(b).length,
        isReview: true,
        createdAt: Date.now(),
      };
    }
  }

  const op = ops[randomInt(0, ops.length - 1)];

  let bestA = 1;
  let bestB = 1;

  // Attempt up to 30 times to satisfy carryMode constraint
  for (let attempt = 0; attempt < 30; attempt++) {
    let dA = resolveDigitCount(config.digitsA, config.randomMin, config.randomMax);
    let dB = resolveDigitCount(config.digitsB, config.randomMin, config.randomMax);

    if (
      op === 'sub' &&
      !config.allowNegative &&
      config.digitsA === 'random' &&
      config.digitsB === 'random' &&
      dA < dB
    ) {
      [dA, dB] = [dB, dA];
    }

    let a = generateNumberWithDigits(dA);
    let b = generateNumberWithDigits(dB);

    if (op === 'sub' && !config.allowNegative && a < b) {
      if (dA === dB) {
        [a, b] = [b, a];
      } else if (config.digitsA === 'random' || config.digitsB === 'random') {
        [a, b] = [b, a];
      }
    }

    bestA = a;
    bestB = b;

    if (config.carryMode === 'any') break;
    const carry = hasCarryOrBorrow(a, b, op);
    if (config.carryMode === 'with-carry' && carry) break;
    if (config.carryMode === 'no-carry' && !carry) break;
  }

  let answer = 0;
  if (op === 'add') answer = bestA + bestB;
  else if (op === 'sub') answer = bestA - bestB;
  else answer = bestA * bestB;

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    a: bestA,
    b: bestB,
    op,
    answer,
    choices: generateChoices(bestA, bestB, op, answer, config.choiceCount),
    questionType: resolveQuestionType(config.answerMode),
    digitsA: String(bestA).length,
    digitsB: String(bestB).length,
    isReview: false,
    createdAt: Date.now(),
  };
}

export function generateChainProblem(config: PracticeConfig): ChainProblem {
  const canSub = config.operations.includes('sub');
  const stepCount = config.chainSteps;
  const steps: ChainStep[] = [];
  let running = 0;

  // Keep Flash Anzan digits realistic (cap at 3 digits if random max is 4 to keep chain playable, or respect user choice)
  for (let i = 0; i < stepCount; i++) {
    const d = resolveDigitCount(
      i === 0 ? config.digitsA : config.digitsB,
      config.randomMin,
      config.randomMax,
    );
    const val = generateNumberWithDigits(Math.min(d, 3));

    if (i === 0) {
      running = val;
      steps.push({op: 'start', value: val, runningTotal: running});
    } else {
      const wantSub = canSub && Math.random() < 0.4;
      if (wantSub && (config.allowNegative || running - val >= 0)) {
        running -= val;
        steps.push({op: 'sub', value: val, runningTotal: running});
      } else {
        running += val;
        steps.push({op: 'add', value: val, runningTotal: running});
      }
    }
  }

  const lastVal = steps[steps.length - 1]?.value ?? 10;
  return {
    id: `chain-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    steps,
    answer: running,
    choices: generateChoices(Math.abs(running), lastVal, 'add', running, config.choiceCount),
    questionType: resolveQuestionType(config.answerMode),
    createdAt: Date.now(),
  };
}

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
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
): number[] {
  const allowNeg = answer < 0;
  const absAns = Math.abs(answer);
  const distractorTarget = choiceCount - 1;

  // Choose base step so:
  // 1) For >= 25, EVERY distractor shares the exact same last digit (zero last-digit leak!)
  // 2) For mul with even / multiple-of-20 answer, parity / tens-parity never leaks!
  // 3) For < 25, tight consecutive clustering prevents magnitude estimation leaks!
  let baseStep = 10;
  if (absAns < 25) {
    baseStep = op === 'mul' && absAns >= 6 && answer % 2 === 0 ? 2 : 1;
  } else if (op === 'mul' && answer % 20 === 0 && absAns >= 80) {
    baseStep = 20;
  } else {
    baseStep = 10;
  }

  // Randomize the true answer's rank among the sorted options (eliminates "pick the middle" bias)
  const maxStepsBelow = allowNeg
    ? distractorTarget
    : Math.min(distractorTarget, Math.floor(answer / baseStep));

  const maxRank = Math.min(distractorTarget, maxStepsBelow);
  const targetRank = maxRank > 0 ? randomInt(0, maxRank) : 0;

  const belowCount = targetRank;
  const aboveCount = distractorTarget - belowCount;

  const picked = new Set<number>();

  // Build tight asymmetric offsets below & above while preserving last digit & magnitude
  const buildSideOffsets = (count: number, direction: -1 | 1) => {
    const result: number[] = [];
    if (count <= 0) return result;

    // For large answers (>= 300), occasionally include a ±100 carry-slip while keeping tight ±10/±20 neighbors
    const includeHundredSlip =
      absAns >= 300 && baseStep >= 10 && count >= 2 && Math.random() < 0.35;

    let multiplier = 1;
    let skipsUsed = 0;
    while (result.length < count) {
      // Allow a small occasional skip (e.g. +10, +30 instead of +10, +20) so spacing isn't always robotic
      if (
        result.length > 0 &&
        skipsUsed === 0 &&
        absAns >= 60 &&
        Math.random() < 0.3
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

      if (validSign && validZero && candidate !== answer && !picked.has(candidate)) {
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

  // Fill any remaining slots (e.g., if answer is near 0 and couldn't place enough below)
  let fallbackMul = 1;
  while (picked.size < distractorTarget) {
    const up = answer + fallbackMul * baseStep;
    const down = answer - fallbackMul * baseStep;
    if (up !== answer && !picked.has(up)) {
      picked.add(up);
    }
    if (
      picked.size < distractorTarget &&
      (allowNeg || down >= 0) &&
      !(absAns >= 10 && down === 0) &&
      down !== answer &&
      !picked.has(down)
    ) {
      picked.add(down);
    }
    fallbackMul += 1;
  }

  return shuffleArray([answer, ...Array.from(picked).slice(0, distractorTarget)]);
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

  // Multiplication (Arthur Benjamin Left-to-Right & Shortcut Rules)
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

  // Prefer breaking the number with fewer non-zero digits or smaller magnitude for cleaner mental steps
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
