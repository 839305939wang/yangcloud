export class ApiError extends Error {
  status: number; type: string; code?: string; requestId?: string;
  constructor(message: string, status = 0, type = 'network_error', code?: string, requestId?: string) {
    super(message); this.name = 'ApiError'; this.status = status; this.type = type; this.code = code; this.requestId = requestId;
  }
}

export const AUTH_UNAUTHORIZED_EVENT = 'yangcloud:unauthorized';

type RequestOptions = { method?: string; body?: any; form?: FormData; signal?: AbortSignal };

async function request<T>(base: string, path: string, opts: RequestOptions = {}): Promise<T> {
  const init: RequestInit = { method: opts.method || 'GET', credentials: 'include', signal: opts.signal, headers: { Accept: 'application/json' } };
  if (opts.form !== undefined) init.body = opts.form;
  else if (opts.body !== undefined) { init.headers = { ...(init.headers as Record<string, string>), 'Content-Type': 'application/json' }; init.body = JSON.stringify(opts.body); }
  let res: Response;
  try { res = await fetch(base + path, init); } catch (e: any) {
    if (e?.name === 'AbortError') throw e;
    throw new ApiError('网络请求失败：' + (e?.message || '请检查服务是否运行。'), 0, 'network_error');
  }
  const text = await res.text();
  let payload: any = null; try { payload = text ? JSON.parse(text) : null; } catch { payload = null; }
  if (!res.ok) {
    const er = payload?.error;
    if (res.status === 401 && base !== '/api/auth' && typeof window !== 'undefined') window.dispatchEvent(new Event(AUTH_UNAUTHORIZED_EVENT));
    throw new ApiError(er?.message || ('请求失败（HTTP ' + res.status + '）'), res.status, er?.type || 'api_error', er?.code, payload?.request_id);
  }
  if (payload === null && text) return text as unknown as T;
  return payload as T;
}

export function consoleApi<T = any>(path: string, opts?: RequestOptions): Promise<T> { return request<T>('/api/console', path, opts); }
export function cloudApi<T = any>(path: string, opts?: RequestOptions): Promise<T> { return request<T>('/api/v1/cloud', path, opts); }
export function authApi<T = any>(path: string, opts?: RequestOptions): Promise<T> { return request<T>('/api/auth', path, opts); }
export function errorMessage(e: any): string { return e?.message || String(e) || '操作失败'; }
