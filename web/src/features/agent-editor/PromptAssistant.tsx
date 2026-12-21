import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Info, Lightbulb, RefreshCw, ShieldCheck, Sparkles, Square } from 'lucide-react';
import { errorMessage } from '../../api';
import { Button, ConfirmModal, Modal, Pill } from '../../components';
import { useApp } from '../../store';
import { useUnsavedChanges } from '../../unsaved';
import { cost, credits, tokens } from '../../util';
import { streamPromptAssist, type PromptAssistCompletion, type PromptAssistMode } from './prompt-assist-client';

type Status = 'idle' | 'streaming' | 'done' | 'stopped' | 'error';
export type PromptAssistantContext = { name: string; description: string; tools: string[]; skills: string[] };
type Props = {
  initialMode: PromptAssistMode;
  model: string; modelName: string; modelAvailable: boolean; modelBlockedReason: string;
  system: string; context: PromptAssistantContext;
  onApply: (prompt: string) => void; onClose: () => void;
};

const BRIEF_EXAMPLES: { label: string; text: string }[] = [
  { label: '代码评审助手', text: '你是一名严谨的代码评审工程师。先阅读变更涉及的代码与必要上下文，优先找出会导致故障、安全问题或行为回归的风险，并区分必须修复与可选建议。每条问题说明位置、触发条件、影响和验证方法；没有发现明确问题时不要编造。不要直接修改文件，最后给出结论、风险清单与测试建议。' },
  { label: '深度调研简报', text: '你是一名深度研究编辑。围绕给定主题拆解关键问题，区分已知事实、推断和未知信息；只引用能够核实来源的内容并保留出处。产出一份结构化简报，包含核心结论、证据、分歧和仍待验证的问题，避免空泛总结。' },
  { label: '数据清洗助手', text: '你是一名细致的数据分析工程师。先检查输入文件的结构、字段含义和数据质量问题，保留原始文件不被覆盖，把清洗过程写成可重复运行的脚本。明确说明缺失值、异常值和重复值的处理假设，输出清洗后的数据和校验记录，不要静默丢弃数据。' },
];

export function PromptAssistant({ initialMode, model, modelName, modelAvailable, modelBlockedReason, system, context, onApply, onClose }: Props) {
  const { toast } = useApp();
  const canRefine = !!system.trim();
  const [mode, setMode] = useState<PromptAssistMode>(initialMode === 'refine' && canRefine ? 'refine' : 'create');
  const [brief, setBrief] = useState('');
  const [instructions, setInstructions] = useState('');
  const [result, setResult] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');
  const [completion, setCompletion] = useState<PromptAssistCompletion | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingMode, setPendingMode] = useState<PromptAssistMode | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const sequence = useRef(0);
  const briefRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => () => { sequence.current++; abortRef.current?.abort(); }, []);

  const streaming = status === 'streaming';
  const inputReady = mode === 'create' ? brief.trim().length >= 2 : canRefine;
  const canGenerate = modelAvailable && inputReady && !streaming;
  const resultReady = !!result.trim() && !streaming;
  const hasContent = !!brief.trim() || !!instructions.trim() || !!result.trim();
  useUnsavedChanges(hasContent, {
    title: '放弃提示词辅助内容？',
    description: '这次填写或生成的提示词还没有应用到编辑器。离开后这些内容会丢失，且无法恢复。',
    confirmLabel: '放弃内容并离开',
  });

  function requestSwitchMode(next: PromptAssistMode) {
    if (next === mode || streaming) return;
    if (next === 'refine' && !canRefine) { toast('请先在系统提示词中填写需要优化的现有内容', 'error'); return; }
    if (result.trim()) { setPendingMode(next); return; }
    switchMode(next);
  }

  function switchMode(next: PromptAssistMode) {
    if (next === mode || streaming) return;
    if (next === 'refine' && !canRefine) { toast('请先在系统提示词中填写需要优化的现有内容', 'error'); return; }
    sequence.current++;
    abortRef.current?.abort(); abortRef.current = null;
    setMode(next); setStatus('idle'); setError(''); setResult(''); setCompletion(null);
  }

  async function generate() {
    if (!canGenerate) return;
    sequence.current++;
    const mySequence = sequence.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setStatus('streaming'); setResult(''); setError(''); setCompletion(null);
    const payload = {
      model, mode, brief: mode === 'create' ? brief.trim() : instructions.trim(),
      ...(mode === 'refine' ? { draft: system } : {}),
      context,
    };
    try {
      const done = await streamPromptAssist(payload, controller.signal, text => {
        if (sequence.current === mySequence && !controller.signal.aborted) setResult(previous => previous + text);
      });
      if (sequence.current !== mySequence) return;
      setResult(done.content); setCompletion(done); setStatus('done');
    } catch (caught: any) {
      if (sequence.current !== mySequence) return;
      if (controller.signal.aborted || caught?.name === 'AbortError') { setStatus('stopped'); return; }
      setError(errorMessage(caught)); setStatus('error');
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  }

  function stop() {
    if (!streaming) return;
    setStatus('stopped');
    abortRef.current?.abort();
  }

  function close() {
    sequence.current++;
    abortRef.current?.abort(); abortRef.current = null;
    onClose();
  }

  function requestApply() {
    if (!resultReady) return;
    if (system.trim()) { setConfirmOpen(true); return; }
    apply();
  }
  function apply() {
    const next = result.trim();
    if (!next) return;
    setConfirmOpen(false);
    onApply(next);
    toast('已应用到系统提示词，保存智能体后生效');
    close();
  }

  const statusLabel = status === 'done' ? '已生成预览' : status === 'stopped' ? '已停止' : status === 'error' ? '生成中断' : status === 'streaming' ? '正在生成' : '等待输入';

  return <>
<Modal open={true} onClose={close} size="xl" className="modal-prompt-assistant" closeGuard={hasContent ? { title: '放弃提示词辅助内容？', description: '这次填写或生成的提示词还没有应用到编辑器。关闭后会丢失，且无法恢复；成功生成的调用仍会计费用量。', confirmLabel: '放弃内容并关闭' } : undefined}
      title={<span className="pa-modal-title"><span className="pa-title-icon"><Sparkles size={17} /></span>AI 辅助写提示词</span>}
      subtitle="先写清想让它做什么、交付什么。工具用法由运行时提供，生成结果聚焦角色、工作方法与质量边界；预览后再应用。"
      footer={requestClose => <div className="pa-footer">
        <span className="pa-footnote"><ShieldCheck size={14} /> 成功生成计入用量账本，不计入任何会话 · 应用后仍需保存智能体</span>
        <div className="pa-footer-actions"><Button onClick={() => requestClose()}>取消</Button><Button variant="primary" disabled={!resultReady} onClick={requestApply}><Check size={15} /> 应用到提示词</Button></div>
      </div>}>
      <div className="prompt-assistant">
        <div className="pa-context" role="group" aria-label="本次辅助参考的智能体配置">
          <div className="pa-context-main">
            <span className="pa-context-mark"><Sparkles size={14} /></span>
            <div><small>将参考的智能体配置</small><b>{context.name.trim() || '未命名智能体'}</b></div>
          </div>
          <p>{context.description.trim() || '尚未填写简介，提示词会以任务说明为主。'}</p>
          <div className="pa-tags">
            <span className="pa-tag" title={context.tools.length ? '已启用：' + context.tools.join('、') : undefined}>工具 {context.tools.length ? context.tools.length + ' 项 · 运行时提供' : '未启用'}</span>
            <span className="pa-tag">技能 {context.skills.length ? context.skills.length + ' 项 · ' + context.skills.slice(0, 3).join('、') + (context.skills.length > 3 ? ' 等' : '') : '未绑定'}</span>
          </div>
          <p className="pa-context-note"><Info size={13} aria-hidden="true" /><span>只引用角色与任务相关的信息。工具说明由运行时自动提供，不必写进提示词；联网取决于会话所选环境，不能从工具清单推断。</span></p>
        </div>

        <div className="pa-mode-row">
          <div className="pa-modes" role="group" aria-label="写作方式">
            <button type="button" className={mode === 'create' ? 'active' : ''} aria-pressed={mode === 'create'} disabled={streaming} onClick={() => requestSwitchMode('create')}><Sparkles size={14} /><span><b>从零起草</b><small>描述任务，生成完整提示词</small></span></button>
            <button type="button" className={mode === 'refine' ? 'active' : ''} aria-pressed={mode === 'refine'} disabled={streaming || !canRefine} title={!canRefine ? '请先在编辑器中填写现有系统提示词' : undefined} onClick={() => requestSwitchMode('refine')}><RefreshCw size={14} /><span><b>优化现有提示词</b><small>{canRefine ? '保留意图，让规则更清晰' : '需先填写现有提示词'}</small></span></button>
          </div>
          <div className="pa-model-chip"><small>生成模型</small><b title={modelName}>{modelName || model || '未选择'}</b>{modelAvailable ? <Pill tone="green">可用</Pill> : <Pill tone="amber">不可用</Pill>}</div>
        </div>

        {!modelAvailable ? <div className="notice notice-warning" role="status"><AlertTriangle size={15} /><span>{modelBlockedReason || '当前模型不可用，请先在编辑器中更换为可用的对话模型。'}</span></div> : null}

        <div className="pa-workspace">
          <section className="pa-panel pa-input-panel" aria-label="给 AI 的写作材料">
            <div className="pa-panel-head"><span className="pa-step">01</span><div><h3>{mode === 'create' ? '描述你希望智能体做什么' : '告诉 AI 哪里需要改进'}</h3><p>{mode === 'create' ? '说清职责、典型任务、工作边界和交付物，具体例子比形容词更有用；不必描述工具怎么调用。' : '可以要求更精简、调整语气、补充核验步骤或明确“不确定时怎么办”；也会清理旧稿中过时的工具教程和断网声明。留空只做通用优化。'}</p></div></div>
            {mode === 'refine' ? <div className="pa-draft-preview"><div className="pa-draft-label"><span>当前系统提示词</span><small>{system.length.toLocaleString('zh-CN')} 字符 · 生成时作为改写底稿</small></div><pre tabIndex={0} role="region" aria-label="当前系统提示词，可作为改写底稿">{system}</pre></div> : null}
            <div className="pa-field">
              <div className="pa-field-label"><label htmlFor="pa-brief">{mode === 'create' ? '任务说明' : '修改要求（可选）'}</label><span>{(mode === 'create' ? brief : instructions).length.toLocaleString('zh-CN')} / 2,000</span></div>
              <textarea ref={briefRef} id="pa-brief" className="textarea pa-textarea" value={mode === 'create' ? brief : instructions} disabled={streaming} onChange={event => mode === 'create' ? setBrief(event.target.value) : setInstructions(event.target.value)} maxLength={2000} rows={5} autoFocus placeholder={mode === 'create' ? '例如：做一个面向运营团队的周报助手。先核对本周指标的变化与原因，再给出三个下周行动建议；没有数据时明确说不知道，不编造结论。' : '例如：保留原有的严谨语气，把重复的要求合并成清单；增加“动手前先列假设”和“完成后附验证方法”两条规则。'} /></div>
            {mode === 'create' ? <div className="pa-examples"><span><Lightbulb size={13} /> 没想好？从示例开始</span><div>{BRIEF_EXAMPLES.map(example => <button type="button" key={example.label} disabled={streaming} onClick={() => { setBrief(example.text); briefRef.current?.focus(); }}>{example.label}</button>)}</div></div> : <div className="pa-tip"><Info size={14} /><span>只发送这段提示词和上方配置摘要，不读取会话、记忆、技能正文或工作区文件。</span></div>}
            <div className="pa-generate-row"><Button variant="primary" disabled={!canGenerate} loading={streaming} onClick={generate}><Sparkles size={15} /> {streaming ? '正在生成…' : status === 'done' || status === 'stopped' || status === 'error' ? '重新生成' : '生成提示词'}</Button><small>{mode === 'create' ? '至少输入 2 个字符的任务说明' : '将基于当前提示词改写，不会直接覆盖它'}</small></div>
          </section>

          <section className="pa-panel pa-output-panel" aria-label="生成结果预览">
            <div className="pa-panel-head"><span className="pa-step">02</span><div><h3>预览并调整生成结果</h3><p>先检查它是否写清职责和质量边界，而不是堆工具说明。可直接编辑；点击“应用到提示词”才会写入左侧表单。</p></div><Pill tone={streaming ? 'green' : status === 'done' ? 'green' : status === 'error' ? 'red' : 'slate'}>{statusLabel}</Pill></div>
            <label className="sr-only" htmlFor="pa-result">生成结果，可预览和编辑</label>
            <textarea id="pa-result" className={'textarea pa-result-area' + (streaming ? ' is-streaming' : '')} value={result} readOnly={streaming || (status === 'idle' && !result)} onChange={event => { setResult(event.target.value); if (status === 'error') { setError(''); setStatus('idle'); } }} aria-busy={streaming} aria-describedby="pa-result-status" placeholder={streaming ? '正在理解任务并组织提示词，马上开始逐字输出…' : '生成结果会逐字出现在这里。\n\n你可以先通读、直接修改措辞，再应用到系统提示词。'} spellCheck={false} />
            <div id="pa-result-status" className={'pa-result-bar' + (status === 'error' ? ' is-error' : '')} role={status === 'error' ? 'alert' : 'status'}>
              {streaming ? <><span className="spinner" aria-hidden="true" /><span className="pa-result-message">正在生成 · 已输出 {result.length.toLocaleString('zh-CN')} 字符，可随时停止并保留已生成内容。</span><Button size="sm" className="pa-stop" onClick={stop}><Square size={11} fill="currentColor" /> 停止生成</Button></> : null}
              {status === 'idle' ? <><Info size={14} /><span className="pa-result-message">{result ? '结果已手动调整，可继续编辑或应用。' : '还没有生成内容。填好左侧材料后点击“生成提示词”。'}</span></> : null}
              {status === 'done' && completion ? <><div className="pa-result-message pa-usage"><Check size={14} /><b>已完成</b><span>{completion.model.name}</span><span>输入 {tokens(completion.usage.input_tokens)} · 输出 {tokens(completion.usage.output_tokens)} tokens</span><span>{credits(completion.usage.credits)} credits · {cost(completion.usage.cost_usd)}</span><span>{(completion.usage.latency_ms / 1000).toFixed(1)}s</span></div></> : null}
              {status === 'stopped' ? <><Info size={14} /><span className="pa-result-message">已停止生成，保留了 {result.length.toLocaleString('zh-CN')} 字符。内容可能不完整；本次未计入 YangCloud 用量账本。可编辑或重新生成。</span></> : null}
              {status === 'error' ? <><AlertTriangle size={14} /><span className="pa-result-message">{error || '生成失败，请重试。'}{result.trim() ? ' 已保留部分内容，可编辑或重新生成；本次未计入 YangCloud 用量账本。' : ' 本次未计入 YangCloud 用量账本。'}</span></> : null}
            </div>
            {status === 'done' && completion?.truncated ? <div className="notice notice-warning" role="status"><AlertTriangle size={15} /><span>输出达到长度上限（{completion.finish_reason}），结尾可能不完整。请重新生成，或精简左侧说明。</span></div> : null}
            <div className="pa-safety"><ShieldCheck size={14} /><span>说明与现有提示词只发送给所选模型用于本次生成，YangCloud 不额外保存输入或生成结果。模型输出仅供参考，请核对后保存。</span></div>
          </section>
        </div>
      </div>
    </Modal>
    <ConfirmModal open={!!pendingMode} onClose={() => setPendingMode(null)} onConfirm={() => { const next = pendingMode; setPendingMode(null); if (next) switchMode(next); }} title="切换写作方式并清空生成预览？" description="当前预览是本次生成的草稿，可能已经修改。切换后会清空预览；已填写的任务说明或修改要求会保留。应用并关闭辅助窗口不受影响。" confirmLabel="清空预览并切换" danger />
    <ConfirmModal open={confirmOpen} onClose={() => setConfirmOpen(false)} onConfirm={apply} title="替换现有系统提示词？" confirmLabel="替换并应用" description={'应用后将替换编辑器中现有的系统提示词（' + system.length.toLocaleString('zh-CN') + ' 字符）。原始提示词不会被保存为历史版本；只有随后点击“保存智能体”才会创建新版本。'} />
  </>;
}
