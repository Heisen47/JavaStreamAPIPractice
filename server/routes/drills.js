import express from 'express';
import { getStore, hydrateProblemRow } from '../db/database.js';
import {
  calculateNextSM2,
  calculateStreak,
  formatDateISO,
  getMasteryStatus,
} from '../db/sm2.js';
import {
  buildCustomTestCase,
  executeJavaSolution,
} from '../services/javaRunner.js';

const router = express.Router();

function buildStarterCode(problem) {
  return `${problem.method_signature} {\n    // Write your Java Stream API solution here (no for/while loops)\n    return null;\n}`;
}

export function serializeProblemForClient(row, progressRow) {
  const hydrated = hydrateProblemRow(row);
  const masteryStatus = getMasteryStatus(progressRow);
  const alreadySolved = (progressRow?.repetitions ?? 0) > 0;

  return {
    id: hydrated.id,
    title: hydrated.title,
    category: hydrated.category,
    difficulty: hydrated.difficulty,
    description: hydrated.description,
    method_signature: hydrated.method_signature,
    setup_code: hydrated.setup_code,
    hint: hydrated.hint,
    starter_code: buildStarterCode(hydrated),
    sample_tests: hydrated.sample_tests.map((t) => ({
      name: t.name,
      inputDisplay: t.inputDisplay,
      expectedDisplay: t.expectedDisplay,
    })),
    hidden_test_count: hydrated.hidden_tests.length,
    custom_input_example: hydrated.harness_config.customInputExample,
    param_types: hydrated.harness_config.paramTypes,
    reference_solution: alreadySolved ? hydrated.reference_solution : null,
    complexity_note: alreadySolved ? hydrated.complexity_note : null,
    twist: hydrated.twist
      ? {
          title: hydrated.twist.title,
          badge: hydrated.twist.badge,
          description: hydrated.twist.description,
          hint: hydrated.twist.hint,
          banned_operators: hydrated.twist.banned_operators || [],
          sample_tests: hydrated.twist.sample_tests.map((t) => ({
            name: t.name,
            inputDisplay: t.inputDisplay,
            expectedDisplay: t.expectedDisplay,
          })),
          hidden_test_count: hydrated.twist.hidden_tests.length,
          reference_solution: alreadySolved ? hydrated.twist.reference_solution : null,
        }
      : null,
    mastery_status: masteryStatus,
    progress: progressRow
      ? {
          repetitions: progressRow.repetitions,
          interval_days: progressRow.interval_days,
          ease_factor: progressRow.ease_factor,
          last_attempted_at: progressRow.last_attempted_at,
          next_review_date: progressRow.next_review_date,
          average_solve_seconds: Math.round(progressRow.average_solve_seconds || 0),
          total_attempts: progressRow.total_attempts,
          passed_attempts: progressRow.passed_attempts,
        }
      : null,
  };
}

function extractProgress(row) {
  if (row.repetitions === null || row.repetitions === undefined) return null;
  return {
    repetitions: row.repetitions,
    interval_days: row.interval_days,
    ease_factor: row.ease_factor,
    last_attempted_at: row.last_attempted_at,
    next_review_date: row.next_review_date,
    average_solve_seconds: row.average_solve_seconds,
    total_attempts: row.total_attempts,
    passed_attempts: row.passed_attempts,
  };
}

/**
 * GET /api/drills/daily
 */
router.get('/daily', async (req, res, next) => {
  try {
    const store = await getStore();
    const today = formatDateISO();
    const rows = store.getAllProblemsWithProgress();

    const dueToday = [];
    const unseen = [];
    const upcoming = [];

    for (const row of rows) {
      const progress = extractProgress(row);
      if (progress && progress.next_review_date && progress.next_review_date <= today) {
        dueToday.push({ row, progress });
      } else if (!progress || progress.repetitions === 0) {
        unseen.push({ row, progress });
      } else {
        upcoming.push({ row, progress });
      }
    }

    dueToday.sort((a, b) =>
      (a.progress.next_review_date || '').localeCompare(b.progress.next_review_date || '')
    );
    upcoming.sort((a, b) =>
      (a.progress.next_review_date || '').localeCompare(b.progress.next_review_date || '')
    );

    const selected = [];
    for (const item of dueToday) {
      if (selected.length < 5) selected.push(item);
    }

    if (selected.length < 5 && unseen.length > 0) {
      const buckets = new Map();
      for (const item of unseen) {
        const cat = item.row.category;
        if (!buckets.has(cat)) buckets.set(cat, []);
        buckets.get(cat).push(item);
      }
      const keys = Array.from(buckets.keys());
      let added = true;
      while (selected.length < 5 && added) {
        added = false;
        for (const k of keys) {
          const list = buckets.get(k);
          if (list.length > 0 && selected.length < 5) {
            selected.push(list.shift());
            added = true;
          }
        }
      }
    }

    for (const item of upcoming) {
      if (selected.length < 5) selected.push(item);
    }

    const solvedTodayIds = store.getSolvedProblemIdsOnDate(today);
    const streak = calculateStreak(store.getPassedDatesDesc(), today);

    res.json({
      storageMode: store.mode,
      date: today,
      streak,
      solvedTodayIds,
      dueCount: dueToday.length,
      drills: selected.map(({ row, progress }) => serializeProblemForClient(row, progress)),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/drills/dashboard
 */
router.get('/dashboard', async (req, res, next) => {
  try {
    const store = await getStore();
    const today = formatDateISO();
    const rows = store.getAllProblemsWithProgress();

    const categories = ['STRINGS', 'NUMBERS', 'OBJECTS', 'FLATMAP'];
    const categoryMap = Object.fromEntries(
      categories.map((cat) => [
        cat,
        {
          category: cat,
          totalProblems: 0,
          solvedProblems: 0,
          masteredProblems: 0,
          totalAttempts: 0,
          passedAttempts: 0,
          accuracyPct: 0,
          avgSolveSeconds: 0,
          _solveSum: 0,
          _solveCount: 0,
        },
      ])
    );

    let totalSolved = 0;
    let totalMastered = 0;
    let totalAttempts = 0;
    let totalPassed = 0;
    let dueTodayCount = 0;

    const schedule = [];

    for (const row of rows) {
      const progress = extractProgress(row);
      const mastery = getMasteryStatus(progress);
      const catStats = categoryMap[row.category];
      catStats.totalProblems += 1;

      if (progress) {
        const attempts = progress.total_attempts || 0;
        const passed = progress.passed_attempts || 0;
        catStats.totalAttempts += attempts;
        catStats.passedAttempts += passed;
        totalAttempts += attempts;
        totalPassed += passed;

        if (progress.repetitions > 0) {
          catStats.solvedProblems += 1;
          totalSolved += 1;
          if (progress.average_solve_seconds > 0) {
            catStats._solveSum += progress.average_solve_seconds;
            catStats._solveCount += 1;
          }
        }
        if (mastery === 'MASTERED') {
          catStats.masteredProblems += 1;
          totalMastered += 1;
        }
        if (progress.next_review_date && progress.next_review_date <= today) {
          dueTodayCount += 1;
        }
      }

      schedule.push({
        id: row.id,
        title: row.title,
        category: row.category,
        difficulty: row.difficulty,
        mastery_status: mastery,
        repetitions: row.repetitions ?? 0,
        interval_days: row.interval_days ?? 0,
        ease_factor: row.ease_factor ?? 2.5,
        next_review_date: row.next_review_date || null,
        average_solve_seconds: Math.round(row.average_solve_seconds || 0),
        is_due: Boolean(row.next_review_date && row.next_review_date <= today),
      });
    }

    const categoryBreakdown = categories.map((cat) => {
      const c = categoryMap[cat];
      return {
        category: c.category,
        totalProblems: c.totalProblems,
        solvedProblems: c.solvedProblems,
        masteredProblems: c.masteredProblems,
        totalAttempts: c.totalAttempts,
        passedAttempts: c.passedAttempts,
        accuracyPct:
          c.totalAttempts > 0 ? Math.round((c.passedAttempts / c.totalAttempts) * 100) : 0,
        avgSolveSeconds: c._solveCount > 0 ? Math.round(c._solveSum / c._solveCount) : 0,
      };
    });

    schedule.sort((a, b) => {
      if (a.is_due !== b.is_due) return a.is_due ? -1 : 1;
      if (a.next_review_date && b.next_review_date) {
        return a.next_review_date.localeCompare(b.next_review_date);
      }
      if (a.next_review_date) return -1;
      if (b.next_review_date) return 1;
      return a.title.localeCompare(b.title);
    });

    const solvedToday = store.getSolvedProblemIdsOnDate(today).length;
    const streak = calculateStreak(store.getPassedDatesDesc(), today);

    res.json({
      storageMode: store.mode,
      today,
      streak,
      solvedToday,
      totalProblems: rows.length,
      totalSolved,
      totalMastered,
      dueTodayCount,
      overallAccuracyPct: totalAttempts > 0 ? Math.round((totalPassed / totalAttempts) * 100) : 0,
      categoryBreakdown,
      reviewSchedule: schedule,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/drills/:id/run
 * Runs sample tests (+ optional custom input) for either `base` or `twist` stage.
 */
router.post('/:id/run', async (req, res) => {
  const { id } = req.params;
  const { code, stage = 'base', customInput, customExpected } = req.body || {};

  if (typeof code !== 'string' || code.trim().length === 0) {
    return res.status(400).json({ error: 'Java code is required.' });
  }

  const store = await getStore();
  const row = store.getProblemById(id);
  if (!row) {
    return res.status(404).json({ error: `Problem '${id}' not found.` });
  }

  const problem = hydrateProblemRow(row);
  const isTwist = stage === 'twist' && Boolean(problem.twist);
  const harnessConfig = isTwist
    ? {
        ...problem.harness_config,
        orderSensitive: problem.twist.orderSensitive ?? problem.harness_config.orderSensitive,
      }
    : problem.harness_config;

  const testCases = isTwist
    ? [...problem.twist.sample_tests]
    : [...problem.sample_tests];

  if (typeof customInput === 'string' && customInput.trim().length > 0) {
    try {
      const customCase = buildCustomTestCase(customInput, customExpected, harnessConfig);
      testCases.push(customCase);
    } catch (parseErr) {
      return res.status(400).json({
        compiled: false,
        compilerErrors: [`Custom Input Error: ${parseErr.message}`],
        runtimeError: null,
        allPassed: false,
        executionTimeMs: 0,
        results: [],
      });
    }
  }

  try {
    const execution = await executeJavaSolution({
      problem,
      userCode: code,
      testCases,
      bannedOperators: isTwist ? problem.twist.banned_operators || [] : [],
      harnessConfig,
    });
    return res.json({ ...execution, stage: isTwist ? 'twist' : 'base' });
  } catch (err) {
    return res.status(500).json({
      compiled: false,
      compilerErrors: [err.message || 'Internal execution engine error.'],
      runtimeError: null,
      allPassed: false,
      executionTimeMs: 0,
      results: [],
    });
  }
});

/**
 * POST /api/drills/:id/submit
 * Mandatory 2-Stage Enforcement:
 * - stage === 'base': passing unlocks Stage 2 (Interview Twist) WITHOUT granting SM-2 credit yet.
 * - stage === 'twist': passing enforces twist tests + banned operators, updates SM-2, and unlocks both solutions.
 */
router.post('/:id/submit', async (req, res) => {
  const { id } = req.params;
  const {
    code,
    stage = 'base',
    solveSeconds = 0,
    usedHint = false,
    priorProgress = null,
  } = req.body || {};

  if (typeof code !== 'string' || code.trim().length === 0) {
    return res.status(400).json({ error: 'Java code is required.' });
  }

  const store = await getStore();
  const row = store.getProblemById(id);
  if (!row) {
    return res.status(404).json({ error: `Problem '${id}' not found.` });
  }

  const problem = hydrateProblemRow(row);
  const hasTwist = Boolean(problem.twist);
  const isTwist = stage === 'twist' && hasTwist;

  const harnessConfig = isTwist
    ? {
        ...problem.harness_config,
        orderSensitive: problem.twist.orderSensitive ?? problem.harness_config.orderSensitive,
      }
    : problem.harness_config;

  const allTestCases = isTwist
    ? [...problem.twist.sample_tests, ...problem.twist.hidden_tests]
    : [...problem.sample_tests, ...problem.hidden_tests];

  try {
    const execution = await executeJavaSolution({
      problem,
      userCode: code,
      testCases: allTestCases,
      bannedOperators: isTwist ? problem.twist.banned_operators || [] : [],
      harnessConfig,
    });

    const nowIso = new Date().toISOString();
    const today = formatDateISO();
    const cleanSolveSeconds = Math.max(0, Math.min(7200, Math.round(Number(solveSeconds) || 0)));

    // Stage 1 (Base) with mandatory Twist enabled: passing unlocks Stage 2 only — no SM-2 credit yet!
    if (!isTwist && hasTwist) {
      if (execution.allPassed) {
        return res.json({
          ...execution,
          stage: 'base',
          twistUnlocked: true,
          completed: false,
          storageMode: store.mode,
          reference_solution: null,
          twist_reference_solution: null,
          complexity_note: null,
        });
      }

      store.logPractice({
        problemId: id,
        passed: false,
        solveSeconds: cleanSolveSeconds,
        practicedDate: today,
        createdAt: nowIso,
      });
      const updatedProgress = store.recordFailedAttempt({
        problemId: id,
        lastAttemptedAt: nowIso,
      });

      return res.json({
        ...execution,
        stage: 'base',
        twistUnlocked: false,
        completed: false,
        storageMode: store.mode,
        reference_solution: null,
        twist_reference_solution: null,
        complexity_note: null,
        mastery_status: getMasteryStatus(updatedProgress),
        progress: updatedProgress,
        streak: calculateStreak(store.getPassedDatesDesc(), today),
      });
    }

    // Stage 2 (Twist) — or problem without twist: passing commits SM-2 & unlocks both solutions!
    const existing = store.getProgress(id) || (store.mode === 'memory' ? priorProgress : null);

    store.logPractice({
      problemId: id,
      passed: execution.allPassed,
      solveSeconds: cleanSolveSeconds,
      practicedDate: today,
      createdAt: nowIso,
    });

    if (execution.allPassed) {
      const sm2 = calculateNextSM2(existing, {
        solveSeconds: cleanSolveSeconds,
        usedHint: Boolean(usedHint),
        today,
      });

      const prevPassed = existing?.passed_attempts ?? 0;
      const prevAvg = existing?.average_solve_seconds ?? 0;
      const newPassed = prevPassed + 1;
      const newAvg =
        prevPassed === 0
          ? cleanSolveSeconds
          : (prevAvg * prevPassed + cleanSolveSeconds) / newPassed;

      const updatedProgress = store.upsertPassedProgress({
        problemId: id,
        repetitions: sm2.repetitions,
        intervalDays: sm2.interval_days,
        easeFactor: sm2.ease_factor,
        lastAttemptedAt: nowIso,
        nextReviewDate: sm2.next_review_date,
        averageSolveSeconds: newAvg,
        totalAttempts: (existing?.total_attempts ?? 0) + 1,
        passedAttempts: newPassed,
      });

      return res.json({
        ...execution,
        stage: isTwist ? 'twist' : 'base',
        twistUnlocked: true,
        completed: true,
        storageMode: store.mode,
        reference_solution: problem.reference_solution,
        twist_reference_solution: problem.twist?.reference_solution || null,
        complexity_note: problem.complexity_note,
        mastery_status: getMasteryStatus(updatedProgress),
        progress: updatedProgress,
        streak: calculateStreak(store.getPassedDatesDesc(), today),
      });
    }

    const updatedProgress = store.recordFailedAttempt({
      problemId: id,
      lastAttemptedAt: nowIso,
    });

    return res.json({
      ...execution,
      stage: isTwist ? 'twist' : 'base',
      twistUnlocked: isTwist,
      completed: false,
      storageMode: store.mode,
      reference_solution: null,
      twist_reference_solution: null,
      complexity_note: null,
      mastery_status: getMasteryStatus(updatedProgress),
      progress: updatedProgress,
      streak: calculateStreak(store.getPassedDatesDesc(), today),
    });
  } catch (err) {
    return res.status(500).json({
      compiled: false,
      compilerErrors: [err.message || 'Internal execution engine error.'],
      runtimeError: null,
      allPassed: false,
      executionTimeMs: 0,
      results: [],
    });
  }
});

export default router;
