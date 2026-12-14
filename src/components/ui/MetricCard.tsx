import { motion } from 'framer-motion';
import { useId, type PointerEvent } from 'react';
import { Badge } from './Badge';

interface MetricCardProps {
  label: string;
  value: string;
  delta: string;
  status: 'neutral' | 'positive' | 'warning' | 'critical';
  sparkline: number[];
}

const valueLabels = {
  BUILD: 'BUILD',
  HOLD: 'HOLD',
  PIVOT: 'PIVOT',
  DELOAD: 'DELOAD',
};

function Sparkline({ values }: { values: number[] }) {
  const gradientId = useId().replace(/:/g, '');
  const width = 132;
  const height = 36;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const path = values
    .map((value, index) => {
      const x = (index / Math.max(values.length - 1, 1)) * width;
      const y = height - ((value - min) / Math.max(max - min, 1)) * height;
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg className="sparkline" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
      <defs>
        <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#17c0be" />
          <stop offset="100%" stopColor="#79a8ff" />
        </linearGradient>
      </defs>
      <path d={path} style={{ stroke: `url(#${gradientId})` }} />
    </svg>
  );
}

export function MetricCard({
  label,
  value,
  delta,
  status,
  sparkline,
}: MetricCardProps) {
  const trendDelta = sparkline.length > 1 ? sparkline.at(-1)! - sparkline[0] : 0;
  const trendAbs = Math.min(100, Math.max(12, Math.abs(trendDelta) * 12));

  function updateCardGlow(event: PointerEvent<HTMLElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - bounds.left) / bounds.width) * 100;
    const y = ((event.clientY - bounds.top) / bounds.height) * 100;
    event.currentTarget.style.setProperty('--pointer-x', `${x}%`);
    event.currentTarget.style.setProperty('--pointer-y', `${y}%`);
  }

  function resetCardGlow(event: PointerEvent<HTMLElement>) {
    event.currentTarget.style.setProperty('--pointer-x', '50%');
    event.currentTarget.style.setProperty('--pointer-y', '50%');
  }

  const displayValue = valueLabels[value as keyof typeof valueLabels] ?? value;

  const badgeLabel =
    status === 'critical'
      ? 'критично'
      : status === 'warning'
        ? 'увага'
        : status === 'positive'
          ? 'стабільно'
          : 'норма';

  return (
    <motion.article
      className={`metric-card metric-card--${status}`}
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -5, scale: 1.01 }}
      transition={{ duration: 0.35, ease: 'easeOut' }}
      onPointerMove={updateCardGlow}
      onPointerLeave={resetCardGlow}
    >
      <div className="metric-card__topline">
        <span className="metric-card__label">{label}</span>
        <Badge
          tone={status === 'critical' ? 'critical' : status === 'warning' ? 'warning' : 'positive'}
        >
          {badgeLabel}
        </Badge>
      </div>
      <div className="metric-card__value">{displayValue}</div>
      <p className="metric-card__delta">{delta}</p>
      <div className="metric-card__trend">
        <span>{trendDelta >= 0 ? 'тренд вгору' : 'тренд вниз'}</span>
        <div className="metric-card__trendbar">
          <span
            className={trendDelta >= 0 ? 'metric-card__trendfill is-positive' : 'metric-card__trendfill is-negative'}
            style={{ width: `${trendAbs}%` }}
          />
        </div>
      </div>
      <Sparkline values={sparkline} />
    </motion.article>
  );
}
