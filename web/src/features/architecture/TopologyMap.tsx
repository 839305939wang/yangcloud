import { useMemo, type CSSProperties } from 'react';
import { MousePointer2, Radio } from 'lucide-react';
import { CANVAS, LAYER_INFO, formatMs, nodePosition, type ArchitectureEdge, type ArchitectureLayer, type ArchitectureNode } from './model';

type Point = { x: number; y: number };
type TopologyMapProps = { nodes: ArchitectureNode[]; edges: ArchitectureEdge[]; selectedId: string | null; onSelect: (id: string) => void; windows: { seconds: number; label: string }[]; windowSeconds: number; onWindowChange: (seconds: number) => void };

const LAYERS: ArchitectureLayer[] = ['access', 'orchestration', 'execution', 'dependency', 'external'];
const LAYER_COLORS: Record<ArchitectureLayer, string> = { access: '#73b8e6', orchestration: '#b7d95c', execution: '#65cba6', dependency: '#74cdd6', external: '#f0b26b' };

function geometry(from: Point, to: Point) {
  const dx = Math.max(36, Math.abs(to.x - from.x) * 0.46);
  return { d: `M ${from.x} ${from.y} C ${from.x + dx} ${from.y}, ${to.x - dx} ${to.y}, ${to.x} ${to.y}` };
}

export function TopologyMap({ nodes, edges, selectedId, onSelect, windows, windowSeconds, onWindowChange }: TopologyMapProps) {
  const positions = useMemo(() => new Map(nodes.map(node => [node.id, nodePosition(node.id)])), [nodes]);
  const neighbours = useMemo(() => {
    const ids = new Set<string>();
    if (!selectedId) return ids;
    for (const edge of edges) { if (edge.source === selectedId) ids.add(edge.target); if (edge.target === selectedId) ids.add(edge.source); }
    return ids;
  }, [edges, selectedId]);

  return (
    <section className="arch-stage" aria-labelledby="arch-topology-title">
      <header className="arch-stage-head">
        <div>
          <div className="arch-kicker"><span className="arch-live-dot" aria-hidden="true" />LIVE · 实时调用拓扑</div>
          <h2 id="arch-topology-title">从入口到模型服务商的真实路径</h2>
          <p>只点亮实际观测到的节点与有向边；数字是已完成调用，错误与取消单独计数。</p>
        </div>
        <div className="arch-stage-tools">
          <div className="arch-window-picker" role="group" aria-label="架构观测窗口">
            {windows.map(item => <button key={item.seconds} type="button" aria-pressed={item.seconds === windowSeconds} onClick={() => onWindowChange(item.seconds)}>{item.label}</button>)}
          </div>
          <span className="arch-sample-note"><Radio size={11} aria-hidden="true" />每 4 秒采样</span>
        </div>
      </header>
      <div className="arch-viewport" role="region" aria-label="架构拓扑画布，可横向滚动" tabIndex={0}>
        <div className="arch-canvas">
          <div className="arch-lanes" aria-hidden="true">
            {LAYERS.map((layer, index) => <span key={layer} className="arch-lane" style={{ left: (index * 20) + '%', width: '20%', color: LAYER_COLORS[layer] }}><b>{LAYER_INFO[layer].index}</b> {LAYER_INFO[layer].label}</span>)}
          </div>
          <svg className="arch-wires" viewBox={`0 0 ${CANVAS.width} ${CANVAS.height}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
            <defs>
              <linearGradient id="arch-wire-flow" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#69b89a" /><stop offset="1" stopColor="#d7f16e" /></linearGradient>
            </defs>
            {edges.map((edge, index) => {
              const from = positions.get(edge.source); const to = positions.get(edge.target); if (!from || !to) return null;
              const incident = !selectedId || edge.source === selectedId || edge.target === selectedId;
              const hasError = edge.errors > 0 || edge.cancelled > 0;
              const duration = (edge.active ? 0.72 : Math.max(0.95, 2.1 - Math.min(10, edge.calls) * 0.1)) + (index % 4) * 0.09;
              return (
                <g key={edge.id} className={'arch-wire' + (incident ? '' : ' is-dim') + (selectedId && incident ? ' is-focus' : '') + (edge.active ? ' is-active' : '') + (hasError && !edge.errors ? ' is-cancelled' : '') + (edge.errors ? ' is-error' : '')}>
                  <path className="arch-wire-base" d={geometry(from, to).d} />
                  <path className="arch-wire-flow" d={geometry(from, to).d} pathLength={100} style={{ animationDuration: duration.toFixed(2) + 's', animationDelay: '-' + ((index * 0.37) % duration).toFixed(2) + 's' }} />
                </g>
              );
            })}
          </svg>
          {nodes.map(node => {
            const point = positions.get(node.id); if (!point) return null;
            const selected = node.id === selectedId; const related = !!selectedId && !selected && neighbours.has(node.id);
            const state = node.errors > 0 ? 'error' : node.active > 0 ? 'active' : 'ok';
            const style = { left: (point.x / CANVAS.width * 100) + '%', top: (point.y / CANVAS.height * 100) + '%' } as CSSProperties;
            return (
              <button key={node.id} type="button" className={'arch-node' + (selected ? ' is-selected' : '') + (related ? ' is-related' : '') + (selectedId && !selected && !related ? ' is-dim' : '')} style={style} aria-pressed={selected} data-layer={node.layer} data-state={state}
                aria-label={`${node.label}（${node.role}），${LAYER_INFO[node.layer].label}。${node.calls} 次已完成调用，${node.active} 个正在执行${node.errors ? '，' + node.errors + ' 次错误' : ''}。选择查看连接与职责。`} onClick={() => onSelect(node.id)}>
                <span className="arch-node-top"><span className="arch-node-dot" aria-hidden="true" /><span className="arch-node-label">{node.label}</span>{node.active > 0 ? <span className="arch-node-active">{node.active} 活跃</span> : null}</span>
                <span className="arch-node-role">{node.role}</span>
                <span className="arch-node-meta"><span>{node.calls} 次调用</span>{node.errors > 0 ? <span className="arch-node-err">{node.errors} 错误</span> : null}<span>{node.calls > 0 ? formatMs(node.avg_ms) : '等待完成'}</span></span>
              </button>
            );
          })}
        </div>
      </div>
      <footer className="arch-stage-foot">
        <span><MousePointer2 size={12} aria-hidden="true" />选择节点，聚焦其上下游并读取实时明细</span>
        <div className="arch-legend" role="group" aria-label="图例">
          <span><i className="arch-legend-flow" aria-hidden="true" />流动方向即调用方向</span>
          <span><i className="arch-legend-node" aria-hidden="true" />节点计数实时</span>
          <span><i className="arch-legend-error" aria-hidden="true" />错误边</span>
        </div>
      </footer>
    </section>
  );
}
