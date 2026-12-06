import React, { useId, useRef } from 'react';

/**
 * Accessible underline-style tab bar with roving tabindex and ArrowLeft/ArrowRight
 * keyboard navigation (adapted from 21st.dev haassiib/tabs-roving-focus).
 */
export default function RovingTabs({
  tabs,
  value,
  onChange,
  ariaLabel = 'Tabs',
  rightSlot,
  children,
}) {
  const base = useId();
  const refs = useRef({});

  function handleKeyDown(e) {
    const usable = tabs.filter((t) => !t.disabled);
    const idx = usable.findIndex((t) => t.id === value);
    if (idx === -1) return;

    let nextIdx = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % usable.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + usable.length) % usable.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = usable.length - 1;

    if (nextIdx === null) return;
    e.preventDefault();
    const next = usable[nextIdx];
    onChange(next.id);
    refs.current[next.id]?.focus();
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-well)] px-3">
        <div
          role="tablist"
          aria-label={ariaLabel}
          onKeyDown={handleKeyDown}
          className="flex items-center gap-1"
        >
          {tabs.map((tab) => {
            const selected = tab.id === value;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  refs.current[tab.id] = el;
                }}
                type="button"
                role="tab"
                id={`${base}-tab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`${base}-panel-${tab.id}`}
                tabIndex={selected ? 0 : -1}
                disabled={tab.disabled}
                onClick={() => onChange(tab.id)}
                className={`-mb-px flex items-center gap-2 border-b-2 px-3 py-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-cobalt)] disabled:opacity-40 ${
                  selected
                    ? 'border-[var(--ink-primary)] text-[var(--ink-primary)]'
                    : 'border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                <span>{tab.label}</span>
                {tab.badge != null && (
                  <span
                    className="tabular-nums rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                    style={{
                      backgroundColor:
                        tab.badgeTone === 'forest'
                          ? 'var(--accent-forest-soft)'
                          : tab.badgeTone === 'vermilion'
                            ? 'var(--accent-vermilion-soft)'
                            : 'var(--bg-hover)',
                      color:
                        tab.badgeTone === 'forest'
                          ? 'var(--accent-forest)'
                          : tab.badgeTone === 'vermilion'
                            ? 'var(--accent-vermilion)'
                            : 'var(--ink-secondary)',
                    }}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {rightSlot}
      </div>

      <div
        role="tabpanel"
        id={`${base}-panel-${value}`}
        aria-labelledby={`${base}-tab-${value}`}
        className="min-h-0 flex-1 overflow-y-auto bg-[var(--bg-surface)] p-3.5"
      >
        {children(value)}
      </div>
    </div>
  );
}
