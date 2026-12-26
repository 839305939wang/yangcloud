import { useEffect, useState } from 'react';
import { Button } from '../../components';
import { buildClarificationDraft, clarificationHasAnswer, type ClarificationAnswer, type PendingClarification } from './clarificationModel';

type Props = { clarification: PendingClarification; canDraft: boolean; onApply: (text: string) => boolean };

/** Model-provided text is rendered only as React text, never as HTML. Choices are a local suggestion for the user's next draft and are not submitted by selecting them. */
export default function PendingClarificationCard({ clarification, canDraft, onApply }: Props) {
  const [answers, setAnswers] = useState<Record<number, ClarificationAnswer>>({});
  const [inserted, setInserted] = useState(false);
  useEffect(() => { setAnswers({}); setInserted(false); }, [clarification.toolUseId]);
  const get = (index: number): ClarificationAnswer => answers[index] || { selected: [], other: '' };
  const change = (index: number, next: ClarificationAnswer) => { setAnswers(prev => ({ ...prev, [index]: next })); setInserted(false); };
  const answerable = clarification.questions.some((_, index) => clarificationHasAnswer(answers, index));
  const headingId = 'clarification-heading-' + clarification.toolUseId;
  const leadId = 'clarification-lead-' + clarification.toolUseId;
  const idBase = 'clarification-' + clarification.toolUseId;
  const apply = () => {
    if (!canDraft || !answerable) return;
    if (onApply(buildClarificationDraft(clarification.questions, answers))) setInserted(true);
  };
  return (
    <section className="clarification-card" data-clarification-id={clarification.toolUseId} aria-labelledby={headingId} aria-describedby={leadId}>
      <div className="clarification-heading">
        <span className="clarification-kicker">需要你的回答</span>
        <h2 id={headingId}>智能体想先确认这几件事</h2>
      </div>
      <p id={leadId} className="clarification-lead">选择后会把回答整理成一条普通追问，只填入下方输入框。你可以修改后再发送；不会自动发送，也不会改动已有草稿或图片。</p>
      {clarification.questions.map((q, index) => {
        const answer = get(index); const inputType = q.multiSelect ? 'checkbox' : 'radio';
        return (
          <fieldset className="clarification-question" key={index} disabled={!canDraft}>
            <legend>
              <span className="clarification-question-meta">{q.header ? <span className="clarification-tag">{q.header}</span> : null}<span>问题 {index + 1} / {clarification.questions.length}</span>{q.multiSelect ? <span>可多选</span> : null}</span>
              <span className="clarification-question-text">{q.question}</span>
            </legend>
            <div className="clarification-options">
              {q.options.map((option, optionIndex) => {
                const checked = answer.selected.includes(optionIndex);
                return (
                  <label className={'clarification-option' + (checked ? ' is-checked' : '')} key={optionIndex}>
                    <input type={inputType} name={idBase + '-q' + index} value={optionIndex} checked={checked} onChange={event => {
                      if (q.multiSelect) change(index, { ...answer, selected: event.currentTarget.checked ? [...answer.selected.filter(i => i !== optionIndex), optionIndex] : answer.selected.filter(i => i !== optionIndex) });
                      else change(index, { ...answer, selected: event.currentTarget.checked ? [optionIndex] : [] });
                    }} />
                    <span className="clarification-option-text"><strong>{option.label}</strong>{option.description ? <small>{option.description}</small> : null}</span>
                  </label>
                );
              })}
            </div>
            <label className="clarification-other" htmlFor={idBase + '-other-' + index}>
              <span>补充回答（可选）</span>
              <textarea id={idBase + '-other-' + index} rows={2} value={answer.other} placeholder="如果选项不合适，可以在这里写下自己的想法…" onChange={event => change(index, { ...answer, other: event.target.value })} />
            </label>
          </fieldset>
        );
      })}
      <div className="clarification-footer">
        <Button variant="primary" disabled={!canDraft || !answerable || inserted} onClick={apply}>{inserted ? '已填入下方草稿' : '把回答填入输入框'}</Button>
        <p role="status" aria-live="polite" className="clarification-status">{inserted ? '回答已填入下方草稿，尚未发送。你可以继续编辑，或调整上面的选择后再次填入。' : !canDraft ? '当前会话为只读，无法填入新草稿。' : '不会自动提交；只追加到现有草稿末尾。'}</p>
      </div>
    </section>
  );
}
