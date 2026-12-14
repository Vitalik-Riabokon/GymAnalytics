import { useState } from 'react';
import { ApiError } from '../../api/client';
import { type RuleCatalogItem, type RuleParams, useRuleOverride } from '../../hooks/useAppQueries';

const OP_SYMBOL: Record<string, string> = { '<': '<', '<=': '≤', '>': '>', '>=': '≥', '=': '=' };

/** "2,5" і "2.5" — обидва валідні: на телефоні з укр. розкладкою кома зручніша. */
const parseNumber = (raw: string) => {
  const value = Number(raw.trim().replace(',', '.'));
  return raw.trim() !== '' && Number.isFinite(value) ? value : null;
};

/** Персональні пороги всіх правил: картка на правило, зручно і на телефоні. */
export function RuleOverrides({ rules }: { rules: RuleCatalogItem[] }) {
  return (
    <div className="rule-overrides">
      <p className="rule-overrides__intro">
        Пороги діють лише для цього атлета. Після збереження рушій одразу перераховує всю історію з новими
        значеннями — результат видно в «Огляді» та «Історії рішень».
      </p>
      {rules.map((rule) => (
        <RuleOverrideCard key={`${rule.id}:${rule.override?.updatedAt ?? 'base'}`} rule={rule} />
      ))}
    </div>
  );
}

function RuleOverrideCard({ rule }: { rule: RuleCatalogItem }) {
  // Унікальні метрики умови (одна метрика в кількох гілках редагується одним полем)
  const thresholds = rule.thresholds.filter(
    (t, i, all) => all.findIndex((other) => other.metric === t.metric) === i,
  );
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(thresholds.filter((t) => typeof t.value === 'number').map((t) => [t.metric, String(t.value)])),
  );
  const [cooldown, setCooldown] = useState(String(rule.cooldown_hours));
  const [enabled, setEnabled] = useState(rule.enabled);
  const mutation = useRuleOverride();

  const parsedValues = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, parseNumber(v)]));
  const parsedCooldown = parseNumber(cooldown);
  const invalid =
    Object.values(parsedValues).some((v) => v === null) ||
    parsedCooldown === null ||
    parsedCooldown < 0 ||
    !Number.isInteger(parsedCooldown);

  // params містять лише те, що відрізняється від глобального правила
  const params: RuleParams = {};
  for (const t of thresholds) {
    const value = parsedValues[t.metric];
    if (typeof value === 'number' && value !== t.baseValue) {
      params.thresholds = { ...params.thresholds, [t.metric]: value };
    }
  }
  if (parsedCooldown !== null && parsedCooldown !== rule.base_cooldown_hours) params.cooldown_hours = parsedCooldown;
  const enabledOverride = enabled === rule.base_enabled ? null : enabled;
  const isDefault = Object.keys(params).length === 0 && enabledOverride === null;

  const dirty =
    enabled !== rule.enabled ||
    parsedCooldown !== rule.cooldown_hours ||
    thresholds.some((t) => typeof t.value === 'number' && parsedValues[t.metric] !== t.value);

  const save = () =>
    mutation.mutate({ ruleId: rule.id, enabled: enabledOverride, params: isDefault ? null : params });
  const reset = () => mutation.mutate({ ruleId: rule.id, enabled: null, params: null });

  const errorText =
    mutation.error instanceof ApiError && mutation.error.issues.length
      ? mutation.error.issues.join('; ')
      : mutation.isError
        ? 'Не вдалося зберегти, спробуйте ще раз'
        : null;

  return (
    <article className={rule.override ? 'rule-override is-custom' : 'rule-override'}>
      <header className="rule-override__head">
        <div>
          <strong>{rule.title_uk}</strong>
          <span className="rule-override__id">{rule.id}</span>
        </div>
        {rule.override ? <span className="rule-override__tag">персонально</span> : null}
      </header>

      <label className="rule-override__toggle">
        <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
        <span>Діє для цього атлета</span>
      </label>

      <div className="rule-override__fields">
        {thresholds.map((t) => (
          <label className="rule-override__field" key={t.metric}>
            <span className="rule-override__label">{t.label}</span>
            {typeof t.value === 'number' ? (
              <span className="rule-override__input-row">
                <span className="rule-override__op">{OP_SYMBOL[t.op]}</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={values[t.metric] ?? ''}
                  aria-invalid={parsedValues[t.metric] === null}
                  onChange={(event) => setValues((prev) => ({ ...prev, [t.metric]: event.target.value }))}
                />
                <span className="rule-override__base">типово {String(t.baseValue)}</span>
              </span>
            ) : (
              <span className="rule-override__fixed">
                {OP_SYMBOL[t.op]} {String(t.value)} <em>(логічна умова, не поріг)</em>
              </span>
            )}
          </label>
        ))}
        <label className="rule-override__field">
          <span className="rule-override__label">Мінімальна тривалість події (cooldown)</span>
          <span className="rule-override__input-row">
            <input
              type="text"
              inputMode="numeric"
              value={cooldown}
              aria-invalid={parsedCooldown === null || !Number.isInteger(parsedCooldown)}
              onChange={(event) => setCooldown(event.target.value)}
            />
            <span className="rule-override__unit">год</span>
            <span className="rule-override__base">типово {rule.base_cooldown_hours}</span>
          </span>
        </label>
      </div>

      {rule.override?.applied.length ? (
        <ul className="rule-override__applied">
          {rule.override.applied.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
      {rule.override?.issues.length ? (
        <p className="rule-override__error">Збережені пороги не застосовано: {rule.override.issues.join('; ')}</p>
      ) : null}
      {errorText ? <p className="rule-override__error">{errorText}</p> : null}

      <div className="rule-override__actions">
        <button
          type="button"
          className="decision-btn decision-btn--primary"
          disabled={!dirty || invalid || mutation.isPending}
          onClick={save}
        >
          {mutation.isPending ? 'Перераховую…' : 'Зберегти'}
        </button>
        {rule.override ? (
          <button type="button" className="decision-btn decision-btn--ghost" disabled={mutation.isPending} onClick={reset}>
            Скинути до типових
          </button>
        ) : null}
      </div>
    </article>
  );
}
