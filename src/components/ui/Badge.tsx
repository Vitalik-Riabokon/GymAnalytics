import type { ReactNode } from 'react';
import type { EvidenceBasis } from '../../domain/contracts';

type BadgeTone =
  | 'neutral'
  | 'positive'
  | 'watch'
  | 'warning'
  | 'high'
  | 'critical';

interface BadgeProps {
  children: ReactNode;
  tone?: BadgeTone;
  basis?: EvidenceBasis;
}

export function Badge({ children, tone = 'neutral', basis }: BadgeProps) {
  return (
    <span className={`badge badge--${tone}`}>
      {basis ? <span className="badge__basis">{basisLabel[basis]}</span> : null}
      <span>{children}</span>
    </span>
  );
}

const basisLabel: Record<EvidenceBasis, string> = {
  evidence_backed: 'E',
  practice_backed: 'P',
  heuristic_only: 'H',
};
