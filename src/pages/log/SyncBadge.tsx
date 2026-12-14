import { flush, useLogState } from '../../log/store';

export function SyncBadge() {
  const { outbox, sync } = useLogState();
  const pending = outbox.length;

  let tone = 'ok';
  let text = 'Збережено';
  if (sync.status === 'offline') {
    tone = 'offline';
    text = pending > 0 ? `Офлайн · ${pending} в черзі` : 'Офлайн';
  } else if (sync.status === 'error' && pending > 0) {
    tone = 'error';
    text = `Повтор · ${pending}`;
  } else if (pending > 0) {
    tone = 'syncing';
    text = `Відправка · ${pending}`;
  }

  return (
    <button
      type="button"
      className={`lg-sync lg-sync--${tone}`}
      onClick={() => void flush()}
      title={sync.lastError ?? 'Дані зберігаються на телефоні й відправляються, коли є мережа'}
      aria-label={`Синхронізація: ${text}. Натисніть, щоб відправити зараз.`}
    >
      <span className="lg-sync__dot" aria-hidden="true" />
      {text}
    </button>
  );
}
