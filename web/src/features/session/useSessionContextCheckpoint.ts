import { useEffect, useRef, useState } from 'react';
import { cloudApi, errorMessage } from '../../api';
import type { ContextCheckpointView, Session } from '../../types';

// Manual context checkpoint state. The server owns the saved summary and billing;
// this hook only reads it and requests an explicit, metered generation or a free clear.
export function useSessionContextCheckpoint(id: string, session: Session | null, setSession: (session: Session) => void, busy: boolean, cannotSend: boolean, sending: boolean) {
  const [view, setView] = useState<ContextCheckpointView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [clearing, setClearing] = useState(false);
  const workingRef = useRef(false);

  useEffect(() => {
    let alive = true;
    setError(''); setNotice(''); setDialogOpen(false); setView(null); setLoading(true);
    if (!session) return () => { alive = false; };
    cloudApi<ContextCheckpointView>('/sessions/' + id + '/context-checkpoint')
      .then(next => { if (alive) setView(next); })
      .catch(e => { if (alive) setError(errorMessage(e)); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [id]);

  useEffect(() => {
    if (!session) return;
    let alive = true;
    cloudApi<ContextCheckpointView>('/sessions/' + id + '/context-checkpoint')
      .then(next => { if (alive) { setView(next); setLoading(false); } })
      .catch(() => { if (alive) setLoading(false); /* retain the last known state; the aside has an explicit action error if needed */ });
    return () => { alive = false; };
  }, [id, session?.status, session?.updated_at, session?.last_message_at, session?.input_tokens, session?.output_tokens]);

  const openDialog = () => { setError(''); setNotice(''); setDialogOpen(true); };
  const closeDialog = () => { if (workingRef.current) return; setError(''); setDialogOpen(false); };

  const generate = async (): Promise<boolean> => {
    if (workingRef.current) return false;
    if (!session || busy || cannotSend || sending) { setError('当前状态暂时不能生成上下文检查点。请等待本轮或消息发送结束后再试。'); return false; }
    workingRef.current = true; setGenerating(true); setError(''); setNotice('');
    try {
      const res = await cloudApi<ContextCheckpointView & { session?: Session }>('/sessions/' + id + '/context-checkpoint', { method: 'POST' });
      setView({ checkpoint: res.checkpoint, total_messages: res.total_messages, messages_since_checkpoint: res.messages_since_checkpoint });
      if (res.session) setSession(res.session);
      setDialogOpen(false);
      setNotice(res.checkpoint && res.messages_since_checkpoint === 0 ? '上下文检查点已生成。它覆盖了当前全部消息；之后的模型请求会使用这份摘要，新消息仍会完整保留。' : '上下文检查点已生成。较早的消息仍保留在会话记录中；之后的模型请求会使用这份摘要。');
      return true;
    } catch (e) { setError(errorMessage(e)); return false; }
    finally { workingRef.current = false; setGenerating(false); }
  };

  const clear = async (): Promise<boolean> => {
    if (workingRef.current) return false;
    workingRef.current = true; setClearing(true); setError(''); setNotice('');
    try {
      const next = await cloudApi<ContextCheckpointView>('/sessions/' + id + '/context-checkpoint', { method: 'DELETE' });
      setView(next); setDialogOpen(false);
      setNotice('上下文检查点已清除。后续模型请求会重新携带完整会话记录。');
      return true;
    } catch (e) { setError(errorMessage(e)); return false; }
    finally { workingRef.current = false; setClearing(false); }
  };

  return { checkpointView: view, checkpointLoading: loading, checkpointError: error, checkpointNotice: notice, checkpointDialogOpen: dialogOpen, checkpointGenerating: generating, checkpointClearing: clearing, openCheckpointDialog: openDialog, closeCheckpointDialog: closeDialog, generateCheckpoint: generate, clearCheckpoint: clear };
}
