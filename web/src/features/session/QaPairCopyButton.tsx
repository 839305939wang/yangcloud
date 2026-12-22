import { useEffect, useRef, useState } from 'react';
import { Check, MessagesSquare } from 'lucide-react';
import { copyText } from '../../util';
import { renderQaShareText, type QaSharePair } from './qaShare';

/** Copy the paired loaded question and canonical answer on demand, even if the answer is folded. */
export default function QaPairCopyButton({ pair }: { pair: QaSharePair }) {
  const [done, setDone] = useState(false);
  const resetRef = useRef<number | null>(null);
  useEffect(() => () => { if (resetRef.current !== null) window.clearTimeout(resetRef.current); }, []);
  const handleCopy = async () => {
    const share = renderQaShareText(pair);
    if (!share || !await copyText(share)) return;
    setDone(true);
    if (resetRef.current !== null) window.clearTimeout(resetRef.current);
    resetRef.current = window.setTimeout(() => { resetRef.current = null; setDone(false); }, 1500);
  };
  return <button type="button" className="chat-question-pair" title="把这条提问和紧接着它的可读回答复制为纯文本；回答会去掉 Markdown 标记，不包含工具过程、思考或图片原图。" aria-label={done ? '已复制这一轮问答的纯文本' : '复制这一轮问答的纯文本，包含提问和这条回答'} onClick={handleCopy}>{done ? <Check size={13} aria-hidden="true" /> : <MessagesSquare size={13} aria-hidden="true" />}<span>{done ? '已复制' : '复制问答'}</span><span className="sr-only" role="status" aria-live="polite">{done ? '这一轮问答的纯文本已复制到剪贴板' : ''}</span></button>;
}