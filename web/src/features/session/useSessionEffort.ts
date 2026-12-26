import { useRef, useState } from 'react';
import { cloudApi, errorMessage } from '../../api';
import type { Session } from '../../types';

// Per-session reasoning effort state. The server validates the selected level against
// the effective model and never sends an unsupported value to a provider.
export function useSessionEffort(id: string, session: Session | null, setSession: (session: Session) => void, busy: boolean, cannotSend: boolean, sending: boolean) {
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
    if (!session || busy || cannotSend || sending) { setError('当前状态暂时不能调整本会话推理强度。请等待本轮或消息发送结束后再试。'); return false; }
    workingRef.current = true; setSaving(true); setError(''); setNotice('');
    try {
      const next = await cloudApi<Session>('/sessions/' + id, { method: 'POST', body: { reasoning_effort: value } });
      setSession(next); setOpen(false);
      setNotice(value === null
        ? '已清除本会话的推理强度选择，后续回合将沿用 Agent 设置或模型默认。'
        : '本会话的推理强度已设为 ' + value + '，将从下一轮开始生效。');
      return true;
    } catch (e) { setError(errorMessage(e)); return false; }
    finally { workingRef.current = false; setSaving(false); }
  };

  return { effortDialogOpen: open, effortSaving: saving, effortError: error, effortNotice: notice, openEffortDialog: openDialog, closeEffortDialog: closeDialog, clearEffortError: clearError, saveReasoningEffort: save };
}
