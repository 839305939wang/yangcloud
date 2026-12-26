import { useEffect, useRef, useState } from 'react';
import { cloudApi, errorMessage } from '../../api';
import type { ContextCheckpointView, Session } from '../../types';

// Manual context controls: a metered model-generated summary or a free explicit reset boundary.
// The server owns both states and billing; this hook only requests explicit user actions.
function checkpointViewFrom(res: ContextCheckpointView): ContextCheckpointView {
  return { checkpoint: res.checkpoint, context_reset: res.context_reset ?? null, total_messages: res.total_messages, messages_since_checkpoint: res.messages_since_checkpoint, context_usage: res.context_usage ?? null };
}

export function useSessionContextCheckpoint(id: string, session: Session | null, setSession: (session: Session) => void, busy: boolean, cannotSend: boolean, sending: boolean) {
  const [view, setView] = useState<ContextCheckpointView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const workingRef = useRef(false);

  useEffect(() => {
    let alive = true;
    setError(''); setNotice(''); setDialogOpen(false); setResetDialogOpen(false); setView(null); setLoading(true);
    if (!session) return () => { alive = false; };
    cloudApi<ContextCheckpointView>('/sessions/' + id + '/context-checkpoint')
      .then(next => { if (alive) setView(checkpointViewFrom(next)); })
      .catch(e => { if (alive) setError(errorMessage(e)); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [id]);

  useEffect(() => {
    if (!session) return;
    let alive = true;
    cloudApi<ContextCheckpointView>('/sessions/' + id + '/context-checkpoint')
      .then(next => { if (alive) { setView(checkpointViewFrom(next)); setLoading(false); } })
      .catch(() => { if (alive) setLoading(false); /* retain the last known state; the aside has an explicit action error if needed */ });
    return () => { alive = false; };
  }, [id, session?.status, session?.updated_at, session?.last_message_at, session?.input_tokens, session?.output_tokens]);

  const openDialog = () => { setError(''); setNotice(''); setDialogOpen(true); };
  const closeDialog = () => { if (workingRef.current) return; setError(''); setDialogOpen(false); };
  const openResetDialog = () => { setError(''); setNotice(''); setResetDialogOpen(true); };
  const closeResetDialog = () => { if (workingRef.current) return; setError(''); setResetDialogOpen(false); };

  const generate = async (): Promise<boolean> => {
    if (workingRef.current) return false;
    if (!session || busy || cannotSend || sending) { setError('当前状态暂时不能生成上下文检查点。请等待本轮或消息发送结束后再试。'); return false; }
    workingRef.current = true; setGenerating(true); setError(''); setNotice('');
    try {
      const res = await cloudApi<ContextCheckpointView & { session?: Session }>('/sessions/' + id + '/context-checkpoint', { method: 'POST' });
      setView(checkpointViewFrom(res));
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
      setView(checkpointViewFrom(next)); setDialogOpen(false);
      setNotice('上下文检查点已清除。后续模型请求会重新携带完整会话记录。');
      return true;
    } catch (e) { setError(errorMessage(e)); return false; }
    finally { workingRef.current = false; setClearing(false); }
  };

  const resetContext = async (): Promise<boolean> => {
    if (workingRef.current) return false;
    if (!session || busy || cannotSend || sending) { setError('当前状态暂时不能重新开始上下文。请等待本轮或消息发送结束后再试。'); return false; }
    workingRef.current = true; setResetting(true); setError(''); setNotice('');
    try {
      const next = await cloudApi<ContextCheckpointView>('/sessions/' + id + '/context-reset', { method: 'POST' });
      setView(checkpointViewFrom(next)); setResetDialogOpen(false); setDialogOpen(false);
      setNotice('已重新开始上下文。较早的 ' + Number(next.context_reset?.covered_messages || 0) + ' 条记录仍保留在会话中，但之后的模型请求不会再携带它们。');
      return true;
    } catch (e) { setError(errorMessage(e)); return false; }
    finally { workingRef.current = false; setResetting(false); }
  };

  const restoreContext = async (): Promise<boolean> => {
    if (workingRef.current) return false;
    if (!session || busy || cannotSend || sending) { setError('当前状态暂时不能恢复完整上下文。请等待本轮或消息发送结束后再试。'); return false; }
    workingRef.current = true; setRestoring(true); setError(''); setNotice('');
    try {
      const next = await cloudApi<ContextCheckpointView>('/sessions/' + id + '/context-reset', { method: 'DELETE' });
      setView(checkpointViewFrom(next));
      setNotice('已恢复完整上下文。后续模型请求会重新携带这段会话的完整记录。');
      return true;
    } catch (e) { setError(errorMessage(e)); return false; }
    finally { workingRef.current = false; setRestoring(false); }
  };

  return { checkpointView: view, checkpointLoading: loading, checkpointError: error, checkpointNotice: notice, checkpointDialogOpen: dialogOpen, checkpointGenerating: generating, checkpointClearing: clearing, checkpointResetDialogOpen: resetDialogOpen, checkpointResetting: resetting, checkpointRestoring: restoring, openCheckpointDialog: openDialog, closeCheckpointDialog: closeDialog, generateCheckpoint: generate, clearCheckpoint: clear, openCheckpointResetDialog: openResetDialog, closeCheckpointResetDialog: closeResetDialog, resetContextCheckpoint: resetContext, restoreContextCheckpoint: restoreContext };
}
