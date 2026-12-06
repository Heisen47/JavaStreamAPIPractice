import React from 'react';
import { BarChart3, BookOpen, Flame, Moon, Sun, Terminal } from 'lucide-react';

export default function Header({
  activeView,
  onChangeView,
  streak,
  health,
  themeMode,
  onToggleTheme,
}) {
  const navItems = [
    { id: 'daily', label: 'Daily 5', icon: Terminal },
    { id: 'bank', label: 'Problem Bank', icon: BookOpen },
    { id: 'dashboard', label: 'Progress', icon: BarChart3 },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-13 max-w-[1600px] items-center justify-between px-4">
        <div className="flex items-center gap-6">
          {/* Clean Brand Mark — Zero Auth Chrome */}
          <button
            type="button"
            onClick={() => onChangeView('daily')}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--ink-primary)] text-[var(--bg-surface)]">
              <Terminal className="h-3.5 w-3.5" />
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-[14px] font-bold tracking-[-0.02em] text-[var(--ink-primary)]">
                StreamDrill
              </span>
              <span className="hidden text-xs text-[var(--ink-muted)] sm:inline">
                Java Stream API Practice
              </span>
            </div>
          </button>

          {/* Flat Editorial Nav */}
          <nav aria-label="Primary" className="flex items-center gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangeView(item.id)}
                  className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    isActive
                      ? 'bg-[var(--bg-well)] text-[var(--ink-primary)] ring-1 ring-[var(--border-hairline)]'
                      : 'text-[var(--ink-muted)] hover:bg-[var(--bg-well)]/60 hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Quiet Telemetry + Paper/Ink Toggle */}
        <div className="flex items-center gap-2.5">
          <div
            className="tabular-nums flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold"
            style={{
              borderColor: 'var(--accent-amber-border)',
              backgroundColor: 'var(--accent-amber-soft)',
              color: 'var(--accent-amber)',
            }}
            title="Consecutive daily practice streak"
          >
            <Flame className="h-3.5 w-3.5" />
            <span>
              {streak}d
            </span>
          </div>

          <div
            className="hidden items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-well)] px-2.5 py-1 font-mono text-[11px] text-[var(--ink-secondary)] sm:flex"
            title={
              health?.ok
                ? `Local JDK active: ${health.jdkVersion}`
                : health?.error || 'JDK offline'
            }
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{
                backgroundColor: health?.ok ? 'var(--accent-forest)' : 'var(--accent-vermilion)',
              }}
            />
            <span>{health?.ok ? health.jdkVersion : 'JDK Offline'}</span>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-well)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
            title={themeMode === 'dark' ? 'Switch to Warm Paper light mode' : 'Switch to Obsidian Ink dark mode'}
          >
            {themeMode === 'dark' ? (
              <>
                <Sun className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Paper</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Ink</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
