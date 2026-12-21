import { initDb } from './db.ts';
import { recoverTurns, shutdownRunners } from './runner.ts';
import { createApp } from './app.ts';
import { runDueDeployments } from './services/deployment-service.ts';
import { sandboxSweepIntervalMs, sweepIdleSandboxes } from './sandbox.ts';
import { startWebhookWorker, stopWebhookWorker } from './webhooks.ts';
import { flushRequestLogs } from './telemetry/request-log.ts';
import { startModelGateway, stopModelGateway } from './model-gateway.ts';
import { attachTerminalUpgrade, reconcileTerminalSessions, shutdownTerminals } from './terminal-service.ts';
import { attachmentSweepIntervalMs, sweepOrphanAttachments } from './attachments.ts';

initDb();
const startupAttachmentSweep = sweepOrphanAttachments();
if (startupAttachmentSweep.deleted > 0 || startupAttachmentSweep.failed > 0) console.log('[attachments] startup orphan sweep deleted ' + startupAttachmentSweep.deleted + ', referenced retained ' + startupAttachmentSweep.referenced + ', failed ' + startupAttachmentSweep.failed);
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
  console.log('[yangcloud] Cloud API base: http://' + HOST + ':' + PORT + '/api/v1/cloud');
});
attachTerminalUpgrade(server);

const deployTimer = setInterval(() => { try { runDueDeployments(); } catch (e: any) { console.error('[deployments] tick failed', e?.message || e); } }, 20_000);
deployTimer.unref();
let sandboxSweepRunning = false;
const cleanup = async (): Promise<void> => {
  if (sandboxSweepRunning) return; sandboxSweepRunning = true;
  try {
    const result = await sweepIdleSandboxes();
    if (result.reclaimed > 0) console.log('[sandbox] maintenance sweep reclaimed ' + result.reclaimed + ' idle container(s); workspace volumes and host canonical files remain');
  } catch (e: any) { console.warn('[sandbox] cleanup skipped:', e?.message || e); }
  finally { sandboxSweepRunning = false; }
};
void cleanup();
// Archived/deleted containers release memory promptly; eligible idle containers are reclaimed by TTL.
const sandboxCleanupTimer = setInterval(() => { void cleanup(); }, sandboxSweepIntervalMs());
sandboxCleanupTimer.unref();
const attachmentSweepTimer = setInterval(() => {
  try {
    const swept = sweepOrphanAttachments();
    if (swept.deleted > 0 || swept.failed > 0) console.log('[attachments] orphan sweep deleted ' + swept.deleted + ', referenced retained ' + swept.referenced + ', failed ' + swept.failed);
  } catch (e: any) { console.warn('[attachments] orphan sweep skipped: ' + (e?.message || e)); }
}, attachmentSweepIntervalMs());
attachmentSweepTimer.unref();

let closing = false;
async function shutdown(signal: string): Promise<void> {
  if (closing) return; closing = true;
  console.log('[yangcloud] ' + signal + ' received; shutting down...');
  clearInterval(deployTimer);
  clearInterval(sandboxCleanupTimer);
  clearInterval(attachmentSweepTimer);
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
