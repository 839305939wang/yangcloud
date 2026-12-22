import { ArrowRight, CornerDownRight } from 'lucide-react';
import { Button } from '../../components';
import type { ContinuationOffer as ContinuationOfferState } from './continuationModel';

type Props = { offer: ContinuationOfferState; sending: boolean; onContinue: () => void };

export default function ContinuationOffer({ offer, sending, onContinue }: Props) {
  const stopsBySteps = offer.kind === 'steps';
  return (
    <section className="continuation-offer" aria-labelledby="continuation-offer-title">
      <div className="continuation-offer-icon" aria-hidden="true"><CornerDownRight size={19} /></div>
      <div className="continuation-offer-copy">
        <strong id="continuation-offer-title" className="continuation-offer-title">{stopsBySteps ? '想继续核实或推进吗？' : '还想从这里接着写吗？'}</strong>
        <p>{stopsBySteps ? '本轮因为模型调用步数达到上限，先给出了上面的答复。可以接着这次会话的上下文再推进一轮。' : '本轮回复达到了输出长度上限，上面的内容到此结束。可以接着这次会话的上下文继续写。'}</p>
        <p className="continuation-offer-meta">继续会发送一条新消息并开始新回合，可能产生模型或工具费用。</p>
      </div>
      <Button variant="primary" size="sm" loading={sending} onClick={onContinue}>继续推进 <ArrowRight size={15} aria-hidden="true" /></Button>
    </section>
  );
}
