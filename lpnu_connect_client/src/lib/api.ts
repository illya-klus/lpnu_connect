const base = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';
const loginPath = '/login';
const tokenKey = 'lpnu_token';

let unauthorizedHandler: (() => void) | null = null;
let redirectingToLogin = false;

export function setUnauthorizedHandler(handler: (() => void) | null): () => void {
  unauthorizedHandler = handler;
  return () => {
    if (unauthorizedHandler === handler) unauthorizedHandler = null;
  };
}

function clearStoredAuth(): void {
  localStorage.removeItem(tokenKey);
  sessionStorage.removeItem(tokenKey);
}

function redirectToLogin(): void {
  if (redirectingToLogin || window.location.pathname === loginPath) return;

  redirectingToLogin = true;
  const from = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  const loginUrl = new URL(loginPath, window.location.origin);
  if (from && from !== loginPath) loginUrl.searchParams.set('from', from);
  window.location.assign(loginUrl);
}

function handleUnauthorized(): void {
  clearStoredAuth();
  unauthorizedHandler?.();
  redirectToLogin();
}

type ValidationItem = { loc?: unknown[]; msg?: string; type?: string };

export class ApiError extends Error {
  status: number;
  body: string;
  /** Human-readable details extracted from FastAPI's response, when possible. */
  details: string[];

  constructor(status: number, body: string) {
    const { message, details } = parseErrorBody(status, body);
    super(message);
    this.status = status;
    this.body = body;
    this.details = details;
  }
}

function parseErrorBody(status: number, body: string): { message: string; details: string[] } {
  if (!body) return { message: `API ${status}`, details: [] };
  try {
    const parsed = JSON.parse(body);
    const detail = parsed?.detail;
    // FastAPI 422 — array of {loc, msg, type}. Surface each field error.
    if (Array.isArray(detail)) {
      const lines = (detail as ValidationItem[]).map((d) => {
        const field = Array.isArray(d.loc) ? d.loc.slice(1).join('.') : 'request';
        const msg = (d.msg ?? '').replace(/^Value error,\s*/, '');
        return `${field}: ${msg}`;
      });
      return { message: lines.join('\n') || `API ${status}`, details: lines };
    }
    // Plain {"detail":"..."} string.
    if (typeof detail === 'string') {
      return { message: detail, details: [detail] };
    }
  } catch {
    /* fall through to raw body */
  }
  return { message: body.slice(0, 200), details: [] };
}

export async function apiFetch(
  path: string,
  init: RequestInit & { token?: string | null } = {},
): Promise<Response> {
  const url = `${base}${path.startsWith('/') ? path : `/${path}`}`;
  const headers = new Headers(init.headers);
  if (init.token) headers.set('Authorization', `Bearer ${init.token}`);
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const rest = { ...init };
  delete rest.token;
  const res = await fetch(url, { ...rest, headers });
  if (res.status === 401) handleUnauthorized();
  return res;
}

export async function apiJson<T>(
  path: string,
  init: RequestInit & { token?: string | null } = {},
): Promise<T> {
  const res = await apiFetch(path, init);
  const text = await res.text();
  if (!res.ok) throw new ApiError(res.status, text);
  if (!text) return {} as T;
  return JSON.parse(text) as T;
}
