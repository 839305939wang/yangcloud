import express from 'express';
import { currentWorkspaceId } from '../../tenant.ts';
import { qs, err, consolePaging, pageInfo } from '../../http.ts';
import { queryRequestLogs } from '../../telemetry/request-log.ts';
import { buildObservabilityOverview } from '../../services/observability-service.ts';

const METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);
const STATUS_CLASSES = new Set(['2xx', '3xx', '4xx', '5xx']);

/** Read-only console endpoints. Every query is scoped to the authenticated workspace. */
export function registerObservabilityRoutes(router: express.Router): void {
  router.get('/observability/overview', async (req, res, next) => {
    try {
      let windowMinutes = 60;
      if (req.query.window !== undefined) {
        const n = Number(qs(req, 'window'));
        if (!Number.isInteger(n) || n < 5 || n > 1440) throw err(400, 'window 必须是 5–1440 之间的整数（分钟）。');
        windowMinutes = n;
      }
      res.json(await buildObservabilityOverview(currentWorkspaceId(), windowMinutes));
    } catch (e) { next(e); }
  });
  router.get('/observability/logs', async (req, res, next) => {
    try {
      if (req.query.page !== undefined || req.query.page_size !== undefined) {
        const p = consolePaging(req, 20, 200);
        const q = qs(req, 'q') || ''; if (q.length > 120) throw err(400, 'q 长度不能超过 120 个字符。');
        const methodRaw = qs(req, 'method'); const method = methodRaw ? methodRaw.toUpperCase() : undefined;
        if (method && !METHODS.has(method)) throw err(400, 'method 不是受支持的 HTTP 方法。');
        const statusClassRaw = qs(req, 'status_class');
        if (statusClassRaw && !STATUS_CLASSES.has(statusClassRaw)) throw err(400, 'status_class 必须是 2xx、3xx、4xx 或 5xx。');
        const scope = qs(req, 'scope') || 'api'; if (scope !== 'api' && scope !== 'all') throw err(400, 'scope 必须是 api 或 all。');
        const result = await queryRequestLogs({ workspaceId: currentWorkspaceId(), page: p.page, pageSize: p.pageSize, q, method, statusClass: statusClassRaw as any, scope });
        const pages = pageInfo(result.total, p.page, p.pageSize);
        res.json({ ...result, pagination: { ...pages, complete: !result.truncated } });
        return;
      }
      let limit = 100;
      if (req.query.limit !== undefined) { const n = Number(qs(req, 'limit')); if (!Number.isInteger(n) || n < 1 || n > 200) throw err(400, 'limit 必须是 1–200 的整数。'); limit = n; }
      const q = qs(req, 'q') || ''; if (q.length > 120) throw err(400, 'q 长度不能超过 120 个字符。');
      const methodRaw = qs(req, 'method'); const method = methodRaw ? methodRaw.toUpperCase() : undefined;
      if (method && !METHODS.has(method)) throw err(400, 'method 不是受支持的 HTTP 方法。');
      const statusClassRaw = qs(req, 'status_class');
      if (statusClassRaw && !STATUS_CLASSES.has(statusClassRaw)) throw err(400, 'status_class 必须是 2xx、3xx、4xx 或 5xx。');
      const scope = qs(req, 'scope') || 'api'; if (scope !== 'api' && scope !== 'all') throw err(400, 'scope 必须是 api 或 all。');
      res.json(await queryRequestLogs({ workspaceId: currentWorkspaceId(), limit, q, method, statusClass: statusClassRaw as any, scope }));
    } catch (e) { next(e); }
  });
}
