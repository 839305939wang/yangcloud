import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, CalendarClock, ChevronRight, Pencil, Play, Plus, RadioTower, RefreshCw, Trash2 } from 'lucide-react';
import { consoleApi, errorMessage } from '../api';
import { useApp } from '../store';
import type { Deployment, DeploymentRun, DeploymentSchedule, PageResponse } from '../types';
import { Button, ConfirmModal, EmptyState, Field, Modal, PageHeader, Pagination, Pill, Select, Switch, cx, usePagedQuery } from '../components';
import { formatDateTime, timeAgo } from '../util';
import { useUnsavedChanges } from '../unsaved';
import { DEPLOYMENT_TIME_RE, DEPLOYMENT_WEEKDAYS, deploymentScheduleLabel, deploymentTimeZones, nextDeploymentRunLabel } from '../features/deployments/deploymentSchedule';

type ScheduleKind = DeploymentSchedule['type'];
type DepForm = { name: string; description: string; agent_id: string; environment_id: string; prompt: string; schedule_type: ScheduleKind; interval: string; time: string; days: number[]; timezone: string; enabled: boolean };
type DeploymentPage = PageResponse<Deployment> & { runs: DeploymentRun[] };

function localTimeZone(): string { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } }
function scheduleOf(d: Deployment): DeploymentSchedule { return d.schedule || (d.interval_minutes ? { type: 'interval', interval_minutes: d.interval_minutes } : { type: 'manual' }); }
function blankForm(): DepForm { return { name: '', description: '', agent_id: '', environment_id: '', prompt: '', schedule_type: 'manual', interval: '', time: '08:30', days: [], timezone: localTimeZone(), enabled: true }; }

export default function DeploymentsPage() {
  const { boot, refreshBoot, toast } = useApp();
  const navigate = useNavigate();
  const paged = usePagedQuery<Deployment, DeploymentPage>((page, size, signal) => consoleApi<DeploymentPage>('/deployments?page=' + page + '&page_size=' + size, { signal }), [], 12);
  const deployments = paged.data;
  const runs = paged.response?.runs || [];
  const loading = paged.loading && !paged.response;
  const error = paged.error;
  const reloadRef = useRef(paged.reload); reloadRef.current = paged.reload;
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Deployment | null>(null);
  const [form, setForm] = useState<DepForm>(blankForm);
  const [baseline, setBaseline] = useState(() => JSON.stringify(form));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Deployment | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [runningId, setRunningId] = useState('');
  const timeZoneOptions = useMemo(() => { const local = localTimeZone(); return deploymentTimeZones(form.timezone).map(zone => ({ value: zone, label: zone, description: zone === local ? '本机时区' : undefined, text: zone })); }, [form.timezone]);
  const dirty = formOpen && JSON.stringify(form) !== baseline;
  const releaseUnsaved = useUnsavedChanges(dirty, {
    title: '放弃未保存的部署修改？',
    description: '调度方式、运行时间、任务提示词、智能体或环境还有尚未保存的修改。关闭后本次修改会丢失，已有部署和会话不受影响。',
    confirmLabel: '放弃修改并离开',
  });

  useEffect(() => { const t = window.setInterval(() => { if (document.visibilityState === 'visible') reloadRef.current(); }, 15000); return () => window.clearInterval(t); }, []);
  if (!boot) return null;

  const agents = boot.agents.filter(a => !a.archived_at);
  const environments = boot.environments.filter(e => !e.archived_at);

  function openCreate() {
    const ag = agents[0]; const env = environments.find(e => e.is_default) || environments[0];
    const next: DepForm = { ...blankForm(), agent_id: ag?.id || '', environment_id: env?.id || '' }; setEditing(null); setForm(next); setBaseline(JSON.stringify(next)); setFormError(''); setFormOpen(true);
  }
  function openEdit(d: Deployment) {
    const schedule = scheduleOf(d);
    const next: DepForm = {
      name: d.name, description: d.description || '', agent_id: d.agent_id, environment_id: d.environment_id || '', prompt: d.prompt || '',
      schedule_type: schedule.type, interval: schedule.type === 'interval' ? String(schedule.interval_minutes) : '',
      time: schedule.type === 'daily' || schedule.type === 'weekly' ? schedule.time : '08:30',
      days: schedule.type === 'weekly' ? [...schedule.days] : [],
      timezone: schedule.type === 'daily' || schedule.type === 'weekly' ? schedule.time_zone : localTimeZone(), enabled: d.enabled,
    };
    setEditing(d); setForm(next); setBaseline(JSON.stringify(next)); setFormError(''); setFormOpen(true);
  }

  async function save() {
    if (!form.name.trim()) { setFormError('请填写部署名称。'); return; }
    if (!form.agent_id) { setFormError('请选择一个智能体。'); return; }
    if (!form.environment_id) { setFormError('请选择一个环境。'); return; }
    if (!form.prompt.trim()) { setFormError('请写下每次运行要交给智能体的任务内容。'); return; }
    let schedule: DeploymentSchedule;
    if (form.schedule_type === 'manual') schedule = { type: 'manual' };
    else if (form.schedule_type === 'interval') {
      const raw = form.interval.trim(); const interval = Number(raw);
      if (!raw || !Number.isInteger(interval) || interval < 1 || interval > 10080) { setFormError('固定间隔必须是 1–10080 之间的整数（分钟）。'); return; }
      schedule = { type: 'interval', interval_minutes: interval };
    } else {
      const rawTime = form.time.trim(); const time = rawTime.length === 4 ? '0' + rawTime : rawTime;
      if (!DEPLOYMENT_TIME_RE.test(time)) { setFormError('运行时间必须是 24 小时制 HH:MM，例如 08:30。'); return; }
      const time_zone = form.timezone.trim(); if (!time_zone) { setFormError('请选择一个时区。'); return; }
      if (form.schedule_type === 'daily') schedule = { type: 'daily', time, time_zone };
      else {
        if (form.days.length === 0) { setFormError('每周调度至少要选择一天。'); return; }
        schedule = { type: 'weekly', days: [...form.days].sort((a, b) => a - b), time, time_zone };
      }
    }
    setSaving(true); setFormError('');
    try {
      const body = { name: form.name.trim(), description: form.description.trim(), agent_id: form.agent_id, environment_id: form.environment_id, prompt: form.prompt, schedule, enabled: form.enabled };
      if (editing) await consoleApi('/deployments/' + editing.id, { method: 'POST', body }); else await consoleApi('/deployments', { method: 'POST', body });
      paged.reload(); toast(editing ? '部署已更新' : '部署已创建'); releaseUnsaved(); setFormOpen(false);
    } catch (e) { setFormError(errorMessage(e)); }
    finally { setSaving(false); }
  }
  async function toggle(d: Deployment) { try { await consoleApi('/deployments/' + d.id, { method: 'POST', body: { enabled: !d.enabled } }); paged.reload(); toast(!d.enabled ? '定时调度已开启' : '定时调度已暂停'); } catch (e) { toast(errorMessage(e), 'error'); } }
  async function runNow(d: Deployment) {
    setRunningId(d.id);
    try { const res = await consoleApi<{ session_id: string }>('/deployments/' + d.id + '/run', { method: 'POST' }); toast('已开始运行，正在打开新会话…'); await refreshBoot(); navigate('/sessions/' + res.session_id); }
    catch (e) { toast(errorMessage(e), 'error'); paged.reload(); }
    finally { setRunningId(''); }
  }
  async function remove() { if (!deleteTarget) return; setDeleting(true); try { await consoleApi('/deployments/' + deleteTarget.id, { method: 'DELETE' }); paged.reload(); toast('部署已删除'); setDeleteTarget(null); } catch (e) { toast(errorMessage(e), 'error'); } finally { setDeleting(false); } }
  function toggleDay(day: number) { setForm(f => ({ ...f, days: f.days.includes(day) ? f.days.filter(d => d !== day) : [...f.days, day].sort((a, b) => a - b) })); }
  const runsFor = (id: string) => runs.filter(r => r.deployment_id === id).slice(0, 3);

  return (
    <div className="page">
      <PageHeader eyebrow="AUTOMATION" title="部署" description="把一条任务交给智能体，让它按计划自动开始新的会话。每次运行都会创建独立 Session，保留完整的执行记录。"
        actions={<><button type="button" className="btn btn-ghost btn-md" onClick={paged.reload}><RefreshCw size={15} /> 刷新</button><Button variant="primary" onClick={openCreate} disabled={agents.length === 0 || environments.length === 0}><Plus size={16} /> 新建部署</Button></>} />
      <div className="notice notice-info"><CalendarClock size={16} /><span>定时调度由 YangCloud 服务进程每 20 秒检查一次，仅在服务运行时生效。支持仅手动、固定间隔（1–10080 分钟）、每天或每周的本地时间；每天/每周按所选 IANA 时区计算，下次运行会显示对应时区。不提供任意 cron、多个时间点、错过补跑或跨实例高可用。</span></div>
      {error ? <div className="notice notice-error"><AlertCircle size={16} /><span>{error}</span><Button variant="ghost" size="sm" onClick={paged.reload}>重试</Button></div> : null}
      {loading ? <div className="card panel"><div className="loading-block"><span className="spinner" /> 正在读取部署…</div></div> : deployments.length === 0 ? <div className="card panel"><EmptyState icon={<RadioTower size={28} />} title="还没有部署" description="创建一个部署，让智能体按固定间隔、每天或每周自动运行任务——例如每天早上整理资讯，或每周一检查一次状态。" action={<Button variant="primary" onClick={openCreate} disabled={agents.length === 0 || environments.length === 0}><Plus size={16} /> 新建部署</Button>} /></div> : (
        <div className="deployment-list">
          {deployments.map(d => {
            const dsRuns = runsFor(d.id); const schedule = scheduleOf(d); const automatic = schedule.type !== 'manual'; const nextLabel = nextDeploymentRunLabel(schedule, d.enabled, d.next_run_at);
            return <article key={d.id} className={cx('deployment-card card', !d.enabled && automatic && 'is-paused')}>
              <div className="deployment-head">
                <div className="deployment-title-wrap"><span className="deployment-icon"><RadioTower size={19} /></span><div><div className="deployment-title"><h2>{d.name}</h2>{automatic ? <><Pill tone={d.enabled ? 'green' : 'slate'}>{d.enabled ? '已启用' : '已暂停'}</Pill><Pill tone="blue">{deploymentScheduleLabel(schedule)}</Pill></> : <Pill tone="blue">仅手动运行</Pill>}</div><p className="deployment-desc">{d.description || '没有填写说明。'}</p></div></div>
                <div className="deployment-head-actions"><Button variant="primary" size="sm" loading={runningId === d.id} onClick={() => void runNow(d)}><Play size={14} fill="currentColor" /> 立即运行</Button><button className="icon-btn" aria-label="编辑部署" onClick={() => openEdit(d)}><Pencil size={15} /></button><button className="icon-btn danger" aria-label="删除部署" onClick={() => setDeleteTarget(d)}><Trash2 size={15} /></button></div>
              </div>
              <div className="deployment-body">
                <div className="deployment-prompt"><span>任务提示词</span><pre>{d.prompt}</pre></div>
                <div className="deployment-meta side">
                  <div className="deployment-field"><span>执行智能体</span><b>{d.agent_name || d.agent_id}</b></div>
                  <div className="deployment-field"><span>环境</span><b>{boot.environments.find(e => e.id === d.environment_id)?.name || d.environment_id || '默认'}</b></div>
                  <div className="deployment-field"><span>上次运行</span><b>{d.last_run_at ? timeAgo(d.last_run_at) : '从未运行'}</b></div>
                  <div className="deployment-field"><span>下次运行</span><b className="deployment-next-run" title={nextLabel}>{nextLabel}</b></div>
                </div>
              </div>
              <div className="deployment-foot">
                <div className="deployment-switch"><Switch checked={automatic ? d.enabled : true} disabled={!automatic} onChange={() => void toggle(d)} label={automatic ? '启用或暂停自动调度 ' + d.name : '仅手动运行，无自动调度开关 ' + d.name} /><span>{!automatic ? '仅手动运行，不自动触发' : d.enabled ? '定时调度已开启' : '自动调度已暂停，仍可立即运行'}</span></div>
                <div className="deployment-runs">{dsRuns.length === 0 ? <span className="muted">还没有运行记录</span> : dsRuns.map(r => <button key={r.id} type="button" className="run-chip" onClick={() => r.session_id ? navigate('/sessions/' + r.session_id) : undefined}>{r.session_id ? '查看运行' : '运行失败'} · {timeAgo(r.created_at)} <ChevronRight size={13} /></button>)}</div>
              </div>
            </article>;
          })}
          <Pagination pagination={paged.pagination} onPageChange={paged.setPage} onPageSizeChange={paged.setPageSize} label="部署列表分页" />
        </div>
      )}

      <Modal open={formOpen} onClose={() => setFormOpen(false)} closeGuard={dirty ? { title: '放弃未保存的部署修改？', description: '调度方式、运行时间、任务提示词、智能体或环境还有尚未保存的修改。关闭后本次修改会丢失，不会影响已有部署和会话。', confirmLabel: '放弃修改并关闭' } : undefined} title={editing ? '编辑部署' : '新建部署'} subtitle="每次触发都会用这里的提示词创建一个新的会话；不会复用上一次的上下文。" size="xl"
        footer={requestClose => <><Button variant="ghost" onClick={requestClose}>取消</Button><Button variant="primary" loading={saving} onClick={() => void save()}>{editing ? '保存更改' : '创建部署'}</Button></>}>
        <div className="form-grid">
          <div className="grid-2"><Field label="部署名称" required><input className="input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="例如：每日 AI 资讯简报" maxLength={200} /></Field><Field label="说明"><input className="input" value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} placeholder="这个自动任务用来做什么？" /></Field></div>
          <div className="grid-2"><Field label="执行智能体" required><Select label="执行智能体" value={form.agent_id} onChange={v => setForm(f => ({ ...f, agent_id: v }))} options={agents.map(a => ({ value: a.id, label: a.name, description: a._ui?.model_name || undefined, text: a.name + ' ' + a.description }))} /></Field><Field label="环境" required><Select label="部署执行环境" value={form.environment_id} onChange={v => setForm(f => ({ ...f, environment_id: v }))} options={environments.map(e => ({ value: e.id, label: e.name, description: e.cpu + ' CPU · ' + e.memory_mb + ' MB · ' + e.timeout_s + 's', text: e.name + ' ' + e.description }))} /></Field></div>
          <Field label="任务提示词" required hint="每次触发时作为用户消息发送给智能体。请写成自包含的指令。"><textarea className="textarea deployment-prompt-input" rows={6} value={form.prompt} onChange={e => setForm(f => ({ ...f, prompt: e.target.value }))} placeholder="请检查最新资讯，整理成 5 条要点…" spellCheck={false} /></Field>
          <div className="grid-2"><Field label="调度方式" required hint={form.schedule_type === 'manual' ? '只在你点击「立即运行」时执行。' : form.schedule_type === 'interval' ? '按固定的分钟间隔循环；下次时间从本次触发时刻重新计算。' : form.schedule_type === 'daily' ? '每天在所选时区的这个本地时间运行。' : '只在选中的星期，于所选时区的这个本地时间运行。'}><Select label="调度方式" value={form.schedule_type} onChange={v => setForm(f => ({ ...f, schedule_type: v as ScheduleKind }))} options={[{ value: 'manual', label: '仅手动运行', description: '不自动触发', text: '仅手动运行 不自动触发' }, { value: 'interval', label: '固定间隔', description: '每 N 分钟', text: '固定间隔 每 N 分钟' }, { value: 'daily', label: '每天定时', description: '每天同一本地时间', text: '每天定时 每天同一本地时间' }, { value: 'weekly', label: '每周定时', description: '选择星期与本地时间', text: '每周定时 选择星期与本地时间' }]} /></Field><div className="field"><label className="field-label">自动调度状态</label><div className={cx('switch-line compact', form.schedule_type === 'manual' && 'is-manual')}><Switch checked={form.schedule_type === 'manual' ? true : form.enabled} disabled={form.schedule_type === 'manual'} onChange={v => setForm(f => ({ ...f, enabled: v }))} label="启用自动调度" /><div><b>{form.schedule_type === 'manual' ? '仅手动运行' : form.enabled ? '启用自动调度' : '暂停自动调度'}</b><small>{form.schedule_type === 'manual' ? '仅手动时不需要计划开关，仍可立即运行。' : form.enabled ? '到点自动创建新会话；关闭后只能手动运行。' : '当前不会到点触发，仍可在列表中立即运行。'}</small></div></div></div></div>
          {form.schedule_type === 'interval' ? <Field label="运行间隔（分钟）" required hint="1–10080 之间的整数，例如 60 表示每 60 分钟。"><input className="input" type="number" inputMode="numeric" min={1} max={10080} step={1} value={form.interval} onChange={e => setForm(f => ({ ...f, interval: e.target.value }))} placeholder="例如 60" /></Field> : null}
          {form.schedule_type === 'daily' || form.schedule_type === 'weekly' ? <div className="grid-2"><Field label="运行时间（24 小时制）" required hint="例如 08:30；按右侧所选时区的本地时间运行。"><input className="input schedule-time-input" value={form.time} onChange={e => setForm(f => ({ ...f, time: e.target.value }))} placeholder="08:30" maxLength={5} inputMode="numeric" autoComplete="off" spellCheck={false} /></Field><Field label="时区" required hint="夏令时变化遵循该时区的规则；不存在的本地时刻会顺延到下一次有效日期。"><Select label="调度时区" value={form.timezone} onChange={v => setForm(f => ({ ...f, timezone: v }))} options={timeZoneOptions} searchable menuMinWidth={300} /></Field></div> : null}
          {form.schedule_type === 'weekly' ? <Field label="每周运行日" required hint="至少选择一天；可多选，按所选日期的本地时间运行（1 为周一，7 为周日）。"><div className="schedule-days" role="group" aria-label="每周运行日">{DEPLOYMENT_WEEKDAYS.map(day => { const on = form.days.includes(day.value); return <button key={day.value} type="button" className="schedule-day" aria-pressed={on} onClick={() => toggleDay(day.value)}>{day.label}</button>; })}</div></Field> : null}
          {formError ? <div className="form-error" role="alert"><AlertCircle size={15} /> {formError}</div> : null}
        </div>
      </Modal>
      <ConfirmModal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} onConfirm={() => void remove()} title="删除这个部署？" description={<span>将永久删除部署 <b>{deleteTarget?.name}</b>。已经产生的历史会话和运行记录会保留，但之后不会再自动触发。</span>} confirmLabel="删除部署" danger loading={deleting} />
    </div>
  );
}
