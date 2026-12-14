import { useId } from 'react';

interface OrbitGaugeProps {
  label: string;
  value: string;
  progress: number;
  tone: 'teal' | 'blue' | 'olive';
}

export function OrbitGauge({ label, value, progress, tone }: OrbitGaugeProps) {
  const gradientScope = useId().replace(/:/g, '');
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - Math.max(0, Math.min(progress, 1)));
  const style = {
    stroke:
      tone === 'teal'
        ? `url(#${gradientScope}-orbit-teal)`
        : tone === 'blue'
          ? `url(#${gradientScope}-orbit-blue)`
          : `url(#${gradientScope}-orbit-olive)`,
    glow:
      tone === 'teal'
        ? 'rgba(23, 192, 190, 0.35)'
        : tone === 'blue'
          ? 'rgba(120, 168, 255, 0.35)'
          : 'rgba(201, 182, 107, 0.28)',
  };

  return (
    <div className="orbit-gauge">
      <svg viewBox="0 0 92 92" className="orbit-gauge__svg">
        <defs>
          <linearGradient id={`${gradientScope}-orbit-teal`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#17c0be" />
            <stop offset="100%" stopColor="#89f0df" />
          </linearGradient>
          <linearGradient id={`${gradientScope}-orbit-blue`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#78a8ff" />
            <stop offset="100%" stopColor="#8479ff" />
          </linearGradient>
          <linearGradient id={`${gradientScope}-orbit-olive`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#8e8552" />
            <stop offset="100%" stopColor="#d1c57a" />
          </linearGradient>
        </defs>
        <circle className="orbit-gauge__track" cx="46" cy="46" r={radius} />
        <circle
          className="orbit-gauge__progress"
          cx="46"
          cy="46"
          r={radius}
          stroke={style.stroke}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ filter: `drop-shadow(0 0 14px ${style.glow})` }}
        />
      </svg>
      <div className="orbit-gauge__content">
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
    </div>
  );
}
