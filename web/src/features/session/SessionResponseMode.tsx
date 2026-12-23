import { useEffect, useId, useRef } from 'react';
import { AlertCircle, CheckCircle2, Globe, LoaderCircle, MessageCircle } from 'lucide-react';
import { Select, type SelectOption } from '../../components';
import type { AgentResponseMode } from '../agent-editor/responseMode';
import type { Session } from '../../types';
import { sessionWebToolsCopy } from './sessionWebTools';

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

type WebToolsControl = {
  session: Session; saving: boolean; error: string; disabled: boolean; hint?: string; onToggle: () => void;
};

type Props = {
  value: AgentResponseMode;
  disabled: boolean;
  saving: boolean;
  error: string;
  hint?: string;
  onChange: (mode: AgentResponseMode) => void;
  webTools?: WebToolsControl;
};

export default function SessionResponseMode({ value, disabled, saving, error, hint, onChange, webTools }: Props) {
  const helpId = useId();
  const webHelpId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const wasSavingRef = useRef(false);
  const wasWebSavingRef = useRef(false);
  // The trigger is disabled while PATCH is in flight, so the browser moves focus to <body>.
  // Restore it only after the save settles, and only if the user has not focused elsewhere.
  useEffect(() => {
    if (saving) { wasSavingRef.current = true; return; }
    if (!wasSavingRef.current || disabled) return;
    wasSavingRef.current = false;
    if (document.activeElement === document.body) rootRef.current?.querySelector<HTMLButtonElement>('.session-mode-select')?.focus();
  }, [saving, disabled]);
  useEffect(() => {
    if (webTools?.saving) { wasWebSavingRef.current = true; return; }
    if (!wasWebSavingRef.current || !webTools || webTools.disabled) return;
    wasWebSavingRef.current = false;
    if (document.activeElement === document.body) rootRef.current?.querySelector<HTMLButtonElement>('.session-web-toggle')?.focus();
  }, [webTools?.saving, webTools?.disabled]);
  const webCopy = webTools ? sessionWebToolsCopy(webTools.session.agent, !!webTools.session.web_tools_enabled, webTools.saving) : null;
  return <div className="session-mode-bar" ref={rootRef}>
    <div className="session-mode-head">
      <span className="session-mode-title"><MessageCircle size={14} aria-hidden="true" /> 本会话答复方式</span>
      <div className="session-mode-actions">
        <Select label="本会话答复方式" value={value} options={MODE_OPTIONS} disabled={disabled || saving} ariaDescribedBy={helpId} menuMinWidth={480} className="session-mode-select" onChange={next => onChange(next === 'consult' ? 'consult' : next === 'direct' ? 'direct' : 'execute')} />
        {saving ? <span className="session-mode-saving" role="status">正在保存…</span> : null}
        {webTools && webCopy ? (webCopy.inherited ? <span className="session-web-inherited" title={webCopy.title}><CheckCircle2 size={13} aria-hidden="true" /> {webCopy.label}</span> : <button type="button" className="session-web-toggle" aria-pressed={!!webTools.session.web_tools_enabled} aria-busy={webTools.saving || undefined} disabled={webTools.disabled || webTools.saving} title={webTools.disabled ? (webTools.hint || webCopy.title) : webCopy.title} aria-describedby={webHelpId} onClick={webTools.onToggle}>
          {webTools.saving ? <LoaderCircle size={13} aria-hidden="true" className="session-web-spin" /> : <Globe size={13} aria-hidden="true" />} <span>{webCopy.label}</span>
        </button>) : null}
      </div>
    </div>
    <p id={helpId} className="session-mode-help">{hint || (MODE_DETAILS[value] + ' 仅影响本会话接下来的回合，不修改 Agent。')}</p>
    {webTools && webCopy && !webCopy.inherited ? <p id={webHelpId} className="session-mode-help session-web-help">{webCopy.help}</p> : null}
    {error ? <div className="session-mode-error" role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{error}</span></div> : null}
    {webTools?.error ? <div className="session-mode-error session-web-error" role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{webTools.error}</span></div> : null}
  </div>;
}