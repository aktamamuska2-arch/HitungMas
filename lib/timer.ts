export const SPRINT_DURATION_MS = 60_000;
export const MIN_ATTEMPT_DURATION_MS = 100;

export function getMonotonicNow(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

export function computeElapsedMs(
  startedAtMonoMs: number | null,
  nowMonoMs: number = getMonotonicNow(),
): number {
  if (startedAtMonoMs === null || !Number.isFinite(startedAtMonoMs)) {
    return 0;
  }
  return Math.max(0, nowMonoMs - startedAtMonoMs);
}

export function computeElapsedTenthsSec(
  startedAtMonoMs: number | null,
  nowMonoMs: number = getMonotonicNow(),
): number {
  const ms = computeElapsedMs(startedAtMonoMs, nowMonoMs);
  return Math.floor(ms / 100) / 10;
}

export function computeAttemptDurationMs(
  startedAtMonoMs: number | null,
  nowMonoMs: number = getMonotonicNow(),
): number {
  const elapsed = computeElapsedMs(startedAtMonoMs, nowMonoMs);
  return Math.max(MIN_ATTEMPT_DURATION_MS, Math.round(elapsed));
}

export function createSprintDeadline(
  nowWallMs: number = Date.now(),
  durationMs: number = SPRINT_DURATION_MS,
): number {
  return nowWallMs + Math.max(0, durationMs);
}

export function computeSprintRemainingMs(
  deadlineWallMs: number | null,
  nowWallMs: number = Date.now(),
): number {
  if (deadlineWallMs === null || !Number.isFinite(deadlineWallMs)) {
    return SPRINT_DURATION_MS;
  }
  return Math.max(0, deadlineWallMs - nowWallMs);
}

export function computeSprintRemainingSeconds(
  deadlineWallMs: number | null,
  nowWallMs: number = Date.now(),
): number {
  const remainingMs = computeSprintRemainingMs(deadlineWallMs, nowWallMs);
  return Math.ceil(remainingMs / 1000);
}

export function isSprintExpired(
  deadlineWallMs: number | null,
  nowWallMs: number = Date.now(),
): boolean {
  if (deadlineWallMs === null || !Number.isFinite(deadlineWallMs)) {
    return false;
  }
  return nowWallMs >= deadlineWallMs;
}
