import { useEffect, useRef, useState } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { AlertCircle, Power, RefreshCw, Terminal as TerminalIcon, X } from 'lucide-react';
import type { Session } from '../../types';

type Phase = 'connecting' | 'active' | 'closing' | 'closed' | 'error';
type ReadyInfo = { terminal_id: string; shell: string; cwd: string; user: string };
type CloseInfo = { reason: string; workspace_synced: boolean; bytes_in: number; bytes_out: number; exit_code?: number; signal?: number; error?: { code: string; message: string } };

const PHASE_LABEL: Record<Phase, string> = {
  connecting: '正在准备沙箱…', active: '已连接', closing: '正在断开并同步工作区…', closed: '已断开', error: '连接中断',
};
const REASON_LABEL: Record<string, string> = {
  client_closed: '终端连接已断开', user_disconnected: '已手动断开终端', process_exit: 'Shell 进程已退出', idle_timeout: '长时间无输入，终端已自动断开',
  max_duration: '达到最长使用时长，终端已自动断开', input_rate_limited: '输入速率超限，终端已自动断开',
  client_unresponsive: '心跳超时，终端已自动断开', host_shutdown: '宿主服务关闭，终端已断开',
  start_failed: '终端启动失败', socket_error: '终端网络连接异常', server_shutting_down: '服务正在关闭',
};

function clockTime(ms = Date.now()): string {
  const d = new Date(ms); const p = (n: number) => String(n).padStart(2, '0');
  return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}

/** One console terminal per mounted panel. All shell I/O travels over the cookie-authenticated, same-origin WebSocket. */
export default function TerminalPanel({ session, onClose }: { session: Session; onClose: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const disconnectRequestedRef = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<Phase>('connecting');
  const [readyInfo, setReadyInfo] = useState<ReadyInfo | null>(null);
  const [errorText, setErrorText] = useState('');
  const [noticeText, setNoticeText] = useState('');
  const [closeInfo, setCloseInfo] = useState<CloseInfo | null>(null);
  const [size, setSize] = useState<{ cols: number; rows: number } | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    let gotReady = false;
    let sawClosed = false;
    let frame = 0;
    host.replaceChildren();
    disconnectRequestedRef.current = false;
    setPhase('connecting'); setReadyInfo(null); setErrorText(''); setNoticeText(''); setCloseInfo(null); setSize(null);

    const term = new XTerm({
      cursorBlink: true, cursorStyle: 'bar', lineHeight: 1.3, fontSize: 13,
      fontFamily: '"SFMono-Regular", ui-monospace, "JetBrains Mono", Menlo, Consolas, monospace',
      scrollback: 2000, allowTransparency: true, convertEol: false, screenReaderMode: true,
      theme: {
        background: '#0c130f', foreground: '#e3e9df', cursor: '#d7f16e', cursorAccent: '#0c130f', selectionBackground: '#2b5140',
        black: '#18201a', red: '#f09b8c', green: '#9fd5b0', yellow: '#e9cc7c', blue: '#8dc0ee', magenta: '#c8b2f0', cyan: '#89d5d4', white: '#e3e9df',
        brightBlack: '#7d8e82', brightRed: '#ffb5a7', brightGreen: '#b6ebc6', brightYellow: '#f7db8f', brightBlue: '#a7d2f7', brightMagenta: '#dbc8fb', brightCyan: '#a2e5e2', brightWhite: '#f7faf5',
      },
    });
    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(host);
    const helper = host.querySelector<HTMLTextAreaElement>('.xterm-helper-textarea');
    if (helper) helper.setAttribute('aria-label', '沙箱终端输入；按键将发送到当前会话的独立沙箱');
    const safeFit = () => { if (disposed) return; try { fitAddon.fit(); } catch { /* hidden or detached */ } };
    safeFit();

    const wsUrl = (window.location.protocol === 'https:' ? 'wss://' : 'ws://') + window.location.host + '/api/console/sessions/' + encodeURIComponent(session.id) + '/terminal?cols=' + Math.max(20, term.cols) + '&rows=' + Math.max(5, term.rows);
    let ws: WebSocket;
    try { ws = new WebSocket(wsUrl); } catch { setPhase('error'); setErrorText('浏览器无法发起终端 WebSocket 连接。'); term.dispose(); return; }
    socketRef.current = ws;
    const sendFrame = (payload: Record<string, unknown>) => { if (ws.readyState === WebSocket.OPEN) { try { ws.send(JSON.stringify(payload)); } catch { /* close event updates UI */ } } };
    const sendResize = () => { if (!disposed && gotReady) sendFrame({ type: 'resize', cols: term.cols, rows: term.rows }); };

    term.onData(data => { if (!disposed && gotReady && ws.readyState === WebSocket.OPEN) sendFrame({ type: 'input', data }); });
    term.onResize(({ cols, rows }) => { setSize({ cols, rows }); sendResize(); });
    const scheduleFit = () => { if (disposed) return; window.cancelAnimationFrame(frame); frame = window.requestAnimationFrame(() => { safeFit(); sendResize(); }); };
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleFit) : null;
    if (observer) observer.observe(host);
    window.addEventListener('resize', scheduleFit);
    const fitTimer = window.setTimeout(scheduleFit, 260);

    ws.onopen = () => {
      if (disposed) return;
      if (disconnectRequestedRef.current) { sendFrame({ type: 'disconnect' }); return; }
      safeFit(); sendResize();
    };
    ws.onmessage = (event) => {
      if (disposed) return;
      let msg: any;
      try { msg = JSON.parse(String(event.data)); } catch { return; }
      if (!msg || typeof msg.type !== 'string') return;
      if (msg.type === 'ready') {
        gotReady = true;
        setReadyInfo({ terminal_id: String(msg.terminal_id || ''), shell: String(msg.shell || '/bin/bash'), cwd: String(msg.cwd || '/data'), user: String(msg.user || 'uid=1000') });
        setPhase('active'); setErrorText('');
        sendResize(); safeFit(); term.focus();
      } else if (msg.type === 'output') {
        if (typeof msg.data === 'string') term.write(msg.data);
      } else if (msg.type === 'notice') {
        const message = String(msg.message || ''); setNoticeText(message);
        term.write('\r\n\x1b[33m[YangCloud] ' + message.replace(/\x1b/g, '') + '\x1b[0m\r\n');
      } else if (msg.type === 'error') {
        const message = typeof msg.message === 'string' ? msg.message : '终端请求失败。';
        setErrorText(message);
        term.write('\r\n\x1b[31m[YangCloud ' + String(msg.code || 'error') + '] ' + message.replace(/\x1b/g, '') + '\x1b[0m\r\n');
      } else if (msg.type === 'exit') {
        term.write('\r\n\x1b[90m[Shell 已退出，退出码 ' + String(msg.exit_code) + ']\x1b[0m\r\n');
      } else if (msg.type === 'closed') {
        sawClosed = true; gotReady = false;
        const info: CloseInfo = { reason: String(msg.reason || 'client_closed'), workspace_synced: !!msg.workspace_synced, bytes_in: Number(msg.bytes_in || 0), bytes_out: Number(msg.bytes_out || 0), exit_code: typeof msg.exit_code === 'number' ? msg.exit_code : undefined, signal: typeof msg.signal === 'number' ? msg.signal : undefined, error: msg.error && typeof msg.error.message === 'string' ? { code: String(msg.error.code || 'terminal_error'), message: msg.error.message } : undefined };
        setCloseInfo(info); setPhase('closed');
        if (info.error) setErrorText(info.error.message);
        term.write('\r\n\x1b[90m[终端已断开：' + (REASON_LABEL[info.reason] || info.reason) + (info.workspace_synced ? '；工作区已同步。' : '。') + ']\x1b[0m\r\n');
      }
    };
    ws.onerror = () => { if (!disposed) setErrorText('终端连接发生错误，正在等待服务端结果。'); };
    ws.onclose = (event) => {
      if (disposed) return;
      socketRef.current = null;
      disconnectRequestedRef.current = false;
      if (sawClosed) return;
      setPhase('error');
      setErrorText(prev => prev || ('终端连接已中断（' + (event.reason || ('code ' + event.code)) + '）。若工作区同步中断，服务端会保留恢复标记。'));
      term.write('\r\n\x1b[31m[连接已关闭，code ' + event.code + (event.reason ? ' · ' + event.reason.replace(/\x1b/g, '') : '') + ']\x1b[0m\r\n');
    };

    return () => {
      disposed = true; observer?.disconnect(); window.removeEventListener('resize', scheduleFit); window.cancelAnimationFrame(frame); window.clearTimeout(fitTimer);
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) { try { ws.close(1000, 'component_unmounted'); } catch { /* already closing */ } }
      socketRef.current = null;
      try { term.dispose(); } catch { /* already disposed */ }
      host.replaceChildren();
    };
  }, [session.id, attempt]);

  const requestDisconnect = () => {
    if (phase !== 'active' && phase !== 'connecting') return;
    setPhase('closing');
    disconnectRequestedRef.current = true;
    const ws = socketRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      // Keep the socket open: the server performs cleanup and answers with a closed receipt.
      try { ws.send(JSON.stringify({ type: 'disconnect' })); } catch { /* onclose settles the UI */ }
    } else if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
      disconnectRequestedRef.current = false; setPhase('closed');
    } // CONNECTING: ws.onopen delivers the disconnect frame as soon as the handshake completes.
  };
  const reconnect = () => { setAttempt(n => n + 1); };
  const closePanel = () => { if (phase === 'active' || phase === 'connecting') requestDisconnect(); else if (phase !== 'closing') onClose(); };
  const syncFailed = phase === 'closed' && !!closeInfo && !closeInfo.workspace_synced && (!!closeInfo.error || closeInfo.reason !== 'start_failed');
  const statusClass = phase === 'error' || syncFailed ? 'is-error' : phase === 'closed' ? 'is-closed' : phase === 'active' ? 'is-active' : 'is-waiting';

  return (
    <div className="terminal-overlay">
      <section className="terminal-panel" role="dialog" aria-modal="true" aria-labelledby="terminal-panel-title" aria-describedby="terminal-panel-desc">
        <header className="terminal-head">
          <div className="terminal-head-main">
            <span className="terminal-head-icon" aria-hidden="true"><TerminalIcon size={19} /></span>
            <div className="terminal-head-copy">
              <div className="terminal-title-row"><h2 id="terminal-panel-title">沙箱终端</h2><span className={'terminal-status ' + statusClass} role="status" aria-live="polite"><i aria-hidden="true" />{PHASE_LABEL[phase]}</span></div>
              <p id="terminal-panel-desc" className="terminal-sub">直连当前会话的独立沙箱 · 工具身份 <code>uid 1000</code> · 默认目录 <code>/data</code></p>
            </div>
          </div>
          <div className="terminal-head-actions">
            {(phase === 'active' || phase === 'connecting') ? <button type="button" className="terminal-btn" onClick={requestDisconnect}><Power size={14} /> 断开</button> : null}
            {(phase === 'closed' || phase === 'error') ? <button type="button" className="terminal-btn" onClick={reconnect}><RefreshCw size={14} /> 重新连接</button> : null}
            <button type="button" className="terminal-close" onClick={closePanel} disabled={phase === 'closing'} aria-label={phase === 'closed' || phase === 'error' ? '关闭终端面板' : '断开终端并同步工作区'} title={phase === 'closed' || phase === 'error' ? '关闭终端面板' : phase === 'closing' ? '正在等待工作区同步' : '断开终端并同步工作区'}><X size={18} /></button>
          </div>
        </header>
        <div className="terminal-context" aria-label="终端上下文">
          <span className="terminal-session"><b>会话</b> <code title={session.id}>{session.id}</code></span>
          <span>{session.title || '未命名会话'}</span>
          {readyInfo ? <span className="terminal-ready-meta"><code>{readyInfo.shell}</code> · <code>{readyInfo.cwd}</code> · <code>{readyInfo.user}</code></span> : null}
          {size ? <span className="terminal-size">{size.cols} × {size.rows}</span> : null}
        </div>
        {noticeText ? <div className="terminal-notice" role="status"><AlertCircle size={14} /> {noticeText}</div> : null}
        {errorText && phase !== 'closed' ? <div className="terminal-error" role="alert"><AlertCircle size={14} /> {errorText}</div> : null}
        <div className="terminal-stage">
          <div className="terminal-xterm" ref={hostRef} />
          {phase === 'connecting' ? <div className="terminal-waiting" aria-hidden="true"><span className="terminal-spinner" />正在准备会话沙箱与 Shell…</div> : null}
        </div>
        {phase === 'closed' && closeInfo ? (
          <div className={'terminal-result ' + (syncFailed ? 'is-error' : 'is-ok')} role="status">
            <div className="terminal-result-copy">
              <b>{REASON_LABEL[closeInfo.reason] || closeInfo.reason}</b>
              <span>{closeInfo.workspace_synced ? '工作区已同步回宿主持久存储，可以关闭面板继续对话。' : syncFailed ? ('工作区未能同步回宿主：' + (closeInfo.error?.message || '请查看服务端日志')) : '沙箱尚未进入工作区同步阶段。'}</span>
              {closeInfo.error && !syncFailed ? <span className="terminal-result-error">{closeInfo.error.message}</span> : null}
            </div>
            <div className="terminal-result-meta"><span>输入 {closeInfo.bytes_in} B</span><span>输出 {closeInfo.bytes_out} B</span>{closeInfo.exit_code != null ? <span>退出码 {closeInfo.exit_code}</span> : null}<span>{clockTime()}</span></div>
          </div>
        ) : null}
        {phase === 'error' && !errorText ? <div className="terminal-error" role="alert"><AlertCircle size={14} /> 终端连接已中断，请重新连接。</div> : null}
        <footer className="terminal-foot">
          <span><i className={'terminal-foot-dot ' + statusClass} aria-hidden="true" />{phase === 'active' ? '按键直接发送到沙箱 PTY；Ctrl+C 可中断前台命令' : phase === 'closing' ? '正在停止 Shell 并同步 /data，请稍候' : phase === 'closed' ? '终端租约已释放' : phase === 'error' ? '连接已中断，未完成的工作区可能由服务端恢复标记保护' : '正在恢复或创建沙箱，并注入 Environment 与 Runtime'}</span>
          <span className="terminal-foot-hint">独立 PTY · uid 1000 · 原始输入输出不写入对话历史</span>
        </footer>
      </section>
    </div>
  );
}
