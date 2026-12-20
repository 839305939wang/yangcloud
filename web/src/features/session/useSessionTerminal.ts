import { useEffect, useState } from 'react';
import type { Session } from '../../types';

/** Owns the operator terminal dialog state; PTY transport lives in TerminalPanel. */
export function useSessionTerminal(id: string, session: Session | null) {
  const [terminalOpen, setTerminalOpen] = useState(false);
  // A lease belongs to one session route. Navigating in place closes the old panel;
  // the server finishes publishing the old workspace after its socket receives disconnect.
  useEffect(() => { setTerminalOpen(false); }, [id]);
  const archived = !!session?.archived_at || session?.status === 'terminated';
  const terminalAvailable = !!session && !archived && session.status === 'idle';
  const terminalHint = archived
    ? '已归档或已删除的会话不能打开终端'
    : !session || session.status !== 'idle'
      ? '请等待当前轮结束或终止状态处理完成后再打开终端'
      : '连接当前会话的独立沙箱 Shell（uid 1000，/data）';
  return { terminalOpen, openTerminal: () => setTerminalOpen(true), closeTerminal: () => setTerminalOpen(false), terminalAvailable, terminalHint };
}
