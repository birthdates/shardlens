import {
  STRATEGY_METADATA,
  type StrategyComparisonRow,
  type StrategyId
} from '../../core/index';

interface StrategyComparisonTableProps {
  rows: StrategyComparisonRow[];
  selectedStrategy: StrategyId;
  onSelectStrategy: (strategy: StrategyId) => void;
}

export function StrategyComparisonTable({
  rows,
  selectedStrategy,
  onSelectStrategy
}: StrategyComparisonTableProps) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Strategy</th>
            <th className="num">Lookup</th>
            <th className="num">Churn %</th>
            <th className="num">Moved</th>
            <th className="num">Skew</th>
            <th className="num">CV %</th>
            <th className="num">Jain</th>
            <th className="num">AZ Div</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const meta = STRATEGY_METADATA[row.strategy];
            const churn = row.diff?.churnPercent ?? 0;
            const moved = row.diff?.movedKeys ?? 0;
            const barColor =
              churn > 50
                ? 'var(--danger)'
                : churn > 25
                ? 'var(--warning)'
                : 'var(--success)';

            return (
              <tr
                key={row.strategy}
                className={row.strategy === selectedStrategy ? 'selected-row' : undefined}
                onClick={() => onSelectStrategy(row.strategy)}
              >
                <td>
                  <div style={{ fontWeight: 600 }}>{meta.label}</div>
                </td>
                <td className="num muted">{meta.timeComplexity}</td>
                <td className="num">
                  <span style={{ marginRight: 8 }}>
                    {row.diff ? `${churn.toFixed(1)}%` : '—'}
                  </span>
                  {row.diff && (
                    <span className="mini-bar-track">
                      <span
                        className="mini-bar-fill"
                        style={{
                          width: `${Math.min(100, churn).toFixed(1)}%`,
                          background: barColor
                        }}
                      />
                    </span>
                  )}
                </td>
                <td className="num">{row.diff ? moved.toLocaleString() : '—'}</td>
                <td
                  className="num"
                  style={{
                    color:
                      row.metrics.skewFactor > 1.35
                        ? 'var(--danger)'
                        : row.metrics.skewFactor > 1.15
                        ? 'var(--warning)'
                        : 'var(--success)'
                  }}
                >
                  {row.metrics.skewFactor.toFixed(2)}x
                </td>
                <td className="num">{(row.metrics.cv * 100).toFixed(1)}%</td>
                <td className="num">{row.metrics.jainFairness.toFixed(3)}</td>
                <td className="num">{row.metrics.zoneDiversityScore.toFixed(0)}%</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
