const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

const PROGRESS_KEY = 'streamdrill_progress_v1';
const SOLUTIONS_KEY = 'streamdrill_solutions_v1';
const LOG_KEY = 'streamdrill_practice_log_v1';

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

function formatDateISO(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(dateStr, days) {
  const base = new Date(`${dateStr}T00:00:00`);
  base.setDate(base.getDate() + days);
  return formatDateISO(base);
}

function getMasteryStatus(progress) {
  if (!progress || ((progress.repetitions ?? 0) === 0 && (progress.total_attempts ?? 0) === 0)) {
    return 'UNSEEN';
  }
  const reps = progress.repetitions ?? 0;
  const interval = progress.interval_days ?? 0;
  if (reps >= 3 || interval >= 14) return 'MASTERED';
  if (reps >= 1) return 'REVIEW';
  return 'LEARNING';
}

function calculateStreak(datesDesc, today = formatDateISO()) {
  if (!datesDesc || datesDesc.length === 0) return 0;
  const set = new Set(datesDesc);
  const yesterday = addDays(today, -1);
  let cursor = set.has(today) ? today : set.has(yesterday) ? yesterday : null;
  if (!cursor) return 0;
  let streak = 0;
  while (set.has(cursor)) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

function getLocalStore() {
  return {
    progressMap: readJson(PROGRESS_KEY, {}),
    solutionsMap: readJson(SOLUTIONS_KEY, {}),
    log: readJson(LOG_KEY, []),
  };
}

function saveSubmissionLocally(problemId, submitRes, solveSeconds) {
  const { progressMap, solutionsMap, log } = getLocalStore();
  const today = formatDateISO();

  if (submitRes.progress) {
    progressMap[problemId] = submitRes.progress;
    writeJson(PROGRESS_KEY, progressMap);
  }

  if (submitRes.completed && submitRes.reference_solution) {
    solutionsMap[problemId] = {
      reference_solution: submitRes.reference_solution,
      twist_reference_solution: submitRes.twist_reference_solution || null,
      complexity_note: submitRes.complexity_note,
    };
    writeJson(SOLUTIONS_KEY, solutionsMap);
  }

  if (submitRes.completed || !submitRes.allPassed) {
    log.push({
      problem_id: problemId,
      passed: submitRes.completed ? 1 : 0,
      solve_seconds: Math.round(Number(solveSeconds) || 0),
      practiced_date: today,
    });
    writeJson(LOG_KEY, log.slice(-500));
  }
}

function mergeProblemWithLocal(problem, progressMap, solutionsMap) {
  const localProg = progressMap[problem.id] || problem.progress || null;
  const localSol = solutionsMap[problem.id] || null;
  return {
    ...problem,
    progress: localProg,
    mastery_status: getMasteryStatus(localProg),
    reference_solution: problem.reference_solution || localSol?.reference_solution || null,
    complexity_note: problem.complexity_note || localSol?.complexity_note || null,
    twist: problem.twist
      ? {
          ...problem.twist,
          reference_solution:
            problem.twist.reference_solution || localSol?.twist_reference_solution || null,
        }
      : null,
  };
}

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok && !('compiled' in data)) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export function fetchHealth() {
  return request('/health');
}

export async function fetchDailyDrills() {
  const data = await request('/drills/daily');
  if (data.storageMode !== 'memory') return data;

  // On Vercel serverless, re-prioritize Daily 5 & streak from localStorage SM-2 state
  const allRes = await request('/problems');
  const { progressMap, solutionsMap, log } = getLocalStore();
  const today = formatDateISO();

  const merged = (allRes.problems || []).map((p) =>
    mergeProblemWithLocal(p, progressMap, solutionsMap)
  );

  const dueToday = [];
  const unseen = [];
  const upcoming = [];

  for (const p of merged) {
    if (p.progress?.next_review_date && p.progress.next_review_date <= today) {
      dueToday.push(p);
    } else if (!p.progress || (p.progress.repetitions ?? 0) === 0) {
      unseen.push(p);
    } else {
      upcoming.push(p);
    }
  }

  dueToday.sort((a, b) =>
    (a.progress.next_review_date || '').localeCompare(b.progress.next_review_date || '')
  );
  upcoming.sort((a, b) =>
    (a.progress.next_review_date || '').localeCompare(b.progress.next_review_date || '')
  );

  const selected = [];
  for (const p of dueToday) if (selected.length < 5) selected.push(p);

  if (selected.length < 5 && unseen.length > 0) {
    const buckets = new Map();
    for (const p of unseen) {
      if (!buckets.has(p.category)) buckets.set(p.category, []);
      buckets.get(p.category).push(p);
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

  for (const p of upcoming) if (selected.length < 5) selected.push(p);

  const solvedTodayIds = Array.from(
    new Set(
      log
        .filter((l) => l.practiced_date === today && l.passed === 1)
        .map((l) => l.problem_id)
    )
  );
  const passedDates = Array.from(
    new Set(log.filter((l) => l.passed === 1).map((l) => l.practiced_date))
  ).sort((a, b) => b.localeCompare(a));

  return {
    ...data,
    date: today,
    streak: calculateStreak(passedDates, today),
    solvedTodayIds,
    dueCount: dueToday.length,
    drills: selected,
  };
}

export async function fetchDashboard() {
  const data = await request('/drills/dashboard');
  if (data.storageMode !== 'memory') return data;

  const { progressMap, log } = getLocalStore();
  const today = formatDateISO();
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

  const reviewSchedule = (data.reviewSchedule || []).map((item) => {
    const p = progressMap[item.id] || null;
    const mastery = getMasteryStatus(p);
    const cat = categoryMap[item.category];
    if (cat) cat.totalProblems += 1;

    if (p) {
      const attempts = p.total_attempts || 0;
      const passed = p.passed_attempts || 0;
      if (cat) {
        cat.totalAttempts += attempts;
        cat.passedAttempts += passed;
      }
      totalAttempts += attempts;
      totalPassed += passed;

      if ((p.repetitions || 0) > 0) {
        if (cat) {
          cat.solvedProblems += 1;
          if (p.average_solve_seconds > 0) {
            cat._solveSum += p.average_solve_seconds;
            cat._solveCount += 1;
          }
        }
        totalSolved += 1;
      }
      if (mastery === 'MASTERED') {
        if (cat) cat.masteredProblems += 1;
        totalMastered += 1;
      }
      if (p.next_review_date && p.next_review_date <= today) {
        dueTodayCount += 1;
      }
    }

    return {
      ...item,
      mastery_status: mastery,
      repetitions: p?.repetitions ?? 0,
      interval_days: p?.interval_days ?? 0,
      ease_factor: p?.ease_factor ?? 2.5,
      next_review_date: p?.next_review_date || null,
      average_solve_seconds: Math.round(p?.average_solve_seconds || 0),
      is_due: Boolean(p?.next_review_date && p.next_review_date <= today),
    };
  });

  reviewSchedule.sort((a, b) => {
    if (a.is_due !== b.is_due) return a.is_due ? -1 : 1;
    if (a.next_review_date && b.next_review_date) {
      return a.next_review_date.localeCompare(b.next_review_date);
    }
    if (a.next_review_date) return -1;
    if (b.next_review_date) return 1;
    return a.title.localeCompare(b.title);
  });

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

  const solvedToday = new Set(
    log.filter((l) => l.practiced_date === today && l.passed === 1).map((l) => l.problem_id)
  ).size;
  const passedDates = Array.from(
    new Set(log.filter((l) => l.passed === 1).map((l) => l.practiced_date))
  ).sort((a, b) => b.localeCompare(a));

  return {
    ...data,
    today,
    streak: calculateStreak(passedDates, today),
    solvedToday,
    totalSolved,
    totalMastered,
    dueTodayCount,
    overallAccuracyPct: totalAttempts > 0 ? Math.round((totalPassed / totalAttempts) * 100) : 0,
    categoryBreakdown,
    reviewSchedule,
  };
}

export async function fetchProblems({ category = 'ALL', mastery = 'ALL', q = '' } = {}) {
  const params = new URLSearchParams();
  if (category && category !== 'ALL') params.set('category', category);
  if (mastery && mastery !== 'ALL') params.set('mastery', mastery);
  if (q.trim()) params.set('q', q.trim());
  const qs = params.toString();
  const data = await request(`/problems${qs ? `?${qs}` : ''}`);
  if (data.storageMode !== 'memory') return data;

  const { progressMap, solutionsMap } = getLocalStore();
  const merged = (data.problems || [])
    .map((p) => mergeProblemWithLocal(p, progressMap, solutionsMap))
    .filter((p) => !mastery || mastery === 'ALL' || p.mastery_status === mastery);

  return {
    ...data,
    count: merged.length,
    problems: merged,
  };
}

export async function fetchProblem(id) {
  const data = await request(`/problems/${encodeURIComponent(id)}`);
  if (data.storageMode !== 'memory') return data;
  const { progressMap, solutionsMap } = getLocalStore();
  return mergeProblemWithLocal(data, progressMap, solutionsMap);
}

export function runDrill(id, { code, stage = 'base', customInput, customExpected }) {
  return request(`/drills/${encodeURIComponent(id)}/run`, {
    method: 'POST',
    body: JSON.stringify({ code, stage, customInput, customExpected }),
  });
}

export async function submitDrill(id, { code, stage = 'base', solveSeconds, usedHint }) {
  const { progressMap } = getLocalStore();
  const priorProgress = progressMap[id] || null;

  const result = await request(`/drills/${encodeURIComponent(id)}/submit`, {
    method: 'POST',
    body: JSON.stringify({ code, stage, solveSeconds, usedHint, priorProgress }),
  });

  if (result.storageMode === 'memory' && (result.completed || !result.allPassed)) {
    saveSubmissionLocally(id, result, solveSeconds);
    const { log } = getLocalStore();
    const today = formatDateISO();
    const passedDates = Array.from(
      new Set(log.filter((l) => l.passed === 1).map((l) => l.practiced_date))
    ).sort((a, b) => b.localeCompare(a));
    result.streak = calculateStreak(passedDates, today);
  }

  return result;
}
