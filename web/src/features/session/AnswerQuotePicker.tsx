import { useRef, useState } from 'react';
import { Quote } from 'lucide-react';
import { Button, Modal } from '../../components';
import { ANSWER_QUOTE_MAX_CHARS, excerptForQuote, type AnswerQuoteExcerpt, type AnswerQuoteTarget } from './answerQuote';

type Props = { target: AnswerQuoteTarget | null; hasExistingDraft: boolean; onClose: () => void; onApply: (excerpt: AnswerQuoteExcerpt) => void };

function PickerContent({ target, hasExistingDraft, onClose, onApply }: { target: AnswerQuoteTarget } & Omit<Props, 'target'>) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [picked, setPicked] = useState<AnswerQuoteExcerpt | null>(null);
  const readSelection = () => {
    const el = inputRef.current;
    if (!el) return;
    setPicked(el.selectionStart === el.selectionEnd ? null : excerptForQuote(el.value.slice(el.selectionStart, el.selectionEnd)));
  };
  const selectAll = () => {
    const el = inputRef.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    el.select();
    setPicked(excerptForQuote(el.value));
  };
  return <Modal open onClose={onClose} title="引用回答中的文字" size="md" className="answer-quote-picker"
    subtitle="选中这段回答里想带回输入框的文字，再把你的追问写在引用下方。"
    footer={<><Button type="button" variant="secondary" onClick={onClose}>取消</Button><Button type="button" variant="primary" disabled={!picked} onClick={() => { if (picked) onApply(picked); }}><Quote size={14} aria-hidden="true" /> 引用所选文字</Button></>}>
    <p id="answer-quote-picker-hint" className="quote-pick-intro">编辑区显示回答的原始文字（保留 Markdown）。只会复制选中的文字；{hasExistingDraft ? '当前草稿会保留，引用会追加在末尾。' : '当前输入框没有文字，会直接放入引用。'}不会自动发送，也不会产生费用。</p>
    <div className="quote-pick-tools">
      <span className="quote-pick-count">共 {Array.from(target.text).length} 个字符</span>
      <Button type="button" variant="outline" size="sm" onClick={selectAll}>全选回答</Button>
    </div>
    <textarea ref={inputRef} className="quote-pick-source" readOnly value={target.text} rows={10} aria-label="这条回答的原始文字，可选中一部分引用" aria-describedby="answer-quote-picker-hint" autoFocus onSelect={readSelection} onKeyUp={readSelection} onMouseUp={readSelection} onTouchEnd={readSelection} />
    <p className="quote-pick-status" role="status" aria-live="polite">
      {!picked ? '尚未选中文字。拖选一段文字，或使用“全选回答”；选中后才能引用。'
        : picked.truncated ? '已选中 ' + picked.characters + ' 个字符；只引用前 ' + ANSWER_QUOTE_MAX_CHARS + ' 个字符，并在末尾加省略号。'
        : '已选中 ' + picked.characters + ' 个字符，可以引用到草稿。'}
    </p>
    <p className="quote-pick-note">引用会加入文字输入框，不会带上图片或附件；待发送的图片仍保留。只会改动这份尚未发送的草稿，已有对话记录保持不变。</p>
  </Modal>;
}

/** Raw-answer keyboard picker. Native textarea selection also works with pointer and touch. */
export default function AnswerQuotePicker({ target, hasExistingDraft, onClose, onApply }: Props) {
  if (!target) return null;
  return <PickerContent key={target.answerId} target={target} hasExistingDraft={hasExistingDraft} onClose={onClose} onApply={onApply} />;
}