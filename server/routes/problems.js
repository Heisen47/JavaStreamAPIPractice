import express from 'express';
import { getStore, hydrateProblemRow } from '../db/database.js';
import { getMasteryStatus } from '../db/sm2.js';

const router = express.Router();

function buildStarterCode(problem) {
  return `${problem.method_signature} {\n    // Write your Java Stream API solution here (no for/while loops)\n    return null;\n}`;
}

function extractProgress(row) {
  if (row.repetitions === null || row.repetitions === undefined) return null;
  return {
    repetitions: row.repetitions,
    interval_days: row.interval_days,
    ease_factor: row.ease_factor,
    last_attempted_at: row.last_attempted_at,
    next_review_date: row.next_review_date,
    average_solve_seconds: Math.round(row.average_solve_seconds || 0),
    total_attempts: row.total_attempts,
    passed_attempts: row.passed_attempts,
  };
}

/**
 * GET /api/problems?category=STRINGS&mastery=UNSEEN&q=freq
 */
router.get('/', async (req, res, next) => {
  try {
    const { category, mastery, q } = req.query;
    const store = await getStore();
    const rows = store.getAllProblemsWithProgress();

    const normalizedCategory = typeof category === 'string' ? category.toUpperCase() : '';
    const normalizedMastery = typeof mastery === 'string' ? mastery.toUpperCase() : '';
    const search = typeof q === 'string' ? q.trim().toLowerCase() : '';

    const problems = [];

    for (const row of rows) {
      const progress = extractProgress(row);
      const masteryStatus = getMasteryStatus(progress);

      if (normalizedCategory && normalizedCategory !== 'ALL' && row.category !== normalizedCategory) {
        continue;
      }
      // In memory mode (Vercel), mastery filtering is applied client-side after merging localStorage
      if (
        store.mode === 'sqlite' &&
        normalizedMastery &&
        normalizedMastery !== 'ALL' &&
        masteryStatus !== normalizedMastery
      ) {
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

    res.json({ storageMode: store.mode, count: problems.length, problems });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/problems/:id
 */
router.get('/:id', async (req, res, next) => {
  try {
    const store = await getStore();
    const row = store.getProblemWithProgress(req.params.id);
    if (!row) {
      return res.status(404).json({ error: `Problem '${req.params.id}' not found.` });
    }

    const progress = extractProgress(row);
    const hydrated = hydrateProblemRow(row);
    const alreadySolved = (progress?.repetitions ?? 0) > 0;

    res.json({
      storageMode: store.mode,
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
  } catch (err) {
    next(err);
  }
});

export default router;
