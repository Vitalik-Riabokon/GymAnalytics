import { type ReactNode, useState } from 'react';

export interface TabItem {
  id: string;
  label: string;
  badge?: string | number;
  tone?: 'neutral' | 'critical' | 'warning' | 'positive';
  content: ReactNode;
  group?: string;
}

interface TabsProps {
  items: TabItem[];
  defaultId?: string;
  ariaLabel?: string;
}

export function Tabs({ items, defaultId, ariaLabel }: TabsProps) {
  const [activeId, setActiveId] = useState<string>(defaultId ?? items[0]?.id);
  const active = items.find((item) => item.id === activeId) ?? items[0];

  const barNodes: ReactNode[] = [];
  let lastGroup: string | undefined = undefined;

  for (const item of items) {
    if (item.group && item.group !== lastGroup) {
      barNodes.push(
        <span key={`group-${item.group}`} className="tabs__group-label" aria-hidden="true">
          {lastGroup != null && <span className="tabs__group-sep" />}
          {item.group}
        </span>
      );
      lastGroup = item.group;
    }

    const isActive = item.id === active?.id;
    const cls = [
      'tabs__tab',
      isActive ? 'tabs__tab--active' : '',
      item.tone ? `tabs__tab--tone-${item.tone}` : '',
    ]
      .filter(Boolean)
      .join(' ');

    barNodes.push(
      <button
        key={item.id}
        type="button"
        role="tab"
        aria-selected={isActive}
        className={cls}
        onClick={() => setActiveId(item.id)}
      >
        <span className="tabs__tab-label">{item.label}</span>
        {item.badge != null && item.badge !== '' && (
          <span className="tabs__tab-badge">{item.badge}</span>
        )}
      </button>
    );
  }

  return (
    <div className="tabs">
      <div className="tabs__bar" role="tablist" aria-label={ariaLabel}>
        {barNodes}
      </div>
      <div className="tabs__panel" role="tabpanel">
        {active?.content}
      </div>
    </div>
  );
}
