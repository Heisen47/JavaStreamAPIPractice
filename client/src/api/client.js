const API_BASE = '/api';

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

export function fetchDailyDrills() {
  return request('/drills/daily');
}

export function fetchDashboard() {
  return request('/drills/dashboard');
}

export function fetchProblems({ category = 'ALL', mastery = 'ALL', q = '' } = {}) {
  const params = new URLSearchParams();
  if (category && category !== 'ALL') params.set('category', category);
  if (mastery && mastery !== 'ALL') params.set('mastery', mastery);
  if (q.trim()) params.set('q', q.trim());
  const qs = params.toString();
  return request(`/problems${qs ? `?${qs}` : ''}`);
}

export function fetchProblem(id) {
  return request(`/problems/${encodeURIComponent(id)}`);
}

export function runDrill(id, { code, customInput, customExpected }) {
  return request(`/drills/${encodeURIComponent(id)}/run`, {
    method: 'POST',
    body: JSON.stringify({ code, customInput, customExpected }),
  });
}

export function submitDrill(id, { code, solveSeconds, usedHint }) {
  return request(`/drills/${encodeURIComponent(id)}/submit`, {
    method: 'POST',
    body: JSON.stringify({ code, solveSeconds, usedHint }),
  });
}
