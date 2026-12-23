import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { CopyButton } from '../../components';
import { answerCodeBlock } from './answerCopy';
import { remarkNormalizeHeadingOrder } from './markdownHeadings';

// Horizontal scrolling code needs a keyboard focus stop. ReactMarkdown passes its
// syntax-tree node separately; do not forward that non-DOM prop to the element.
const components: Components = {
  // A wide GFM table scrolls inside its answer rather than being clipped or squeezed into
  // the bubble. The named, focusable scroll region lets keyboard users reach hidden columns.
  table: ({ node: _node, children, ...props }) => (
    <div className="markdown-table-scroll" role="region" aria-label="回答中的数据表格，可横向滚动" tabIndex={0}>
      <table {...props}>{children}</table>
    </div>
  ),
  pre: ({ node: _node, children, ...props }) => {
    const { code, language } = answerCodeBlock(children);
    const label = language ? language + ' 代码块' : '代码块';
    return <div className="markdown-code-block">
      <div className="markdown-code-bar"><span>{language || '代码'}</span>{code ? <CopyButton text={code} label="复制代码" ariaLabel={language ? '复制 ' + language + ' 代码' : '复制代码'} /> : null}</div>
      <pre {...props} role="group" aria-label={label} tabIndex={0}>{children}</pre>
    </div>;
  },
};

export default function MarkdownBody({ children }: { children: string }) {
  return <ReactMarkdown remarkPlugins={[remarkGfm, remarkNormalizeHeadingOrder]} components={components}>{children}</ReactMarkdown>;
}
