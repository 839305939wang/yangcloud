import express from 'express';
import { authenticate } from '../../auth.ts';
import { registerTemplateRoutes } from './templates.ts';
import { registerOverviewRoutes } from './overview.ts';
import { registerCatalogRoutes } from './catalog.ts';
import { registerApiKeyRoutes } from './api-keys.ts';
import { registerFileRoutes } from './files.ts';
import { registerAttachmentLibraryRoutes } from './attachments.ts';
import { registerDeploymentRoutes } from './deployments.ts';
import { registerWebhookRoutes } from './webhooks.ts';
import { registerObservabilityRoutes } from './observability.ts';
import { registerTerminalRoutes } from './terminal.ts';
import { registerResourceListRoutes } from './resources.ts';
import { registerSessionListRoutes } from './sessions.ts';
import { registerAnswerBookmarkRoutes } from './answer-bookmarks.ts';
import { registerPromptAssistRoutes } from './prompt-assist.ts';
import { registerArchitectureRoutes } from './architecture.ts';
import { registerWorkspaceRoutes } from './workspace.ts';
import { registerToolApprovalRoutes } from './tool-approvals.ts';

/** Console BFF: aggregates and controls the workspace-facing product surfaces. */
export function createConsoleRouter(): express.Router {
  const router = express.Router();
  router.use(authenticate);
  registerTemplateRoutes(router); registerOverviewRoutes(router); registerCatalogRoutes(router);
  registerApiKeyRoutes(router); registerFileRoutes(router); registerAttachmentLibraryRoutes(router); registerDeploymentRoutes(router); registerWebhookRoutes(router);
  registerObservabilityRoutes(router); registerTerminalRoutes(router);
  registerResourceListRoutes(router); registerSessionListRoutes(router); registerAnswerBookmarkRoutes(router);
  registerPromptAssistRoutes(router);
  registerArchitectureRoutes(router);
  registerWorkspaceRoutes(router);
  registerToolApprovalRoutes(router);
  return router;
}
