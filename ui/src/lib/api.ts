/** fetch helpers for the local RoleProof UI server. Requests are same-origin, so the session cookie is sent. */

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const UNREACHABLE = 'Cannot reach the RoleProof server. Is the roleproof command still running?';
const UNAUTHORIZED =
  'This browser session is not authorized. Open the link printed by the roleproof command again.';

async function request<T>(url: string, init: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, credentials: 'same-origin' });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new ApiError(0, UNREACHABLE);
  }
  if (!response.ok) throw await toApiError(response);
  return (await response.json()) as T;
}

async function toApiError(response: Response): Promise<ApiError> {
  let detail: string | null = null;
  try {
    const body: unknown = await response.json();
    if (
      typeof body === 'object' &&
      body !== null &&
      'error' in body &&
      typeof body.error === 'string'
    ) {
      detail = body.error;
    }
  } catch {
    // The body is not JSON; fall back to a generic message.
  }
  if (detail !== null) return new ApiError(response.status, detail);
  if (response.status === 401 || response.status === 403)
    return new ApiError(response.status, UNAUTHORIZED);
  return new ApiError(response.status, `The RoleProof server answered HTTP ${response.status}.`);
}

export function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  return request<T>(url, { headers: { Accept: 'application/json' }, signal });
}

export function putJson<T>(url: string, body: unknown): Promise<T> {
  return request<T>(url, {
    method: 'PUT',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/**
 * POST without a body. Mutating endpoints require an Origin header, and the browser sends one for
 * same-origin requests; `Content-Type` is omitted so no preflight is needed and Hono's JSON body
 * parser is never involved.
 */
export function requestJson<T>(url: string, method: 'POST' | 'DELETE'): Promise<T> {
  return request<T>(url, { method, headers: { Accept: 'application/json' } });
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
