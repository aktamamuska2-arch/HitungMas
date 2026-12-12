import {describe, expect, it} from 'vitest';
import {AttemptRecord, DEFAULT_CONFIG, PracticeConfig} from '@/lib/math-engine';
import {
  MAX_HISTORY_ITEMS,
  STORAGE_BEST_STREAK_KEY,
  STORAGE_CONFIG_KEY,
  STORAGE_HISTORY_KEY,
  STORAGE_THEME_KEY,
  StorageLike,
  clearHistoryStorage,
  computeBestStreakFromHistory,
  loadPersistedState,
  sanitizeConfig,
  saveBestStreak,
  saveConfig,
  saveHistory,
  saveTheme,
} from '@/lib/storage';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & {
  dump: () => Record<string, string>;
} {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
    dump() {
      return Object.fromEntries(store.entries());
    },
  };
}

function makeAttempt(id: string, isCorrect: boolean): AttemptRecord {
  return {
    id,
    a: 24,
    b: 18,
    op: 'add',
    correctAnswer: 42,
    userAnswer: isCorrect ? 42 : 32,
    isCorrect,
    skipped: false,
    durationMs: 1800,
    digitsA: 2,
    digitsB: 2,
    timestamp: 1_700_000_000_000,
  };
}

describe('storage hydration safety & race prevention', () => {
  it('restores saved config, history, bestStreak, and theme intact when guarded before hydration', () => {
    const savedConfig: PracticeConfig = {
      ...DEFAULT_CONFIG,
      operations: ['mul'],
      digitsA: 3,
      digitsB: 2,
      answerMode: 'essay',
      choiceCount: 6,
      flashMs: 2500,
      carryMode: 'with-carry',
    };
    const savedHistory = [
      makeAttempt('a-3', true),
      makeAttempt('a-2', true),
      makeAttempt('a-1', false),
    ];

    const storage = createMemoryStorage({
      [STORAGE_CONFIG_KEY]: JSON.stringify(savedConfig),
      [STORAGE_HISTORY_KEY]: JSON.stringify(savedHistory),
      [STORAGE_BEST_STREAK_KEY]: '142',
      [STORAGE_THEME_KEY]: 'dark',
    });

    // Simulate initial mount persistence guard (must not overwrite before hydration)
    let hasHydrated = false;
    const persistIfHydrated = () => {
      if (!hasHydrated) return;
      saveConfig(storage, DEFAULT_CONFIG);
      saveHistory(storage, []);
      saveBestStreak(storage, 0);
    };
    persistIfHydrated();

    const loaded = loadPersistedState(storage);
    hasHydrated = true;

    expect(loaded.config).toEqual(savedConfig);
    expect(loaded.history).toEqual(savedHistory);
    expect(loaded.bestStreak).toBe(142);
    expect(loaded.theme).toBe('dark');
    expect(loaded.migratedLegacyConfig).toBe(false);
  });

  it('migrates legacy v2 or v1 config keys when v3 key is missing', () => {
    const storageV2 = createMemoryStorage({
      hitungmental_config_v2: JSON.stringify({
        operations: ['add', 'sub'],
        digitsA: 3,
        digitsB: 1,
        format: 'horizontal',
        allowNegative: true,
      }),
    });

    const loaded = loadPersistedState(storageV2);
    expect(loaded.migratedLegacyConfig).toBe(true);
    expect(loaded.config.operations).toEqual(['add', 'sub']);
    expect(loaded.config.digitsA).toBe(3);
    expect(loaded.config.digitsB).toBe(1);
    expect(loaded.config.format).toBe('horizontal');
    expect(loaded.config.allowNegative).toBe(true);
    // Unspecified fields fall back cleanly to defaults
    expect(loaded.config.choiceCount).toBe(DEFAULT_CONFIG.choiceCount);
  });

  it('reconciles bestStreak using max(storedBestStreak, computedFromHistory)', () => {
    const streakFiveHistory = [
      makeAttempt('h6', false),
      makeAttempt('h5', true),
      makeAttempt('h4', true),
      makeAttempt('h3', true),
      makeAttempt('h2', true),
      makeAttempt('h1', true),
    ];

    expect(computeBestStreakFromHistory(streakFiveHistory)).toBe(5);

    // Case 1: Stored bestStreak exceeds 100-item history window
    const storageHigh = createMemoryStorage({
      [STORAGE_HISTORY_KEY]: JSON.stringify(streakFiveHistory),
      [STORAGE_BEST_STREAK_KEY]: '135',
    });
    expect(loadPersistedState(storageHigh).bestStreak).toBe(135);

    // Case 2: No stored bestStreak yet (legacy user) -> computes from history
    const storageLegacy = createMemoryStorage({
      [STORAGE_HISTORY_KEY]: JSON.stringify(streakFiveHistory),
    });
    expect(loadPersistedState(storageLegacy).bestStreak).toBe(5);
  });

  it('caps saved history at MAX_HISTORY_ITEMS without fabricating metadata', () => {
    const storage = createMemoryStorage();
    const oversized = Array.from({length: 130}, (_, i) => makeAttempt(`id-${i}`, true));
    saveHistory(storage, oversized);

    const loaded = loadPersistedState(storage);
    expect(loaded.history).toHaveLength(MAX_HISTORY_ITEMS);
    expect(loaded.history[0]).toEqual(oversized[0]);
    expect(loaded.history[0]).not.toHaveProperty('skillId');
  });

  it('degrades safely on corrupted JSON and invalid fields', () => {
    const storage = createMemoryStorage({
      [STORAGE_CONFIG_KEY]: '{not-valid-json',
      [STORAGE_HISTORY_KEY]: '[{"bad": true}, "oops"]',
      [STORAGE_BEST_STREAK_KEY]: '-5',
      [STORAGE_THEME_KEY]: 'neon-purple',
    });

    const loaded = loadPersistedState(storage);
    expect(loaded.config).toEqual(DEFAULT_CONFIG);
    expect(loaded.history).toEqual([]);
    expect(loaded.bestStreak).toBe(0);
    expect(loaded.theme).toBe('light');

    const sanitized = sanitizeConfig({
      operations: ['div', 'add'],
      digitsA: 99,
      randomMin: 4,
      randomMax: 2,
      choiceCount: 9,
    });
    expect(sanitized.operations).toEqual(['add']);
    expect(sanitized.digitsA).toBe(DEFAULT_CONFIG.digitsA);
    expect(sanitized.randomMin).toBe(2);
    expect(sanitized.randomMax).toBe(4);
    expect(sanitized.choiceCount).toBe(DEFAULT_CONFIG.choiceCount);
  });

  it('clears history and bestStreak while preserving config and theme', () => {
    const storage = createMemoryStorage();
    saveConfig(storage, {...DEFAULT_CONFIG, digitsA: 3});
    saveTheme(storage, 'dark');
    saveHistory(storage, [makeAttempt('x1', true)]);
    saveBestStreak(storage, 25);

    clearHistoryStorage(storage);

    const loaded = loadPersistedState(storage);
    expect(loaded.history).toEqual([]);
    expect(loaded.bestStreak).toBe(0);
    expect(loaded.config.digitsA).toBe(3);
    expect(loaded.theme).toBe('dark');
  });
});
