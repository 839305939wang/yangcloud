import { useId, useState } from 'react';
import { ArrowUpRight, FileText, Globe, Search } from 'lucide-react';
import { MAX_VISIBLE_WEB_SOURCES, webSourceSummary, type TurnWebSources, type WebSource } from './webSources';

function SourceCard({ source }: { source: WebSource }) {
  const original = source.kind === 'original';
  const kindLabel = original ? '已读原文' : '仅搜索摘要';
  return (
    <a
      className={'web-source is-' + source.kind}
      href={source.url}
      target="_blank"
      rel="noopener noreferrer nofollow"
      aria-label={kindLabel + '：' + source.title + '，来源 ' + source.domain + '，在新标签页打开'}
      title={'在新标签页打开 ' + source.url}
    >
      <span className="web-source-top">
        <span className="web-source-kind">{original ? <FileText size={11} aria-hidden="true" /> : <Search size={11} aria-hidden="true" />}{kindLabel}</span>
        <span className="web-source-domain">{source.domain}</span>
      </span>
      <span className="web-source-title">{source.title}</span>
      <ArrowUpRight className="web-source-open" size={15} aria-hidden="true" />
    </a>
  );
}

export default function AnswerWebSources({ data }: { data: TurnWebSources }) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  if (!data.sources.length) return null;
  const visible = expanded ? data.sources : data.sources.slice(0, MAX_VISIBLE_WEB_SOURCES);
  const more = data.sources.length - MAX_VISIBLE_WEB_SOURCES;
  return (
    <div className="chat-web-sources" role="group" aria-label="本轮联网资料来源">
      <div className="web-sources-head">
        <strong className="web-sources-title"><Globe size={14} aria-hidden="true" />本轮联网资料</strong>
        <span className="web-sources-counts">{webSourceSummary(data)}</span>
      </div>
      <p className="web-sources-note">按工具成功记录整理，不代表回答已逐条引用。点击在新标签页打开；搜索摘要不等于已读原文。</p>
      <div id={listId} className="web-sources-list">
        {visible.map(source => <SourceCard key={source.url} source={source} />)}
      </div>
      {more > 0 ? (
        <button type="button" className="web-sources-toggle" aria-expanded={expanded} aria-controls={listId} onClick={() => setExpanded(value => !value)}>
          {expanded ? '收起来源' : '展开其余 ' + more + ' 条来源'}
        </button>
      ) : null}
      {data.omitted > 0 ? <p className="web-sources-truncated">另有 {data.omitted} 个不同来源超出显示上限，未在此展开。</p> : null}
    </div>
  );
}
