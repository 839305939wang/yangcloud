import express from 'express';
import { get } from '../../db.ts';
import { getCachedCatalog, providers, refreshCatalog } from '../../model-catalog.ts';

export function registerCatalogRoutes(router: express.Router): void {
router.get('/models', (_req, res) => {
  const cat = getCachedCatalog(); res.json({ models: cat.models, refreshed_at: cat.refreshed_at, live: cat.live, note: cat.note || '', providers: providers() });
});
router.post('/models/refresh', async (_req, res) => { const cat = await refreshCatalog(); res.json({ models: cat.models, refreshed_at: cat.refreshed_at, live: cat.live, note: cat.note || '', providers: providers() }); });
}
