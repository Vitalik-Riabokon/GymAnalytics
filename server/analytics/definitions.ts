import type { Pool, PoolClient } from 'pg';

/**
 * Каталог метрик: зв'язок між дослідницькою частиною (формула, надійність, рівень)
 * і тим, що реально рахує рушій. Кожне значення в metric_values посилається сюди.
 */

export interface MetricDefinition {
  key: string;
  name_uk: string;
  unit: string;
  levels: string[];
  formula: string;
  basis: 'evidence_backed' | 'practice_backed' | 'heuristic_only';
  tier: 'core' | 'optional' | 'experimental';
  description_uk: string;
}

export const metricDefinitions: MetricDefinition[] = [
  { key: 'volume_load', name_uk: 'Тоннаж (volume load)', unit: 'kg', levels: ['exercise', 'session', 'week', 'mesocycle'], formula: 'Σ(reps × system_load), лише робочі підходи', basis: 'evidence_backed', tier: 'core', description_uk: 'Сумарна механічна робота. Без інтенсивності та зусилля неповна.' },
  { key: 'working_sets', name_uk: 'Робочі підходи', unit: 'sets', levels: ['exercise', 'session', 'week', 'mesocycle'], formula: 'count(set_role ≠ warmup)', basis: 'evidence_backed', tier: 'core', description_uk: 'Базова одиниця дози обсягу.' },
  { key: 'hard_sets', name_uk: 'Важкі підходи', unit: 'sets', levels: ['exercise', 'session', 'week', 'mesocycle'], formula: 'count(working ∧ RIR ≤ поріг атлета)', basis: 'evidence_backed', tier: 'core', description_uk: 'Підходи близько до відмови; найкращий proxy стимулу для гіпертрофії.' },
  { key: 'fractional_sets', name_uk: "Дробові підходи на м'яз / патерн", unit: 'sets', levels: ['week'], formula: "Σ(working set × coeff участі)", basis: 'practice_backed', tier: 'core', description_uk: "Обсяг по м'язах і патернах з урахуванням синергістів (1.0 / 0.5 / 0.25). Для груп м'язів — max coeff серед м'язів групи на підхід." },
  { key: 'fractional_hard_sets', name_uk: "Дробові важкі підходи", unit: 'sets', levels: ['week'], formula: "Σ(hard set × coeff участі)", basis: 'practice_backed', tier: 'core', description_uk: "Те саме, але лише важкі підходи." },
  { key: 'avg_relative_intensity', name_uk: 'Середня відносна інтенсивність', unit: '%', levels: ['exercise', 'session', 'week'], formula: 'Σ(load / e1RM_ref × 100 × reps) / Σ(reps); e1RM_ref = max e1RM за 42 дні ДО дати', basis: 'evidence_backed', tier: 'core', description_uk: 'Важкість роботи відносно сили на момент підходу (без "погляду в майбутнє").' },
  { key: 'intensity_zone_sets', name_uk: 'Підходи за зонами інтенсивності', unit: 'sets', levels: ['week'], formula: 'count(working) за %e1RM_ref: <60, 60–70, 70–80, 80–85, ≥85', basis: 'practice_backed', tier: 'core', description_uk: 'Розподіл, а не середнє: середнє ховає піки.' },
  { key: 'e1rm_best', name_uk: 'Найкращий e1RM (Epley)', unit: 'kg', levels: ['exercise', 'session', 'week'], formula: 'max(load × (1 + reps/30)), reps ≤ 12', basis: 'practice_backed', tier: 'core', description_uk: 'Тренд сили з субмаксимальних підходів.' },
  { key: 'e1rm_rir_adjusted', name_uk: 'e1RM з урахуванням RIR', unit: 'kg', levels: ['exercise', 'session', 'week'], formula: 'max(load × (1 + (reps + RIR)/30)), лише RIR ≤ 3', basis: 'practice_backed', tier: 'core', description_uk: 'Точніший e1RM для підходів не до відмови; легкі підходи не "обвалюють" тренд.' },
  { key: 'e1rm_change_pct', name_uk: 'Зміна e1RM за блок', unit: '%', levels: ['mesocycle'], formula: '(e1RM останнього тижня − першого) / першого × 100', basis: 'practice_backed', tier: 'core', description_uk: 'Чи спрацював блок.' },
  { key: 'srpe_load', name_uk: 'Внутрішнє навантаження (sRPE)', unit: 'AU', levels: ['session', 'day', 'week'], formula: 'session RPE × duration_min', basis: 'evidence_backed', tier: 'core', description_uk: 'Метод Фостера; RPE сесії ~30 хв після завершення.' },
  { key: 'monotony', name_uk: 'Монотонність', unit: 'ratio', levels: ['week'], formula: 'mean(daily sRPE) / SD(daily sRPE), 7 днів з нулями', basis: 'practice_backed', tier: 'core', description_uk: 'Наскільки "плаский" тиждень. Евристичний поріг ~2.' },
  { key: 'strain', name_uk: 'Strain', unit: 'AU', levels: ['week'], formula: 'weekly sRPE × monotony', basis: 'practice_backed', tier: 'core', description_uk: 'Компактний індикатор стресового тижня.' },
  { key: 'density', name_uk: 'Щільність', unit: 'kg/min', levels: ['session', 'week'], formula: 'volume_load / duration_min', basis: 'heuristic_only', tier: 'optional', description_uk: 'Груба метрика стиснутості роботи в часі.' },
  { key: 'readiness_composite', name_uk: 'Композит самопочуття', unit: '1–5', levels: ['day', 'week'], formula: 'mean(sleep, energy, soreness, stress, motivation)', basis: 'practice_backed', tier: 'core', description_uk: 'Опитувальник самопочуття; інтерпретувати відносно власної норми.' },
  { key: 'readiness_z', name_uk: 'Readiness z-score', unit: 'z', levels: ['day'], formula: '(сьогодні − mean попередніх 28 днів) / SD; ≥ 7 точок', basis: 'practice_backed', tier: 'core', description_uk: 'Відхилення від індивідуальної норми, а не абсолютний поріг.' },
  { key: 'same_load_rpe_drift', name_uk: 'Дрейф RPE при тій самій вазі', unit: 'RPE', levels: ['exercise'], formula: 'RPE(load, reps) − mean RPE тих самих load×reps за 56 днів до того', basis: 'practice_backed', tier: 'core', description_uk: 'Та сама вага стає важчою — ранній маркер втоми.' },
  { key: 'same_load_drift_count', name_uk: 'Експозиції з дрейфом ≥ 1 RPE', unit: 'count', levels: ['week'], formula: 'count(exercise-session з same_load_rpe_drift ≥ 1)', basis: 'practice_backed', tier: 'core', description_uk: 'Скільки разів за тиждень знайома вага відчувалась помітно важчою.' },
  { key: 'plan_rpe_delta', name_uk: 'Відхилення RPE від плану', unit: 'RPE', levels: ['session'], formula: 'mean(actual RPE − target RPE)', basis: 'practice_backed', tier: 'core', description_uk: 'Основа автрегуляції ваги на наступний підхід/сесію.' },
  { key: 'top_set_rpe_delta', name_uk: 'Відхилення RPE топ-сету', unit: 'RPE', levels: ['exercise'], formula: 'RPE топ-сету (role = top, інакше найважчий запланований) − цільовий RPE', basis: 'practice_backed', tier: 'core', description_uk: 'Тригер автрегуляції: топ-сет важчий за план → зменшити вагу наступного разу.' },
  { key: 'plan_compliance', name_uk: 'Відповідність плану', unit: 'ratio', levels: ['session', 'week', 'mesocycle'], formula: 'виконані заплановані підходи / заплановані', basis: 'heuristic_only', tier: 'core', description_uk: 'Чи програма взагалі виконується так, як задумано.' },
  { key: 'acwr_ewma', name_uk: 'ACWR (EWMA)', unit: 'ratio', levels: ['day', 'week'], formula: 'EWMA_7(daily sRPE) / EWMA_28(daily sRPE), λ = 2/(N+1); від 21-го дня історії', basis: 'heuristic_only', tier: 'optional', description_uk: 'Сигнал стрибка навантаження. Не предиктор травм; лише як watch-метрика.' },
  { key: 'e1rm_slope_28d', name_uk: 'Нахил e1RM за 28 днів', unit: '%/тижд', levels: ['week'], formula: 'МНК-нахил e1RM по датах / mean × 7 × 100; ≥ 3 точки на ≥ 10 днях', basis: 'practice_backed', tier: 'core', description_uk: 'Плато/регрес визначаються нахилом, а не одним поганим днем.' },
  { key: 'push_pull_ratio', name_uk: 'Баланс тяга / жим', unit: 'ratio', levels: ['week'], formula: 'pull ÷ push дробових підходів (1.0 = рівновага, < 0.75 — тяги відстають)', basis: 'heuristic_only', tier: 'optional', description_uk: 'Евристика балансу верху тіла.' },
  { key: 'squat_hinge_ratio', name_uk: 'Баланс присід / хінж', unit: 'ratio', levels: ['week'], formula: '(squat + lunge) ÷ hinge дробових підходів', basis: 'heuristic_only', tier: 'optional', description_uk: 'Евристика балансу ніг.' },
  { key: 'upper_lower_ratio', name_uk: 'Баланс верх / низ', unit: 'ratio', levels: ['week'], formula: '(press + pull + elbow) ÷ (squat + hinge + lunge)', basis: 'heuristic_only', tier: 'optional', description_uk: 'Евристика розподілу обсягу.' },
  { key: 'specificity_share', name_uk: 'Частка змагальних вправ', unit: 'ratio', levels: ['week'], formula: 'робочі підходи в канонічних присіді / жимі / тязі ÷ усі робочі', basis: 'practice_backed', tier: 'optional', description_uk: 'Наскільки тренування специфічне до цілі "сила в трьох рухах".' },
];

export async function upsertMetricDefinitions(db: Pool | PoolClient) {
  for (const m of metricDefinitions) {
    await db.query(
      `insert into metric_definitions (key, name_uk, unit, levels, formula, basis, tier, description_uk)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict (key) do update set
         name_uk = excluded.name_uk, unit = excluded.unit, levels = excluded.levels,
         formula = excluded.formula, basis = excluded.basis, tier = excluded.tier,
         description_uk = excluded.description_uk`,
      [m.key, m.name_uk, m.unit, m.levels, m.formula, m.basis, m.tier, m.description_uk],
    );
  }
}
