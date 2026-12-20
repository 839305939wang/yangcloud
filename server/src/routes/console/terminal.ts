import express from 'express';
import { currentWorkspaceId } from '../../tenant.ts';
import { findSession } from '../../services/session-service.ts';
import { listTerminalSessions } from '../../terminal-service.ts';

/** Read-only terminal audit metadata for a session. Keystrokes and output are never stored. */
export function registerTerminalRoutes(router: express.Router): void {
  router.get('/sessions/:sessionId/terminals', (req, res) => {
    const s = findSession(req.params.sessionId);
    const raw = Number(req.query.limit || 20);
    const limit = Number.isFinite(raw) ? Math.max(1, Math.min(100, Math.trunc(raw))) : 20;
    const result = listTerminalSessions(currentWorkspaceId(), s.id, limit);
    res.json({ data: result.items, total: result.total });
  });
}
