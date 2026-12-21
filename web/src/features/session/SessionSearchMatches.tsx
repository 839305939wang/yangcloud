import type { SessionSearchMatches, SessionSearchSnippet } from '../../types';

function Snippet({ item }: { item: SessionSearchSnippet }) {
  const { excerpt } = item;
  const start = Number.isInteger(item.highlight_start) ? item.highlight_start : -1;
  const end = Number.isInteger(item.highlight_end) ? item.highlight_end : -1;
  const hasHighlight = start >= 0 && end <= excerpt.length && end > start;
  return (
    <div className="session-match">
      <span className="session-match-role">{item.role === 'user' ? '你' : '智能体'}</span>
      <span className="session-match-text">
        {hasHighlight ? <>{excerpt.slice(0, start)}<mark>{excerpt.slice(start, end)}</mark>{excerpt.slice(end)}</> : excerpt}
      </span>
    </div>
  );
}

/** Search hits are plain text from the search index. Never render them as HTML. */
export default function SessionSearchMatches({ matches }: { matches?: SessionSearchMatches }) {
  if (!matches || matches.items.length === 0 || matches.total <= 0) return null;
  const total = Math.max(matches.total, matches.items.length);
  return (
    <div className="session-row-matches">
      {matches.items.map(item => <Snippet item={item} key={item.event_id} />)}
      <span className="session-matches-summary">
        共 {total} 条消息命中{total > matches.items.length ? ' · 显示最新 ' + matches.items.length + ' 条' : ''}
      </span>
    </div>
  );
}
