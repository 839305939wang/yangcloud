import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, Info, RotateCcw } from 'lucide-react';
import { errorMessage } from '../../api';
import { AGENT_COLORS, AGENT_ICONS, Button, ConfirmModal, Modal, Pill } from '../../components';
import type { AgentVersion } from '../../types';
import { formatDateTime, timeAgo, tokens } from '../../util';

const TOOL_ORDER = ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebSearch', 'WebFetch'];
const EFFORT_LABEL: Record<string, string> = { low: '轻量', medium: '均衡', high: '深度', max: '极致' };
const RESTORE_JSON_FIELDS = ['skills', 'tools', 'mcp_servers', 'metadata', 'multiagent'];
const RESTORE_JSON_DEFAULTS: Record<string, any> = { skills: [], tools: [], mcp_servers: [], metadata: {}, multiagent: null };
const RESTORE_FIELDS = ['name', 'description', 'model', 'system_prompt', 'temperature', 'color', 'icon', 'skills', 'tools', 'mcp_servers', 'metadata', 'multiagent', 'effort', 'context_window'];
function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value as Record<string, unknown>).sort().map(k => JSON.stringify(k) + ':' + canonical((value as Record<string, unknown>)[k])).join(',') + '}';
  return JSON.stringify(value) ?? 'undefined';
}
function jsonText(value: unknown): string { return value === undefined || value === null ? '未设置' : JSON.stringify(value, null, 2); }
/** Mirrors restoreAgentVersion: own snapshot fields replace current values; optional JSON fields use their defaults. */
function restoredSnapshot(current: Snapshot, source: Snapshot): Snapshot {
  const out: Snapshot = { ...current };
  for (const key of RESTORE_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
    let value = source[key];
    if (RESTORE_JSON_FIELDS.includes(key)) { value = value ?? RESTORE_JSON_DEFAULTS[key]; if (key === 'multiagent' && value === null) { out[key] = null; continue; } }
    out[key] = value;
  }
  return out;
}

type Snapshot = Record<string, any>;
type Props = {
  open: boolean; versions: AgentVersion[]; currentVersion: number; initialSource: number | null;
  dirty: boolean; archived: boolean;
  modelLabel: (key: string) => string; modelBlockReason: (key: string) => string; skillLabel: (id: string) => string;
  onClose: () => void; onRestore: (sourceVersion: number, expectedVersion: number) => Promise<void>;
};

function enabledTools(snap: Snapshot): string[] {
  const raw = Array.isArray(snap.tools) ? snap.tools : [];
  const toolset = raw.find((x: any) => x && Array.isArray(x.enabled_tools));
  const names: string[] = Array.isArray(toolset?.enabled_tools) ? toolset.enabled_tools.map(String) : (raw.length === 0 ? [...TOOL_ORDER] : []);
  return TOOL_ORDER.filter(t => names.includes(t));
}
function skillIds(snap: Snapshot): string[] {
  const raw = Array.isArray(snap.skills) ? snap.skills : [];
  return raw.map((s: any) => typeof s === 'string' ? s : (s?.id || s?.skill_id || s?.name || '')).filter(Boolean).map(String);
}
function labelFor(list: { key: string; label: string }[], key: unknown): string { return list.find(x => x.key === key)?.label || String(key || '默认'); }

export function VersionRestoreModal({ open, versions, currentVersion, initialSource, dirty, archived, modelLabel, modelBlockReason, skillLabel, onClose, onRestore }: Props) {
  const history = useMemo(() => versions.filter(v => v.agent && Number.isInteger(v.version)).slice().sort((a, b) => b.version - a.version), [versions]);
  const current = history.find(v => v.version === currentVersion) || null;
  const [sourceVersion, setSourceVersion] = useState<number | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    const wanted = initialSource != null ? history.find(v => v.version === initialSource) : history.find(v => v.version !== currentVersion);
    setSourceVersion(wanted ? wanted.version : null); setConfirmOpen(false); setError(''); setRestoring(false);
  }, [open, initialSource, currentVersion, versions]);
  const source = history.find(v => v.version === sourceVersion) || null;
  const nextVersion = currentVersion + 1;
  const modelProblem = source?.agent ? modelBlockReason(String(source.agent.model || '')) : '';
  const blocked = archived ? '此智能体已归档，不能恢复历史版本。' : dirty ? '你有未保存的修改。请先保存或放弃这些修改，再恢复历史版本。' : !current ? '当前版本快照尚未加载，暂时无法比较。' : !source ? '请选择一个历史版本进行预览。' : modelProblem;
  const changes = useMemo(() => {
    if (!current || !source) return [];
    const a = current.agent as Snapshot; const b = restoredSnapshot(a, source.agent as Snapshot);
    const fields: { key: string; label: string; comparable: (s: Snapshot) => string; text: (s: Snapshot) => string; render?: (s: Snapshot) => ReactNode; long?: boolean }[] = [
      { key: 'name', label: '名称', comparable: s => canonical(s.name ?? ''), text: s => String(s.name || '未命名') },
      { key: 'description', label: '一句话简介', comparable: s => canonical(s.description ?? ''), text: s => String(s.description || '未填写') },
      { key: 'model', label: '对话模型', comparable: s => canonical(s.model ?? ''), text: s => String(s.model || '未设置'), render: s => { const key = String(s.model || '未设置'); return <><b>{modelLabel(key)}</b><code>{key}</code></>; } },
      { key: 'effort', label: '推理强度', comparable: s => canonical(s.effort ?? null), text: s => EFFORT_LABEL[String(s.effort || '')] || '模型默认' },
      { key: 'context_window', label: '上下文窗口', comparable: s => canonical(s.context_window ?? null), text: s => s.context_window ? tokens(Number(s.context_window)) : '模型默认' },
      { key: 'appearance', label: '图标与主题色', comparable: s => canonical([s.icon ?? 'code', s.color ?? 'emerald']), text: s => labelFor(AGENT_ICONS, s.icon) + ' · ' + labelFor(AGENT_COLORS, s.color) },
      { key: 'system_prompt', label: '系统提示词', comparable: s => canonical(s.system_prompt ?? ''), text: s => String(s.system_prompt || '（空）'), long: true },
      { key: 'skills', label: '绑定技能', comparable: s => canonical(s.skills ?? []), text: s => { const ids = skillIds(s); return ids.length ? ids.map(id => skillLabel(id)).join('、') : '未绑定技能'; } },
      { key: 'tools', label: '启用工具', comparable: s => canonical(s.tools ?? []), text: s => enabledTools(s).join('、') || '未启用工具' },
      { key: 'temperature', label: '采样温度', comparable: s => canonical(s.temperature ?? null), text: s => s.temperature == null ? '未设置' : String(s.temperature) },
      { key: 'mcp_servers', label: 'MCP 服务器', comparable: s => canonical(s.mcp_servers ?? []), text: s => jsonText(s.mcp_servers), long: true },
      { key: 'metadata', label: '扩展元数据', comparable: s => canonical(s.metadata ?? {}), text: s => jsonText(s.metadata), long: true },
      { key: 'multiagent', label: '多智能体配置', comparable: s => canonical(s.multiagent ?? null), text: s => jsonText(s.multiagent), long: true },
    ];
    return fields.filter(f => f.comparable(a) !== f.comparable(b)).map(f => ({ key: f.key, label: f.label, long: !!f.long, chars: f.key === 'system_prompt', current: f.render ? f.render(a) : f.text(a), source: f.render ? f.render(b) : f.text(b), currentText: f.text(a) + ' 字符', sourceText: f.text(b) + ' 字符' }));
  }, [current, source, modelLabel, skillLabel]);
  const canRestore = !blocked && changes.length > 0 && !restoring;
  async function confirmRestore() {
    if (!source || !canRestore) return; setRestoring(true); setError('');
    try { await onRestore(source.version, currentVersion); setConfirmOpen(false); onClose(); }
    catch (e) { setConfirmOpen(false); setError(errorMessage(e)); }
    finally { setRestoring(false); }
  }
  return (
    <>
      <Modal open={open} onClose={() => { if (!restoring) onClose(); }} title="恢复历史版本" subtitle="先比较历史快照与当前配置，再把所选配置另存为新版本。" size="lg" className="modal-agent-restore" footer={<><Button onClick={onClose} disabled={restoring}>取消</Button><Button variant="primary" disabled={!canRestore} onClick={() => setConfirmOpen(true)}><RotateCcw size={15} aria-hidden="true" />{source ? '恢复 v' + source.version + ' 为新版本' : '恢复为新版本'}</Button></>}>
        {!current ? <div className="notice notice-warning"><AlertTriangle size={16} /><span>当前版本快照尚未加载，请关闭后重试。</span></div> : (
          <div className="restore-body">
            <div className="restore-picker">
              <div className="restore-picker-head"><span className="mini-label">选择要比较的历史版本</span><span className="restore-current-note">当前生效 v{currentVersion}</span></div>
              <div className="restore-versions" role="group" aria-label="历史版本列表">
                {history.map(v => { const active = v.version === sourceVersion; const isCurrent = v.version === currentVersion; return (
                  <button type="button" key={v.id || v.version} className={'restore-version' + (active ? ' selected' : '') + (isCurrent ? ' current' : '')} aria-pressed={active} disabled={isCurrent} onClick={() => { setSourceVersion(v.version); setError(''); }} title={formatDateTime(v.created_at) + ' 保存'}>
                    <b>v{v.version}</b><span>{isCurrent ? '当前' : timeAgo(v.created_at)}</span>{active ? <CheckCircle2 size={13} aria-hidden="true" /> : null}
                  </button>
                ); })}
              </div>
            </div>
            {source ? (
              <>
                <div className="restore-compare-head">
                  <div className="restore-side restore-source"><span className="restore-kicker">恢复来源</span><b>v{source.version} 历史快照</b><span>{formatDateTime(source.created_at)} 保存</span></div>
                  <ArrowRight size={18} className="restore-arrow" aria-hidden="true" />
                  <div className="restore-side restore-target"><span className="restore-kicker">保存为</span><b>v{nextVersion} 新版本</b><span>当前 v{currentVersion} 保持不变，历史快照不会被改写</span></div>
                </div>
                {blocked ? <div className="notice notice-warning restore-notice" role="status"><AlertTriangle size={16} /><span>{blocked}</span></div> : null}
                {error ? <div className="notice notice-error restore-notice" role="alert"><AlertTriangle size={16} /><span>{error}</span></div> : null}
                <div className="restore-diff-summary"><b>配置差异</b><Pill tone={changes.length ? 'amber' : 'green'}>{changes.length ? changes.length + ' 项不同' : '完全一致'}</Pill></div>
                {changes.length === 0 ? <div className="restore-same"><Info size={16} /><span>所选 v{source.version} 的各项可编辑配置与当前 v{currentVersion} 完全相同，无需恢复。</span></div> : (
                  <>
                    <div className="restore-legend"><span>当前 v{currentVersion}</span><span>恢复后 · 来自 v{source.version}</span></div>
                    <ul className="restore-diff-list">
                      {changes.map(c => (
                        <li key={c.key} className={'restore-diff-item' + (c.long ? ' long' : '')}>
                          <div className="restore-diff-label"><b>{c.label}</b><Pill tone="amber">将变更</Pill></div>
                          <div className="restore-diff-values">
                            <div className="restore-value restore-value-current"><span className="restore-value-tag">当前 v{currentVersion}</span><div className={c.long ? 'restore-value-text' : 'restore-value-plain'}>{c.long ? <pre tabIndex={0} role="group" aria-label={'当前版本 · ' + c.label + (c.chars ? '全文' : '配置')}>{c.current}</pre> : c.current}</div></div>
                            <ArrowRight size={15} className="restore-value-arrow" aria-hidden="true" />
                            <div className="restore-value restore-value-source"><span className="restore-value-tag">恢复为 v{source.version}</span><div className={c.long ? 'restore-value-text' : 'restore-value-plain'}>{c.long ? <pre tabIndex={0} role="group" aria-label={'历史版本 · ' + c.label + (c.chars ? '全文' : '配置')}>{c.source}</pre> : c.source}</div></div>
                          </div>
                          {c.chars ? <div className="restore-char-count">当前 {c.currentText} → 恢复后 {c.sourceText}</div> : null}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                <div className="restore-scope-note"><Info size={15} aria-hidden="true" /><span>只恢复上列 Agent 配置。恢复后会生成 v{nextVersion}，并用于之后的新会话与新 turn；已有会话仍使用创建时固定的版本快照，历史版本记录保持不变。</span></div>
              </>
            ) : <div className="restore-same"><Info size={16} /><span>请选择一个历史版本。</span></div>}
          </div>
        )}
      </Modal>
      <ConfirmModal open={confirmOpen} onClose={() => { if (!restoring) setConfirmOpen(false); }} onConfirm={confirmRestore} loading={restoring} title={'恢复 v' + (source?.version ?? '') + ' 并保存为 v' + nextVersion + '？'} confirmLabel={'确认恢复为 v' + nextVersion} description={<>
        <div className="restore-confirm-copy">
          <p>将用 v{source?.version} 的快照配置生成全新的 v{nextVersion}，并替换当前生效的配置。</p>
          <p>历史版本 v1–v{currentVersion} 全部保留，已有会话使用的版本快照不会被改写。恢复后如需回退，可再次选择当前 v{currentVersion} 恢复。</p>
        </div>
      </>} />
    </>
  );
}
