import { useEffect, useRef, useState } from 'react';
import { cloudApi, errorMessage } from '../../api';
import { useApp } from '../../store';
import type { Session } from '../../types';

// Per-session memory store binding for future turns. The server checks the
// workspace scope and keeps the old frozen Agent snapshot untouched.
export function useSessionMemoryStore(id: string, session: Session | null, setSession: (session: Session) => void, busy: boolean, cannotSend: boolean, sending: boolean) {
  const { refreshBoot } = useApp();
  const previousStatus = useRef(session?.status);
  useEffect(() => {
    const previous = previousStatus.current;
    previousStatus.current = session?.status;
    // MemoryWrite can add entries without changing the Session record itself.
    // Refresh the cached store counts only when a turn actually settles.
    if (previous && previous !== 'idle' && session?.status === 'idle') void refreshBoot();
  }, [session?.status, refreshBoot]);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const workingRef = useRef(false);

  const openDialog = () => { setError(''); setNotice(''); setOpen(true); };
  const closeDialog = () => { if (workingRef.current) return; setError(''); setOpen(false); };
  const clearError = () => { if (!workingRef.current) setError(''); };
  const save = async (value: string | null): Promise<boolean> => {
    if (workingRef.current) return false;
    if (!session || busy || cannotSend || sending) { setError('当前状态暂时不能调整本会话记忆库。请等待本轮或消息发送结束后再试。'); return false; }
    workingRef.current = true; setSaving(true); setError(''); setNotice('');
    try {
      const next = await cloudApi<Session>('/sessions/' + id, { method: 'POST', body: { memory_store_id: value } });
      setSession(next); setOpen(false);
      setNotice(value === null ? '已解除本会话的记忆库绑定，将从下一轮开始生效。' : '已更新本会话绑定的记忆库，将从下一轮开始生效。');
      return true;
    } catch (e) { setError(errorMessage(e)); return false; }
    finally { workingRef.current = false; setSaving(false); }
  };

  return { memoryDialogOpen: open, memorySaving: saving, memoryError: error, memoryNotice: notice, openMemoryDialog: openDialog, closeMemoryDialog: closeDialog, clearMemoryError: clearError, saveMemoryStore: save };
}