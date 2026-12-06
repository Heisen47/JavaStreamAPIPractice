import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'stream_trainer.db');
const SEED_PATH = path.join(DATA_DIR, 'problems.json');

let dbInstance = null;

export function getDb() {
  if (dbInstance) return dbInstance;

  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  initSchema(db);
  seedProblems(db);

  dbInstance = db;
  return db;
}

function initSchema(db) {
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
      harness_config_json TEXT NOT NULL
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
}

function seedProblems(db) {
  if (!fs.existsSync(SEED_PATH)) {
    throw new Error(`Seed file not found at ${SEED_PATH}`);
  }

  const raw = fs.readFileSync(SEED_PATH, 'utf-8');
  const problems = JSON.parse(raw);

  const upsert = db.prepare(`
    INSERT INTO problems (
      id, title, category, difficulty, description, method_signature,
      setup_code, hint, sample_tests_json, hidden_tests_json,
      reference_solution, complexity_note, harness_config_json
    ) VALUES (
      @id, @title, @category, @difficulty, @description, @method_signature,
      @setup_code, @hint, @sample_tests_json, @hidden_tests_json,
      @reference_solution, @complexity_note, @harness_config_json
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
      harness_config_json = excluded.harness_config_json
  `);

  const insertAll = db.transaction((items) => {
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
      });
    }
  });

  insertAll(problems);
}

export function hydrateProblemRow(row) {
  if (!row) return null;
  return {
    ...row,
    sample_tests: JSON.parse(row.sample_tests_json),
    hidden_tests: JSON.parse(row.hidden_tests_json),
    harness_config: JSON.parse(row.harness_config_json),
  };
}
