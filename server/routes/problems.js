import express from 'express';
import { getStore } from '../db/database.js';
import { getMasteryStatus } from '../db/sm2.js';
import { serializeProblemForClient } from './drills.js';

const router = express.Router();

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

      problems.push(serializeProblemForClient(row, progress));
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
    res.json({
      storageMode: store.mode,
      ...serializeProblemForClient(row, progress),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
