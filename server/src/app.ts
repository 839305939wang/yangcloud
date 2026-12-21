import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { now, AppError } from './util.ts';
import { err } from './http.ts';
import { SkillPackageError } from './skill-package.ts';
import { authRouter, telemetryPrincipalForRequest } from './auth.ts';
import { registerInvitationAuthRoutes } from './invitations.ts';
import { createCloudRouter } from './routes/cloud/index.ts';
import { createConsoleRouter } from './routes/console/index.ts';
import { initRequestLogging, requestLoggingMiddleware } from './telemetry/request-log.ts';
import { readinessSnapshot } from './telemetry/runtime.ts';
import { APP_VERSION } from './version.ts';
import { remoteAccessPosture, publicRemoteAccessSummary } from './remote-access.ts';

/** Compose middleware and the three routers; no feature logic lives here. */
export function createApp(): express.Express {
  initRequestLogging();
  const app = express();
  app.disable('x-powered-by');
  // Local reverse proxies (Caddy/Tailscale Serve) connect over loopback. Trust forwarded
  // client addresses only from those local hops, never from an arbitrary direct peer.
  app.set('trust proxy', 'loopback');
  // Correlation and request logging must run before the body parser so malformed
  // and oversized payloads also receive an id and a structured error record.
  app.use(requestLoggingMiddleware());
  app.use(express.json({ limit: '4mb' }));
  app.use((req, res, next) => {
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('x-frame-options', 'DENY');
    res.setHeader('referrer-policy', 'no-referrer');
    res.setHeader('permissions-policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('content-security-policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
    if (remoteAccessPosture().hsts) res.setHeader('strict-transport-security', 'max-age=15552000');
    if (req.path.startsWith('/api/')) res.setHeader('cache-control', 'no-store');
    next();
  });
  app.use((req, res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origin = req.headers.origin;
      if (origin) {
        let sameHost = false;
        try { sameHost = new URL(origin).host === req.headers.host; } catch { sameHost = false; }
        if (!sameHost) return next(new AppError(403, '不允许跨源写入请求。', { type: 'permission_error', code: 'cross_origin_forbidden' }));
      }
    }
    next();
  });
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, status: 'ok', name: 'yangcloud', version: APP_VERSION, time: now(), uptime_s: Math.floor(process.uptime()), remote_access: publicRemoteAccessSummary() });
  });
  app.get('/api/health/live', (_req, res) => { res.json({ ok: true, status: 'live', time: now() }); });
  app.get('/api/health/ready', (_req, res) => { const snapshot = readinessSnapshot(); res.status(snapshot.ok ? 200 : 503).json(snapshot); });
  registerInvitationAuthRoutes(authRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/v1/cloud', createCloudRouter());
  app.use('/api/console', createConsoleRouter());
  app.use('/api', (_req, res) => { throw err(404, 'API 路径不存在。'); });

  const dist = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../web/dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist, { index: false, maxAge: 'no-cache' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (req.path.startsWith('/api/')) return next();
      res.setHeader('cache-control', 'no-cache'); res.sendFile(path.join(dist, 'index.html'));
    });
  } else {
    app.use((req, res, next) => { if (req.path.startsWith('/api/')) return next(); res.type('text/plain; charset=utf-8').send('YangCloud API is running. Build the web UI with: pnpm build'); });
  }
  app.use((error: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (res.headersSent) return;
    let status = Number(error?.status || 500); let type = error?.type; let message = String(error?.message || 'Internal server error');
    if (error instanceof SkillPackageError) { status = 400; type = 'invalid_request_error'; }
    if (error?.type === 'entity.too.large') { status = 413; message = '请求体超过 4MB 上限。'; }
    if (error instanceof SyntaxError && status === 400) message = 'Request body must be valid JSON.';
    if (status < 400 || status > 599) status = 500;
    if (type === 'entity.too.large' || !type || !/^[a-z_]+$/.test(type) || error instanceof SyntaxError) type = status === 404 ? 'not_found_error' : status === 401 ? 'authentication_error' : status >= 500 ? 'api_error' : 'invalid_request_error';
    if (!res.locals.telemetryWorkspaceId) {
      const principal = telemetryPrincipalForRequest(req);
      if (principal) { res.locals.telemetryWorkspaceId = principal.workspaceId; res.locals.telemetryActor = principal.actor; }
    }
    res.locals.telemetryErrorType = type;
    if (typeof error?.code === 'string' && error.code) res.locals.telemetryErrorCode = error.code;
    if (status >= 500) console.error('[api] ' + req.method + ' ' + req.path, error);
    res.status(status).json({ type: 'error', request_id: res.locals.requestId || crypto.randomUUID(), error: { type, message, ...(error?.code ? { code: error.code } : {}) } });
  });
  return app;
}
