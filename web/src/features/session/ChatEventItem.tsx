import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AlertCircle, ChevronDown, ListChecks, Terminal } from 'lucide-react';
import type { ApiEvent, Session } from '../../types';
import { AgentGlyph, cx } from '../../components';
import { formatDateTime } from '../../util';
import { stopLabel, textOf, toolSummary, userMessageParts } from './sessionModel';
import { parseTodoList, planStats } from './todoPlan';
import { TodoChecklist } from './TodoProgress';

type Props = { ev: ApiEvent; session: Session; toolResults: Record<string, ApiEvent> };

export default function ChatEventItem({ ev, session, toolResults }: Props) {
                  if (ev.type === 'user.message') {
                    const { text, images } = userMessageParts(ev.content);
                    if (!text.trim() && !images.length) return null;
                    return (
                      <div className="chat-msg chat-msg-user" key={ev.id}>
                        <div className="chat-msg-main">
                          <div className="chat-meta"><span>{ev.processed_at ? formatDateTime(ev.processed_at) : ''}</span><span>你</span></div>
                          <div className={cx('chat-bubble', 'user-bubble', images.length > 0 && 'has-images')}>
                            {text.trim() ? <div className="user-bubble-text">{text.split(String.fromCharCode(10)).map((line, i) => <span key={i}>{line}<br /></span>)}</div> : null}
{images.length > 0 ? <div className="user-images">{images.map((img, i) => {
                              // Give persisted thumbnails intrinsic dimensions before download. Lazy loading an auto-sized image can collapse it to zero pixels inside the virtualized chat.
                              const scale = img.width && img.height ? Math.min(1, 220 / img.width, 190 / img.height) : 1;
                              const width = img.width ? Math.max(1, Math.round(img.width * scale)) : undefined;
                              const height = img.height ? Math.max(1, Math.round(img.height * scale)) : undefined;
                              return <a key={i} className="user-image-link" href={img.src} target="_blank" rel="noopener noreferrer" title={img.alt + ' — 在新标签页打开原图'}><img src={img.src} alt={img.alt} width={width} height={height} decoding="async" /></a>;
                            })}</div> : null}
                          </div>
                        </div>
                        <div className="chat-avatar user-avatar">你</div>
                      </div>
                    );
                  }
                  if (ev.type === 'agent.message') {
                    const text = textOf(ev.content);
                    if (!text) return null;
                    return (
                      <div className="chat-msg chat-msg-agent" key={ev.id}>
                        <div className="chat-avatar assistant-avatar"><AgentGlyph icon={session._ui?.icon || session.agent?.icon} color={session._ui?.color || session.agent?.color} size="sm" /></div>
                        <div className="chat-msg-main">
                          <div className="chat-meta"><span>{session.agent?.name || '智能体'}</span></div>
                          <div className="chat-bubble agent-bubble markdown-body"><ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown></div>
                        </div>
                      </div>
                    );
                  }
                  if (ev.type === 'agent.tool_use') {
                    const res = toolResults[ev.id];
                    const resultText = res ? textOf(res.content) : '';
                    const isError = !!(res && res.is_error);
                    const arg = ev.input && typeof ev.input === 'object' ? ev.input : {};
                    const argKeys = Object.keys(arg);
                    const todoItems = ev.name === 'TodoWrite' ? parseTodoList(ev.input) : null;
                    if (todoItems && !isError) {
                      const plan = planStats(todoItems);
                      return (
                        <details className="tool-card todo-tool-card" key={ev.id}>
                          <summary className="tool-summary">
                            <span className="tool-ic"><ListChecks size={15} aria-hidden="true" /></span>
                            <span className="tool-name">TodoWrite</span>
                            <code className="tool-cmd">{plan.done}/{plan.total} 已完成{plan.active ? ' · 1 项进行中' : ''}</code>
                            <span className={cx('tool-state', !res ? 'running' : 'ok')}>{!res ? '保存中…' : '已更新'}</span>
                            <ChevronDown size={15} className="tool-chevron" aria-hidden="true" />
                          </summary>
                          <div className="tool-body todo-tool-body">
                            <div className="todo-tool-label">本次提交的完整任务清单</div>
                            <TodoChecklist items={todoItems} className="todo-checklist-inline" scrollable={false} label="本次更新的任务清单" />
                          </div>
                        </details>
                      );
                    }
                    return (
                      <details className={cx('tool-card', isError && 'tool-error')} key={ev.id} open={isError || undefined}>
                        <summary className="tool-summary">
                          <span className="tool-ic"><Terminal size={15} /></span>
                          <span className="tool-name">{ev.name}</span>
                          <code className="tool-cmd" title={toolSummary(ev.name, ev.input)}>{toolSummary(ev.name, ev.input)}</code>
                          <span className={cx('tool-state', !res ? 'running' : isError ? 'err' : 'ok')}>{!res ? '运行中…' : isError ? '执行出错' : '已完成'}</span>
                          <ChevronDown size={15} className="tool-chevron" />
                        </summary>
                        <div className="tool-body">
                          <div className="tool-block-label">调用参数</div>
                          {argKeys.length === 0 ? <pre className="tool-pre">（无参数）</pre> : (
                            <dl className="tool-args">
                              {argKeys.map(k => <div key={k}><dt>{k}</dt><dd><pre className="tool-pre">{typeof arg[k] === 'string' ? arg[k] : JSON.stringify(arg[k], null, 2)}</pre></dd></div>)}
                            </dl>
                          )}
                          <div className="tool-block-label">执行结果{res ? (isError ? ' · 错误' : '') : ' · 等待中'}</div>
                          <pre className={cx('tool-pre', 'tool-result', isError && 'is-error')}>{res ? resultText || '（没有输出）' : '工具正在沙箱中执行…'}</pre>
                        </div>
                      </details>
                    );
                  }
                  if (ev.type === 'session.error') {
                    const message = ev.error && ev.error.message ? String(ev.error.message) : '模型调用或执行过程中发生未知错误。';
                    const kind = ev.error && ev.error.type ? String(ev.error.type) : 'unknown_error';
                    return <div className="chat-error-card" key={ev.id}><div className="chat-error-title"><AlertCircle size={16} /> 运行出错 · {kind}</div><div className="chat-error-msg">{message}</div></div>;
                  }
                  if (ev.type === 'session.sandbox_recycled') return <div className="chat-divider" key={ev.id}><span className="chat-divider-line" /><span className="chat-divider-text">{ev.trigger === 'manual' ? '已手动回收空闲沙箱' : ev.trigger === 'archive_restore' ? '已释放归档会话的沙箱容器' : '沙箱空闲已回收'} · 工作区已保留，下一条消息会自动恢复</span><span className="chat-divider-line" /></div>;
                  if (ev.type === 'session.sandbox_revived') return <div className="chat-divider" key={ev.id}><span className="chat-divider-line" /><span className="chat-divider-text">{ev.duration_ms != null ? '沙箱已恢复 · 用时 ' + (Number(ev.duration_ms) / 1000).toFixed(1) + ' 秒从持久工作区继续' : '沙箱已恢复 · 从持久工作区继续'}</span><span className="chat-divider-line" /></div>;
                  if (ev.type === 'session.status_idle') {
                    const label = stopLabel(ev.stop_reason) || '本轮结束';
                    const stoppedByCancel = !!ev.stop_reason && ev.stop_reason.type === 'cancelled';
                    return <div className="chat-divider" key={ev.id}><span className="chat-divider-line" /><span className="chat-divider-text">{stoppedByCancel ? '已停止本轮' : '本轮结束 · ' + label}{ev.stop_reason && ev.stop_reason.type === 'budget_reached' ? ' · 可在右侧查看预算' : ''}{ev.stop_reason && ev.stop_reason.type === 'max_turns' ? ' · 可发送“继续”开启新一轮' : ''}</span><span className="chat-divider-line" /></div>;
                  }
                  if (ev.type === 'session.status_rescheduled') return <div className="chat-divider" key={ev.id}><span className="chat-divider-line" /><span className="chat-divider-text">临时错误，正在重新调度…</span><span className="chat-divider-line" /></div>;
                  if (ev.type === 'session.status_terminated') return <div className="chat-divider" key={ev.id}><span className="chat-divider-line" /><span className="chat-divider-text">会话已终止</span><span className="chat-divider-line" /></div>;
                  if (ev.type === 'user.interrupt') return <div className="chat-divider" key={ev.id}><span className="chat-divider-line" /><span className="chat-divider-text">你请求停止本轮</span><span className="chat-divider-line" /></div>;
                  return null;
}
