import { Link } from 'react-router-dom';
import { AlertCircle, Archive, ArrowLeft, ChevronDown, Download, Pencil, Pin, RotateCcw, Terminal } from 'lucide-react';
import type { Session } from '../../types';
import { AgentGlyph, Button, CopyButton, StatusBadge } from '../../components';
import { shortId, timeAgo } from '../../util';
import { sessionPinCopy } from './sessionPin';

type Props = { session: Session; connection: string; onCopyTranscript: () => void; onOpenExport: () => void; onOpenRename: () => void; onOpenArchive: () => void; onRestore: () => void; restoring: boolean; terminalAvailable: boolean; terminalHint: string; onOpenTerminal: () => void; onOpenModel: () => void; modelEditable: boolean; modelHint: string; onTogglePin: () => void; pinning: boolean; pinError: string };

export default function SessionHeader({ session, connection, onCopyTranscript, onOpenExport, onOpenRename, onOpenArchive, onRestore, restoring, terminalAvailable, terminalHint, onOpenTerminal, onOpenModel, modelEditable, modelHint, onTogglePin, pinning, pinError, backTo = '/sessions', backLabel = '全部会话' }: Props & { backTo?: string; backLabel?: string }) {
  const status = session.status;
  const archived = !!session.archived_at;
  const pin = sessionPinCopy(session.pinned_at);
  const modelName = session._ui?.model_name || session.agent?.model?.id || '';
  const liveLabel = connection === 'live' ? '实时连接' : connection === 'reconnecting' ? '正在重连…' : connection === 'connecting' ? '正在连接…' : '未连接';
  return (<>
      <div className="session-topline">
        <Link className="back-link" to={backTo} title={backLabel === '全部会话' ? undefined : '返回刚才的会话筛选结果'}><ArrowLeft size={15} /> {backLabel}</Link>
        <div className="session-actions">
          <Button className="session-pin-button" variant={pin.pinned ? 'green' : 'outline'} size="sm" onClick={onTogglePin} loading={pinning} aria-pressed={pin.pinned} aria-label={pin.actionLabel} aria-busy={pinning || undefined} title={pin.title}><Pin size={14} fill={pin.pinned ? 'currentColor' : 'none'} aria-hidden="true" />{pin.buttonLabel}</Button>
          <Button variant="ghost" size="sm" onClick={onCopyTranscript}>复制对话</Button>
          <Button variant="outline" size="sm" onClick={onOpenExport}><Download size={14} /> 导出记录</Button>
          <Button variant="outline" size="sm" onClick={onOpenRename} disabled={archived}><Pencil size={14} /> 重命名</Button>
          <Button variant="outline" size="sm" onClick={onOpenTerminal} disabled={!terminalAvailable} title={terminalHint} aria-label="打开沙箱终端"><Terminal size={14} /> 沙箱终端</Button>
          {archived ? <Button variant="primary" size="sm" loading={restoring} onClick={onRestore}><RotateCcw size={14} /> 恢复会话</Button> : <Button variant="outline" size="sm" onClick={onOpenArchive} disabled={status !== 'idle'}><Archive size={14} /> 归档</Button>}
        </div>
      </div>

      <header className="session-head card">
        <AgentGlyph icon={session._ui?.icon || session.agent?.icon} color={session._ui?.color || session.agent?.color} size="md" />
        <div className="session-head-copy">
          <div className="session-title-row">
            <h1>{session.title || '未命名会话'}</h1>
            {pin.pinned ? <span className="pill pill-pin"><Pin size={11} aria-hidden="true" />已置顶</span> : null}
            {archived ? <span className="pill pill-slate">已归档</span> : <StatusBadge status={status} />}
          </div>
          <div className="session-meta">
            <Link to={'/agents/' + (session.agent?.id || '')} className="text-link">{session.agent?.name || session._ui?.agent_name || '智能体'}</Link>
            <span className="meta-sep">/</span>
            <button type="button" className="model-switch-button" onClick={onOpenModel} disabled={!modelEditable} title={modelEditable ? '切换本会话模型，不修改 Agent' : modelHint} aria-label={'切换本会话模型，当前 ' + modelName}><span className="model-text">{modelName}</span>{session.model_source === 'session' ? <span className="model-switch-tag">本会话</span> : null}<ChevronDown size={13} aria-hidden="true" /></button>
            <span className="meta-sep">/</span>
            <span>{shortId(session.id)}</span>
            <CopyButton text={session.id} ariaLabel="复制会话 ID" />
          </div>
        </div>
        <div className="session-head-side">
          <div className={'live-state live-' + connection}><span className="live-dot" />{liveLabel}</div>
          <div className="session-updated">{session.updated_at ? timeAgo(session.updated_at) + '更新' : ''}</div>
        </div>
      </header>
      {pinError ? <div className="session-pin-error" role="alert"><AlertCircle size={15} aria-hidden="true" /><span>{pinError}</span></div> : null}
  </>);
}
