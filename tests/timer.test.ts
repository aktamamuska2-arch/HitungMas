import {describe, expect, it} from 'vitest';
import {
  MIN_ATTEMPT_DURATION_MS,
  SPRINT_DURATION_MS,
  computeAttemptDurationMs,
  computeElapsedMs,
  computeElapsedTenthsSec,
  computeSprintRemainingMs,
  computeSprintRemainingSeconds,
  createSprintDeadline,
  isSprintExpired,
} from '@/lib/timer';

describe('Monotonic response latency helpers', () => {
  it('returns 0 elapsed and minimum floor duration when not started', () => {
    expect(computeElapsedMs(null, 5000)).toBe(0);
    expect(computeElapsedTenthsSec(null, 5000)).toBe(0);
    expect(computeAttemptDurationMs(null, 5000)).toBe(MIN_ATTEMPT_DURATION_MS);
  });

  it('never returns negative elapsed duration even if clock is skewed', () => {
    expect(computeElapsedMs(5000, 4200)).toBe(0);
    expect(computeAttemptDurationMs(5000, 4200)).toBe(MIN_ATTEMPT_DURATION_MS);
  });

  it('computes accurate tenths of a second and rounded attempt duration', () => {
    expect(computeElapsedMs(1000, 3480)).toBe(2480);
    expect(computeElapsedTenthsSec(1000, 3480)).toBe(2.4);
    expect(computeAttemptDurationMs(1000, 3480.6)).toBe(2481);
    expect(computeAttemptDurationMs(1000, 1020)).toBe(MIN_ATTEMPT_DURATION_MS);
  });
});

describe('Drift-free absolute-deadline Sprint 60s helpers', () => {
  it('tracks exact remaining time across arbitrary tab freeze jumps without cumulative drift', () => {
    const startWall = 1_700_000_000_000;
    const deadline = createSprintDeadline(startWall);
    expect(deadline).toBe(startWall + SPRINT_DURATION_MS);

    expect(computeSprintRemainingSeconds(deadline, startWall)).toBe(60);
    expect(isSprintExpired(deadline, startWall)).toBe(false);

    // Simulate a 15.4s browser tab sleep
    const afterFreeze = startWall + 15_400;
    expect(computeSprintRemainingMs(deadline, afterFreeze)).toBe(44_600);
    expect(computeSprintRemainingSeconds(deadline, afterFreeze)).toBe(45);
    expect(isSprintExpired(deadline, afterFreeze)).toBe(false);

    // 100ms before deadline
    const almostDone = startWall + 59_900;
    expect(computeSprintRemainingSeconds(deadline, almostDone)).toBe(1);
    expect(isSprintExpired(deadline, almostDone)).toBe(false);

    // Exact deadline and past deadline
    expect(computeSprintRemainingSeconds(deadline, deadline)).toBe(0);
    expect(isSprintExpired(deadline, deadline)).toBe(true);
    expect(computeSprintRemainingMs(deadline, deadline + 8_000)).toBe(0);
    expect(isSprintExpired(deadline, deadline + 8_000)).toBe(true);
  });

  it('defaults safely when deadline is null', () => {
    expect(computeSprintRemainingMs(null, 12345)).toBe(SPRINT_DURATION_MS);
    expect(computeSprintRemainingSeconds(null, 12345)).toBe(60);
    expect(isSprintExpired(null, 12345)).toBe(false);
  });
});
