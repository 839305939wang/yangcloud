import { AlertCircle, ArrowRight } from 'lucide-react';
import { Button } from '../../components';
import type { AnswerRecovery as AnswerRecoveryState } from './finalAnswer';

type Props = { recovery: AnswerRecoveryState; sending: boolean; onContinue: () => void };

export default function AnswerRecovery({ recovery, sending, onContinue }: Props) {
  const leaked = recovery.kind === 'leaked';
  const countsPrefix = recovery.countsPartial ? '这一轮已记录至少 ' : '这一轮已完成 ';
  const steps = [
    recovery.modelCalls ? recovery.modelCalls + ' 次生成' : '',
    recovery.toolCalls ? recovery.toolCalls + ' 次工具操作' : '',
  ].filter(Boolean).join('、');
  return (
    <section className="answer-recovery" aria-labelledby="answer-recovery-title">
      <div className="answer-recovery-icon" aria-hidden="true"><AlertCircle size={19} /></div>
      <div className="answer-recovery-copy">
        <strong id="answer-recovery-title" className="answer-recovery-title">{leaked ? '这次回复没有形成可读答案' : '这轮还没有整理成答复'}</strong>
        <p>{leaked ? '模型误把内部工具格式写进了回复，系统已隐藏这段内容，没有把它当作答案。' : '模型在给出最终答复前用完了本轮可用的生成步骤，目前还没有可读的结论。'}</p>
        <p className="answer-recovery-meta">{steps ? countsPrefix + steps + '。' : ''}工具结果和工作区文件都还在，可以只整理已有结果。</p>
        <p className="answer-recovery-note">这次只整理已有结果：会再次调用模型并产生费用，不提供工具，不继续调查，也不改动文件。缺少的信息可另发消息追问。</p>
      </div>
      <Button variant="primary" size="sm" loading={sending} onClick={onContinue}>整理已有结果 <ArrowRight size={15} aria-hidden="true" /></Button>
    </section>
  );
}
