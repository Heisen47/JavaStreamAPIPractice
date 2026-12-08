import React, { useCallback, useEffect, useState } from 'react';
import { fetchDailyDrills, fetchHealth } from './api/client.js';
import DailyDrillView from './components/DailyDrillView.jsx';
import Header from './components/Header.jsx';
import MasteryDashboard from './components/MasteryDashboard.jsx';
import ProblemBankView from './components/ProblemBankView.jsx';

export default function App() {
  const [activeView, setActiveView] = useState('daily');
  const [health, setHealth] = useState(null);
  const [dailyData, setDailyData] = useState(null);
  const [dailyLoading, setDailyLoading] = useState(true);
  const [dailyError, setDailyError] = useState(null);
  const [bankTargetId, setBankTargetId] = useState(null);

  const [themeMode, setThemeMode] = useState(() => {
    try {
      return localStorage.getItem('streamdrill_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (themeMode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('streamdrill_theme', themeMode);
    } catch {
      // ignore
    }
  }, [themeMode]);

  const loadDaily = useCallback(async () => {
    setDailyLoading(true);
    try {
      const data = await fetchDailyDrills();
      setDailyData(data);
      setDailyError(null);
    } catch (err) {
      setDailyError(err.message || 'Could not reach backend API (/api/drills/daily).');
    } finally {
      setDailyLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHealth().then(setHealth).catch(() => setHealth({ ok: false }));
    loadDaily();
  }, [loadDaily]);

  function handleProblemSolved(problemId, submitResult) {
    setDailyData((prev) => {
      if (!prev) return prev;
      const nextSolvedIds = prev.solvedTodayIds.includes(problemId)
        ? prev.solvedTodayIds
        : [...prev.solvedTodayIds, problemId];

      const nextDrills = prev.drills.map((d) =>
        d.id === problemId
          ? {
              ...d,
              mastery_status: submitResult.mastery_status || d.mastery_status,
              progress: submitResult.progress || d.progress,
              reference_solution: submitResult.reference_solution || d.reference_solution,
              complexity_note: submitResult.complexity_note || d.complexity_note,
              twist: d.twist
                ? {
                    ...d.twist,
                    reference_solution:
                      submitResult.twist_reference_solution || d.twist.reference_solution,
                  }
                : null,
            }
          : d
      );

      return {
        ...prev,
        streak: typeof submitResult.streak === 'number' ? submitResult.streak : prev.streak,
        solvedTodayIds: nextSolvedIds,
        drills: nextDrills,
      };
    });
  }

  function handlePracticeFromDashboard(problemId) {
    setBankTargetId(problemId);
    setActiveView('bank');
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      <Header
        activeView={activeView}
        onChangeView={setActiveView}
        streak={dailyData?.streak ?? 0}
        health={health}
        themeMode={themeMode}
        onToggleTheme={() => setThemeMode((t) => (t === 'dark' ? 'light' : 'dark'))}
      />

      <main className="mx-auto max-w-[1600px] px-4 py-4">
        {activeView === 'daily' && (
          <DailyDrillView
            dailyData={dailyData}
            loading={dailyLoading}
            error={dailyError}
            onRefresh={loadDaily}
            onProblemSolved={handleProblemSolved}
            themeMode={themeMode}
          />
        )}

        {activeView === 'bank' && (
          <ProblemBankView
            initialProblemId={bankTargetId}
            onClearInitial={() => setBankTargetId(null)}
            onProblemSolved={handleProblemSolved}
            themeMode={themeMode}
          />
        )}

        {activeView === 'dashboard' && (
          <MasteryDashboard onPracticeProblem={handlePracticeFromDashboard} />
        )}
      </main>
    </div>
  );
}
