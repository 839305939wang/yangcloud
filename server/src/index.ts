import { initDb } from './db.ts';
import { recoverTurns, shutdownRunners } from './runner.ts';
import { createApp } from './app.ts';
import { runDueDeployments } from './services/deployment-service.ts';
import { cleanupOrphanSandboxes } from './sandbox.ts';
import { startWebhookWorker, stopWebhookWorker } from './webhooks.ts';
import { flushRequestLogs } from './telemetry/request-log.ts';
import { startModelGateway, stopModelGateway } from './model-gateway.ts';
import { attachTerminalUpgrade, reconcileTerminalSessions, shutdownTerminals } from './terminal-service.ts';

initDb();
const staleTerminals = reconcileTerminalSessions();
if (staleTerminals) console.log('[terminal] reconciled ' + staleTerminals + ' stale terminal audit lease(s) after host restart; workspace authority markers are preserved');
await startModelGateway();
console.log('[yangcloud] Sandbox Model Gateway listening on internal port');
recoverTurns();
startWebhookWorker();

const app = createApp();
const PORT = Number(process.env.PORT || 4310);
const HOST = process.env.HOST || '127.0.0.1';
const server = app.listen(PORT, HOST, () => {
  console.log('[yangcloud] Cloud Agents console: http://' + HOST + ':' + PORT);
  console.log('[yangcloud] Qoder-compatible API base: http://' + HOST + ':' + PORT + '/api/v1/cloud');
});
attachTerminalUpgrade(server);

const deployTimer = setInterval(() => { try { runDueDeployments(); } catch (e: any) { console.error('[deployments] tick failed', e?.message || e); } }, 20_000);
deployTimer.unref();
const cleanup = (): void => { cleanupOrphanSandboxes().catch((e: any) => console.warn('[sandbox] cleanup skipped:', e?.message || e)); };
cleanup();
// Archived/deleted containers release memory promptly; reap leftovers at most once a minute.
const sandboxCleanupTimer = setInterval(cleanup, 60_000);
sandboxCleanupTimer.unref();

let closing = false;
async function shutdown(signal: string): Promise<void> {
  if (closing) return; closing = true;
  console.log('[yangcloud] ' + signal + ' received; shutting down...');
  clearInterval(deployTimer);
  clearInterval(sandboxCleanupTimer);
  stopWebhookWorker();
  await Promise.all([
    shutdownRunners().catch(() => {}),
    shutdownTerminals(20_000).catch(e => console.warn('[terminal] shutdown failed:', e?.message || e)),
  ]);
  await stopModelGateway().catch(() => {});
  await new Promise<void>(resolve => server.close(() => resolve()));
  await flushRequestLogs();
  process.exit(0);
}
process.on('SIGINT', () => { void shutdown('SIGINT'); });
process.on('SIGTERM', () => { void shutdown('SIGTERM'); });
