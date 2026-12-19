import { AlertCircle, Archive, Send, Square } from 'lucide-react';
import type { Session } from '../../types';
import { Button, cx } from '../../components';

type Props = {
  session: Session; busy: boolean; cannotSend: boolean; input: string; setInput: (value: string) => void;
  sending: boolean; stopping: boolean; actionError: string; onSend: () => void; onStop: () => void;
};

export default function ChatComposer({ session, busy, cannotSend, input, setInput, sending, stopping, actionError, onSend, onStop }: Props) {
  const archived = !!session.archived_at;
  const terminated = session.status === 'terminated';
  const modelName = session._ui?.model_name || session.agent?.model?.id || '';
  return (
          <div className="composer-area">
            {actionError ? <div className="composer-error"><AlertCircle size={14} /> {actionError}</div> : null}
            {archived ? <div className="composer-locked"><Archive size={15} /> 这个会话已归档，历史记录仍然可以查看，但不能再发送消息。</div> : null}
            {terminated ? <div className="composer-locked"><AlertCircle size={15} /> 这个会话已经终止，请创建一个新会话来继续。</div> : null}
            <div className={cx('composer-box', busy && 'is-busy')}>
              <textarea className="composer-input" value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (!busy) void onSend(); } }} rows={2} disabled={cannotSend} placeholder={cannotSend ? '这个会话不能继续发送消息。' : busy ? '智能体正在工作… 你可以先把下一条消息写在这里' : '告诉智能体要做什么，Enter 发送，Shift + Enter 换行…'} />
              <div className="composer-foot">
                <div className="composer-hints"><span><span className="kbd-mini">Enter</span> 发送</span><span><span className="kbd-mini">Shift</span> + <span className="kbd-mini">Enter</span> 换行</span><span className="composer-model">{modelName}</span></div>
                <div className="composer-actions">
                  {busy ? <Button variant="outline" size="sm" onClick={onStop} loading={stopping} disabled={stopping}><Square size={12} /> 停止本轮</Button> : <Button variant="primary" size="sm" onClick={() => onSend()} loading={sending} disabled={cannotSend || !input.trim()}><Send size={14} /> 发送</Button>}
                </div>
              </div>
            </div>
          </div>
  );
}
