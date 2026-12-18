import { useMemo } from 'react';
import {
  formatHex32,
  type ClusterNode,
  type PlacementResult,
  type RingArc,
  type VirtualNode
} from '../../core/index';

interface HashRingSvgProps {
  nodes: ClusterNode[];
  arcs: RingArc[];
  virtualNodes: VirtualNode[];
  placements: PlacementResult[];
  inspectedPlacement: PlacementResult | null;
  strategyLabel: string;
  onSelectKey?: (key: string) => void;
}

const SIZE = 460;
const CX = SIZE / 2;
const CY = SIZE / 2;
const OUTER_R = 178;
const INNER_R = 152;
const DOT_R = 132;

function polar(fraction: number, radius: number): [number, number] {
  const angle = fraction * Math.PI * 2 - Math.PI / 2;
  return [CX + radius * Math.cos(angle), CY + radius * Math.sin(angle)];
}

function describeArc(startFrac: number, endFrac: number, radius: number): string {
  let span = endFrac - startFrac;
  if (span <= 0) return '';
  if (span >= 0.9999) span = 0.9999;
  const [x1, y1] = polar(startFrac, radius);
  const [x2, y2] = polar(startFrac + span, radius);
  const largeArc = span > 0.5 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

export function HashRingSvg({
  nodes,
  arcs,
  virtualNodes,
  placements,
  inspectedPlacement,
  strategyLabel,
  onSelectKey
}: HashRingSvgProps) {
  const colorById = useMemo(() => {
    const map = new Map<string, string>();
    for (const n of nodes) map.set(n.id, n.color);
    return map;
  }, [nodes]);

  const sampleDots = useMemo(() => {
    const limit = 180;
    const step = Math.max(1, Math.floor(placements.length / limit));
    const sampled: PlacementResult[] = [];
    for (let i = 0; i < placements.length && sampled.length < limit; i += step) {
      sampled.push(placements[i]);
    }
    return sampled;
  }, [placements]);

  const tickNodes = useMemo(() => {
    if (virtualNodes.length <= 240) return virtualNodes;
    const step = Math.ceil(virtualNodes.length / 240);
    return virtualNodes.filter((_, i) => i % step === 0);
  }, [virtualNodes]);

  const activeCount = nodes.filter((n) => n.active && n.weight > 0).length;
  const inspectedAngle = inspectedPlacement ? inspectedPlacement.ringPosition : null;
  const inspectedPoint = inspectedAngle !== null ? polar(inspectedAngle, INNER_R) : null;
  const inspectedOuter = inspectedAngle !== null ? polar(inspectedAngle, OUTER_R + 18) : null;
  const primaryColor =
    inspectedPlacement && inspectedPlacement.primary
      ? colorById.get(inspectedPlacement.primary) ?? '#38bdf8'
      : '#38bdf8';

  return (
    <div className="ring-wrap">
      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="ring-svg"
        role="img"
        aria-label={`${strategyLabel} hash ring visualization`}
      >
        <defs>
          <radialGradient id="ringCenterGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#1e293b" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#090d14" stopOpacity="0" />
          </radialGradient>
        </defs>

        <circle cx={CX} cy={CY} r={118} fill="url(#ringCenterGlow)" />

        {/* Subtle degree guide rings */}
        <circle cx={CX} cy={CY} r={OUTER_R + 10} fill="none" stroke="#1e293b" strokeWidth="1" strokeDasharray="3 5" />
        <circle cx={CX} cy={CY} r={DOT_R} fill="none" stroke="#1e293b" strokeWidth="1" strokeOpacity="0.55" />

        {/* Hex boundary labels */}
        <text x={CX} y={24} textAnchor="middle" fill="#64748b" fontSize="10" fontFamily="var(--font-mono)">
          0x00000000
        </text>
        <text x={SIZE - 12} y={CY + 4} textAnchor="end" fill="#64748b" fontSize="10" fontFamily="var(--font-mono)">
          0x4000
        </text>
        <text x={CX} y={SIZE - 12} textAnchor="middle" fill="#64748b" fontSize="10" fontFamily="var(--font-mono)">
          0x80000000
        </text>
        <text x={12} y={CY + 4} textAnchor="start" fill="#64748b" fontSize="10" fontFamily="var(--font-mono)">
          0xC000
        </text>

        {/* Ownership arcs */}
        {arcs.map((arc, idx) => {
          const stroke = colorById.get(arc.nodeId) ?? '#64748b';
          const d = describeArc(arc.angleStart, arc.angleEnd, (OUTER_R + INNER_R) / 2);
          if (!d) return null;
          return (
            <path
              key={`${arc.nodeId}-${idx}`}
              d={d}
              fill="none"
              stroke={stroke}
              strokeWidth={OUTER_R - INNER_R}
              strokeOpacity="0.72"
            />
          );
        })}

        {/* Virtual node ticks */}
        {tickNodes.map((vn, idx) => {
          const frac = vn.hash / 0x100000000;
          const [x1, y1] = polar(frac, OUTER_R + 1);
          const [x2, y2] = polar(frac, OUTER_R + 8);
          return (
            <line
              key={`tick-${idx}`}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={colorById.get(vn.nodeId) ?? '#94a3b8'}
              strokeWidth="1.2"
              strokeOpacity="0.85"
            />
          );
        })}

        {/* Sample routed keys */}
        {sampleDots.map((p, idx) => {
          const [x, y] = polar(p.ringPosition, DOT_R - (idx % 3) * 8);
          const color = colorById.get(p.primary) ?? '#94a3b8';
          const isInspected = inspectedPlacement?.key === p.key;
          return (
            <circle
              key={`dot-${idx}`}
              cx={x}
              cy={y}
              r={isInspected ? 4.5 : 2.3}
              fill={color}
              fillOpacity={isInspected ? 1 : 0.78}
              stroke={isInspected ? '#fff' : 'none'}
              strokeWidth={isInspected ? 1.5 : 0}
              style={{ cursor: onSelectKey ? 'pointer' : 'default' }}
              onClick={() => onSelectKey?.(p.key)}
            >
              <title>{`${p.key} → ${p.primary} (${formatHex32(p.keyHash)})`}</title>
            </circle>
          );
        })}

        {/* Inspected key ray */}
        {inspectedPoint && inspectedOuter && (
          <g>
            <line
              x1={CX}
              y1={CY}
              x2={inspectedOuter[0]}
              y2={inspectedOuter[1]}
              stroke={primaryColor}
              strokeWidth="1.6"
              strokeDasharray="4 3"
              strokeOpacity="0.9"
            />
            <circle
              cx={inspectedPoint[0]}
              cy={inspectedPoint[1]}
              r="5.5"
              fill={primaryColor}
              stroke="#ffffff"
              strokeWidth="2"
            />
          </g>
        )}

        {/* Center readout */}
        <circle cx={CX} cy={CY} r="68" fill="#0b111b" stroke="#1e293b" strokeWidth="1" />
        <text
          x={CX}
          y={CY - 16}
          textAnchor="middle"
          fill="#64748b"
          fontSize="10"
          letterSpacing="0.08em"
          fontFamily="var(--font-sans)"
        >
          ACTIVE RING
        </text>
        <text
          x={CX}
          y={CY + 8}
          textAnchor="middle"
          fill="#f1f5f9"
          fontSize="20"
          fontWeight="700"
          fontFamily="var(--font-mono)"
        >
          {activeCount} nodes
        </text>
        <text
          x={CX}
          y={CY + 28}
          textAnchor="middle"
          fill="#94a3b8"
          fontSize="11"
          fontFamily="var(--font-mono)"
        >
          {virtualNodes.length} tokens
        </text>
        {inspectedPlacement && (
          <text
            x={CX}
            y={CY + 46}
            textAnchor="middle"
            fill={primaryColor}
            fontSize="10"
            fontFamily="var(--font-mono)"
          >
            → {inspectedPlacement.primary}
          </text>
        )}
      </svg>

      <div className="ring-legend">
        {nodes.map((node) => (
          <span
            key={node.id}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              opacity: node.active ? 1 : 0.4
            }}
          >
            <span className="dot" style={{ background: node.color }} />
            <span className="mono">{node.id}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
