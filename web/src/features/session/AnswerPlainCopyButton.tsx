import { useEffect, useRef, useState } from 'react';
import { Check, FileText } from 'lucide-react';
import { copyText } from '../../util';
import { answerPlainText } from './answerPlainText';

/** Copy a readable projection, computed from the canonical answer even while its long body is folded. */
export default function AnswerPlainCopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  const resetRef = useRef<number | null>(null);
  useEffect(() => () => { if (resetRef.current !== null) window.clearTimeout(resetRef.current); }, []);
  const handleCopy = async () => {
    const plain = answerPlainText(text);
    if (!plain || !await copyText(plain)) return;
    setDone(true);
    if (resetRef.current !== null) window.clearTimeout(resetRef.current);
    resetRef.current = window.setTimeout(() => { resetRef.current = null; setDone(false); }, 1500);
  };
  return <button type="button" className="chat-answer-plain" title="复制为可直接粘贴的纯文本：去掉 Markdown 标记，表格以制表符分列；不改动原回答。" aria-label={done ? '已复制这条回答的纯文本' : '复制这条回答的纯文本，不含 Markdown 标记'} onClick={handleCopy}>{done ? <Check size={13} aria-hidden="true" /> : <FileText size={13} aria-hidden="true" />}<span>{done ? '已复制' : '纯文本'}</span><span className="sr-only" role="status" aria-live="polite">{done ? '回答的纯文本已复制到剪贴板' : ''}</span></button>;
}
