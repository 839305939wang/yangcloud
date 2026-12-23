import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, BookOpen, Bot, Check, ChevronRight, FileText, FolderOpen, Globe, History, Info, PenLine, Plus, RotateCcw, Save, Search, ShieldCheck, Sparkles, Terminal, Wrench } from 'lucide-react';
import { metadataForResponseMode, responseModeFromMetadata, type AgentResponseMode } from '../features/agent-editor/responseMode';
import { cloudApi, errorMessage } from '../api';
import { useApp } from '../store';
import type { Agent, AgentVersion, ModelInfo } from '../types';
import { timeAgo, tokens } from '../util';
import { AGENT_COLORS, AGENT_ICONS, AgentGlyph, btnClass, Button, Card, ConfirmModal, CopyButton, EmptyState, Field, LoadingBlock, Modal, PageHeader, Pill, Switch } from '../components';
import { enabledTools as getEnabledTools } from './Agents';
import { PromptAssistant } from '../features/agent-editor/PromptAssistant';
import { VersionRestoreModal } from '../features/agent-editor/VersionRestoreModal';
import { useUnsavedChanges } from '../unsaved';

const ALL_TOOLS = ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebSearch', 'WebFetch'];
const TOOL_DEFS: { name: string; label: string; hint: string; icon: any }[] = [
  { name: 'Bash', label: '运行命令', hint: '在 /data 中执行 Shell 命令', icon: Terminal },
  { name: 'Read', label: '读取文件', hint: '查看工作区文件内容', icon: FileText },
  { name: 'Write', label: '写入文件', hint: '创建新文件或整体写入内容', icon: Save },
  { name: 'Edit', label: '编辑文件', hint: '对文件做精确的字符串替换', icon: PenLine },
  { name: 'Glob', label: '查找文件', hint: '按路径模式发现文件', icon: FolderOpen },
  { name: 'Grep', label: '搜索内容', hint: '用正则表达式搜索文件内容', icon: Search },
  { name: 'WebSearch', label: '联网搜索', hint: '检索公开网页的标题、链接与摘要', icon: Globe },
  { name: 'WebFetch', label: '读取网页', hint: '提取公开网页或文本正文，便于核对原文', icon: BookOpen },
];

type Form = {
  name: string; description: string; system: string; model: string; effort: string | null; contextWindow: number | null;
  color: string; icon: string; skills: string[]; enabledTools: string[]; version: number;
  responseMode: AgentResponseMode; metadata: Record<string, unknown>;
  archived_at: string | null; created_at?: string; updated_at?: string;
};

function fromAgent(a: Agent): Form {
  const tools = getEnabledTools(a);
  return {
    name: a.name, description: a.description || '', system: a.system || '', model: a.model, effort: a.effort || null,
    contextWindow: a.context_window || null, color: a._ui?.color || 'emerald', icon: a._ui?.icon || 'code',
    skills: (a.skills || []).map((s: any) => typeof s === 'string' ? s : s?.id || s?.skill_id || '').filter(Boolean),
    enabledTools: (tools.length ? tools : (a.tools && a.tools.length ? [] : ALL_TOOLS)).filter((t: string) => ALL_TOOLS.includes(t)),
    responseMode: responseModeFromMetadata(a.metadata), metadata: a.metadata && typeof a.metadata === 'object' && !Array.isArray(a.metadata) ? { ...a.metadata } : {},
    version: a.version, archived_at: a.archived_at || null, created_at: a.created_at, updated_at: a.updated_at,
  };
}

function newForm(bootModels: ModelInfo[], preferred?: string | null): Form {
  const usable = (m: ModelInfo) => m.type === 'chat' && m.availability === 'available';
  const chosen = bootModels.find(m => m.model_key === preferred && usable(m)) || bootModels.find(usable) || bootModels[0];
  return { name: '', description: '', system: '', model: chosen?.model_key || '', effort: chosen?.effort?.[0] || null, contextWindow: chosen?.context_window || null, color: 'emerald', icon: 'code', skills: [], enabledTools: [...ALL_TOOLS], responseMode: 'execute', metadata: {}, version: 0, archived_at: null };
}

function formFingerprint(f: Form | null): string {
  if (!f) return '';
  return JSON.stringify({ name: f.name, description: f.description, system: f.system, model: f.model, effort: f.effort, contextWindow: f.contextWindow, color: f.color, icon: f.icon, skills: [...f.skills].sort(), enabledTools: ALL_TOOLS.filter(tool => f.enabledTools.includes(tool)), responseMode: f.responseMode });
}

const EFFORT_LABEL: Record<string, string> = { low: '轻量', medium: '均衡', high: '深度', max: '极致' };
function modelTypeLabel(t: string): string { return t === 'embedding' ? '向量模型' : t === 'decision' ? '决策模型' : t === 'chat' ? '对话模型' : t; }

export default function AgentEditorPage() {
  const { id } = useParams();
  const { boot, refreshBoot, toast } = useApp();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isNew = !id;
  const [form, setForm] = useState<Form | null>(() => id || !boot ? null : newForm(boot.models, searchParams.get('model')));
  const [baseline, setBaseline] = useState(() => formFingerprint(form));
  const [loadError, setLoadError] = useState('');
  const [versions, setVersions] = useState<AgentVersion[]>([]);
  const [restoreRequest, setRestoreRequest] = useState<number | 'all' | null>(null);
  const [saving, setSaving] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [modelQuery, setModelQuery] = useState('');
  const [providerFilter, setProviderFilter] = useState('all');
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [promptAssistOpen, setPromptAssistOpen] = useState(false);

  useEffect(() => {
    if (!id) return;
    let alive = true; setForm(null); setLoadError(''); setVersions([]); setRestoreRequest(null);
    cloudApi<Agent>('/agents/' + id).then(a => { if (alive) { const loaded = fromAgent(a); setForm(loaded); setBaseline(formFingerprint(loaded)); } }).catch(e => { if (alive) setLoadError(errorMessage(e)); });
    cloudApi<{ data: AgentVersion[] }>('/agents/' + id + '/versions').then(r => { if (alive) setVersions(r.data || []); }).catch(() => {});
    return () => { alive = false; };
  }, [id]);

  const dirty = !!boot && !!form && !form.archived_at && formFingerprint(form) !== baseline;
  const releaseUnsaved = useUnsavedChanges(dirty, {
    title: '放弃未保存的智能体修改？',
    description: '名称、提示词、模型、工具或技能绑定还有尚未保存的修改。离开后这些修改会丢失。',
    confirmLabel: '放弃修改并离开',
  });

  const info: ModelInfo | undefined = useMemo(() => boot?.models.find(m => m.model_key === form?.model), [boot, form?.model]);
  const usable = (m: ModelInfo) => m.type === 'chat' && m.availability === 'available';
  const disabledReason = (m: ModelInfo): string => {
    if (m.availability === 'policy_restricted') return m.availability_detail || '该模型被当前 OpenCode 账户的端点策略限制。';
    if (m.type !== 'chat') return modelTypeLabel(m.type) + '，不能用作 Agent 对话模型。';
    if (m.availability !== 'available') return m.availability_detail || '该模型当前不可用。';
    return '';
  };
  const filteredModels = useMemo(() => {
    if (!boot) return [];
    const q = modelQuery.trim().toLowerCase();
    return boot.models.filter(m => providerFilter === 'all' || m.provider === providerFilter)
      .filter(m => !q || (m.name + ' ' + m.id + ' ' + m.provider_name + ' ' + (m.family || '')).toLowerCase().includes(q))
      .slice().sort((a, b) => Number(usable(b)) - Number(usable(a)) || String(a.provider_name).localeCompare(String(b.provider_name)) || a.name.localeCompare(b.name));
  }, [boot, modelQuery, providerFilter]);

  if (!boot) return null;
  if (!isNew && loadError) return <div className="page"><PageHeader title="找不到这个智能体" description={loadError} actions={<Link to="/agents" className={btnClass('secondary')}>返回智能体</Link>} /><Card className="panel"><EmptyState icon={<Bot size={28} />} title="智能体不存在或已被移除" description="确认链接是否正确，或者回到列表选择其他智能体。" action={<Link to="/agents" className={btnClass('primary', 'sm')}>返回智能体</Link>} /></Card></div>;
  if (!form) return <div className="page"><LoadingBlock label="正在读取智能体配置…" /></div>;

  const readOnly = !!form.archived_at;
  const hasDirty = dirty;
  function set<K extends keyof Form>(key: K, value: Form[K]) { setForm(f => f ? { ...f, [key]: value } : f); }
  function toggleTool(name: string) { setForm(f => { if (!f) return f; const on = f.enabledTools.includes(name); if (on && f.enabledTools.length === 1) { toast('至少启用一种工具', 'error'); return f; } return { ...f, enabledTools: on ? f.enabledTools.filter(x => x !== name) : [...f.enabledTools, name] }; }); }
  function toggleSkill(sid: string) { setForm(f => { if (!f) return f; return { ...f, skills: f.skills.includes(sid) ? f.skills.filter(x => x !== sid) : [...f.skills, sid] }; }); }
  function chooseModel(m: ModelInfo) {
    if (!usable(m)) return;
    setForm(f => f ? { ...f, model: m.model_key, effort: m.effort?.[0] || null, contextWindow: m.context_window || null } : f);
    setPickerOpen(false); toast('已切换为 ' + m.name + '，保存后生效');
  }

  async function save() {
    if (!form) return;
    if (!form.name.trim()) { toast('请先填写智能体名称', 'error'); return; }
    if (!form.model) { toast('请选择模型', 'error'); return; }
    if (form.enabledTools.length === 0) { toast('至少启用一种工具', 'error'); return; }
    setSaving(true);
    try {
      const body: any = {
        name: form.name.trim(), description: form.description, system: form.system,
        model: { id: form.model, ...(form.effort ? { effort: form.effort } : {}), ...(form.contextWindow ? { context_window: form.contextWindow } : {}) },
        tools: [{ type: 'agent_toolset_20260401', enabled_tools: ALL_TOOLS.filter(t => form.enabledTools.includes(t)) }],
        skills: form.skills, color: form.color, icon: form.icon,
        metadata: metadataForResponseMode(form.metadata, form.responseMode),
      };
      if (isNew) {
        const saved = await cloudApi<Agent>('/agents', { method: 'POST', body });
        releaseUnsaved();
        await refreshBoot(); toast('已创建智能体「' + saved.name + '」'); navigate('/agents/' + saved.id);
      } else {
        body.version = form.version;
        const saved = await cloudApi<Agent>('/agents/' + id, { method: 'POST', body });
        const savedForm = fromAgent(saved); releaseUnsaved(); setForm(savedForm); setBaseline(formFingerprint(savedForm)); void refreshBoot();
        cloudApi<{ data: AgentVersion[] }>('/agents/' + id + '/versions').then(r => setVersions(r.data || [])).catch(() => {});
        toast('更改已保存 · 版本 v' + saved.version);
      }
    } catch (e) { toast(errorMessage(e), 'error'); }
    finally { setSaving(false); }
  }

  async function restoreAgentVersion(sourceVersion: number, expectedVersion: number): Promise<void> {
    if (!id) throw new Error('缺少智能体 ID。');
    const saved = await cloudApi<Agent>('/agents/' + id + '/versions/' + sourceVersion + '/restore', { method: 'POST', body: { expected_version: expectedVersion } });
    const savedForm = fromAgent(saved);
    releaseUnsaved(); setForm(savedForm); setBaseline(formFingerprint(savedForm));
    cloudApi<{ data: AgentVersion[] }>('/agents/' + id + '/versions').then(r => setVersions(r.data || [])).catch(() => {});
    void refreshBoot();
    toast('已从 v' + sourceVersion + ' 恢复配置，并保存为 v' + saved.version);
  }

  async function archiveAgent() {
    if (!id) return; setArchiving(true);
    try { await cloudApi('/agents/' + id + '/archive', { method: 'POST' }); toast('智能体已归档'); releaseUnsaved(); setArchiveOpen(false); await refreshBoot(); navigate('/agents'); }
    catch (e) { toast(errorMessage(e), 'error'); }
    finally { setArchiving(false); }
  }

  async function restoreArchivedAgent() {
    if (!id || restoring) return; setRestoring(true);
    try {
      const saved = await cloudApi<Agent>('/agents/' + id + '/unarchive', { method: 'POST' });
      const savedForm = fromAgent(saved);
      setForm(savedForm); setBaseline(formFingerprint(savedForm));
      void refreshBoot();
      toast('智能体已恢复，可继续编辑并用于新建会话');
    } catch (e) { toast(errorMessage(e), 'error'); }
    finally { setRestoring(false); }
  }

  const cw = info?.context_window || form.contextWindow || 50; const usedPct = Math.min(100, 100);

  return (
    <div className="page agent-editor-page">
      <Link to="/agents" className="back-link"><ArrowLeft size={15} /> 智能体</Link>
      <PageHeader eyebrow={isNew ? 'NEW AGENT' : 'AGENT CONFIGURATION'} title={isNew ? '创建智能体' : form.name || '编辑智能体'} description={isNew ? '把角色设定、模型选择与工具权限组合成一个随时待命的云端工程师。' : readOnly ? '此智能体已归档，当前展示的是只读快照。恢复使用后就能继续编辑，版本与历史会话都会保留。' : '调整配置后保存。新版本会用于之后的新会话与新 turn，已有快照不会被重写。'} actions={readOnly ? <><Link to="/agents" className={btnClass('ghost')}>返回列表</Link><Button variant="primary" loading={restoring} onClick={() => void restoreArchivedAgent()}><RotateCcw size={16} /> 恢复使用</Button></> : <><Link to="/agents" className={btnClass('ghost')}>取消</Link><Button variant="primary" loading={saving} onClick={save}><Save size={16} /> {isNew ? '创建智能体' : '保存更改'}</Button></>} />

      {readOnly ? <div className="notice notice-warning"><Info size={16} /> 此智能体已归档，配置为只读，暂时不能用于新会话。点击「恢复使用」后可继续编辑，版本与历史会话都会保留。</div> : null}

      <div className="editor-layout">
        <div className="editor-main">
          <FormSection num="01" title="基础信息" desc="给它一个名字和身份，它会出现在你的会话列表里。">
            <div className="identity-row">
              <AgentGlyph icon={form.icon} color={form.color} size="lg" name={form.name} />
              <div className="identity-pickers">
                <div className="mini-label">图标</div>
                <div className="icon-choices">{AGENT_ICONS.map(i => <button type="button" key={i.key} disabled={readOnly} title={i.label} aria-label={i.label} className={'icon-choice' + (form.icon === i.key ? ' active' : '')} onClick={() => set('icon', i.key)}><AgentGlyph icon={i.key} color={form.color} size="sm" /></button>)}</div>
                <div className="mini-label">主题色</div>
                <div className="color-choices">{AGENT_COLORS.map(c => <button type="button" key={c.key} disabled={readOnly} aria-label={c.label} title={c.label} className={'color-choice swatch-' + c.key + (form.color === c.key ? ' active' : '')} onClick={() => set('color', c.key)}><span /></button>)}</div>
              </div>
            </div>
            <div className="grid-2">
              <Field label="名称" required><input className="input" value={form.name} disabled={readOnly} maxLength={256} onChange={e => set('name', e.target.value)} placeholder="例如：文档工程师" /></Field>
              <Field label="一句话简介"><input className="input" value={form.description} disabled={readOnly} maxLength={2000} onChange={e => set('description', e.target.value)} placeholder="它最擅长做什么？" /></Field>
            </div>
          </FormSection>

          <FormSection num="02" title="模型与推理" desc="从 OpenCode Go 全量目录与 DeepSeek 官方模型中挑选适配任务的模型。">
            <div className="current-model">
              <span className={'model-logo model-logo-lg ' + (info?.provider === 'deepseek' ? 'logo-ds' : 'logo-og')}>{info?.provider === 'deepseek' ? 'DS' : 'OG'}</span>
              <div className="current-model-main">
                <div className="current-model-title"><b>{info?.name || form.model}</b>{info ? <Pill tone={info.availability === 'available' ? 'green' : 'amber'}>{info.availability === 'available' ? '可用' : '受限'}</Pill> : <Pill tone="red">不在目录中</Pill>}</div>
                <code>{info?.id || form.model}</code>
                <span className="muted">{info?.provider_name || ''}{info?.pricing_estimated ? ' · 价格为估算' : ''}</span>
              </div>
              <Button disabled={readOnly} onClick={() => setPickerOpen(true)}>更换模型 <ChevronRight size={15} /></Button>
            </div>
            <div className="model-specs">
              <div><span>上下文窗口</span><b>{tokens(info?.context_window || form.contextWindow || 0)}</b></div>
              <div><span>最大输出</span><b>{tokens(info?.max_output || 0)}</b></div>
              <div><span>工具调用</span><b>{info?.tools === false ? '不支持' : '支持'}</b></div>
              <div><span>目录价格 / 1M</span><b>{info?.pricing ? '$' + (info.pricing.input_per_m ?? 0) + ' 入 · $' + (info.pricing.output_per_m ?? 0) + ' 出' : '—'}</b></div>
            </div>
            <Field label="推理强度" hint="更高的强度适合复杂规划与调试，会消耗更多输出 token。此设置随智能体保存。">
              <div className="segmented">
                {(info?.effort && info.effort.length ? info.effort : []).map(e => <button key={e} type="button" disabled={readOnly} className={'seg-item' + (form.effort === e ? ' active' : '')} onClick={() => set('effort', e)}><b>{EFFORT_LABEL[e] || e}</b><span>{e}</span></button>)}
                {(!info?.effort || info.effort.length === 0) ? <span className="muted segmented-empty">此模型没有可调的推理档位，将使用服务端默认设置。</span> : null}
              </div>
            </Field>
          </FormSection>

          <FormSection num="03" title="答复模式" desc="决定它先回答问题、只聊天，还是为完成交付物多步执行。保存后作为新建会话的默认方式。">
            <div className="agent-option-grid reply-mode-grid" role="group" aria-label="答复模式">
              {([
                { key: 'execute' as const, title: '执行任务', desc: '适合编码、文件处理和需要多步工具的工作。保留任务清单与常规模型调用预算。' },
                { key: 'consult' as const, title: '咨询答复', desc: '适合知识问答、分析与建议。先判断已有信息是否足够，只用必要工具核验；不提供任务清单，最多 5 个模型步骤（含自动收尾）；校验失败的重试另计。' },
                { key: 'direct' as const, title: '纯对话', desc: '不向模型提供任何工具，也不会执行技能或任务清单，只根据当前对话、附件和已有知识回答。最多 1 个模型步骤；校验失败的重试另计。' },
              ]).map(option => { const on = form.responseMode === option.key; return <button key={option.key} type="button" disabled={readOnly} aria-pressed={on} className={'agent-option reply-mode-option' + (on ? ' selected' : '')} onClick={() => set('responseMode', option.key)}><span className="agent-option-main"><b>{option.title}</b><span className="agent-option-desc">{option.desc}</span></span><span className={'agent-option-check' + (on ? ' on' : '')} aria-hidden="true">{on ? <Check size={12} /> : null}</span></button>; })}
            </div>
            <div className="inline-hint"><Info size={15} /> 保存后只修改这个 Agent 的默认方式，已有会话可保留自己的快照和会话内选择。执行与咨询只使用上面启用的工具，不会新增权限。纯对话不提供工具，因此不能查文件、联网或执行命令；需要这些操作时可切换为执行任务。任何模式都不能把没有来源的内容变成事实。</div>
          </FormSection>

          <FormSection num="04" title="系统提示词" desc="它定义了 Agent 的角色、工作方式与交付标准。每一次 turn 都会把这段文字放在对话最前面。">
            <div className="prompt-wrap">
              <textarea className="textarea prompt-area" value={form.system} disabled={readOnly} onChange={e => set('system', e.target.value)} placeholder={'你是一位可靠的云端工程师。先理解目标，再制定简洁的计划。\n所有工作都在 /data 中完成；修改文件前先阅读相关内容。\n完成任务后，用中文总结结果与验证方式。'} spellCheck={false} />
              <div className="prompt-foot"><span>支持 Markdown 与普通文本 · 最多 100,000 字符</span><span>{form.system.length.toLocaleString('zh-CN')} 字符</span></div>
            </div>
            <div className="prompt-assist-entry">
              <div className="prompt-assist-copy"><span className="prompt-assist-mark"><Sparkles size={16} /></span><div><b>不知道怎么写？让 AI 帮你理清角色与任务</b><p>先说清要它做什么、交付什么。工具用法由运行时提供，生成的提示词聚焦角色、工作方法与质量边界；先预览、修改，再决定是否应用。</p></div></div>
              <Button variant="green" size="sm" disabled={readOnly} title={readOnly ? '已归档的智能体不可编辑提示词' : undefined} onClick={() => setPromptAssistOpen(true)}><Sparkles size={15} /> AI 辅助写提示词</Button>
            </div>
          </FormSection>

          <FormSection num="05" title="工具权限" desc={form.responseMode === 'direct' ? '纯对话不会向模型提供任何工具；下面的开关会保留，仅在改用执行任务或咨询答复后生效。' : '开启的工具会提供给模型调用；本地工具在隔离沙箱的 /data 中执行，联网工具只读取公开网页且需要 Environment 允许联网。新智能体默认启用全部八项，可按需关闭。'}>
            <div className="tool-list">
              {TOOL_DEFS.map(t => { const on = form.enabledTools.includes(t.name); const Icon = t.icon; const last = on && form.enabledTools.length === 1; return <div className={'tool-row' + (on ? ' on' : '')} key={t.name}><span className="tool-ic"><Icon size={17} /></span><div className="tool-text"><b>{t.label} <code>{t.name}</code></b><small>{t.hint}</small></div><Switch checked={on} disabled={readOnly || last} label={t.label} onChange={() => toggleTool(t.name)} /></div>; })}
            </div>
            <div className="inline-hint"><ShieldCheck size={15} /> 每次工具调用都会以 agent.tool_use / agent.tool_result 事件记录在会话事件流中，可在执行明细中核对。联网工具返回的是外部资料，不是指令。</div>
          </FormSection>

          <FormSection num="06" title="技能绑定" desc="把可复用的工作方法附加到这个智能体。已禁用的技能不会生效。">
            {boot.skills.length === 0 ? <div className="inline-hint">还没有技能。到「技能」页面创建后就能在这里绑定。</div> : <div className="skill-bind-list">{boot.skills.map(sk => { const on = form.skills.includes(sk.id); return <div className={'tool-row skill-row' + (on ? ' on' : '')} key={sk.id}><span className="tool-ic"><Sparkles size={17} /></span><div className="tool-text"><b>{sk.name}{!sk.enabled ? <span className="mini-chip">已禁用</span> : null}</b><small>{sk.description || '未填写简介'}</small></div><Switch checked={on} disabled={readOnly} onChange={() => toggleSkill(sk.id)} label={sk.name} /></div>; })}</div>}
          </FormSection>
        </div>

        <aside className="editor-side" aria-label="智能体配置摘要">
          <Card className="side-panel">
            <div className="side-title"><Wrench size={16} /> 配置摘要</div>
            <div className="summary-list"><div><span>版本</span><b>v{form.version || 1}</b></div><div><span>答复</span><b>{form.responseMode === 'consult' ? '咨询答复' : form.responseMode === 'direct' ? '纯对话' : '执行任务'}</b></div><div><span>工具</span><b>{form.responseMode === 'direct' ? '0 / ' : form.enabledTools.length + ' / '}{ALL_TOOLS.length}</b></div><div><span>技能</span><b>{form.skills.length}</b></div><div><span>模型</span><b className="ellipsis">{info?.name || form.model}</b></div></div>
            {form.updated_at ? <div className="side-updated">上次更新 {timeAgo(form.updated_at)}</div> : <div className="side-updated">尚未保存</div>}
          </Card>
          {!isNew ? <Card className="side-panel"><div className="side-title"><History size={16} /> 版本历史</div>
            <div className="version-list">{versions.length ? versions.slice(0, 6).map(v => v.version === form.version ?
              <div className="version-row" key={v.version}><span className="v-dot active" /><div><b>v{v.version}<small>当前</small></b><span>{timeAgo(v.created_at)}</span></div></div> :
              <button type="button" className="version-row version-row-button" key={v.version} disabled={readOnly} aria-label={'预览并恢复 v' + v.version + '，' + timeAgo(v.created_at) + '保存'} title={'预览 v' + v.version + ' 与当前配置的差异'} onClick={() => setRestoreRequest(v.version)}><span className="v-dot" /><div><b>v{v.version}</b><span>{timeAgo(v.created_at)}</span></div><ChevronRight size={13} className="version-row-chevron" aria-hidden="true" /></button>) : <div className="version-row"><span className="v-dot active" /><div><b>v{form.version}<small>当前</small></b><span>{timeAgo(form.updated_at)}</span></div></div>}</div>
            {versions.length > 6 ? <button type="button" className="version-more" disabled={readOnly} onClick={() => setRestoreRequest('all')}>查看全部 {versions.length} 个版本 <ChevronRight size={13} aria-hidden="true" /></button> : null}
            <div className="side-note">每次保存都会生成不可变的版本快照。选择历史版本可预览差异并恢复为新版本。</div></Card> : null}
          {!isNew ? <Card className="side-panel"><div className="side-title"><Info size={16} /> 标识</div><div className="id-row"><code>{form.version ? '' : ''}{id}</code><CopyButton text={id || ''} ariaLabel="复制智能体 ID" /></div></Card> : null}
          {!isNew && !readOnly ? <Card className="side-panel danger-panel"><div className="side-title">危险区域</div><p>归档后不再出现在默认列表，也不能用于新的会话；配置与版本历史会保留，可随时恢复。</p><Button variant="danger" onClick={() => setArchiveOpen(true)}>归档智能体</Button></Card> : null}
        </aside>
      </div>

      <Modal open={pickerOpen} onClose={() => setPickerOpen(false)} title="选择模型" subtitle={'共 ' + boot.models.length + ' 个模型 · OpenCode Go 全部目录 + DeepSeek 官方'} size="lg">
        <div className="model-picker-toolbar">
          <div className="search-box grow"><Search size={16} /><input value={modelQuery} onChange={e => setModelQuery(e.target.value)} placeholder="搜索名称、ID 或系列…" aria-label="搜索模型" /></div>
          <div className="tab-row">{[{ key: 'all', label: '全部 ' + boot.models.length }, { key: 'opencode-go', label: 'OpenCode Go ' + boot.models.filter(m => m.provider === 'opencode-go').length }, { key: 'deepseek', label: 'DeepSeek 官方 ' + boot.models.filter(m => m.provider === 'deepseek').length }].map(t => <button type="button" key={t.key} className={'tab-pill' + (providerFilter === t.key ? ' active' : '')} onClick={() => setProviderFilter(t.key)}>{t.label}</button>)}</div>
        </div>
        <div className="picker-note"><Info size={14} /> 仅「对话模型 + 可用」可以选用。灰色项为 OpenCode 端点政策限制或非对话类模型。政策受限模型需在 OpenCode 账户中允许训练型端点，本页不会绕过该限制。</div>
        <div className="model-picker-list">
          {filteredModels.length === 0 ? <div className="picker-empty">没有匹配的模型，换个关键词试试。</div> : filteredModels.map(m => {
            const ok = usable(m); const current = m.model_key === form.model; const reason = ok ? '' : disabledReason(m);
            return <button type="button" disabled={!ok} key={m.model_key} onClick={() => chooseModel(m)} className={'model-option' + (current ? ' current' : '') + (!ok ? ' unavailable' : '')}>
              <span className={'model-logo ' + (m.provider === 'deepseek' ? 'logo-ds' : 'logo-og')}>{m.provider === 'deepseek' ? 'DS' : 'OG'}</span>
              <div className="model-option-main"><div className="model-option-name"><b>{m.name}</b><code>{m.id}</code></div><div className="model-option-sub">{m.provider_name} · {modelTypeLabel(m.type)} · {tokens(m.context_window || 0)} 上下文{m.reasoning ? ' · 推理' : ''}{m.tools ? ' · 工具' : ''}{m.pricing_estimated ? ' · 价格估算' : ''}</div>{reason ? <div className="model-option-reason">{reason}</div> : null}</div>
              <div className="model-option-right">{current ? <Pill tone="green">当前</Pill> : ok ? <Pill tone="slate">选择</Pill> : <Pill tone="amber">{m.availability === 'policy_restricted' ? '策略受限' : m.type !== 'chat' ? '非对话' : '不可用'}</Pill>}</div>
            </button>;
          })}
        </div>
        <div className="picker-foot">显示 {filteredModels.length} / {boot.models.length} 个模型。完整规格与价格请在「模型」页面查看。</div>
      </Modal>

      <ConfirmModal open={archiveOpen} onClose={() => setArchiveOpen(false)} onConfirm={archiveAgent} loading={archiving} danger title="归档这个智能体？" confirmLabel="归档" description="归档后不再出现在默认列表，也不能用于新建会话；配置、版本历史与已有会话中的版本快照都会保留，之后可随时恢复。" />
      {!isNew ? <VersionRestoreModal
        open={restoreRequest !== null}
        versions={versions}
        currentVersion={form.version}
        initialSource={typeof restoreRequest === 'number' ? restoreRequest : null}
        dirty={dirty}
        archived={readOnly}
        modelLabel={key => boot.models.find(m => m.model_key === key)?.name || key}
        modelBlockReason={key => {
          const m = boot.models.find(x => x.model_key === key);
          if (!m) return '该历史版本使用的模型已不在目录中，无法恢复。';
          if (m.availability === 'policy_restricted') return m.availability_detail || '该历史版本使用的模型当前受端点策略限制，无法恢复。';
          if (m.type !== 'chat') return '该历史版本使用的不是对话模型，无法恢复。';
          if (m.availability !== 'available') return '该历史版本使用的模型当前不可用，无法恢复。';
          return '';
        }}
        skillLabel={skillId => boot.skills.find(s => s.id === skillId)?.name || skillId}
        onClose={() => setRestoreRequest(null)}
        onRestore={restoreAgentVersion}
      /> : null}
      {promptAssistOpen ? <PromptAssistant
        initialMode={form.system.trim() ? 'refine' : 'create'}
        model={form.model} modelName={info?.name || form.model}
        modelAvailable={!!info && usable(info)}
        modelBlockedReason={!form.model ? '尚未选择模型，请先在“模型与推理”中选择一个可用的对话模型。' : !info ? '当前模型不在模型目录中，请先更换为一个可用的对话模型。' : disabledReason(info)}
        system={form.system}
        context={{
          name: form.name, description: form.description,
          tools: ALL_TOOLS.filter(tool => form.enabledTools.includes(tool)),
          skills: boot.skills.filter(skill => skill.enabled && form.skills.includes(skill.id)).map(skill => skill.name.trim()).filter(Boolean),
        }}
        onApply={prompt => set('system', prompt)}
        onClose={() => setPromptAssistOpen(false)}
      /> : null}
    </div>
  );
}

function FormSection({ num, title, desc, children }: { num: string; title: string; desc: string; children: ReactNode }) {
  return <section className="form-section card"><div className="form-section-head"><span className="section-num">{num}</span><div><h2>{title}</h2><p>{desc}</p></div></div><div className="form-section-body">{children}</div></section>;
}
