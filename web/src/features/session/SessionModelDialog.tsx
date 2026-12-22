import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, Info, RotateCcw, Search } from 'lucide-react';
import type { ModelInfo, Session } from '../../types';
import { useApp } from '../../store';
import { Button, Modal, Pill } from '../../components';

type Props = { open: boolean; session: Session; saving: boolean; onClose: () => void; onSave: (model: string | null) => Promise<string> };

const usable = (model: ModelInfo) => model.type === 'chat' && model.availability === 'available';

// Only the next turns of this session change. Its frozen Agent copy stays available as a reset target.
export default function SessionModelDialog({ open, session, saving, onClose, onSave }: Props) {
  const { boot } = useApp();
  const [query, setQuery] = useState('');
  const [provider, setProvider] = useState('all');
  const [pending, setPending] = useState<string | 'restore' | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { if (!open) return; setQuery(''); setProvider('all'); setPending(null); setError(''); }, [open]);

  const models = useMemo(() => (boot?.models || []).filter(usable).sort((a, b) => String(a.provider_name).localeCompare(String(b.provider_name)) || a.name.localeCompare(b.name)), [boot]);
  const providers = useMemo(() => Array.from(new Set(models.map(model => model.provider))), [models]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return models.filter(model => (provider === 'all' || model.provider === provider) && (!q || (model.name + ' ' + model.id + ' ' + model.provider_name + ' ' + (model.family || '')).toLowerCase().includes(q)));
  }, [models, provider, query]);
  const current = session.model || session._ui?.model_key || session.agent?.model?.id || '';
  const base = session.agent?.model?.id || '';
  const baseInfo = boot?.models.find(model => model.model_key === base);
  const fromSession = session.model_source === 'session';
  const busy = saving || pending !== null;
  const baseName = baseInfo?.name || base || 'Agent 默认模型';
  const requestClose = () => { if (!busy) onClose(); };
  const pick = async (key: string | null) => {
    if (busy || (key !== null && key === current)) return;
    setPending(key === null ? 'restore' : key); setError('');
    const message = await onSave(key);
    setPending(null);
    if (message) setError(message); else onClose();
  };
  if (!boot) return null;
  return <Modal open={open} onClose={requestClose} title="切换本会话模型" size="lg" className="session-model-dialog"
    subtitle="只影响这个会话接下来的回合，不会修改 Agent，也不会清除对话、工作区文件或已记录的费用。"
    footer={<Button type="button" variant="secondary" onClick={requestClose} disabled={busy}>取消</Button>}>
    <div className="session-model-current">
      <div><span className="session-model-label">当前生效</span><div className="session-model-current-name">{session._ui?.model_name || current}</div><code>{current}</code></div>
      <div className="session-model-source">
        {fromSession ? <Pill tone="green">本会话选择</Pill> : <Pill tone="slate">Agent 快照</Pill>}
        <p>{fromSession ? 'Agent 快照默认：' + baseName : '跟随创建时冻结的 Agent 模型；修改 Agent 不会追溯改变这里。'}</p>
      </div>
      {fromSession ? <Button type="button" variant="outline" size="sm" loading={pending === 'restore'} disabled={busy || !baseInfo || !usable(baseInfo)} onClick={() => void pick(null)}><RotateCcw size={13} aria-hidden="true" /> 恢复默认</Button> : null}
    </div>
    <div className="model-picker-toolbar">
      <div className="search-box grow"><Search size={16} aria-hidden="true" /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索名称、ID 或系列…" aria-label="搜索可用模型" /></div>
      <div className="tab-row" role="group" aria-label="按提供方筛选"><button type="button" className={'tab-pill' + (provider === 'all' ? ' active' : '')} aria-pressed={provider === 'all'} onClick={() => setProvider('all')}>全部 {models.length}</button>{providers.map(key => <button type="button" key={key} className={'tab-pill' + (provider === key ? ' active' : '')} aria-pressed={provider === key} onClick={() => setProvider(key)}>{models.find(model => model.provider === key)?.provider_name || key}</button>)}</div>
    </div>
    <div className="picker-note"><Info size={14} aria-hidden="true" /> 这里只列出当前可用的对话模型。切换后由该模型继续处理下一轮；本轮不能切换。未完成的一轮已记录的调用仍计入费用。</div>
    <div className="model-picker-list">
      {filtered.length === 0 ? <div className="picker-empty">没有匹配的可用模型，换个关键词或提供方试试。</div> : filtered.map(model => {
        const selected = model.model_key === current;
        return <button type="button" key={model.model_key} disabled={busy || selected} aria-pressed={selected} onClick={() => void pick(model.model_key)} className={'model-option' + (selected ? ' current' : '')}>
          <span className={'model-logo ' + (model.provider === 'deepseek' ? 'logo-ds' : 'logo-og')} aria-hidden="true">{model.provider === 'deepseek' ? 'DS' : 'OG'}</span>
          <div className="model-option-main"><div className="model-option-name"><b>{model.name}</b><code>{model.id}</code></div><div className="model-option-sub">{model.provider_name} · {model.context_window ? model.context_window.toLocaleString() : '—'} 上下文{model.reasoning ? ' · 推理' : ''}{model.tools ? ' · 工具' : ''}</div></div>
          <div className="model-option-right">{selected ? <Pill tone="green"><Check size={11} aria-hidden="true" /> 当前</Pill> : pending === model.model_key ? <Pill tone="slate">切换中…</Pill> : <Pill tone="slate">切换</Pill>}</div>
        </button>;
      })}
    </div>
    {error ? <div className="session-model-error" role="alert"><AlertCircle size={14} aria-hidden="true" /><span>{error}</span></div> : null}
    <div className="picker-foot">显示 {filtered.length} / {models.length} 个当前可用的对话模型。切换结果会保存为这个会话的选择。</div>
  </Modal>;
}
