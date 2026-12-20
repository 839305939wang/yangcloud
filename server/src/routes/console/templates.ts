import express from 'express';
import { get, run } from '../../db.ts';
import { rid, now } from '../../util.ts';
import { getModelInfo } from '../../model-catalog.ts';
import { publicAgent } from '../../serialize.ts';
import { currentWorkspaceId } from '../../tenant.ts';
import { listScenarioTemplates, getScenarioTemplate, TEMPLATE_LIBRARY_VERSION } from '../../scenario-templates.ts';
import { err, B, strField, qs, consolePaging, pageInfo, searchTerm } from '../../http.ts';
import { modelSpec, persistAgentSnapshot } from '../../services/agent-service.ts';
import { normalizeSkillBindings } from '../../services/skill-service.ts';

export function registerTemplateRoutes(router: express.Router): void {
// ---- Scenario template library (curated, workspace-independent) ----
router.get('/templates', (req, res) => {
  const p = consolePaging(req, 12, 100); const all = listScenarioTemplates(); const q = searchTerm(req).toLowerCase();
  const category = qs(req, 'category') || '';
  const searched = q ? all.filter((t: any) => JSON.stringify(t).toLowerCase().includes(q)) : all;
  const cats = new Map<string, { id: string; label: string; count: number }>();
  for (const t of searched) { const c = cats.get(t.category) || { id: t.category, label: t.category_label, count: 0 }; c.count++; cats.set(t.category, c); }
  const filtered = category ? searched.filter((t: any) => t.category === category) : searched;
  const data = filtered.slice(p.offset, p.offset + p.limit);
  res.json({ data, categories: Array.from(cats.values()), version: TEMPLATE_LIBRARY_VERSION, note: '模板只创建当前工作区自己的普通 Agent；不会跨租户共享会话或文件。', catalog_total: all.length, total: filtered.length, pagination: pageInfo(filtered.length, p.page, p.pageSize) });
});
router.post('/templates/:id/instantiate', (req, res) => {
  const t = getScenarioTemplate(req.params.id);
  if (!t) throw err(404, '模板不存在或已下线。');
  const b = B(req);
  const name = b.name === undefined ? t.name : strField(b.name, 'name', 1, 256).trim();
  if (!name) throw err(400, 'name 不能为空。');
  let model = t.model; let effort: string | null = t.effort;
  if (b.model !== undefined) { const ms = modelSpec(b.model); model = ms.key; effort = ms.effort === null ? (model === t.model ? t.effort : null) : ms.effort; }
  const info = getModelInfo(model);
  if (!info) throw err(400, '未知模型：' + model + '。');
  if (info.type !== 'chat') throw err(400, '模板只能使用 chat 类型的对话模型。', 'invalid_request_error', 'model_not_available');
  if (info.availability === 'policy_restricted') throw err(400, info.availability_detail || '该模型已被策略限制。', 'invalid_request_error', 'model_not_available');
  if (b.effort !== undefined && b.effort !== null) { effort = String(b.effort); if (Array.isArray(info.effort) && info.effort.length && !info.effort.includes(effort)) throw err(400, '该模型不支持所选推理强度：' + effort + '。'); }
  const skills = normalizeSkillBindings(currentWorkspaceId(), t.skills || []);
  const tools = JSON.stringify([{ type: 'agent_toolset_20260401', enabled_tools: t.tools }]);
  const metadata = JSON.stringify({ template_id: t.id, template_version: t.version, library_version: TEMPLATE_LIBRARY_VERSION });
  const id = rid('agent'); const ts = now();
  run('INSERT INTO agents (id,workspace_id,name,description,model,system_prompt,temperature,color,icon,skills,version,archived_at,created_at,updated_at,tools,mcp_servers,metadata,multiagent,effort,context_window) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    id, currentWorkspaceId(), name, t.description, model, t.system_prompt, 0.7, t.color, t.icon, JSON.stringify(skills), 1, null, ts, ts, tools, '[]', metadata, null, effort, info.context_window || null);
  persistAgentSnapshot(get('SELECT * FROM agents WHERE id = ?', id));
  res.json({ template_id: t.id, template_version: t.version, agent: publicAgent(get('SELECT * FROM agents WHERE id = ?', id)) });
});
}
