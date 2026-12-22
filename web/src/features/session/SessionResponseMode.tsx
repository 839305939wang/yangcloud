import { useEffect, useId, useRef } from 'react';
import { AlertCircle, MessageCircle } from 'lucide-react';
import { Select, type SelectOption } from '../../components';
import type { AgentResponseMode } from '../agent-editor/responseMode';

// Descriptions stay short enough for the desktop menu; the hint below carries the exact limits.
const MODE_OPTIONS: SelectOption[] = [
  { value: 'execute', label: '执行任务', description: '可调用工具完成多步任务，适合写代码、查资料和修改文件。' },
  { value: 'consult', label: '咨询答复', description: '优先直接回答，仅必要时用工具核验；最多 5 个模型步骤（重试另计）。' },
  { value: 'direct', label: '纯对话', description: '不提供任何工具，只根据对话、附件与已有知识回答，适合闲聊、翻译与润色。' },
];

const MODE_DETAILS: Record<AgentResponseMode, string> = {
  execute: '可使用工具推进多步工作，适合编码、研究和修改文件。',
  consult: '优先直接回答，只在确有必要时使用少量工具核验；最多 5 个模型步骤（含自动收尾，校验重试另计）。',
  direct: '不提供任何工具；只基于当前对话、附件和已有知识直接回答，最多 1 个模型步骤（校验重试另计）。',
};

type Props = {
  value: AgentResponseMode;
  disabled: boolean;
  saving: boolean;
  error: string;
  hint?: string;
  onChange: (mode: AgentResponseMode) => void;
};

export default function SessionResponseMode({ value, disabled, saving, error, hint, onChange }: Props) {
  const helpId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const wasSavingRef = useRef(false);
  // The trigger is disabled while PATCH is in flight, so the browser moves focus to <body>.
  // Restore it only after the save settles, and only if the user has not focused elsewhere.
  useEffect(() => {
    if (saving) { wasSavingRef.current = true; return; }
    if (!wasSavingRef.current || disabled) return;
    wasSavingRef.current = false;
    if (document.activeElement === document.body) rootRef.current?.querySelector<HTMLButtonElement>('.session-mode-select')?.focus();
  }, [saving, disabled]);
  return <div className="session-mode-bar" ref={rootRef}>
    <div className="session-mode-head">
      <span className="session-mode-title"><MessageCircle size={14} aria-hidden="true" /> 本会话答复方式</span>
      <div className="session-mode-actions">
        <Select label="本会话答复方式" value={value} options={MODE_OPTIONS} disabled={disabled || saving} ariaDescribedBy={helpId} menuMinWidth={480} className="session-mode-select" onChange={next => onChange(next === 'consult' ? 'consult' : next === 'direct' ? 'direct' : 'execute')} />
        {saving ? <span className="session-mode-saving" role="status">正在保存…</span> : null}
      </div>
    </div>
    <p id={helpId} className="session-mode-help">{hint || (MODE_DETAILS[value] + ' 仅影响本会话接下来的回合，不修改 Agent。')}</p>
    {error ? <div className="session-mode-error" role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{error}</span></div> : null}
  </div>;
}
