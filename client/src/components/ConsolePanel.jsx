import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Play,
  RotateCcw,
  Terminal,
  XCircle,
} from 'lucide-react';
import RovingTabs from './ui/RovingTabs.jsx';

/**
 * Highlight the diverging suffix of `actual` compared to `expected` for fast visual diffing.
 */
function renderDiffActual(actual, expected, passed) {
  if (passed || !expected || expected === 'N/A (Custom Run)') {
    return <span>{actual}</span>;
  }
  let prefixLen = 0;
  const maxLen = Math.min(actual.length, expected.length);
  while (prefixLen < maxLen && actual[prefixLen] === expected[prefixLen]) {
    prefixLen++;
  }
  const same = actual.slice(0, prefixLen);
  const diff = actual.slice(prefixLen);

  return (
    <>
      {same && <span className="text-[var(--ink-secondary)]">{same}</span>}
      {diff ? (
        <span
          className="rounded px-0.5 font-semibold underline decoration-wavy underline-offset-2"
          style={{
            backgroundColor: 'var(--accent-vermilion-soft)',
            color: 'var(--accent-vermilion)',
            textDecorationColor: 'var(--accent-vermilion)',
          }}
        >
          {diff}
        </span>
      ) : (
        <span
          className="ml-1 rounded px-1 text-[10px] font-semibold"
          style={{
            backgroundColor: 'var(--accent-vermilion-soft)',
            color: 'var(--accent-vermilion)',
          }}
        >
          (truncated)
        </span>
      )}
    </>
  );
}

export default function ConsolePanel({
  activeTab,
  onTabChange,
  executionResult,
  lastActionMode,
  isRunning,
  customInput,
  onCustomInputChange,
  customExpected,
  onCustomExpectedChange,
  customInputExample,
  paramTypes,
  onRunCustom,
}) {
  const compilerErrors = executionResult?.compilerErrors || [];
  const runtimeError = executionResult?.runtimeError || null;
  const results = executionResult?.results || [];
  const errorCount = compilerErrors.length + (runtimeError ? 1 : 0);
  const passedCount = results.filter((r) => r.passed).length;

  const tabs = [
    {
      id: 'results',
      label: 'Test Results',
      badge: results.length > 0 ? `${passedCount}/${results.length}` : null,
      badgeTone:
        results.length > 0
          ? passedCount === results.length
            ? 'forest'
            : 'vermilion'
          : null,
    },
    {
      id: 'errors',
      label: 'Compiler / Runtime Errors',
      badge: errorCount > 0 ? String(errorCount) : null,
      badgeTone: errorCount > 0 ? 'vermilion' : null,
    },
    {
      id: 'custom',
      label: 'Custom Input',
      badge: null,
      badgeTone: null,
    },
  ];

  const rightSlot = executionResult ? (
    <div className="tabular-nums flex items-center gap-2.5 text-[11px] text-[var(--ink-muted)]">
      {lastActionMode && (
        <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[var(--ink-secondary)]">
          {lastActionMode === 'submit' ? 'Submit · All' : 'Run · Sample'}
        </span>
      )}
      <span className="flex items-center gap-1 font-mono text-[var(--ink-secondary)]">
        <Clock className="h-3 w-3 text-[var(--ink-muted)]" />
        {executionResult.executionTimeMs}ms
      </span>
    </div>
  ) : null;

  return (
    <div className="h-full border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]">
      <RovingTabs
        tabs={tabs}
        value={activeTab}
        onChange={onTabChange}
        ariaLabel="Compiler output console"
        rightSlot={rightSlot}
      >
        {(currentTab) => {
          if (isRunning) {
            return (
              <div className="flex h-full items-center justify-center gap-2.5 font-mono text-xs text-[var(--ink-secondary)]">
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[var(--ink-primary)] border-t-transparent" />
                Compiling via javac &amp; executing isolated JVM (-Xmx128m)...
              </div>
            );
          }

          if (currentTab === 'results') {
            if (!executionResult) {
              return (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <div className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-well)] text-[var(--ink-muted)]">
                    <Terminal className="h-4 w-4" />
                  </div>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Press <kbd className="keycap mx-0.5 text-[var(--ink-primary)]">Ctrl+↵</kbd> to test samples or{' '}
                    <kbd className="keycap mx-0.5 text-[var(--ink-primary)]">Ctrl+⇧+↵</kbd> to submit against hidden edge cases.
                  </p>
                </div>
              );
            }

            if (!executionResult.compiled) {
              return (
                <div
                  className="rounded-lg border border-l-[3px] p-3.5 text-xs"
                  style={{
                    borderColor: 'var(--accent-vermilion-border)',
                    borderLeftColor: 'var(--accent-vermilion)',
                    backgroundColor: 'var(--accent-vermilion-soft)',
                  }}
                >
                  <div
                    className="mb-1 flex items-center gap-1.5 font-semibold"
                    style={{ color: 'var(--accent-vermilion)' }}
                  >
                    <AlertTriangle className="h-4 w-4" />
                    Compilation / Stream-Only Gate Blocked Execution
                  </div>
                  <p className="text-[var(--ink-secondary)]">
                    Open <strong className="text-[var(--ink-primary)]">Compiler / Runtime Errors</strong> for line-numbered diagnostics.
                  </p>
                </div>
              );
            }

            if (results.length === 0) {
              return (
                <div
                  className="rounded-lg border p-3 text-xs"
                  style={{
                    borderColor: 'var(--accent-vermilion-border)',
                    backgroundColor: 'var(--accent-vermilion-soft)',
                    color: 'var(--accent-vermilion)',
                  }}
                >
                  {runtimeError || 'No test results returned.'}
                </div>
              );
            }

            return (
              <div className="space-y-3">
                <div
                  className="flex items-center justify-between rounded-lg border px-3.5 py-2 text-xs font-semibold"
                  style={{
                    borderColor: executionResult.allPassed
                      ? 'var(--accent-forest-border)'
                      : 'var(--accent-vermilion-border)',
                    backgroundColor: executionResult.allPassed
                      ? 'var(--accent-forest-soft)'
                      : 'var(--accent-vermilion-soft)',
                    color: executionResult.allPassed
                      ? 'var(--accent-forest)'
                      : 'var(--accent-vermilion)',
                  }}
                >
                  <div className="flex items-center gap-2">
                    {executionResult.allPassed ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <XCircle className="h-4 w-4" />
                    )}
                    <span>
                      {executionResult.allPassed
                        ? `All ${results.length} test cases matched exact output.`
                        : `${passedCount} of ${results.length} passed — inspect highlighted diffs below.`}
                    </span>
                  </div>
                  <span className="tabular-nums font-mono text-[11px]">
                    {executionResult.executionTimeMs}ms
                  </span>
                </div>

                <div className="space-y-2.5">
                  {results.map((r, i) => {
                    const isCustomNoExpected = r.expectedOutput === 'N/A (Custom Run)';
                    return (
                      <div
                        key={`${r.testCaseName}-${i}`}
                        className="rounded-lg border border-l-[3px] bg-[var(--bg-surface)] p-3"
                        style={{
                          borderColor: r.passed
                            ? 'var(--border-hairline)'
                            : 'var(--accent-vermilion-border)',
                          borderLeftColor: r.passed
                            ? 'var(--accent-forest)'
                            : 'var(--accent-vermilion)',
                        }}
                      >
                        <div className="mb-2.5 flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[var(--ink-primary)]">
                            {r.testCaseName}
                          </span>
                          <span
                            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider"
                            style={{
                              backgroundColor: r.passed
                                ? 'var(--accent-forest-soft)'
                                : 'var(--accent-vermilion-soft)',
                              color: r.passed
                                ? 'var(--accent-forest)'
                                : 'var(--accent-vermilion)',
                            }}
                          >
                            {r.passed ? (
                              <>
                                <CheckCircle2 className="h-3 w-3" />
                                {isCustomNoExpected ? 'Executed' : 'Match'}
                              </>
                            ) : (
                              <>
                                <XCircle className="h-3 w-3" />
                                Mismatch
                              </>
                            )}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                          <div className="paper-well rounded-md p-2.5">
                            <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                              Input
                            </div>
                            <pre className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-xs text-[var(--ink-secondary)]">
                              {r.inputDisplay}
                            </pre>
                          </div>

                          <div
                            className="rounded-md border p-2.5"
                            style={{
                              borderColor: r.passed
                                ? 'var(--accent-forest-border)'
                                : 'var(--accent-vermilion-border)',
                              backgroundColor: r.passed
                                ? 'var(--accent-forest-soft)'
                                : 'var(--accent-vermilion-soft)',
                            }}
                          >
                            <div
                              className="mb-1 text-[10px] font-semibold uppercase tracking-[0.08em]"
                              style={{
                                color: r.passed
                                  ? 'var(--accent-forest)'
                                  : 'var(--accent-vermilion)',
                              }}
                            >
                              Your Output (Actual)
                            </div>
                            <pre
                              className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-xs"
                              style={{
                                color: r.passed
                                  ? 'var(--accent-forest)'
                                  : 'var(--ink-primary)',
                              }}
                            >
                              {renderDiffActual(r.actualOutput, r.expectedOutput, r.passed)}
                            </pre>
                          </div>

                          <div className="paper-well rounded-md p-2.5">
                            <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                              Expected Output
                            </div>
                            <pre className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-xs font-medium text-[var(--ink-primary)]">
                              {r.expectedOutput}
                            </pre>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          }

          if (currentTab === 'errors') {
            if (errorCount === 0) {
              return (
                <div className="flex flex-col items-center justify-center py-8 text-center text-[var(--ink-muted)]">
                  <CheckCircle2
                    className="mb-2 h-6 w-6 opacity-60"
                    style={{ color: 'var(--accent-forest)' }}
                  />
                  <p className="text-xs">Clean build — zero compiler or runtime errors.</p>
                </div>
              );
            }

            return (
              <div className="space-y-3">
                {compilerErrors.length > 0 && (
                  <div
                    className="rounded-lg border border-l-[3px] p-3.5"
                    style={{
                      borderColor: 'var(--accent-vermilion-border)',
                      borderLeftColor: 'var(--accent-vermilion)',
                      backgroundColor: 'var(--accent-vermilion-soft)',
                    }}
                  >
                    <div
                      className="mb-2 flex items-center gap-1.5 text-xs font-semibold"
                      style={{ color: 'var(--accent-vermilion)' }}
                    >
                      <AlertTriangle className="h-4 w-4" />
                      {compilerErrors[0].includes('Stream-Only Gate')
                        ? 'Stream-Only Gate Violation'
                        : compilerErrors[0].includes('Interview Twist Constraint')
                          ? 'Interview Twist Banned-Operator Violation'
                          : 'javac Compilation Diagnostics'}
                    </div>
                    <pre className="overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-[var(--ink-primary)]">
                      {compilerErrors.join('\n')}
                    </pre>
                  </div>
                )}

                {runtimeError && (
                  <div
                    className="rounded-lg border border-l-[3px] p-3.5"
                    style={{
                      borderColor: 'var(--accent-amber-border)',
                      borderLeftColor: 'var(--accent-amber)',
                      backgroundColor: 'var(--accent-amber-soft)',
                    }}
                  >
                    <div
                      className="mb-2 flex items-center gap-1.5 text-xs font-semibold"
                      style={{ color: 'var(--accent-amber)' }}
                    >
                      <AlertTriangle className="h-4 w-4" />
                      Runtime Exception / Timeout
                    </div>
                    <pre className="overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-relaxed text-[var(--ink-primary)]">
                      {runtimeError}
                    </pre>
                  </div>
                )}
              </div>
            );
          }

          // Custom Input Tab
          return (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-[var(--ink-secondary)]">
                  Signature Params:{' '}
                  <code className="rounded border border-[var(--border-hairline)] bg-[var(--bg-well)] px-1.5 py-0.5 text-[var(--ink-primary)]">
                    ({(paramTypes || []).join(', ')})
                  </code>
                  {(paramTypes || []).length > 1 && (
                    <span className="ml-2 text-[11px] text-[var(--ink-muted)]">
                      Pass a JSON array of {paramTypes.length} arguments.
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onCustomInputChange(customInputExample || '');
                    onCustomExpectedChange('');
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                >
                  <RotateCcw className="h-3 w-3" />
                  Load Example
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div className="md:col-span-2">
                  <label className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                    Custom Input (JSON)
                  </label>
                  <textarea
                    rows={3}
                    value={customInput}
                    onChange={(e) => onCustomInputChange(e.target.value)}
                    placeholder={customInputExample || 'Enter JSON input...'}
                    className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)] p-2.5 font-mono text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] focus:border-[var(--accent-cobalt)] focus:ring-2 focus:ring-[var(--accent-cobalt)]/20 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                    Expected Output (Optional)
                  </label>
                  <textarea
                    rows={3}
                    value={customExpected}
                    onChange={(e) => onCustomExpectedChange(e.target.value)}
                    placeholder="Optional exact match, e.g. [1, 2]"
                    className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)] p-2.5 font-mono text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-subtle)] focus:border-[var(--accent-cobalt)] focus:ring-2 focus:ring-[var(--accent-cobalt)]/20 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onRunCustom}
                  disabled={isRunning || !customInput.trim()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[var(--ink-primary)] bg-[var(--ink-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--bg-surface)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Play className="h-3.5 w-3.5" />
                  Run Sample + Custom Input
                </button>
              </div>
            </div>
          );
        }}
      </RovingTabs>
    </div>
  );
}
