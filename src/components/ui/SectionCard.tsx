import { motion } from 'framer-motion';
import type { PointerEvent, ReactNode } from 'react';

interface SectionCardProps {
  title: string;
  eyebrow?: string;
  action?: ReactNode;
  children: ReactNode;
  tone?: 'default' | 'critical' | 'warning' | 'positive';
  badge?: string;
}

export function SectionCard({ title, eyebrow, action, children, tone = 'default', badge }: SectionCardProps) {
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

  return (
    <motion.section
      className={`section-card section-card--tone-${tone}`}
      initial={{ opacity: 0, y: 22 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -4 }}
      transition={{ duration: 0.45, ease: 'easeOut' }}
      onPointerMove={updateCardGlow}
      onPointerLeave={resetCardGlow}
    >
      <header className="section-card__header">
        <div>
          {eyebrow ? <p className="section-card__eyebrow">{eyebrow}</p> : null}
          <h2 className="section-card__title">
            {title}
            {badge ? <span className="section-card__badge">{badge}</span> : null}
          </h2>
        </div>
        {action ? <div className="section-card__action">{action}</div> : null}
      </header>
      <div className="section-card__body">{children}</div>
    </motion.section>
  );
}
