import React, { useEffect, useState } from 'react';
import {
  Award,
  CalendarClock,
  CheckCircle2,
  Clock,
  Flame,
  Play,
  Target,
} from 'lucide-react';
import { fetchDashboard } from '../api/client.js';

const CATEGORY_COLOR = {
  STRINGS: 'var(--accent-cyan)',
  NUMBERS: 'var(--accent-iris)',
  OBJECTS: 'var(--accent-amber)',
  FLATMAP: 'var(--accent-forest)',
};

function formatSeconds(sec) {
  if (!sec) return '—';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export default function MasteryDashboard({ onPracticeProblem }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    setLoading(true);
    fetchDashboard()
      .then((res) => {
        setData(res);
        setError(null);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="py-12 text-center font-mono text-xs text-[var(--ink-muted)]">
        Loading progress &amp; SM-2 schedule...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div
        className="rounded-xl border p-6 text-center text-sm"
        style={{
          borderColor: 'var(--accent-vermilion-border)',
          backgroundColor: 'var(--accent-vermilion-soft)',
          color: 'var(--accent-vermilion)',
        }}
      >
        {error || 'Failed to load dashboard metrics.'}
      </div>
    );
  }

  const kpis = [
    {
      label: 'Daily Streak',
      value: `${data.streak} day${data.streak === 1 ? '' : 's'}`,
      sub: `${data.solvedToday} solved today`,
      icon: Flame,
      color: 'var(--accent-amber)',
    },
    {
      label: 'Problems Solved',
      value: `${data.totalSolved} / ${data.totalProblems}`,
      sub: `${data.totalMastered} mastered (SM-2)`,
      icon: CheckCircle2,
      color: 'var(--accent-forest)',
    },
    {
      label: 'Submission Accuracy',
      value: `${data.overallAccuracyPct}%`,
      sub: 'Across all Submit attempts',
      icon: Target,
      color: 'var(--accent-cobalt)',
    },
    {
      label: 'Due for Review Today',
      value: String(data.dueTodayCount),
      sub: `Date: ${data.today}`,
      icon: CalendarClock,
      color: data.dueTodayCount > 0 ? 'var(--accent-vermilion)' : 'var(--accent-cyan)',
    },
  ];

  return (
    <div className="space-y-5">
      {/* Top KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="paper-card rounded-xl p-4">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                  {kpi.label}
                </span>
                <Icon className="h-4 w-4" style={{ color: kpi.color }} />
              </div>
              <div className="tabular-nums text-2xl font-bold tracking-[-0.03em] text-[var(--ink-primary)]">
                {kpi.value}
              </div>
              <div className="mt-1 font-mono text-[11px] text-[var(--ink-muted)]">
                {kpi.sub}
              </div>
            </div>
          );
        })}
      </div>

      {/* Pattern-by-Pattern Accuracy Breakdown */}
      <div className="paper-card rounded-xl p-5">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-[var(--ink-primary)]" />
            <h2 className="text-sm font-bold tracking-[-0.015em] text-[var(--ink-primary)]">
              Pattern-by-Pattern Accuracy Breakdown
            </h2>
          </div>
          <span className="font-mono text-[11px] text-[var(--ink-muted)]">
            4 Core Stream Patterns
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-4">
          {data.categoryBreakdown.map((cat) => (
            <div key={cat.category} className="paper-well rounded-lg p-4">
              <div className="mb-2.5 flex items-center justify-between">
                <span
                  className="font-mono text-xs font-bold tracking-wider"
                  style={{ color: CATEGORY_COLOR[cat.category] }}
                >
                  {cat.category}
                </span>
                <span className="tabular-nums font-mono text-xs font-semibold text-[var(--ink-primary)]">
                  {cat.accuracyPct}%
                </span>
              </div>

              <div className="mb-3.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-hairline)]">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${cat.accuracyPct}%`,
                    backgroundColor: CATEGORY_COLOR[cat.category],
                  }}
                />
              </div>

              <div className="tabular-nums space-y-1.5 text-xs text-[var(--ink-secondary)]">
                <div className="flex justify-between">
                  <span>Solved</span>
                  <span className="font-mono font-medium text-[var(--ink-primary)]">
                    {cat.solvedProblems}/{cat.totalProblems}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Passed Submits</span>
                  <span className="font-mono font-medium text-[var(--ink-primary)]">
                    {cat.passedAttempts}/{cat.totalAttempts}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Avg Solve Time</span>
                  <span className="font-mono text-[var(--ink-secondary)]">
                    {formatSeconds(cat.avgSolveSeconds)}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* SM-2 Next Review Schedule Table */}
      <div className="paper-card overflow-hidden rounded-xl">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <CalendarClock
              className="h-4 w-4"
              style={{ color: 'var(--accent-forest)' }}
            />
            <h2 className="text-sm font-bold tracking-[-0.015em] text-[var(--ink-primary)]">
              SM-2 Spaced Repetition Schedule
            </h2>
          </div>
          <span className="font-mono text-[11px] text-[var(--ink-muted)]">
            Updates automatically on passing Submit
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border-hairline)] bg-[var(--bg-well)] text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
              <tr>
                <th className="px-4 py-3">Problem</th>
                <th className="px-4 py-3">Pattern</th>
                <th className="px-4 py-3">Mastery</th>
                <th className="px-4 py-3">Reps · Ease</th>
                <th className="px-4 py-3">Avg Time</th>
                <th className="px-4 py-3">Next Review</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="tabular-nums divide-y divide-[var(--border-hairline)]">
              {data.reviewSchedule.map((item) => (
                <tr key={item.id} className="transition-colors hover:bg-[var(--bg-well)]/50">
                  <td className="px-4 py-2.5 font-semibold text-[var(--ink-primary)]">
                    {item.title}
                  </td>
                  <td
                    className="px-4 py-2.5 font-mono text-[11px] font-semibold"
                    style={{ color: CATEGORY_COLOR[item.category] }}
                  >
                    {item.category}
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-well)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--ink-secondary)]">
                      {item.mastery_status}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[var(--ink-secondary)]">
                    {item.repetitions}x · EF {Number(item.ease_factor).toFixed(2)}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[var(--ink-muted)]">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {formatSeconds(item.average_solve_seconds)}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-mono">
                    {item.is_due ? (
                      <span
                        className="rounded border px-2 py-0.5 font-semibold"
                        style={{
                          borderColor: 'var(--accent-vermilion-border)',
                          backgroundColor: 'var(--accent-vermilion-soft)',
                          color: 'var(--accent-vermilion)',
                        }}
                      >
                        DUE · {item.next_review_date}
                      </span>
                    ) : item.next_review_date ? (
                      <span style={{ color: 'var(--accent-forest)' }}>
                        {item.next_review_date}
                      </span>
                    ) : (
                      <span className="text-[var(--ink-muted)]">Unscheduled</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => onPracticeProblem(item.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
                    >
                      <Play className="h-3 w-3" />
                      Drill
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
