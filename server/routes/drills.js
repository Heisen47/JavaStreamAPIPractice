import express from 'express';
import { getDb, hydrateProblemRow } from '../db/database.js';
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

function serializeProblemForClient(row, progressRow) {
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

function getCurrentStreak(db) {
  const rows = db
    .prepare(
      `SELECT DISTINCT practiced_date FROM practice_log WHERE passed = 1 ORDER BY practiced_date DESC`
    )
    .all();
  return calculateStreak(rows.map((r) => r.practiced_date));
}

/**
 * GET /api/drills/daily
 * Returns 5 problems due for review today (or unseen problems).
 */
router.get('/daily', (req, res) => {
  const db = getDb();
  const today = formatDateISO();

  const rows = db
    .prepare(
      `
      SELECT
        p.*,
        up.repetitions,
        up.interval_days,
        up.ease_factor,
        up.last_attempted_at,
        up.next_review_date,
        up.average_solve_seconds,
        up.total_attempts,
        up.passed_attempts
      FROM problems p
      LEFT JOIN user_progress up ON up.problem_id = p.id
    `
    )
    .all();

  const dueToday = [];
  const unseen = [];
  const upcoming = [];

  for (const row of rows) {
    const progress =
      row.repetitions !== null
        ? {
            repetitions: row.repetitions,
            interval_days: row.interval_days,
            ease_factor: row.ease_factor,
            last_attempted_at: row.last_attempted_at,
            next_review_date: row.next_review_date,
            average_solve_seconds: row.average_solve_seconds,
            total_attempts: row.total_attempts,
            passed_attempts: row.passed_attempts,
          }
        : null;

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

  // Pick up to 5: overdue/due today first, then unseen (spread across categories), then soonest upcoming
  const selected = [];
  for (const item of dueToday) {
    if (selected.length < 5) selected.push(item);
  }

  // Interleave unseen problems by category for balanced daily drills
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

  const solvedTodayRows = db
    .prepare(
      `SELECT DISTINCT problem_id FROM practice_log WHERE practiced_date = ? AND passed = 1`
    )
    .all(today);

  const solvedTodayIds = solvedTodayRows.map((r) => r.problem_id);

  res.json({
    date: today,
    streak: getCurrentStreak(db),
    solvedTodayIds,
    dueCount: dueToday.length,
    drills: selected.map(({ row, progress }) => serializeProblemForClient(row, progress)),
  });
});

/**
 * GET /api/drills/dashboard
 * Returns streak counter, pattern-by-pattern accuracy breakdown, and SM-2 review schedule.
 */
router.get('/dashboard', (req, res) => {
  const db = getDb();
  const today = formatDateISO();

  const rows = db
    .prepare(
      `
      SELECT
        p.id,
        p.title,
        p.category,
        p.difficulty,
        up.repetitions,
        up.interval_days,
        up.ease_factor,
        up.last_attempted_at,
        up.next_review_date,
        up.average_solve_seconds,
        up.total_attempts,
        up.passed_attempts
      FROM problems p
      LEFT JOIN user_progress up ON up.problem_id = p.id
      ORDER BY p.category, p.title
    `
    )
    .all();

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
    const progress = row.repetitions !== null ? row : null;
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
      accuracyPct: c.totalAttempts > 0 ? Math.round((c.passedAttempts / c.totalAttempts) * 100) : 0,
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

  const recentSolvedToday = db
    .prepare(
      `SELECT COUNT(DISTINCT problem_id) AS cnt FROM practice_log WHERE practiced_date = ? AND passed = 1`
    )
    .get(today);

  res.json({
    today,
    streak: getCurrentStreak(db),
    solvedToday: recentSolvedToday?.cnt || 0,
    totalProblems: rows.length,
    totalSolved,
    totalMastered,
    dueTodayCount,
    overallAccuracyPct: totalAttempts > 0 ? Math.round((totalPassed / totalAttempts) * 100) : 0,
    categoryBreakdown,
    reviewSchedule: schedule,
  });
});

/**
 * POST /api/drills/:id/run
 * Compiles and runs against sample test cases (and optional custom input) without updating SM-2 stats.
 */
router.post('/:id/run', async (req, res) => {
  const { id } = req.params;
  const { code, customInput, customExpected } = req.body || {};

  if (typeof code !== 'string' || code.trim().length === 0) {
    return res.status(400).json({ error: 'Java code is required.' });
  }

  const db = getDb();
  const row = db.prepare('SELECT * FROM problems WHERE id = ?').get(id);
  if (!row) {
    return res.status(404).json({ error: `Problem '${id}' not found.` });
  }

  const problem = hydrateProblemRow(row);
  const testCases = [...problem.sample_tests];

  if (typeof customInput === 'string' && customInput.trim().length > 0) {
    try {
      const customCase = buildCustomTestCase(
        customInput,
        customExpected,
        problem.harness_config
      );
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
    });
    return res.json(execution);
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
 * Compiles and runs against both sample + hidden edge-case tests.
 * Updates SM-2 next_review_date and returns reference_solution + complexity_note when allPassed is true.
 */
router.post('/:id/submit', async (req, res) => {
  const { id } = req.params;
  const { code, solveSeconds = 0, usedHint = false } = req.body || {};

  if (typeof code !== 'string' || code.trim().length === 0) {
    return res.status(400).json({ error: 'Java code is required.' });
  }

  const db = getDb();
  const row = db.prepare('SELECT * FROM problems WHERE id = ?').get(id);
  if (!row) {
    return res.status(404).json({ error: `Problem '${id}' not found.` });
  }

  const problem = hydrateProblemRow(row);
  const allTestCases = [...problem.sample_tests, ...problem.hidden_tests];

  try {
    const execution = await executeJavaSolution({
      problem,
      userCode: code,
      testCases: allTestCases,
    });

    const nowIso = new Date().toISOString();
    const today = formatDateISO();
    const cleanSolveSeconds = Math.max(0, Math.min(7200, Math.round(Number(solveSeconds) || 0)));

    const existing = db
      .prepare('SELECT * FROM user_progress WHERE problem_id = ?')
      .get(id);

    // Log practice attempt
    db.prepare(
      `INSERT INTO practice_log (problem_id, passed, solve_seconds, practiced_date, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(id, execution.allPassed ? 1 : 0, cleanSolveSeconds, today, nowIso);

    let updatedProgress;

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

      db.prepare(
        `
        INSERT INTO user_progress (
          problem_id, repetitions, interval_days, ease_factor,
          last_attempted_at, next_review_date, average_solve_seconds,
          total_attempts, passed_attempts
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(problem_id) DO UPDATE SET
          repetitions = excluded.repetitions,
          interval_days = excluded.interval_days,
          ease_factor = excluded.ease_factor,
          last_attempted_at = excluded.last_attempted_at,
          next_review_date = excluded.next_review_date,
          average_solve_seconds = excluded.average_solve_seconds,
          total_attempts = user_progress.total_attempts + 1,
          passed_attempts = user_progress.passed_attempts + 1
      `
      ).run(
        id,
        sm2.repetitions,
        sm2.interval_days,
        sm2.ease_factor,
        nowIso,
        sm2.next_review_date,
        newAvg,
        (existing?.total_attempts ?? 0) + 1,
        newPassed
      );

      updatedProgress = db
        .prepare('SELECT * FROM user_progress WHERE problem_id = ?')
        .get(id);

      return res.json({
        ...execution,
        reference_solution: problem.reference_solution,
        complexity_note: problem.complexity_note,
        mastery_status: getMasteryStatus(updatedProgress),
        progress: updatedProgress,
        streak: getCurrentStreak(db),
      });
    }

    // Failed submission: record attempt count without advancing next_review_date
    db.prepare(
      `
      INSERT INTO user_progress (
        problem_id, repetitions, interval_days, ease_factor,
        last_attempted_at, next_review_date, average_solve_seconds,
        total_attempts, passed_attempts
      ) VALUES (?, 0, 0, 2.5, ?, NULL, 0, 1, 0)
      ON CONFLICT(problem_id) DO UPDATE SET
        last_attempted_at = excluded.last_attempted_at,
        total_attempts = user_progress.total_attempts + 1
    `
    ).run(id, nowIso);

    updatedProgress = db
      .prepare('SELECT * FROM user_progress WHERE problem_id = ?')
      .get(id);

    return res.json({
      ...execution,
      reference_solution: null,
      complexity_note: null,
      mastery_status: getMasteryStatus(updatedProgress),
      progress: updatedProgress,
      streak: getCurrentStreak(db),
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
