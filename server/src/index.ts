import { initDb } from './db.ts';
import { recoverTurns, shutdownRunners } from './runner.ts';
import { createApp } from './app.ts';
import { runDueDeployments } from './services/deployment-service.ts';
import { cleanupOrphanSandboxes } from './sandbox.ts';
import { startWebhookWorker, stopWebhookWorker } from './webhooks.ts';
import { flushRequestLogs } from './telemetry/request-log.ts';

initDb();
recoverTurns();
startWebhookWorker();

const app = createApp();
const PORT = Number(process.env.PORT || 4310);
const HOST = process.env.HOST || '127.0.0.1';
const server = app.listen(PORT, HOST, () => {
  console.log('[yangcloud] Cloud Agents console: http://' + HOST + ':' + PORT);
  console.log('[yangcloud] Qoder-compatible API base: http://' + HOST + ':' + PORT + '/api/v1/cloud');
});

const deployTimer = setInterval(() => { try { runDueDeployments(); } catch (e: any) { console.error('[deployments] tick failed', e?.message || e); } }, 20_000);
deployTimer.unref();
try { cleanupOrphanSandboxes(); } catch (e: any) { console.warn('[sandbox] cleanup skipped:', e?.message || e); }

let closing = false;
async function shutdown(signal: string): Promise<void> {
  if (closing) return; closing = true;
  console.log('[yangcloud] ' + signal + ' received; shutting down...');
  clearInterval(deployTimer);
  stopWebhookWorker();
  await shutdownRunners().catch(() => {});
  await new Promise<void>(resolve => server.close(() => resolve()));
  await flushRequestLogs();
  process.exit(0);
}
process.on('SIGINT', () => { void shutdown('SIGINT'); });
process.on('SIGTERM', () => { void shutdown('SIGTERM'); });
