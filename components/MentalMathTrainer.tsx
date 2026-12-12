'use client';

import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AnimatePresence, motion, useReducedMotion} from 'motion/react';
import {
  AlertTriangle,
  AlignJustify,
  ArrowRight,
  Check,
  Delete,
  Eye,
  EyeOff,
  HelpCircle,
  Keyboard,
  Moon,
  Play,
  RotateCcw,
  SkipForward,
  Sun,
  Timer,
  Volume2,
  X,
} from 'lucide-react';
import {
  AnswerMode,
  AttemptRecord,
  CarryMode,
  ChainProblem,
  DEFAULT_CONFIG,
  DigitCount,
  DigitOption,
  DisplayFormat,
  FlashDurationMs,
  MathProblem,
  OPERATION_META,
  Operation,
  PracticeConfig,
  PracticeMode,
  buildMentalHint,
  formatChainStepSpeech,
  formatProblemSpeech,
  speakIndonesian,
  tryGenerateChainProblem,
  tryGenerateProblem,
  validatePracticeConfig,
} from '@/lib/math-engine';
import {
  ThemeMode,
  clearHistoryStorage,
  loadPersistedState,
  saveBestStreak,
  saveConfig,
  saveHistory,
  saveTheme,
} from '@/lib/storage';
import {
  computeAttemptDurationMs,
  computeElapsedTenthsSec,
  computeSprintRemainingSeconds,
  createSprintDeadline,
  getMonotonicNow,
  isSprintExpired,
} from '@/lib/timer';
import FluencyPanel, {formatDuration} from '@/components/FluencyPanel';

const INITIAL_PROBLEM: MathProblem = {
  id: 'initial-1',
  a: 24,
  b: 18,
  op: 'add',
  answer: 42,
  choices: [32, 42, 52, 62],
  questionType: 'choice',
  digitsA: 2,
  digitsB: 2,
  isReview: false,
  createdAt: 0,
};

const INITIAL_CHAIN: ChainProblem = {
  id: 'chain-init',
  steps: [
    {op: 'start', value: 24, runningTotal: 24},
    {op: 'add', value: 18, runningTotal: 42},
    {op: 'sub', value: 9, runningTotal: 33},
    {op: 'add', value: 15, runningTotal: 48},
  ],
  answer: 48,
  choices: [28, 38, 48, 58],
  questionType: 'choice',
  createdAt: 0,
};

const CHOICE_KEYS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;

const DIGIT_OPTIONS: {value: DigitOption; label: string}[] = [
  {value: 1, label: '1'},
  {value: 2, label: '2'},
  {value: 3, label: '3'},
  {value: 4, label: '4'},
  {value: 'random', label: 'Acak'},
];

const RANDOM_RANGE_PRESETS: {min: DigitCount; max: DigitCount; label: string}[] = [
  {min: 1, max: 2, label: '1–2 digit'},
  {min: 1, max: 3, label: '1–3 digit'},
  {min: 1, max: 4, label: '1–4 digit'},
  {min: 2, max: 3, label: '2–3 digit'},
  {min: 2, max: 4, label: '2–4 digit'},
];

const FLASH_OPTIONS: {value: FlashDurationMs; label: string}[] = [
  {value: 0, label: 'Selalu'},
  {value: 1500, label: '1.5d'},
  {value: 2500, label: '2.5d'},
  {value: 4000, label: '4d'},
];

const CARRY_OPTIONS: {value: CarryMode; label: string}[] = [
  {value: 'any', label: 'Semua'},
  {value: 'no-carry', label: 'Tanpa'},
  {value: 'with-carry', label: 'Wajib'},
];

export default function MentalMathTrainer() {
  const prefersReducedMotion = useReducedMotion();
  const inputRef = useRef<HTMLInputElement>(null);

  const [config, setConfig] = useState<PracticeConfig>(DEFAULT_CONFIG);
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [sessionStarted, setSessionStarted] = useState<boolean>(false);
  const [problem, setProblem] = useState<MathProblem>(INITIAL_PROBLEM);

  // Flash working-memory state (hide equation after N ms)
  const [isEquationHidden, setIsEquationHidden] = useState<boolean>(false);

  // Flash Anzan (Chain) state
  const [chainProblem, setChainProblem] = useState<ChainProblem>(INITIAL_CHAIN);
  const [chainPhase, setChainPhase] = useState<'idle' | 'playing' | 'answering'>('idle');
  const [chainStepIdx, setChainStepIdx] = useState<number>(0);

  // Essay & Multiple Choice answer states
  const [inputValue, setInputValue] = useState<string>('');
  const [showKeypad, setShowKeypad] = useState<boolean>(false);
  const [selectedChoice, setSelectedChoice] = useState<number | null>(null);

  const [feedback, setFeedback] = useState<{
    type: 'correct' | 'wrong';
    message: string;
  } | null>(null);

  // Progressive step-by-step mental hint (0 = hidden, 1..N = steps revealed)
  const [hintStepCount, setHintStepCount] = useState<number>(0);

  const [history, setHistory] = useState<AttemptRecord[]>([]);
  const [streak, setStreak] = useState<number>(0);
  const [bestStreak, setBestStreak] = useState<number>(0);
  const [questionIndex, setQuestionIndex] = useState<number>(1);
  const [elapsedSec, setElapsedSec] = useState<number>(0);

  // Sprint 60s timer state
  const [sprintRemaining, setSprintRemaining] = useState<number>(60);
  const [sprintActive, setSprintActive] = useState<boolean>(false);
  const [sprintFinished, setSprintFinished] = useState<boolean>(false);
  const [sprintSessionIds, setSprintSessionIds] = useState<string[]>([]);

  const isTransitioningRef = useRef<boolean>(false);
  const hasHydratedRef = useRef<boolean>(false);
  const problemStartMonoRef = useRef<number | null>(null);
  const sprintDeadlineRef = useRef<number | null>(null);
  const advanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chainTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const historyRef = useRef<AttemptRecord[]>([]);
  const sessionStartedRef = useRef<boolean>(false);

  useEffect(() => {
    historyRef.current = history;
  }, [history]);

  useEffect(() => {
    sessionStartedRef.current = sessionStarted;
  }, [sessionStarted]);

  const activeQuestionType: 'choice' | 'essay' =
    config.mode === 'chain'
      ? config.answerMode === 'mixed'
        ? chainProblem.questionType
        : config.answerMode
      : config.answerMode === 'mixed'
        ? problem.questionType
        : config.answerMode;

  const focusInput = useCallback(() => {
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }, []);

  const clearFlashTimer = useCallback(() => {
    if (flashTimerRef.current) {
      clearTimeout(flashTimerRef.current);
      flashTimerRef.current = null;
    }
  }, []);

  const clearChainTimer = useCallback(() => {
    if (chainTimerRef.current) {
      clearTimeout(chainTimerRef.current);
      chainTimerRef.current = null;
    }
  }, []);

  const scheduleFlashHide = useCallback(
    (ms: FlashDurationMs, audioOnly: boolean) => {
      clearFlashTimer();
      if (audioOnly) {
        setIsEquationHidden(true);
        return;
      }
      setIsEquationHidden(false);
      if (ms > 0) {
        flashTimerRef.current = setTimeout(() => {
          setIsEquationHidden(true);
        }, ms);
      }
    },
    [clearFlashTimer],
  );

  // Hydrate saved config, history, bestStreak & theme from localStorage without race overwrites
  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      const storage = typeof window !== 'undefined' ? window.localStorage : null;
      const loaded = loadPersistedState(storage);
      hasHydratedRef.current = true;

      setConfig(loaded.config);
      setHistory(loaded.history);
      historyRef.current = loaded.history;
      setBestStreak(loaded.bestStreak);
      setTheme(loaded.theme);
      document.documentElement.classList.toggle('dark', loaded.theme === 'dark');

      if (loaded.migratedLegacyConfig) {
        saveConfig(storage, loaded.config);
      }

      const freshProblem = tryGenerateProblem(loaded.config, loaded.history);
      if (freshProblem.ok) {
        setProblem(freshProblem.problem);
      }
      problemStartMonoRef.current = null;
      sprintDeadlineRef.current = null;

      const freshChain = tryGenerateChainProblem(loaded.config);
      if (freshChain.ok) {
        setChainProblem(freshChain.problem);
      }
    });

    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleThemeChange = (nextTheme: ThemeMode) => {
    setTheme(nextTheme);
    document.documentElement.classList.toggle('dark', nextTheme === 'dark');
    saveTheme(typeof window !== 'undefined' ? window.localStorage : null, nextTheme);
  };

  // Persist config, history & bestStreak ONLY after hydration has completed
  useEffect(() => {
    if (!hasHydratedRef.current) return;
    saveConfig(typeof window !== 'undefined' ? window.localStorage : null, config);
  }, [config]);

  useEffect(() => {
    if (!hasHydratedRef.current) return;
    saveHistory(typeof window !== 'undefined' ? window.localStorage : null, history);
  }, [history]);

  useEffect(() => {
    if (!hasHydratedRef.current) return;
    saveBestStreak(typeof window !== 'undefined' ? window.localStorage : null, bestStreak);
  }, [bestStreak]);

  // Live monotonic elapsed timer for current question (only runs after user clicks Mulai)
  useEffect(() => {
    const timer = setInterval(() => {
      if (!sessionStarted || sprintFinished || problemStartMonoRef.current === null) return;
      if (config.mode === 'chain' && chainPhase !== 'answering') return;
      setElapsedSec(computeElapsedTenthsSec(problemStartMonoRef.current));
    }, 200);
    return () => clearInterval(timer);
  }, [sessionStarted, sprintFinished, config.mode, chainPhase]);

  // Drift-free absolute-deadline Sprint 60s countdown
  useEffect(() => {
    if (config.mode !== 'sprint60' || !sprintActive || sprintFinished) return;
    const deadlineInterval = setInterval(() => {
      const nowWall = Date.now();
      const remaining = computeSprintRemainingSeconds(sprintDeadlineRef.current, nowWall);
      if (isSprintExpired(sprintDeadlineRef.current, nowWall) || remaining <= 0) {
        if (advanceTimerRef.current) {
          clearTimeout(advanceTimerRef.current);
          advanceTimerRef.current = null;
        }
        clearFlashTimer();
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel();
        }
        sprintDeadlineRef.current = null;
        problemStartMonoRef.current = null;
        setSprintRemaining(0);
        setSprintActive(false);
        setSprintFinished(true);
        return;
      }
      setSprintRemaining(remaining);
    }, 200);
    return () => clearInterval(deadlineInterval);
  }, [config.mode, sprintActive, sprintFinished, clearFlashTimer]);

  // Cleanup all timers & speech on unmount
  useEffect(() => {
    return () => {
      if (advanceTimerRef.current) clearTimeout(advanceTimerRef.current);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      if (chainTimerRef.current) clearTimeout(chainTimerRef.current);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Flash Anzan (Chain) sequence runner
  const playChainSequence = useCallback(
    (targetChain: ChainProblem, activeCfg: PracticeConfig) => {
      clearChainTimer();
      problemStartMonoRef.current = null;
      setChainPhase('playing');
      setChainStepIdx(0);
      setInputValue('');
      setSelectedChoice(null);
      setFeedback(null);
      isTransitioningRef.current = false;

      const stepMs = activeCfg.chainSpeedMs;

      const advanceStep = (idx: number) => {
        setChainStepIdx(idx);
        if (activeCfg.audioEnabled && targetChain.steps[idx]) {
          speakIndonesian(formatChainStepSpeech(targetChain.steps[idx]));
        }

        chainTimerRef.current = setTimeout(() => {
          if (idx + 1 < targetChain.steps.length) {
            advanceStep(idx + 1);
          } else {
            setChainPhase('answering');
            problemStartMonoRef.current = getMonotonicNow();
            setElapsedSec(0);
            const qType =
              activeCfg.answerMode === 'mixed'
                ? targetChain.questionType
                : activeCfg.answerMode;
            if (qType === 'essay') {
              focusInput();
            }
          }
        }, stepMs);
      };

      advanceStep(0);
    },
    [clearChainTimer, focusInput],
  );

  const stopPracticeSession = useCallback(() => {
    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    clearFlashTimer();
    clearChainTimer();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }

    problemStartMonoRef.current = null;
    sprintDeadlineRef.current = null;
    setSessionStarted(false);
    setSprintActive(false);
    setSprintFinished(false);
    setSprintRemaining(60);
    setSprintSessionIds([]);
    setElapsedSec(0);
    setChainPhase('idle');
    setIsEquationHidden(false);
    setInputValue('');
    setSelectedChoice(null);
    setFeedback(null);
    setHintStepCount(0);
    setQuestionIndex(1);
    isTransitioningRef.current = false;
  }, [clearChainTimer, clearFlashTimer]);

  const startNewChain = useCallback(
    (activeCfg: PracticeConfig = config) => {
      const result = tryGenerateChainProblem(activeCfg);
      if (!result.ok) {
        stopPracticeSession();
        return;
      }
      setChainProblem(result.problem);
      setQuestionIndex((prev) => prev + 1);
      playChainSequence(result.problem, activeCfg);
    },
    [config, playChainSequence, stopPracticeSession],
  );

  const loadNextProblem = useCallback(
    (nextConfig: PracticeConfig = config) => {
      if (advanceTimerRef.current) {
        clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = null;
      }

      if (nextConfig.mode === 'chain') {
        startNewChain(nextConfig);
        return;
      }

      const generated = tryGenerateProblem(nextConfig, historyRef.current);
      if (!generated.ok) {
        stopPracticeSession();
        return;
      }

      const next = generated.problem;
      setProblem(next);
      problemStartMonoRef.current = getMonotonicNow();
      setElapsedSec(0);
      setInputValue('');
      setSelectedChoice(null);
      setFeedback(null);
      setHintStepCount(0);
      setQuestionIndex((prev) => prev + 1);
      isTransitioningRef.current = false;

      scheduleFlashHide(nextConfig.flashMs, nextConfig.audioEnabled && nextConfig.audioOnly);

      if (nextConfig.audioEnabled) {
        speakIndonesian(formatProblemSpeech(next));
      }

      const qType =
        nextConfig.answerMode === 'mixed' ? next.questionType : nextConfig.answerMode;
      if (qType === 'essay') {
        focusInput();
      }
    },
    [config, focusInput, scheduleFlashHide, startNewChain, stopPracticeSession],
  );

  const updateConfig = useCallback(
    (updater: (prev: PracticeConfig) => PracticeConfig, regenerate = true) => {
      if (advanceTimerRef.current) {
        clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = null;
      }
      setConfig((prev) => {
        const next = updater(prev);
        const validation = validatePracticeConfig(next);

        if (!validation.valid) {
          if (sessionStartedRef.current) {
            clearFlashTimer();
            clearChainTimer();
            if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
              window.speechSynthesis.cancel();
            }
            problemStartMonoRef.current = null;
            sprintDeadlineRef.current = null;
            setSessionStarted(false);
            setSprintActive(false);
            setSprintFinished(false);
            setSprintRemaining(60);
            setChainPhase('idle');
            setElapsedSec(0);
            setInputValue('');
            setSelectedChoice(null);
            setFeedback(null);
            setHintStepCount(0);
            isTransitioningRef.current = false;
          }
          return next;
        }

        if (regenerate && sessionStartedRef.current) {
          if (next.mode === 'chain') {
            clearChainTimer();
            const freshChain = tryGenerateChainProblem(next);
            if (freshChain.ok) {
              setChainProblem(freshChain.problem);
            }
            problemStartMonoRef.current = null;
            setChainPhase('idle');
            setSessionStarted(false);
            setInputValue('');
            setSelectedChoice(null);
            setFeedback(null);
            isTransitioningRef.current = false;
          } else {
            const generated = tryGenerateProblem(next, historyRef.current);
            if (generated.ok) {
              const fresh = generated.problem;
              setProblem(fresh);
              problemStartMonoRef.current = getMonotonicNow();
              setElapsedSec(0);
              setInputValue('');
              setSelectedChoice(null);
              setFeedback(null);
              setHintStepCount(0);
              isTransitioningRef.current = false;
              scheduleFlashHide(next.flashMs, next.audioEnabled && next.audioOnly);
              if (next.audioEnabled) {
                speakIndonesian(formatProblemSpeech(fresh));
              }
              const qType =
                next.answerMode === 'mixed' ? fresh.questionType : next.answerMode;
              if (qType === 'essay') {
                focusInput();
              }
            }
          }
        }
        return next;
      });
    },
    [clearChainTimer, clearFlashTimer, focusInput, scheduleFlashHide],
  );

  const handleAnswerModeChange = useCallback(
    (answerMode: AnswerMode) => {
      updateConfig((prev) => ({...prev, answerMode}), false);
      setSelectedChoice(null);
      setInputValue('');
      setFeedback(null);
      isTransitioningRef.current = false;

      if (!sessionStartedRef.current) {
        return;
      }

      if (config.mode === 'chain') {
        if (answerMode === 'essay' && chainPhase === 'answering') {
          focusInput();
        }
        return;
      }

      if (answerMode === 'mixed') {
        const generated = tryGenerateProblem({...config, answerMode}, historyRef.current);
        if (generated.ok) {
          const next = generated.problem;
          setProblem(next);
          problemStartMonoRef.current = getMonotonicNow();
          setElapsedSec(0);
          setHintStepCount(0);
          if (next.questionType === 'essay') {
            focusInput();
          }
        }
      } else if (answerMode === 'essay') {
        focusInput();
      }
    },
    [chainPhase, config, focusInput, updateConfig],
  );

  const toggleOperation = (op: Operation) => {
    updateConfig((prev) => {
      const exists = prev.operations.includes(op);
      if (exists && prev.operations.length === 1) {
        return prev;
      }
      const nextOps = exists
        ? prev.operations.filter((item) => item !== op)
        : [...prev.operations, op];
      return {...prev, operations: nextOps};
    });
  };

  const handleFocusSingleOperation = (op: Operation) => {
    updateConfig((prev) => ({
      ...prev,
      operations: [op],
      mode: prev.mode === 'chain' && op === 'mul' ? 'relaxed' : prev.mode,
    }));
    const target = document.getElementById('latihan');
    target?.scrollIntoView({behavior: 'smooth'});
  };

  const startPracticeSession = useCallback(
    (overrideConfig?: PracticeConfig) => {
      const activeCfg = overrideConfig ?? config;
      const validation = validatePracticeConfig(activeCfg);
      if (!validation.valid) {
        return;
      }

      if (advanceTimerRef.current) {
        clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = null;
      }
      clearFlashTimer();
      clearChainTimer();

      setSessionStarted(true);
      setStreak(0);
      setQuestionIndex(1);
      setElapsedSec(0);
      setInputValue('');
      setSelectedChoice(null);
      setFeedback(null);
      setHintStepCount(0);
      setSprintFinished(false);
      setSprintSessionIds([]);
      isTransitioningRef.current = false;

      if (activeCfg.mode === 'chain') {
        const generated = tryGenerateChainProblem(activeCfg);
        if (!generated.ok) {
          stopPracticeSession();
          return;
        }
        sprintDeadlineRef.current = null;
        setSprintActive(false);
        setChainProblem(generated.problem);
        playChainSequence(generated.problem, activeCfg);
        return;
      }

      const generated = tryGenerateProblem(activeCfg, historyRef.current);
      if (!generated.ok) {
        stopPracticeSession();
        return;
      }

      if (activeCfg.mode === 'sprint60') {
        sprintDeadlineRef.current = createSprintDeadline(Date.now());
        setSprintRemaining(60);
        setSprintActive(true);
      } else {
        sprintDeadlineRef.current = null;
        setSprintActive(false);
      }

      const fresh = generated.problem;
      setProblem(fresh);
      problemStartMonoRef.current = getMonotonicNow();
      scheduleFlashHide(activeCfg.flashMs, activeCfg.audioEnabled && activeCfg.audioOnly);

      if (activeCfg.audioEnabled) {
        speakIndonesian(formatProblemSpeech(fresh));
      }

      const qType =
        activeCfg.answerMode === 'mixed' ? fresh.questionType : activeCfg.answerMode;
      if (qType === 'essay') {
        focusInput();
      }
    },
    [
      clearChainTimer,
      clearFlashTimer,
      config,
      focusInput,
      playChainSequence,
      scheduleFlashHide,
      stopPracticeSession,
    ],
  );

  const startSprint = () => {
    startPracticeSession({...config, mode: 'sprint60'});
  };

  const switchMode = (mode: PracticeMode) => {
    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    clearFlashTimer();
    clearChainTimer();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }

    const nextConfig: PracticeConfig = {...config, mode};
    setConfig(nextConfig);
    problemStartMonoRef.current = null;
    sprintDeadlineRef.current = null;
    setSessionStarted(false);
    setSprintActive(false);
    setSprintFinished(false);
    setSprintRemaining(60);
    setSprintSessionIds([]);
    setElapsedSec(0);
    setInputValue('');
    setSelectedChoice(null);
    setFeedback(null);
    setHintStepCount(0);
    setIsEquationHidden(false);
    setQuestionIndex(1);
    isTransitioningRef.current = false;

    if (mode === 'chain') {
      const nextChain = tryGenerateChainProblem(nextConfig);
      if (nextChain.ok) {
        setChainProblem(nextChain.problem);
      }
      setChainPhase('idle');
    } else {
      const nextProblem = tryGenerateProblem(nextConfig, historyRef.current);
      if (nextProblem.ok) {
        setProblem(nextProblem.problem);
      }
    }
  };

  const currentExpectedAnswer =
    config.mode === 'chain' ? chainProblem.answer : problem.answer;

  const currentChoices =
    config.mode === 'chain' ? chainProblem.choices : problem.choices;

  const buildAttemptRecord = useCallback(
    (chosenValue: number | null, isCorrect: boolean, skipped: boolean): AttemptRecord => {
      const durationMs = computeAttemptDurationMs(problemStartMonoRef.current);
      const wallNow = Date.now();
      if (config.mode === 'chain') {
        const expr = chainProblem.steps
          .map((s) =>
            s.op === 'start'
              ? `${s.value}`
              : `${s.op === 'add' ? '+' : '−'} ${s.value}`,
          )
          .join(' ');
        return {
          id: `${chainProblem.id}-${wallNow}`,
          a: chainProblem.steps[0]?.value ?? 0,
          b: chainProblem.steps.length,
          op: 'add',
          correctAnswer: chainProblem.answer,
          userAnswer: chosenValue,
          isCorrect,
          skipped,
          durationMs,
          digitsA: String(chainProblem.steps[0]?.value ?? 0).length,
          digitsB: chainProblem.steps.length,
          mode: 'chain',
          expressionLabel: `Berantai: ${expr}`,
          timestamp: wallNow,
        };
      }

      return {
        id: `${problem.id}-${wallNow}`,
        a: problem.a,
        b: problem.b,
        op: problem.op,
        correctAnswer: problem.answer,
        userAnswer: chosenValue,
        isCorrect,
        skipped,
        durationMs,
        digitsA: problem.digitsA,
        digitsB: problem.digitsB,
        mode: config.mode,
        timestamp: wallNow,
      };
    },
    [chainProblem, config.mode, problem],
  );

  // Record answer for Multiple Choice (works for Relaxed, Sprint, and Chain)
  const recordChoiceAnswer = useCallback(
    (chosenValue: number | null, skipped = false) => {
      if (sprintFinished || isTransitioningRef.current) return;
      if (config.mode === 'chain' && chainPhase !== 'answering') return;
      isTransitioningRef.current = true;
      clearFlashTimer();
      setIsEquationHidden(false);

      if (config.mode === 'sprint60' && !sprintActive) {
        sprintDeadlineRef.current = createSprintDeadline(Date.now());
        setSprintActive(true);
      }

      const isCorrect = !skipped && chosenValue === currentExpectedAnswer;
      const record = buildAttemptRecord(chosenValue, isCorrect, skipped);

      setSelectedChoice(chosenValue);
      setHistory((prev) => [record, ...prev].slice(0, 100));
      if (config.mode === 'sprint60') {
        setSprintSessionIds((prev) => [record.id, ...prev]);
      }

      if (isCorrect) {
        setStreak((prev) => {
          const next = prev + 1;
          setBestStreak((best) => Math.max(best, next));
          return next;
        });
        setFeedback({
          type: 'correct',
          message: `Benar (${formatDuration(record.durationMs)})`,
        });
        advanceTimerRef.current = setTimeout(
          () => {
            loadNextProblem();
          },
          config.mode === 'chain' ? 850 : prefersReducedMotion ? 120 : 260,
        );
      } else {
        setStreak(0);
        if (skipped) {
          setFeedback({
            type: 'wrong',
            message: `Dilewati · Jawaban benar: ${currentExpectedAnswer}`,
          });
          advanceTimerRef.current = setTimeout(() => {
            loadNextProblem();
          }, 700);
        } else {
          setFeedback({
            type: 'wrong',
            message: `Kurang tepat · Jawaban benar: ${currentExpectedAnswer}`,
          });
          if (config.mode === 'sprint60') {
            advanceTimerRef.current = setTimeout(() => {
              loadNextProblem();
            }, 480);
          }
        }
      }
    },
    [
      sprintFinished,
      config.mode,
      chainPhase,
      clearFlashTimer,
      sprintActive,
      currentExpectedAnswer,
      buildAttemptRecord,
      loadNextProblem,
      prefersReducedMotion,
    ],
  );

  // Record answer for Essay (works for Relaxed, Sprint, and Chain)
  const recordEssayAnswer = useCallback(
    (parsedAnswer: number | null, isCorrect: boolean, skipped = false) => {
      if (sprintFinished || isTransitioningRef.current) return;
      if (config.mode === 'chain' && chainPhase !== 'answering') return;
      isTransitioningRef.current = true;
      clearFlashTimer();
      setIsEquationHidden(false);

      if (config.mode === 'sprint60' && !sprintActive) {
        sprintDeadlineRef.current = createSprintDeadline(Date.now());
        setSprintActive(true);
      }

      const record = buildAttemptRecord(parsedAnswer, isCorrect, skipped);

      setHistory((prev) => [record, ...prev].slice(0, 100));
      if (config.mode === 'sprint60') {
        setSprintSessionIds((prev) => [record.id, ...prev]);
      }

      if (isCorrect) {
        setStreak((prev) => {
          const next = prev + 1;
          setBestStreak((best) => Math.max(best, next));
          return next;
        });
        setFeedback({
          type: 'correct',
          message: `Benar (${formatDuration(record.durationMs)})`,
        });
        advanceTimerRef.current = setTimeout(
          () => {
            loadNextProblem();
          },
          config.mode === 'chain' ? 850 : prefersReducedMotion ? 100 : 200,
        );
      } else {
        setStreak(0);
        if (skipped) {
          setFeedback({
            type: 'wrong',
            message: `Dilewati · Jawaban benar: ${currentExpectedAnswer}`,
          });
          advanceTimerRef.current = setTimeout(() => {
            loadNextProblem();
          }, 700);
        } else {
          setFeedback({
            type: 'wrong',
            message: `Kurang tepat · Jawaban benar: ${currentExpectedAnswer}`,
          });
          if (config.mode === 'sprint60') {
            advanceTimerRef.current = setTimeout(() => {
              loadNextProblem();
            }, 480);
          } else {
            isTransitioningRef.current = false;
          }
        }
      }
    },
    [
      sprintFinished,
      config.mode,
      chainPhase,
      clearFlashTimer,
      sprintActive,
      buildAttemptRecord,
      loadNextProblem,
      prefersReducedMotion,
      currentExpectedAnswer,
    ],
  );

  const handleEssayInputChange = (raw: string) => {
    if (sprintFinished || isTransitioningRef.current) return;
    if (config.mode === 'chain' && chainPhase !== 'answering') return;

    const cleaned = raw.replace(/[^\d-]/g, '').replace(/(?!^)-/g, '');
    setInputValue(cleaned);

    if (config.mode === 'sprint60' && !sprintActive && cleaned.length > 0) {
      sprintDeadlineRef.current = createSprintDeadline();
      setSprintActive(true);
    }

    if (feedback?.type === 'wrong') {
      setFeedback(null);
    }

    if (config.autoSubmit && cleaned !== '' && cleaned !== '-') {
      const numeric = Number(cleaned);
      if (Number.isFinite(numeric) && cleaned === String(currentExpectedAnswer)) {
        recordEssayAnswer(numeric, true, false);
      }
    }
  };

  const handleEssaySubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (sprintFinished || isTransitioningRef.current) return;
    if (config.mode === 'chain' && chainPhase !== 'answering') return;

    const trimmed = inputValue.trim();
    if (trimmed === '' || trimmed === '-') {
      focusInput();
      return;
    }

    if (config.mode === 'sprint60' && !sprintActive) {
      sprintDeadlineRef.current = createSprintDeadline();
      setSprintActive(true);
    }

    const numeric = Number(trimmed);
    if (!Number.isFinite(numeric)) return;

    const isCorrect = numeric === currentExpectedAnswer;
    recordEssayAnswer(numeric, isCorrect, false);
  };

  const handleKeypadPress = (key: string) => {
    if (key === 'backspace') {
      handleEssayInputChange(inputValue.slice(0, -1));
    } else if (key === 'submit') {
      handleEssaySubmit();
    } else if (key === '-') {
      if (inputValue.startsWith('-')) {
        handleEssayInputChange(inputValue.slice(1));
      } else {
        handleEssayInputChange(`-${inputValue}`);
      }
    } else {
      handleEssayInputChange(`${inputValue}${key}`);
    }
    focusInput();
  };

  // Keyboard shortcuts for Multiple Choice mode (1-6 / A-F, Enter/Space to advance on wrong)
  useEffect(() => {
    if (!sessionStarted) return;
    if (activeQuestionType !== 'choice') return;
    if (config.mode === 'chain' && chainPhase !== 'answering') return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (sprintFinished) return;

      const key = e.key.toLowerCase();
      if (feedback?.type === 'wrong' && config.mode !== 'sprint60') {
        if (key === 'enter' || key === ' ') {
          e.preventDefault();
          loadNextProblem();
        }
        return;
      }

      const keyMap: Record<string, number> = {
        '1': 0,
        '2': 1,
        '3': 2,
        '4': 3,
        '5': 4,
        '6': 5,
        a: 0,
        b: 1,
        c: 2,
        d: 3,
        e: 4,
        f: 5,
      };
      if (key in keyMap) {
        const idx = keyMap[key];
        const choice = currentChoices[idx];
        if (choice !== undefined) {
          e.preventDefault();
          recordChoiceAnswer(choice, false);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    sessionStarted,
    activeQuestionType,
    config.mode,
    chainPhase,
    sprintFinished,
    feedback,
    currentChoices,
    recordChoiceAnswer,
    loadNextProblem,
  ]);

  const resetSession = () => {
    setStreak(0);
    stopPracticeSession();
  };

  const clearHistory = () => {
    setHistory([]);
    historyRef.current = [];
    setStreak(0);
    setBestStreak(0);
    clearHistoryStorage(typeof window !== 'undefined' ? window.localStorage : null);
  };

  const handlePeekEquation = () => {
    setIsEquationHidden(false);
    if (config.flashMs > 0 && !(config.audioEnabled && config.audioOnly)) {
      clearFlashTimer();
      flashTimerRef.current = setTimeout(() => {
        setIsEquationHidden(true);
      }, config.flashMs);
    }
  };

  const handleReplayAudio = () => {
    if (config.mode === 'chain') {
      playChainSequence(chainProblem, config);
    } else {
      speakIndonesian(formatProblemSpeech(problem));
    }
  };

  const hint = useMemo(() => buildMentalHint(problem), [problem]);
  const configValidation = useMemo(() => validatePracticeConfig(config), [config]);
  const isConfigValid = configValidation.valid;

  const sprintSummary = useMemo(() => {
    const setIds = new Set(sprintSessionIds);
    const items = history.filter((h) => setIds.has(h.id));
    const total = items.length;
    const correct = items.filter((h) => h.isCorrect).length;
    const accuracy = total > 0 ? Math.round((correct / total) * 100) : 0;
    return {total, correct, accuracy};
  }, [history, sprintSessionIds]);

  const activeOpLabels = config.operations
    .map((op) => OPERATION_META[op].shortLabel)
    .join(', ');

  const opSymbol = OPERATION_META[problem.op].symbol;
  const maxOperandDigits = Math.max(
    String(problem.a).length,
    String(problem.b).length,
    String(Math.abs(problem.answer)).length,
  );
  const verticalColumnChars = Math.max(4, maxOperandDigits + 1);

  const isAudioHiddenMode = config.audioEnabled && config.audioOnly && feedback === null;
  const shouldVeilEquation =
    config.mode !== 'chain' && (isEquationHidden || isAudioHiddenMode) && feedback === null;

  const renderChoiceButtons = (choices: number[], expected: number, keyPrefix: string) => (
    <div
      role="group"
      aria-label="Pilihan jawaban"
      className="mx-auto mt-6 grid max-w-lg grid-cols-1 gap-3 sm:grid-cols-2"
    >
      {choices.map((choice, idx) => {
        const letter = CHOICE_KEYS[idx];
        const isAnswered = feedback !== null;
        const isSelected = selectedChoice === choice;
        const isRightAnswer = choice === expected;

        let buttonStyle =
          'border-slate-200 bg-white text-slate-900 hover:border-slate-400 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-100 dark:hover:border-slate-600 dark:hover:bg-slate-800/80';
        let badgeStyle =
          'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';

        if (isAnswered) {
          if (isRightAnswer) {
            buttonStyle =
              'border-emerald-600 bg-emerald-50 text-emerald-900 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-100';
            badgeStyle = 'bg-emerald-600 text-white';
          } else if (isSelected) {
            buttonStyle =
              'border-red-500 bg-red-50 text-red-900 dark:border-red-500 dark:bg-red-950/60 dark:text-red-100';
            badgeStyle = 'bg-red-600 text-white';
          } else {
            buttonStyle =
              'border-slate-200 bg-white text-slate-400 opacity-65 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-500';
            badgeStyle =
              'bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500';
          }
        }

        return (
          <button
            key={`${keyPrefix}-opt-${idx}`}
            type="button"
            disabled={isAnswered}
            onClick={() => recordChoiceAnswer(choice, false)}
            className={`group flex min-h-14 items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-default ${buttonStyle}`}
          >
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md font-mono text-xs font-semibold transition-colors ${badgeStyle}`}
            >
              {letter}
            </span>
            <span className="flex-1 text-right font-mono text-xl font-semibold tabular-nums sm:text-2xl">
              {choice}
            </span>
            {isAnswered && isRightAnswer && (
              <Check
                className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400"
                aria-hidden="true"
              />
            )}
            {isAnswered && isSelected && !isRightAnswer && (
              <X
                className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400"
                aria-hidden="true"
              />
            )}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-screen bg-white text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      {/* Top Bar Contract: 3 single-row zones */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-950/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
          <a
            href="#latihan"
            className="shrink-0 whitespace-nowrap text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100"
          >
            HitungMental
          </a>

          <nav
            aria-label="Navigasi utama"
            className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex dark:text-slate-400"
          >
            <a
              href="#latihan"
              className="shrink-0 whitespace-nowrap transition-colors hover:text-slate-900 hover:underline hover:underline-offset-4 dark:hover:text-slate-100"
            >
              Latihan
            </a>
            <a
              href="#riwayat"
              className="shrink-0 whitespace-nowrap transition-colors hover:text-slate-900 hover:underline hover:underline-offset-4 dark:hover:text-slate-100"
            >
              Kelancaran
            </a>
            <a
              href="#panduan"
              className="shrink-0 whitespace-nowrap transition-colors hover:text-slate-900 hover:underline hover:underline-offset-4 dark:hover:text-slate-100"
            >
              Trik Mental
            </a>
          </nav>

          <div className="flex shrink-0 items-center">
            <button
              type="button"
              onClick={resetSession}
              className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-slate-200"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Mulai Ulang</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-10">
        {/* Hero Intro & Theme Switcher */}
        <section id="latihan" className="mb-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="max-w-2xl text-2xl font-bold tracking-tight text-slate-900 text-balance sm:text-3xl dark:text-slate-100">
                Latihan Hitung Mental
              </h1>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Dilengkapi mode Kilas Memori, Berantai (Flash Anzan), Suara, petunjuk kiri-ke-kanan bertahap, serta pengulangan adaptif.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                <span>Runtunan: {streak}</span>
                <span aria-hidden="true">·</span>
                <span>Terbaik: {bestStreak}</span>
                <span aria-hidden="true">·</span>
                <span>Dijawab: {history.length}</span>
              </div>

              <div
                role="group"
                aria-label="Pilih tema tampilan"
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900"
              >
                <button
                  type="button"
                  onClick={() => handleThemeChange('light')}
                  aria-pressed={theme === 'light'}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                    theme === 'light'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Putih</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleThemeChange('dark')}
                  aria-pressed={theme === 'dark'}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                    theme === 'dark'
                      ? 'bg-slate-950 text-slate-100 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Gelap</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Two-Zone Educational Sandbox Layout */}
        <section className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          {/* Left Zone: Interactive Problem Stage */}
          <div className="lg:col-span-7 xl:col-span-8">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-10 dark:border-slate-800 dark:bg-slate-900">
              {/* Quiet Unboxed Stage Metadata */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <div className="flex flex-wrap items-center gap-2">
                  {config.mode === 'chain' ? (
                    <>
                      <span>Berantai (Flash Anzan)</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {chainProblem.steps.length} angka
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{(config.chainSpeedMs / 1000).toFixed(1)}d / angka</span>
                    </>
                  ) : (
                    <>
                      <span>{OPERATION_META[problem.op].label}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {problem.digitsA} digit {opSymbol} {problem.digitsB} digit
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {config.format === 'horizontal' ? 'Mendatar' : 'Bersusun'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {activeQuestionType === 'choice' ? 'Pilihan Ganda' : 'Esai'}
                      </span>
                      {problem.isReview && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-amber-700 dark:text-amber-400">
                            Ulang Titik Lemah
                          </span>
                        </>
                      )}
                    </>
                  )}
                </div>

                <div className="flex items-center gap-3 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  {!sessionStarted ? (
                    <span className="font-sans text-xs text-slate-400 dark:text-slate-500">
                      {config.mode === 'sprint60' ? '60d · Belum mulai' : '0.0d · Belum mulai'}
                    </span>
                  ) : config.mode === 'sprint60' ? (
                    <span
                      className={`inline-flex items-center gap-1.5 font-semibold ${
                        sprintRemaining <= 10
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-blue-700 dark:text-blue-400'
                      }`}
                    >
                      <Timer className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{sprintRemaining}d tersisa</span>
                    </span>
                  ) : (
                    <span>
                      Soal #{questionIndex} · {elapsedSec.toFixed(1)}d
                    </span>
                  )}

                  {sessionStarted && !sprintFinished && (
                    <button
                      type="button"
                      onClick={stopPracticeSession}
                      className="font-sans text-xs font-medium text-slate-500 transition-colors hover:text-slate-900 hover:underline dark:text-slate-400 dark:hover:text-slate-100"
                    >
                      Berhenti
                    </button>
                  )}
                </div>
              </div>

              {/* STAGE BRANCH 0: Ready / Start Screen (Timer stays at 0 until user clicks Mulai) */}
              {!sessionStarted && config.mode !== 'chain' ? (
                <div className="flex min-h-[290px] flex-col items-center justify-center py-8 text-center">
                  <p className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                    {config.mode === 'sprint60'
                      ? 'Tes Kecepatan 60 Detik'
                      : 'Mode Latihan Santai'}
                  </p>
                  <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-slate-100">
                    Siap Berhitung Mental?
                  </h2>
                  <p className="mt-2 max-w-md text-sm text-slate-600 dark:text-slate-400">
                    Atur operasi, digit, dan format di panel sebelah kanan terlebih dahulu. Waktu baru mulai berjalan saat kamu menekan tombol Mulai.
                  </p>

                  <div className="mt-5 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <span>{activeOpLabels}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {config.digitsA === 'random'
                        ? `Acak (${config.randomMin}–${config.randomMax})`
                        : `${config.digitsA} digit`}{' '}
                      &amp;{' '}
                      {config.digitsB === 'random'
                        ? `Acak (${config.randomMin}–${config.randomMax})`
                        : `${config.digitsB} digit`}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{config.format === 'horizontal' ? 'Mendatar' : 'Bersusun'}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {config.answerMode === 'choice'
                        ? `Pilihan Ganda (${config.choiceCount} opsi)`
                        : config.answerMode === 'essay'
                          ? 'Esai'
                          : 'Campur'}
                    </span>
                  </div>

                  {!isConfigValid && (
                    <div
                      role="alert"
                      className="mt-5 flex max-w-md items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-left text-xs leading-relaxed text-amber-900 dark:border-amber-800/80 dark:bg-amber-950/50 dark:text-amber-200"
                    >
                      <AlertTriangle
                        className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400"
                        aria-hidden="true"
                      />
                      <div className="space-y-1">
                        <p className="font-semibold">Konfigurasi soal tidak memungkinkan</p>
                        {configValidation.errors.map((err) => (
                          <p key={err.code}>{err.message}</p>
                        ))}
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={!isConfigValid}
                    onClick={() => startPracticeSession()}
                    className="mt-7 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-500"
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {config.mode === 'sprint60'
                        ? 'Mulai Tes 60 Detik'
                        : 'Mulai Latihan'}
                    </span>
                  </button>
                </div>
              ) : config.mode === 'sprint60' && sprintFinished ? (
                <div className="py-14 text-center">
                  <p className="text-sm font-semibold text-blue-700 dark:text-blue-400">
                    Waktu Selesai
                  </p>
                  <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                    Hasil Tes 60 Detik
                  </h2>

                  <div className="mx-auto mt-8 grid max-w-md grid-cols-3 gap-4 border-y border-slate-100 py-5 font-mono tabular-nums dark:border-slate-800">
                    <div>
                      <div className="text-2xl font-bold text-slate-900 dark:text-slate-100">
                        {sprintSummary.correct}
                      </div>
                      <div className="mt-1 font-sans text-xs text-slate-500 dark:text-slate-400">
                        Benar
                      </div>
                    </div>
                    <div>
                      <div className="text-2xl font-bold text-slate-900 dark:text-slate-100">
                        {sprintSummary.total}
                      </div>
                      <div className="mt-1 font-sans text-xs text-slate-500 dark:text-slate-400">
                        Total Soal
                      </div>
                    </div>
                    <div>
                      <div className="text-2xl font-bold text-slate-900 dark:text-slate-100">
                        {sprintSummary.accuracy}%
                      </div>
                      <div className="mt-1 font-sans text-xs text-slate-500 dark:text-slate-400">
                        Akurasi
                      </div>
                    </div>
                  </div>

                  <div className="mt-8 flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={startSprint}
                      className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-slate-200"
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      <span>Coba Lagi (60d)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode('relaxed')}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <span>Kembali ke Mode Santai</span>
                    </button>
                  </div>
                </div>
              ) : config.mode === 'chain' ? (
                /* STAGE BRANCH 2: Flash Anzan / Hitung Berantai */
                <div className="pt-8 pb-4">
                  {chainPhase === 'idle' ? (
                    <div className="flex min-h-[260px] flex-col items-center justify-center text-center">
                      <p className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                        Latihan Memori Kerja Beruntun
                      </p>
                      <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                        Siap Hitung Berantai?
                      </h2>
                      <p className="mt-2 max-w-md text-sm text-slate-600 dark:text-slate-400">
                        {config.chainSteps} angka akan muncul bergantian setiap{' '}
                        {(config.chainSpeedMs / 1000).toFixed(1)} detik. Simpan total sementara di kepalamu, lalu jawab hasil akhirnya.
                      </p>
                      {!isConfigValid && (
                        <div
                          role="alert"
                          className="mt-5 flex max-w-md items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-left text-xs leading-relaxed text-amber-900 dark:border-amber-800/80 dark:bg-amber-950/50 dark:text-amber-200"
                        >
                          <AlertTriangle
                            className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400"
                            aria-hidden="true"
                          />
                          <div className="space-y-1">
                            <p className="font-semibold">Konfigurasi mode berantai tidak memungkinkan</p>
                            {configValidation.errors.map((err) => (
                              <p key={err.code}>{err.message}</p>
                            ))}
                          </div>
                        </div>
                      )}
                      <button
                        type="button"
                        disabled={!isConfigValid}
                        onClick={() => startPracticeSession()}
                        className="mt-6 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-500"
                      >
                        <Play className="h-4 w-4" aria-hidden="true" />
                        <span>Mulai Urutan Angka</span>
                      </button>
                    </div>
                  ) : chainPhase === 'playing' ? (
                    <div className="flex min-h-[260px] flex-col items-center justify-center">
                      <div className="mb-6 flex items-center gap-2">
                        {chainProblem.steps.map((_, idx) => (
                          <span
                            key={idx}
                            className={`h-1.5 w-8 rounded-full transition-colors ${
                              idx <= chainStepIdx
                                ? 'bg-blue-600 dark:bg-blue-400'
                                : 'bg-slate-200 dark:bg-slate-800'
                            }`}
                          />
                        ))}
                      </div>

                      <AnimatePresence mode="wait">
                        <motion.div
                          key={`${chainProblem.id}-step-${chainStepIdx}`}
                          initial={prefersReducedMotion ? false : {opacity: 0, scale: 0.94}}
                          animate={{opacity: 1, scale: 1}}
                          exit={prefersReducedMotion ? undefined : {opacity: 0, scale: 1.04}}
                          transition={{duration: 0.14}}
                          className="text-center"
                        >
                          <div className="font-mono text-6xl font-bold tracking-tight text-slate-900 tabular-nums sm:text-7xl dark:text-slate-50">
                            {chainProblem.steps[chainStepIdx]?.op === 'add' && (
                              <span className="mr-2 text-blue-600 dark:text-blue-400">+</span>
                            )}
                            {chainProblem.steps[chainStepIdx]?.op === 'sub' && (
                              <span className="mr-2 text-amber-600 dark:text-amber-400">−</span>
                            )}
                            {chainProblem.steps[chainStepIdx]?.value}
                          </div>
                          <p className="mt-4 text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                            Angka {chainStepIdx + 1} dari {chainProblem.steps.length}
                          </p>
                        </motion.div>
                      </AnimatePresence>
                    </div>
                  ) : (
                    /* Chain Answering Phase */
                    <div>
                      <div className="flex min-h-[120px] flex-col items-center justify-center text-center">
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          Berapa total akhir dari {chainProblem.steps.length} angka tadi?
                        </p>

                        {feedback !== null ? (
                          <p className="mt-3 font-mono text-base font-medium text-slate-700 tabular-nums dark:text-slate-300">
                            {chainProblem.steps
                              .map((s) =>
                                s.op === 'start'
                                  ? `${s.value}`
                                  : `${s.op === 'add' ? '+' : '−'} ${s.value}`,
                              )
                              .join(' ')}{' '}
                            ={' '}
                            <span className="font-bold text-slate-900 dark:text-slate-50">
                              {chainProblem.answer}
                            </span>
                          </p>
                        ) : (
                          <div className="mt-3 font-mono text-4xl font-semibold text-slate-400 dark:text-slate-500">
                            = ?
                          </div>
                        )}
                      </div>

                      {activeQuestionType === 'choice' ? (
                        renderChoiceButtons(
                          chainProblem.choices,
                          chainProblem.answer,
                          chainProblem.id,
                        )
                      ) : (
                        <form
                          onSubmit={handleEssaySubmit}
                          className="mx-auto mt-4 flex max-w-sm flex-col items-center gap-4"
                        >
                          <input
                            ref={inputRef}
                            type="text"
                            inputMode="numeric"
                            autoFocus
                            autoComplete="off"
                            aria-label="Total akhir hitung berantai"
                            placeholder="Ketik total..."
                            value={inputValue}
                            onChange={(e) => handleEssayInputChange(e.target.value)}
                            className={`w-48 rounded-xl border bg-white px-4 py-2.5 text-center font-mono text-3xl font-semibold tabular-nums transition-colors placeholder:text-slate-300 focus:outline-none dark:bg-slate-950 dark:placeholder:text-slate-600 ${
                              feedback?.type === 'correct'
                                ? 'border-emerald-600 bg-emerald-50/40 text-emerald-700 dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-300'
                                : feedback?.type === 'wrong'
                                  ? 'border-red-500 bg-red-50/40 text-red-700 dark:border-red-500 dark:bg-red-950/50 dark:text-red-300'
                                  : 'border-slate-300 text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:text-slate-100 dark:focus:border-blue-500 dark:focus:ring-blue-950'
                            }`}
                          />
                          <button
                            type="submit"
                            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
                          >
                            <span>Periksa Jawaban</span>
                            <ArrowRight className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </form>
                      )}

                      {/* Status Feedback */}
                      <div className="mt-5 flex min-h-7 items-center justify-center">
                        {feedback && (
                          <div
                            role="status"
                            className={`inline-flex items-center gap-1.5 text-sm font-medium ${
                              feedback.type === 'correct'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-red-600 dark:text-red-400'
                            }`}
                          >
                            {feedback.type === 'correct' ? (
                              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                            ) : (
                              <X className="h-4 w-4 shrink-0" aria-hidden="true" />
                            )}
                            <span>{feedback.message}</span>
                          </div>
                        )}
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                        {feedback?.type === 'wrong' ? (
                          <button
                            type="button"
                            onClick={() => startNewChain()}
                            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
                          >
                            <span>Urutan Baru</span>
                            <ArrowRight className="h-4 w-4" aria-hidden="true" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={feedback !== null}
                            onClick={() => playChainSequence(chainProblem, config)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <RotateCcw className="h-4 w-4" aria-hidden="true" />
                            <span>Putar Ulang</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* STAGE BRANCH 3: Standard Pair Practice (Horizontal/Vertical + Pilihan Ganda/Esai) */
                <div className="pt-8 pb-4">
                  <form
                    onSubmit={
                      activeQuestionType === 'essay'
                        ? handleEssaySubmit
                        : (e) => e.preventDefault()
                    }
                  >
                    {/* Equation Area with Optional Flash-Hide / Audio-Only Veil */}
                    <div className="flex min-h-[195px] flex-col items-center justify-center">
                      {shouldVeilEquation ? (
                        <div className="flex flex-col items-center justify-center text-center">
                          <div className="flex h-12 w-12 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {isAudioHiddenMode ? (
                              <Volume2 className="h-5 w-5" aria-hidden="true" />
                            ) : (
                              <EyeOff className="h-5 w-5" aria-hidden="true" />
                            )}
                          </div>
                          <p className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
                            {isAudioHiddenMode
                              ? 'Dengarkan & hitung di kepalamu'
                              : 'Hitung dari ingatanmu'}
                          </p>
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            {isAudioHiddenMode
                              ? 'Mode hanya suara aktif untuk melatih pendengaran mental.'
                              : 'Soal disembunyikan agar otak terbiasa menyimpan angka tanpa melihat ulang.'}
                          </p>

                          {activeQuestionType === 'essay' && (
                            <input
                              ref={inputRef}
                              type="text"
                              inputMode="numeric"
                              autoFocus
                              autoComplete="off"
                              aria-label="Jawaban hitung mental dari ingatan"
                              placeholder="Jawaban..."
                              value={inputValue}
                              onChange={(e) => handleEssayInputChange(e.target.value)}
                              className="mt-4 w-44 rounded-xl border border-slate-300 bg-white px-4 py-2 text-center font-mono text-2xl font-semibold text-slate-900 tabular-nums focus:border-blue-600 focus:ring-2 focus:ring-blue-100 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-blue-500 dark:focus:ring-blue-950"
                            />
                          )}

                          <div className="mt-4 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={handlePeekEquation}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Intip Soal</span>
                            </button>
                            {config.audioEnabled && (
                              <button
                                type="button"
                                onClick={handleReplayAudio}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                              >
                                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Ulangi Suara</span>
                              </button>
                            )}
                          </div>
                        </div>
                      ) : (
                        <AnimatePresence mode="wait">
                          <motion.div
                            key={`${problem.id}-${config.format}-${activeQuestionType}`}
                            initial={prefersReducedMotion ? false : {opacity: 0, y: 6}}
                            animate={{opacity: 1, y: 0}}
                            exit={prefersReducedMotion ? undefined : {opacity: 0, y: -6}}
                            transition={{duration: 0.14, ease: [0.16, 1, 0.3, 1]}}
                            className="w-full"
                          >
                            {config.format === 'horizontal' ? (
                              /* FORMAT MENDATAR */
                              <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4">
                                <div
                                  className="font-mono text-4xl font-semibold tracking-tight text-slate-900 tabular-nums sm:text-5xl dark:text-slate-50"
                                  aria-label={`${problem.a} ${OPERATION_META[problem.op].label} ${problem.b}`}
                                >
                                  <span>{problem.a}</span>
                                  <span className="mx-3 text-slate-500 dark:text-slate-400">
                                    {opSymbol}
                                  </span>
                                  <span>{problem.b}</span>
                                  <span className="mx-3 text-slate-400 dark:text-slate-500">
                                    =
                                  </span>
                                </div>

                                {activeQuestionType === 'essay' ? (
                                  <input
                                    ref={inputRef}
                                    type="text"
                                    inputMode="numeric"
                                    autoFocus
                                    autoComplete="off"
                                    aria-label="Jawaban hitung mental"
                                    placeholder="?"
                                    value={inputValue}
                                    onChange={(e) => handleEssayInputChange(e.target.value)}
                                    className={`w-36 rounded-xl border bg-white px-4 py-2.5 text-center font-mono text-3xl font-semibold tabular-nums transition-colors placeholder:text-slate-300 focus:outline-none sm:w-44 sm:text-4xl dark:bg-slate-950 dark:placeholder:text-slate-600 ${
                                      feedback?.type === 'correct'
                                        ? 'border-emerald-600 bg-emerald-50/40 text-emerald-700 dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-300'
                                        : feedback?.type === 'wrong'
                                          ? 'border-red-500 bg-red-50/40 text-red-700 dark:border-red-500 dark:bg-red-950/50 dark:text-red-300'
                                          : 'border-slate-300 text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:text-slate-100 dark:focus:border-blue-500 dark:focus:ring-blue-950'
                                    }`}
                                  />
                                ) : (
                                  <div
                                    className={`min-w-[5.5rem] rounded-xl border px-4 py-2 text-center font-mono text-3xl font-semibold tabular-nums transition-colors sm:min-w-[7rem] sm:text-4xl ${
                                      feedback?.type === 'correct'
                                        ? 'border-emerald-600 bg-emerald-50/50 text-emerald-700 dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-300'
                                        : feedback?.type === 'wrong'
                                          ? 'border-red-500 bg-red-50/50 text-red-700 dark:border-red-500 dark:bg-red-950/50 dark:text-red-300'
                                          : 'border-dashed border-slate-300 bg-slate-50/60 text-slate-400 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-500'
                                    }`}
                                  >
                                    {selectedChoice !== null ? selectedChoice : '?'}
                                  </div>
                                )}
                              </div>
                            ) : (
                              /* FORMAT BERSUSUN */
                              <div className="mx-auto flex w-fit flex-col items-end">
                                <div
                                  className="pr-3 font-mono text-4xl leading-tight font-semibold tracking-wider text-slate-900 tabular-nums sm:text-5xl dark:text-slate-50"
                                  style={{minWidth: `${verticalColumnChars + 1}ch`}}
                                >
                                  <div className="text-right">{problem.a}</div>
                                </div>

                                <div
                                  className="mt-1 flex w-full items-center justify-between gap-6 pr-3 font-mono text-4xl leading-tight font-semibold tracking-wider text-slate-900 tabular-nums sm:text-5xl dark:text-slate-50"
                                  style={{minWidth: `${verticalColumnChars + 1}ch`}}
                                >
                                  <span
                                    className="select-none text-slate-600 dark:text-slate-400"
                                    aria-hidden="true"
                                  >
                                    {opSymbol}
                                  </span>
                                  <span className="text-right">{problem.b}</span>
                                </div>

                                <div className="my-3 w-full border-b-2 border-slate-900 dark:border-slate-200" />

                                {activeQuestionType === 'essay' ? (
                                  <div className="w-full">
                                    <input
                                      ref={inputRef}
                                      type="text"
                                      inputMode="numeric"
                                      autoFocus
                                      autoComplete="off"
                                      aria-label="Jawaban hitung mental format bersusun"
                                      placeholder="0"
                                      value={inputValue}
                                      onChange={(e) => handleEssayInputChange(e.target.value)}
                                      className={`w-full rounded-xl border bg-white px-3 py-2 text-right font-mono text-3xl font-semibold tracking-wider tabular-nums transition-colors placeholder:text-slate-300 focus:outline-none sm:text-4xl dark:bg-slate-950 dark:placeholder:text-slate-600 ${
                                        feedback?.type === 'correct'
                                          ? 'border-emerald-600 bg-emerald-50/40 text-emerald-700 dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-300'
                                          : feedback?.type === 'wrong'
                                            ? 'border-red-500 bg-red-50/40 text-red-700 dark:border-red-500 dark:bg-red-950/50 dark:text-red-300'
                                            : 'border-slate-300 text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 dark:border-slate-700 dark:text-slate-100 dark:focus:border-blue-500 dark:focus:ring-blue-950'
                                      }`}
                                      style={{
                                        minWidth: `${Math.max(5, verticalColumnChars + 2)}ch`,
                                        maxWidth: '280px',
                                      }}
                                    />
                                  </div>
                                ) : (
                                  <div
                                    className={`w-full rounded-xl border px-3 py-1.5 text-right font-mono text-3xl font-semibold tracking-wider tabular-nums transition-colors sm:text-4xl ${
                                      feedback?.type === 'correct'
                                        ? 'border-emerald-600 bg-emerald-50/50 text-emerald-700 dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-300'
                                        : feedback?.type === 'wrong'
                                          ? 'border-red-500 bg-red-50/50 text-red-700 dark:border-red-500 dark:bg-red-950/50 dark:text-red-300'
                                          : 'border-dashed border-slate-300 bg-slate-50/60 text-slate-400 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-500'
                                    }`}
                                    style={{minWidth: `${Math.max(5, verticalColumnChars + 1)}ch`}}
                                  >
                                    {selectedChoice !== null ? selectedChoice : '?'}
                                  </div>
                                )}
                              </div>
                            )}
                          </motion.div>
                        </AnimatePresence>
                      )}
                    </div>

                    {/* Pilihan Ganda Options */}
                    {activeQuestionType === 'choice' &&
                      renderChoiceButtons(problem.choices, problem.answer, problem.id)}

                    {/* Status Feedback */}
                    <div className="mt-5 flex min-h-7 items-center justify-center">
                      {feedback ? (
                        <div
                          role="status"
                          className={`inline-flex items-center gap-1.5 text-sm font-medium ${
                            feedback.type === 'correct'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {feedback.type === 'correct' ? (
                            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                          ) : (
                            <X className="h-4 w-4 shrink-0" aria-hidden="true" />
                          )}
                          <span>{feedback.message}</span>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400 dark:text-slate-500">
                          {activeQuestionType === 'choice'
                            ? `Pilih jawaban (atau tekan 1–${config.choiceCount} / A–${CHOICE_KEYS[config.choiceCount - 1]} di keyboard)`
                            : config.autoSubmit
                              ? 'Ketik angka jawaban — soal lanjut otomatis saat benar'
                              : 'Ketik jawaban lalu tekan Enter untuk memeriksa'}
                        </p>
                      )}
                    </div>

                    {/* Action Controls */}
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                      {activeQuestionType === 'essay' && (
                        <button
                          type="submit"
                          className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                        >
                          <span>Periksa Jawaban</span>
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}

                      {activeQuestionType === 'choice' &&
                      feedback?.type === 'wrong' &&
                      config.mode === 'relaxed' ? (
                        <button
                          type="button"
                          onClick={() => loadNextProblem()}
                          className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                        >
                          <span>Soal Berikutnya</span>
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={feedback !== null && activeQuestionType === 'choice'}
                          onClick={() =>
                            activeQuestionType === 'choice'
                              ? recordChoiceAnswer(null, true)
                              : recordEssayAnswer(null, false, true)
                          }
                          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <SkipForward
                            className="h-4 w-4 text-slate-500 dark:text-slate-400"
                            aria-hidden="true"
                          />
                          <span>Lewati</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setHintStepCount((prev) => (prev > 0 ? 0 : 1))
                        }
                        aria-expanded={hintStepCount > 0}
                        className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-4 py-2.5 text-sm font-medium transition-colors ${
                          hintStepCount > 0
                            ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-950'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                        }`}
                      >
                        <HelpCircle className="h-4 w-4" aria-hidden="true" />
                        <span>Cara Mental</span>
                      </button>

                      {config.audioEnabled && !shouldVeilEquation && (
                        <button
                          type="button"
                          onClick={handleReplayAudio}
                          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Volume2 className="h-4 w-4" aria-hidden="true" />
                          <span>Bacakan</span>
                        </button>
                      )}

                      {activeQuestionType === 'essay' && (
                        <button
                          type="button"
                          onClick={() => setShowKeypad((prev) => !prev)}
                          aria-expanded={showKeypad}
                          className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3.5 py-2.5 text-sm font-medium transition-colors ${
                            showKeypad
                              ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                          }`}
                        >
                          <Keyboard className="h-4 w-4" aria-hidden="true" />
                          <span>Tombol Angka</span>
                        </button>
                      )}
                    </div>

                    {/* Progressive Step-by-Step Mental Math Hint (No Instant Spoiler) */}
                    {hintStepCount > 0 && (
                      <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-left dark:border-slate-800 dark:bg-slate-800/50">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            Strategi: {hint.title}
                          </p>
                          <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                            Langkah {Math.min(hintStepCount, hint.steps.length)}/{hint.steps.length}
                          </span>
                        </div>
                        <ol className="mt-2.5 space-y-1.5 font-mono text-sm text-slate-700 tabular-nums dark:text-slate-300">
                          {hint.steps.slice(0, hintStepCount).map((step, idx) => (
                            <li key={idx}>
                              {idx + 1}. {step.text}
                            </li>
                          ))}
                        </ol>
                        {hintStepCount < hint.steps.length && (
                          <button
                            type="button"
                            onClick={() =>
                              setHintStepCount((prev) =>
                                Math.min(prev + 1, hint.steps.length),
                              )
                            }
                            className="mt-3 text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline dark:text-blue-400 dark:hover:text-blue-300"
                          >
                            {hint.steps[hintStepCount]?.isFinal
                              ? 'Buka langkah terakhir (hasil) →'
                              : 'Buka langkah berikutnya →'}
                          </button>
                        )}
                      </div>
                    )}

                    {/* On-Screen Keypad for Essay */}
                    {activeQuestionType === 'essay' && showKeypad && (
                      <div className="mx-auto mt-6 grid max-w-xs grid-cols-3 gap-2 pt-2">
                        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '-', '0'].map((key) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => handleKeypadPress(key)}
                            className="flex h-12 items-center justify-center rounded-lg border border-slate-200 bg-white font-mono text-lg font-semibold text-slate-800 transition-colors hover:bg-slate-50 active:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-slate-800 dark:active:bg-slate-700"
                          >
                            {key}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => handleKeypadPress('backspace')}
                          aria-label="Hapus digit"
                          className="flex h-12 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:bg-slate-100 active:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                        >
                          <Delete className="h-5 w-5" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </form>
                </div>
              )}
            </div>
          </div>

          {/* Right Zone: Configuration & Cognitive Instruments Deck */}
          <aside
            aria-label="Pengaturan latihan"
            className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-5 xl:col-span-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Pengaturan Soal
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Aktif: {activeOpLabels}
            </p>
            {!isConfigValid && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-900 dark:border-amber-800/80 dark:bg-amber-950/50 dark:text-amber-200"
              >
                <AlertTriangle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400"
                  aria-hidden="true"
                />
                <span>{configValidation.errors[0]?.message}</span>
              </div>
            )}

            {/* 1. Mode Latihan (Santai / Tes 60d / Berantai Anzan) */}
            <div className="mt-5 border-t border-slate-100 pt-5 dark:border-slate-800">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Mode Latihan
              </span>
              <div className="mt-2.5 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80">
                {(
                  [
                    {value: 'relaxed' as PracticeMode, label: 'Santai'},
                    {value: 'sprint60' as PracticeMode, label: 'Tes 60d'},
                    {value: 'chain' as PracticeMode, label: 'Berantai'},
                  ] as const
                ).map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => switchMode(m.value)}
                    aria-pressed={config.mode === m.value}
                    className={`whitespace-nowrap rounded-lg py-2 text-xs font-semibold transition-colors ${
                      config.mode === m.value
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {config.mode === 'chain' && (
                <div className="mt-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-600 dark:text-slate-400">
                      Jumlah Angka
                    </span>
                    <div className="flex gap-1">
                      {([3, 4, 5, 7] as const).map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() =>
                            updateConfig((prev) => ({...prev, chainSteps: cnt}))
                          }
                          className={`rounded-md border px-2 py-1 font-mono text-xs font-semibold transition-colors ${
                            config.chainSteps === cnt
                              ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-950'
                              : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                          }`}
                        >
                          {cnt}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-600 dark:text-slate-400">
                      Kecepatan Kilas
                    </span>
                    <div className="flex gap-1">
                      {(
                        [
                          {ms: 1200 as const, label: '1.2d'},
                          {ms: 2000 as const, label: '2d'},
                          {ms: 3000 as const, label: '3d'},
                        ] as const
                      ).map((sp) => (
                        <button
                          key={sp.ms}
                          type="button"
                          onClick={() =>
                            updateConfig((prev) => ({...prev, chainSpeedMs: sp.ms}), false)
                          }
                          className={`rounded-md border px-2 py-1 font-mono text-xs font-semibold transition-colors ${
                            config.chainSpeedMs === sp.ms
                              ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-950'
                              : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                          }`}
                        >
                          {sp.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 2. Mode Jawaban: Pilihan Ganda / Esai / Campur */}
            <div className="mt-5 border-t border-slate-100 pt-5 dark:border-slate-800">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Mode Jawaban
              </span>
              <div className="mt-2.5 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80">
                {(
                  [
                    {value: 'choice' as AnswerMode, label: 'Pilihan Ganda'},
                    {value: 'essay' as AnswerMode, label: 'Esai'},
                    {value: 'mixed' as AnswerMode, label: 'Campur'},
                  ] as const
                ).map((modeOpt) => {
                  const active = config.answerMode === modeOpt.value;
                  return (
                    <button
                      key={modeOpt.value}
                      type="button"
                      onClick={() => handleAnswerModeChange(modeOpt.value)}
                      aria-pressed={active}
                      className={`whitespace-nowrap rounded-lg px-2 py-2 text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-slate-100'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                      }`}
                    >
                      {modeOpt.label}
                    </button>
                  );
                })}
              </div>

              {config.answerMode !== 'essay' && (
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-600 dark:text-slate-400">
                    Jumlah Opsi (Anti-Tebak)
                  </span>
                  <div className="flex gap-1">
                    {([4, 6] as const).map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() =>
                          updateConfig((prev) => ({...prev, choiceCount: cnt}))
                        }
                        aria-pressed={config.choiceCount === cnt}
                        className={`rounded-md border px-2.5 py-1 font-mono text-xs font-semibold transition-colors ${
                          config.choiceCount === cnt
                            ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-950'
                            : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                        }`}
                      >
                        {cnt} opsi
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 3. Operations Selector (ONLY +, -, x) */}
            <div className="mt-5 border-t border-slate-100 pt-5 dark:border-slate-800">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Jenis Operasi
              </span>
              <div className="mt-2.5 grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80">
                {(['add', 'sub', 'mul'] as Operation[]).map((op) => {
                  const active = config.operations.includes(op);
                  return (
                    <button
                      key={op}
                      type="button"
                      onClick={() => toggleOperation(op)}
                      aria-pressed={active}
                      className={`flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-slate-100'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                      }`}
                    >
                      <span className="font-mono text-sm">{OPERATION_META[op].symbol}</span>
                      <span>{OPERATION_META[op].shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 4. Digit Count per Operand + Random Option */}
            <div className="mt-5 space-y-4 border-t border-slate-100 pt-5 dark:border-slate-800">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Digit Angka Pertama {config.format === 'vertical' ? '(Atas)' : '(Kiri)'}
                  </span>
                  <span className="font-mono text-xs text-slate-400 dark:text-slate-500">
                    {config.digitsA === 'random'
                      ? `${config.randomMin}–${config.randomMax} digit`
                      : `cth: ${'2'.repeat(config.digitsA)}`}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-5 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80">
                  {DIGIT_OPTIONS.map((opt) => {
                    const active = config.digitsA === opt.value;
                    return (
                      <button
                        key={`a-${opt.label}`}
                        type="button"
                        onClick={() =>
                          updateConfig((prev) => ({...prev, digitsA: opt.value}))
                        }
                        aria-pressed={active}
                        className={`whitespace-nowrap rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-slate-100'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Digit Angka Kedua {config.format === 'vertical' ? '(Tengah)' : '(Kanan)'}
                  </span>
                  <span className="font-mono text-xs text-slate-400 dark:text-slate-500">
                    {config.digitsB === 'random'
                      ? `${config.randomMin}–${config.randomMax} digit`
                      : `cth: ${'3'.repeat(config.digitsB)}`}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-5 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80">
                  {DIGIT_OPTIONS.map((opt) => {
                    const active = config.digitsB === opt.value;
                    return (
                      <button
                        key={`b-${opt.label}`}
                        type="button"
                        onClick={() =>
                          updateConfig((prev) => ({...prev, digitsB: opt.value}))
                        }
                        aria-pressed={active}
                        className={`whitespace-nowrap rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-slate-100'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {(config.digitsA === 'random' || config.digitsB === 'random') && (
                <div className="pt-1">
                  <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Rentang Digit Acak
                  </span>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {RANDOM_RANGE_PRESETS.map((preset) => {
                      const active =
                        config.randomMin === preset.min && config.randomMax === preset.max;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() =>
                            updateConfig((prev) => ({
                              ...prev,
                              randomMin: preset.min,
                              randomMax: preset.max,
                            }))
                          }
                          className={`whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                            active
                              ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-950'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:text-slate-100'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* 5. Format Tampilan: Mendatar vs Bersusun */}
            {config.mode !== 'chain' && (
              <div className="mt-5 border-t border-slate-100 pt-5 dark:border-slate-800">
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Format Soal
                </span>
                <div className="mt-2.5 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80">
                  {(
                    [
                      {
                        value: 'horizontal' as DisplayFormat,
                        label: 'Mendatar',
                        sample: '22 + 15 = ...',
                        icon: ArrowRight,
                      },
                      {
                        value: 'vertical' as DisplayFormat,
                        label: 'Bersusun',
                        sample: 'Atas / Bawah',
                        icon: AlignJustify,
                      },
                    ] as const
                  ).map((fmt) => {
                    const active = config.format === fmt.value;
                    const Icon = fmt.icon;
                    return (
                      <button
                        key={fmt.value}
                        type="button"
                        onClick={() =>
                          updateConfig((prev) => ({...prev, format: fmt.value}), false)
                        }
                        aria-pressed={active}
                        className={`flex flex-col items-start rounded-lg px-3 py-2 text-left transition-colors ${
                          active
                            ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-slate-100'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap">
                          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{fmt.label}</span>
                        </span>
                        <span className="mt-0.5 font-mono text-[11px] text-slate-400 dark:text-slate-500">
                          {fmt.sample}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 6. Instrumen Latih Otak (Kilas Memori, Simpan/Pinjam, Suara, Adaptif) */}
            <div className="mt-5 space-y-4 border-t border-slate-100 pt-5 dark:border-slate-800">
              {config.mode !== 'chain' && (
                <>
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Kilas Soal (Latih Memori)
                      </span>
                      <span className="text-[11px] text-slate-400 dark:text-slate-500">
                        Sembunyikan otomatis
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80">
                      {FLASH_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() =>
                            updateConfig((prev) => ({...prev, flashMs: opt.value}))
                          }
                          aria-pressed={config.flashMs === opt.value}
                          className={`whitespace-nowrap rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                            config.flashMs === opt.value
                              ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-slate-100'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Simpan / Pinjam
                      </span>
                      <span className="text-[11px] text-slate-400 dark:text-slate-500">
                        Beban memori kerja
                      </span>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80">
                      {CARRY_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() =>
                            updateConfig((prev) => ({...prev, carryMode: opt.value}))
                          }
                          aria-pressed={config.carryMode === opt.value}
                          className={`whitespace-nowrap rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                            config.carryMode === opt.value
                              ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-slate-100'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              <div className="space-y-2.5 pt-1">
                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Bacakan soal dengan suara
                  </span>
                  <input
                    type="checkbox"
                    checked={config.audioEnabled}
                    onChange={(e) => {
                      const enabled = e.target.checked;
                      updateConfig(
                        (prev) => ({
                          ...prev,
                          audioEnabled: enabled,
                          audioOnly: enabled ? prev.audioOnly : false,
                        }),
                        false,
                      );
                      if (enabled && sessionStarted && config.mode !== 'chain') {
                        speakIndonesian(formatProblemSpeech(problem));
                      }
                    }}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 dark:border-slate-600 dark:bg-slate-950"
                  />
                </label>

                {config.audioEnabled && config.mode !== 'chain' && (
                  <label className="flex cursor-pointer items-center justify-between gap-3 pl-3">
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                      Sembunyikan teks (hanya suara)
                    </span>
                    <input
                      type="checkbox"
                      checked={config.audioOnly}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        updateConfig((prev) => ({...prev, audioOnly: checked}), false);
                        setIsEquationHidden(checked);
                      }}
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 dark:border-slate-600 dark:bg-slate-950"
                    />
                  </label>
                )}

                {config.mode !== 'chain' && (
                  <label className="flex cursor-pointer items-center justify-between gap-3">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Ulangi titik lemah otomatis (adaptif)
                    </span>
                    <input
                      type="checkbox"
                      checked={config.adaptiveFocus}
                      onChange={(e) =>
                        updateConfig(
                          (prev) => ({...prev, adaptiveFocus: e.target.checked}),
                          false,
                        )
                      }
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 dark:border-slate-600 dark:bg-slate-950"
                    />
                  </label>
                )}

                {config.answerMode !== 'choice' && (
                  <label className="flex cursor-pointer items-center justify-between gap-3">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Cek otomatis saat benar (esai)
                    </span>
                    <input
                      type="checkbox"
                      checked={config.autoSubmit}
                      onChange={(e) =>
                        updateConfig(
                          (prev) => ({...prev, autoSubmit: e.target.checked}),
                          false,
                        )
                      }
                      className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 dark:border-slate-600 dark:bg-slate-950"
                    />
                  </label>
                )}

                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Izinkan hasil negatif (pengurangan)
                  </span>
                  <input
                    type="checkbox"
                    checked={config.allowNegative}
                    onChange={(e) =>
                      updateConfig((prev) => ({
                        ...prev,
                        allowNegative: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 dark:border-slate-600 dark:bg-slate-950"
                  />
                </label>
              </div>
            </div>
          </aside>
        </section>

        {/* Fluency Diagnostic & History Section */}
        <FluencyPanel
          history={history}
          bestStreak={bestStreak}
          onClearHistory={clearHistory}
          onFocusOperation={handleFocusSingleOperation}
        />

        {/* Mental Math Principles Section */}
        <section
          id="panduan"
          className="mt-14 border-t border-slate-200 pt-10 pb-8 dark:border-slate-800"
        >
          <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Prinsip Dasar Berhitung Dalam Hati
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Riset kognitif menunjukkan bahwa berhitung cepat di kepala bukan soal mengingat kertas coretan, melainkan mengurangi beban memori kerja dengan menghitung dari kiri ke kanan.
          </p>

          <div className="mt-6 grid grid-cols-1 gap-8 md:grid-cols-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                01. Hitung Kiri ke Kanan (+)
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Tambahkan nilai tempat terbesar lebih dulu agar tidak perlu menyimpan angka. Untuk{' '}
                <span className="font-mono text-slate-900 dark:text-slate-200">
                  234 + 58
                </span>
                , hitung{' '}
                <span className="font-mono text-slate-900 dark:text-slate-200">
                  234 + 50 = 284
                </span>
                , lalu{' '}
                <span className="font-mono text-slate-900 dark:text-slate-200">
                  + 8 = 292
                </span>
                .
              </p>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                02. Bulatkan Pengurang (−)
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Hindari meminjam berulang dengan membulatkan ke puluhan terdekat. Untuk{' '}
                <span className="font-mono text-slate-900 dark:text-slate-200">
                  83 − 29
                </span>
                , hitung{' '}
                <span className="font-mono text-slate-900 dark:text-slate-200">
                  83 − 30 = 53
                </span>
                , lalu kembalikan{' '}
                <span className="font-mono text-slate-900 dark:text-slate-200">
                  + 1 = 54
                </span>
                .
              </p>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                03. Pecah Depan &amp; Visual (×)
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Pecah satu angka lalu jumlahkan sambil berjalan. Untuk{' '}
                <span className="font-mono text-slate-900 dark:text-slate-200">
                  7 × 234
                </span>
                , hitung{' '}
                <span className="font-mono text-slate-900 dark:text-slate-200">
                  1400 + 210 = 1610
                </span>
                , lalu{' '}
                <span className="font-mono text-slate-900 dark:text-slate-200">
                  + 28 = 1638
                </span>
                .
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
