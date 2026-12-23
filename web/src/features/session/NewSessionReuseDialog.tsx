import { ConfirmModal } from '../../components';
import { NEW_SESSION_QUESTION_PREVIEW_CHARS, newSessionQuestionCharacterCount, newSessionQuestionPreview } from './newSessionReuse';

export function NewSessionReuseContent({ question, originTitle, sourceRunning = false }: { question: string; originTitle?: string | null; sourceRunning?: boolean }) {
  const preview = newSessionQuestionPreview(question);
  const characters = newSessionQuestionCharacterCount(question.trim());
  const runningNote = sourceRunning ? '原会话仍在运行，会继续在原会话执行；这里不会停止它。' : '';
  return (
    <div className="reuse-conflict new-question-confirm">
      <p>要把这条提问带到新会话里再问一次吗？新会话有独立的上下文，不会带入原会话的对话、文件或工具结果。</p>
      <section className="reuse-compare-card" aria-label="准备带到新会话的提问">
        <h3>将预填的提问{originTitle ? '（来自：' + originTitle + '）' : ''}</h3>
        <p className="reuse-preview">{preview}</p>
        <p className="reuse-meta">{characters} 个字符 · 仅文字{characters > NEW_SESSION_QUESTION_PREVIEW_CHARS ? ' · 上方为节选，创建后会填入完整提问' : ''}</p>
      </section>
      <p>下一步会打开新建会话窗口，智能体、环境、记忆库、标题和预算都能在创建前核对或调整。创建后只会预填提问，仍需手动发送；不会自动调用模型或产生费用。</p>
      {runningNote ? <p className="reuse-note">{runningNote}</p> : null}
      <p className="reuse-note">原会话的回答、工具结果和本地草稿都会保留，取消则不会创建会话。</p>
    </div>
  );
}

type Props = { question: string | null; originTitle?: string | null; sourceRunning?: boolean; onClose: () => void; onConfirm: () => void };

export default function NewSessionReuseDialog({ question, originTitle, sourceRunning = false, onClose, onConfirm }: Props) {
  if (!question) return null;
  return <ConfirmModal open onClose={onClose} onConfirm={onConfirm} title="在新会话里再问一次？" confirmLabel="下一步：选择新会话设置" description={<NewSessionReuseContent question={question} originTitle={originTitle} sourceRunning={sourceRunning} />} />;
}
