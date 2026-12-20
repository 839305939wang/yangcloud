import express from 'express';
import { authenticate } from '../../auth.ts';
import { registerModelRoutes } from './models.ts';
import { registerAgentRoutes } from './agents.ts';
import { registerSessionRoutes } from './sessions.ts';
import { registerEnvironmentRoutes } from './environments.ts';
import { registerSkillRoutes } from './skills.ts';
import { registerMemoryRoutes } from './memory.ts';
import { registerFileRoutes } from './files.ts';

/** Cloud API: the Qoder-compatible, workspace-scoped surface. */
export function createCloudRouter(): express.Router {
  const router = express.Router();
  router.use(authenticate);
  registerModelRoutes(router); registerAgentRoutes(router); registerSessionRoutes(router);
  registerEnvironmentRoutes(router); registerSkillRoutes(router); registerMemoryRoutes(router); registerFileRoutes(router);
  return router;
}
