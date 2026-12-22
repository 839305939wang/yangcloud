import { isValidElement, type ReactNode } from 'react';

export type AnswerCodeBlock = { code: string; language: string | null };

/** Read the code text and optional fence language that ReactMarkdown put under <pre>. */
export function answerCodeBlock(children: ReactNode): AnswerCodeBlock {
  let code = '';
  let language: string | null = null;
  const visit = (node: ReactNode | unknown): void => {
    if (typeof node === 'string' || typeof node === 'number') { code += String(node); return; }
    if (Array.isArray(node)) { for (const item of node) visit(item); return; }
    if (!isValidElement(node)) return;
    const props = node.props as { className?: unknown; children?: unknown };
    if (language === null && typeof props.className === 'string') {
      const match = props.className.match(/(?:^|\s)language-([^\s]+)/);
      if (match) language = match[1];
    }
    visit(props.children);
  };
  visit(children);
  return { code, language };
}
