import { useId } from 'react';

export interface ChartInsightPayload {
  title: string;
  value: string;
  detail?: string;
  tone?: 'teal' | 'blue' | 'violet' | 'olive';
}

function buildLinePath(values: number[], width: number, height: number, min: number, max: number) {
  return values
    .map((value, index) => {
      const x = 24 + (index / Math.max(values.length - 1, 1)) * (width - 48);
      const y = height - ((value - min) / Math.max(max - min, 1)) * (height - 56) - 18;
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

function buildAreaPath(path: string, width: number, height: number) {
  return `${path} L ${width - 24} ${height - 18} L 24 ${height - 18} Z`;
}

interface LineChartProps {
  labels: string[];
  series: { key: string; values: number[] }[];
  format?: (value: number) => string;
  highlightSeriesKey?: string | null;
  onInsight?: (payload: ChartInsightPayload) => void;
  onInsightClear?: () => void;
}

const gradients = [
  { stroke: 'url(#grad-a)', fill: 'url(#fill-a)', swatch: 'linear-gradient(135deg, #1bd4cf, #79a7ff)' },
  { stroke: 'url(#grad-b)', fill: 'url(#fill-b)', swatch: 'linear-gradient(135deg, #85a4ff, #a575ff)' },
  { stroke: 'url(#grad-c)', fill: 'url(#fill-c)', swatch: 'linear-gradient(135deg, #17c0be, #4e5035)' },
  { stroke: 'url(#grad-d)', fill: 'url(#fill-d)', swatch: 'linear-gradient(135deg, #81f0df, #6f82ff)' },
];

export function LineChart({
  labels,
  series,
  format,
  highlightSeriesKey,
  onInsight,
  onInsightClear,
}: LineChartProps) {
  const gradientScope = useId().replace(/:/g, '');
  const width = 640;
  const height = 260;
  const values = series.flatMap((item) => item.values);
  const min = Math.min(...values);
  const max = Math.max(...values);

  return (
    <div className={highlightSeriesKey ? 'chart chart--line chart--focused' : 'chart chart--line'} onMouseLeave={onInsightClear}>
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
        <defs>
          <linearGradient id={`${gradientScope}-grad-a`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#16c7c4" />
            <stop offset="100%" stopColor="#7ba6ff" />
          </linearGradient>
          <linearGradient id={`${gradientScope}-grad-b`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#6f82ff" />
            <stop offset="100%" stopColor="#b07cff" />
          </linearGradient>
          <linearGradient id={`${gradientScope}-grad-c`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#1fd8cd" />
            <stop offset="100%" stopColor="#585032" />
          </linearGradient>
          <linearGradient id={`${gradientScope}-grad-d`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#8ff2e0" />
            <stop offset="100%" stopColor="#70a8ff" />
          </linearGradient>
          <linearGradient id={`${gradientScope}-fill-a`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(22,199,196,0.25)" />
            <stop offset="100%" stopColor="rgba(22,199,196,0)" />
          </linearGradient>
          <linearGradient id={`${gradientScope}-fill-b`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(111,130,255,0.22)" />
            <stop offset="100%" stopColor="rgba(111,130,255,0)" />
          </linearGradient>
          <linearGradient id={`${gradientScope}-fill-c`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(31,216,205,0.20)" />
            <stop offset="100%" stopColor="rgba(31,216,205,0)" />
          </linearGradient>
          <linearGradient id={`${gradientScope}-fill-d`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(129,240,223,0.18)" />
            <stop offset="100%" stopColor="rgba(129,240,223,0)" />
          </linearGradient>
        </defs>

        {[0, 1, 2, 3].map((index) => {
          const y = 24 + (index / 3) * 180;
          return <line key={index} x1="16" x2={width - 16} y1={y} y2={y} className="chart__grid" />;
        })}

        {series.map((entry, entryIndex) => {
          const linePath = buildLinePath(entry.values, width, height, min, max);
          const areaPath = buildAreaPath(linePath, width, height);
          const gradientBase = gradients[entryIndex % gradients.length];
          const gradient = {
            ...gradientBase,
            stroke:
              entryIndex % gradients.length === 0
                ? `url(#${gradientScope}-grad-a)`
                : entryIndex % gradients.length === 1
                  ? `url(#${gradientScope}-grad-b)`
                  : entryIndex % gradients.length === 2
                    ? `url(#${gradientScope}-grad-c)`
                    : `url(#${gradientScope}-grad-d)`,
            fill:
              entryIndex % gradients.length === 0
                ? `url(#${gradientScope}-fill-a)`
                : entryIndex % gradients.length === 1
                  ? `url(#${gradientScope}-fill-b)`
                  : entryIndex % gradients.length === 2
                    ? `url(#${gradientScope}-fill-c)`
                    : `url(#${gradientScope}-fill-d)`,
          };

          return (
            <g
              key={entry.key}
              className={
                highlightSeriesKey && highlightSeriesKey !== entry.key
                  ? 'chart__series-group is-muted'
                  : 'chart__series-group is-active'
              }
            >
              <path d={areaPath} fill={gradient.fill} className="chart__area" />
              <path d={linePath} stroke={gradient.stroke} className="chart__line" />
              {entry.values.map((value, index) => {
                const x = 24 + (index / Math.max(entry.values.length - 1, 1)) * (width - 48);
                const y = height - ((value - min) / Math.max(max - min, 1)) * (height - 56) - 18;
                return (
                  <g
                    className="chart__point-group"
                    key={`${entry.key}-${labels[index]}`}
                    onMouseEnter={() =>
                      onInsight?.({
                        title: entry.key,
                        value: format ? format(value) : `${value}`,
                        detail: labels[index],
                        tone:
                          entryIndex % gradients.length === 0
                            ? 'teal'
                            : entryIndex % gradients.length === 1
                              ? 'violet'
                              : entryIndex % gradients.length === 2
                                ? 'olive'
                                : 'blue',
                      })
                    }
                  >
                    <circle cx={x} cy={y} r="9" className="chart__point-glow" fill={gradient.stroke} />
                    <circle cx={x} cy={y} r="4.5" className="chart__point-core" fill={gradient.stroke} />
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>

      <div className="chart__legend">
        {series.map((entry, index) => (
          <div
            className={highlightSeriesKey && highlightSeriesKey !== entry.key ? 'legend-item is-muted' : 'legend-item'}
            key={entry.key}
            onMouseEnter={() =>
              onInsight?.({
                title: entry.key,
                value: format ? format(entry.values.at(-1) ?? 0) : `${entry.values.at(-1) ?? 0}`,
                detail: `Остання доступна точка`,
                tone:
                  index % gradients.length === 0
                    ? 'teal'
                    : index % gradients.length === 1
                      ? 'violet'
                      : index % gradients.length === 2
                        ? 'olive'
                        : 'blue',
              })
            }
          >
            <span className="legend-item__swatch" style={{ background: gradients[index % gradients.length].swatch }} />
            <span>{entry.key.replaceAll('_', ' ')}</span>
            <span className="legend-item__value">
              {format ? format(entry.values.at(-1) ?? 0) : entry.values.at(-1)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

interface DualSeriesChartProps {
  labels: string[];
  primary: number[];
  secondary: number[];
  primaryLabel: string;
  secondaryLabel: string;
  highlightSeriesKey?: string | null;
  onInsight?: (payload: ChartInsightPayload) => void;
  onInsightClear?: () => void;
}

export function DualSeriesChart({
  labels,
  primary,
  secondary,
  primaryLabel,
  secondaryLabel,
  highlightSeriesKey,
  onInsight,
  onInsightClear,
}: DualSeriesChartProps) {
  return (
    <LineChart
      labels={labels}
      series={[
        { key: primaryLabel, values: primary },
        { key: secondaryLabel, values: secondary },
      ]}
      highlightSeriesKey={highlightSeriesKey}
      onInsight={onInsight}
      onInsightClear={onInsightClear}
    />
  );
}

interface HeatmapProps {
  rows: { week: string; z1: number; z2: number; z3: number; z4: number; z5: number }[];
  onInsight?: (payload: ChartInsightPayload) => void;
  onInsightClear?: () => void;
}

export function Heatmap({ rows, onInsight, onInsightClear }: HeatmapProps) {
  const max = Math.max(...rows.flatMap((row) => [row.z1, row.z2, row.z3, row.z4, row.z5]));
  const keys = ['z1', 'z2', 'z3', 'z4', 'z5'] as const;

  return (
    <div className="heatmap" onMouseLeave={onInsightClear}>
      <div className="heatmap__header">
        <span />
        <span>50-60%</span>
        <span>60-70%</span>
        <span>70-80%</span>
        <span>80-85%</span>
        <span>85%+</span>
      </div>
      {rows.map((row) => (
        <div className="heatmap__row" key={row.week}>
          <span className="heatmap__label">{row.week}</span>
          {keys.map((key) => {
            const intensity = row[key] / Math.max(max, 1);
            const gradient =
              key === 'z5'
                ? 'linear-gradient(135deg, rgba(74,77,48,.82), rgba(22,199,196,.9))'
                : 'linear-gradient(135deg, rgba(20,90,102,.55), rgba(118,147,255,.72))';

            return (
              <span
                className="heatmap__cell"
                key={key}
                onMouseEnter={() =>
                  onInsight?.({
                    title: `${row.week} / ${key.toUpperCase()}`,
                    value: `${row[key]} сетів`,
                    detail: key === 'z5' ? 'Висока інтенсивність' : 'Розподіл по зоні інтенсивності',
                    tone: key === 'z5' ? 'olive' : 'blue',
                  })
                }
                style={{
                  opacity: 0.38 + intensity * 0.62,
                  background: gradient,
                }}
              >
                {row[key]}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

interface StackedBarChartProps {
  rows: { week: string; chest: number; back: number; legs: number; shoulders: number; arms: number }[];
  onInsight?: (payload: ChartInsightPayload) => void;
  onInsightClear?: () => void;
}

export function StackedBarChart({ rows, onInsight, onInsightClear }: StackedBarChartProps) {
  const max = Math.max(
    ...rows.map((row) => row.chest + row.back + row.legs + row.shoulders + row.arms),
  );

  return (
    <div className="stacked-bars" onMouseLeave={onInsightClear}>
      {rows.map((row) => {
        // Дробові підходи: сума з плаваючою комою -> округлюємо для показу,
        // а нульовий тиждень (напр. deload без важких підходів) не ділимо на нуль.
        const rawTotal = row.chest + row.back + row.legs + row.shoulders + row.arms;
        const total = rawTotal > 0 ? rawTotal : 1;

        return (
          <div className="stacked-bars__row" key={row.week}>
            <div className="stacked-bars__meta">
              <span>{row.week}</span>
              <strong>{Math.round(rawTotal * 10) / 10}</strong>
            </div>
            <div className="stacked-bars__track" style={{ width: `${(rawTotal / Math.max(max, 1)) * 100}%` }}>
              <span
                className="segment segment--chest"
                style={{ width: `${(row.chest / total) * 100}%` }}
                onMouseEnter={() => onInsight?.({ title: 'Груди', value: `${row.chest} hard sets`, detail: row.week, tone: 'blue' })}
              />
              <span
                className="segment segment--back"
                style={{ width: `${(row.back / total) * 100}%` }}
                onMouseEnter={() => onInsight?.({ title: 'Спина', value: `${row.back} hard sets`, detail: row.week, tone: 'teal' })}
              />
              <span
                className="segment segment--legs"
                style={{ width: `${(row.legs / total) * 100}%` }}
                onMouseEnter={() => onInsight?.({ title: 'Ноги', value: `${row.legs} hard sets`, detail: row.week, tone: 'violet' })}
              />
              <span
                className="segment segment--shoulders"
                style={{ width: `${(row.shoulders / total) * 100}%` }}
                onMouseEnter={() =>
                  onInsight?.({ title: 'Плечі', value: `${row.shoulders} hard sets`, detail: row.week, tone: 'blue' })
                }
              />
              <span
                className="segment segment--arms"
                style={{ width: `${(row.arms / total) * 100}%` }}
                onMouseEnter={() => onInsight?.({ title: 'Руки', value: `${row.arms} hard sets`, detail: row.week, tone: 'olive' })}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

interface ScatterPlotProps {
  points: { label: string; value: number; week: string }[];
  onInsight?: (payload: ChartInsightPayload) => void;
  onInsightClear?: () => void;
}

export function ScatterPlot({ points, onInsight, onInsightClear }: ScatterPlotProps) {
  const gradientScope = useId().replace(/:/g, '');
  const width = 620;
  const height = 220;
  const min = Math.min(...points.map((point) => point.value));
  const max = Math.max(...points.map((point) => point.value));

  return (
    <div className="chart chart--scatter chart--focused" onMouseLeave={onInsightClear}>
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
        <defs>
          <linearGradient id={`${gradientScope}-scatter-alert`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#17c0be" />
            <stop offset="100%" stopColor="#4e4a31" />
          </linearGradient>
          <linearGradient id={`${gradientScope}-scatter-calm`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#76a6ff" />
            <stop offset="100%" stopColor="#18c9c6" />
          </linearGradient>
        </defs>
        <line x1="24" x2={width - 24} y1="170" y2="170" className="chart__grid" />
        <line x1="24" x2={width - 24} y1="70" y2="70" className="chart__grid chart__grid--alert" />
        {points.map((point, index) => {
          const x = 32 + (index / Math.max(points.length - 1, 1)) * (width - 64);
          const y = 170 - ((point.value - min) / Math.max(max - min, 1)) * 120;
          const fill =
            point.value >= 1
              ? `url(#${gradientScope}-scatter-alert)`
              : `url(#${gradientScope}-scatter-calm)`;

          return (
            <g
              key={`${point.week}-${point.label}`}
              className="chart__point-group"
              onMouseEnter={() =>
                onInsight?.({
                  title: point.label,
                  value: `${point.value.toFixed(1)} RPE drift`,
                  detail: point.week,
                  tone: point.value >= 1 ? 'olive' : 'teal',
                })
              }
            >
              <circle cx={x} cy={y} fill={fill} r="10" className="chart__point-glow" />
              <circle cx={x} cy={y} fill={fill} r="5" className="chart__point-core" />
              <text x={x} y="196" textAnchor="middle" className="chart__axis-label">
                {point.week}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="chart__footnote">Лінія-алерт позначає same-load drift на рівні +1.0 RPE.</p>
    </div>
  );
}
