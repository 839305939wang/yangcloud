import { all, get } from './db.ts';
import { environmentConfigFromRow, publicEnvironmentConfig } from './environment-config.ts';
import { parseJson } from './util.ts';
function J(v:any,fb:any){ if(typeof v==='string') return parseJson(v,fb); return v ?? fb; }
import { getModelInfo } from './model-catalog.ts';
import { publicSkillView, type SkillRow } from './services/skill-service.ts';
import { sandboxIdleTtlMs } from './sandbox.ts';
import { effectiveResponseMode } from './agent-response-mode.ts';
import { sessionModelKey, sessionModelSource } from './session-model.ts';
import { serverDefaultMaxSteps, sessionMaxSteps, sessionMaxStepsSource } from './session-step-limit.ts';
import { serverDefaultMaxToolCalls, sessionMaxToolCalls, sessionMaxToolCallsSource } from './session-tool-budget.ts';
import { deploymentScheduleFromRow } from './deployment-schedule.ts';
import { queuedFollowupsFor } from './session-followups.ts';
import { sessionDisabledTools } from './session-tool-controls.ts';
import { sessionInstructions } from './session-instructions.ts';
import { sessionReasoningEffort, supportedReasoningEfforts } from './reasoning-effort.ts';
import { sessionMemoryStoreId } from './session-memory-store.ts';

export function sandboxLifecyclePublic(s: any): any {
  const ttl = sandboxIdleTtlMs();
  let state = 'not_started';
  if (s.deleted_at) state = 'deleted';
  else if (s.archived_at) state = 'archived';
  else if (s.status === 'running' || s.status === 'rescheduling') state = 'running';
  else if (s.sandbox_state === 'recycled') state = 'recycled';
  else if (s.sandbox_state === 'running') state = 'running';
  // The idle clock exists only while the session is truly idle. A live turn or terminal hides it.
  const idleSince = state === 'running' && s.status === 'idle' ? (s.sandbox_idle_since || null) : null;
  let idleDeadline: string | null = null;
  if (idleSince && ttl > 0) { const parsed = Date.parse(idleSince); if (Number.isFinite(parsed)) idleDeadline = new Date(parsed + ttl).toISOString(); }
  return { state, idle_since: idleSince, idle_deadline: idleDeadline, idle_ttl_ms: ttl, recycled_at: s.sandbox_recycled_at || null, recycle_count: Number(s.sandbox_recycle_count || 0) };
}

export function agentToolset(tools: any): any[] {
  const t = parseJson(tools, []);
  if (Array.isArray(t) && t.length) return t;
  return [{ type: 'agent_toolset_20260401', enabled_tools: ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebSearch', 'WebFetch'] }];
}

export function publicAgent(a: any): any {
  if (!a) return null;
  const info = getModelInfo(a.model);
  return {
    id: a.id, type: 'agent', name: a.name, description: a.description || '', model: a.model,
    system: a.system_prompt || '', tools: agentToolset(a.tools), mcp_servers: J(a.mcp_servers, []),
    skills: J(a.skills, []), metadata: J(a.metadata, {}), multiagent: J(a.multiagent, null),
    version: a.version, archived_at: a.archived_at || null, created_at: a.created_at, updated_at: a.updated_at,
    effort: a.effort || null, context_window: a.context_window || info?.context_window || null,
    _ui: { color: a.color || 'emerald', icon: a.icon || 'bot', temperature: a.temperature ?? 0.7, model_name: info?.name || a.model, provider: info?.provider || '', provider_name: info?.provider_name || '', availability: info?.availability || 'unknown' },
  };
}

export function nestedAgent(a: any): any {
  if (!a) return null;
  const info = getModelInfo(a.model);
  return {
    id: a.id, type: 'agent', version: a.version || 1, name: a.name, description: a.description || '',
    model: { id: a.model, effective_context_window: a.context_window || info?.context_window || 0 },
    system: a.system_prompt || '', tools: agentToolset(a.tools), skills: J(a.skills, []), mcp_servers: J(a.mcp_servers, []),
  };
}

export function sessionPublic(s: any): any {
  const snapshot: any = parseJson<any>(s.agent_snapshot, null) || get('SELECT * FROM agents WHERE id = ?', s.agent_id) || { id: s.agent_id, name: '未知智能体', model: s.model || '', system_prompt: '' };
  const created = Date.parse(s.created_at);
  const duration = Number.isFinite(created) ? Math.max(0, Math.floor((Date.now() - created) / 1000)) : 0;
  const modelKey = sessionModelKey(s.model || snapshot.model || '', s.model_override);
  const info = getModelInfo(modelKey);
  const effort = sessionReasoningEffort(s, info, snapshot);
  const queuedFollowups = queuedFollowupsFor(s.id);
  return {
    id: s.id, type: 'session', agent: nestedAgent(snapshot), environment_id: s.environment_id || null,
    title: s.title || '', status: s.deleted_at ? 'terminated' : s.status, metadata: J(s.metadata, {}),
    model: modelKey, model_source: sessionModelSource(s.model_override),
    // v4.85 effective reasoning strength for future model calls; invalid legacy values resolve to the model default.
    reasoning_effort: effort.value, reasoning_effort_source: effort.source, reasoning_efforts: supportedReasoningEfforts(info),
    // v4.82 effective logical-step budget for the next ordinary turn; the override column stays private.
    max_steps: sessionMaxSteps(s), max_steps_source: sessionMaxStepsSource(s), default_max_steps: serverDefaultMaxSteps(),
    // v4.97 effective executed-tool-call budget for the next ordinary turn; the override column stays private.
    max_tool_calls: sessionMaxToolCalls(s), max_tool_calls_source: sessionMaxToolCallsSource(s), default_max_tool_calls: serverDefaultMaxToolCalls(),
    // Public effective posture; response_mode_override stays private so rollback/inheritance semantics remain a server detail.
    response_mode: effectiveResponseMode(J(snapshot.metadata, {}), s.response_mode),
    resources: J(s.resources, []), vault_ids: J(s.vault_ids, []), deployment_id: null, outcome_evaluations: [],
    stats: { active_seconds: Math.round(s.active_seconds || 0), duration_seconds: duration },
    environment_variables: J(s.environment_variables, {}), archived_at: s.archived_at || null, pinned_at: s.pinned_at || null,
    web_tools_enabled: !!s.web_tools_enabled,
    // v4.91: Bash/Write/Edit pause for an explicit console decision in future ordinary turns.
    confirm_tool_calls: !!s.confirm_tool_calls,
    // v4.83: core tools omitted only for this session; [] means follow the frozen Agent tool list.
    disabled_tools: sessionDisabledTools(s),
    // v4.84: prompt-level guidance saved for this session's future turns; never a permission.
    user_instructions: sessionInstructions(s),
    queued_followup: queuedFollowups[0] || null,
    queued_followups: queuedFollowups,
    created_at: s.created_at, updated_at: s.updated_at,
    usage: { model_credits: Number(s.model_credits || 0), sandbox_runtime_credits: Number(s.sandbox_runtime_credits || 0), tool_credits: J(s.tool_credits, {}), total_credits: Number(s.total_credits || 0) },
    sandbox: sandboxLifecyclePublic(s),
    // Console presentation extras; not required for API clients.
    stop_reason: parseJson(s.stop_reason, null), memory_store_id: sessionMemoryStoreId(s),
    budget: parseJson(s.budget, null), last_message_at: s.last_message_at || null, input_tokens: s.input_tokens || 0, output_tokens: s.output_tokens || 0,
    _ui: { model_key: modelKey, model_name: info?.name || modelKey, provider_name: info?.provider_name || '', color: snapshot.color || 'emerald', icon: snapshot.icon || 'bot', agent_name: snapshot.name || '', active_seconds_raw: s.active_seconds || 0 },
  };
}

export function publicEnvironment(e: any): any {
  return {
    id: e.id, type: 'environment', name: e.name, description: e.description || '', image: e.image, cpu: e.cpu, memory_mb: e.memory_mb,
    network: e.network, timeout_s: e.timeout_s, is_default: !!e.is_default, archived_at: e.archived_at || null,
    last_used_at: e.last_used_at || null, created_at: e.created_at, updated_at: e.updated_at,
    config: publicEnvironmentConfig(environmentConfigFromRow(e)),
  };
}

export function publicSkill(s: any): any {
  return publicSkillView(s as SkillRow);
}

export function publicMemoryStore(st: any): any {
  const entries = all<any>('SELECT * FROM memories WHERE store_id = ? ORDER BY created_at ASC', st.id);
  return { id: st.id, type: 'memory_store', name: st.name, description: st.description || '', entries_count: entries.length, entries: entries.map(m => ({ id: m.id, content: m.content, created_at: m.created_at, updated_at: m.updated_at || m.created_at, source: m.source === 'agent' ? 'agent' : 'manual', source_session_id: m.source_session_id || null, source_turn_id: m.source_turn_id || null })), created_at: st.created_at, updated_at: st.updated_at };
}

export function publicDeployment(d: any): any {
  const a = get<any>('SELECT * FROM agents WHERE id = ?', d.agent_id);
  return { id: d.id, type: 'deployment', name: d.name, description: d.description || '', agent_id: d.agent_id, agent_name: a?.name || '', environment_id: d.environment_id || null, prompt: d.prompt || '', interval_minutes: d.interval_minutes || null, schedule: deploymentScheduleFromRow(d), enabled: !!d.enabled, last_run_at: d.last_run_at || null, next_run_at: d.next_run_at || null, created_at: d.created_at, updated_at: d.updated_at };
}

export function listResponse(data: any[], total: number, offset: number, limit: number): any {
  return { data, first_id: data[0]?.id ?? null, last_id: data[data.length - 1]?.id ?? null, has_more: offset + data.length < total, next_page: offset + data.length < total ? String(offset + data.length) : null };
}
