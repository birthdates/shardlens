import { ArrowRight } from 'lucide-react';
import type { MigrationDiff } from '../../core/index';

interface MigrationPanelProps {
  diff: MigrationDiff | null;
  lastActionLabel: string | null;
}

export function MigrationPanel({ diff, lastActionLabel }: MigrationPanelProps) {
  if (!diff || !lastActionLabel) {
    return (
      <div className="muted" style={{ fontSize: 12.5 }}>
        Trigger a topology change (add node, drain node, AZ outage, or weight change) to measure
        exact key churn, amplification over the theoretical minimum, and top migration flows.
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <span className="badge accent">{lastActionLabel}</span>
        <span className="mono" style={{ fontSize: 12 }}>
          <strong>{diff.movedKeys.toLocaleString()}</strong> / {diff.totalKeys.toLocaleString()} keys moved (
          <strong>{diff.churnPercent.toFixed(1)}%</strong>)
        </span>
      </div>

      {diff.edges.length === 0 ? (
        <div className="muted" style={{ fontSize: 12 }}>
          Zero keys changed primary ownership on this operation.
        </div>
      ) : (
        <div className="edge-list">
          {diff.edges.slice(0, 6).map((edge, idx) => (
            <div key={`${edge.from}-${edge.to}-${idx}`} className="edge-row">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span>{edge.from}</span>
                <ArrowRight size={12} color="#64748b" />
                <span style={{ color: 'var(--accent)' }}>{edge.to}</span>
              </span>
              <span>{edge.count.toLocaleString()} keys</span>
            </div>
          ))}
        </div>
      )}

      {diff.theoreticalMinPercent > 0 && (
        <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }} className="mono">
          Theoretical min: {diff.theoreticalMinPercent.toFixed(1)}% · Amplification:{' '}
          <strong
            style={{
              color:
                diff.amplification <= 1.25
                  ? 'var(--success)'
                  : diff.amplification <= 2
                  ? 'var(--warning)'
                  : 'var(--danger)'
            }}
          >
            {diff.amplification.toFixed(2)}x
          </strong>
        </div>
      )}
    </div>
  );
}
