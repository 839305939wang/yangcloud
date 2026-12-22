import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

// Horizontal scrolling code needs a keyboard focus stop. ReactMarkdown passes its
// syntax-tree node separately; do not forward that non-DOM prop to the element.
const components: Components = {
  pre: ({ node: _node, ...props }) => <pre {...props} tabIndex={0} />,
};

export default function MarkdownBody({ children }: { children: string }) {
  return <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>{children}</ReactMarkdown>;
}
