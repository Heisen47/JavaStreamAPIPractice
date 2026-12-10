import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Ban,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Eye,
  EyeOff,
  Lightbulb,
  Lock,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Timer,
  Zap,
} from 'lucide-react';
import { runDrill, submitDrill } from '../api/client.js';
import CodeEditor from './CodeEditor.jsx';
import ConsolePanel from './ConsolePanel.jsx';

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

const DIFFICULTY_COLOR = {
  EASY: 'var(--accent-forest)',
  MEDIUM: 'var(--accent-amber)',
  HARD: 'var(--accent-vermilion)',
};

function formatTimer(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Render editorial prose supporting inline `code` and **bold** spans.
 */
function renderDescription(text) {
  const tokens = String(text || '').split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return tokens.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          className="rounded border border-[var(--border-hairline)] bg-[var(--bg-well)] px-1.5 py-[1px] font-mono text-[13px] text-[var(--ink-primary)]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-[var(--ink-primary)]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export default function ProblemWorkspace({
  problem,
  onSolved,
  themeMode = 'light',
  focusMode = false,
  onToggleFocus,
}) {
  const storageKey = `streamdrill_draft_${problem.id}`;
  const hasTwist = Boolean(problem.twist);

  const [code, setCode] = useState(() => {
    try {
      return localStorage.getItem(storageKey) || problem.starter_code;
    } catch {
      return problem.starter_code;
    }
  });

  // Mandatory 2-Stage state: 'base' -> 'twist'
  const [stage, setStage] = useState('base');
  const [basePassed, setBasePassed] = useState(false);
  const [twistPassed, setTwistPassed] = useState(false);
  const [viewingPromptStage, setViewingPromptStage] = useState('base');

  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [timerPaused, setTimerPaused] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false);
  const [usedHint, setUsedHint] = useState(false);

  const [consoleTab, setConsoleTab] = useState('results');
  const [isRunning, setIsRunning] = useState(false);
  const [lastActionMode, setLastActionMode] = useState(null);
  const [executionResult, setExecutionResult] = useState(null);

  const [customInput, setCustomInput] = useState(problem.custom_input_example || '');
  const [customExpected, setCustomExpected] = useState('');

  const alreadySolved = (problem.progress?.repetitions ?? 0) > 0;
  const [revealedSolution, setRevealedSolution] = useState(
    alreadySolved && problem.reference_solution
      ? {
          baseCode: problem.reference_solution,
          twistCode: problem.twist?.reference_solution || null,
          complexity: problem.complexity_note,
          nextReviewDate: problem.progress?.next_review_date || null,
          intervalDays: problem.progress?.interval_days || null,
        }
      : null
  );
  const [showRefCode, setShowRefCode] = useState(false);
  const [refTab, setRefTab] = useState('base');

  const elapsedRef = useRef(elapsedSeconds);
  useEffect(() => {
    elapsedRef.current = elapsedSeconds;
  }, [elapsedSeconds]);

  useEffect(() => {
    let saved = null;
    try {
      saved = localStorage.getItem(`streamdrill_draft_${problem.id}`);
    } catch {
      saved = null;
    }
    setCode(saved || problem.starter_code);
    setStage('base');
    setBasePassed(false);
    setTwistPassed(false);
    setViewingPromptStage('base');
    setElapsedSeconds(0);
    setTimerPaused(false);
    setShowHint(false);
    setShowAnswer(false);
    setUsedHint(false);
    setExecutionResult(null);
    setLastActionMode(null);
    setConsoleTab('results');
    setCustomInput(problem.custom_input_example || '');
    setCustomExpected('');
    const solvedBefore = (problem.progress?.repetitions ?? 0) > 0;
    setRevealedSolution(
      solvedBefore && problem.reference_solution
        ? {
            baseCode: problem.reference_solution,
            twistCode: problem.twist?.reference_solution || null,
            complexity: problem.complexity_note,
            nextReviewDate: problem.progress?.next_review_date || null,
            intervalDays: problem.progress?.interval_days || null,
          }
        : null
    );
    setShowRefCode(false);
    setRefTab('base');
  }, [problem.id]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, code);
    } catch {
      // ignore storage quota errors
    }
  }, [storageKey, code]);

  useEffect(() => {
    if (timerPaused) return undefined;
    const id = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [timerPaused, problem.id]);

  const handleRun = useCallback(
    async ({ includeCustom = false } = {}) => {
      if (isRunning) return;
      setIsRunning(true);
      setLastActionMode('run');
      try {
        const payload = {
          code,
          stage,
          customInput: includeCustom ? customInput : undefined,
          customExpected: includeCustom ? customExpected : undefined,
        };
        const result = await runDrill(problem.id, payload);
        setExecutionResult(result);
        if (!result.compiled || (result.runtimeError && result.results.length === 0)) {
          setConsoleTab('errors');
        } else {
          setConsoleTab('results');
        }
      } catch (err) {
        setExecutionResult({
          compiled: false,
          compilerErrors: [err.message || 'Network error while running code.'],
          runtimeError: null,
          allPassed: false,
          executionTimeMs: 0,
          results: [],
        });
        setConsoleTab('errors');
      } finally {
        setIsRunning(false);
      }
    },
    [code, stage, customInput, customExpected, isRunning, problem.id]
  );

  const handleSubmit = useCallback(async () => {
    if (isRunning) return;
    setIsRunning(true);
    setLastActionMode('submit');
    try {
      const result = await submitDrill(problem.id, {
        code,
        stage,
        solveSeconds: elapsedRef.current,
        usedHint,
      });
      setExecutionResult(result);

      if (!result.compiled || (result.runtimeError && result.results.length === 0)) {
        setConsoleTab('errors');
      } else {
        setConsoleTab('results');
      }

      // Stage 1 passed -> forcefully advance to Stage 2 (Mandatory Interview Twist)
      if (stage === 'base' && result.twistUnlocked && !result.completed && hasTwist) {
        setBasePassed(true);
        setStage('twist');
        setViewingPromptStage('twist');
        setShowHint(false);
        setShowAnswer(false);
        return;
      }

      // Stage 2 passed -> full completion, SM-2 scheduled, both solutions unlocked
      if (result.completed) {
        setBasePassed(true);
        setTwistPassed(true);
        setTimerPaused(true);
        setRevealedSolution({
          baseCode: result.reference_solution,
          twistCode: result.twist_reference_solution || null,
          complexity: result.complexity_note,
          nextReviewDate: result.progress?.next_review_date || null,
          intervalDays: result.progress?.interval_days || null,
        });
        setShowRefCode(true);
        setRefTab(hasTwist ? 'twist' : 'base');
        onSolved?.(problem.id, result);
      }
    } catch (err) {
      setExecutionResult({
        compiled: false,
        compilerErrors: [err.message || 'Network error while submitting solution.'],
        runtimeError: null,
        allPassed: false,
        executionTimeMs: 0,
        results: [],
      });
      setConsoleTab('errors');
    } finally {
      setIsRunning(false);
    }
  }, [code, stage, hasTwist, isRunning, onSolved, problem.id, usedHint]);

  useEffect(() => {
    function onKeyDown(e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        if (e.shiftKey) {
          handleSubmit();
        } else {
          handleRun({ includeCustom: consoleTab === 'custom' && customInput.trim().length > 0 });
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRun, handleSubmit, consoleTab, customInput]);

  function handleToggleHint() {
    if (!showHint) setUsedHint(true);
    setShowHint((prev) => !prev);
  }

  function handleToggleAnswer() {
    if (!showAnswer) setUsedHint(true);
    setShowAnswer((prev) => !prev);
  }

  function handleResetCode() {
    setCode(problem.starter_code);
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // ignore
    }
  }

  const isViewingTwist = viewingPromptStage === 'twist' && hasTwist;
  const activeSamples = isViewingTwist ? problem.twist.sample_tests : problem.sample_tests;
  const activeHiddenCount = isViewingTwist
    ? problem.twist.hidden_test_count
    : problem.hidden_test_count;
  const activeHint = isViewingTwist ? problem.twist.hint : problem.hint;
  const activeAnswer = isViewingTwist
    ? problem.twist.reference_solution
    : problem.reference_solution;
  const activeBannedOps = stage === 'twist' && hasTwist ? problem.twist.banned_operators || [] : [];

  return (
    <div
      className={`paper-card grid min-h-[620px] grid-cols-1 overflow-hidden rounded-xl lg:grid-cols-12 ${
        focusMode ? 'h-[calc(100vh-5.25rem)]' : 'h-[calc(100vh-8.5rem)]'
      }`}
    >
      {/* Left Pane: 2-Stage Stepper + Editorial Reading Spec */}
      <div className="flex flex-col overflow-y-auto border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-5 lg:col-span-5 lg:border-r lg:border-b-0">
        {/* Mandatory 2-Stage Interview Stepper */}
        {hasTwist && (
          <div className="mb-4 grid grid-cols-2 gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-well)] p-1">
            <button
              type="button"
              onClick={() => {
                setViewingPromptStage('base');
                setShowAnswer(false);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                viewingPromptStage === 'base'
                  ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] ring-1 ring-[var(--border-hairline)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {basePassed ? (
                <CheckCircle2
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: 'var(--accent-forest)' }}
                />
              ) : (
                <span className="font-mono text-[10px]">1</span>
              )}
              <span>Base Drill</span>
            </button>

            <button
              type="button"
              disabled={!basePassed}
              onClick={() => {
                if (basePassed) {
                  setViewingPromptStage('twist');
                  setShowAnswer(false);
                }
              }}
              className={`flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${
                viewingPromptStage === 'twist'
                  ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] ring-1 ring-[var(--border-hairline)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
              title={
                basePassed
                  ? 'View mandatory Interview Twist'
                  : 'Pass Stage 1 Submit to unlock the mandatory Interview Twist'
              }
            >
              {twistPassed ? (
                <CheckCircle2
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: 'var(--accent-forest)' }}
                />
              ) : basePassed ? (
                <Zap
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: 'var(--accent-amber)' }}
                />
              ) : (
                <Lock className="h-3 w-3 shrink-0" />
              )}
              <span>Interview Twist</span>
            </button>
          </div>
        )}

        {/* Stage 2 Live Interview Callout Banner */}
        {stage === 'twist' && !twistPassed && hasTwist && (
          <div
            className="mb-4 rounded-lg border border-l-[3px] p-3 text-xs"
            style={{
              borderColor: 'var(--accent-amber-border)',
              borderLeftColor: 'var(--accent-amber)',
              backgroundColor: 'var(--accent-amber-soft)',
            }}
          >
            <div
              className="mb-0.5 flex items-center gap-1.5 font-semibold"
              style={{ color: 'var(--accent-amber)' }}
            >
              <Zap className="h-3.5 w-3.5" />
              Stage 1 Passed — Mandatory Interview Twist Active
            </div>
            <p className="text-[var(--ink-secondary)]">
              Mutate your existing code in the editor to satisfy the follow-up constraint below. SM-2 review credit unlocks only after Twist passes.
            </p>
          </div>
        )}

        {/* Metadata + Quiet Tabular Stopwatch */}
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em]"
              style={CATEGORY_STYLE[problem.category]}
            >
              {problem.category}
            </span>
            <span
              className="font-mono text-[11px] font-semibold tracking-wider"
              style={{ color: DIFFICULTY_COLOR[problem.difficulty] }}
            >
              {problem.difficulty}
            </span>
            {isViewingTwist && problem.twist.badge ? (
              <span
                className="rounded border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider"
                style={{
                  borderColor: 'var(--accent-amber-border)',
                  backgroundColor: 'var(--accent-amber-soft)',
                  color: 'var(--accent-amber)',
                }}
              >
                {problem.twist.badge}
              </span>
            ) : (
              <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-well)] px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                {problem.mastery_status}
              </span>
            )}
          </div>

          <div className="tabular-nums flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)] px-2.5 py-1 font-mono text-xs text-[var(--ink-primary)]">
            <Timer className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
            <span>{formatTimer(elapsedSeconds)}</span>
            <button
              type="button"
              onClick={() => setTimerPaused((p) => !p)}
              className="ml-0.5 rounded p-0.5 text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
              title={timerPaused ? 'Resume stopwatch' : 'Pause stopwatch'}
            >
              {timerPaused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
            </button>
            <button
              type="button"
              onClick={() => setElapsedSeconds(0)}
              className="rounded p-0.5 text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
              title="Reset stopwatch"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </div>
        </div>

        {/* Title & Effortless Reading Description */}
        <h2 className="mb-3 text-[20px] font-bold leading-snug tracking-[-0.025em] text-[var(--ink-primary)]">
          {isViewingTwist ? problem.twist.title : problem.title}
        </h2>

        <p className="mb-5 max-w-prose text-[15px] leading-[1.7] text-[var(--ink-secondary)]">
          {renderDescription(isViewingTwist ? problem.twist.description : problem.description)}
        </p>

        {/* Banned Operator Alert Box (when Twist enforces an alternative collector) */}
        {isViewingTwist && (problem.twist.banned_operators || []).length > 0 && (
          <div
            className="mb-5 flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-semibold"
            style={{
              borderColor: 'var(--accent-vermilion-border)',
              backgroundColor: 'var(--accent-vermilion-soft)',
              color: 'var(--accent-vermilion)',
            }}
          >
            <Ban className="h-4 w-4 shrink-0" />
            <span>
              Banned Operator{problem.twist.banned_operators.length > 1 ? 's' : ''}:{' '}
              {problem.twist.banned_operators.map((op) => (
                <code
                  key={op}
                  className="mx-1 rounded border border-current/30 bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono"
                >
                  {op}
                </code>
              ))}
            </span>
          </div>
        )}

        {/* Required Method Signature */}
        <div className="mb-5">
          <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
            Method Signature {isViewingTwist ? '(Unchanged — Mutate Your Pipeline)' : ''}
          </div>
          <pre className="paper-well overflow-x-auto rounded-lg px-3.5 py-3 font-mono text-[12.5px] font-medium text-[var(--ink-primary)]">
            {problem.method_signature}
          </pre>
        </div>

        {/* Predefined Record */}
        {problem.setup_code && (
          <div className="mb-5">
            <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
              Predefined Record (Auto-Imported)
            </div>
            <pre
              className="overflow-x-auto rounded-lg border px-3.5 py-3 font-mono text-[12.5px]"
              style={{
                borderColor: 'var(--accent-amber-border)',
                backgroundColor: 'var(--accent-amber-soft)',
                color: 'var(--ink-primary)',
              }}
            >
              {problem.setup_code}
            </pre>
          </div>
        )}

        {/* Hint & Study Answer Toggles Outside Editor (works for both Base & Twist) */}
        <div className="paper-well mb-6 space-y-2.5 rounded-lg p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--ink-primary)]">
              <Lightbulb className="h-3.5 w-3.5" style={{ color: 'var(--accent-amber)' }} />
              <span>{isViewingTwist ? 'Twist Study Aid' : 'Base Study Aid'}</span>
              <span className="text-[11px] text-[var(--ink-muted)]">(hint or full answer)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleToggleHint}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink-primary)] transition hover:border-[var(--border-strong)]"
              >
                {showHint ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                {showHint ? 'Hide Hint' : 'Hint'}
              </button>
              {activeAnswer && (
                <button
                  type="button"
                  onClick={handleToggleAnswer}
                  className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition"
                  style={{
                    borderColor: 'var(--accent-cobalt-border)',
                    backgroundColor: showAnswer ? 'var(--accent-cobalt-soft)' : 'var(--bg-surface)',
                    color: 'var(--accent-cobalt)',
                  }}
                >
                  <BookOpen className="h-3 w-3" />
                  {showAnswer ? 'Hide Answer' : 'Reveal Answer'}
                </button>
              )}
            </div>
          </div>

          {showHint && (
            <div
              className="rounded-md border bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs font-medium"
              style={{
                borderColor: 'var(--accent-amber-border)',
                color: 'var(--accent-amber)',
              }}
            >
              <span className="mr-1.5 text-[10px] uppercase tracking-wider opacity-75">
                Operators:
              </span>
              {activeHint}
            </div>
          )}

          {showAnswer && activeAnswer && (
            <div
              className="rounded-md border bg-[var(--bg-surface)] p-3"
              style={{ borderColor: 'var(--accent-cobalt-border)' }}
            >
              <div className="mb-1.5 flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-[0.06em]">
                <span style={{ color: 'var(--accent-cobalt)' }}>
                  {isViewingTwist ? 'Twist Reference Answer' : 'Base Reference Answer'}
                </span>
                <span className="font-normal normal-case tracking-normal text-[var(--ink-muted)]">
                  Read, close, then type from memory
                </span>
              </div>
              <pre className="overflow-x-auto rounded border border-[var(--border-hairline)] bg-[var(--bg-well)] p-2.5 font-mono text-xs text-[var(--ink-primary)]">
                {activeAnswer}
              </pre>
              {problem.complexity_note && !isViewingTwist && (
                <p className="mt-2 text-[11.5px] leading-relaxed text-[var(--ink-secondary)]">
                  <strong className="text-[var(--ink-primary)]">Complexity:</strong>{' '}
                  {problem.complexity_note}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Sample I/O Examples */}
        <div className="mb-5 space-y-2.5">
          <div className="flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
            <span>{isViewingTwist ? 'Twist Sample Cases' : 'Sample Cases'}</span>
            <span className="font-mono font-normal normal-case tracking-normal text-[var(--ink-muted)]">
              +{activeHiddenCount} hidden edge tests on Submit
            </span>
          </div>
          {activeSamples.map((t, idx) => (
            <div key={idx} className="paper-well rounded-lg p-3.5 text-xs">
              <div className="mb-2 font-semibold text-[var(--ink-primary)]">{t.name}</div>
              <div className="space-y-1.5 font-mono text-[12px]">
                <div className="flex gap-2.5">
                  <span className="w-8 shrink-0 text-[var(--ink-muted)]">IN</span>
                  <span className="break-all text-[var(--ink-secondary)]">
                    {t.inputDisplay}
                  </span>
                </div>
                <div className="flex gap-2.5">
                  <span className="w-8 shrink-0 text-[var(--ink-muted)]">OUT</span>
                  <span
                    className="break-all font-medium"
                    style={{ color: 'var(--accent-forest)' }}
                  >
                    {t.expectedDisplay}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Unlocked Reference Solutions (Base + Twist) after full 2-stage completion */}
        {revealedSolution && (
          <div
            className="mt-auto rounded-lg border border-l-[3px] p-4"
            style={{
              borderColor: 'var(--accent-forest-border)',
              borderLeftColor: 'var(--accent-forest)',
              backgroundColor: 'var(--accent-forest-soft)',
            }}
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <div
                className="flex items-center gap-1.5 text-xs font-semibold"
                style={{ color: 'var(--accent-forest)' }}
              >
                <Sparkles className="h-4 w-4" />
                Optimal Reference Solutions
              </div>
              <button
                type="button"
                onClick={() => setShowRefCode((v) => !v)}
                className="text-[11px] font-semibold underline underline-offset-2"
                style={{ color: 'var(--accent-forest)' }}
              >
                {showRefCode ? 'Collapse' : 'Expand'}
              </button>
            </div>

            {revealedSolution.nextReviewDate && (
              <div className="mb-2.5 flex items-center gap-1.5 text-xs text-[var(--ink-secondary)]">
                <CalendarClock
                  className="h-3.5 w-3.5"
                  style={{ color: 'var(--accent-forest)' }}
                />
                <span>
                  SM-2 next review:{' '}
                  <strong className="tabular-nums font-mono text-[var(--ink-primary)]">
                    {revealedSolution.nextReviewDate}
                  </strong>
                  {revealedSolution.intervalDays
                    ? ` (+${revealedSolution.intervalDays}d)`
                    : ''}
                </span>
              </div>
            )}

            {showRefCode && (
              <>
                {revealedSolution.twistCode && (
                  <div className="mb-2 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setRefTab('base')}
                      className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                        refTab === 'base'
                          ? 'bg-[var(--ink-primary)] text-[var(--bg-surface)]'
                          : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)]'
                      }`}
                    >
                      Base Solution
                    </button>
                    <button
                      type="button"
                      onClick={() => setRefTab('twist')}
                      className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                        refTab === 'twist'
                          ? 'bg-[var(--ink-primary)] text-[var(--bg-surface)]'
                          : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)]'
                      }`}
                    >
                      Twist Solution
                    </button>
                  </div>
                )}

                <pre className="mb-2.5 overflow-x-auto rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 font-mono text-xs text-[var(--ink-primary)]">
                  {refTab === 'twist' && revealedSolution.twistCode
                    ? revealedSolution.twistCode
                    : revealedSolution.baseCode}
                </pre>
                <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                  <strong className="text-[var(--ink-primary)]">Complexity:</strong>{' '}
                  {revealedSolution.complexity}
                </p>
              </>
            )}
          </div>
        )}
      </div>

      {/* Right Pane: Zero-Autocomplete Monaco Editor + Roving-Focus Console */}
      <div className="flex flex-col overflow-hidden bg-[var(--bg-surface)] lg:col-span-7">
        {/* Clean Editor Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-well)] px-3.5 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-semibold text-[var(--ink-primary)]">
              Solution.java
            </span>
            <span
              className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold"
              style={{
                borderColor: 'var(--accent-vermilion-border)',
                backgroundColor: 'var(--accent-vermilion-soft)',
                color: 'var(--accent-vermilion)',
              }}
              title="All Monaco autocomplete, IntelliSense, word suggestions, parameter hints, and Ctrl+Space are disabled."
            >
              <ShieldAlert className="h-3 w-3" />
              Zero-Autocomplete · Stream-Only
            </span>

            {activeBannedOps.length > 0 && (
              <span
                className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold"
                style={{
                  borderColor: 'var(--accent-vermilion-border)',
                  backgroundColor: 'var(--accent-vermilion-soft)',
                  color: 'var(--accent-vermilion)',
                }}
              >
                <Ban className="h-3 w-3" />
                No {activeBannedOps.join(', ')}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {onToggleFocus && (
              <button
                type="button"
                onClick={onToggleFocus}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1.5 text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                title={focusMode ? 'Exit Focus Mode' : 'Enter Focus Mode'}
              >
                {focusMode ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={handleResetCode}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
              title="Reset to starter signature"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>

            <button
              type="button"
              onClick={() =>
                handleRun({ includeCustom: consoleTab === 'custom' && customInput.trim().length > 0 })
              }
              disabled={isRunning}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--ink-primary)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-primary)] transition hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Play className="h-3.5 w-3.5" />
              <span>{stage === 'twist' ? 'Run Twist' : 'Run Code'}</span>
              <kbd className="keycap hidden xl:inline-flex">Ctrl+↵</kbd>
            </button>

            <button
              type="button"
              onClick={handleSubmit}
              disabled={isRunning}
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
              style={{
                backgroundColor:
                  stage === 'twist' && !twistPassed
                    ? 'var(--accent-amber)'
                    : 'var(--accent-forest)',
              }}
            >
              {twistPassed ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : stage === 'twist' ? (
                <Zap className="h-3.5 w-3.5" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              <span>
                {stage === 'twist' ? 'Submit Twist (Stage 2/2)' : 'Submit Base (Stage 1/2)'}
              </span>
              <kbd className="keycap hidden border-white/40 text-white xl:inline-flex">
                Ctrl+⇧+↵
              </kbd>
            </button>
          </div>
        </div>

        {/* Monaco Code Editor (58%) */}
        <div className="min-h-[260px] flex-[58]">
          <CodeEditor
            value={code}
            onChange={setCode}
            themeMode={themeMode}
            onRun={() =>
              handleRun({ includeCustom: consoleTab === 'custom' && customInput.trim().length > 0 })
            }
            onSubmit={handleSubmit}
          />
        </div>

        {/* Roving-Focus Tabbed Console (42%) */}
        <div className="min-h-[220px] flex-[42] overflow-hidden">
          <ConsolePanel
            activeTab={consoleTab}
            onTabChange={setConsoleTab}
            executionResult={executionResult}
            lastActionMode={lastActionMode}
            isRunning={isRunning}
            customInput={customInput}
            onCustomInputChange={setCustomInput}
            customExpected={customExpected}
            onCustomExpectedChange={setCustomExpected}
            customInputExample={problem.custom_input_example}
            paramTypes={problem.param_types}
            onRunCustom={() => handleRun({ includeCustom: true })}
          />
        </div>
      </div>
    </div>
  );
}
