import MarkdownBody from './MarkdownBody';
import { AlertCircle, Bookmark, ChevronDown, ChevronUp, Clock3, FileText, PencilLine, Plus, Quote } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { ApiEvent, Session } from '../../types';
import { AgentGlyph, CopyButton, cx } from '../../components';
import { workspaceFileHref } from '../../workspacePath';
import { formatDateTime } from '../../util';
import { stopLabel, textOf, userMessageParts } from './sessionModel';
import { isLeakedToolProtocol } from './finalAnswer';
import { formatTurnDuration, turnMetricsSummary, type TurnMetrics } from './turnMetrics';
import type { TurnFileLinks } from './turnFiles';
import { answerCharacterCount, answerFoldPreview, canFoldAnswer } from './answerFold';
import { answerLinkUrl } from './answerJump';
import AnswerPlainCopyButton from './AnswerPlainCopyButton';
import QaPairCopyButton from './QaPairCopyButton';
import AnswerWebSources from './AnswerWebSources';
import type { QaSharePair } from './qaShare';
import type { TurnWebSources } from './webSources';

export type AnswerBookmarkControl = { saved: boolean; busy: boolean; disabled: boolean; title: string; onToggle: () => void };
type Props = { ev: ApiEvent; session: Session; rescheduleActive?: boolean; metrics?: TurnMetrics; turnFiles?: TurnFileLinks; onReuseQuestion?: (question: string) => void; onStartNewSessionQuestion?: (question: string) => void; onOpenQuote?: (answerId: string, text: string) => void; sharePair?: QaSharePair; bookmark?: AnswerBookmarkControl; webSources?: TurnWebSources; located?: boolean };

export default function ChatEventItem({ ev, session, rescheduleActive = false, metrics, turnFiles, onReuseQuestion, onStartNewSessionQuestion, onOpenQuote, sharePair, bookmark, webSources, located = false }: Props) {
                  const [collapsed, setCollapsed] = useState(false);
                  if (ev.type === 'user.message') {
                    const { text, images } = userMessageParts(ev.content);
                    if (!text.trim() && !images.length) return null;
                    // Images are never copied into a text draft: reuse is offered only for text-only questions on writable sessions.
                    const canReuseQuestion = !!onReuseQuestion && !!text.trim() && images.length === 0 && !session.archived_at && session.status !== 'terminated';
                    // Reading a past question can seed a brand new session even when this one is archived; images never travel.
                    const canStartNewSessionQuestion = !!onStartNewSessionQuestion && !!text.trim() && images.length === 0;
                    return (
                      <div className={cx('chat-msg', 'chat-msg-user', located && 'chat-question-located')} key={ev.id} data-event-id={ev.id} tabIndex={-1}>
                        <div className="chat-msg-main">
                          <div className="chat-meta"><span>{ev.processed_at ? formatDateTime(ev.processed_at) : ''}</span><span>你</span>{text.trim() || sharePair ? <span className="chat-question-actions">{text.trim() ? <CopyButton className="chat-question-copy" text={text} label="复制" ariaLabel="复制这条提问" /> : null}{canReuseQuestion ? <button type="button" className="chat-question-reuse" title="把这条提问载入输入框继续编辑；不会自动发送。" onClick={() => onReuseQuestion?.(text)}><PencilLine size={12} aria-hidden="true" /><span>重新编辑</span></button> : null}{canStartNewSessionQuestion ? <button type="button" className="chat-question-reuse chat-question-new-session" title="用这条提问创建独立的新会话；创建前可核对设置，创建后仍需手动发送。" onClick={() => onStartNewSessionQuestion?.(text)}><Plus size={12} aria-hidden="true" /><span>新会话再问</span></button> : null}{sharePair ? <QaPairCopyButton pair={sharePair} /> : null}</span> : null}</div>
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
                    // A whitespace-only agent message is not a readable answer and must not get answer actions or a bookmark.
                    if (!text.trim()) return null;
                    if (isLeakedToolProtocol(text)) return (
                      <div className="chat-msg chat-msg-agent" key={ev.id}>
                        <div className="chat-avatar assistant-avatar"><AgentGlyph icon={session._ui?.icon || session.agent?.icon} color={session._ui?.color || session.agent?.color} size="sm" /></div>
                        <div className="chat-msg-main">
                          <div className="chat-meta"><span>{session.agent?.name || '智能体'}</span></div>
                          <div className="chat-bubble agent-bubble answer-unreadable">
                            <AlertCircle size={18} aria-hidden="true" />
                            <div><strong>这条回复没有形成可读答案</strong><p>模型误把内部工具格式写进了回复，系统已隐藏这段原始内容，没有把它当作答案。相关工具记录和工作区文件仍然保留。</p></div>
                          </div>
                        </div>
                      </div>
                    );
                    const canQuote = !!onOpenQuote && !session.archived_at && session.status !== 'terminated';
                    const foldable = canFoldAnswer(text);
                    const folded = foldable && collapsed;
                    const answerBodyId = 'answer-body-' + ev.id;
                    const answerChars = answerCharacterCount(text);
                    return (
                      <div className={cx('chat-msg', 'chat-msg-agent', located && 'chat-answer-located')} key={ev.id} data-event-id={ev.id} tabIndex={-1} onFocus={event => { if (event.target === event.currentTarget && folded) setCollapsed(false); }}>
                        <div className="chat-avatar assistant-avatar"><AgentGlyph icon={session._ui?.icon || session.agent?.icon} color={session._ui?.color || session.agent?.color} size="sm" /></div>
                        <div className="chat-msg-main">
                          <div className={bookmark ? 'chat-meta has-answer-bookmark' : 'chat-meta'}><span>{session.agent?.name || '智能体'}</span>{bookmark ? <button type="button" className="chat-answer-bookmark" aria-pressed={bookmark.saved} aria-busy={bookmark.busy || undefined} aria-label={bookmark.disabled ? '收藏状态暂不可用' : bookmark.saved ? '取消收藏这条回答' : '收藏这条回答'} title={bookmark.title} disabled={bookmark.disabled} onClick={bookmark.onToggle}><Bookmark size={15} aria-hidden="true" fill={bookmark.saved ? 'currentColor' : 'none'} /></button> : null}<span className="chat-answer-actions"><CopyButton className="chat-answer-copy" text={text} label="复制回答" ariaLabel="复制这条回答" /><AnswerPlainCopyButton text={text} /><CopyButton className="chat-answer-link" text={answerLinkUrl(typeof window === 'undefined' ? undefined : window.location.origin, session.id, ev.id)} label="复制链接" ariaLabel="复制这条回答的定位链接" />{canQuote ? <button type="button" className="chat-answer-quote" title="选中这条回答里想引用的文字，加入尚未发送的草稿；不会自动发送或产生费用。" aria-label="从这条回答选择文字并引用到输入框" onClick={() => onOpenQuote?.(ev.id, text)}><Quote size={13} aria-hidden="true" /><span>引用</span></button> : null}{foldable ? <button type="button" className="chat-answer-fold" aria-expanded={!folded} aria-controls={answerBodyId} aria-label={folded ? '展开这条回答，共 ' + answerChars + ' 个字符' : '收起这条回答，只显示简短预览'} title={folded ? '展开后重新显示这条回答的完整内容。' : '收起这条长回答，方便继续浏览后面的对话；原文不会丢失。'} onClick={() => setCollapsed(value => !value)}>{folded ? <ChevronDown size={13} aria-hidden="true" /> : <ChevronUp size={13} aria-hidden="true" />}<span>{folded ? '展开' : '收起'}</span></button> : null}</span></div>
                          {folded ? (
                            <div id={answerBodyId} className="answer-fold-preview">
                              <span className="answer-fold-kicker">回答已收起</span>
                              <p>{answerFoldPreview(text)}</p>
                            </div>
                          ) : (
                            <div id={answerBodyId} className="chat-bubble agent-bubble markdown-body"><MarkdownBody>{text}</MarkdownBody></div>
                          )}
                          {webSources && webSources.sources.length > 0 ? <AnswerWebSources data={webSources} /> : null}
                          {turnFiles && turnFiles.paths.length > 0 ? (
                            <div className="chat-answer-files" role="group" aria-label="本轮写入的工作区文件">
                              <span className="chat-answer-files-label" title="仅列出本轮成功完成的 Write / Edit；后续步骤或手动修改可能已改动或删除，不包含 Bash 等方式产生的文件。">本轮写入的文件</span>
                              <div className="chat-answer-files-list">
                                {turnFiles.paths.map(path => <Link key={path} className="chat-answer-file" to={workspaceFileHref(session.id, path)} title={'打开工作区文件：' + path + '（之后可能已被改动或删除）'} aria-label={'打开工作区文件：' + path + '。这是本轮写入或编辑成功的记录，文件之后可能已被改动或删除。'}><FileText size={13} aria-hidden="true" /><span>{path}</span></Link>)}
                              </div>
                              {turnFiles.total > turnFiles.paths.length ? <Link className="chat-answer-files-more" to={'/files?session=' + encodeURIComponent(session.id)}>另有 {turnFiles.total - turnFiles.paths.length} 个 · 查看文件</Link> : null}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    );
                  }
                  if (ev.type === 'session.error') {
                    const message = ev.error && ev.error.message ? String(ev.error.message) : '模型调用或执行过程中发生未知错误。';
                    const kind = ev.error && ev.error.type ? String(ev.error.type) : 'unknown_error';
                    if (kind === 'malformed_final_answer' || kind === 'empty_final_answer') {
                      return <div className="chat-error-card chat-answer-failure" key={ev.id}><div className="chat-error-title"><AlertCircle size={16} aria-hidden="true" /> 这次没有生成可读答复</div><div className="chat-error-msg">{message}</div></div>;
                    }
                    return <div className="chat-error-card" key={ev.id}><div className="chat-error-title"><AlertCircle size={16} /> 运行出错 · {kind}</div><div className="chat-error-msg">{message}</div></div>;
                  }
                  if (ev.type === 'session.sandbox_recycled') return <div className="chat-divider" key={ev.id}><span className="chat-divider-line" /><span className="chat-divider-text">{ev.trigger === 'manual' ? '已手动回收空闲沙箱' : ev.trigger === 'archive_restore' ? '已释放归档会话的沙箱容器' : '沙箱空闲已回收'} · 工作区已保留，下一条消息会自动恢复</span><span className="chat-divider-line" /></div>;
                  if (ev.type === 'session.sandbox_revived') return <div className="chat-divider" key={ev.id}><span className="chat-divider-line" /><span className="chat-divider-text">{ev.duration_ms != null ? '沙箱已恢复 · 用时 ' + (Number(ev.duration_ms) / 1000).toFixed(1) + ' 秒从持久工作区继续' : '沙箱已恢复 · 从持久工作区继续'}</span><span className="chat-divider-line" /></div>;
                  if (ev.type === 'session.status_idle') {
                    const label = stopLabel(ev.stop_reason) || '本轮结束';
                    const stoppedByCancel = !!ev.stop_reason && ev.stop_reason.type === 'cancelled';
                    return <div className="chat-turn-end" key={ev.id}><div className="chat-divider"><span className="chat-divider-line" /><span className="chat-divider-text">{stoppedByCancel ? '已停止本轮' : '本轮结束 · ' + label}{ev.stop_reason && ev.stop_reason.type === 'budget_reached' ? ' · 可在右侧查看预算' : ''}{ev.stop_reason && ev.stop_reason.type === 'tool_budget_reached' ? ' · 可在右侧调整工具上限' : ''}</span><span className="chat-divider-line" /></div>{metrics ? <p className="chat-turn-metrics" role="note" aria-label={turnMetricsSummary(metrics)}><Clock3 size={12} aria-hidden="true" /><span>本轮用时 <b>{formatTurnDuration(metrics.durationMs)}</b></span><span className="chat-turn-metrics-dot" aria-hidden="true">·</span><span>{metrics.modelCalls} 次模型调用</span><span className="chat-turn-metrics-dot" aria-hidden="true">·</span><span>模型费用 <b>{metrics.credits.toFixed(2)} credits</b></span></p> : null}</div>;
                  }
                  if (ev.type === 'session.status_rescheduled') return rescheduleActive ? <div className="chat-divider" key={ev.id}><span className="chat-divider-line" /><span className="chat-divider-text">临时错误，正在重新调度…</span><span className="chat-divider-line" /></div> : null;
                  if (ev.type === 'session.status_terminated') return <div className="chat-divider" key={ev.id}><span className="chat-divider-line" /><span className="chat-divider-text">会话已终止</span><span className="chat-divider-line" /></div>;
                  if (ev.type === 'user.interrupt') return <div className="chat-divider" key={ev.id}><span className="chat-divider-line" /><span className="chat-divider-text">你请求停止本轮</span><span className="chat-divider-line" /></div>;
                  return null;
}
