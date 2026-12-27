// Presentation model for the per-session native web-tool opt-in. It never mutates Agent tools.
export const SESSION_WEB_TOOL_NAMES = ['WebSearch', 'WebFetch'] as const;

export type AgentWebToolsAvailability = { hasSearch: boolean; hasFetch: boolean; both: boolean };

export type SessionWebToolsCopy = { inherited: boolean; label: string; help: string; title: string; onTitle: string; offTitle: string };

export function agentWebToolsAvailability(agent: unknown): AgentWebToolsAvailability {
  const tools = agent && typeof agent === 'object' && Array.isArray((agent as { tools?: unknown }).tools) ? (agent as { tools: unknown[] }).tools : [];
  const names: string[] = [];
  for (const def of tools) {
    if (typeof def === 'string') names.push(def);
    else if (def && typeof def === 'object') {
      const entry = def as { enabled_tools?: unknown; name?: unknown };
      if (Array.isArray(entry.enabled_tools)) {
        for (const name of entry.enabled_tools) if (typeof name === 'string') names.push(name);
      } else if (typeof entry.name === 'string') names.push(entry.name);
    }
  }
  // Mirrors the runtime: an Agent snapshot with no recognizable tool names falls back to all core tools.
  const fallback = names.length === 0;
  const hasSearch = fallback || names.includes('WebSearch');
  const hasFetch = fallback || names.includes('WebFetch');
  return { hasSearch, hasFetch, both: hasSearch && hasFetch };
}

export function sessionWebToolsCopy(agent: unknown, enabled: boolean, saving = false): SessionWebToolsCopy {
  const available = agentWebToolsAvailability(agent);
  if (available.both) {
    return {
      inherited: true, label: 'Agent 已含联网',
      help: '当前 Agent 已提供 WebSearch 与 WebFetch，本会话可直接使用，无需追加。',
      title: '当前 Agent 已启用 WebSearch 与 WebFetch，本会话可直接使用，无需追加。', onTitle: '', offTitle: '',
    };
  }
  const missing = [!available.hasSearch && 'WebSearch', !available.hasFetch && 'WebFetch'].filter(Boolean).join(' 与 ');
  const partial = available.hasSearch || available.hasFetch;
  const label = saving ? '正在保存…' : enabled ? (partial ? '本会话联网已补齐' : '本会话联网已开启') : (partial ? '补齐本会话联网' : '启用本会话联网');
  const offTitle = partial ? `只为这个会话补齐缺少的 ${missing}，不修改 Agent、模型或已有工具；查资料时避免用命令反复抓取。` : '只为这个会话追加 WebSearch 与 WebFetch，不修改 Agent、模型或已有工具；查资料时避免用命令反复抓取。';
  const onTitle = '关闭本会话追加的联网工具。Agent 原本提供的工具不会改变。';
  const help = saving ? '正在保存联网设置…' : enabled ? '已为本会话追加联网工具；仅影响接下来的回合，仍受答复方式与 Environment 网络限制。' : partial ? `当前 Agent 已提供 ${available.hasSearch ? 'WebSearch' : 'WebFetch'}；补齐本会话只会追加缺少的 ${missing}，不修改 Agent，仍受答复方式与 Environment 网络限制。查实时资料或网页时建议补齐，避免用命令反复抓取。` : '只为这个会话追加 WebSearch 与 WebFetch，不修改 Agent；只在执行或咨询答复且 Environment 允许联网时生效。查实时资料或网页时建议开启，避免用命令反复抓取。';
  return { inherited: false, label, help, title: saving ? '正在保存联网设置…' : enabled ? onTitle : offTitle, onTitle, offTitle };
}
