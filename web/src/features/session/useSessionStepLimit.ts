import { useRef, useState } from 'react';
import { cloudApi, errorMessage } from '../../api';
import type { Session } from '../../types';

// Per-session step allowance state. The server owns validation and effective defaults;
// this hook only submits an explicit change for the next ordinary turn.
export function useSessionStepLimit(id: string, session: Session | null, setSession: (session: Session) => void, busy: boolean, cannotSend: boolean, sending: boolean) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [suggestedDraft, setSuggestedDraft] = useState<number | null>(null);
  const workingRef = useRef(false);

  // SessionAside passes this directly as an onClick handler, so ignore non-numeric arguments
  // such as click events and accept a suggestion only from explicit callers.
  const openDialog = (suggested?: number) => {
    setError(''); setNotice('');
    setSuggestedDraft(typeof suggested === 'number' && Number.isFinite(suggested) ? Math.min(64, Math.max(1, Math.round(suggested))) : null);
    setOpen(true);
  };
  const closeDialog = () => { if (workingRef.current) return; setError(''); setOpen(false); };
  const clearError = () => { if (!workingRef.current) setError(''); };

  const save = async (value: number | null): Promise<boolean> => {
    if (workingRef.current) return false;
    if (!session || busy || cannotSend || sending) { setError('当前状态暂时不能调整每轮步骤上限。请等待本轮或消息发送结束后再试。'); return false; }
    workingRef.current = true; setSaving(true); setError(''); setNotice('');
    try {
      const next = await cloudApi<Session>('/sessions/' + id, { method: 'POST', body: { max_steps: value } });
      setSession(next); setOpen(false);
      setNotice(value === null
        ? '已恢复服务器默认的每轮步骤上限（' + (next.max_steps ?? next.default_max_steps ?? 12) + ' 步），将从下一轮开始生效。'
        : '每轮步骤上限已设为 ' + value + ' 步，将从下一轮开始生效。');
      return true;
    } catch (e) { setError(errorMessage(e)); return false; }
    finally { workingRef.current = false; setSaving(false); }
  };

  return { stepLimitDialogOpen: open, stepLimitSuggestedDraft: suggestedDraft, stepLimitSaving: saving, stepLimitError: error, stepLimitNotice: notice, openStepLimitDialog: openDialog, closeStepLimitDialog: closeDialog, clearStepLimitError: clearError, saveStepLimit: save };
}
