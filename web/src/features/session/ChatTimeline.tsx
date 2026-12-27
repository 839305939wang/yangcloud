import MarkdownBody from './MarkdownBody';
import { useMemo, type RefObject } from 'react';
import { ArrowDown, ArrowUpRight, Quote } from 'lucide-react';
import type { ApiEvent, Session } from '../../types';
import { AgentGlyph, Button, cx } from '../../components';
import type { AnswerQuoteExcerpt } from './answerQuote';
import { SUGGESTIONS, type StreamEntry } from './sessionModel';
import ChatEventItem from './ChatEventItem';
import ExecutionActivity from './ExecutionActivity';
import { groupSessionActivity } from './activityModel';
import { filterTranscriptTimeline } from './transcriptView';
import { findActiveReschedule } from './finalAnswer';
import { turnMetricsByEvent } from './turnMetrics';
import { turnFileLinksByAnswer } from './turnFiles';
import { qaSharePairsByQuestion } from './qaShare';
import { pendingClarification } from './clarificationModel';
import PendingClarificationCard from './PendingClarificationCard';
import { pendingToolApproval } from './toolApprovalModel';
import PendingToolApprovalCard from './PendingToolApprovalCard';
import { webSourcesByAnswer } from './webSources';
import type { AnswerBookmarkLoadState, SavedAnswerBookmark } from './useAnswerBookmarks';

type ChatTimelineProps = {
  session: Session; events: ApiEvent[]; streamEntries: Array<[string, StreamEntry]>; toolResults: Record<string, ApiEvent>;
  busy: boolean; cannotSend: boolean; sending: boolean; hasMore: boolean; loadingOlder: boolean; typing: boolean;
  onLoadOlder: () => void; onSuggestion: (text: string) => void; scrollRef: RefObject<HTMLDivElement | null>; onScroll: () => void;
  detached: boolean; unseenMessages: number; onReturnToLatest: () => void;
  conversationOnly?: boolean;
  largeReading?: boolean;
  onReuseQuestion?: (question: string) => void;
  onStartNewSessionQuestion?: (question: string) => void;
  quoteCandidate?: AnswerQuoteExcerpt | null; onQuoteSelection?: () => void; onOpenQuotePicker?: (answerId: string, text: string) => void;
  answerBookmarks?: Record<string, SavedAnswerBookmark>; answerBookmarkPending?: Record<string, true>; answerBookmarkStatus?: AnswerBookmarkLoadState; onToggleAnswerBookmark?: (eventId: string) => void;
  locatedEventId?: string;
  onApplyClarification?: (text: string) => boolean;
  onDecideToolApproval?: (approvalId: string, decision: 'approved' | 'denied') => Promise<string>;
};

export default function ChatTimeline(props: ChatTimelineProps) {
  const { session, events, streamEntries, toolResults, busy, cannotSend, sending, hasMore, loadingOlder, typing, onLoadOlder, onSuggestion, scrollRef, onScroll, detached, unseenMessages, onReturnToLatest, conversationOnly, largeReading = false, onReuseQuestion, onStartNewSessionQuestion, quoteCandidate, onQuoteSelection, onOpenQuotePicker, answerBookmarks, answerBookmarkPending, answerBookmarkStatus = 'ready', onToggleAnswerBookmark, locatedEventId, onApplyClarification, onDecideToolApproval } = props;
  const hasConversation = events.length > 0 || streamEntries.length > 0;
  const clarification = useMemo(() => pendingClarification(session, events, toolResults), [session, events, toolResults]);
  const approval = useMemo(() => pendingToolApproval(session, events), [session, events]);
  const waitingForDecision = !!clarification || !!approval;
  const timeline = useMemo(() => groupSessionActivity(events, toolResults, clarification ? new Set([clarification.toolUseId]) : undefined), [events, toolResults, clarification]);
  const visibleTimeline = useMemo(() => filterTranscriptTimeline(timeline, conversationOnly ? 'focused' : 'full'), [timeline, conversationOnly]);
  const activeReschedule = useMemo(() => findActiveReschedule(events, session.status), [events, session.status]);
  const turnMetrics = useMemo(() => turnMetricsByEvent(events), [events]);
  const turnFiles = useMemo(() => turnFileLinksByAnswer(events, toolResults), [events, toolResults]);
  const sharePairs = useMemo(() => qaSharePairsByQuestion(events), [events]);
  const webSources = useMemo(() => webSourcesByAnswer(events, toolResults), [events, toolResults]);
  return (
          <div className="chat-stage">
          <div className="chat-scroll" data-reading-size={largeReading ? 'large' : 'standard'} ref={scrollRef} onScroll={onScroll} tabIndex={0} role="region" aria-label="会话消息" aria-describedby="session-outline-hint">
            <p id="session-outline-hint" className="sr-only">上方问答目录可列出当前已加载的提问和回答，并跳转到对应消息。</p>
            {hasMore ? <div className="load-older"><Button variant="ghost" size="sm" loading={loadingOlder} onClick={onLoadOlder}>加载更早历史</Button></div> : null}
            {!hasConversation ? (
              <div className="chat-welcome">
                <div className="chat-welcome-orb"><AgentGlyph icon={session._ui?.icon || session.agent?.icon} color={session._ui?.color || session.agent?.color} size="lg" /></div>
                <h2>今天想让 {session.agent?.name || '智能体'} 做什么？</h2>
                <p>它会在隔离的 Docker 沙箱里实际读写文件、运行命令；你只需关注进度与回答，执行明细可按需展开。</p>
                <div className="suggestion-list">
                  {SUGGESTIONS.map(s => <button key={s} type="button" className="suggestion" disabled={cannotSend || sending} onClick={() => onSuggestion(s)}>{s}<ArrowUpRight size={15} /></button>)}
                </div>
              </div>
            ) : (
              <div className="chat-timeline">
                {conversationOnly && visibleTimeline.length === 0 && !busy && streamEntries.length === 0 ? <div className="conversation-only-empty" role="status">当前已加载的记录里没有提问或回答。关闭“只看问答”可查看过程记录与状态提示。</div> : null}
                {visibleTimeline.map(entry => entry.kind === 'activity'
                  ? <ExecutionActivity key={entry.id} group={entry} />
                  : <ChatEventItem key={entry.event.id} ev={entry.event} session={session} rescheduleActive={entry.event.id === activeReschedule} metrics={turnMetrics.get(entry.event.id)} turnFiles={turnFiles.get(entry.event.id)} onReuseQuestion={onReuseQuestion} onStartNewSessionQuestion={onStartNewSessionQuestion} onOpenQuote={onOpenQuotePicker} sharePair={sharePairs.get(entry.event.id)} webSources={webSources.get(entry.event.id)} located={locatedEventId === entry.event.id} bookmark={onToggleAnswerBookmark ? { saved: !!answerBookmarks?.[entry.event.id], busy: !!answerBookmarkPending?.[entry.event.id], disabled: answerBookmarkStatus !== 'ready' || !!answerBookmarkPending?.[entry.event.id], title: answerBookmarkStatus === 'loading' ? '正在读取这条回答的收藏状态…' : answerBookmarkStatus === 'error' ? '收藏状态暂时无法读取，请刷新页面后重试。' : answerBookmarkPending?.[entry.event.id] ? '正在保存收藏状态…' : answerBookmarks?.[entry.event.id] ? '已收藏。点击取消收藏；会话记录和回答内容不会改变。' : '收藏这条回答，稍后从“收藏回答”中再看；不会改动回答或发送消息。', onToggle: () => onToggleAnswerBookmark(entry.event.id) } : undefined} />)}

                {clarification ? <PendingClarificationCard key={clarification.toolUseId} clarification={clarification} canDraft={!cannotSend && !!onApplyClarification} onApply={text => onApplyClarification ? onApplyClarification(text) : false} /> : null}
                {approval && onDecideToolApproval ? <PendingToolApprovalCard key={approval.approvalId} approval={approval} onDecide={onDecideToolApproval} /> : null}

                {streamEntries.map(([sid, st]) => st.type === 'agent.thinking' ? (
                  <div className="chat-thinking" key={'thinking-' + sid}><span className="thinking-dots"><i /><i /><i /></span> 正在思考…</div>
                ) : (
                  <div className="chat-msg chat-msg-agent chat-streaming" key={'stream-' + sid}>
                    <div className="chat-avatar assistant-avatar"><AgentGlyph icon={session._ui?.icon || session.agent?.icon} color={session._ui?.color || session.agent?.color} size="sm" /></div>
                    <div className="chat-msg-main">
                      <div className="chat-meta"><span>{session.agent?.name || '智能体'}</span><span>正在输出</span></div>
                      <div className="chat-bubble agent-bubble markdown-body">
                        {st.text ? <MarkdownBody>{st.text}</MarkdownBody> : <span className="thinking-dots"><i /><i /><i /></span>}
                        <span className="stream-caret" />
                      </div>
                    </div>
                  </div>
                ))}
                {!typing && busy ? <div className="chat-pending"><span className="thinking-dots"><i /><i /><i /></span> 等待智能体继续…</div> : null}
              </div>
            )}
          </div>
            <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
              {detached && !waitingForDecision && unseenMessages > 0 ? '已离开最新位置，收到 ' + unseenMessages + ' 条新消息。使用“回到最新”按钮查看。' : ''}
            </div>
            {detached && !waitingForDecision ? (
              <button type="button" className="chat-jump-latest" aria-label={unseenMessages > 0 ? '回到最新消息，收到 ' + unseenMessages + ' 条新消息' : '回到最新消息'} onClick={onReturnToLatest}>
                <ArrowDown size={16} strokeWidth={2} aria-hidden="true" />
                <span>回到最新</span>
                {unseenMessages > 0 ? <span className="chat-jump-latest-badge" aria-hidden="true">{unseenMessages} 条新消息</span> : null}
                {unseenMessages > 0 ? <span className="chat-jump-latest-count" aria-hidden="true">{unseenMessages}</span> : null}
              </button>
            ) : null}
            {quoteCandidate && onQuoteSelection ? (
              <button type="button" className={cx('chat-quote-action', detached && !waitingForDecision && 'with-jump')} aria-label={'引用所选回答文字到输入框，已选 ' + quoteCandidate.characters + ' 个字符' + (quoteCandidate.truncated ? '，只引用前 2000 个字符' : '')} title="把选中的回答文字追加到当前草稿，不会覆盖已有内容、不会包含图片，也不会自动发送。" onMouseDown={event => event.preventDefault()} onClick={onQuoteSelection}>
                <Quote size={15} aria-hidden="true" /><span>引用所选文字</span>
              </button>
            ) : null}
          </div>
  );
}
