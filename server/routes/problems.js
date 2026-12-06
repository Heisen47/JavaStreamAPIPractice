import express from 'express';
import { getDb, hydrateProblemRow } from '../db/database.js';
import { getMasteryStatus } from '../db/sm2.js';

const router = express.Router();

function buildStarterCode(problem) {
  return `${problem.method_signature} {\n    // Write your Java Stream API solution here (no for/while loops)\n    return null;\n}`;
}

/**
 * GET /api/problems?category=STRINGS&mastery=UNSEEN&q=freq
 * Filterable list of all problems by category and mastery status.
 */
router.get('/', (req, res) => {
  const { category, mastery, q } = req.query;
  const db = getDb();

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
      ORDER BY
        CASE p.category
          WHEN 'STRINGS' THEN 1
          WHEN 'NUMBERS' THEN 2
          WHEN 'OBJECTS' THEN 3
          WHEN 'FLATMAP' THEN 4
          ELSE 5
        END,
        CASE p.difficulty
          WHEN 'EASY' THEN 1
          WHEN 'MEDIUM' THEN 2
          WHEN 'HARD' THEN 3
          ELSE 4
        END,
        p.title
    `
    )
    .all();

  const normalizedCategory = typeof category === 'string' ? category.toUpperCase() : '';
  const normalizedMastery = typeof mastery === 'string' ? mastery.toUpperCase() : '';
  const search = typeof q === 'string' ? q.trim().toLowerCase() : '';

  const problems = [];

  for (const row of rows) {
    const progress =
      row.repetitions !== null
        ? {
            repetitions: row.repetitions,
            interval_days: row.interval_days,
            ease_factor: row.ease_factor,
            last_attempted_at: row.last_attempted_at,
            next_review_date: row.next_review_date,
            average_solve_seconds: Math.round(row.average_solve_seconds || 0),
            total_attempts: row.total_attempts,
            passed_attempts: row.passed_attempts,
          }
        : null;

    const masteryStatus = getMasteryStatus(progress);

    if (normalizedCategory && normalizedCategory !== 'ALL' && row.category !== normalizedCategory) {
      continue;
    }
    if (normalizedMastery && normalizedMastery !== 'ALL' && masteryStatus !== normalizedMastery) {
      continue;
    }
    if (
      search &&
      !row.title.toLowerCase().includes(search) &&
      !row.description.toLowerCase().includes(search) &&
      !row.category.toLowerCase().includes(search)
    ) {
      continue;
    }

    const hydrated = hydrateProblemRow(row);
    const alreadySolved = (progress?.repetitions ?? 0) > 0;

    problems.push({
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
      progress,
    });
  }

  res.json({ count: problems.length, problems });
});

/**
 * GET /api/problems/:id
 */
router.get('/:id', (req, res) => {
  const db = getDb();
  const row = db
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
      WHERE p.id = ?
    `
    )
    .get(req.params.id);

  if (!row) {
    return res.status(404).json({ error: `Problem '${req.params.id}' not found.` });
  }

  const progress =
    row.repetitions !== null
      ? {
          repetitions: row.repetitions,
          interval_days: row.interval_days,
          ease_factor: row.ease_factor,
          last_attempted_at: row.last_attempted_at,
          next_review_date: row.next_review_date,
          average_solve_seconds: Math.round(row.average_solve_seconds || 0),
          total_attempts: row.total_attempts,
          passed_attempts: row.passed_attempts,
        }
      : null;

  const hydrated = hydrateProblemRow(row);
  const alreadySolved = (progress?.repetitions ?? 0) > 0;

  res.json({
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
    mastery_status: getMasteryStatus(progress),
    progress,
  });
});

export default router;
