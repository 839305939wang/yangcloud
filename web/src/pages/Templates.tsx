import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, BookOpen, Check, ChevronDown, Clock, Cpu, Flag, Layers, RefreshCw, Search, ShieldCheck, Sparkles, Wrench } from 'lucide-react';
import { consoleApi, errorMessage } from '../api';
import { useApp } from '../store';
import type { Agent, PageResponse, ScenarioTemplate } from '../types';
import { useUnsavedChanges } from '../unsaved';
import { shouldToastAfterStarterCreation } from '../features/session/starterReveal';
import { AgentGlyph, Button, EmptyState, Field, LoadingBlock, Modal, PageHeader, Pagination, Pill, Select, cx, useDebouncedValue, usePagedQuery } from '../components';

type Catalog = PageResponse<ScenarioTemplate> & {
  data: ScenarioTemplate[];
  categories: { id: string; label: string; count: number }[];
  version: string;
  note: string;
  catalog_total: number;
};

export default function TemplatesPage() {
  const { boot, refreshBoot, toast } = useApp();
  const navigate = useNavigate();
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [view, setView] = useState<ScenarioTemplate | null>(null);
  const [useTpl, setUseTpl] = useState<ScenarioTemplate | null>(null);
  const [name, setName] = useState('');
  const [model, setModel] = useState('');
  const [creating, setCreating] = useState(false);
  const [useError, setUseError] = useState('');
  const [useBaseline, setUseBaseline] = useState('');
  const debouncedQuery = useDebouncedValue(query.trim());
  const paged = usePagedQuery<ScenarioTemplate, Catalog>((page, size, signal) => consoleApi('/templates?page=' + page + '&page_size=' + size + (category !== 'all' ? '&category=' + encodeURIComponent(category) : '') + (debouncedQuery ? '&q=' + encodeURIComponent(debouncedQuery) : ''), { signal }), [category, debouncedQuery], 12);
  const catalog = paged.response; const loading = paged.loading && !catalog; const refreshing = paged.loading && !!catalog; const error = paged.error;

  const modelName = (key: string) => boot?.models.find(m => m.model_key === key)?.name || key.split(':').pop() || key;
  const usableModels = useMemo(() => (boot?.models || []).filter(m => m.type === 'chat' && m.availability === 'available'), [boot]);
  const filtered = paged.data;
  function chooseCategory(next: string): void { setCategory(next); paged.setPage(1); }
  function chooseQuery(next: string): void { setQuery(next); paged.setPage(1); }

  function openUse(t: ScenarioTemplate) {
    setView(null); setUseTpl(t); setName(t.name); setModel(t.model); setUseError(''); setCreating(false); setUseBaseline(JSON.stringify({ name: t.name, model: t.model }));
  }
  function closeUse() { if (!creating) { setUseTpl(null); setUseError(''); } }
  const useDirty = !!useTpl && JSON.stringify({ name, model }) !== useBaseline;
  const releaseUse = useUnsavedChanges(useDirty, { title: '放弃模板定制修改？', description: '修改后的智能体名称或默认模型还没有用于创建智能体。离开后这些修改会丢失；尚未创建任何智能体。', confirmLabel: '放弃修改并离开' });

  async function instantiate() {
    if (!useTpl) return;
    const trimmed = name.trim();
    if (!trimmed) { setUseError('请为这个智能体起一个名字。'); return; }
    if (!model) { setUseError('请选择一个可用的对话模型。'); return; }
    setCreating(true); setUseError('');
    try {
      const res = await consoleApi<{ agent: Agent; template_id: string }>('/templates/' + useTpl.id + '/instantiate', { method: 'POST', body: { name: trimmed, model } });
      await refreshBoot();
      const starter = useTpl.starter_prompt;
      if (shouldToastAfterStarterCreation(starter)) toast('已创建专属智能体。');
      releaseUse();
      setUseTpl(null);
      navigate('/sessions?new=1&agent=' + encodeURIComponent(res.agent.id), { state: { starterPrompt: starter, starterTitle: trimmed } });
    } catch (e) { setUseError(errorMessage(e)); setCreating(false); }
  }

  return (
    <div className="page templates-page">
      <PageHeader eyebrow="SCENARIO LIBRARY" title="场景模板" description="从经过设计的工作流出发，而不是面对一张空白页。每个模板都会在你的工作区里创建一个可编辑的专属智能体，并准备好第一项真实任务。" actions={<Button variant="ghost" onClick={paged.reload} loading={refreshing}><RefreshCw size={15} /> 刷新目录</Button>} />

      {loading ? <div className="card"><LoadingBlock label="正在载入场景模板…" /></div> : error && !catalog ? (
        <div className="notice notice-error" role="alert"><AlertCircle size={16} /><span>模板目录加载失败：{error}</span><Button variant="ghost" size="sm" onClick={paged.reload}>重试</Button></div>
      ) : catalog ? (
        <>
          <section className="templates-lead">
            <div className="templates-lead-copy">
              <div className="templates-kicker"><Sparkles size={13} /> 精选工作流 <span>·</span> {catalog.catalog_total} 个场景 <span>·</span> v{catalog.version}</div>
              <h2>把成熟的做事方法，交给你的智能体。</h2>
              <p>提示词、工具权限、步骤与交付物都已写进模板——但创建出来的仍是你自己的普通 Agent。它可以继续编辑，所有文件与会话都只属于当前工作区。</p>
              <div className="templates-lead-chips">
                <span><BookOpen size={13} /> 可审核的角色提示词</span>
                <span><Wrench size={13} /> 明确的工具边界</span>
                <span><ShieldCheck size={13} /> 租户隔离的工作区</span>
              </div>
            </div>
            <div className="templates-lead-steps">
              <div className="tpl-lead-step"><span>01</span><div><b>挑选一个场景</b><small>读清它如何工作、交付什么</small></div></div>
              <div className="tpl-lead-step"><span>02</span><div><b>创建专属智能体</b><small>可改名字与模型，创建后仍可编辑</small></div></div>
              <div className="tpl-lead-step"><span>03</span><div><b>发送准备好的任务</b><small>第一项任务自动填入输入框，由你确认发送</small></div></div>
            </div>
          </section>

          <div className="list-toolbar templates-toolbar">
            <div className="tab-row templates-cats" role="group" aria-label="按场景分类筛选">
              <button type="button" className={cx('tab-pill', category === 'all' && 'active')} aria-pressed={category === 'all'} onClick={() => chooseCategory('all')}>全部<span className="tab-count">{paged.pagination?.total ?? 0}</span></button>
              {catalog.categories.map(c => <button type="button" key={c.id} className={cx('tab-pill', category === c.id && 'active')} aria-pressed={category === c.id} onClick={() => chooseCategory(c.id)}>{c.label}<span className="tab-count">{c.count}</span></button>)}
            </div>
            <div className="search-box"><Search size={15} /><input value={query} onChange={e => chooseQuery(e.target.value)} placeholder="搜索场景、任务或工具，例如：数据、复盘、研究报告…" aria-label="搜索场景模板" /></div>
          </div>
          <div className="templates-result-line"><span>本页 {filtered.length} 条 · 匹配 {paged.pagination?.total ?? 0} 个场景（目录共 {catalog.catalog_total} 个）</span><span>{catalog.note}</span></div>
          {error ? <div className="notice notice-error" role="alert"><AlertCircle size={16} /><span>刷新失败，保留上次结果：{error}</span><Button variant="ghost" size="sm" onClick={paged.reload}>重试</Button></div> : null}

          {filtered.length === 0 ? (
            <div className="card"><EmptyState icon={<Search size={26} />} title="没有找到匹配的场景" description="试试别的关键词，或切回全部分类。" action={<Button variant="outline" onClick={() => { setQuery(''); setCategory('all'); paged.setPage(1); }}>清除筛选</Button>} /></div>
          ) : (
            <div className="template-grid">
              {filtered.map(t => {
                const isFeatured = t.featured;
                return (
                  <article className={cx('template-card card', isFeatured && 'is-featured')} key={t.id}>
                    <div className="template-card-top">
                      <AgentGlyph icon={t.icon} color={t.color} size="md" name={t.name} />
                      <div className="template-card-badges">
                        {isFeatured ? <Pill tone="green">精选</Pill> : null}
                        <Pill tone="slate">{t.category_label}</Pill>
                      </div>
                    </div>
                    <div className="template-card-title"><h2>{t.name}</h2><p>{t.tagline}</p></div>
                    <p className="template-card-desc">{t.description}</p>
                    <div className="template-card-meta">
                      <span><Cpu size={13} /> {modelName(t.model)}</span>
                      <span><Wrench size={13} /> {t.tools.length} 种工具</span>
                      <span><Clock size={13} /> {t.time_hint}</span>
                    </div>
                    <div className="template-card-task">
                      <span><Flag size={12} /> 第一项任务</span>
                      <p>{t.starter_prompt}</p>
                    </div>
                    <div className="template-card-foot">
                      <Button variant="outline" size="sm" onClick={() => setView(t)}>查看详情</Button>
                      <Button variant="primary" size="sm" onClick={() => openUse(t)}>使用模板 <ArrowRight size={14} /></Button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          <Pagination pagination={paged.pagination} onPageChange={paged.setPage} onPageSizeChange={paged.setPageSize} label="场景模板列表分页" />
          <div className="page-footnote templates-footnote"><Layers size={13} /><span>模板目录版本 {catalog.version}。所有模板都由 YangCloud 编写和维护，不包含第三方远程代码或共享数据。</span></div>
        </>
      ) : null}

      <Modal open={!!view} onClose={() => setView(null)} title={view ? view.name : '模板详情'} subtitle={view ? view.tagline : undefined} size="xl"
        footer={view ? <><Button onClick={() => setView(null)}>关闭</Button><Button variant="primary" onClick={() => openUse(view)}>使用此模板 <ArrowRight size={15} /></Button></> : undefined}>
        {view ? (
          <div className="tpl-detail">
            <div className="tpl-detail-intro">
              <AgentGlyph icon={view.icon} color={view.color} size="lg" name={view.name} />
              <div><div className="tpl-detail-badges"><Pill tone="green">{view.category_label}</Pill>{view.featured ? <Pill tone="amber">最受欢迎</Pill> : null}<Pill tone="slate">{view.tools.length} 种工具</Pill><Pill tone="slate">v{view.version}</Pill></div><p>{view.description}</p></div>
            </div>
            <div className="tpl-spec-grid">
              <div><span>默认模型</span><b>{modelName(view.model)}</b></div>
              <div><span>推理强度</span><b>{view.effort || '模型默认'}</b></div>
              <div><span>预计完成时间</span><b>{view.time_hint}</b></div>
              <div><span>附加技能</span><b>{view.skills.length ? view.skills.map(s => boot?.skills.find(k => k.id === s)?.name || s).join('、') : '无额外技能'}</b></div>
            </div>
            <div className="tpl-detail-section"><h3>它如何工作</h3><ol className="tpl-workflow">{view.workflow.map((w, i) => <li key={w}><span>{String(i + 1).padStart(2, '0')}</span><p>{w}</p></li>)}</ol></div>
            <div className="tpl-detail-columns">
              <div className="tpl-detail-section"><h3>你会得到</h3><ul className="tpl-checks">{view.deliverables.map(d => <li key={d}><Check size={14} /><span>{d}</span></li>)}</ul></div>
              <div className="tpl-detail-section"><h3>边界与护栏</h3><ul className="tpl-checks tpl-checks-guard">{view.guardrails.map(d => <li key={d}><ShieldCheck size={14} /><span>{d}</span></li>)}</ul></div>
            </div>
            <div className="tpl-starter"><div><Flag size={14} /> 推荐的首项任务</div><p>{view.starter_prompt}</p></div>
            <div className="tpl-detail-section"><h3>工具权限</h3><div className="tpl-tool-list">{view.tools.map(tool => <code key={tool}>{tool}</code>)}</div></div>
            <details className="tpl-prompt-details"><summary><span>查看完整系统提示词</span><ChevronDown size={15} /></summary><pre>{view.system_prompt}</pre></details>
            <p className="tpl-detail-note">使用模板会在当前工作区创建一个带版本历史的普通 Agent，并进入新的会话向导。它会预填第一项任务，但不会在你确认前开始执行。</p>
          </div>
        ) : null}
      </Modal>

      <Modal open={!!useTpl} onClose={closeUse} title={useTpl ? '使用「' + useTpl.name + '」' : '使用模板'} subtitle="先创建你自己的专属智能体，再进入会话向导确认首项任务。" size="lg" closeGuard={useDirty ? { title: '放弃模板定制修改？', description: '修改后的智能体名称或默认模型还没有用于创建智能体。关闭后这些修改会丢失；尚未创建任何智能体。', confirmLabel: '放弃修改并关闭' } : undefined}
        footer={requestClose => <><Button onClick={() => requestClose()} disabled={creating}>取消</Button><Button variant="primary" onClick={() => void instantiate()} loading={creating}><Sparkles size={15} /> 创建智能体并准备任务</Button></>}>
        {useTpl ? (
          <div className="tpl-use">
            <div className="tpl-use-preview"><AgentGlyph icon={useTpl.icon} color={useTpl.color} size="md" name={useTpl.name} /><div><b>{useTpl.name}</b><span>{useTpl.tagline}</span></div><Pill tone="green">{useTpl.category_label}</Pill></div>
            <Field label="智能体名称" required hint="这是你工作区里的 Agent 名称，之后可以在智能体编辑页修改。"><input className="input" aria-label="智能体名称" value={name} maxLength={80} onChange={e => setName(e.target.value)} /></Field>
            <Field label="默认模型" required hint="可以在创建后改成任意可用模型。模板的提示词与工具边界不依赖某个特定模型。">
              <Select label="默认模型" value={usableModels.some(m => m.model_key === model) ? model : (usableModels[0]?.model_key || "")} onChange={setModel} options={usableModels.map(m => ({ value: m.model_key, label: m.name + " · " + m.provider_name, description: m.model_key, text: m.model_key + " " + m.name + " " + m.provider_name + " " + m.family }))} />
            </Field>
            <div className="tpl-use-facts"><span><Wrench size={14} /> {useTpl.tools.length} 种工具：{useTpl.tools.join(' / ')}</span><span><Sparkles size={14} /> {useTpl.skills.length ? '附带 ' + useTpl.skills.length + ' 项工作区技能' : '不附加额外技能'}</span><span><Clock size={14} /> {useTpl.time_hint}</span></div>
            <div className="tpl-use-starter"><div><Flag size={14} /> 会话向导会自动预填这条首项任务</div><p>{useTpl.starter_prompt}</p></div>
            <div className="modal-note"><ShieldCheck size={15} /><span>只会在当前工作区创建 1 个可编辑 Agent 和 1 条准备就绪的任务，不会自动调用模型或消耗 Credits。你可以在会话向导里调整环境、预算后再发送。</span></div>
            {useError ? <div className="notice notice-error" role="alert"><AlertCircle size={15} /><span>{useError}</span></div> : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
