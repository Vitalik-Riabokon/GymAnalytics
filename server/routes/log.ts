import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { createRecomputeScheduler } from '../analytics/engine';

/**
 * API запису тренування з телефона.
 *
 * Модель синхронізації: id створює клієнт (uuid), кожен запис надсилається як
 * PUT /api/log/<entity>/:id = upsert. Повтор того самого запиту безпечний, тож
 * офлайн-черга на телефоні може просто відправляти все ще раз. Видалення м'яке.
 * Конфлікти поки що "останній запис перемагає".
 */

// Поки немає авторизації, працюємо з одним демо-атлетом, як і решта API.
const ATHLETE_ID = 'athlete_demo';

const uuid = z.uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const timestamp = z.string().datetime({ offset: true });
const setRole = z.enum(['warmup', 'top', 'backoff', 'working', 'amrap', 'drop', 'cluster']);

const sessionBody = z.object({
  plannedSessionId: uuid.nullish(),
  localDate: isoDate,
  startedAt: timestamp.nullish(),
  endedAt: timestamp.nullish(),
  durationMin: z.number().int().min(1).max(600).nullish(),
  sessionRpe: z.number().min(0).max(10).nullish(),
  bodyweightKg: z.number().min(20).max(400).nullish(),
  title: z.string().max(200).nullish(),
  status: z.enum(['in_progress', 'completed', 'abandoned']),
  notes: z.string().max(4000).nullish(),
});

const sessionExerciseBody = z.object({
  sessionId: uuid,
  exerciseKey: z.string().min(1).max(120),
  plannedExerciseId: uuid.nullish(),
  sequence: z.number().int().min(1).max(100),
  notes: z.string().max(2000).nullish(),
});

const setBody = z.object({
  sessionExerciseId: uuid,
  plannedSetId: uuid.nullish(),
  setIndex: z.number().int().min(1).max(100),
  setRole: setRole.default('working'),
  loadKg: z.number().min(0).max(1000),
  reps: z.number().int().min(0).max(100),
  rpe: z.number().min(1).max(10).nullish(),
  rir: z.number().min(0).max(10).nullish(),
  reachedFailure: z.boolean().default(false),
  restBeforeSec: z.number().int().min(0).max(3600).nullish(),
  isCompleted: z.boolean().default(true),
  completedAt: timestamp.nullish(),
  notes: z.string().max(2000).nullish(),
});

const scale = z.number().int().min(1).max(5).nullish();
const readinessBody = z.object({
  sleepQuality: scale,
  sleepHours: z.number().min(0).max(16).nullish(),
  energy: scale,
  soreness: scale,
  stress: scale,
  motivation: scale,
  restingHr: z.number().int().min(25).max(150).nullish(),
  bodyweightKg: z.number().min(20).max(400).nullish(),
  notes: z.string().max(2000).nullish(),
});

type DbError = Error & { code?: string; constraint?: string };

function sendDbError(reply: FastifyReply, error: unknown) {
  const err = error as DbError;
  // 23503 = порушено зовнішній ключ: батьківський запис ще не дійшов (черга не по порядку)
  if (err.code === '23503') {
    return reply.code(409).send({ error: 'parent_missing', detail: err.constraint });
  }
  if (err.code === '23514' || err.code === '22P02') {
    return reply.code(422).send({ error: 'invalid_value', detail: err.constraint ?? err.message });
  }
  throw error;
}

function parseOr422<T>(schema: z.ZodType<T>, value: unknown, reply: FastifyReply): T | null {
  const result = schema.safeParse(value);
  if (!result.success) {
    void reply.code(422).send({ error: 'validation', issues: result.error.issues });
    return null;
  }
  return result.data;
}

function parseId(params: unknown, reply: FastifyReply) {
  const id = (params as { id?: string }).id;
  const result = uuid.safeParse(id);
  if (!result.success) {
    void reply.code(400).send({ error: 'bad_id' });
    return null;
  }
  return result.data;
}

interface SetHistoryRow {
  session_id: string;
  local_date: string;
  exercise_key: string;
  set_index: number;
  set_role: string;
  load_kg: string;
  reps: number;
  rpe: string | null;
  rir: string | null;
}

/** Останні N сесій по кожній вправі (для підказки "минулого разу"). */
async function loadHistory(pool: Pool, exerciseKeys: string[], sessionsPerExercise = 1, excludeSessionId?: string) {
  if (exerciseKeys.length === 0) {
    return {} as Record<string, { date: string; sets: { load: number; reps: number; rpe: number | null; rir: number | null; role: string }[] }[]>;
  }

  const { rows } = await pool.query<SetHistoryRow>(
    `
      with ranked as (
        select se.exercise_key, s.id as session_id, s.local_date,
               dense_rank() over (partition by se.exercise_key order by s.local_date desc, s.started_at desc nulls last, s.id) as rnk
        from session_exercises se
        join training_sessions s on s.id = se.session_id
        where s.athlete_id = $1 and s.deleted_at is null and se.deleted_at is null
          and s.status <> 'abandoned' and se.exercise_key = any($2::text[])
          and ($4::uuid is null or s.id <> $4::uuid)
      )
      select r.session_id, to_char(r.local_date, 'YYYY-MM-DD') as local_date, r.exercise_key,
             ts.set_index, ts.set_role, ts.load_kg, ts.reps, ts.rpe, ts.rir
      from ranked r
      join session_exercises se on se.session_id = r.session_id and se.exercise_key = r.exercise_key and se.deleted_at is null
      join training_sets ts on ts.session_exercise_id = se.id and ts.deleted_at is null and ts.is_completed
      where r.rnk <= $3
      order by r.exercise_key, r.local_date desc, ts.set_index
    `,
    [ATHLETE_ID, exerciseKeys, sessionsPerExercise, excludeSessionId ?? null],
  );

  const out: Record<string, { date: string; sets: { load: number; reps: number; rpe: number | null; rir: number | null; role: string }[] }[]> = {};
  for (const row of rows) {
    const list = (out[row.exercise_key] ??= []);
    let entry = list.find((item) => item.date === row.local_date);
    if (!entry) {
      entry = { date: row.local_date, sets: [] };
      list.push(entry);
    }
    entry.sets.push({
      load: Number(row.load_kg),
      reps: row.reps,
      rpe: row.rpe === null ? null : Number(row.rpe),
      rir: row.rir === null ? null : Number(row.rir),
      role: row.set_role,
    });
  }
  return out;
}

export async function registerLogRoutes(app: FastifyInstance, pool: Pool) {
  // Після кожного успішного запису — відкладений перерахунок метрик атлета.
  // Серія підходів за кілька секунд дає один перерахунок; телефон на нього не чекає.
  const recompute = createRecomputeScheduler(pool, (msg, err) =>
    err ? app.log.error({ err }, msg) : app.log.info(msg),
  );
  app.addHook('onResponse', async (request, reply) => {
    if (
      (request.method === 'PUT' || request.method === 'DELETE') &&
      request.url.startsWith('/api/log/') &&
      reply.statusCode < 300
    ) {
      recompute.schedule(ATHLETE_ID);
    }
  });

  // -------------------------------------------------------------------------
  // Читання
  // -------------------------------------------------------------------------

  /** Усе, що потрібно телефону для старту: вправи, налаштування, що робити далі. */
  app.get('/api/log/bootstrap', async (request) => {
    // "Сьогодні" беремо з телефона (часовий пояс атлета), а не з сервера
    const todayParam = isoDate.safeParse((request.query as { today?: string }).today);
    const today = todayParam.success ? todayParam.data : null;
    const [exercises, settings, athlete, planned, recent, active, readinessToday] = await Promise.all([
      pool.query(`
        select key, name_uk, equipment_type, laterality, load_model, supports_e1rm, family_key
        from exercises order by family_key, name_uk
      `),
      pool.query(
        `select load_increment_kg, hard_set_max_rir, e1rm_max_reps, unit_system
         from athlete_settings where athlete_id = $1`,
        [ATHLETE_ID],
      ),
      pool.query(`select display_name, bodyweight_kg from athletes where id = $1`, [ATHLETE_ID]),
      // Заплановані, але ще не виконані сесії; якщо все виконано — сесії останнього тижня як шаблони
      pool.query(
        `
          with candidates as (
            select ps.id, ps.label, ps.day_index, ps.stress_level, mc.week_index, mc.label as week_label,
                   mc.start_date, mc.is_deload, me.name as block_name,
                   exists (select 1 from training_sessions s
                           where s.planned_session_id = ps.id and s.deleted_at is null
                             and s.status <> 'abandoned') as done
            from planned_sessions ps
            join microcycles mc on mc.id = ps.microcycle_id
            join mesocycles me on me.id = mc.mesocycle_id
            where me.athlete_id = $1 and me.deleted_at is null
          ),
          pending as (
            select * from candidates where not done order by start_date, day_index limit 4
          ),
          latest_week as (
            select * from candidates
            where start_date = (select max(start_date) from candidates)
            order by day_index
          )
          select id, label, day_index, stress_level, week_index, week_label,
                 to_char(start_date + (day_index - 1), 'YYYY-MM-DD') as scheduled_date,
                 is_deload, block_name, done
          from (select * from pending
                union all
                select * from latest_week where not exists (select 1 from pending)) t
          order by start_date, day_index
        `,
        [ATHLETE_ID],
      ),
      pool.query(
        `
          select s.id, to_char(s.local_date, 'YYYY-MM-DD') as local_date, s.title, s.session_rpe,
                 s.duration_min, s.status,
                 count(ts.id) filter (where ts.is_completed and ts.set_role <> 'warmup') as working_sets,
                 coalesce(sum(ts.load_kg * ts.reps) filter (where ts.is_completed), 0) as entered_volume_kg
          from training_sessions s
          left join session_exercises se on se.session_id = s.id and se.deleted_at is null
          left join training_sets ts on ts.session_exercise_id = se.id and ts.deleted_at is null
          where s.athlete_id = $1 and s.deleted_at is null and s.status = 'completed'
          group by s.id
          order by s.local_date desc, s.started_at desc nulls last
          limit 5
        `,
        [ATHLETE_ID],
      ),
      pool.query(
        `select id from training_sessions
         where athlete_id = $1 and status = 'in_progress' and deleted_at is null
         order by updated_at desc limit 1`,
        [ATHLETE_ID],
      ),
      pool.query(
        `select 1 from readiness_checkins
         where athlete_id = $1 and local_date = coalesce($2::date, current_date) and deleted_at is null`,
        [ATHLETE_ID, today],
      ),
    ]);

    const s = settings.rows[0];
    return {
      athlete: {
        name: athlete.rows[0]?.display_name ?? '',
        bodyweightKg: Number(athlete.rows[0]?.bodyweight_kg ?? 0),
      },
      settings: {
        loadIncrementKg: Number(s?.load_increment_kg ?? 2.5),
        hardSetMaxRir: Number(s?.hard_set_max_rir ?? 3),
        e1rmMaxReps: Number(s?.e1rm_max_reps ?? 12),
        unitSystem: s?.unit_system ?? 'kg',
      },
      exercises: exercises.rows.map((row) => ({
        key: row.key,
        name: row.name_uk,
        equipmentType: row.equipment_type,
        laterality: row.laterality,
        loadModel: row.load_model,
        supportsE1rm: row.supports_e1rm,
        familyKey: row.family_key,
      })),
      planned: planned.rows.map((row) => ({
        id: row.id,
        label: row.label,
        weekIndex: row.week_index,
        weekLabel: row.week_label,
        blockName: row.block_name,
        scheduledDate: row.scheduled_date,
        stressLevel: row.stress_level,
        isDeload: row.is_deload,
        done: row.done,
      })),
      recent: recent.rows.map((row) => ({
        id: row.id,
        localDate: row.local_date,
        title: row.title,
        sessionRpe: row.session_rpe === null ? null : Number(row.session_rpe),
        durationMin: row.duration_min,
        workingSets: Number(row.working_sets),
        volumeKg: Math.round(Number(row.entered_volume_kg)),
      })),
      activeSessionId: active.rows[0]?.id ?? null,
      readinessDoneToday: readinessToday.rowCount !== 0,
    };
  });

  /** Готова "заготовка" сесії з плану: вправи, цільові підходи, минулий раз. */
  app.get('/api/log/planned/:id/prefill', async (request, reply) => {
    const id = parseId(request.params, reply);
    if (!id) return;

    const session = await pool.query(
      `select ps.id, ps.label, mc.is_deload
       from planned_sessions ps join microcycles mc on mc.id = ps.microcycle_id
       where ps.id = $1`,
      [id],
    );
    if (session.rowCount === 0) {
      return reply.code(404).send({ error: 'not_found' });
    }

    const { rows } = await pool.query(
      `
        select pe.id as planned_exercise_id, pe.exercise_key, pe.sequence, pe.prescription_mode,
               e.name_uk, e.load_model, e.supports_e1rm,
               pst.id as planned_set_id, pst.set_index, pst.set_role, pst.target_reps_min,
               pst.target_reps_max, pst.target_percent_1rm, pst.target_rpe, pst.target_rir,
               pst.target_load_kg, pst.target_rest_sec
        from planned_exercises pe
        join exercises e on e.key = pe.exercise_key
        left join planned_sets pst on pst.planned_exercise_id = pe.id
        where pe.planned_session_id = $1
        order by pe.sequence, pst.set_index
      `,
      [id],
    );

    const exercises: Array<Record<string, unknown> & { sets: Record<string, unknown>[] }> = [];
    for (const row of rows) {
      let ex = exercises.find((item) => item.plannedExerciseId === row.planned_exercise_id);
      if (!ex) {
        ex = {
          plannedExerciseId: row.planned_exercise_id,
          exerciseKey: row.exercise_key,
          name: row.name_uk,
          loadModel: row.load_model,
          supportsE1rm: row.supports_e1rm,
          sequence: row.sequence,
          prescriptionMode: row.prescription_mode,
          sets: [],
        };
        exercises.push(ex);
      }
      if (row.planned_set_id) {
        ex.sets.push({
          plannedSetId: row.planned_set_id,
          setIndex: row.set_index,
          setRole: row.set_role,
          repsMin: row.target_reps_min,
          repsMax: row.target_reps_max,
          percent1rm: row.target_percent_1rm === null ? null : Number(row.target_percent_1rm),
          rpe: row.target_rpe === null ? null : Number(row.target_rpe),
          rir: row.target_rir === null ? null : Number(row.target_rir),
          loadKg: row.target_load_kg === null ? null : Number(row.target_load_kg),
          restSec: row.target_rest_sec,
        });
      }
    }

    const history = await loadHistory(pool, exercises.map((ex) => ex.exerciseKey as string));

    return {
      plannedSessionId: id,
      title: session.rows[0].label,
      isDeload: session.rows[0].is_deload,
      exercises: exercises.map((ex) => ({
        ...ex,
        lastTime: history[ex.exerciseKey as string]?.[0] ?? null,
      })),
    };
  });

  /** Минулі результати для вправи, яку додали вручну. */
  app.get('/api/log/exercises/:key/history', async (request) => {
    const key = (request.params as { key: string }).key;
    const query = request.query as { limit?: string; excludeSessionId?: string };
    const limit = Math.min(10, Math.max(1, Number(query.limit ?? 1) || 1));
    const exclude = uuid.safeParse(query.excludeSessionId).success ? query.excludeSessionId : undefined;
    const history = await loadHistory(pool, [key], limit, exclude);
    return { exerciseKey: key, sessions: history[key] ?? [] };
  });

  /** Повна сесія (щоб продовжити на іншому пристрої). */
  app.get('/api/log/sessions/:id', async (request, reply) => {
    const id = parseId(request.params, reply);
    if (!id) return;

    const session = await pool.query(
      `select id, planned_session_id, to_char(local_date, 'YYYY-MM-DD') as local_date, started_at,
              ended_at, duration_min, session_rpe, bodyweight_kg, title, status, notes, updated_at
       from training_sessions where id = $1 and athlete_id = $2 and deleted_at is null`,
      [id, ATHLETE_ID],
    );
    if (session.rowCount === 0) {
      return reply.code(404).send({ error: 'not_found' });
    }

    const items = await pool.query(
      `select se.id, se.exercise_key, se.planned_exercise_id, se.sequence, e.name_uk,
              ts.id as set_id, ts.planned_set_id, ts.set_index, ts.set_role, ts.load_kg, ts.reps,
              ts.rpe, ts.rir, ts.reached_failure, ts.is_completed, ts.completed_at
       from session_exercises se
       join exercises e on e.key = se.exercise_key
       left join training_sets ts on ts.session_exercise_id = se.id and ts.deleted_at is null
       where se.session_id = $1 and se.deleted_at is null
       order by se.sequence, ts.set_index`,
      [id],
    );

    const exercises: Array<Record<string, unknown> & { sets: Record<string, unknown>[] }> = [];
    for (const row of items.rows) {
      let ex = exercises.find((item) => item.id === row.id);
      if (!ex) {
        ex = {
          id: row.id,
          exerciseKey: row.exercise_key,
          name: row.name_uk,
          plannedExerciseId: row.planned_exercise_id,
          sequence: row.sequence,
          sets: [],
        };
        exercises.push(ex);
      }
      if (row.set_id) {
        ex.sets.push({
          id: row.set_id,
          plannedSetId: row.planned_set_id,
          setIndex: row.set_index,
          setRole: row.set_role,
          loadKg: Number(row.load_kg),
          reps: row.reps,
          rpe: row.rpe === null ? null : Number(row.rpe),
          rir: row.rir === null ? null : Number(row.rir),
          reachedFailure: row.reached_failure,
          isCompleted: row.is_completed,
          completedAt: row.completed_at,
        });
      }
    }

    return { ...session.rows[0], exercises };
  });

  // -------------------------------------------------------------------------
  // Запис (upsert за id, створеним клієнтом)
  // -------------------------------------------------------------------------

  app.put('/api/log/sessions/:id', async (request, reply) => {
    const id = parseId(request.params, reply);
    if (!id) return;
    const body = parseOr422(sessionBody, request.body, reply);
    if (!body) return;

    try {
      await pool.query(
        `
          insert into training_sessions (
            id, athlete_id, planned_session_id, local_date, started_at, ended_at, duration_min,
            session_rpe, bodyweight_kg, title, status, source, notes
          ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'manual', $12)
          on conflict (id) do update set
            planned_session_id = excluded.planned_session_id,
            local_date = excluded.local_date,
            started_at = excluded.started_at,
            ended_at = excluded.ended_at,
            duration_min = excluded.duration_min,
            session_rpe = excluded.session_rpe,
            bodyweight_kg = excluded.bodyweight_kg,
            title = excluded.title,
            status = excluded.status,
            notes = excluded.notes,
            deleted_at = null
          where training_sessions.athlete_id = excluded.athlete_id
        `,
        [
          id,
          ATHLETE_ID,
          body.plannedSessionId ?? null,
          body.localDate,
          body.startedAt ?? null,
          body.endedAt ?? null,
          body.durationMin ?? null,
          body.sessionRpe ?? null,
          body.bodyweightKg ?? null,
          body.title ?? null,
          body.status,
          body.notes ?? null,
        ],
      );
    } catch (error) {
      return sendDbError(reply, error);
    }
    return { id, ok: true };
  });

  app.put('/api/log/session-exercises/:id', async (request, reply) => {
    const id = parseId(request.params, reply);
    if (!id) return;
    const body = parseOr422(sessionExerciseBody, request.body, reply);
    if (!body) return;

    try {
      await pool.query(
        `
          insert into session_exercises (id, session_id, exercise_key, planned_exercise_id, sequence, notes)
          values ($1, $2, $3, $4, $5, $6)
          on conflict (id) do update set
            exercise_key = excluded.exercise_key,
            planned_exercise_id = excluded.planned_exercise_id,
            sequence = excluded.sequence,
            notes = excluded.notes,
            deleted_at = null
          where session_exercises.session_id = excluded.session_id
        `,
        [id, body.sessionId, body.exerciseKey, body.plannedExerciseId ?? null, body.sequence, body.notes ?? null],
      );
    } catch (error) {
      return sendDbError(reply, error);
    }
    return { id, ok: true };
  });

  app.put('/api/log/sets/:id', async (request, reply) => {
    const id = parseId(request.params, reply);
    if (!id) return;
    const body = parseOr422(setBody, request.body, reply);
    if (!body) return;

    try {
      await pool.query(
        `
          insert into training_sets (
            id, session_exercise_id, planned_set_id, set_index, set_role, load_kg, reps, rpe, rir,
            reached_failure, rest_before_sec, is_completed, completed_at, notes
          ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
          on conflict (id) do update set
            planned_set_id = excluded.planned_set_id,
            set_index = excluded.set_index,
            set_role = excluded.set_role,
            load_kg = excluded.load_kg,
            reps = excluded.reps,
            rpe = excluded.rpe,
            rir = excluded.rir,
            reached_failure = excluded.reached_failure,
            rest_before_sec = excluded.rest_before_sec,
            is_completed = excluded.is_completed,
            completed_at = excluded.completed_at,
            notes = excluded.notes,
            deleted_at = null
          where training_sets.session_exercise_id = excluded.session_exercise_id
        `,
        [
          id,
          body.sessionExerciseId,
          body.plannedSetId ?? null,
          body.setIndex,
          body.setRole,
          body.loadKg,
          body.reps,
          body.rpe ?? null,
          body.rir ?? null,
          body.reachedFailure,
          body.restBeforeSec ?? null,
          body.isCompleted,
          body.completedAt ?? null,
          body.notes ?? null,
        ],
      );
    } catch (error) {
      return sendDbError(reply, error);
    }
    return { id, ok: true };
  });

  app.put('/api/log/readiness/:date', async (request, reply) => {
    const date = isoDate.safeParse((request.params as { date?: string }).date);
    if (!date.success) {
      return reply.code(400).send({ error: 'bad_date' });
    }
    const body = parseOr422(readinessBody, request.body, reply);
    if (!body) return;

    try {
      await pool.query(
        `
          insert into readiness_checkins (
            athlete_id, local_date, sleep_quality, sleep_hours, energy, soreness, stress,
            motivation, resting_hr, bodyweight_kg, notes
          ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
          on conflict (athlete_id, local_date) do update set
            recorded_at = now(),
            sleep_quality = excluded.sleep_quality,
            sleep_hours = excluded.sleep_hours,
            energy = excluded.energy,
            soreness = excluded.soreness,
            stress = excluded.stress,
            motivation = excluded.motivation,
            resting_hr = excluded.resting_hr,
            bodyweight_kg = excluded.bodyweight_kg,
            notes = excluded.notes,
            deleted_at = null
        `,
        [
          ATHLETE_ID,
          date.data,
          body.sleepQuality ?? null,
          body.sleepHours ?? null,
          body.energy ?? null,
          body.soreness ?? null,
          body.stress ?? null,
          body.motivation ?? null,
          body.restingHr ?? null,
          body.bodyweightKg ?? null,
          body.notes ?? null,
        ],
      );
    } catch (error) {
      return sendDbError(reply, error);
    }
    return { date: date.data, ok: true };
  });

  // -------------------------------------------------------------------------
  // М'яке видалення
  // -------------------------------------------------------------------------

  const softDeleteTables = {
    sessions: 'training_sessions',
    'session-exercises': 'session_exercises',
    sets: 'training_sets',
  } as const;

  for (const [path, table] of Object.entries(softDeleteTables)) {
    app.delete(`/api/log/${path}/:id`, async (request, reply) => {
      const id = parseId(request.params, reply);
      if (!id) return;
      await pool.query(`update ${table} set deleted_at = now() where id = $1 and deleted_at is null`, [id]);
      // Видалення неіснуючого запису теж "успіх": клієнт міг видалити ще не відправлене.
      return { id, ok: true };
    });
  }
}
