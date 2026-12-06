/**
 * SM-2 Spaced Repetition algorithm and mastery classification helpers.
 */

export function formatDateISO(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDays(dateStr, days) {
  const base = new Date(`${dateStr}T00:00:00`);
  base.setDate(base.getDate() + days);
  return formatDateISO(base);
}

/**
 * Derive SM-2 quality score (3..5) on a successful solve based on solve time and hint usage.
 */
export function deriveQuality({ solveSeconds = 120, usedHint = false }) {
  if (usedHint) return 3;
  if (solveSeconds <= 180) return 5;
  if (solveSeconds <= 420) return 4;
  return 3;
}

/**
 * Compute next SM-2 schedule when a submission passes all tests.
 */
export function calculateNextSM2(current, { solveSeconds = 120, usedHint = false, today = formatDateISO() } = {}) {
  const prevReps = current?.repetitions ?? 0;
  const prevInterval = current?.interval_days ?? 0;
  const prevEase = current?.ease_factor ?? 2.5;
  const quality = deriveQuality({ solveSeconds, usedHint });

  let repetitions;
  let intervalDays;

  if (quality < 3) {
    repetitions = 0;
    intervalDays = 1;
  } else {
    if (prevReps === 0) {
      intervalDays = 1;
    } else if (prevReps === 1) {
      intervalDays = 6;
    } else {
      intervalDays = Math.max(1, Math.round(prevInterval * prevEase));
    }
    repetitions = prevReps + 1;
  }

  const easeDelta = 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02);
  const easeFactor = Number(Math.max(1.3, prevEase + easeDelta).toFixed(2));
  const nextReviewDate = addDays(today, intervalDays);

  return {
    repetitions,
    interval_days: intervalDays,
    ease_factor: easeFactor,
    next_review_date: nextReviewDate,
    quality,
  };
}

/**
 * Derive human-readable mastery status from user_progress record.
 */
export function getMasteryStatus(progress) {
  if (!progress || ((progress.repetitions ?? 0) === 0 && (progress.total_attempts ?? 0) === 0)) {
    return 'UNSEEN';
  }
  const reps = progress.repetitions ?? 0;
  const interval = progress.interval_days ?? 0;
  if (reps >= 3 || interval >= 14) {
    return 'MASTERED';
  }
  if (reps >= 1) {
    return 'REVIEW';
  }
  return 'LEARNING';
}

/**
 * Compute consecutive daily practice streak from sorted distinct YYYY-MM-DD dates (DESC).
 */
export function calculateStreak(datesDesc, today = formatDateISO()) {
  if (!datesDesc || datesDesc.length === 0) return 0;
  const uniqueSet = new Set(datesDesc);
  const yesterday = addDays(today, -1);

  let cursor = null;
  if (uniqueSet.has(today)) {
    cursor = today;
  } else if (uniqueSet.has(yesterday)) {
    cursor = yesterday;
  } else {
    return 0;
  }

  let streak = 0;
  while (uniqueSet.has(cursor)) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}
