import { startTransition, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { DataPipelinePage } from './pages/DataPipelinePage';
import { LogPage } from './pages/log/LogPage';
import { MethodologyPage } from './pages/MethodologyPage';
import { OverviewPage } from './pages/OverviewPage';
import { ProgramBuilderPage } from './pages/ProgramBuilderPage';
import { RuleEnginePage } from './pages/RuleEnginePage';
import { TaxonomyPage } from './pages/TaxonomyPage';

export type ThemePreset =
  | 'premium_dark_tech'
  | 'cyber_dashboard'
  | 'clean_athletic_analytics';

export type TimeRange = '7d' | '28d' | '12w' | 'block' | 'macro';

function App() {
  const [themePreset, setThemePreset] =
    useState<ThemePreset>('cyber_dashboard');
  const [timeRange, setTimeRange] = useState<TimeRange>('28d');
  const [focusLift, setFocusLift] = useState('all');

  return (
    <BrowserRouter>
      <Routes>
        {/* Запис тренування — окремий легкий мобільний екран без аналітичної оболонки */}
        <Route path="/log" element={<LogPage />} />
        <Route
          path="*"
          element={
      <AppShell
        focusLift={focusLift}
        onFocusLiftChange={(nextLift) => {
          startTransition(() => setFocusLift(nextLift));
        }}
        onThemeChange={(nextTheme) => {
          startTransition(() => setThemePreset(nextTheme));
        }}
        onTimeRangeChange={(nextRange) => {
          startTransition(() => setTimeRange(nextRange));
        }}
        themePreset={themePreset}
        timeRange={timeRange}
      >
        <Routes>
          <Route
            path="/overview"
            element={<OverviewPage focusLift={focusLift} timeRange={timeRange} />}
          />
          <Route
            path="/program-builder"
            element={<ProgramBuilderPage focusLift={focusLift} />}
          />
          <Route path="/rule-engine" element={<RuleEnginePage />} />
          <Route path="/taxonomy" element={<TaxonomyPage />} />
          <Route path="/pipeline" element={<DataPipelinePage />} />
          <Route path="/methodology" element={<MethodologyPage />} />
          <Route path="*" element={<Navigate to="/overview" replace />} />
        </Routes>
      </AppShell>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
