import { useRef, useState } from 'react';
import { cloudApi, errorMessage } from '../../api';
import type { Session } from '../../types';

// Per-session basic-tool switches (v4.83). The server validates and persists disabled_tools;
// this hook only submits the deliberate set for the next ordinary turn.
export function useSessionDisabledTools(id: string, session: Session | null, setSession: (session: Session) => void, busy: boolean, cannotSend: boolean, sending: boolean) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const workingRef = useRef(false);
  const openDialog = () => { setError(''); setNotice(''); setOpen(true); };
  const closeDialog = () => { if (workingRef.current) return; setError(''); setOpen(false); };
  const clearError = () => { if (!workingRef.current) setError(''); };
  const save = async (disabled: string[] | null): Promise<boolean> => {
    if (workingRef.current) return false;
    if (!session || busy || cannotSend || sending) { setError('当前状态暂时不能调整本会话工具。请等待本轮或消息发送结束后再试。'); return false; }
    workingRef.current = true; setSaving(true); setError(''); setNotice('');
    try {
      const value = disabled || [];
      const next = await cloudApi<Session>('/sessions/' + id, { method: 'POST', body: { disabled_tools: value } });
      setSession(next); setOpen(false);
      setNotice(value.length === 0
        ? '已恢复本会话的全部基础工具可用，将从下一轮开始生效。'
        : '已在本会话停用 ' + value.length + ' 个基础工具，将从下一轮开始生效。');
      return true;
    } catch (e) { setError(errorMessage(e)); return false; }
    finally { workingRef.current = false; setSaving(false); }
  };
  return { toolsDialogOpen: open, toolsSaving: saving, toolsError: error, toolsNotice: notice, openToolsDialog: openDialog, closeToolsDialog: closeDialog, clearToolsError: clearError, saveDisabledTools: save };
}
