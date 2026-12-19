import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowRight, BookOpen, Braces, CheckCircle2, ChevronDown, Code2, ExternalLink, KeyRound, Link2, Radio, Server, ShieldCheck, Terminal, TimerReset } from 'lucide-react';
import { CodeBlock, CopyButton, PageHeader, Pill, cx } from '../components';

type EndpointGroup = { title: string; note: string; items: { method: string; path: string; desc: string }[] };
const ENDPOINTS: EndpointGroup[] = [
  { title: 'Models', note: '模型目录与能力', items: [{ method: 'GET', path: '/models', desc: '列出当前可用的模型（id、上下文、能力、价格）' }] },
  { title: 'Agents', note: '可复用的智能体配置', items: [
    { method: 'GET', path: '/agents', desc: '分页列出 Agent，可 include_archived / search' },
    { method: 'POST', path: '/agents', desc: '创建 Agent：名称、模型、系统提示、工具等' },
    { method: 'GET', path: '/agents/{id}', desc: '获取 Agent 配置' },
    { method: 'POST', path: '/agents/{id}', desc: '更新 Agent（传 version 做乐观并发）' },
    { method: 'GET', path: '/agents/{id}/versions', desc: '查看历史版本' },
    { method: 'POST', path: '/agents/{id}/archive', desc: '归档 Agent' },
  ] },
  { title: 'Sessions', note: '一次有状态的智能体工作空间', items: [
    { method: 'GET', path: '/sessions', desc: '按状态、Agent、环境等筛选并分页' },
    { method: 'POST', path: '/sessions', desc: '用 agent 创建 Session，可绑定 environment_id / memory_store_id' },
    { method: 'GET', path: '/sessions/{id}', desc: '获取状态、usage 快照、stop_reason' },
    { method: 'POST', path: '/sessions/{id}', desc: '更新标题、metadata 或预算' },
    { method: 'POST', path: '/sessions/{id}/cancel', desc: '空闲时 200 no-op；运行中 202 canceling' },
    { method: 'POST', path: '/sessions/{id}/archive', desc: '仅 idle 可归档，否则 409' },
    { method: 'DELETE', path: '/sessions/{id}', desc: '仅 idle 且未归档时永久删除' },
  ] },
  { title: 'Session events', note: '对话、工具调用、状态与用量事件', items: [
    { method: 'GET', path: '/sessions/{id}/events', desc: '历史事件，支持 order / types / after_id / before_id / limit' },
    { method: 'POST', path: '/sessions/{id}/events', desc: '发送 user.message 等事件，驱动下一轮执行' },
    { method: 'GET', path: '/sessions/{id}/events/stream', desc: 'SSE 实时事件流，支持 Last-Event-ID 续传' },
  ] },
  { title: 'Resources', note: '环境、技能与记忆库', items: [
    { method: 'GET, POST', path: '/environments', desc: '列出 / 创建运行环境' },
    { method: 'POST', path: '/environments/{id}', desc: '更新环境；可设 is_default' },
    { method: 'POST', path: '/environments/{id}/archive', desc: '归档环境' },
    { method: 'DELETE', path: '/environments/{id}', desc: '删除从未使用的环境' },
    { method: 'GET, POST', path: '/skills', desc: '列出 / 创建 Skill' },
    { method: 'POST', path: '/skills/{id}', desc: '更新 Skill 内容或开关' },
    { method: 'DELETE', path: '/skills/{id}', desc: '删除 Skill' },
    { method: 'GET, POST', path: '/memory_stores', desc: '列出 / 创建记忆库' },
    { method: 'POST', path: '/memory_stores/{id}/entries', desc: '向记忆库添加条目' },
    { method: 'POST', path: '/memory_stores/{id}/entries/{mid}', desc: '更新记忆条目' },
    { method: 'DELETE', path: '/memory_stores/{id}/entries/{mid}', desc: '删除记忆条目' },
  ] },
];

const WORKSPACE_ENDPOINTS: EndpointGroup[] = [
  { title: 'Authentication', note: '工作区登录和 Cookie 会话（/api/auth，控制台扩展）', items: [
    { method: 'GET', path: '/api/auth/status', desc: '是否需要首次设置、当前登录状态与可见工作区' },
    { method: 'POST', path: '/api/auth/setup', desc: '首次启动创建所有者与首个工作区；仅可成功一次' },
    { method: 'POST', path: '/api/auth/register', desc: '自助注册独立账号和独立工作区，不共享其他租户数据' },
    { method: 'POST', path: '/api/auth/login', desc: '登录并设置 HttpOnly / SameSite=Lax 会话 Cookie' },
    { method: 'POST', path: '/api/auth/logout', desc: '撤销当前会话并清除 Cookie' },
  ] },
  { title: 'Console extensions', note: 'OpenAPI 资源之外的工作区产品能力（/api/console）', items: [
    { method: 'GET', path: '/api/console/templates', desc: '版本化场景模板目录：9 个模板与 6 个分类' },
    { method: 'POST', path: '/api/console/templates/{id}/instantiate', desc: '在当前工作区创建可编辑的普通 Agent；不会直接运行任务' },
    { method: 'GET, POST', path: '/api/console/webhooks', desc: '列出 / 注册带独立签名密钥的事件端点' },
    { method: 'POST', path: '/api/console/webhooks/{id}', desc: '更新 URL、事件订阅与启用状态；重新启用会清除暂停原因' },
    { method: 'DELETE', path: '/api/console/webhooks/{id}', desc: '删除端点并停止后续投递，保留既有投递审计记录' },
  ] },
];

export default function ApiReferencePage() {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const base = origin + '/api/v1/cloud';
  const [tab, setTab] = useState<'curl' | 'node' | 'python'>('curl');
  const [openGroup, setOpenGroup] = useState<string>('Sessions');

  const startCurl = [
    '# 1. 创建 Session（也可使用已有 Agent 的 id）',
    'curl -sS -X POST "' + base + '/sessions" \\',
    '  -H "Authorization: Bearer $YANGCLOUD_API_KEY" \\',
    '  -H "Content-Type: application/json" \\',
    '  -d \'{"agent":"agt_fullstack","title":"我的第一个云端任务"}\'',
    '',
    '# 2. 先建立 SSE 连接，再向 session 发送 user.message 事件',
    'curl -N "' + base + '/sessions/$SESSION_ID/events/stream?event_deltas[]=agent.message" \\',
    '  -H "Authorization: Bearer $YANGCLOUD_API_KEY" -H "Accept: text/event-stream"',
    '',
    'curl -sS -X POST "' + base + '/sessions/$SESSION_ID/events" \\',
    '  -H "Authorization: Bearer $YANGCLOUD_API_KEY" -H "Content-Type: application/json" \\',
    '  -d \'{"events":[{"type":"user.message","content":[{"type":"text","text":"你好，介绍一下你可以做什么"}]}]}\'',
  ].join('\n');

  const tsCode = [
    'const base = "' + base + '";',
    'const headers = { Authorization: `Bearer ${process.env.YANGCLOUD_API_KEY}`, "Content-Type": "application/json" };',
    '',
    '// 1. 创建 Session',
    'const session = await fetch(base + "/sessions", {',
    '  method: "POST", headers,',
    '  body: JSON.stringify({ agent: "agt_fullstack", title: "我的第一个云端任务" }),',
    '}).then(r => r.json());',
    '',
    '// 2. 先读取历史，再连接 SSE；新连接不会回放历史事件',
    'const es = new EventSource(base + `/sessions/${session.id}/events/stream?event_deltas[]=agent.message`);',
    '// 浏览器 EventSource 不能自定义 Authorization；浏览器端请通过你自己的 API 代理转发。',
    '// Node 可以用 fetch 读取 ReadableStream，或使用 EventSource 库设置 header。',
    '',
    '// 3. 触发一轮对话',
    'await fetch(base + `/sessions/${session.id}/events`, {',
    '  method: "POST", headers,',
    '  body: JSON.stringify({ events: [{ type: "user.message", content: [{ type: "text", text: "你好" }] }] }),',
    '});',
  ].join('\n');

  const pyCode = [
    'import os, requests',
    'base = "' + base + '"',
    'headers = {"Authorization": f"Bearer {os.environ[\'YANGCLOUD_API_KEY\']}"}',
    '',
    'session = requests.post(base + "/sessions", headers=headers, json={',
    '    "agent": "agt_fullstack", "title": "我的第一个云端任务"',
    '}).json()',
    '',
    '# 先连 SSE（requests 需要流式读取；请另开线程或异步客户端）',
    '# 再发送 user.message：',
    'requests.post(base + f"/sessions/{session[\'id\']}/events", headers=headers, json={',
    '    "events": [{"type": "user.message", "content": [{"type": "text", "text": "你好"}]}]',
    '})',
  ].join('\n');

  const sampleEvent = [
    '{',
    '  "id": "evt_0f3c...",',
    '  "type": "agent.message",',
    '  "content": [ { "type": "text", "text": "文件已创建并验证通过。" } ]',
    '}',
  ].join('\n');
  const errorBody = [
    '{',
    '  "type": "error",',
    '  "request_id": "…",',
    '  "error": { "type": "invalid_request_error", "message": "Request body must be valid JSON." }',
    '}',
  ].join('\n');

  return <div className="api-page page">
    <PageHeader eyebrow="DEVELOPER DOCS" title="Cloud Agents API" description="用一组清晰的资源 API 管理 Agent、Session 与事件流。Cloud API 沿用 Qoder Cloud Agents 公开 Managed API 的路径族；登录、场景模板与 Webhook 是本部署以 /api/auth 与 /api/console 提供的控制台扩展。" actions={<a className="btn btn-secondary btn-md" href="https://docs.qoder.cn/cloud-agents/api/api-overview" target="_blank" rel="noreferrer"><BookOpen size={15} /> 查看 Qoder 官方文档 <ExternalLink size={13} /></a>} />

    <div className="api-hero card"><div className="api-hero-copy"><div className="eyebrow">BASE URL</div><code className="api-base">{base}</code><p>所有 API 请求使用 <code>Authorization: Bearer &lt;API Key&gt;</code>；控制台使用 HttpOnly 同源 Cookie，首次启动需完成所有者设置。外部程序请前往 <Link to="/api-keys">API Keys</Link> 创建密钥。请求体上限 4 MB。</p><div className="api-hero-actions"><Link to="/api-keys" className="btn btn-primary btn-md"><KeyRound size={15} /> 获取 API Key</Link><Link to="/sessions" className="btn btn-secondary btn-md">打开会话 <ArrowRight size={15} /></Link></div></div><div className="api-hero-meta"><div><ShieldCheck size={17} /><span>认证</span><b>Bearer Token</b></div><div><Radio size={17} /><span>事件流</span><b>SSE · 可续传</b></div><div><Server size={17} /><span>格式</span><b>JSON · 分页</b></div></div></div>

    <div className="api-status-strip"><div><CheckCircle2 size={15} /><span>Managed API v1</span></div><div><CheckCircle2 size={15} /><span>事件 SSE + 游标</span></div><div><CheckCircle2 size={15} /><span>Error envelope</span></div><div><CheckCircle2 size={15} /><span>OpenAI 兼容工具调用</span></div><span className="api-strip-note">当前本地部署的实现范围以本页与项目文档为准</span></div>

    <section className="api-section"><div className="section-head"><div><div className="eyebrow">QUICKSTART</div><h2>三步启动一轮对话</h2></div></div><div className="api-steps"><div className="api-step"><span>1</span><div><b>创建一个 Session</b><p>指定 Agent，可选 Environment 和记忆库。新 Session 初始为 idle。</p></div></div><div className="api-step"><span>2</span><div><b>建立事件流并发送消息</b><p>先连接 SSE 再 POST <code>user.message</code>，才能收到本轮全部实时事件。</p></div></div><div className="api-step"><span>3</span><div><b>消费 agent.message 与工具事件</b><p>模型产生文本、思考状态、tool_use / tool_result 和用量，最后回到 idle。</p></div></div></div>
      <div className="card api-code-card"><div className="api-code-toolbar"><div className="segmented">{(['curl', 'node', 'python'] as const).map(t => <button key={t} type="button" className={cx(tab === t && 'active')} onClick={() => setTab(t)}>{t === 'node' ? 'Node.js' : t === 'python' ? 'Python' : 'cURL'}</button>)}</div><CopyButton text={tab === 'curl' ? startCurl : tab === 'node' ? tsCode : pyCode} label="复制代码" /></div><CodeBlock code={tab === 'curl' ? startCurl : tab === 'node' ? tsCode : pyCode} /></div>
    </section>

    <section className="api-section"><div className="section-head"><div><div className="eyebrow">ENDPOINT REFERENCE</div><h2>接口一览</h2></div><span className="muted-text">点击分组展开</span></div><div className="endpoint-groups">{[...ENDPOINTS, ...WORKSPACE_ENDPOINTS].map(g => { const open = openGroup === g.title; return <div className={cx('endpoint-group card', open && 'open')} key={g.title}><button type="button" className="endpoint-group-head" aria-expanded={open} onClick={() => setOpenGroup(open ? '' : g.title)}><div><div className="endpoint-group-title">{g.title}<Pill tone="slate">{g.items.length} 个路径</Pill></div><div className="endpoint-group-note">{g.note}</div></div><ChevronDown size={18} /></button>{open ? <div className="endpoint-table">{g.items.map(it => <div className="endpoint-row" key={it.method + it.path}><div className="endpoint-method">{it.method.split(', ').map(m => <span key={m} className={'method method-' + m.toLowerCase()}>{m}</span>)}</div><code className="endpoint-path">{it.path}</code><span className="endpoint-desc">{it.desc}</span></div>)}</div> : null}</div>; })}</div></section>

    <section className="api-section"><div className="section-head"><div><div className="eyebrow">CONTRACT NOTES</div><h2>需要知道的契约细节</h2></div></div><div className="api-notes-grid">
      <article className="card api-note"><div className="api-note-icon"><TimerReset size={19} /></div><h3>事件流不会回放历史</h3><p>新 SSE 连接如果没有 <code>Last-Event-ID</code>，只推送建连之后发生的<strong>新事件</strong>。先调用 <code>GET /events</code> 读取历史，再建立实时连接；要完整收到本轮事件，必须先确认 SSE 已连接，再发送消息。</p><code className="inline-code">GET /sessions/{'{id}'}/events?limit=100&amp;order=desc</code></article>
      <article className="card api-note"><div className="api-note-icon"><Braces size={19} /></div><h3>流式文本有两种帧</h3><p><code>event: event_start</code> 与 <code>event: event_delta</code> 仅在查询参数 <code>event_deltas[]=agent.message</code> 时发送。最终会收到同 id 的完整 <code>agent.message</code> 事件，用它替换已累积的增量文本即可。未请求增量的客户端只需按事件 type 处理。</p><CodeBlock code={sampleEvent} /></article>
      <article className="card api-note"><div className="api-note-icon"><AlertCircle size={19} /></div><h3>错误信封与请求 ID</h3><p>非 2xx 时返回统一的结构，并总是带有 <code>request_id</code>，便于排查：</p><CodeBlock code={errorBody} /><p>同轮运行中重复发送 <code>user.message</code> 默认返回 409；先等待 <code>session.status_idle</code>，或调用 cancel。</p></article>
      <article className="card api-note"><div className="api-note-icon"><Link2 size={19} /></div><h3>分页与游标</h3><p>列表响应统一包含 <code>data</code>、<code>first_id</code>、<code>last_id</code>、<code>has_more</code>、<code>next_page</code>。事件列表用 <code>after_id</code> / <code>before_id</code> 定位；<code>limit</code> 范围 1–100。不要依赖 ID 的字典序，用游标字段。</p><p>Session 的 <code>usage.total_credits</code> 是完整快照；同一个 span 事件的 <code>model_usage.credits</code> 只是单次调用，不能把 span 简单相加来对账。</p></article>
    </div></section>

    <section className="api-section"><div className="card api-more"><div><div className="eyebrow">GO DEEPER</div><h2>官方契约参考</h2><p>本实现以 Qoder Cloud Agents 的公开 Managed API 为契约基线。更完整的字段、限流和 36 种公开事件 schema，请对照官方文档。</p></div><div className="api-more-links"><a href="https://docs.qoder.cn/cloud-agents/api/api-overview" target="_blank" rel="noreferrer"><Code2 size={16} /> API 概览 <ExternalLink size={13} /></a><a href="https://docs.qoder.cn/cloud-agents/api/sessions/events/stream" target="_blank" rel="noreferrer"><Radio size={16} /> 事件流 SSE <ExternalLink size={13} /></a><a href="https://docs.qoder.cn/cloud-agents/api/event-schemas" target="_blank" rel="noreferrer"><Braces size={16} /> 事件 Schema <ExternalLink size={13} /></a><a href="https://docs.qoder.cn/cloud-agents/api/webhooks" target="_blank" rel="noreferrer"><Terminal size={16} /> Webhook 文档 <ExternalLink size={13} /></a></div></div></section>
  </div>;
}
