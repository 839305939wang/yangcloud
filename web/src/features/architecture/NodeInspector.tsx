import { ArrowDownLeft, ArrowUpRight, Clock, Network } from 'lucide-react';
import { LAYER_INFO, formatMs, type ArchitectureEdge, type ArchitectureNode, type ArchitectureSnapshot } from './model';

type NodeInspectorProps = { snapshot: ArchitectureSnapshot; selectedId: string | null; onSelect: (id: string) => void };

function EdgeList({ edges, nodes, direction, onSelect }: { edges: ArchitectureEdge[]; nodes: ArchitectureNode[]; direction: 'in' | 'out'; onSelect: (id: string) => void }) {
  if (!edges.length) return <p className="arch-empty-line">窗口内暂未观测到{direction === 'out' ? '出站' : '入站'}调用。</p>;
  const Arrow = direction === 'out' ? ArrowUpRight : ArrowDownLeft;
  return (
    <div className="arch-edge-list">
      {edges.map(edge => {
        const neighbourId = direction === 'out' ? edge.target : edge.source;
        const neighbour = nodes.find(node => node.id === neighbourId);
        const primary = edge.operations.slice().sort((a, b) => b.calls - a.calls)[0]?.operation || '已观测调用';
        return (
          <button key={edge.id} type="button" className="arch-edge-row" onClick={() => onSelect(neighbourId)} aria-label={`查看${neighbour?.label || neighbourId}：${edge.calls} 次调用，${edge.errors} 次错误，${edge.active} 个正在执行。主要操作：${primary}`}>
            <span className="arch-edge-arrow" aria-hidden="true"><Arrow size={14} /></span>
            <span className="arch-edge-main"><strong>{neighbour?.label || neighbourId}</strong><small>{primary}{edge.operations.length > 1 ? ' 等 ' + edge.operations.length + ' 种操作' : ''}</small></span>
            <span className="arch-edge-stats"><b>{edge.calls} 次</b><small>{edge.active > 0 ? edge.active + ' 执行中' : edge.errors > 0 ? edge.errors + ' 错误' : formatMs(edge.avg_ms)}</small></span>
          </button>
        );
      })}
    </div>
  );
}

export function NodeInspector({ snapshot, selectedId, onSelect }: NodeInspectorProps) {
  const node = snapshot.nodes.find(item => item.id === selectedId) || snapshot.nodes[0] || null;
  const outgoing = node ? snapshot.edges.filter(edge => edge.source === node.id && (edge.calls > 0 || edge.active > 0)) : [];
  const incoming = node ? snapshot.edges.filter(edge => edge.target === node.id && (edge.calls > 0 || edge.active > 0)) : [];
  return (
    <aside className="arch-panel arch-inspector" aria-labelledby="arch-inspector-title">
      <header className="arch-panel-head">
        <div><span className="arch-eyebrow">节点透视</span><h2 id="arch-inspector-title">职责与上下游</h2></div>
        {node ? <span className="arch-layer-tag" data-layer={node.layer}>{LAYER_INFO[node.layer].label}</span> : null}
      </header>
      {!node ? <p className="arch-empty-line">这个窗口里还没有观测到调用。发起一次会话或请求后，图会从真实调用中生长出来。</p> : (
        <>
          <div className="arch-profile">
            <span className="arch-profile-icon" data-layer={node.layer} aria-hidden="true"><Network size={20} /></span>
            <div><h3>{node.label}</h3><p>{node.role}</p></div>
          </div>
          <p className="arch-profile-detail">{node.detail}</p>
          <dl className="arch-kpi-grid">
            <div><dt>已完成</dt><dd>{node.calls}<small> 次</small></dd></div>
            <div><dt>正在执行</dt><dd>{node.active}<small> 个</small></dd></div>
            <div data-tone={node.errors > 0 ? 'error' : undefined}><dt>错误</dt><dd>{node.errors}<small> 次</small></dd></div>
            <div><dt>平均耗时</dt><dd>{node.calls > 0 ? formatMs(node.avg_ms) : '—'}</dd></div>
          </dl>
          {node.cancelled > 0 ? <p className="arch-cancelled-note">另有 {node.cancelled} 次调用被取消，不计入错误。</p> : null}
          {node.total !== null ? <div className="arch-inventory-fact"><span>{node.total_label}</span><strong>{node.total}</strong><small>当前工作区静态盘点 · 非调用计数</small></div> : null}
          <div className="arch-edge-groups">
            <section aria-labelledby="arch-outbound-title">
              <h4 id="arch-outbound-title"><ArrowUpRight size={13} aria-hidden="true" />出站到 <span>{outgoing.length} 个节点</span></h4>
              <EdgeList edges={outgoing} nodes={snapshot.nodes} direction="out" onSelect={onSelect} />
            </section>
            <section aria-labelledby="arch-inbound-title">
              <h4 id="arch-inbound-title"><ArrowDownLeft size={13} aria-hidden="true" />来自 <span>{incoming.length} 个上游</span></h4>
              <EdgeList edges={incoming} nodes={snapshot.nodes} direction="in" onSelect={onSelect} />
            </section>
          </div>
          <p className="arch-inspector-foot"><Clock size={12} aria-hidden="true" />仅记录节点、耗时与结果计数；不读取提示词、工具参数、返回内容或密钥。</p>
        </>
      )}
    </aside>
  );
}
