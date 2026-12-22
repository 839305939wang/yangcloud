import { ArrowUpRight, Search } from 'lucide-react';
import { Button, Modal } from '../../components';
import { FIND_QUERY_MAX, type ConversationFindResult } from './conversationFind';

type Props = { open: boolean; messageCount: number; query: string; result: ConversationFindResult; onQueryChange: (value: string) => void; onClose: () => void; onJump: (messageId: string) => void };

export default function SessionFindDialog({ open, messageCount, query, result, onQueryChange, onClose, onJump }: Props) {
  const hasQuery = result.query.length > 0;
  return <Modal open={open} onClose={onClose} title="查找对话" size="md" className="session-find-dialog"
    subtitle="在当前已加载的提问与可读回答中查找字面文字，再回到对应消息。"
    footer={<Button type="button" variant="secondary" onClick={onClose}>关闭</Button>}>
    <div className="find-field">
      <Search size={16} aria-hidden="true" />
      <input type="search" value={query} maxLength={FIND_QUERY_MAX} onChange={event => onQueryChange(event.target.value)} placeholder="输入关键词，例如：交付、预算、报告…" aria-label="查找已加载的提问与回答" aria-describedby="find-scope-hint" autoFocus />
    </div>
    <p id="find-scope-hint" className="find-scope">只查已加载的规范文字提问与可读回答；不搜工具、思考、未发送草稿、隐藏的异常输出或更早的未加载历史。不区分英文字母大小写，按字面文字匹配。</p>
    <p className="find-summary" role="status" aria-live="polite">
      {!hasQuery ? '在这段会话中，当前有 ' + messageCount + ' 条文字提问或回答可查找。'
        : result.messageCount === 0 ? '没有找到“' + result.query + '”。可以换一个更短的词。'
        : '找到 ' + result.totalMatches + ' 处文字匹配，来自 ' + result.messageCount + ' 条消息。' + (result.limited ? '当前只列出前 ' + result.matches.length + ' 条命中的消息，可换更具体的词缩小范围。' : '')}
    </p>
    {hasQuery && result.matches.length > 0 ? <ol className="find-results" aria-label="匹配的会话消息">
      {result.matches.map(match => {
        const preview = match.excerpts[0].segments.map(part => part.text).join('').slice(0, 120);
        return <li key={match.messageId}>
          <button type="button" className="find-result" onClick={() => onJump(match.messageId)} aria-label={'定位' + match.label + '：' + preview}>
            <span className="find-result-head"><span className={'find-role is-' + match.role}>{match.label}</span><span className="find-jump">定位 <ArrowUpRight size={14} aria-hidden="true" /></span></span>
            {match.excerpts.map((excerpt, index) => <span className="find-excerpt" key={index}>
              {excerpt.beforeEllipsis ? <span aria-hidden="true">…</span> : null}
              {excerpt.segments.map((part, i) => part.hit ? <mark key={i}>{part.text}</mark> : <span key={i}>{part.text}</span>)}
              {excerpt.afterEllipsis ? <span aria-hidden="true">…</span> : null}
            </span>)}
          </button>
        </li>;
      })}
    </ol> : null}
  </Modal>;
}
