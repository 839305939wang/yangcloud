import express from 'express';
import { authenticate } from '../../auth.ts';
import { registerModelRoutes } from './models.ts';
import { registerAgentRoutes } from './agents.ts';
import { registerSessionRoutes } from './sessions.ts';
import { registerEnvironmentRoutes } from './environments.ts';
import { registerSkillRoutes } from './skills.ts';
import { registerMemoryRoutes } from './memory.ts';
import { registerFileRoutes } from './files.ts';

/** YangCloud API: the workspace-scoped surface under /api/v1/cloud. */
export function createCloudRouter(): express.Router {
  const router = express.Router();
  router.use(authenticate);
  registerModelRoutes(router); registerAgentRoutes(router); registerSessionRoutes(router);
  registerEnvironmentRoutes(router); registerSkillRoutes(router); registerMemoryRoutes(router); registerFileRoutes(router);
  return router;
}
