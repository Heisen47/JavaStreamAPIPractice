import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'stream_trainer.db');
const SEED_URL = new URL('../data/problems.json', import.meta.url);

let storeInstance = null;

function loadSeedProblems() {
  return JSON.parse(fs.readFileSync(SEED_URL, 'utf-8'));
}

/**
 * In-memory storage adapter used on Vercel Serverless (read-only FS, no native addon required).
 * Client-side localStorage mirrors SM-2 progress so progress survives serverless cold starts.
 */
function createMemoryStore() {
  const seedList = loadSeedProblems();
  const problemsMap = new Map();
  const progressMap = new Map();
  const practiceLog = [];

  for (const p of seedList) {
    problemsMap.set(p.id, {
      id: p.id,
      title: p.title,
      category: p.category,
      difficulty: p.difficulty,
      description: p.description,
      method_signature: p.method_signature,
      setup_code: p.setup_code || '',
      hint: p.hint || '',
      sample_tests_json: JSON.stringify(p.sample_tests),
      hidden_tests_json: JSON.stringify(p.hidden_tests),
      reference_solution: p.reference_solution,
      complexity_note: p.complexity_note,
      harness_config_json: JSON.stringify(p.harness_config),
      twist_json: JSON.stringify(p.twist || null),
    });
  }

  return {
    mode: 'memory',

    getProblemCount() {
      return problemsMap.size;
    },

    getProblemById(id) {
      return problemsMap.get(id) || null;
    },

    getAllProblemsWithProgress() {
      const catOrder = { STRINGS: 1, NUMBERS: 2, OBJECTS: 3, FLATMAP: 4 };
      const diffOrder = { EASY: 1, MEDIUM: 2, HARD: 3 };
      const rows = Array.from(problemsMap.values()).map((p) => {
        const up = progressMap.get(p.id);
        return {
          ...p,
          repetitions: up ? up.repetitions : null,
          interval_days: up ? up.interval_days : null,
          ease_factor: up ? up.ease_factor : null,
          last_attempted_at: up ? up.last_attempted_at : null,
          next_review_date: up ? up.next_review_date : null,
          average_solve_seconds: up ? up.average_solve_seconds : null,
          total_attempts: up ? up.total_attempts : null,
          passed_attempts: up ? up.passed_attempts : null,
        };
      });
      rows.sort((a, b) => {
        const c = (catOrder[a.category] || 9) - (catOrder[b.category] || 9);
        if (c !== 0) return c;
        const d = (diffOrder[a.difficulty] || 9) - (diffOrder[b.difficulty] || 9);
        if (d !== 0) return d;
        return a.title.localeCompare(b.title);
      });
      return rows;
    },

    getProblemWithProgress(id) {
      const p = problemsMap.get(id);
      if (!p) return null;
      const up = progressMap.get(id);
      return {
        ...p,
        repetitions: up ? up.repetitions : null,
        interval_days: up ? up.interval_days : null,
        ease_factor: up ? up.ease_factor : null,
        last_attempted_at: up ? up.last_attempted_at : null,
        next_review_date: up ? up.next_review_date : null,
        average_solve_seconds: up ? up.average_solve_seconds : null,
        total_attempts: up ? up.total_attempts : null,
        passed_attempts: up ? up.passed_attempts : null,
      };
    },

    getProgress(problemId) {
      return progressMap.get(problemId) || null;
    },

    logPractice({ problemId, passed, solveSeconds, practicedDate, createdAt }) {
      practiceLog.push({
        problem_id: problemId,
        passed: passed ? 1 : 0,
        solve_seconds: solveSeconds,
        practiced_date: practicedDate,
        created_at: createdAt,
      });
    },

    upsertPassedProgress({
      problemId,
      repetitions,
      intervalDays,
      easeFactor,
      lastAttemptedAt,
      nextReviewDate,
      averageSolveSeconds,
      totalAttempts,
      passedAttempts,
    }) {
      const next = {
        problem_id: problemId,
        repetitions,
        interval_days: intervalDays,
        ease_factor: easeFactor,
        last_attempted_at: lastAttemptedAt,
        next_review_date: nextReviewDate,
        average_solve_seconds: averageSolveSeconds,
        total_attempts: totalAttempts,
        passed_attempts: passedAttempts,
      };
      progressMap.set(problemId, next);
      return next;
    },

    recordFailedAttempt({ problemId, lastAttemptedAt }) {
      const existing = progressMap.get(problemId);
      const next = existing
        ? {
            ...existing,
            last_attempted_at: lastAttemptedAt,
            total_attempts: existing.total_attempts + 1,
          }
        : {
            problem_id: problemId,
            repetitions: 0,
            interval_days: 0,
            ease_factor: 2.5,
            last_attempted_at: lastAttemptedAt,
            next_review_date: null,
            average_solve_seconds: 0,
            total_attempts: 1,
            passed_attempts: 0,
          };
      progressMap.set(problemId, next);
      return next;
    },

    getPassedDatesDesc() {
      const dates = Array.from(
        new Set(practiceLog.filter((l) => l.passed === 1).map((l) => l.practiced_date))
      );
      dates.sort((a, b) => b.localeCompare(a));
      return dates;
    },

    getSolvedProblemIdsOnDate(dateStr) {
      return Array.from(
        new Set(
          practiceLog
            .filter((l) => l.practiced_date === dateStr && l.passed === 1)
            .map((l) => l.problem_id)
        )
      );
    },
  };
}

/**
 * Local SQLite storage adapter powered by better-sqlite3.
 */
function createSqliteStore(Database) {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS problems (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('STRINGS', 'NUMBERS', 'OBJECTS', 'FLATMAP')),
      difficulty TEXT NOT NULL CHECK (difficulty IN ('EASY', 'MEDIUM', 'HARD')),
      description TEXT NOT NULL,
      method_signature TEXT NOT NULL,
      setup_code TEXT NOT NULL DEFAULT '',
      hint TEXT NOT NULL DEFAULT '',
      sample_tests_json TEXT NOT NULL,
      hidden_tests_json TEXT NOT NULL,
      reference_solution TEXT NOT NULL,
      complexity_note TEXT NOT NULL,
      harness_config_json TEXT NOT NULL,
      twist_json TEXT NOT NULL DEFAULT 'null'
    );

    CREATE TABLE IF NOT EXISTS user_progress (
      problem_id TEXT PRIMARY KEY,
      repetitions INTEGER NOT NULL DEFAULT 0,
      interval_days INTEGER NOT NULL DEFAULT 0,
      ease_factor REAL NOT NULL DEFAULT 2.5,
      last_attempted_at TEXT,
      next_review_date TEXT,
      average_solve_seconds REAL NOT NULL DEFAULT 0,
      total_attempts INTEGER NOT NULL DEFAULT 0,
      passed_attempts INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (problem_id) REFERENCES problems(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS practice_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      problem_id TEXT NOT NULL,
      passed INTEGER NOT NULL CHECK (passed IN (0, 1)),
      solve_seconds INTEGER NOT NULL DEFAULT 0,
      practiced_date TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (problem_id) REFERENCES problems(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_practice_log_date ON practice_log(practiced_date);
    CREATE INDEX IF NOT EXISTS idx_user_progress_review ON user_progress(next_review_date);
  `);

  const problems = loadSeedProblems();

  // Migrate existing local SQLite databases that predate twist_json
  const cols = db.prepare('PRAGMA table_info(problems)').all();
  if (!cols.some((c) => c.name === 'twist_json')) {
    db.exec("ALTER TABLE problems ADD COLUMN twist_json TEXT NOT NULL DEFAULT 'null'");
  }

  const upsert = db.prepare(`
    INSERT INTO problems (
      id, title, category, difficulty, description, method_signature,
      setup_code, hint, sample_tests_json, hidden_tests_json,
      reference_solution, complexity_note, harness_config_json, twist_json
    ) VALUES (
      @id, @title, @category, @difficulty, @description, @method_signature,
      @setup_code, @hint, @sample_tests_json, @hidden_tests_json,
      @reference_solution, @complexity_note, @harness_config_json, @twist_json
    )
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      category = excluded.category,
      difficulty = excluded.difficulty,
      description = excluded.description,
      method_signature = excluded.method_signature,
      setup_code = excluded.setup_code,
      hint = excluded.hint,
      sample_tests_json = excluded.sample_tests_json,
      hidden_tests_json = excluded.hidden_tests_json,
      reference_solution = excluded.reference_solution,
      complexity_note = excluded.complexity_note,
      harness_config_json = excluded.harness_config_json,
      twist_json = excluded.twist_json
  `);

  db.transaction((items) => {
    for (const p of items) {
      upsert.run({
        id: p.id,
        title: p.title,
        category: p.category,
        difficulty: p.difficulty,
        description: p.description,
        method_signature: p.method_signature,
        setup_code: p.setup_code || '',
        hint: p.hint || '',
        sample_tests_json: JSON.stringify(p.sample_tests),
        hidden_tests_json: JSON.stringify(p.hidden_tests),
        reference_solution: p.reference_solution,
        complexity_note: p.complexity_note,
        harness_config_json: JSON.stringify(p.harness_config),
        twist_json: JSON.stringify(p.twist || null),
      });
    }
  })(problems);

  return {
    mode: 'sqlite',
    rawDb: db,

    getProblemCount() {
      return db.prepare('SELECT COUNT(*) AS cnt FROM problems').get().cnt;
    },

    getProblemById(id) {
      return db.prepare('SELECT * FROM problems WHERE id = ?').get(id) || null;
    },

    getAllProblemsWithProgress() {
      return db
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
    },

    getProblemWithProgress(id) {
      return (
        db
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
          .get(id) || null
      );
    },

    getProgress(problemId) {
      return db.prepare('SELECT * FROM user_progress WHERE problem_id = ?').get(problemId) || null;
    },

    logPractice({ problemId, passed, solveSeconds, practicedDate, createdAt }) {
      db.prepare(
        `INSERT INTO practice_log (problem_id, passed, solve_seconds, practiced_date, created_at)
         VALUES (?, ?, ?, ?, ?)`
      ).run(problemId, passed ? 1 : 0, solveSeconds, practicedDate, createdAt);
    },

    upsertPassedProgress({
      problemId,
      repetitions,
      intervalDays,
      easeFactor,
      lastAttemptedAt,
      nextReviewDate,
      averageSolveSeconds,
      totalAttempts,
      passedAttempts,
    }) {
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
        problemId,
        repetitions,
        intervalDays,
        easeFactor,
        lastAttemptedAt,
        nextReviewDate,
        averageSolveSeconds,
        totalAttempts,
        passedAttempts
      );
      return db.prepare('SELECT * FROM user_progress WHERE problem_id = ?').get(problemId);
    },

    recordFailedAttempt({ problemId, lastAttemptedAt }) {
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
      ).run(problemId, lastAttemptedAt);
      return db.prepare('SELECT * FROM user_progress WHERE problem_id = ?').get(problemId);
    },

    getPassedDatesDesc() {
      return db
        .prepare(
          `SELECT DISTINCT practiced_date FROM practice_log WHERE passed = 1 ORDER BY practiced_date DESC`
        )
        .all()
        .map((r) => r.practiced_date);
    },

    getSolvedProblemIdsOnDate(dateStr) {
      return db
        .prepare(
          `SELECT DISTINCT problem_id FROM practice_log WHERE practiced_date = ? AND passed = 1`
        )
        .all(dateStr)
        .map((r) => r.problem_id);
    },
  };
}

export async function getStore() {
  if (storeInstance) return storeInstance;

  const forceMemory =
    Boolean(process.env.VERCEL) || process.env.STORAGE_MODE === 'memory';

  if (!forceMemory) {
    try {
      const mod = await import('better-sqlite3');
      const Database = mod.default || mod;
      storeInstance = createSqliteStore(Database);
      return storeInstance;
    } catch (err) {
      console.warn(
        `[StreamTrainer DB] SQLite unavailable (${err.message}); falling back to memory store.`
      );
    }
  }

  storeInstance = createMemoryStore();
  return storeInstance;
}

export function hydrateProblemRow(row) {
  if (!row) return null;
  return {
    ...row,
    sample_tests: JSON.parse(row.sample_tests_json),
    hidden_tests: JSON.parse(row.hidden_tests_json),
    harness_config: JSON.parse(row.harness_config_json),
    twist: row.twist_json ? JSON.parse(row.twist_json) : null,
  };
}
