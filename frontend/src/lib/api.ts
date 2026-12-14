export const API_PATH = '/api/index.php';

export interface AdminSession { email: string | null; csrf: string; local: boolean }

let session: AdminSession | null = null;

function timeoutSignal(ms: number) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, clear: () => window.clearTimeout(timer) };
}

export async function apiRequest<T>(action: string, options: RequestInit = {}): Promise<T> {
  const timeout = options.signal ? null : timeoutSignal(options.body instanceof FormData ? 180_000 : 8000);
  const { response, body } = await fetch(`${API_PATH}?action=${encodeURIComponent(action)}`, {
    ...options, credentials: 'same-origin', cache: 'no-store', signal: options.signal ?? timeout?.signal,
  }).then(async response => ({ response, body: await response.json().catch(() => null) }))
    .finally(() => timeout?.clear());
  if (!response.ok || body === null) {
    if (response.status === 401 && action !== 'login') {
      session = null;
      window.dispatchEvent(new Event('signage-session-expired'));
    }
    throw new Error(body?.error || 'Could not connect to the signage backend.');
  }
  return body as T;
}

export async function getAdminSession() {
  session = await apiRequest<AdminSession>('session');
  return session;
}

export async function apiWrite<T>(action: string, data: object | FormData) {
  const token = session ?? await getAdminSession();
  const multipart = data instanceof FormData;
  return apiRequest<T>(action, {
    method: 'POST',
    headers: { 'X-CSRF-Token': token.csrf, ...(multipart ? {} : { 'Content-Type': 'application/json' }) },
    body: multipart ? data : JSON.stringify(data),
  });
}

export async function loginAdmin(email: string, password: string) {
  session = await apiWrite<AdminSession>('login', { email, password });
  return session;
}

export async function logoutAdmin() {
  session = await apiWrite<AdminSession>('logout', {});
}

export function uploadFile<T>(action: string, file: Blob, name: string, fields?: Record<string, string>) {
  const body = new FormData();
  body.append('file', file, name);
  if (fields) {
    for (const [key, value] of Object.entries(fields)) body.append(key, value);
  }
  return apiWrite<T>(action, body);
}

export function mediaFileUrl(filename: string) {
  return `${API_PATH}?action=file&name=${encodeURIComponent(filename)}`;
}
