export async function apiFetch<T>(path: string) {
  const response = await fetch(path, {
    headers: {
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`API request failed: ${response.status}`);
  }

  return (await response.json()) as T;
}

/** Помилка API з тілом відповіді (зокрема списком issues від валідації). */
export class ApiError extends Error {
  readonly status: number;
  readonly issues: string[];

  constructor(status: number, issues: string[]) {
    super(issues[0] ?? `API request failed: ${status}`);
    this.status = status;
    this.issues = issues;
  }
}

export async function apiSend<T>(path: string, method: 'PUT' | 'DELETE', body?: unknown) {
  const response = await fetch(path, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { issues?: string[]; error?: string } | null;
    throw new ApiError(response.status, payload?.issues ?? (payload?.error ? [payload.error] : []));
  }

  return (await response.json()) as T;
}
