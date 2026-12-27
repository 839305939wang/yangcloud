import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Check, Coins, Flag, Info, Plus } from 'lucide-react';
import { cloudApi, errorMessage } from '../api';
import { useApp } from '../store';
import type { Session } from '../types';
import { useUnsavedChanges } from '../unsaved';
import { shouldToastAfterStarterCreation } from '../features/session/starterReveal';
import { AgentGlyph, Button, Field, Modal, Pill, Select } from '../components';
import { NEW_SESSION_QUESTION_PREVIEW_CHARS, newSessionInitialSelection, newSessionQuestionCharacterCount, newSessionQuestionPreview } from '../features/session/newSessionReuse';

export default function NewSessionModal({ open, onClose, presetAgent, presetEnvironment, presetMemory, starterPrompt, starterTitle, starterOriginTitle }: { open: boolean; onClose: () => void; presetAgent?: string | null; presetEnvironment?: string | null; presetMemory?: string | null; starterPrompt?: string | null; starterTitle?: string | null; starterOriginTitle?: string | null }) {
  const starter = (starterPrompt || '').trim();
  const { boot, refreshBoot, toast } = useApp();
  const navigate = useNavigate();
  const [agentId, setAgentId] = useState('');
  const [envId, setEnvId] = useState('');
  const [memoryId, setMemoryId] = useState('');
  const [title, setTitle] = useState('');
  const [budgetOn, setBudgetOn] = useState(false);
  const [budget, setBudget] = useState('');
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState('');
  const [baseline, setBaseline] = useState('');

  useEffect(() => {
    if (!open || !boot) return;
    const selected = newSessionInitialSelection(boot, { agent: presetAgent, environment: presetEnvironment, memory: presetMemory });
    const initial = { ...selected, title: starterTitle || '', budgetOn: false, budget: '' };
    setAgentId(initial.agentId); setEnvId(initial.envId); setMemoryId(''); setTitle(initial.title); setBudgetOn(false); setBudget(''); setErr(''); setCreating(false);
    setBaseline(open ? JSON.stringify(initial) : '');
  }, [open, presetAgent, presetEnvironment, presetMemory, starterPrompt, starterTitle, starterOriginTitle]); // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = open && baseline !== '' && JSON.stringify({ agentId, envId, memoryId, title, budgetOn, budget }) !== baseline;
  const release = useUnsavedChanges(dirty, { title: '放弃新建会话的修改？', description: '已选择的智能体、环境、记忆库、标题或预算还没有用于创建会话。离开后这些选择会丢失。', confirmLabel: '放弃选择并离开' });
  // 关闭向导会移除 ?new 查询参数并触发一次路由导航；先同步注销守卫，避免把确认后的关闭再次拦下来。
  const closeModal = () => { release(); onClose(); };
  if (!boot) return null;
  const agents = boot.agents.filter(a => !a.archived_at);
  const envs = boot.environments.filter(e => !e.archived_at);
  const agent = agents.find(a => a.id === agentId);
  const env = envs.find(e => e.id === envId);

  async function create() {
    if (!agentId) { setErr('请选择一个智能体。'); return; }
    let max: number | null = null;
    if (budgetOn) { max = Number(budget); if (!Number.isFinite(max) || max <= 0) { setErr('请输入大于 0 的预算上限，或关闭预算开关。'); return; } }
    setCreating(true); setErr('');
    try {
      const body: any = { agent: agentId };
      if (envId) body.environment_id = envId;
      if (memoryId) body.memory_store_id = memoryId;
      if (title.trim()) body.title = title.trim();
      if (budgetOn && max != null) body.budget = { type: 'limit', max_credit_cost: max };
      const s = await cloudApi<Session>('/sessions', { method: 'POST', body });
      release();
      closeModal(); if (shouldToastAfterStarterCreation(starter)) toast('会话已创建，可以开始任务了'); void refreshBoot(); navigate('/sessions/' + s.id, { state: starter ? { starterPrompt: starter } : null });
    } catch (e) { setErr(errorMessage(e)); }
    finally { setCreating(false); }
  }

  return (
    <Modal open={open} onClose={closeModal} title="新建会话" subtitle="选择一位智能体和执行环境，之后就可以在聊天框里布置任务了。" size="lg" closeGuard={dirty ? { title: '放弃新建会话的修改？', description: '已选择的智能体、环境、记忆库、标题或预算还没有用于创建会话。关闭后这些选择会丢失。', confirmLabel: '放弃选择并关闭' } : undefined}
      footer={requestClose => <><Button onClick={() => requestClose()}>取消</Button><Button variant="primary" onClick={create} loading={creating} disabled={!agentId}><Plus size={16} /> 创建并开始</Button></>}>
      {agents.length === 0 ? <div className="modal-empty"><p>还没有可用的智能体。</p><Link to="/agents/new" className="text-link">去创建一个智能体 →</Link></div> : (
        <>
          <Field label="选择智能体" required hint="每个智能体有独立的模型、系统提示词与工具权限。">
            <div className="agent-option-grid">
              {agents.map(a => {
                const on = a.id === agentId;
                return <button type="button" key={a.id} className={'agent-option' + (on ? ' selected' : '')} onClick={() => setAgentId(a.id)}>
                  <AgentGlyph icon={a._ui?.icon} color={a._ui?.color} size="md" />
                  <span className="agent-option-main"><b>{a.name}</b><small>{a._ui?.model_name || a.model}</small><span className="agent-option-desc">{a.description || '这个智能体还没有简介。'}</span></span>
                  <span className={'agent-option-check' + (on ? ' on' : '')}>{on ? <Check size={14} /> : null}</span>
                </button>;
              })}
            </div>
          </Field>

          <div className="grid-2 gap-16">
            <Field label="会话标题" hint="可以留空；之后也能在会话里重命名。"><input className="input" aria-label="会话标题" value={title} onChange={e => setTitle(e.target.value)} maxLength={200} placeholder="例如：搭建一个博客站点" /></Field>
            <Field label="执行环境"><Select label="执行环境" value={envId} onChange={v => setEnvId(v)} options={envs.map(e => ({ value: e.id, label: e.name + (e.is_default ? "（默认）" : ""), description: e.cpu + " CPU · " + e.memory_mb + " MB · " + e.timeout_s + "s · " + (e.network === "disabled" ? "离线" : "可联网"), text: e.name + " " + e.description + " " + e.cpu + " " + e.memory_mb }))} /></Field>
          </div>
          {env ? <div className="env-inline-summary"><span className="inline-badge">{env.cpu} CPU</span><span className="inline-badge">{env.memory_mb} MB 内存</span><span className="inline-badge">{env.timeout_s} 秒超时 / 命令</span><span className="inline-badge">{env.network === 'disabled' ? '离线沙箱' : '可联网'}</span><code>{env.image}</code></div> : null}

          <div className="grid-2 gap-16">
            <Field label="记忆库（可选）" hint="智能体会读取这里保存的长期偏好与事实。">
              <Select label="记忆库（可选）" value={memoryId} onChange={v => setMemoryId(v)} options={[{ value: "", label: "不使用记忆库", description: "不向本轮会话注入长期记忆" }, ...boot.memory_stores.map(m => ({ value: m.id, label: m.name + " · " + (m.entries_count || 0) + " 条记忆", description: m.description || "长期偏好与事实", text: m.name + " " + m.description + " " + (m.entries_count || 0) }))]} />
            </Field>
            <Field label="Credits 预算">
              <div className={'budget-box' + (budgetOn ? ' on' : '')}>
                <button type="button" role="switch" aria-checked={budgetOn} aria-label="限制本次会话的开销" className={'switch' + (budgetOn ? ' on' : '')} onClick={() => setBudgetOn(!budgetOn)}><span className="switch-thumb" /></button>
                <div className="budget-text"><b>限制本次会话的开销</b><small>达到上限后停止发起新的模型调用；单次调用可略超。</small></div>
                {budgetOn ? <div className="budget-input"><input className="input" type="number" min="0.01" step="0.01" value={budget} onChange={e => setBudget(e.target.value)} placeholder="50" aria-label="预算 Credits" /><span>credits</span></div> : null}
              </div>
            </Field>
          </div>

          <div className="modal-note"><Info size={15} /><span>创建后，在会话里发送第一条消息才会开始执行。模型按目录单价结算（1 Credit = $0.01 USD），工具在隔离的 Docker 沙箱中运行。</span></div>
          {starter ? <div className="tpl-starter"><div><Flag size={14} /> 已准备好首项任务 <span>仅预填，尚未发送</span></div>{starterOriginTitle ? <p className="tpl-starter-origin">来自原会话：{starterOriginTitle}</p> : null}<p>{newSessionQuestionPreview(starter)}</p>{newSessionQuestionCharacterCount(starter) > NEW_SESSION_QUESTION_PREVIEW_CHARS ? <p className="tpl-starter-length">已显示节选，共 {newSessionQuestionCharacterCount(starter)} 个字符。创建后完整提问会填入输入框，可在发送前检查或编辑。</p> : null}</div> : null}
          {agent ? <div className="pick-summary"><Coins size={14} /><span>已选择 <b>{agent.name}</b> · {agent._ui?.model_name} · {Array.isArray(agent.tools) && agent.tools[0]?.enabled_tools ? agent.tools[0].enabled_tools.length : 6} 种工具</span><Pill tone="green">就绪</Pill></div> : null}
          {err ? <div className="notice notice-error">{err}</div> : null}
        </>
      )}
    </Modal>
  );
}
