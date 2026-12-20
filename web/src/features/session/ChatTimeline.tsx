import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { RefObject } from 'react';
import { ArrowUpRight } from 'lucide-react';
import type { ApiEvent, Session } from '../../types';
import { AgentGlyph, Button } from '../../components';
import { SUGGESTIONS, type StreamEntry } from './sessionModel';
import ChatEventItem from './ChatEventItem';

type ChatTimelineProps = {
  session: Session; events: ApiEvent[]; streamEntries: Array<[string, StreamEntry]>; toolResults: Record<string, ApiEvent>;
  busy: boolean; cannotSend: boolean; sending: boolean; hasMore: boolean; loadingOlder: boolean; typing: boolean;
  onLoadOlder: () => void; onSuggestion: (text: string) => void; scrollRef: RefObject<HTMLDivElement | null>; onScroll: () => void;
};

export default function ChatTimeline(props: ChatTimelineProps) {
  const { session, events, streamEntries, toolResults, busy, cannotSend, sending, hasMore, loadingOlder, typing, onLoadOlder, onSuggestion, scrollRef, onScroll } = props;
  const hasConversation = events.length > 0 || streamEntries.length > 0;
  return (
          <div className="chat-scroll" ref={scrollRef} onScroll={onScroll} tabIndex={0} role="region" aria-label="会话消息">
            {hasMore ? <div className="load-older"><Button variant="ghost" size="sm" loading={loadingOlder} onClick={onLoadOlder}>加载更早历史</Button></div> : null}
            {!hasConversation ? (
              <div className="chat-welcome">
                <div className="chat-welcome-orb"><AgentGlyph icon={session._ui?.icon || session.agent?.icon} color={session._ui?.color || session.agent?.color} size="lg" /></div>
                <h2>今天想让 {session.agent?.name || '智能体'} 做什么？</h2>
                <p>它会在隔离的 Docker 沙箱里实际读写文件、运行命令，并且把每一步告诉你。</p>
                <div className="suggestion-list">
                  {SUGGESTIONS.map(s => <button key={s} type="button" className="suggestion" disabled={cannotSend || sending} onClick={() => onSuggestion(s)}>{s}<ArrowUpRight size={15} /></button>)}
                </div>
              </div>
            ) : (
              <div className="chat-timeline">
                {events.map(ev => <ChatEventItem key={ev.id} ev={ev} session={session} toolResults={toolResults} />)}


                {streamEntries.map(([sid, st]) => st.type === 'agent.thinking' ? (
                  <div className="chat-thinking" key={'thinking-' + sid}><span className="thinking-dots"><i /><i /><i /></span> 正在思考…</div>
                ) : (
                  <div className="chat-msg chat-msg-agent chat-streaming" key={'stream-' + sid}>
                    <div className="chat-avatar assistant-avatar"><AgentGlyph icon={session._ui?.icon || session.agent?.icon} color={session._ui?.color || session.agent?.color} size="sm" /></div>
                    <div className="chat-msg-main">
                      <div className="chat-meta"><span>{session.agent?.name || '智能体'}</span><span>正在输出</span></div>
                      <div className="chat-bubble agent-bubble markdown-body">
                        {st.text ? <ReactMarkdown remarkPlugins={[remarkGfm]}>{st.text}</ReactMarkdown> : <span className="thinking-dots"><i /><i /><i /></span>}
                        <span className="stream-caret" />
                      </div>
                    </div>
                  </div>
                ))}
                {!typing && busy ? <div className="chat-pending"><span className="thinking-dots"><i /><i /><i /></span> 等待智能体继续…</div> : null}
              </div>
            )}
          </div>
  );
}
