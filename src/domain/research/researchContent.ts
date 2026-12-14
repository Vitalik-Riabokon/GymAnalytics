export interface ResearchSource {
  id: string;
  title: string;
  url: string;
  type: 'position-stand' | 'consensus' | 'meta-analysis' | 'review' | 'study';
  note: string;
}

export interface ResearchMetric {
  name: string;
  category: string;
  definition: string;
  purpose: string;
  formula: string;
  requiredData: string;
  limits: string;
  appUse: string;
  visualization: string;
  status: 'core' | 'optional' | 'experimental';
  sources: string[];
}

export interface FormulaSpec {
  name: string;
  level: string;
  formula: string;
  use: string;
  caveat: string;
  sources: string[];
}

export interface PeriodizationModel {
  name: string;
  principle: string;
  pros: string;
  cons: string;
  monitor: string;
  riskSignals: string;
  bestFor: string;
  evidence: 'stronger' | 'mixed' | 'practice-heavy';
  sources: string[];
}

export interface ArchitectureLevel {
  level: string;
  store: string;
  calculations: string;
  outputs: string;
}

export interface DatabaseEntity {
  entity: string;
  fields: string;
  reason: string;
}

export interface WarningIndicator {
  signal: string;
  logic: string;
  meaning: string;
  caveat: string;
}

export interface ChartRecommendation {
  chart: string;
  question: string;
  inputs: string;
  why: string;
}

export const researchSources: ResearchSource[] = [
  {
    id: 'acsm2009',
    title: 'ACSM Position Stand: Progression Models in Resistance Training for Healthy Adults',
    url: 'https://pubmed.ncbi.nlm.nih.gov/19204579/',
    type: 'position-stand',
    note: 'База для інтенсивності, обсягу, частоти і progression logic.',
  },
  {
    id: 'halson2014',
    title: 'Monitoring Training Load to Understand Fatigue in Athletes',
    url: 'https://pubmed.ncbi.nlm.nih.gov/25200666/',
    type: 'review',
    note: 'Практична рамка для load monitoring і fatigue detection.',
  },
  {
    id: 'ioc2016',
    title: 'IOC Consensus Statement on Load in Sport and Risk of Injury',
    url: 'https://pubmed.ncbi.nlm.nih.gov/27535989/',
    type: 'consensus',
    note: 'Сильне джерело по load management і warning systems.',
  },
  {
    id: 'acwr2020',
    title: 'Acute:Chronic Workload Ratio: Conceptual Issues and Fundamental Pitfalls',
    url: 'https://pubmed.ncbi.nlm.nih.gov/32502973/',
    type: 'review',
    note: 'Пояснює, чому ACWR краще тримати як optional watch metric.',
  },
  {
    id: 'periodization2014',
    title: 'Systematic Review and Meta-analysis of Linear and Undulating Periodized Resistance Training Programs on Strength',
    url: 'https://pubmed.ncbi.nlm.nih.gov/25268290/',
    type: 'meta-analysis',
    note: 'Ключове direct comparison LP vs UP.',
  },
  {
    id: 'weeklysets2017',
    title: 'The Effect of Weekly Set Volume on Strength Gain: A Meta-Analysis',
    url: 'https://pubmed.ncbi.nlm.nih.gov/28755103/',
    type: 'meta-analysis',
    note: 'Ключова робота по weekly set volume and strength.',
  },
  {
    id: 'frequency2018',
    title: 'Effect of Resistance Training Frequency on Gains in Muscular Strength',
    url: 'https://pubmed.ncbi.nlm.nih.gov/29470825/',
    type: 'meta-analysis',
    note: 'Частоту треба читати разом з volume-equated logic.',
  },
  {
    id: 'hypertrophyvolume2017',
    title: 'Dose-response Relationship Between Weekly Resistance Training Volume and Increases in Muscle Mass',
    url: 'https://pubmed.ncbi.nlm.nih.gov/27433992/',
    type: 'meta-analysis',
    note: 'Корисно для volume-heavy hypertrophy phases.',
  },
  {
    id: 'failure2021',
    title: 'Effects of Resistance Training Performed to Failure or Non-failure',
    url: 'https://pubmed.ncbi.nlm.nih.gov/33497853/',
    type: 'meta-analysis',
    note: 'Корисно для fatigue-cost of failure work.',
  },
  {
    id: 'autoreg2021',
    title: 'Auto-Regulation Method vs Fixed-Loading Method in Maximum Strength Training',
    url: 'https://pubmed.ncbi.nlm.nih.gov/33776802/',
    type: 'meta-analysis',
    note: 'Підтримка autoregulated methods in strength training.',
  },
  {
    id: 'autoreg2025',
    title: 'Autoregulated Resistance Training for Maximal Strength Enhancement',
    url: 'https://pubmed.ncbi.nlm.nih.gov/40791980/',
    type: 'meta-analysis',
    note: 'Свіжіший synthesis по autoregulation stack.',
  },
  {
    id: 'rir2022',
    title: 'Repetitions in Reserve Is a Reliable Tool for Prescribing Resistance Training Load',
    url: 'https://pubmed.ncbi.nlm.nih.gov/36135029/',
    type: 'study',
    note: 'Підтримка RIR-based prescription.',
  },
  {
    id: 'velocity2024',
    title: 'Validity of Using the Load-Velocity Relationship to Estimate 1RM in the Back Squat Exercise',
    url: 'https://pubmed.ncbi.nlm.nih.gov/38416447/',
    type: 'meta-analysis',
    note: 'Velocity-based 1RM estimation не варто вважати безпомилковою core metric.',
  },
  {
    id: 'repspercent2007',
    title: 'Relationship Between the Number of Repetitions and Selected Percentages of 1RM',
    url: 'https://pubmed.ncbi.nlm.nih.gov/17194239/',
    type: 'study',
    note: 'Показує високу індивідуальну варіативність між %1RM і reps.',
  },
];

export const researchSummary = [
  'Core analytics у силовому вебсайті повинна будуватись навколо external load, internal load, performance response і weekly distribution of stress.',
  'Для MVP найсильніший стек: tonnage, intensity, weekly set volume, hard sets, sRPE load, estimated 1RM trend, monotony, strain, readiness layer.',
  'ACWR корисно тримати як optional watch metric, але не як main decision engine.',
  'Найкращий warning logic з’являється з комбінації signals: load spike + monotony growth + readiness drop + flat performance.',
  'Hybrid planning (%1RM + RPE/RIR + e1RM trend) практичніша за pure fixed-loading або pure subjective planning.',
];

export const keyMetrics: ResearchMetric[] = [
  {
    name: 'Volume Load / Tonnage',
    category: 'external load',
    definition: 'Сумарна робота через reps × load across sets.',
    purpose: 'Базова карта обсягу по вправі, сесії, тижню і блоку.',
    formula: 'Σ(reps × weight)',
    requiredData: 'exercise_id, set_reps, set_weight, session_date',
    limits: 'Без intensity та effort context може вводити в оману.',
    appUse: 'Weekly load charts, lift volume trends, block comparisons.',
    visualization: 'line chart, stacked bars, heatmap by lift',
    status: 'core',
    sources: ['acsm2009', 'weeklysets2017', 'hypertrophyvolume2017'],
  },
  {
    name: 'Relative Intensity',
    category: 'external load',
    definition: 'Вага сету відносно reference 1RM/e1RM для конкретної вправи.',
    purpose: 'Пояснює, чи тоннаж ріс через реальне навантаження.',
    formula: '(set load / reference 1RM) × 100',
    requiredData: 'set_weight, measured_1rm or e1rm, exercise_id',
    limits: 'Залежить від якості baseline; %1RM-to-reps relation індивідуальна.',
    appUse: 'Intensity zones, hard-set logic, wave design.',
    visualization: 'zone histogram, trend line, block heatmap',
    status: 'core',
    sources: ['acsm2009', 'repspercent2007'],
  },
  {
    name: 'Average Intensity',
    category: 'external load',
    definition: 'Середня інтенсивність, зважена по тоннажу або set volume.',
    purpose: 'Стислий signal про “важкість” сесії або тижня.',
    formula: 'Σ(%1RM × set volume) / Σ(set volume)',
    requiredData: 'set_weight, reps, reference_1rm',
    limits: 'Згладжує spikes і не показує distribution.',
    appUse: 'Weekly current panel, mesocycle comparison.',
    visualization: 'dual-axis line with tonnage, rolling average',
    status: 'core',
    sources: ['acsm2009', 'halson2014'],
  },
  {
    name: 'Weekly Set Volume',
    category: 'programming load',
    definition: 'Кількість робочих сетів за тиждень по lift / muscle / pattern.',
    purpose: 'Один із найпрактичніших dose-response indicators.',
    formula: 'count(working sets) by week and target',
    requiredData: 'session_date, set classification, exercise tags',
    limits: 'Потрібна чітка логіка working set / hard set.',
    appUse: 'Program builder targets, weekly compliance.',
    visualization: 'stacked weekly bars, matrix by movement pattern',
    status: 'core',
    sources: ['weeklysets2017', 'frequency2018'],
  },
  {
    name: 'Density',
    category: 'session structure',
    definition: 'Обсяг або тоннаж відносно тривалості сесії.',
    purpose: 'Показує time-pressure and fatigue cost of equal work.',
    formula: 'session tonnage / session duration',
    requiredData: 'session_duration, session_tonnage',
    limits: 'Груба метрика без rest interval data.',
    appUse: 'Session quality review, time-efficiency tracking.',
    visualization: 'scatter vs readiness, session trend line',
    status: 'core',
    sources: ['acsm2009', 'halson2014'],
  },
  {
    name: 'sRPE Load',
    category: 'internal load',
    definition: 'Внутрішній стрес через session RPE × duration.',
    purpose: 'Практичний польовий marker, коли немає lab metrics.',
    formula: 'session RPE × duration',
    requiredData: 'session_rpe, session_duration',
    limits: 'Потрібен чесний post-session RPE.',
    appUse: 'Weekly internal load, strain, monotony, warning system.',
    visualization: 'weekly bars, line trend, calendar load map',
    status: 'core',
    sources: ['halson2014', 'ioc2016'],
  },
  {
    name: 'Monotony',
    category: 'distribution metric',
    definition: 'Наскільки схожі щоденні навантаження всередині тижня.',
    purpose: 'Ловить “занадто плоскі” тижні навіть без рекордного total load.',
    formula: 'mean daily load / SD daily load',
    requiredData: 'daily load values within week',
    limits: 'Сильно залежить від обраного load variable.',
    appUse: 'High-stress week detection, deload review.',
    visualization: 'weekly line with caution band',
    status: 'core',
    sources: ['halson2014', 'ioc2016'],
  },
  {
    name: 'Strain',
    category: 'distribution metric',
    definition: 'Поєднання weekly load і monotony в одну stress score.',
    purpose: 'Швидкий compact indicator of stressful weeks.',
    formula: 'weekly load × monotony',
    requiredData: 'weekly load, monotony',
    limits: 'Heuristic, не абсолютна physiological truth.',
    appUse: 'Warning ledger, block comparisons.',
    visualization: 'weekly trend, threshold cards',
    status: 'core',
    sources: ['halson2014', 'ioc2016'],
  },
  {
    name: 'Estimated 1RM Trend',
    category: 'performance response',
    definition: 'Тренд прогнозованої максимальної сили на основі submaximal sets.',
    purpose: 'Один із найкращих outcome graphs для силового сайту.',
    formula: 'exercise-specific prediction equation',
    requiredData: 'set_weight, reps, optional RPE/RIR, formula_id',
    limits: 'Accuracy залежить від формули, rep range і exercise type.',
    appUse: 'Lift signal chart, plateau detection, block response.',
    visualization: 'trend line, rolling average, top-set markers',
    status: 'core',
    sources: ['acsm2009', 'velocity2024', 'repspercent2007'],
  },
  {
    name: 'RPE / RIR Exposure',
    category: 'autoregulation',
    definition: 'Розподіл роботи по subjective effort and proximity to failure.',
    purpose: 'Дає контекст до тоннажу й intensity when fatigue cost matters.',
    formula: 'distribution of sets by RPE or RIR bands',
    requiredData: 'set_rpe and/or set_rir',
    limits: 'Початківці часто неточно оцінюють RIR.',
    appUse: 'Hard-set counting, autoregulated planning.',
    visualization: 'zone distribution, scatter of RPE vs load',
    status: 'core',
    sources: ['autoreg2021', 'autoreg2025', 'rir2022'],
  },
  {
    name: 'Readiness / Recovery Composite',
    category: 'readiness',
    definition: 'Композит із sleep, soreness, stress, mood, motivation, recovery.',
    purpose: 'Потрібен для autoregulation layer і load-response interpretation.',
    formula: 'weighted or unweighted questionnaire composite',
    requiredData: 'sleep, soreness, stress, mood, motivation, optional HRV/bodyweight',
    limits: 'Пороги не можна робити універсальними.',
    appUse: 'Pre-session warning, readiness vs performance.',
    visualization: 'daily line, radar for current day',
    status: 'core',
    sources: ['halson2014', 'ioc2016'],
  },
  {
    name: 'Rolling Load Ratio',
    category: 'load dynamics',
    definition: 'Порівняння короткого rolling window з довшим baseline.',
    purpose: 'Дає signal про spikes або under-dosing.',
    formula: 'acute load / chronic load or EWMA variant',
    requiredData: 'time-series load, chosen window definitions',
    limits: 'Не використовувати як universal injury-risk oracle.',
    appUse: 'Spikes detection, block transitions.',
    visualization: 'rolling ratio chart, caution band',
    status: 'optional',
    sources: ['halson2014', 'acwr2020', 'ioc2016'],
  },
];

export const formulasTable: FormulaSpec[] = [
  {
    name: 'Volume Load',
    level: 'set -> session -> week',
    formula: 'Σ(reps × load)',
    use: 'Базова зовнішня метрика обсягу.',
    caveat: 'Без intensity та effort context неповна.',
    sources: ['acsm2009', 'weeklysets2017'],
  },
  {
    name: 'Weighted Average Intensity',
    level: 'session / week',
    formula: 'Σ(%1RM × set volume) / Σ(set volume)',
    use: 'Стислий signal загальної важкості.',
    caveat: 'Згладжує spikes.',
    sources: ['acsm2009'],
  },
  {
    name: 'Density',
    level: 'session',
    formula: 'session tonnage / duration',
    use: 'Часова стиснутість роботи.',
    caveat: 'Без rest data груба.',
    sources: ['halson2014'],
  },
  {
    name: 'sRPE Load',
    level: 'session / week',
    formula: 'session RPE × duration',
    use: 'Практичний internal-load marker.',
    caveat: 'Потрібен справжній session RPE.',
    sources: ['halson2014', 'ioc2016'],
  },
  {
    name: 'Monotony',
    level: 'week',
    formula: 'mean daily load / SD daily load',
    use: 'Ловить надто плоскі тижні.',
    caveat: 'Залежить від обраного load variable.',
    sources: ['halson2014', 'ioc2016'],
  },
  {
    name: 'Strain',
    level: 'week',
    formula: 'weekly load × monotony',
    use: 'Compact weekly stress marker.',
    caveat: 'Heuristic, не універсальний поріг.',
    sources: ['halson2014'],
  },
  {
    name: 'e1RM',
    level: 'set / exercise',
    formula: 'example: load × (1 + reps / 30)',
    use: 'Trend analysis для performance response.',
    caveat: 'Чутливий до rep range та formula choice.',
    sources: ['acsm2009', 'repspercent2007'],
  },
  {
    name: 'Coefficient of Variation',
    level: 'week / block',
    formula: '(SD / mean) × 100',
    use: 'Measure of stability for e1RM/readiness/load.',
    caveat: 'Потрібно достатньо repeated observations.',
    sources: ['halson2014'],
  },
  {
    name: 'Rolling Load Ratio',
    level: 'week / block',
    formula: 'acute rolling load / chronic rolling load',
    use: 'Watch metric for spikes.',
    caveat: 'Не головний risk engine.',
    sources: ['acwr2020', 'ioc2016'],
  },
];

export const periodizationModels: PeriodizationModel[] = [
  {
    name: 'Linear Periodization',
    principle: 'Поступове зниження reps і підвищення intensity across phases.',
    pros: 'Проста логіка, добра для peaking transitions.',
    cons: 'Менш гнучка для довгих mixed-goal blocks.',
    monitor: 'Volume load, average intensity, e1RM trend, readiness.',
    riskSignals: 'Інтенсивність росте, а performance flat; readiness down.',
    bestFor: 'Новачки, straightforward strength cycles.',
    evidence: 'stronger',
    sources: ['acsm2009', 'periodization2014'],
  },
  {
    name: 'Undulating Periodization',
    principle: 'Часті хвилі repetition/intensity/volume всередині тижня.',
    pros: 'Краще розносить stress exposures, зручна для mixed goals.',
    cons: 'Складніше програмувати і аналізувати.',
    monitor: 'Weekly distribution, monotony, hard sets by day, focus-lift trend.',
    riskSignals: 'Висока monotony despite “undulating” label.',
    bestFor: 'Інтермедіати, довші cycles.',
    evidence: 'stronger',
    sources: ['periodization2014', 'acsm2009'],
  },
  {
    name: 'Block Periodization',
    principle: 'Concentrated phases: accumulation -> transmutation -> realization.',
    pros: 'Добре працює для focused phases і peaking.',
    cons: 'Потребує сильного block-review analytics.',
    monitor: 'Block totals, focus-lift e1RM, readiness trend, monotony/strain.',
    riskSignals: 'Load spikes на стику блоків, поганий transfer.',
    bestFor: 'Досвідчені атлети, competition prep.',
    evidence: 'mixed',
    sources: ['acsm2009', 'halson2014'],
  },
  {
    name: 'Conjugate / Concurrent',
    principle: 'Паралельний розвиток кількох qualities з високою варіативністю.',
    pros: 'Lower monotony, висока варіативність стимулу.',
    cons: 'Важче стандартизувати і оцінювати transfer.',
    monitor: 'Movement balance, exercise rotation, heavy exposure density.',
    riskSignals: 'Max-effort density занадто висока, transfer слабкий.',
    bestFor: 'Advanced lifters, long off-season.',
    evidence: 'practice-heavy',
    sources: ['acsm2009'],
  },
  {
    name: 'Hypertrophy -> Strength -> Peaking',
    principle: 'Від higher volume до higher specificity and intensity.',
    pros: 'Логічна phase structure для силових атлетів.',
    cons: 'Потребує правильного taper і block transfer review.',
    monitor: 'Weekly sets, average intensity, e1RM slope, load ratio.',
    riskSignals: 'Поганий transfer між фазами, taper too late.',
    bestFor: 'Phase-based calendar and strength peaking.',
    evidence: 'stronger',
    sources: ['acsm2009', 'weeklysets2017', 'hypertrophyvolume2017'],
  },
  {
    name: 'Volume / Intensity Waves',
    principle: 'Плановані хвилі stress всередині блоку.',
    pros: 'Зручно для microcycle management і deload insertion.',
    cons: 'Легко декларувати хвилю, але не мати її в даних.',
    monitor: 'Tonnage, average intensity, hard sets, monotony, readiness.',
    riskSignals: 'Volume і intensity ростуть одночасно занадто довго.',
    bestFor: 'Load-management layer for many models.',
    evidence: 'mixed',
    sources: ['acsm2009', 'halson2014'],
  },
  {
    name: 'Autoregulated RPE/RIR Planning',
    principle: 'План задає effort targets, а не лише fixed loads.',
    pros: 'Краще адаптується до daily readiness.',
    cons: 'Сильна залежність від quality of RPE/RIR skill.',
    monitor: 'RPE distribution, session RPE, e1RM response, readiness mismatch.',
    riskSignals: 'RPE targets системно вище плану.',
    bestFor: 'Experienced lifters, variable schedules.',
    evidence: 'stronger',
    sources: ['autoreg2021', 'autoreg2025', 'rir2022'],
  },
  {
    name: '%1RM-based Planning',
    principle: 'Loads prescribed from measured or estimated 1RM tables.',
    pros: 'Прозоро і зручно для template programming.',
    cons: 'Індивідуальна variability між %1RM і reps висока.',
    monitor: 'Reference 1RM freshness, target vs achieved reps, RPE mismatch.',
    riskSignals: 'Planned % repeatedly overshoots target effort.',
    bestFor: 'Structured templates and novice/intermediate systems.',
    evidence: 'stronger',
    sources: ['acsm2009', 'repspercent2007'],
  },
];

export const architectureLevels: ArchitectureLevel[] = [
  {
    level: 'Set',
    store: 'reps, load, RPE, RIR, rest, tempo/ROM optional, exercise_id, timestamp',
    calculations: 'tonnage, relative intensity, e1RM candidate, hard-set flag',
    outputs: 'set card, effort heatmap, lift signal',
  },
  {
    level: 'Exercise in session',
    store: 'exercise order, movement pattern, muscle group, equipment, tags',
    calculations: 'exercise tonnage, top set, best e1RM, average intensity',
    outputs: 'lift breakdown, exercise trend',
  },
  {
    level: 'Workout / Session',
    store: 'duration, session RPE, notes, readiness inputs, phase tag',
    calculations: 'session tonnage, density, internal load, high-stress session detection',
    outputs: 'session card, readiness vs load, recent workouts',
  },
  {
    level: 'Week / Microcycle',
    store: 'week index, phase, planned targets, actual totals',
    calculations: 'weekly tonnage, weekly sets, monotony, strain, load ratio, balance',
    outputs: 'weekly current, diagnostics, warning ledger',
  },
  {
    level: 'Mesocycle / Block',
    store: 'block goal, dates, target lifts, deload markers',
    calculations: 'block delta, block response, stability CV, phase compliance',
    outputs: 'block snapshot, mesocycle report',
  },
  {
    level: 'Macrocycle',
    store: 'macro goal, test/competition dates, phase sequence',
    calculations: 'phase-to-phase progression, taper response, long-term trend',
    outputs: 'season dashboard, roadmap',
  },
];

export const databaseEntities: DatabaseEntity[] = [
  {
    entity: 'ExerciseDefinition',
    fields: 'name, movement_pattern, muscle_groups, equipment, competition_lift flag',
    reason: 'Потрібна основа для grouping by lift / muscle / pattern.',
  },
  {
    entity: 'WorkoutSet',
    fields: 'exercise_id, reps, load, RPE, RIR, rest, note, sequence',
    reason: 'Atomic layer для більшості analytics.',
  },
  {
    entity: 'WorkoutExercise',
    fields: 'workout_id, exercise_id, order, target_intent, notes',
    reason: 'Зв’язує catalog exercise і фактичний exposure.',
  },
  {
    entity: 'WorkoutSession',
    fields: 'date, duration, session_rpe, readiness_pre, notes, template_id, phase_id',
    reason: 'Основний контейнер для external + internal load.',
  },
  {
    entity: 'DailyReadiness',
    fields: 'sleep, soreness, stress, mood, motivation, bodyweight, optional HRV',
    reason: 'Потрібен для autoregulation і warning logic.',
  },
  {
    entity: 'WeekAggregate',
    fields: 'week_index, planned_load, actual_load, monotony, strain, load_ratio',
    reason: 'Precomputed weekly diagnostics роблять alerts дешевшими.',
  },
  {
    entity: 'BlockDefinition',
    fields: 'goal, phase_type, start_date, end_date, deload_rules, target_lifts',
    reason: 'Без block entity не буде periodization analytics.',
  },
  {
    entity: 'BlockReview',
    fields: 'block_id, response_score, e1RM_delta, compliance_score, fatigue_flags',
    reason: 'Закриває цикл plan -> execute -> review.',
  },
];

export const warningIndicators: WarningIndicator[] = [
  {
    signal: 'Load spike without performance response',
    logic: 'weekly load ratio rises, but e1RM trend flat or down',
    meaning: 'Навантаження росте, а продуктивність не відповідає',
    caveat: 'Краще дивитись 2-3 observations, а не один тиждень.',
  },
  {
    signal: 'High monotony + high strain',
    logic: 'monotony elevated and strain elevated in same week',
    meaning: 'Тиждень занадто стиснутий і recovery window слабкий',
    caveat: 'Поріг має бути individualized.',
  },
  {
    signal: 'Hard sets accumulate while readiness deteriorates',
    logic: 'hard-set count up, readiness composite down',
    meaning: 'Fatigue cost починає перевищувати adaptation value',
    caveat: 'Readiness score має бути стабільно зібраний.',
  },
  {
    signal: 'e1RM CV rises during “stable” block',
    logic: 'mean strength flat, but variability grows',
    meaning: 'Система стає менш стабільною до явного провалу середніх значень',
    caveat: 'Потрібно кілька repeated exposures одного lift.',
  },
  {
    signal: 'Planned %1RM repeatedly overshoots target RPE',
    logic: 'program says moderate, athlete reports much harder work',
    meaning: 'Reference 1RM stale або fatigue не врахована',
    caveat: 'Може бути й помилка в RPE skill.',
  },
  {
    signal: 'Failure proximity too frequent in accumulation blocks',
    logic: 'many 0-1 RIR sets during high-volume phase',
    meaning: 'Занадто дорога fatigue strategy for long blocks',
    caveat: 'Не абсолютне зло, але рідко оптимальний default.',
  },
];

export const chartRecommendations: ChartRecommendation[] = [
  {
    chart: 'Volume over time',
    question: 'Чи реально росте обсяг і де були jumps?',
    inputs: 'session tonnage, weekly tonnage',
    why: 'Базовий graph для навантаження і block transitions.',
  },
  {
    chart: 'Intensity over time',
    question: 'Чи тоннаж ріс за рахунок важкості?',
    inputs: 'average intensity, top-set intensity',
    why: 'Контекст до volume trends.',
  },
  {
    chart: 'Estimated 1RM trend',
    question: 'Чи покращується performance response?',
    inputs: 'lift-specific e1RM by date',
    why: 'Один з головних outcome graphs.',
  },
  {
    chart: 'Weekly load distribution',
    question: 'Як розподілений stress всередині мікроциклу?',
    inputs: 'daily internal or external load',
    why: 'Потрібно для monotony/strain interpretation.',
  },
  {
    chart: 'Readiness vs load',
    question: 'Що відбувається з recovery на фоні навантаження?',
    inputs: 'daily readiness, session load',
    why: 'Допомагає ловити early warning patterns.',
  },
  {
    chart: 'Hard sets by lift / muscle / pattern',
    question: 'Де реально лежить продуктивний stress?',
    inputs: 'hard-set classification by tags',
    why: 'Краще за голий тоннаж для programming review.',
  },
  {
    chart: 'Monotony / strain trend',
    question: 'Чи стали тижні надто пласкими і стресовими?',
    inputs: 'weekly monotony, weekly strain',
    why: 'Окремий risk dashboard layer.',
  },
  {
    chart: 'Upper/lower and push/pull balance',
    question: 'Чи не перекошений block distribution?',
    inputs: 'movement patterns, lift volume, hard sets',
    why: 'Добре працює як program-quality block.',
  },
  {
    chart: 'Plateau detection',
    question: 'Чи зупинився прогрес на focus lift?',
    inputs: 'rolling e1RM mean, variation, readiness, weekly load',
    why: 'Критично для deload or phase-shift logic.',
  },
  {
    chart: 'Deload recommendation panel',
    question: 'Чи є підстави зменшити stress?',
    inputs: 'load ratio, monotony, strain, readiness, e1RM drift',
    why: 'Один із найцінніших product blocks для користувача.',
  },
];

export const coreVsOptional = {
  core: [
    'set-level reps/load/RPE/RIR capture',
    'session tonnage and weighted intensity',
    'weekly set volume by lift and movement pattern',
    'session RPE and internal load',
    'estimated 1RM trend by key lifts',
    'monotony and strain',
    'readiness questionnaire',
    'warning logic based on combinations',
  ],
  optional: [
    'acute:chronic ratio variants and EWMA comparisons',
    'velocity-based estimation and velocity loss',
    'advanced exercise balance scoring',
    'competition peaking simulator',
    'RIR accuracy diagnostics',
    'experimental machine-learning warning scores',
  ],
  experimental: [
    'sensor-driven velocity layer without validated hardware',
    'global injury-risk score from one formula',
    'fully automated deload decisions without human override',
  ],
};

export const roadmap = {
  mvp: [
    'exercise catalog with movement patterns and muscle tags',
    'set logging with reps/load/RPE/RIR',
    'session fields: duration, session RPE, readiness, notes',
    'dashboard for volume, intensity, e1RM, hard sets, monotony, strain',
    'warning ledger with heuristic alerts',
    'program builder with %1RM + RPE hybrid targets',
  ],
  next: [
    'block templates and phase logic',
    'deload recommendation engine',
    'exercise balance diagnostics',
    'CSV/Excel export and block reports',
    'optional velocity and wearable integrations',
    'RIR skill calibration and custom thresholds',
  ],
};

export const finalRecommendations = [
  'Будуй core analytics навколо set-level truth, а не навколо загальних session summaries.',
  'Не роби один fatigue score. Краще комбінуй load, monotony, strain, readiness і performance response.',
  'Hybrid planning (%1RM + RPE/RIR + e1RM trend) сильніша за pure fixed-loading або pure subjective planning.',
  'Усі risk thresholds зберігай як coach-configurable heuristics, а не як абсолютну істину.',
  'Для MVP важливіше якісний data model і reliable calculations, ніж 50 красивих графіків.',
];
