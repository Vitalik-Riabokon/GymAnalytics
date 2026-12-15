import { startTransition, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import type { ThemePreset, TimeRange } from '../../App';
import { liftOptions } from '../../domain/mockData';
import { Badge } from '../ui/Badge';
import { VantaBackdrop } from './VantaBackdrop';

interface AppShellProps {
  children: ReactNode;
  themePreset: ThemePreset;
  timeRange: TimeRange;
  focusLift: string;
  onThemeChange: (theme: ThemePreset) => void;
  onTimeRangeChange: (range: TimeRange) => void;
  onFocusLiftChange: (lift: string) => void;
}

interface NavPage {
  to: string;
  label: string;
  icon: ReactNode;
}

interface NavGroup {
  id: string;
  label: string;
  pages: NavPage[];
}

const navGroups: NavGroup[] = [
  {
    id: 'training',
    label: 'Тренування',
    pages: [
      {
        to: '/log',
        label: 'Записати',
        icon: (
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" width="16" height="16">
            <path d="M2 10h2M16 10h2M5 6v8M15 6v8M7.5 8v4M12.5 8v4M7.5 10h5" strokeLinecap="round" />
          </svg>
        ),
      },
    ],
  },
  {
    id: 'analytics',
    label: 'Аналітика',
    pages: [
      {
        to: '/overview',
        label: 'Огляд',
        icon: (
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" width="16" height="16">
            <rect x="2" y="2" width="7" height="7" rx="1.5" />
            <rect x="11" y="2" width="7" height="7" rx="1.5" />
            <rect x="2" y="11" width="7" height="7" rx="1.5" />
            <rect x="11" y="11" width="7" height="7" rx="1.5" />
          </svg>
        ),
      },
    ],
  },
  {
    id: 'planning',
    label: 'Планування',
    pages: [
      {
        to: '/program-builder',
        label: 'Білдер',
        icon: (
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" width="16" height="16">
            <path d="M10 2L18 6.5L10 11L2 6.5L10 2z" strokeLinejoin="round" />
            <path d="M2 10.5l8 4.5 8-4.5" strokeLinecap="round" />
            <path d="M2 14.5l8 4.5 8-4.5" strokeLinecap="round" />
          </svg>
        ),
      },
      {
        to: '/rule-engine',
        label: 'Правила',
        icon: (
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" width="16" height="16">
            <path d="M11.5 2L4 11h6.5l-2 7 7.5-10H9.5L11.5 2z" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ),
      },
    ],
  },
  {
    id: 'data',
    label: 'Дані',
    pages: [
      {
        to: '/taxonomy',
        label: 'Таксономія',
        icon: (
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" width="16" height="16">
            <circle cx="10" cy="3.5" r="1.5" />
            <circle cx="4" cy="16.5" r="1.5" />
            <circle cx="10" cy="16.5" r="1.5" />
            <circle cx="16" cy="16.5" r="1.5" />
            <path d="M10 5v5.5M10 10.5H4M10 10.5h6M4 15v0M10 15v0M16 15v0" strokeLinecap="round" />
          </svg>
        ),
      },
      {
        to: '/pipeline',
        label: 'Пайплайн',
        icon: (
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" width="16" height="16">
            <path d="M2 10h3l3-6 4 12 3-6h3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ),
      },
    ],
  },
  {
    id: 'reference',
    label: 'Довідка',
    pages: [
      {
        to: '/methodology',
        label: 'Методологія',
        icon: (
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" width="16" height="16">
            <path d="M10 4.5C8.2 3.3 5.6 3 3 3.3v12.2c2.6-.3 5.2 0 7 1.2 1.8-1.2 4.4-1.5 7-1.2V3.3c-2.6-.3-5.2 0-7 1.2z" strokeLinejoin="round" />
            <path d="M10 4.5v12.2" strokeLinecap="round" />
          </svg>
        ),
      },
    ],
  },
];

const allPages: NavPage[] = navGroups.flatMap((g) => g.pages);

const themes: { id: ThemePreset; label: string }[] = [
  { id: 'premium_dark_tech', label: 'Premium Dark Tech' },
  { id: 'cyber_dashboard', label: 'Cyber Dashboard' },
  { id: 'clean_athletic_analytics', label: 'Clean Athletic Analytics' },
];

const timeRanges: TimeRange[] = ['7d', '28d', '12w', 'block', 'macro'];

const liftLabels: Record<string, string> = {
  all: 'Усі основні ліфти',
  bench_press: 'Жим лежачи',
  back_squat: 'Присідання',
  deadlift: 'Станова тяга',
  weighted_pull_up: 'Підтягування з вагою',
};

const SIDEBAR_KEY = 'pa.sidebarCollapsed';
const BG_KEY = 'pa.bgEnabled';

declare global {
  interface Window {
    __enableVantaBg?: () => void;
    __disableVantaBg?: () => void;
    __isVantaBgEnabled?: () => boolean;
  }
}

function readBool(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    if (v === null) return fallback;
    return v === 'true';
  } catch {
    return fallback;
  }
}

export function AppShell({
  children,
  themePreset,
  timeRange,
  focusLift,
  onThemeChange,
  onTimeRangeChange,
  onFocusLiftChange,
}: AppShellProps) {
  const workspaceRef = useRef<HTMLElement | null>(null);
  const location = useLocation();
  const currentPage = allPages.find((item) => item.to === location.pathname)?.label ?? 'Огляд';

  const [collapsed, setCollapsed] = useState<boolean>(() => readBool(SIDEBAR_KEY, false));
  const [bgEnabled, setBgEnabled] = useState<boolean>(() => readBool(BG_KEY, false));

  useEffect(() => {
    try { localStorage.setItem(SIDEBAR_KEY, String(collapsed)); } catch { /* noop */ }
  }, [collapsed]);

  function toggleBg() {
    const next = !bgEnabled;
    setBgEnabled(next);
    if (next) window.__enableVantaBg?.();
    else window.__disableVantaBg?.();
  }

  function updateWorkspaceGlow(event: PointerEvent<HTMLElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - bounds.left) / bounds.width) * 100;
    const y = ((event.clientY - bounds.top) / bounds.height) * 100;
    event.currentTarget.style.setProperty('--spotlight-x', `${x}%`);
    event.currentTarget.style.setProperty('--spotlight-y', `${y}%`);
  }

  function resetWorkspaceGlow() {
    workspaceRef.current?.style.setProperty('--spotlight-x', '72%');
    workspaceRef.current?.style.setProperty('--spotlight-y', '10%');
  }

  return (
    <div
      className={`app-shell${collapsed ? ' app-shell--sidebar-collapsed' : ''}`}
      data-theme={themePreset}
    >
      <VantaBackdrop />
      <div className="app-shell__glow app-shell__glow--one" />
      <div className="app-shell__glow app-shell__glow--two" />
      <aside className="sidebar" data-collapsed={collapsed ? 'true' : 'false'}>
        <button
          type="button"
          className="sidebar__collapse-btn"
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? 'Розгорнути бічну панель' : 'Згорнути бічну панель'}
          title={collapsed ? 'Розгорнути' : 'Згорнути'}
        >
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" width="14" height="14">
            {collapsed ? (
              <path d="M5 3l5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
            ) : (
              <path d="M11 3L6 8l5 5" strokeLinecap="round" strokeLinejoin="round" />
            )}
          </svg>
        </button>

        <div className="sidebar__top">
          <div className="brand-block">
            <div className="brand-block__logo">
              <svg className="brand-block__logo-svg" viewBox="0 0 40 40" fill="none" width="38" height="38">
                <rect x="1" y="1" width="38" height="38" rx="10" stroke="#0e9e9e" strokeWidth="1.2" strokeOpacity="0.55" />
                <path d="M10 31L17 11L24 31" stroke="#0e9e9e" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M13 25h8" stroke="#8aaa30" strokeWidth="2.2" strokeLinecap="round" />
                <circle cx="30" cy="14" r="3.5" stroke="#0e9e9e" strokeWidth="1.4" strokeOpacity="0.6" />
                <path d="M28.5 14l1.2 1.2 2-2" stroke="#8aaa30" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {!collapsed && <p className="brand-block__eyebrow">GymAnalytics</p>}
            </div>
            {!collapsed && (
              <>
                <h1 className="brand-block__title">Аналітика силового тренінгу</h1>
                <p className="brand-block__copy">Fastify API · PostgreSQL · React Query</p>
              </>
            )}
          </div>
        </div>

        <nav className="sidebar__nav" aria-label="Навігація">
          {navGroups.map((group) => (
            <div key={group.id} className="sidebar__group">
              {!collapsed && <p className="sidebar__group-label">{group.label}</p>}
              {group.pages.map((page) => (
                <NavLink
                  key={page.to}
                  className={({ isActive }) =>
                    isActive ? 'sidebar__link sidebar__link--active' : 'sidebar__link'
                  }
                  to={page.to}
                  title={collapsed ? page.label : undefined}
                >
                  <span className="sidebar__link-icon">{page.icon}</span>
                  {!collapsed && <span className="sidebar__link-label">{page.label}</span>}
                  {!collapsed && <span className="sidebar__link-dot" />}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar__footer">
          <button
            type="button"
            className={`sidebar__bg-toggle${bgEnabled ? ' is-on' : ''}`}
            onClick={toggleBg}
            title={bgEnabled ? 'Вимкнути анімований фон' : 'Увімкнути анімований фон'}
          >
            <span className="sidebar__bg-toggle-dot" />
            {!collapsed && (
              <span className="sidebar__bg-toggle-label">
                Фон: {bgEnabled ? 'увімкнено' : 'вимкнено'}
              </span>
            )}
          </button>

          {!collapsed && (
            <>
              <div className="sidebar__footer-status">
                <span className="sidebar__footer-dot" />
                <span>API · live</span>
                <Badge tone="positive">v0.2</Badge>
              </div>
              <p>Fastify · PostgreSQL · seed taxonomy</p>
            </>
          )}
        </div>
      </aside>

      <main
        className="workspace"
        ref={workspaceRef}
        onPointerMove={updateWorkspaceGlow}
        onPointerLeave={resetWorkspaceGlow}
      >
        <div className="workspace__spotlight" aria-hidden="true" />
        <header className="workspace__header">
          <div>
            <p className="workspace__eyebrow">Аналітична система</p>
            <h2 className="workspace__title">{currentPage}</h2>
            <div className="workspace__statusbar">
              <span className="workspace__status-chip">API online</span>
              <span className="workspace__status-chip">PostgreSQL</span>
              <span className="workspace__status-chip">athlete_demo</span>
            </div>
          </div>

          <div className="toolbar">
            <div className="segmented-control">
              {timeRanges.map((range) => (
                <button
                  key={range}
                  className={range === timeRange ? 'segmented-control__item is-active' : 'segmented-control__item'}
                  onClick={() => {
                    startTransition(() => onTimeRangeChange(range));
                  }}
                  type="button"
                >
                  {range}
                </button>
              ))}
            </div>

            <select
              className="surface-select"
              value={focusLift}
              onChange={(event) => onFocusLiftChange(event.target.value)}
            >
              {liftOptions.map((option) => (
                <option key={option} value={option}>
                  {liftLabels[option] ?? option.replaceAll('_', ' ')}
                </option>
              ))}
            </select>

            <select
              className="surface-select"
              value={themePreset}
              onChange={(event) => onThemeChange(event.target.value as ThemePreset)}
            >
              {themes.map((theme) => (
                <option key={theme.id} value={theme.id}>
                  {theme.label}
                </option>
              ))}
            </select>
          </div>
        </header>

        <div className="workspace__content">{children}</div>
      </main>
    </div>
  );
}
