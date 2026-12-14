import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { recomputeAthlete, ruleFromRow } from '../analytics/engine';
import { applyRuleOverride, describeThresholds, ruleParamsSchema } from '../analytics/overrides';

/**
 * API рушія правил: каталог з персональними порогами атлета, історія рішень,
 * рішення тренера щодо подій (прийняти / відхилити).
 *
 * Зміни, що впливають на рішення рушія (пороги, відхилення попередження), одразу
 * перераховують атлета — відповідь повертається вже з новим станом програми.
 */

const ATHLETE_ID = 'athlete_demo';

const overrideBody = z
  .object({
    /** null = як у глобальному правилі */
    enabled: z.boolean().nullable().optional(),
    params: ruleParamsSchema.optional(),
  })
  .strict();

const decisionBody = z
  .object({
    decision: z.enum(['accepted', 'dismissed']),
    note: z.string().trim().max(500).optional(),
  })
  .strict();

const eventKind = z.enum(['warning', 'recommendation']);

const RULE_COLUMNS = `r.id, r.category, r.title_uk, r.basis, r.severity, r.base_confidence, r.required_inputs,
  r.priority, r.cooldown_hours, r.repeat_policy, r.conflict_resolution, r.condition_json, r.action_json, r.enabled`;

export async function registerRuleRoutes(app: FastifyInstance, pool: Pool) {
  const recompute = async () => {
    const result = await recomputeAthlete(pool, ATHLETE_ID);
    return { state: result.state, openWarnings: result.openWarnings, overrideIssues: result.overrideIssues };
  };

  /** Каталог правил + що діє для атлета: увімкнення, пороги (типові й персональні), пауза. */
  app.get('/api/rules', async () => {
    const result = await pool.query(
      `select ${RULE_COLUMNS}, o.enabled as override_enabled, o.params as override_params,
              o.updated_at as override_updated_at
         from rules r
         left join athlete_rule_overrides o on o.rule_id = r.id and o.athlete_id = $1
        order by r.priority desc, r.id asc`,
      [ATHLETE_ID],
    );
    return {
      rules: result.rows.map((row) => {
        const base = ruleFromRow(row);
        const { rule, applied, issues } = row.override_params
          ? applyRuleOverride(base, row.override_params)
          : { rule: base, applied: [] as string[], issues: [] as string[] };
        return {
          id: row.id,
          category: row.category,
          title_uk: row.title_uk,
          basis: row.basis,
          severity: rule.severity,
          base_severity: row.severity,
          base_confidence: row.base_confidence,
          required_inputs: row.required_inputs,
          priority: rule.priority,
          cooldown_hours: rule.cooldownHours,
          base_cooldown_hours: row.cooldown_hours,
          repeat_policy: row.repeat_policy,
          conflict_resolution: row.conflict_resolution,
          condition_json: rule.condition,
          action_json: rule.actions,
          enabled: row.override_enabled ?? row.enabled,
          base_enabled: row.enabled,
          thresholds: describeThresholds(base, rule),
          override: row.override_updated_at
            ? {
                enabled: row.override_enabled,
                params: row.override_params,
                applied,
                issues,
                updatedAt: row.override_updated_at,
              }
            : null,
        };
      }),
    };
  });

  /** Персональні пороги / увімкнення правила для атлета. Невалідні params не зберігаються. */
  app.put('/api/rules/:ruleId/override', async (request, reply) => {
    const { ruleId } = request.params as { ruleId: string };
    const parsed = overrideBody.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid_body', issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) });
    }
    const ruleRow = await pool.query(`select ${RULE_COLUMNS} from rules r where r.id = $1`, [ruleId]);
    if (ruleRow.rowCount === 0) return reply.code(404).send({ error: 'rule_not_found' });

    const params = parsed.data.params ?? {};
    const { applied, issues } = applyRuleOverride(ruleFromRow(ruleRow.rows[0]), params);
    if (issues.length) return reply.code(422).send({ error: 'invalid_params', issues });

    await pool.query(
      `insert into athlete_rule_overrides (athlete_id, rule_id, enabled, params, updated_at)
       values ($1, $2, $3, $4, now())
       on conflict (athlete_id, rule_id)
       do update set enabled = excluded.enabled, params = excluded.params, updated_at = now()`,
      [ATHLETE_ID, ruleId, parsed.data.enabled ?? null, JSON.stringify(params)],
    );
    return { ok: true, applied, ...(await recompute()) };
  });

  /** Скинути правило до глобальних налаштувань. */
  app.delete('/api/rules/:ruleId/override', async (request) => {
    const { ruleId } = request.params as { ruleId: string };
    await pool.query('delete from athlete_rule_overrides where athlete_id = $1 and rule_id = $2', [ATHLETE_ID, ruleId]);
    return { ok: true, ...(await recompute()) };
  });

  /** Рішення щодо події. Відхилення попередження змінює стан програми — тому перерахунок. */
  app.put('/api/events/:kind/:eventId/decision', async (request, reply) => {
    const params = request.params as { kind: string; eventId: string };
    const kind = eventKind.safeParse(params.kind);
    const body = decisionBody.safeParse(request.body);
    if (!kind.success || !body.success) return reply.code(400).send({ error: 'invalid_request' });

    const table = kind.data === 'warning' ? 'warning_events' : 'recommendation_events';
    const exists = await pool.query(`select 1 from ${table} where athlete_id = $1 and id = $2`, [ATHLETE_ID, params.eventId]);
    if (exists.rowCount === 0) return reply.code(404).send({ error: 'event_not_found' });

    await pool.query(
      `insert into event_decisions (athlete_id, event_kind, event_id, decision, note, decided_at)
       values ($1, $2, $3, $4, $5, now())
       on conflict (athlete_id, event_kind, event_id)
       do update set decision = excluded.decision, note = excluded.note, decided_at = now()`,
      [ATHLETE_ID, kind.data, params.eventId, body.data.decision, body.data.note ?? null],
    );
    return { ok: true, ...(kind.data === 'warning' ? await recompute() : {}) };
  });

  app.delete('/api/events/:kind/:eventId/decision', async (request, reply) => {
    const params = request.params as { kind: string; eventId: string };
    const kind = eventKind.safeParse(params.kind);
    if (!kind.success) return reply.code(400).send({ error: 'invalid_request' });
    await pool.query(
      'delete from event_decisions where athlete_id = $1 and event_kind = $2 and event_id = $3',
      [ATHLETE_ID, kind.data, params.eventId],
    );
    return { ok: true, ...(kind.data === 'warning' ? await recompute() : {}) };
  });

  // Історія рішень рушія правил: стан програми по тижнях + усі події (відкриті й зняті) з рішеннями.
  app.get('/api/rules/history', async () => {
    const [states, warnings, recommendations] = await Promise.all([
      pool.query(
        `select to_char(week_start, 'YYYY-MM-DD') as week_start, to_char(evaluated_on, 'YYYY-MM-DD') as evaluated_on,
                state, source, rule_id, reason_uk, fired_rules
           from program_states where athlete_id = $1 order by week_start`,
        [ATHLETE_ID],
      ),
      pool.query(
        `select w.id, w.rule_id, w.title_uk, w.severity, w.status, w.entity_label_uk, w.trigger_summary_uk,
                to_char(w.opened_on, 'YYYY-MM-DD') as opened_on, to_char(w.resolved_on, 'YYYY-MM-DD') as resolved_on,
                d.decision
           from warning_events w
           left join event_decisions d
             on d.athlete_id = w.athlete_id and d.event_kind = 'warning' and d.event_id = w.id
          where w.athlete_id = $1 order by w.opened_on, w.id`,
        [ATHLETE_ID],
      ),
      pool.query(
        `select r.id, r.rule_id, r.title_uk, r.priority, r.scope, r.status, r.action_summary_uk,
                to_char(r.opened_on, 'YYYY-MM-DD') as opened_on, to_char(r.resolved_on, 'YYYY-MM-DD') as resolved_on,
                d.decision
           from recommendation_events r
           left join event_decisions d
             on d.athlete_id = r.athlete_id and d.event_kind = 'recommendation' and d.event_id = r.id
          where r.athlete_id = $1 order by r.opened_on, r.id`,
        [ATHLETE_ID],
      ),
    ]);
    return {
      states: states.rows.map((r) => ({
        weekStart: r.week_start,
        evaluatedOn: r.evaluated_on,
        state: r.state,
        source: r.source,
        ruleId: r.rule_id,
        reason: r.reason_uk,
        firedRules: r.fired_rules,
      })),
      events: [
        ...warnings.rows.map((r) => ({
          kind: 'warning' as const,
          id: r.id,
          ruleId: r.rule_id,
          title: r.title_uk,
          severity: r.severity,
          status: r.status,
          decision: r.decision ?? null,
          openedOn: r.opened_on,
          resolvedOn: r.resolved_on,
          detail: `${r.entity_label_uk}. ${r.trigger_summary_uk}`,
        })),
        ...recommendations.rows.map((r) => ({
          kind: 'recommendation' as const,
          id: r.id,
          ruleId: r.rule_id,
          title: r.title_uk,
          severity: null,
          status: r.status,
          decision: r.decision ?? null,
          openedOn: r.opened_on,
          resolvedOn: r.resolved_on,
          detail: r.action_summary_uk,
        })),
      ].sort((x, y) => String(x.openedOn).localeCompare(String(y.openedOn))),
    };
  });
}
