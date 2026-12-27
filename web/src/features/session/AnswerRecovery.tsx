import { AlertCircle, ArrowRight } from 'lucide-react';
import { Button } from '../../components';
import type { AnswerRecovery as AnswerRecoveryState } from './finalAnswer';

type Props = {
  recovery: AnswerRecoveryState;
  sending: boolean;
  onContinue: () => void;
  onOpenStepLimit?: () => void;
  stepLimitSuggestion?: number | null;
  stepLimitNote?: string;
  onOpenToolBudget?: () => void;
  toolBudgetSuggestion?: number | null;
  toolBudgetNote?: string;
};

export default function AnswerRecovery({ recovery, sending, onContinue, onOpenStepLimit, stepLimitSuggestion = null, stepLimitNote = '', onOpenToolBudget, toolBudgetSuggestion = null, toolBudgetNote = '' }: Props) {
  const leaked = recovery.kind === 'leaked';
  const stage = recovery.stage;
  const closing = stage === 'closing';
  const budgetClosing = stage === 'tool_budget';
  const title = stage === 'recap'
    ? (leaked ? '整理已有结果时没有形成可读答案' : '这次没有整理出可读的答复')
    : stage === 'direct'
      ? (leaked ? '这次纯对话没有形成可读答案' : '这次纯对话没有返回答复')
      : closing
        ? (leaked ? '步骤用完了，收尾没有形成可读答案' : '步骤用完了，收尾还没有形成答复')
        : budgetClosing
          ? (leaked ? '工具调用次数用完了，收尾没有形成可读答案' : '工具调用次数用完了，收尾还没有形成答复')
          : (leaked ? '这次回复没有形成可读答案' : '这轮还没有形成答复');
  const description = leaked
    ? '模型误把内部工具格式写进了回复，系统已隐藏这段内容，没有把它当作答案。'
    : stage === 'recap'
      ? '整理已有结果时，模型没有返回可读的答复正文。'
      : stage === 'direct'
        ? '纯对话时，模型没有返回可读的答复正文。'
        : closing
          ? '最后一步自动收尾时，模型没有返回可读的答复正文。'
          : budgetClosing
            ? '工具调用预算用尽后自动收尾时，模型没有返回可读的答复正文。'
            : '模型在给出最终答复前没有返回可读的答复正文。';
  const actionLabel = stage === 'recap' ? '再整理一次' : stage === 'direct' ? '再试一次' : '整理已有结果';
  const costNote = stage === 'recap'
    ? '再整理一次：会再次调用模型并产生费用，本次只整理已有结果，不提供工具，不继续调查，也不改动文件。缺少的信息可另发消息继续追问。'
    : stage === 'direct'
      ? '再试一次：会再次调用模型并产生费用，本次仍是纯对话，不提供工具，不继续调查，也不改动文件。缺少的信息可另发消息追问。'
      : '这次只整理已有结果：会再次调用模型并产生费用，不提供工具，不继续调查，也不改动文件。缺少的信息可另发消息追问。';
  const closingLine = budgetClosing
    ? recovery.maxToolCalls
      ? '本轮 ' + recovery.maxToolCalls + ' 次工具调用上限已用完，随后进行自动收尾' + (recovery.attempts ? '（自动收尾尝试了 ' + recovery.attempts + ' 次）' : '') + '。'
      : '这一轮用完了工具调用上限，随后进行自动收尾' + (recovery.attempts ? '（自动收尾尝试了 ' + recovery.attempts + ' 次）' : '') + '。'
    : closing
      ? recovery.maxSteps
        ? '本轮 ' + recovery.maxSteps + ' 个模型步骤已用完，最后一步用于自动收尾' + (recovery.attempts ? '（自动收尾尝试了 ' + recovery.attempts + ' 次）' : '') + '。'
        : '这一轮用完了模型步骤上限，最后一步用于自动收尾' + (recovery.attempts ? '（自动收尾尝试了 ' + recovery.attempts + ' 次）' : '') + '。'
      : '';
  const countsPrefix = recovery.countsPartial ? '这一轮已记录至少 ' : '这一轮已完成 ';
  const steps = [
    recovery.modelCalls ? recovery.modelCalls + ' 次生成' : '',
    recovery.toolCalls ? recovery.toolCalls + ' 次工具操作' : '',
  ].filter(Boolean).join('、');
  const countsLine = steps ? countsPrefix + steps + '。' : '';
  const meta = closingLine + countsLine + (stage === 'direct' ? '对话记录仍会保留。' : '工具结果和工作区文件都还在。');
  const showStepLimit = closing && stepLimitSuggestion != null && stepLimitSuggestion > 0 && !!onOpenStepLimit;
  const showToolBudget = budgetClosing && toolBudgetSuggestion != null && toolBudgetSuggestion > 0 && !!onOpenToolBudget;
  const stepNote = showStepLimit
    ? '可在下一步把每轮步骤上限提高到建议的 ' + stepLimitSuggestion + ' 步：只影响之后的回合，不会自动发起调用；保存后在下方发送“继续”，即可带着已有工具记录接着调查。'
    : closing ? stepLimitNote
      : showToolBudget
        ? '可在下一步把每轮工具调用上限提高到建议的 ' + toolBudgetSuggestion + ' 次：只影响之后的回合，不会自动发起调用；保存后在下方发送“继续”，即可带着已有工具记录接着调查。'
        : budgetClosing ? toolBudgetNote : '';
  return (
    <section className="answer-recovery" aria-labelledby="answer-recovery-title">
      <div className="answer-recovery-icon" aria-hidden="true"><AlertCircle size={19} /></div>
      <div className="answer-recovery-copy">
        <strong id="answer-recovery-title" className="answer-recovery-title">{title}</strong>
        <p>{description}</p>
        <p className="answer-recovery-meta">{meta}</p>
        <p className="answer-recovery-note">{costNote}</p>
        {stepNote ? <p className="answer-recovery-note answer-recovery-step-note">{stepNote}</p> : null}
      </div>
      <div className="answer-recovery-actions">
        {showStepLimit ? <Button type="button" variant="secondary" size="sm" disabled={sending} title={'打开步骤上限设置，已预填建议值 ' + stepLimitSuggestion + ' 步'} onClick={onOpenStepLimit}>调整步骤上限</Button> : null}
        {showToolBudget ? <Button type="button" variant="secondary" size="sm" disabled={sending} title={'打开工具调用上限设置，已预填建议值 ' + toolBudgetSuggestion + ' 次'} onClick={onOpenToolBudget}>调整工具上限</Button> : null}
        <Button type="button" variant="primary" size="sm" loading={sending} disabled={sending} onClick={onContinue}>{actionLabel} <ArrowRight size={15} aria-hidden="true" /></Button>
      </div>
    </section>
  );
}