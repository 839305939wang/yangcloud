import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Button } from '../../components';
import { previewToolApproval, type PendingToolApproval } from './toolApprovalModel';

type Decision = 'approved' | 'denied';
type Props = { approval: PendingToolApproval; onDecide: (approvalId: string, decision: Decision) => Promise<string> };

export default function PendingToolApprovalCard({ approval, onDecide }: Props) {
  const [submitting, setSubmitting] = useState<Decision | ''>('');
  const [submitted, setSubmitted] = useState<Decision | ''>('');
  const [error, setError] = useState('');
  useEffect(() => { setSubmitting(''); setSubmitted(''); setError(''); }, [approval.approvalId]);
  const preview = previewToolApproval(approval.name, approval.input);
  const titleId = 'tool-approval-title-' + approval.approvalId;
  const locked = !!submitting || !!submitted;
  const decide = async (decision: Decision) => {
    if (locked) return;
    setSubmitting(decision); setError('');
    try {
      const failure = await onDecide(approval.approvalId, decision);
      if (failure) setError(failure); else setSubmitted(decision);
    } catch (e) { setError(e instanceof Error ? e.message : '暂时无法提交这次选择，请稍后重试。'); }
    finally { setSubmitting(''); }
  };
  const riskNote = approval.name === 'Bash'
    ? '批准后，Bash 会在本会话的沙箱里执行这条完整命令并读写文件；如果环境允许联网，它也可能访问网络。'
    : approval.name === 'Write' ? '批准后，会把上面的内容写入这个路径；已有文件内容可能被覆盖。' : '批准后，会按上面的原文和替换内容修改这个文件。';
  const timeout = approval.name === 'Bash' && typeof approval.input.timeout === 'number' ? '超时上限：' + approval.input.timeout + ' 秒' : '';
  const extras = [preview.description ? '工具说明：' + preview.description : '', timeout].filter(Boolean);
  return (
    <section className="tool-approval-card" data-approval-id={approval.approvalId} aria-labelledby={titleId}>
      <div className="tool-approval-top"><span className="tool-approval-kicker"><ShieldCheck size={14} aria-hidden="true" /> 执行前确认</span><span className="tool-approval-tool">{preview.toolLabel}</span></div>
      <div className="tool-approval-heading"><h2 id={titleId}>是否允许{preview.actionLabel}？</h2><p>智能体已暂停，正在等待你决定这一次工具调用。只有你选择允许，它才会执行，并在拿到结果后继续本轮。</p></div>
      {preview.path ? <div className="tool-approval-path-row"><span>目标文件</span><code>{preview.path}</code></div> : null}
      {extras.length ? <p className="tool-approval-extra">{extras.join(' · ')}</p> : null}
      <div className="tool-approval-fields">
        {preview.blocks.map((block, index) => (
          <div className="tool-approval-field" key={index}>
            <div className="tool-approval-label"><span>{block.label}</span><small>{Array.from(block.text).length.toLocaleString('zh-CN') + ' 个字符'}</small></div>
            <pre className="tool-approval-code" tabIndex={0} role="region" aria-label={block.label}>{block.text || '（空文本）'}</pre>
          </div>
        ))}
      </div>
      <p className="tool-approval-risk">{riskNote}</p>
      <div className="tool-approval-footer">
        <Button type="button" variant="primary" loading={submitting === 'approved'} disabled={locked} onClick={() => void decide('approved')}>允许本次执行</Button>
        <Button type="button" variant="outline" loading={submitting === 'denied'} disabled={locked} onClick={() => void decide('denied')}>不允许，继续对话</Button>
        {submitted ? <p className="tool-approval-status" role="status" aria-live="polite">{submitted === 'approved' ? '已允许本次执行，正在等待智能体继续。' : '已拒绝本次执行，智能体将继续对话。'}</p> : null}
      </div>
      {error ? <p className="tool-approval-error" role="alert">{error}</p> : null}
      <p className="tool-approval-note">这次选择只确认当前这一项工具调用，不会更改本会话设置，也不会调用模型或额外收费。拒绝后，智能体会看到“未执行”的结果并尝试继续。</p>
    </section>
  );
}
