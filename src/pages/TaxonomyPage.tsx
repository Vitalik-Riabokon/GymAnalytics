import { useDeferredValue, useMemo, useState } from 'react';
import { TaxonomyTable } from '../components/panels/InspectorPanels';
import { Badge } from '../components/ui/Badge';
import { SectionCard } from '../components/ui/SectionCard';
import { Tabs, type TabItem } from '../components/ui/Tabs';
import { useTaxonomyQuery } from '../hooks/useAppQueries';

export function TaxonomyPage() {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const taxonomy = useTaxonomyQuery();

  const families = useMemo(() => {
    if (!taxonomy.data) return [] as { key: string; count: number; sample: string }[];
    const map = new Map<string, { count: number; sample: string }>();
    taxonomy.data.exercises.forEach((ex) => {
      const cur = map.get(ex.family_key) ?? { count: 0, sample: ex.name_uk };
      cur.count += 1;
      map.set(ex.family_key, cur);
    });
    return Array.from(map.entries())
      .map(([key, v]) => ({ key, count: v.count, sample: v.sample }))
      .sort((a, b) => b.count - a.count);
  }, [taxonomy.data]);

  if (taxonomy.isLoading || !taxonomy.data) {
    return <div className="loading-panel">Завантажую реєстр taxonomy...</div>;
  }

  if (taxonomy.isError) {
    return <div className="loading-panel loading-panel--error">Не вдалося завантажити taxonomy.</div>;
  }

  const filteredExercises = taxonomy.data.exercises.filter((exercise) => {
    const haystack = `${exercise.name_uk} ${exercise.family_key} ${exercise.key}`.toLowerCase();
    return haystack.includes(deferredQuery.toLowerCase());
  });

  const items: TabItem[] = [
    {
      id: 'exercises',
      label: 'Вправи',
      badge: filteredExercises.length,
      tone: 'neutral',
      content: (
        <>
          <div className="toolbar toolbar--inline">
            <input
              className="surface-input"
              placeholder="Пошук по вправі, family, canonical або variant"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <TaxonomyTable exercises={filteredExercises} />
        </>
      ),
    },
    {
      id: 'families',
      label: "Сім'ї рухів",
      badge: families.length,
      tone: 'positive',
      content: (
        <div className="detail-grid">
          {families.map((fam) => (
            <article className="detail-card" key={fam.key}>
              <div className="detail-card__topline">
                <strong>{fam.key}</strong>
                <Badge tone="positive">{fam.count}</Badge>
              </div>
              <span className="detail-card__label">Приклад: {fam.sample}</span>
            </article>
          ))}
        </div>
      ),
    },
    {
      id: 'stats',
      label: 'Метрики',
      tone: 'neutral',
      content: (
        <div className="detail-grid">
          <article className="detail-card">
            <span className="detail-card__label">Загалом вправ</span>
            <strong>{taxonomy.data.exercises.length}</strong>
          </article>
          <article className="detail-card">
            <span className="detail-card__label">Унікальних сімей</span>
            <strong>{families.length}</strong>
          </article>
          <article className="detail-card">
            <span className="detail-card__label">Найбільша сім'я</span>
            <strong>{families[0]?.key ?? '—'} · {families[0]?.count ?? 0}</strong>
          </article>
          <article className="detail-card">
            <span className="detail-card__label">Класифікація</span>
            <strong>Push / Pull / Squat / Hinge / Carry</strong>
          </article>
        </div>
      ),
    },
  ];

  return (
    <div className="page-stack">
      <SectionCard
        title="Реєстр taxonomy"
        eyebrow="Classification Layer"
        badge={`${taxonomy.data.exercises.length}`}
        action={<Badge tone="positive">{filteredExercises.length} / {taxonomy.data.exercises.length}</Badge>}
      >
        <Tabs items={items} ariaLabel="Taxonomy views" defaultId="exercises" />
      </SectionCard>
    </div>
  );
}
