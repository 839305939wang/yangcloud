import { B } from '../../http.ts';
import { currentWorkspaceId } from '../../tenant.ts';
import { AppError } from '../../util.ts';
import { GatewayError } from '../../gateway.ts';
import { parsePromptAssistInput, promptAssistErrorPayload, PromptAssistTimeoutError, resolvePromptAssistModel, runPromptAssist } from '../../services/prompt-assist-service.ts';
import type express from 'express';

/** Authenticated, ephemeral SSE helper for drafting/refining an Agent system prompt. Nothing is persisted except successful usage accounting. */
export function registerPromptAssistRoutes(router: express.Router): void {
  router.post('/agents/prompt-assist', async (req, res, next) => {
    let streaming = false;
    let closed = false;
    let heartbeat: NodeJS.Timeout | undefined;
    const controller = new AbortController();
    const write = (frame: string) => { if (closed || res.writableEnded) return; try { res.write(frame); } catch {} };
    const emit = (event: 'delta' | 'done' | 'error', data: Record<string, unknown>) => write('event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n');
    const cleanup = () => { if (heartbeat) { clearInterval(heartbeat); heartbeat = undefined; } };
    res.on('close', () => { closed = true; cleanup(); if (!res.writableEnded) controller.abort(); });
    req.on('aborted', () => { closed = true; cleanup(); controller.abort(); });
    try {
      const input = parsePromptAssistInput(B(req));
      resolvePromptAssistModel(input.model);
      const workspaceId = currentWorkspaceId();
      res.status(200);
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();
      streaming = true;
      write(': connected\n\n');
      heartbeat = setInterval(() => write(': heartbeat\n\n'), 15000);
      heartbeat.unref?.();
      try {
        await runPromptAssist(input, emit, { workspaceId, signal: controller.signal });
      } catch (error) {
        if (closed) return;
        if (error instanceof PromptAssistTimeoutError) {
          emit('error', { message: '生成超时，请缩短说明后重试；已生成的内容未应用。', code: 'prompt_assist_timeout', type: 'api_error' });
        } else {
          if (!(error instanceof AppError) && !(error instanceof GatewayError)) console.error('[prompt-assist] internal error:', error instanceof Error ? error.name : 'unknown');
          emit('error', promptAssistErrorPayload(error));
        }
      } finally {
        cleanup();
        closed = true;
        if (!res.writableEnded) res.end();
      }
    } catch (error) {
      cleanup();
      if (!streaming) { next(error); return; }
      closed = true;
      if (!res.writableEnded) res.end();
    }
  });
}
