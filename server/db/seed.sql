begin;

delete from program_draft_items;
delete from program_draft_days;
delete from recommendation_events;
delete from warning_events;
delete from same_load_drift_events;
delete from daily_readiness;
delete from weekly_metrics;
delete from rules;
delete from exercise_pattern_map;
delete from exercise_muscle_map;
delete from exercises;
delete from exercise_families;
delete from movement_patterns;
delete from muscles;
delete from athletes;

insert into athletes (id, display_name, primary_goal, training_age_months, bodyweight_kg)
values ('athlete_demo', 'Демо атлет', 'strength', 48, 88.50);

insert into muscles (key, name_uk, sort_order) values
  ('chest', 'Груди', 1),
  ('front_delts', 'Передні дельти', 2),
  ('triceps', 'Трицепс', 3),
  ('quads', 'Квадрицепс', 4),
  ('glutes', 'Сідниці', 5),
  ('hamstrings', 'Біцепс стегна', 6),
  ('adductors', 'Привідні', 7),
  ('erectors', 'Розгиначі спини', 8),
  ('lats', 'Найширші', 9),
  ('upper_back', 'Верх спини', 10),
  ('rear_delts', 'Задні дельти', 11),
  ('biceps', 'Біцепс', 12),
  ('forearms', 'Передпліччя', 13);

insert into movement_patterns (key, name_uk, parent_key) values
  ('horizontal_press', 'Горизонтальний жим', null),
  ('elbow_extension', 'Розгинання ліктя', null),
  ('squat_knee_dominant', 'Колінно-домінантне присідання', null),
  ('hinge_hip_dominant', 'Тазово-домінантний хінж', null),
  ('carry', 'Утримання / хват', null),
  ('vertical_pull', 'Вертикальна тяга', null),
  ('horizontal_pull', 'Горизонтальна тяга', null),
  ('lunge_split_squat', 'Спліт-присідання / випад', null);

insert into exercise_families (key, name_uk) values
  ('bench_press', 'Жим лежачи'),
  ('back_squat', 'Присідання зі штангою'),
  ('deadlift', 'Тяга'),
  ('weighted_pull_up', 'Підтягування з вагою'),
  ('row', 'Гребкові тяги'),
  ('split_squat', 'Спліт-присідання'),
  ('pulldown', 'Вертикальні тяги');

insert into exercises (
  key, family_key, canonical_exercise_key, parent_exercise_key, name_uk,
  equipment_type, laterality, load_model, compare_scope,
  supports_e1rm, supports_percent_e1rm, bodyweight_coeff, inheritance_mode, basis
) values
  ('barbell_flat_bench_press', 'bench_press', 'barbell_flat_bench_press', null, 'Жим лежачи зі штангою', 'barbell', 'bilateral', 'external_total', 'canonical_lineage', true, true, null, 'inherit_all', 'practice_backed'),
  ('close_grip_barbell_bench_press', 'bench_press', 'barbell_flat_bench_press', 'barbell_flat_bench_press', 'Жим лежачи вузьким хватом', 'barbell', 'bilateral', 'external_total', 'canonical_lineage', true, true, null, 'inherit_and_override', 'practice_backed'),
  ('high_bar_back_squat', 'back_squat', 'high_bar_back_squat', null, 'Присідання high-bar', 'barbell', 'bilateral', 'external_total', 'canonical_lineage', true, true, null, 'inherit_all', 'practice_backed'),
  ('conventional_deadlift', 'deadlift', 'conventional_deadlift', null, 'Класична станова тяга', 'barbell', 'bilateral', 'external_total', 'canonical_lineage', true, true, null, 'inherit_all', 'practice_backed'),
  ('weighted_pull_up', 'weighted_pull_up', 'weighted_pull_up', null, 'Підтягування з додатковою вагою', 'bodyweight', 'bilateral', 'bodyweight_plus_external', 'canonical_lineage', true, true, 1.00, 'inherit_all', 'practice_backed'),
  ('chest_supported_row', 'row', 'chest_supported_row', null, 'Тяга в упорі грудьми', 'machine', 'bilateral', 'machine_stack', 'variant_only', false, false, null, 'inherit_all', 'practice_backed'),
  ('bulgarian_split_squat', 'split_squat', 'bulgarian_split_squat', null, 'Болгарський спліт-присід', 'dumbbell', 'unilateral', 'external_total', 'variant_only', false, false, null, 'inherit_all', 'practice_backed'),
  ('wide_grip_lat_pulldown', 'pulldown', 'wide_grip_lat_pulldown', null, 'Вертикальна тяга широким хватом', 'machine', 'bilateral', 'machine_stack', 'variant_only', false, false, null, 'inherit_all', 'practice_backed');

insert into exercise_muscle_map (exercise_key, muscle_key, coeff, role, basis) values
  ('barbell_flat_bench_press', 'chest', 1.00, 'primary', 'practice_backed'),
  ('barbell_flat_bench_press', 'triceps', 0.50, 'secondary', 'practice_backed'),
  ('barbell_flat_bench_press', 'front_delts', 0.50, 'secondary', 'practice_backed'),
  ('close_grip_barbell_bench_press', 'chest', 0.75, 'primary', 'practice_backed'),
  ('close_grip_barbell_bench_press', 'triceps', 0.75, 'primary', 'practice_backed'),
  ('close_grip_barbell_bench_press', 'front_delts', 0.50, 'secondary', 'practice_backed'),
  ('high_bar_back_squat', 'quads', 1.00, 'primary', 'practice_backed'),
  ('high_bar_back_squat', 'glutes', 0.75, 'primary', 'practice_backed'),
  ('high_bar_back_squat', 'adductors', 0.50, 'secondary', 'heuristic_only'),
  ('high_bar_back_squat', 'erectors', 0.25, 'stabilizer', 'practice_backed'),
  ('conventional_deadlift', 'glutes', 0.75, 'primary', 'practice_backed'),
  ('conventional_deadlift', 'hamstrings', 0.75, 'primary', 'practice_backed'),
  ('conventional_deadlift', 'erectors', 0.75, 'primary', 'practice_backed'),
  ('conventional_deadlift', 'forearms', 0.25, 'stabilizer', 'heuristic_only'),
  ('weighted_pull_up', 'lats', 1.00, 'primary', 'practice_backed'),
  ('weighted_pull_up', 'biceps', 0.50, 'secondary', 'practice_backed'),
  ('weighted_pull_up', 'upper_back', 0.50, 'secondary', 'practice_backed'),
  ('chest_supported_row', 'upper_back', 1.00, 'primary', 'practice_backed'),
  ('chest_supported_row', 'lats', 0.75, 'primary', 'practice_backed'),
  ('chest_supported_row', 'rear_delts', 0.50, 'secondary', 'practice_backed'),
  ('bulgarian_split_squat', 'quads', 0.75, 'primary', 'practice_backed'),
  ('bulgarian_split_squat', 'glutes', 0.75, 'primary', 'practice_backed'),
  ('bulgarian_split_squat', 'adductors', 0.25, 'secondary', 'heuristic_only'),
  ('wide_grip_lat_pulldown', 'lats', 1.00, 'primary', 'practice_backed'),
  ('wide_grip_lat_pulldown', 'biceps', 0.50, 'secondary', 'practice_backed');

insert into exercise_pattern_map (exercise_key, pattern_key, coeff, role, basis) values
  ('barbell_flat_bench_press', 'horizontal_press', 1.00, 'primary', 'practice_backed'),
  ('barbell_flat_bench_press', 'elbow_extension', 0.25, 'stabilizer', 'heuristic_only'),
  ('close_grip_barbell_bench_press', 'horizontal_press', 1.00, 'primary', 'practice_backed'),
  ('close_grip_barbell_bench_press', 'elbow_extension', 0.50, 'secondary', 'practice_backed'),
  ('high_bar_back_squat', 'squat_knee_dominant', 1.00, 'primary', 'practice_backed'),
  ('high_bar_back_squat', 'hinge_hip_dominant', 0.25, 'stabilizer', 'heuristic_only'),
  ('conventional_deadlift', 'hinge_hip_dominant', 1.00, 'primary', 'practice_backed'),
  ('conventional_deadlift', 'carry', 0.25, 'stabilizer', 'heuristic_only'),
  ('weighted_pull_up', 'vertical_pull', 1.00, 'primary', 'practice_backed'),
  ('chest_supported_row', 'horizontal_pull', 1.00, 'primary', 'practice_backed'),
  ('bulgarian_split_squat', 'lunge_split_squat', 1.00, 'primary', 'practice_backed'),
  ('bulgarian_split_squat', 'squat_knee_dominant', 0.50, 'secondary', 'heuristic_only'),
  ('wide_grip_lat_pulldown', 'vertical_pull', 1.00, 'primary', 'practice_backed');

insert into rules (
  id, category, title_uk, basis, severity, base_confidence, required_inputs,
  condition_json, action_json, priority, conflict_resolution, cooldown_hours, repeat_policy, enabled
) values
  (
    'W01_accumulated_fatigue_perf', 'warning', 'Накопичення втоми через просідання сили', 'practice_backed', 'high', 'high',
    array['e1RM', 'same_load_rpe_drift'],
    '{"all":[{"delta":{"metric":"e1rm_main_lift","compareTo":"previous","op":"<=","value":-2}},{"count":{"metric":"same_load_rpe_drift_ge_1_0","window":"14d","op":">=","value":2}}]}'::jsonb,
    '[{"type":"open_warning","code":"accumulated_fatigue","status":"warning"},{"type":"adjust_volume_pct","target":"accessories","value":-0.2},{"type":"set_failure_cap","value":0}]'::jsonb,
    95, 'safety_first', 72, 'on_severity_increase', true
  ),
  (
    'W03_monotony_strain_high', 'warning', 'Перевантажений і занадто плаский мікроцикл', 'practice_backed', 'warning', 'medium',
    array['session_srpe_load', 'monotony', 'strain'],
    '{"all":[{"metric":{"metric":"monotony_7d","op":">","value":2}},{"metric":{"metric":"strain_percentile_12w","op":">=","value":90}}]}'::jsonb,
    '[{"type":"open_warning","code":"high_stress_week","status":"warning"},{"type":"pin_recommendation","code":"reduce_accessory_volume","priority":82}]'::jsonb,
    82, 'highest_priority', 72, 'on_state_change', true
  ),
  (
    'W08_program_imbalance_push_pull', 'warning', 'Дисбаланс push/pull', 'heuristic_only', 'watch', 'medium',
    array['movement_pattern_credits'],
    '{"metric":{"metric":"push_pull_ratio_14d","op":"<","value":0.75}}'::jsonb,
    '[{"type":"open_warning","code":"balance_issue","status":"watch"},{"type":"pin_recommendation","code":"rebalance_patterns","priority":55}]'::jsonb,
    55, 'highest_priority', 168, 'once_per_week', true
  ),
  (
    'W10_deload_required', 'warning', 'Потрібен deload', 'practice_backed', 'critical', 'medium',
    array['warnings', 'strain', 'e1RM_slope_28d'],
    '{"any":[{"all":[{"metric":{"metric":"accumulated_fatigue_open","op":"=","value":true}},{"count":{"metric":"bad_main_lift_exposure","window":"14d","op":">=","value":2}}]},{"all":[{"metric":{"metric":"strain_percentile_12w","op":">=","value":90}},{"metric":{"metric":"e1rm_slope_28d","op":"<=","value":0}}]}]}'::jsonb,
    '[{"type":"set_program_state","value":"DELOAD"},{"type":"adjust_volume_pct","target":"accessories","value":-0.4},{"type":"set_failure_cap","value":0}]'::jsonb,
    100, 'safety_first', 168, 'on_state_change', true
  ),
  (
    'P01_top_set_autoregulate', 'progression', 'Autoregulation топ-сету', 'practice_backed', 'info', 'high',
    array['top_set_load', 'top_set_reps', 'top_set_rpe', 'target_rpe'],
    '{"metric":{"metric":"actual_top_set_rpe_delta","op":">","value":1}}'::jsonb,
    '[{"type":"adjust_intensity_pct","target":"exercise","value":-0.025}]'::jsonb,
    92, 'safety_first', 0, 'every_eval_window', true
  ),
  (
    'P09_apply_deload', 'progression', 'Застосувати deload-шаблон', 'practice_backed', 'critical', 'high',
    array['program_state'],
    '{"metric":{"metric":"program_state","op":"=","value":"DELOAD"}}'::jsonb,
    '[{"type":"adjust_volume_pct","target":"main_lifts","value":-0.2},{"type":"adjust_volume_pct","target":"accessories","value":-0.45},{"type":"set_failure_cap","value":0}]'::jsonb,
    99, 'safety_first', 168, 'once_per_week', true
  );

insert into weekly_metrics (
  athlete_id, week_start, week_label, volume_load, srpe_load, monotony, strain,
  bench_e1rm, squat_e1rm, deadlift_e1rm, pullup_e1rm,
  chest_sets, back_sets, legs_sets, shoulders_sets, arms_sets,
  intensity_z1, intensity_z2, intensity_z3, intensity_z4, intensity_z5,
  push_pull_ratio, squat_hinge_ratio, upper_lower_ratio, specificity_share, adherence, weekly_hard_sets
) values
  ('athlete_demo', '2026-02-02', 'W1', 10820, 1820, 1.38, 2511, 118, 162, 199, 49, 11, 12, 15, 6, 5, 8, 18, 12, 6, 2, 0.93, 1.19, 0.97, 0.42, 0.84, 35),
  ('athlete_demo', '2026-02-09', 'W2', 11260, 1940, 1.52, 2949, 119, 164, 201, 50, 11, 13, 16, 6, 6, 8, 17, 13, 7, 2, 0.90, 1.24, 0.95, 0.41, 0.86, 36),
  ('athlete_demo', '2026-02-16', 'W3', 11890, 2070, 1.67, 3457, 120, 166, 202, 52, 12, 13, 17, 6, 6, 7, 16, 14, 8, 3, 0.88, 1.29, 0.93, 0.41, 0.88, 38),
  ('athlete_demo', '2026-02-23', 'W4', 12100, 2140, 1.74, 3724, 121, 165, 202, 52, 12, 14, 18, 7, 6, 7, 16, 14, 8, 3, 0.86, 1.31, 0.92, 0.40, 0.89, 39),
  ('athlete_demo', '2026-03-02', 'W5', 12320, 2210, 1.86, 4111, 121, 164, 201, 53, 12, 14, 18, 7, 6, 6, 15, 13, 10, 4, 0.82, 1.35, 0.91, 0.40, 0.91, 40),
  ('athlete_demo', '2026-03-09', 'W6', 12740, 2340, 2.04, 4773, 120, 162, 200, 53, 12, 13, 19, 7, 6, 6, 14, 13, 11, 4, 0.78, 1.41, 0.90, 0.39, 0.92, 41),
  ('athlete_demo', '2026-03-16', 'W7', 12910, 2420, 2.18, 5276, 120, 160, 198, 52, 11, 12, 20, 6, 5, 5, 13, 13, 12, 5, 0.71, 1.44, 0.88, 0.39, 0.92, 38),
  ('athlete_demo', '2026-03-23', 'W8', 11380, 1860, 1.48, 2753, 119, 159, 197, 52, 8, 10, 11, 5, 4, 9, 14, 9, 5, 1, 0.79, 1.31, 0.85, 0.43, 0.90, 26);

insert into daily_readiness (athlete_id, day, score, z_score) values
  ('athlete_demo', '2026-02-26', 77, 0.50),
  ('athlete_demo', '2026-02-27', 79, 0.80),
  ('athlete_demo', '2026-02-28', 76, 0.30),
  ('athlete_demo', '2026-03-01', 74, 0.10),
  ('athlete_demo', '2026-03-02', 78, 0.70),
  ('athlete_demo', '2026-03-03', 75, 0.20),
  ('athlete_demo', '2026-03-04', 73, -0.10),
  ('athlete_demo', '2026-03-05', 72, -0.20),
  ('athlete_demo', '2026-03-06', 74, 0.00),
  ('athlete_demo', '2026-03-07', 71, -0.40),
  ('athlete_demo', '2026-03-08', 70, -0.60),
  ('athlete_demo', '2026-03-09', 68, -0.90),
  ('athlete_demo', '2026-03-10', 69, -0.70),
  ('athlete_demo', '2026-03-11', 67, -1.00),
  ('athlete_demo', '2026-03-12', 66, -1.20),
  ('athlete_demo', '2026-03-13', 68, -0.80),
  ('athlete_demo', '2026-03-14', 67, -1.00),
  ('athlete_demo', '2026-03-15', 65, -1.30),
  ('athlete_demo', '2026-03-16', 64, -1.40),
  ('athlete_demo', '2026-03-17', 63, -1.50),
  ('athlete_demo', '2026-03-18', 61, -1.80),
  ('athlete_demo', '2026-03-19', 62, -1.60),
  ('athlete_demo', '2026-03-20', 64, -1.20),
  ('athlete_demo', '2026-03-21', 60, -1.90),
  ('athlete_demo', '2026-03-22', 58, -2.10),
  ('athlete_demo', '2026-03-23', 59, -1.80),
  ('athlete_demo', '2026-03-24', 61, -1.40),
  ('athlete_demo', '2026-03-25', 63, -1.10);

insert into same_load_drift_events (id, athlete_id, week_label, label_uk, value) values
  ('drift_01', 'athlete_demo', 'W2', 'Жим 5x5 @ 92.5 кг', 0.10),
  ('drift_02', 'athlete_demo', 'W3', 'Жим 5x5 @ 92.5 кг', 0.30),
  ('drift_03', 'athlete_demo', 'W4', 'Жим 5x5 @ 92.5 кг', 0.60),
  ('drift_04', 'athlete_demo', 'W5', 'Присід 4x4 @ 132.5 кг', 0.80),
  ('drift_05', 'athlete_demo', 'W6', 'Присід 4x4 @ 132.5 кг', 1.00),
  ('drift_06', 'athlete_demo', 'W7', 'Присід 4x4 @ 132.5 кг', 1.20),
  ('drift_07', 'athlete_demo', 'W7', 'Станова 3x3 @ 167.5 кг', 1.10),
  ('drift_08', 'athlete_demo', 'W8', 'Станова 3x3 @ 167.5 кг', 0.40);

insert into warning_events (
  id, athlete_id, rule_id, title_uk, severity, confidence, basis, entity_label_uk,
  trigger_summary_uk, recommended_action_uk, metric_snapshot, status
) values
  (
    'warn_01', 'athlete_demo', 'W10_deload_required', 'Рекомендовано deload', 'critical', 'medium', 'practice_backed',
    'Наступний мікроцикл',
    'Просідання сили, падіння readiness і висока структурна втома збіглися в одному вікні рішень.',
    'Перевести наступний тиждень у DELOAD: обсяг main lifts -20%, аксесуари -40..60%, відмову прибрати.',
    '[{"label":"Низькі readiness-дні","value":"2 з останніх 3"},{"label":"Стан програми","value":"DELOAD candidate"}]'::jsonb,
    'open'
  ),
  (
    'warn_02', 'athlete_demo', 'W01_accumulated_fatigue_perf', 'Накопичення втоми у lower-body strength work', 'high', 'high', 'practice_backed',
    'Присідання / станова',
    'e1RM знижується на повторних експозиціях, а same-load difficulty drift зростає.',
    'Зменшити аксесуарний обсяг на 20-30%, залишити heavy skill exposure, прибрати відмову.',
    '[{"label":"Squat e1RM delta","value":"-3.0%"},{"label":"Deadlift e1RM delta","value":"-1.5%"},{"label":"Drift count","value":"3 експозиції >= +1.0 RPE"}]'::jsonb,
    'open'
  ),
  (
    'warn_03', 'athlete_demo', 'W03_monotony_strain_high', 'Перевантажена структура тижня', 'warning', 'medium', 'practice_backed',
    'Поточний мікроцикл',
    'Розподіл навантаження став занадто пласким, а strain тримається біля верхньої межі власного baseline.',
    'Розбити стрес, зменшити accessory density і не йти в ще один build week.',
    '[{"label":"Monotony","value":"2.18"},{"label":"Strain","value":"5276"},{"label":"Percentile","value":"92nd"}]'::jsonb,
    'open'
  ),
  (
    'warn_04', 'athlete_demo', 'W08_program_imbalance_push_pull', 'Недостатній pulling volume', 'watch', 'medium', 'heuristic_only',
    'Баланс верхнього плечового поясу',
    'Push volume вже випереджає pull volume, що погіршує support capacity і баланс патернів.',
    'Додати 3-5 hard sets горизонтальної або вертикальної тяги перед новим приростом жимового обсягу.',
    '[{"label":"Push/Pull ratio","value":"0.71"},{"label":"Specificity share","value":"39%"}]'::jsonb,
    'open'
  );

insert into recommendation_events (
  id, athlete_id, rule_id, title_uk, priority, confidence, basis, scope,
  action_summary_uk, predicted_impact_uk, status
) values
  (
    'rec_01', 'athlete_demo', 'P09_apply_deload', 'Застосувати deload-шаблон на наступний тиждень',
    100, 'high', 'practice_backed', 'next_week',
    'Знизити аксесуарний обсяг на 45%, тримати main lifts на 82-85% e1RM, не використовувати failure work.',
    'Поверне readiness без втрати специфічності основних підйомів.',
    'open'
  ),
  (
    'rec_02', 'athlete_demo', 'W01_accumulated_fatigue_perf', 'Прибрати зайву lower-body fatigue',
    90, 'high', 'practice_backed', 'next_week',
    'Зняти один квадрицепсовий аксесуар, урізати RDL volume і залишити лише одну важку squat exposure.',
    'Зменшить втому без втрати технічної частоти.',
    'open'
  ),
  (
    'rec_03', 'athlete_demo', 'W08_program_imbalance_push_pull', 'Вирівняти push/pull баланс',
    65, 'medium', 'heuristic_only', 'block',
    'Додати chest-supported row і замінити один pressing accessory слот на upper-back work.',
    'Покращить pattern balance і толерантність плеча в межах блоку.',
    'open'
  );

insert into program_draft_days (id, athlete_id, source, sequence, day_code, label_uk, stress, delta_uk) values
  ('day_current_1', 'athlete_demo', 'current', 1, 'Mon', 'Низ тіла / сила', 'high', null),
  ('day_current_2', 'athlete_demo', 'current', 2, 'Tue', 'Верх тіла / сила', 'high', null),
  ('day_current_3', 'athlete_demo', 'current', 3, 'Thu', 'Низ тіла / обсяг', 'high', null),
  ('day_current_4', 'athlete_demo', 'current', 4, 'Sat', 'Верх тіла / обсяг', 'medium', null),
  ('day_next_1', 'athlete_demo', 'next', 1, 'Mon', 'Низ тіла / deload', 'medium', 'Backoff volume -20%, аксесуари -45%'),
  ('day_next_2', 'athlete_demo', 'next', 2, 'Tue', 'Верх тіла / deload', 'medium', 'Failure cap 0, баланс pull покращено'),
  ('day_next_3', 'athlete_demo', 'next', 3, 'Thu', 'Низ тіла / recovery', 'low', 'Axial load знижений'),
  ('day_next_4', 'athlete_demo', 'next', 4, 'Sat', 'Верх тіла / recovery', 'low', 'Щільність сесії знижена');

insert into program_draft_items (id, day_id, sequence, description_uk) values
  ('item_001', 'day_current_1', 1, 'Присідання high-bar: 1 top set + 4x4 backoff'),
  ('item_002', 'day_current_1', 2, 'Pause Squat: 3x3 @ RPE 7'),
  ('item_003', 'day_current_1', 3, 'Romanian Deadlift: 4x6'),
  ('item_004', 'day_current_1', 4, 'Leg Press: 3x10'),
  ('item_005', 'day_current_2', 1, 'Жим лежачи: 1 top set + 5x5'),
  ('item_006', 'day_current_2', 2, 'Жим вузьким хватом: 4x6'),
  ('item_007', 'day_current_2', 3, 'Підтягування з вагою: 4x5'),
  ('item_008', 'day_current_2', 4, 'Seated Cable Row: 4x8'),
  ('item_009', 'day_current_3', 1, 'Станова тяга: 5x3'),
  ('item_010', 'day_current_3', 2, 'Болгарський спліт-присід: 4x8'),
  ('item_011', 'day_current_3', 3, 'Leg Curl: 4x10'),
  ('item_012', 'day_current_3', 4, 'Back Extension: 3x12'),
  ('item_013', 'day_current_4', 1, 'Жим лежачи: 4x6'),
  ('item_014', 'day_current_4', 2, 'Incline DB Press: 3x10'),
  ('item_015', 'day_current_4', 3, 'Lat Pulldown: 3x10'),
  ('item_016', 'day_current_4', 4, 'Lateral Raise: 4x15'),
  ('item_017', 'day_next_1', 1, 'Присідання high-bar: 1x3 @ 84% + 2x3 backoff'),
  ('item_018', 'day_next_1', 2, 'Romanian Deadlift: 2x5 @ RPE 6'),
  ('item_019', 'day_next_1', 3, 'Leg Press прибрано'),
  ('item_020', 'day_next_2', 1, 'Жим лежачи: 1x3 @ 82% + 2x4'),
  ('item_021', 'day_next_2', 2, 'Підтягування з вагою: 3x4 @ RPE 7'),
  ('item_022', 'day_next_2', 3, 'Тяга в упорі грудьми: 3x8 додано'),
  ('item_023', 'day_next_3', 1, 'Станова тяга: 3x2 @ 80%'),
  ('item_024', 'day_next_3', 2, 'Болгарський спліт-присід: 2x8'),
  ('item_025', 'day_next_3', 3, 'Leg Curl: 2x10'),
  ('item_026', 'day_next_4', 1, 'Жим лежачи: 3x5 @ RPE 6'),
  ('item_027', 'day_next_4', 2, 'Lat Pulldown: 3x8'),
  ('item_028', 'day_next_4', 3, 'Rear Delt Fly: 2x15');

commit;
