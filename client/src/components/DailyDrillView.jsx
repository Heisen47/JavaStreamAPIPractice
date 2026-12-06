import React, { useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import ProblemWorkspace from './ProblemWorkspace.jsx';

export default function DailyDrillView({
  dailyData,
  loading,
  error,
  onRefresh,
  onProblemSolved,
  themeMode,
}) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [focusMode, setFocusMode] = useState(false);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center font-mono text-xs text-[var(--ink-muted)]">
        Loading your Daily 5 drills...
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="rounded-xl border p-6 text-center"
        style={{
          borderColor: 'var(--accent-vermilion-border)',
          backgroundColor: 'var(--accent-vermilion-soft)',
        }}
      >
        <p className="mb-3 text-sm" style={{ color: 'var(--accent-vermilion)' }}>
          {error}
        </p>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-well)]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      </div>
    );
  }

  const drills = dailyData?.drills || [];
  if (drills.length === 0) {
    return (
      <div className="paper-card rounded-xl p-8 text-center text-sm text-[var(--ink-muted)]">
        No drills available. Ensure the backend database is seeded.
      </div>
    );
  }

  const safeIndex = Math.min(selectedIndex, drills.length - 1);
  const activeProblem = drills[safeIndex];
  const solvedSet = new Set(dailyData?.solvedTodayIds || []);
  const solvedInDeck = drills.filter((d) => solvedSet.has(d.id)).length;

  return (
    <div className="space-y-3">
      {/* Compact Daily 5 Queue Strip (collapsible via Focus Mode) */}
      {!focusMode && (
        <div className="paper-card flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
              Daily 5
            </span>
            <span
              className="tabular-nums rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold"
              style={{
                borderColor: 'var(--accent-forest-border)',
                backgroundColor: 'var(--accent-forest-soft)',
                color: 'var(--accent-forest)',
              }}
            >
              {solvedInDeck}/{drills.length} done
            </span>

            <div className="ml-1 flex flex-wrap items-center gap-1.5">
              {drills.map((drill, idx) => {
                const isSelected = idx === safeIndex;
                const isSolved = solvedSet.has(drill.id);
                return (
                  <button
                    key={drill.id}
                    type="button"
                    onClick={() => setSelectedIndex(idx)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                      isSelected
                        ? 'border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-surface)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-well)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
                    }`}
                    title={`${drill.title} (${drill.category})`}
                  >
                    {isSolved ? (
                      <CheckCircle2
                        className="h-3.5 w-3.5"
                        style={{
                          color: isSelected ? 'currentColor' : 'var(--accent-forest)',
                        }}
                      />
                    ) : (
                      <span className="tabular-nums font-mono text-[11px] opacity-75">
                        0{idx + 1}
                      </span>
                    )}
                    <span className="hidden max-w-[145px] truncate xl:inline">
                      {drill.title}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safeIndex === 0}
              onClick={() => setSelectedIndex((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] disabled:opacity-35"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={safeIndex >= drills.length - 1}
              onClick={() => setSelectedIndex((i) => Math.min(drills.length - 1, i + 1))}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] disabled:opacity-35"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <ProblemWorkspace
        problem={activeProblem}
        themeMode={themeMode}
        focusMode={focusMode}
        onToggleFocus={() => setFocusMode((f) => !f)}
        onSolved={(id, res) => onProblemSolved(id, res)}
      />
    </div>
  );
}
