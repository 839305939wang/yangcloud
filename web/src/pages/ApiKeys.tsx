import { useRef, useState } from 'react';
import { AlertCircle, Check, Copy, KeyRound, Plus, ShieldCheck, Terminal, Trash2 } from 'lucide-react';
import { consoleApi, errorMessage } from '../api';
import { useApp } from '../store';
import type { ApiKeyRow, PageResponse } from '../types';
import { useUnsavedChanges } from '../unsaved';
import { Button, CodeBlock, ConfirmModal, CopyButton, EmptyState, Field, LoadingBlock, Modal, PageHeader, Pagination, Pill, usePagedQuery } from '../components';
import { copyText, formatDateTime, timeAgo } from '../util';

const CURL_SAMPLE = [
  'curl -sS "http://127.0.0.1:4310/api/v1/cloud/sessions?limit=5" \\',
  '  -H "Authorization: Bearer $YANGCLOUD_API_KEY" \\',
  '  -H "Accept: application/json"',
].join('\n');

export default function ApiKeysPage() {
  const { toast } = useApp();
  const paged = usePagedQuery<ApiKeyRow>((page, size, signal) => consoleApi<PageResponse<ApiKeyRow>>('/api-keys?page=' + page + '&page_size=' + size, { signal }), [], 10);
  const keys = paged.data;
  const loading = paged.loading && !paged.response;
  const error = paged.error;
  const total = paged.response?.pagination.total ?? 0;
  const [name, setName] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [newToken, setNewToken] = useState('');
  const [createdName, setCreatedName] = useState('');
  const [copiedToken, setCopiedToken] = useState(false);
  const [closeTokenOpen, setCloseTokenOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ApiKeyRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const createTriggerRef = useRef<HTMLButtonElement>(null);
  const createDirty = createOpen && name.length > 0;
  const releaseCreate = useUnsavedChanges(createDirty, { title: '放弃新建 API Key？', description: '已填写的密钥名称还没有用于创建 API Key。离开后不会创建任何密钥。', confirmLabel: '放弃并离开' });
  const releaseToken = useUnsavedChanges(!!newToken, { title: '离开并放弃尚未保存的 API Key？', description: '完整 API Key 只会显示这一次。离开后即使再次进入也无法找回；请确认已复制并保存到安全位置。', confirmLabel: '我未保存，仍要离开' });

  function openCreate() { setName(''); setCreateError(''); setCreateOpen(true); }
  async function create(): Promise<void> {
    if (!name.trim()) { setCreateError('请给这个 API Key 起个名字，例如「本地脚本」或「自动化集成」。'); return; }
    setCreating(true); setCreateError('');
    try { const res = await consoleApi<{ data: ApiKeyRow; token: string }>('/api-keys', { method: 'POST', body: { name: name.trim() } }); releaseCreate(); setCreateOpen(false); setCloseTokenOpen(false); setNewToken(res.token); setCreatedName(res.data.name); setCopiedToken(false); toast('API Key 已创建，请立即保存'); paged.reload(); }
    catch (e) { setCreateError(errorMessage(e)); } finally { setCreating(false); }
  }
  function requestCloseToken(): void { if (newToken) setCloseTokenOpen(true); }
  function closeToken(): void { releaseToken(); setCloseTokenOpen(false); setNewToken(''); setCopiedToken(false); }
  async function copyNew(): Promise<void> { try { if (await copyText(newToken)) { setCopiedToken(true); toast('已复制完整 API Key'); } } catch { toast('复制失败，请手动选择并复制', 'error'); } }
  async function remove(): Promise<void> { if (!deleteTarget) return; setDeleting(true); try { await consoleApi('/api-keys/' + encodeURIComponent(deleteTarget.id), { method: 'DELETE' }); toast('API Key 已撤销'); setDeleteTarget(null); paged.reload(); } catch (e) { toast(errorMessage(e), 'error'); } finally { setDeleting(false); } }

  const endpoint = (typeof window !== 'undefined' ? window.location.origin : '') + '/api/v1/cloud';
  return (
    <div className="keys-page page">
      <PageHeader eyebrow="ACCESS" title="API Keys" description="通过公开的 Cloud Agents API 操作你的 Agent 与 Session。密钥只在创建时显示一次；本服务只保存哈希。" actions={<Button ref={createTriggerRef} variant="primary" onClick={openCreate}><Plus size={16} /> 新建 API Key</Button>} />
      <div className="keys-intro-grid">
        <section className="card keys-guide-card"><div className="keys-guide-icon"><ShieldCheck size={22} /></div><h2>像调用云端 API 一样使用</h2><p>在脚本、CI 或自己的应用中通过 <code>Authorization: Bearer</code> 请求头访问 <code>/api/v1/cloud</code>。当前工作区内的 Agent、Session、事件流、模型目录都会对 Key 可见。</p><div className="keys-guide-points"><span><Check size={14} /> 控制台不显示完整 Key，也不支持找回</span><span><Check size={14} /> 删除后立即失效</span><span><Check size={14} /> 请勿提交到 Git 或粘贴到公开位置</span></div></section>
        <section className="card keys-endpoint-card"><div className="eyebrow">BASE URL</div><CodeBlock code={endpoint} /><div className="keys-endpoint-meta"><Pill tone="green">Bearer Token</Pill><Pill tone="slate">Cloud API v1</Pill></div></section>
      </div>

      <section className="card keys-table-card"><div className="section-head"><div><div className="eyebrow">WORKSPACE KEYS</div><h2>已创建的密钥</h2></div><span className="muted-text">{total} 个</span></div>
        {loading ? <LoadingBlock label="正在读取 API Keys…" /> : error ? <EmptyState icon={<AlertCircle size={26} />} title="无法读取 API Keys" description={error} action={<Button onClick={paged.reload}>重试</Button>} /> : keys.length === 0 ? <EmptyState icon={<KeyRound size={28} />} title="还没有 API Key" description="创建一个密钥后，就可以在终端、脚本或外部集成中调用本服务。" action={<Button variant="primary" onClick={openCreate}><Plus size={15} /> 新建第一个 API Key</Button>} /> : (
          <div className="table-wrap" role="region" aria-label="API Keys 列表，可横向滚动" tabIndex={0}><table className="data-table keys-table"><thead><tr><th scope="col">名称</th><th scope="col">密钥</th><th scope="col">创建时间</th><th scope="col">最近使用</th><th scope="col" className="align-right">操作</th></tr></thead><tbody>{keys.map(k => <tr key={k.id}><td><div className="key-name"><span className="key-icon"><KeyRound size={14} /></span>{k.name}</div></td><td><code className="masked-key">{k.prefix}…{k.last4}</code></td><td>{formatDateTime(k.created_at)}</td><td>{k.last_used_at ? timeAgo(k.last_used_at) : <span className="muted-text">尚未使用</span>}</td><td className="align-right"><button type="button" className="icon-btn danger" aria-label={'撤销 ' + k.name} onClick={() => setDeleteTarget(k)}><Trash2 size={15} /></button></td></tr>)}</tbody></table></div>
        )}
        <Pagination pagination={paged.pagination} onPageChange={paged.setPage} onPageSizeChange={paged.setPageSize} label="API Keys 列表分页" />
      </section>

      <section className="card keys-sample-card"><div className="section-head"><div><div className="eyebrow">QUICK TEST</div><h2>用 curl 验证</h2></div><CopyButton text={CURL_SAMPLE} label="复制 cURL" /></div><p>把刚保存的 Key 放进环境变量 <code>YANGCLOUD_API_KEY</code>，然后列出会话：</p><CodeBlock code={CURL_SAMPLE} label="bash" /><p className="aside-note">控制台本身通过同源会话 Cookie 访问；外部调用请使用上面生成的 API Key。接口使用 YangCloud 自己的路径、错误信封与分页约定；完整字段与示例见 API 参考。</p></section>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="新建 API Key" subtitle="给密钥起一个容易辨认的名字，方便之后知道它被谁使用。" closeGuard={createDirty ? { title: '放弃新建 API Key？', description: '已填写的密钥名称还没有用于创建 API Key。关闭后不会创建任何密钥。', confirmLabel: '放弃并关闭' } : undefined} footer={requestClose => <><Button variant="ghost" onClick={() => requestClose()}>取消</Button><Button variant="primary" loading={creating} onClick={() => void create()}>创建 Key</Button></>}>
        <Field label="名称" hint="例如「本地脚本」「CI 流水线」。" required><input className="input" value={name} maxLength={100} autoFocus onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void create(); }} placeholder="本地脚本" /></Field>
        {createError ? <div className="form-error"><AlertCircle size={15} /> {createError}</div> : null}
        <div className="notice"><Terminal size={16} /><span>创建后完整密钥只显示一次。关闭弹窗前，请复制到安全的地方。</span></div>
      </Modal>

      <Modal open={!!newToken} onClose={requestCloseToken} returnFocus={() => createTriggerRef.current} title="保存你的 API Key" subtitle={'「' + createdName + '」已创建。完整密钥只显示这一次。'} footer={<><Button variant="ghost" onClick={requestCloseToken}>我已保存，关闭</Button><Button variant="primary" onClick={() => void copyNew()}><Copy size={15} /> {copiedToken ? '已复制' : '复制完整 Key'}</Button></>}>
        <div className="notice notice-success"><ShieldCheck size={17} /><span>请把密钥保存在密码管理器或 CI Secret 中。离开此窗口后无法再次查看。</span></div>
        <div className="new-token-box"><code>{newToken}</code><button type="button" className="icon-btn" onClick={() => void copyNew()} aria-label="复制 API Key">{copiedToken ? <Check size={16} /> : <Copy size={16} />}</button></div>
        <div className="token-save-hint"><AlertCircle size={15} /><span>不要把 Key 发到聊天、截图或公开仓库里。若怀疑泄露，请立即撤销并重新创建。</span></div>
        <Field label="试试这样用"><CodeBlock code={'export YANGCLOUD_API_KEY="<上面的完整 Key>"\n' + CURL_SAMPLE} label="bash" /></Field>
      </Modal>
      <ConfirmModal open={!!newToken && closeTokenOpen} onClose={() => setCloseTokenOpen(false)} onConfirm={closeToken} title="确认关闭密钥窗口？" description="完整 API Key 只会显示这一次；关闭后将无法再次查看。确认已经把它复制并保存到安全的位置了吗？" confirmLabel="我已保存，关闭" danger />
      <ConfirmModal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} onConfirm={() => void remove()} title="撤销这个 API Key？" description={<span>使用 <b>{deleteTarget?.name}</b>（{deleteTarget?.prefix}…{deleteTarget?.last4}）的脚本和集成会立刻收到 401。此操作不能恢复。</span>} confirmLabel="撤销 Key" danger loading={deleting} />
    </div>
  );
}
