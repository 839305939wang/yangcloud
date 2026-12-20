import express from 'express';
import { get } from '../../db.ts';
import { getCachedCatalog } from '../../model-catalog.ts';
import { supportsImage } from '../../attachments.ts';

export function registerModelRoutes(router: express.Router): void {
router.get('/models', (_req, res) => {
  const cat = getCachedCatalog();
  const data = cat.models.map((m: any) => ({
    id: m.model_key, type: 'model', display_name: m.name, source: m.provider, is_enabled: m.availability === 'available', is_new: !!m.featured,
    is_vl: supportsImage(m), input_audio: false, price_factor: 1, modalities: m.modalities,
    efforts: m.effort || [], default_effort: (m.effort && m.effort[0]) || null, max_input_tokens: m.context_window || 0, default_context_window: m.context_window || 0,
    available_context_windows: m.context_window ? [m.context_window] : [], context_window: m.context_window, max_output: m.max_output,
    description: m.description || '', provider_name: m.provider_name, family: m.family || '', reasoning: !!m.reasoning, tools: !!m.tools,
    availability: m.availability, availability_detail: m.availability_detail || null, pricing_estimated: !!m.pricing_estimated, pricing: m.pricing || null,
  }));
  res.json({ data, has_more: false });
});
}
