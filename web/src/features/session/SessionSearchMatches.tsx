import { LocateFixed } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { SessionSearchMatches, SessionSearchSnippet } from '../../types';
import { answerJumpHref } from './answerJump';

function Snippet({ item, sessionId, returnTo }: { item: SessionSearchSnippet; sessionId: string; returnTo?: string }) {
  const { excerpt } = item;
  const start = Number.isInteger(item.highlight_start) ? item.highlight_start : -1;
  const end = Number.isInteger(item.highlight_end) ? item.highlight_end : -1;
  const hasHighlight = start >= 0 && end <= excerpt.length && end > start;
  const target = item.role === 'user' ? '提问' : '回答';
  return (
    <Link className="session-match-link" to={answerJumpHref(sessionId, item.event_id)} state={returnTo ? { fromSessions: returnTo } : undefined} title={'在原会话中定位这条' + target} aria-label={'定位到这条' + target + '：' + excerpt}>
      <span className="session-match-role">{item.role === 'user' ? '你' : '智能体'}</span>
      <span className="session-match-text">
        {hasHighlight ? <>{excerpt.slice(0, start)}<mark>{excerpt.slice(start, end)}</mark>{excerpt.slice(end)}</> : excerpt}
      </span>
      <span className="session-match-go" aria-hidden="true"><LocateFixed size={12} /><span>定位</span></span>
    </Link>
  );
}

/** Search hits are plain text from the search index. Never render them as HTML. */
export default function SessionSearchMatches({ sessionId, matches, returnTo }: { sessionId: string; matches?: SessionSearchMatches; returnTo?: string }) {
  if (!matches || matches.items.length === 0 || matches.total <= 0) return null;
  const total = Math.max(matches.total, matches.items.length);
  return (
    <div className="session-row-matches" role="group" aria-label="命中消息，可点击定位到原消息">
      {matches.items.map(item => <Snippet item={item} sessionId={sessionId} returnTo={returnTo} key={item.event_id} />)}
      <span className="session-matches-summary">
        共 {total} 条消息命中{total > matches.items.length ? ' · 显示最新 ' + matches.items.length + ' 条' : ''} · 点击摘录定位
      </span>
    </div>
  );
}
