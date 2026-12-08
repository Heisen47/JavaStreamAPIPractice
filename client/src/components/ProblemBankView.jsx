import React, { useEffect, useState } from 'react';
import { ArrowLeft, Calendar, CheckCircle2, Code2, Search } from 'lucide-react';
import { fetchProblem, fetchProblems } from '../api/client.js';
import ProblemWorkspace from './ProblemWorkspace.jsx';

const CATEGORIES = ['ALL', 'STRINGS', 'NUMBERS', 'OBJECTS', 'FLATMAP'];
const MASTERIES = ['ALL', 'UNSEEN', 'LEARNING', 'REVIEW', 'MASTERED'];

const CATEGORY_STYLE = {
  STRINGS: {
    color: 'var(--accent-cyan)',
    backgroundColor: 'var(--accent-cyan-soft)',
    borderColor: 'var(--accent-cyan-border)',
  },
  NUMBERS: {
    color: 'var(--accent-iris)',
    backgroundColor: 'var(--accent-iris-soft)',
    borderColor: 'var(--accent-iris-border)',
  },
  OBJECTS: {
    color: 'var(--accent-amber)',
    backgroundColor: 'var(--accent-amber-soft)',
    borderColor: 'var(--accent-amber-border)',
  },
  FLATMAP: {
    color: 'var(--accent-forest)',
    backgroundColor: 'var(--accent-forest-soft)',
    borderColor: 'var(--accent-forest-border)',
  },
};

const MASTERY_STYLE = {
  UNSEEN: {
    color: 'var(--ink-muted)',
    backgroundColor: 'var(--bg-well)',
    borderColor: 'var(--border-hairline)',
  },
  LEARNING: {
    color: 'var(--accent-amber)',
    backgroundColor: 'var(--accent-amber-soft)',
    borderColor: 'var(--accent-amber-border)',
  },
  REVIEW: {
    color: 'var(--accent-cyan)',
    backgroundColor: 'var(--accent-cyan-soft)',
    borderColor: 'var(--accent-cyan-border)',
  },
  MASTERED: {
    color: 'var(--accent-forest)',
    backgroundColor: 'var(--accent-forest-soft)',
    borderColor: 'var(--accent-forest-border)',
  },
};

export default function ProblemBankView({
  initialProblemId,
  onClearInitial,
  onProblemSolved,
  themeMode,
}) {
  const [category, setCategory] = useState('ALL');
  const [mastery, setMastery] = useState('ALL');
  const [search, setSearch] = useState('');
  const [problems, setProblems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeProblem, setActiveProblem] = useState(null);
  const [focusMode, setFocusMode] = useState(false);

  async function loadList() {
    setLoading(true);
    try {
      const data = await fetchProblems({ category, mastery, q: search });
      setProblems(data.problems || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadList();
  }, [category, mastery, search]);

  useEffect(() => {
    if (!initialProblemId) return;
    fetchProblem(initialProblemId)
      .then((p) => {
        setActiveProblem(p);
        onClearInitial?.();
      })
      .catch(console.error);
  }, [initialProblemId]);

  if (activeProblem) {
    return (
      <div className="space-y-3">
        {!focusMode && (
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                setActiveProblem(null);
                loadList();
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Problem Bank
            </button>
            <span className="font-mono text-[11px] text-[var(--ink-muted)]">
              Free Practice · SM-2 updates on passing Submit
            </span>
          </div>
        )}

        <ProblemWorkspace
          problem={activeProblem}
          themeMode={themeMode}
          focusMode={focusMode}
          onToggleFocus={() => setFocusMode((f) => !f)}
          onSolved={(id, res) => {
            onProblemSolved(id, res);
            setActiveProblem((prev) =>
              prev && prev.id === id
                ? {
                    ...prev,
                    mastery_status: res.mastery_status || prev.mastery_status,
                    progress: res.progress || prev.progress,
                    reference_solution: res.reference_solution || prev.reference_solution,
                    complexity_note: res.complexity_note || prev.complexity_note,
                    twist: prev.twist
                      ? {
                          ...prev.twist,
                          reference_solution:
                            res.twist_reference_solution || prev.twist.reference_solution,
                        }
                      : null,
                  }
                : prev
            );
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Filter Controls */}
      <div className="paper-card flex flex-wrap items-center justify-between gap-3 rounded-xl p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
            Pattern
          </span>
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                category === cat
                  ? 'border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-surface)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-well)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
            Mastery
          </span>
          {MASTERIES.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMastery(m)}
              className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                mastery === m
                  ? 'border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-surface)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-well)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        <div className="relative min-w-[220px] flex-1 sm:flex-initial">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter drills..."
            className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)] py-1.5 pr-3 pl-8 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] focus:border-[var(--accent-cobalt)] focus:ring-2 focus:ring-[var(--accent-cobalt)]/20 focus:outline-none"
          />
        </div>
      </div>

      {/* Problem Grid */}
      {loading ? (
        <div className="py-12 text-center font-mono text-xs text-[var(--ink-muted)]">
          Loading problem bank...
        </div>
      ) : problems.length === 0 ? (
        <div className="paper-card rounded-xl py-12 text-center text-sm text-[var(--ink-muted)]">
          No drills match the active filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
          {problems.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setActiveProblem(p)}
              className="paper-card group flex flex-col justify-between rounded-xl p-4 text-left transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-well)]/45"
            >
              <div>
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <span
                    className="rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em]"
                    style={CATEGORY_STYLE[p.category]}
                  >
                    {p.category}
                  </span>
                  <span
                    className="rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase"
                    style={MASTERY_STYLE[p.mastery_status] || MASTERY_STYLE.UNSEEN}
                  >
                    {p.mastery_status}
                  </span>
                </div>

                <h3 className="mb-1.5 text-[15px] font-bold tracking-[-0.015em] text-[var(--ink-primary)] group-hover:underline group-hover:underline-offset-4">
                  {p.title}
                </h3>
                <p className="mb-4 line-clamp-2 text-[13px] leading-relaxed text-[var(--ink-secondary)]">
                  {p.description.replace(/`/g, '')}
                </p>
              </div>

              <div className="flex items-center justify-between border-t border-[var(--border-hairline)] pt-3 text-[11px] text-[var(--ink-muted)]">
                <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-[var(--ink-secondary)]">
                  <Code2 className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                  {p.difficulty}
                </span>
                {p.progress?.next_review_date ? (
                  <span
                    className="tabular-nums inline-flex items-center gap-1 font-mono font-medium"
                    style={{ color: 'var(--accent-forest)' }}
                  >
                    <Calendar className="h-3 w-3" />
                    {p.progress.next_review_date}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[var(--ink-muted)]">
                    <CheckCircle2 className="h-3 w-3" />
                    Unattempted
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
