import { Bot, Code2, PenLine, Search, Sparkles, Terminal } from 'lucide-react';

export const AGENT_COLORS = [
  { key: 'emerald', label: '翡翠绿' }, { key: 'violet', label: '紫罗兰' }, { key: 'amber', label: '琥珀黄' },
  { key: 'sky', label: '天空蓝' }, { key: 'rose', label: '玫瑰红' }, { key: 'orange', label: '活力橙' },
  { key: 'teal', label: '松石绿' }, { key: 'slate', label: '石墨灰' },
];
export const AGENT_ICONS = [
  { key: 'code', label: '代码' }, { key: 'search', label: '研究' }, { key: 'pen', label: '写作' },
  { key: 'sparkles', label: '创意' }, { key: 'bot', label: '通用' }, { key: 'terminal', label: '终端' },
];
export function AgentGlyph({ icon = 'code', color = 'emerald', size = 'md', name }: { icon?: string; color?: string; size?: 'xs' | 'sm' | 'md' | 'lg'; name?: string }) {
  const px = size === 'xs' ? 14 : size === 'sm' ? 18 : size === 'md' ? 23 : 32;
  const ic = icon === 'search' ? <Search size={px} /> : icon === 'pen' ? <PenLine size={px} /> : icon === 'sparkles' ? <Sparkles size={px} /> : icon === 'bot' ? <Bot size={px} /> : icon === 'terminal' ? <Terminal size={px} /> : <Code2 size={px} />;
  return <span className={'glyph glyph-' + color + ' glyph-' + size} title={name}>{ic}</span>;
}
