import { ConfirmModal } from '../../components';
import { questionCharacterCount, questionReuseExcerpt, type QuestionReuseConflict } from './questionReuse';

// Pure body so the local comparison can be tested without a DOM or portal.
export function QuestionReuseContent({ conflict }: { conflict: QuestionReuseConflict }) {
  const { question, currentText, imageNames } = conflict;
  const existingPreview = questionReuseExcerpt(currentText);
  const incomingPreview = questionReuseExcerpt(question);
  const existingChars = questionCharacterCount(currentText);
  const incomingChars = questionCharacterCount(question);
  const hasText = !!currentText.trim();
  const sentence = '输入框里还有未发送的内容。载入这条提问会' + (hasText ? '替换当前草稿' : '清空当前草稿')
    + (imageNames.length > 0 ? (hasText ? '，并移除 ' : '并移除 ') + imageNames.length + ' 张尚未发送的图片' : '') + '。原草稿不会发送。';
  return (
    <div className="reuse-conflict">
      <p>{sentence}</p>
      <div className="reuse-compare">
        <section className="reuse-compare-card is-current" aria-label="将被替换的当前草稿">
          <h3>当前草稿</h3>
          {existingPreview ? <p className="reuse-preview">{existingPreview}</p> : <p className="reuse-preview is-empty">{currentText ? '只有空白字符' : '没有文字'}</p>}
          <p className="reuse-meta">{currentText ? existingChars + ' 个字符' : '没有文字'}{imageNames.length > 0 ? ' · ' + imageNames.length + ' 张待发送图片' : ''}</p>
          {imageNames.length > 0 ? <ul className="reuse-image-names" aria-label="将被移除的待发送图片">
            {imageNames.slice(0, 3).map((name, i) => <li key={i}>{name}</li>)}
            {imageNames.length > 3 ? <li>另有 {imageNames.length - 3} 张</li> : null}
          </ul> : null}
        </section>
        <section className="reuse-compare-card" aria-label="将载入输入框的提问">
          <h3>将要载入的提问</h3>
          <p className="reuse-preview">{incomingPreview}</p>
          <p className="reuse-meta">{incomingChars} 个字符 · 只填写文字，不包含图片或其他附件</p>
        </section>
      </div>
      <p className="reuse-note">只会改动输入框里的草稿，不会发送消息、启动模型调用或产生费用。已有对话记录保持不变。</p>
    </div>
  );
}

type Props = { conflict: QuestionReuseConflict | null; onClose: () => void; onConfirm: () => void };

// The common path never opens a dialog: only replacing non-empty local work asks first.
export default function QuestionReuseDialog({ conflict, onClose, onConfirm }: Props) {
  if (!conflict) return null;
  return <ConfirmModal open onClose={onClose} onConfirm={onConfirm} title="替换当前草稿？" confirmLabel="替换并载入" danger description={<QuestionReuseContent conflict={conflict} />} />;
}
