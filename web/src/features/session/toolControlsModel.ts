// Presentation rules for per-session switches over the six controllable core tools.
// Mirrors server/src/session-tool-controls.ts. Web tools use their own existing toggle.
export type ControllableTool = { name: string; label: string; description: string };
export const SESSION_CONTROLLABLE_TOOLS: ControllableTool[] = [
  { name: 'Bash', label: '运行命令', description: '在隔离沙箱中执行命令、运行程序和脚本。' },
  { name: 'Read', label: '读取文件', description: '读取工作区中的文本文件，可指定起始行与行数。' },
  { name: 'Write', label: '写入文件', description: '在工作区新建或覆盖文件。' },
  { name: 'Edit', label: '编辑文件', description: '在工作区中精确替换一段文本。' },
  { name: 'Glob', label: '查找文件', description: '按文件名通配符查找工作区中的文件。' },
  { name: 'Grep', label: '搜索内容', description: '用正则表达式搜索工作区中的文本内容。' },
];

/** Return the six-tool availability from the frozen Agent snapshot (no recognizable names falls back to all). */
export function sessionControllableAvailability(agent: any): Record<string, boolean> {
  const defs = Array.isArray(agent?.tools) ? agent.tools : [];
  let names: string[] = [];
  for (const def of defs) {
    if (typeof def === 'string') names.push(def);
    else if (def && typeof def === 'object') {
      if (Array.isArray(def.enabled_tools)) for (const n of def.enabled_tools) if (typeof n === 'string') names.push(n);
      else if (typeof def.name === 'string') names.push(def.name);
    }
  }
  names = [...new Set(names)];
  const fallback = names.length === 0;
  const out: Record<string, boolean> = {};
  for (const t of SESSION_CONTROLLABLE_TOOLS) out[t.name] = fallback || names.includes(t.name);
  return out;
}

/** Canonical disabled list for the draft: only available tools can be switched off here. */
export function disabledToolsFromDraft(agent: any, enabled: readonly string[]): string[] {
  const available = sessionControllableAvailability(agent);
  const on = new Set(enabled);
  return SESSION_CONTROLLABLE_TOOLS.filter(t => available[t.name] && !on.has(t.name)).map(t => t.name);
}
