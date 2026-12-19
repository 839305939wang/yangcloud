import type express from 'express';
import { AppError } from './util.ts';
import { listResponse } from './serialize.ts';

export type AnyReq = express.Request;
export type AnyRes = express.Response;

export function err(status: number, message: string, type?: string, code?: string): AppError {
  return new AppError(status, message, { type: type || (status === 404 ? 'not_found_error' : status === 409 ? 'conflict_error' : status === 401 ? 'authentication_error' : status === 403 ? 'permission_error' : status >= 500 ? 'api_error' : 'invalid_request_error'), code });
}
export function B(req: AnyReq): any { const b = req.body; return b && typeof b === 'object' && !Array.isArray(b) ? b : {}; }
export function qs(req: AnyReq, name: string): string | undefined { const v = (req.query as any)[name]; if (Array.isArray(v)) return String(v[0]); return v === undefined ? undefined : String(v); }
export function qa(req: AnyReq, ...names: string[]): string[] {
  const out: string[] = [];
  for (const n of names) { const v = (req.query as any)[n]; if (Array.isArray(v)) for (const x of v) out.push(String(x)); else if (typeof v === 'string') out.push(v); }
  return out;
}
export function strField(v: any, name: string, min = 0, max = 100000): string {
  if (typeof v !== 'string') throw err(400, name + ' 必须是字符串。');
  if (v.length < min || v.length > max) throw err(400, name + ' 长度必须在 ' + min + ' 到 ' + max + ' 之间。');
  return v;
}
export function paging(req: AnyReq): { limit: number; offset: number; page: string | null } {
  let limit = 20;
  if (req.query.limit !== undefined) { const n = Number(qs(req, 'limit')); if (!Number.isInteger(n) || n < 1 || n > 100) throw err(400, 'limit 必须是 1–100 的整数。'); limit = n; }
  let offset = 0; const page = qs(req, 'page');
  if (page) { const n = Number(page); if (!Number.isInteger(n) || n < 0) throw err(400, '无效的 page 游标。'); offset = n; }
  return { limit, offset, page: null };
}
export function paged(data: any[], total: number, p: { limit: number; offset: number }): any {
  const r = listResponse(data, total, p.offset, p.limit);
  return { ...r, next_page: r.has_more ? String(p.offset + data.length) : null };
}
export function existsOr404<T>(row: T | undefined, what: string): T { if (!row) throw err(404, what + ' 不存在。'); return row as T; }
