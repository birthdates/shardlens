import type { ClusterNode, NodeLoadStats } from '../../core/index';

interface LoadBarChartProps {
  stats: NodeLoadStats[];
  nodes: ClusterNode[];
}

export function LoadBarChart({ stats, nodes }: LoadBarChartProps) {
  const colorById = new Map(nodes.map((n) => [n.id, n.color]));
  const maxVal = Math.max(
    1,
    ...stats.map((s) => Math.max(s.count, s.ideal))
  );

  return (
    <div className="bar-list">
      {stats.map((stat) => {
        const fillPct = (stat.count / maxVal) * 100;
        const idealPct = (stat.ideal / maxVal) * 100;
        const color = colorById.get(stat.nodeId) ?? '#38bdf8';
        const deltaSign = stat.deltaPercent > 0 ? '+' : '';
        const isHot = stat.active && stat.ratioToIdeal > 1.25;

        return (
          <div
            key={stat.nodeId}
            className="bar-item"
            style={{ opacity: stat.active ? 1 : 0.45 }}
          >
            <div className="bar-meta">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span className="dot" style={{ background: color }} />
                <span className="mono" style={{ fontWeight: 600 }}>
                  {stat.nodeId}
                </span>
                <span className="node-zone">{stat.zone}</span>
                {stat.weight !== 1 && (
                  <span className="badge">w={stat.weight}</span>
                )}
              </span>
              <span className="mono" style={{ fontSize: 11.5 }}>
                <strong>{stat.count.toLocaleString()}</strong>{' '}
                <span
                  style={{
                    color: !stat.active
                      ? 'var(--text-muted)'
                      : isHot
                      ? 'var(--danger)'
                      : Math.abs(stat.deltaPercent) <= 8
                      ? 'var(--success)'
                      : 'var(--warning)'
                  }}
                >
                  ({stat.active ? `${deltaSign}${stat.deltaPercent.toFixed(1)}%` : 'offline'})
                </span>
              </span>
            </div>
            <div className="bar-track">
              <div
                className="bar-fill"
                style={{
                  width: `${Math.min(100, fillPct).toFixed(2)}%`,
                  background: isHot ? 'var(--danger)' : color,
                  opacity: 0.88
                }}
              />
              {stat.active && (
                <div
                  className="bar-ideal"
                  style={{ left: `${Math.min(100, idealPct).toFixed(2)}%` }}
                  title={`Ideal load: ${Math.round(stat.ideal).toLocaleString()} keys`}
                />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
