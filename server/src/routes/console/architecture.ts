import express from 'express';
import { currentWorkspaceId } from '../../tenant.ts';
import { qs, err } from '../../http.ts';
import { buildArchitectureSnapshot } from '../../services/architecture-service.ts';

/** Read-only, tenant-scoped observation snapshot. This never changes scheduling or billing. */
export function registerArchitectureRoutes(router: express.Router): void {
  router.get('/architecture/overview', (req, res, next) => {
    try {
      let seconds = 120;
      if (req.query.window !== undefined) {
        const n = Number(qs(req, 'window'));
        if (!Number.isInteger(n) || n < 30 || n > 900) throw err(400, 'window 必须是 30–900 之间的整数（秒）。');
        seconds = n;
      }
      res.json(buildArchitectureSnapshot(currentWorkspaceId(), seconds));
    } catch (e) { next(e); }
  });
}
