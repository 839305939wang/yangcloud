import { useRef, useState } from 'react';
import { cloudApi, errorMessage } from '../../api';
import type { Session } from '../../types';

// Per-session user guidance saved on the server for future turns. The server owns
// normalization, validation and the authoritative value; saving never calls a model.
export function useSessionInstructions(id: string, session: Session | null, setSession: (session: Session) => void, busy: boolean, cannotSend: boolean, sending: boolean) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const workingRef = useRef(false);

  const openDialog = () => { setError(''); setNotice(''); setOpen(true); };
  const closeDialog = () => { if (workingRef.current) return; setError(''); setOpen(false); };
  const clearError = () => { if (!workingRef.current) setError(''); };

  const save = async (value: string): Promise<boolean> => {
    if (workingRef.current) return false;
    if (!session || busy || cannotSend || sending) { setError('当前状态暂时不能调整本会话补充要求。请等待本轮或消息发送结束后再试。'); return false; }
    workingRef.current = true; setSaving(true); setError(''); setNotice('');
    try {
      const next = await cloudApi<Session>('/sessions/' + id, { method: 'POST', body: { user_instructions: value } });
      setSession(next); setOpen(false);
      setNotice(next.user_instructions ? '已保存本会话补充要求，将从下一轮开始生效。' : '已清除本会话补充要求。之后的回合不再附加这份要求。');
      return true;
    } catch (e) { setError(errorMessage(e)); return false; }
    finally { workingRef.current = false; setSaving(false); }
  };

  return { instructionDialogOpen: open, instructionSaving: saving, instructionError: error, instructionNotice: notice, openInstructionDialog: openDialog, closeInstructionDialog: closeDialog, clearInstructionError: clearError, saveUserInstructions: save };
}
