import {
  AnswerMode,
  AttemptRecord,
  CarryMode,
  DEFAULT_CONFIG,
  DigitCount,
  DigitOption,
  DisplayFormat,
  FlashDurationMs,
  Operation,
  PracticeConfig,
  PracticeMode,
} from '@/lib/math-engine';

export const STORAGE_CONFIG_KEY = 'hitungmental_config_v3';
export const LEGACY_STORAGE_CONFIG_KEYS = [
  'hitungmental_config_v2',
  'hitungmental_config_v1',
] as const;
export const STORAGE_HISTORY_KEY = 'hitungmental_history_v1';
export const STORAGE_BEST_STREAK_KEY = 'hitungmental_best_streak_v1';
export const STORAGE_THEME_KEY = 'hitungmental_theme_v1';
export const MAX_HISTORY_ITEMS = 100;

export type ThemeMode = 'light' | 'dark';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface PersistedTrainerState {
  config: PracticeConfig;
  history: AttemptRecord[];
  bestStreak: number;
  theme: ThemeMode;
  migratedLegacyConfig: boolean;
}

const VALID_OPERATIONS = new Set<Operation>(['add', 'sub', 'mul']);
const VALID_DIGIT_COUNTS = new Set<DigitCount>([1, 2, 3, 4]);
const VALID_FORMATS = new Set<DisplayFormat>(['horizontal', 'vertical']);
const VALID_MODES = new Set<PracticeMode>(['relaxed', 'sprint60', 'chain']);
const VALID_ANSWER_MODES = new Set<AnswerMode>(['choice', 'essay', 'mixed']);
const VALID_CARRY_MODES = new Set<CarryMode>(['any', 'no-carry', 'with-carry']);
const VALID_FLASH_MS = new Set<FlashDurationMs>([0, 1500, 2500, 4000]);
const VALID_CHAIN_STEPS = new Set<3 | 4 | 5 | 7>([3, 4, 5, 7]);
const VALID_CHAIN_SPEEDS = new Set<1200 | 2000 | 3000>([1200, 2000, 3000]);

function isDigitCount(value: unknown): value is DigitCount {
  return typeof value === 'number' && VALID_DIGIT_COUNTS.has(value as DigitCount);
}

function isDigitOption(value: unknown): value is DigitOption {
  return value === 'random' || isDigitCount(value);
}

export function sanitizeConfig(raw: unknown): PracticeConfig {
  if (!raw || typeof raw !== 'object') {
    return {...DEFAULT_CONFIG, operations: [...DEFAULT_CONFIG.operations]};
  }

  const parsed = raw as Partial<PracticeConfig>;

  const operations = Array.isArray(parsed.operations)
    ? Array.from(
        new Set(
          parsed.operations.filter(
            (op): op is Operation =>
              typeof op === 'string' && VALID_OPERATIONS.has(op as Operation),
          ),
        ),
      )
    : [];

  const randomMin: DigitCount = isDigitCount(parsed.randomMin)
    ? parsed.randomMin
    : DEFAULT_CONFIG.randomMin;
  const randomMax: DigitCount = isDigitCount(parsed.randomMax)
    ? parsed.randomMax
    : DEFAULT_CONFIG.randomMax;

  return {
    operations: operations.length > 0 ? operations : [...DEFAULT_CONFIG.operations],
    digitsA: isDigitOption(parsed.digitsA) ? parsed.digitsA : DEFAULT_CONFIG.digitsA,
    digitsB: isDigitOption(parsed.digitsB) ? parsed.digitsB : DEFAULT_CONFIG.digitsB,
    randomMin: Math.min(randomMin, randomMax) as DigitCount,
    randomMax: Math.max(randomMin, randomMax) as DigitCount,
    format:
      typeof parsed.format === 'string' && VALID_FORMATS.has(parsed.format as DisplayFormat)
        ? (parsed.format as DisplayFormat)
        : DEFAULT_CONFIG.format,
    mode:
      typeof parsed.mode === 'string' && VALID_MODES.has(parsed.mode as PracticeMode)
        ? (parsed.mode as PracticeMode)
        : DEFAULT_CONFIG.mode,
    answerMode:
      typeof parsed.answerMode === 'string' &&
      VALID_ANSWER_MODES.has(parsed.answerMode as AnswerMode)
        ? (parsed.answerMode as AnswerMode)
        : DEFAULT_CONFIG.answerMode,
    choiceCount: parsed.choiceCount === 4 || parsed.choiceCount === 6
      ? parsed.choiceCount
      : DEFAULT_CONFIG.choiceCount,
    autoSubmit:
      typeof parsed.autoSubmit === 'boolean'
        ? parsed.autoSubmit
        : DEFAULT_CONFIG.autoSubmit,
    allowNegative:
      typeof parsed.allowNegative === 'boolean'
        ? parsed.allowNegative
        : DEFAULT_CONFIG.allowNegative,
    flashMs:
      typeof parsed.flashMs === 'number' &&
      VALID_FLASH_MS.has(parsed.flashMs as FlashDurationMs)
        ? (parsed.flashMs as FlashDurationMs)
        : DEFAULT_CONFIG.flashMs,
    carryMode:
      typeof parsed.carryMode === 'string' &&
      VALID_CARRY_MODES.has(parsed.carryMode as CarryMode)
        ? (parsed.carryMode as CarryMode)
        : DEFAULT_CONFIG.carryMode,
    audioEnabled:
      typeof parsed.audioEnabled === 'boolean'
        ? parsed.audioEnabled
        : DEFAULT_CONFIG.audioEnabled,
    audioOnly:
      typeof parsed.audioOnly === 'boolean'
        ? parsed.audioOnly
        : DEFAULT_CONFIG.audioOnly,
    adaptiveFocus:
      typeof parsed.adaptiveFocus === 'boolean'
        ? parsed.adaptiveFocus
        : DEFAULT_CONFIG.adaptiveFocus,
    chainSteps:
      typeof parsed.chainSteps === 'number' &&
      VALID_CHAIN_STEPS.has(parsed.chainSteps as 3 | 4 | 5 | 7)
        ? (parsed.chainSteps as 3 | 4 | 5 | 7)
        : DEFAULT_CONFIG.chainSteps,
    chainSpeedMs:
      typeof parsed.chainSpeedMs === 'number' &&
      VALID_CHAIN_SPEEDS.has(parsed.chainSpeedMs as 1200 | 2000 | 3000)
        ? (parsed.chainSpeedMs as 1200 | 2000 | 3000)
        : DEFAULT_CONFIG.chainSpeedMs,
  };
}

function isValidAttemptRecord(item: unknown): item is AttemptRecord {
  if (!item || typeof item !== 'object') return false;
  const r = item as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    typeof r.a === 'number' &&
    Number.isFinite(r.a) &&
    typeof r.b === 'number' &&
    Number.isFinite(r.b) &&
    typeof r.op === 'string' &&
    VALID_OPERATIONS.has(r.op as Operation) &&
    typeof r.correctAnswer === 'number' &&
    Number.isFinite(r.correctAnswer) &&
    (r.userAnswer === null ||
      (typeof r.userAnswer === 'number' && Number.isFinite(r.userAnswer))) &&
    typeof r.isCorrect === 'boolean' &&
    typeof r.skipped === 'boolean' &&
    typeof r.durationMs === 'number' &&
    Number.isFinite(r.durationMs) &&
    typeof r.digitsA === 'number' &&
    typeof r.digitsB === 'number' &&
    typeof r.timestamp === 'number'
  );
}

export function sanitizeHistory(raw: unknown): AttemptRecord[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isValidAttemptRecord).slice(0, MAX_HISTORY_ITEMS);
}

export function computeBestStreakFromHistory(history: AttemptRecord[]): number {
  let maxRun = 0;
  let curRun = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i]?.isCorrect) {
      curRun += 1;
      if (curRun > maxRun) maxRun = curRun;
    } else {
      curRun = 0;
    }
  }
  return maxRun;
}

function safeParseJson(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function loadPersistedState(storage: StorageLike | null): PersistedTrainerState {
  const fallback: PersistedTrainerState = {
    config: {...DEFAULT_CONFIG, operations: [...DEFAULT_CONFIG.operations]},
    history: [],
    bestStreak: 0,
    theme: 'light',
    migratedLegacyConfig: false,
  };

  if (!storage) return fallback;

  let config = fallback.config;
  let migratedLegacyConfig = false;

  try {
    const rawV3 = storage.getItem(STORAGE_CONFIG_KEY);
    if (rawV3) {
      const parsed = safeParseJson(rawV3);
      if (parsed) {
        config = sanitizeConfig(parsed);
      }
    } else {
      for (const legacyKey of LEGACY_STORAGE_CONFIG_KEYS) {
        const rawLegacy = storage.getItem(legacyKey);
        if (rawLegacy) {
          const parsed = safeParseJson(rawLegacy);
          if (parsed) {
            config = sanitizeConfig(parsed);
            migratedLegacyConfig = true;
            break;
          }
        }
      }
    }
  } catch {
    // Ignore storage read failures
  }

  let history: AttemptRecord[] = [];
  try {
    const parsedHistory = safeParseJson(storage.getItem(STORAGE_HISTORY_KEY));
    history = sanitizeHistory(parsedHistory);
  } catch {
    history = [];
  }

  let storedBestStreak = 0;
  try {
    const rawBest = storage.getItem(STORAGE_BEST_STREAK_KEY);
    if (rawBest !== null) {
      const parsedNum = Number(rawBest);
      if (Number.isInteger(parsedNum) && parsedNum >= 0) {
        storedBestStreak = parsedNum;
      }
    }
  } catch {
    storedBestStreak = 0;
  }

  const bestStreak = Math.max(storedBestStreak, computeBestStreakFromHistory(history));

  let theme: ThemeMode = 'light';
  try {
    const rawTheme = storage.getItem(STORAGE_THEME_KEY);
    if (rawTheme === 'dark' || rawTheme === 'light') {
      theme = rawTheme;
    }
  } catch {
    theme = 'light';
  }

  return {
    config,
    history,
    bestStreak,
    theme,
    migratedLegacyConfig,
  };
}

export function saveConfig(storage: StorageLike | null, config: PracticeConfig): void {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore quota / privacy mode failures
  }
}

export function saveHistory(
  storage: StorageLike | null,
  history: AttemptRecord[],
): void {
  if (!storage) return;
  try {
    storage.setItem(
      STORAGE_HISTORY_KEY,
      JSON.stringify(history.slice(0, MAX_HISTORY_ITEMS)),
    );
  } catch {
    // Ignore quota / privacy mode failures
  }
}

export function saveBestStreak(
  storage: StorageLike | null,
  bestStreak: number,
): void {
  if (!storage) return;
  try {
    const safe = Math.max(0, Math.floor(bestStreak));
    storage.setItem(STORAGE_BEST_STREAK_KEY, String(safe));
  } catch {
    // Ignore quota / privacy mode failures
  }
}

export function saveTheme(storage: StorageLike | null, theme: ThemeMode): void {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_THEME_KEY, theme);
  } catch {
    // Ignore quota / privacy mode failures
  }
}

export function clearHistoryStorage(storage: StorageLike | null): void {
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_HISTORY_KEY);
    storage.removeItem(STORAGE_BEST_STREAK_KEY);
  } catch {
    // Ignore storage failures
  }
}
