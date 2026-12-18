import { useMemo, useState } from 'react';
import {
  Activity,
  GitCompare,
  Plus,
  Power,
  RotateCcw,
  Search,
  Server,
  Trash2,
  Zap
} from 'lucide-react';
import {
  ALL_STRATEGIES,
  STRATEGY_METADATA,
  addClusterNode,
  compareStrategies,
  createDefaultCluster,
  createDefaultRouterConfig,
  createRouter,
  formatHex32,
  generateWorkload,
  inspectKeyAcrossStrategies,
  type ClusterNode,
  type HashAlgorithm,
  type RouterConfig,
  type StrategyId,
  type WorkloadConfig,
  type WorkloadPattern
} from '../core/index';
import { HashRingSvg } from './components/HashRingSvg';
import { LoadBarChart } from './components/LoadBarChart';
import { MigrationPanel } from './components/MigrationPanel';
import { StrategyComparisonTable } from './components/StrategyComparisonTable';

const INITIAL_WORKLOAD: WorkloadConfig = {
  pattern: 'uniform',
  keyCount: 5000,
  zipfExponent: 1.15,
  tenantCount: 40,
  seed: 42,
  customKeys: ['user:1001', 'user:1002', 'session:alpha', 'order:99812']
};

export function App() {
  const [nodes, setNodes] = useState<ClusterNode[]>(() => createDefaultCluster());
  const [previousNodes, setPreviousNodes] = useState<ClusterNode[] | null>(null);
  const [lastActionLabel, setLastActionLabel] = useState<string | null>(null);
  const [config, setConfig] = useState<RouterConfig>(() => createDefaultRouterConfig());
  const [workload, setWorkload] = useState<WorkloadConfig>(INITIAL_WORKLOAD);
  const [lookupKey, setLookupKey] = useState('user:42891');
  const [customText, setCustomText] = useState(INITIAL_WORKLOAD.customKeys.join('\n'));

  const keys = useMemo(() => generateWorkload(workload), [workload]);

  const comparisonRows = useMemo(
    () => compareStrategies(nodes, previousNodes, keys, config),
    [nodes, previousNodes, keys, config]
  );

  const selectedRow = useMemo(
    () => comparisonRows.find((r) => r.strategy === config.strategy) ?? comparisonRows[0],
    [comparisonRows, config.strategy]
  );

  const activeRouter = useMemo(() => createRouter(nodes, config), [nodes, config]);
  const activePlacements = useMemo(() => activeRouter.routeBatch(keys), [activeRouter, keys]);
  const activeArcs = useMemo(() => activeRouter.getRingArcs(), [activeRouter]);
  const activeVnodes = useMemo(() => activeRouter.getVirtualNodes(), [activeRouter]);

  const lookupAcrossAll = useMemo(
    () => (lookupKey.trim() ? inspectKeyAcrossStrategies(lookupKey.trim(), nodes, config) : []),
    [lookupKey, nodes, config]
  );

  const inspectedPlacement = useMemo(() => {
    const entry = lookupAcrossAll.find((e) => e.strategy === config.strategy);
    return entry ? entry.result : null;
  }, [lookupAcrossAll, config.strategy]);

  const selectedMeta = STRATEGY_METADATA[config.strategy];

  function commitTopology(next: ClusterNode[], label: string) {
    setPreviousNodes(nodes);
    setNodes(next);
    setLastActionLabel(label);
  }

  function handleAddNode() {
    if (nodes.length >= 16) return;
    const next = addClusterNode(nodes);
    const added = next[next.length - 1];
    commitTopology(next, `Added ${added.id} (${added.zone})`);
  }

  function handleToggleNode(id: string) {
    const target = nodes.find((n) => n.id === id);
    if (!target) return;
    const activeCount = nodes.filter((n) => n.active).length;
    if (target.active && activeCount <= 1) return;
    const next = nodes.map((n) => (n.id === id ? { ...n, active: !n.active } : n));
    commitTopology(next, target.active ? `Drained ${id}` : `Restored ${id}`);
  }

  function handleRemoveNode(id: string) {
    if (nodes.length <= 2) return;
    const next = nodes.filter((n) => n.id !== id);
    commitTopology(next, `Removed ${id}`);
  }

  function handleWeightChange(id: string, weight: number) {
    const next = nodes.map((n) => (n.id === id ? { ...n, weight } : n));
    commitTopology(next, `Weight ${id} -> ${weight}x`);
  }

  function handleAzOutage() {
    const activeZones = Array.from(new Set(nodes.filter((n) => n.active).map((n) => n.zone)));
    if (activeZones.length <= 1) return;
    const targetZone = activeZones[0];
    const next = nodes.map((n) => (n.zone === targetZone ? { ...n, active: false } : n));
    commitTopology(next, `AZ outage: ${targetZone}`);
  }

  function handleReset() {
    setPreviousNodes(null);
    setLastActionLabel(null);
    setNodes(createDefaultCluster());
    setConfig(createDefaultRouterConfig());
    setWorkload(INITIAL_WORKLOAD);
  }

  function setStrategy(strategy: StrategyId) {
    setConfig((prev) => ({ ...prev, strategy }));
  }

  const churnDisplay = selectedRow.diff ? `${selectedRow.diff.churnPercent.toFixed(1)}%` : '—';
  const churnSub = selectedRow.diff
    ? `${selectedRow.diff.movedKeys.toLocaleString()} keys moved`
    : 'trigger a topology change';

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <Activity size={20} />
          </div>
          <div>
            <h1>ShardLens</h1>
            <p>Interactive consistent hashing, bounded-load ring, and shard rebalancing workbench</p>
          </div>
        </div>

        <nav className="strategy-tabs" aria-label="Hashing strategy">
          {ALL_STRATEGIES.map((id) => (
            <button
              key={id}
              type="button"
              className={`strategy-tab ${config.strategy === id ? 'active' : ''}`}
              onClick={() => setStrategy(id)}
            >
              {STRATEGY_METADATA[id].shortLabel}
            </button>
          ))}
        </nav>
      </header>

      <section className="kpi-strip" aria-label="Cluster metrics">
        <div className="kpi-card">
          <div className="kpi-label">Active Nodes</div>
          <div className="kpi-value">
            {selectedRow.metrics.activeNodes}
            <span className="muted" style={{ fontSize: 13 }}>
              /{nodes.length}
            </span>
          </div>
          <div className="kpi-sub">{activeVnodes.length} ring tokens</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Key Churn</div>
          <div
            className="kpi-value"
            style={{
              color: !selectedRow.diff
                ? 'var(--text-primary)'
                : selectedRow.diff.churnPercent > 50
                ? 'var(--danger)'
                : selectedRow.diff.churnPercent > 25
                ? 'var(--warning)'
                : 'var(--success)'
            }}
          >
            {churnDisplay}
          </div>
          <div className="kpi-sub">{churnSub}</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Hot Skew</div>
          <div className="kpi-value">{selectedRow.metrics.skewFactor.toFixed(2)}x</div>
          <div className="kpi-sub">
            max {selectedRow.metrics.maxLoad.toLocaleString()} / min{' '}
            {selectedRow.metrics.minLoad.toLocaleString()}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Coeff. of Variation</div>
          <div className="kpi-value">{(selectedRow.metrics.cv * 100).toFixed(1)}%</div>
          <div className="kpi-sub">Gini {selectedRow.metrics.gini.toFixed(3)}</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Jain Fairness</div>
          <div className="kpi-value">{selectedRow.metrics.jainFairness.toFixed(3)}</div>
          <div className="kpi-sub">1.000 = perfectly balanced</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">AZ Diversity</div>
          <div className="kpi-value">{selectedRow.metrics.zoneDiversityScore.toFixed(0)}%</div>
          <div className="kpi-sub">
            R={config.replicationFactor} {config.zoneAware ? 'zone-aware' : 'node-only'}
          </div>
        </div>
      </section>

      <div className="workspace-grid">
        {/* Left Sidebar Controls */}
        <aside className="stack">
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">
                <Server size={15} /> Cluster Topology
              </h2>
              <span className="badge">{nodes.length} nodes</span>
            </div>

            <div className="btn-row" style={{ marginBottom: 12 }}>
              <button type="button" className="btn btn-primary" onClick={handleAddNode}>
                <Plus size={14} /> Add Node
              </button>
              <button type="button" className="btn btn-danger" onClick={handleAzOutage}>
                <Zap size={14} /> AZ Outage
              </button>
              <button type="button" className="btn" onClick={handleReset} title="Reset simulation">
                <RotateCcw size={14} />
              </button>
            </div>

            <div className="node-list">
              {nodes.map((node) => (
                <div key={node.id} className={`node-row ${node.active ? '' : 'inactive'}`}>
                  <span className="dot" style={{ background: node.color }} />
                  <div>
                    <div className="node-name">{node.id}</div>
                    <div className="node-zone">{node.zone}</div>
                  </div>
                  <select
                    className="weight-select"
                    value={node.weight}
                    onChange={(e) => handleWeightChange(node.id, Number(e.target.value))}
                    aria-label={`Weight for ${node.id}`}
                  >
                    <option value={1}>1x</option>
                    <option value={2}>2x</option>
                    <option value={3}>3x</option>
                    <option value={4}>4x</option>
                  </select>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => handleToggleNode(node.id)}
                    title={node.active ? 'Drain node' : 'Restore node'}
                  >
                    <Power size={14} color={node.active ? '#34d399' : '#64748b'} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => handleRemoveNode(node.id)}
                    title="Remove node"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Router Parameters</h2>
              <span className="badge accent">{config.hashAlgorithm}</span>
            </div>

            <div className="control-group">
              <label className="control-label" htmlFor="vnodes-range">
                <span>Virtual nodes / weight unit</span>
                <span>{config.vnodesPerUnit}</span>
              </label>
              <input
                id="vnodes-range"
                type="range"
                min={1}
                max={320}
                value={config.vnodesPerUnit}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, vnodesPerUnit: Number(e.target.value) }))
                }
              />
            </div>

            <div className="control-group">
              <label className="control-label" htmlFor="replica-range">
                <span>Replication factor (R)</span>
                <span>{config.replicationFactor}</span>
              </label>
              <input
                id="replica-range"
                type="range"
                min={1}
                max={5}
                value={config.replicationFactor}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, replicationFactor: Number(e.target.value) }))
                }
              />
            </div>

            <div className="control-group">
              <label className="control-label" htmlFor="bound-range">
                <span>Bounded-load factor (c)</span>
                <span>{config.boundedLoadFactor.toFixed(2)}x</span>
              </label>
              <input
                id="bound-range"
                type="range"
                min={1.05}
                max={2.2}
                step={0.05}
                value={config.boundedLoadFactor}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, boundedLoadFactor: Number(e.target.value) }))
                }
              />
            </div>

            <div className="control-group">
              <label className="control-label" htmlFor="hash-select">
                <span>Hash function</span>
              </label>
              <select
                id="hash-select"
                value={config.hashAlgorithm}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, hashAlgorithm: e.target.value as HashAlgorithm }))
                }
              >
                <option value="murmur3">MurmurHash3 (32-bit x86)</option>
                <option value="fnv1a">FNV-1a (32-bit)</option>
              </select>
            </div>

            <label className="toggle-row">
              <span>Zone-aware replica placement</span>
              <input
                type="checkbox"
                checked={config.zoneAware}
                onChange={(e) => setConfig((prev) => ({ ...prev, zoneAware: e.target.checked }))}
              />
            </label>
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Workload Generator</h2>
              <span className="badge">{keys.length.toLocaleString()} keys</span>
            </div>

            <div className="control-group">
              <label className="control-label" htmlFor="pattern-select">
                <span>Key pattern</span>
              </label>
              <select
                id="pattern-select"
                value={workload.pattern}
                onChange={(e) =>
                  setWorkload((prev) => ({ ...prev, pattern: e.target.value as WorkloadPattern }))
                }
              >
                <option value="uniform">Uniform random IDs</option>
                <option value="zipf">Zipfian hot-key skew</option>
                <option value="sequential">Sequential order IDs</option>
                <option value="multitenant">Multi-tenant composite keys</option>
                <option value="custom">Custom key list</option>
              </select>
            </div>

            {workload.pattern === 'custom' ? (
              <div className="control-group">
                <textarea
                  rows={4}
                  value={customText}
                  onChange={(e) => {
                    const value = e.target.value;
                    setCustomText(value);
                    setWorkload((prev) => ({
                      ...prev,
                      customKeys: value.split(/\r?\n/)
                    }));
                  }}
                  placeholder="One key per line..."
                />
              </div>
            ) : (
              <>
                <div className="control-group">
                  <label className="control-label" htmlFor="keys-range">
                    <span>Total keys</span>
                    <span>{workload.keyCount.toLocaleString()}</span>
                  </label>
                  <input
                    id="keys-range"
                    type="range"
                    min={500}
                    max={20000}
                    step={500}
                    value={workload.keyCount}
                    onChange={(e) =>
                      setWorkload((prev) => ({ ...prev, keyCount: Number(e.target.value) }))
                    }
                  />
                </div>
                {workload.pattern === 'zipf' && (
                  <div className="control-group">
                    <label className="control-label" htmlFor="zipf-range">
                      <span>Zipf skew exponent</span>
                      <span>{workload.zipfExponent.toFixed(2)}</span>
                    </label>
                    <input
                      id="zipf-range"
                      type="range"
                      min={0.6}
                      max={1.8}
                      step={0.05}
                      value={workload.zipfExponent}
                      onChange={(e) =>
                        setWorkload((prev) => ({ ...prev, zipfExponent: Number(e.target.value) }))
                      }
                    />
                  </div>
                )}
              </>
            )}
          </div>
        </aside>

        {/* Main Analytical Workspace */}
        <main className="stack">
          <div className="main-grid">
            <div className="card">
              <div className="card-header">
                <h2 className="card-title">{selectedMeta.label}</h2>
                <span className="badge mono">{selectedMeta.timeComplexity}</span>
              </div>
              <p className="strategy-desc">{selectedMeta.summary}</p>
              <HashRingSvg
                nodes={nodes}
                arcs={activeArcs}
                virtualNodes={activeVnodes}
                placements={activePlacements}
                inspectedPlacement={inspectedPlacement}
                strategyLabel={selectedMeta.label}
                onSelectKey={(k) => setLookupKey(k)}
              />
            </div>

            <div className="stack">
              <div className="card">
                <div className="card-header">
                  <h2 className="card-title">Shard Load Distribution</h2>
                  <span className="badge">ideal marker |</span>
                </div>
                <LoadBarChart stats={selectedRow.metrics.nodeStats} nodes={nodes} />
              </div>

              <div className="card">
                <div className="card-header">
                  <h2 className="card-title">
                    <GitCompare size={15} /> Rebalancing Diff
                  </h2>
                  {selectedRow.metrics.overflowCount > 0 && (
                    <span className="badge warning">
                      {selectedRow.metrics.overflowCount} bounded overflows
                    </span>
                  )}
                </div>
                <MigrationPanel diff={selectedRow.diff} lastActionLabel={lastActionLabel} />
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">Strategy Comparison Matrix</h2>
              <span className="badge">click row to focus</span>
            </div>
            <StrategyComparisonTable
              rows={comparisonRows}
              selectedStrategy={config.strategy}
              onSelectStrategy={setStrategy}
            />
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">
                <Search size={15} /> Live Key Placement & Replica Inspector
              </h2>
              {inspectedPlacement && (
                <span className="badge accent mono">
                  {formatHex32(inspectedPlacement.keyHash)}
                </span>
              )}
            </div>

            <input
              type="text"
              value={lookupKey}
              onChange={(e) => setLookupKey(e.target.value)}
              placeholder="Type any key (e.g. user:42891, tenant:acme:session)..."
              aria-label="Inspect key placement"
            />

            <div className="lookup-result-grid">
              {lookupAcrossAll.map((entry) => (
                <div key={entry.strategy} className="lookup-chip">
                  <div className="lookup-chip-top">
                    <strong style={{ color: 'var(--text-primary)' }}>{entry.label}</strong>
                    <span className="mono">{entry.result.hops} hops</span>
                  </div>
                  <div className="lookup-replicas">
                    {entry.result.replicas.map((replicaId, idx) => (
                      <span
                        key={replicaId}
                        className={`replica-pill ${idx === 0 ? 'primary' : ''}`}
                      >
                        {idx === 0 ? 'P' : `R${idx}`}: {replicaId}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </main>
      </div>

      <footer className="footer">
        <span>ShardLens v1.0.0 — Distributed Shard Placement & Consistent Hashing Workbench</span>
        <span>Licensed under GNU GPL v3.0 · Pure TypeScript Engine + CLI + Interactive UI</span>
      </footer>
    </div>
  );
}
