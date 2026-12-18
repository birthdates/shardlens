import { computeDistributionMetrics, computeMigrationDiff } from './metrics.js';
import { createRouter } from './strategies/factory.js';
import {
  STRATEGY_METADATA,
  type ClusterNode,
  type PlacementResult,
  type RouterConfig,
  type StrategyComparisonRow,
  type StrategyId
} from './types.js';

export const NODE_PALETTE = [
  '#38bdf8', // sky
  '#34d399', // emerald
  '#a78bfa', // violet
  '#fbbf24', // amber
  '#fb7185', // rose
  '#22d3ee', // cyan
  '#f97316', // orange
  '#c084fc', // purple
  '#4ade80', // green
  '#60a5fa', // blue
  '#f472b6', // pink
  '#facc15'  // yellow
];

export const ALL_STRATEGIES: StrategyId[] = [
  'consistent',
  'bounded',
  'rendezvous',
  'jump',
  'modulo'
];

export const AVAILABILITY_ZONES = ['us-east-1a', 'us-east-1b', 'us-east-1c'];

export function createDefaultCluster(): ClusterNode[] {
  return [
    { id: 'shard-01', label: 'shard-01', zone: 'us-east-1a', weight: 1, active: true, color: NODE_PALETTE[0] },
    { id: 'shard-02', label: 'shard-02', zone: 'us-east-1b', weight: 1, active: true, color: NODE_PALETTE[1] },
    { id: 'shard-03', label: 'shard-03', zone: 'us-east-1c', weight: 1, active: true, color: NODE_PALETTE[2] },
    { id: 'shard-04', label: 'shard-04', zone: 'us-east-1a', weight: 1, active: true, color: NODE_PALETTE[3] },
    { id: 'shard-05', label: 'shard-05', zone: 'us-east-1b', weight: 1, active: true, color: NODE_PALETTE[4] },
    { id: 'shard-06', label: 'shard-06', zone: 'us-east-1c', weight: 1, active: true, color: NODE_PALETTE[5] }
  ];
}

export function createDefaultRouterConfig(): RouterConfig {
  return {
    strategy: 'consistent',
    hashAlgorithm: 'murmur3',
    vnodesPerUnit: 120,
    replicationFactor: 3,
    zoneAware: true,
    boundedLoadFactor: 1.25,
    seed: 42
  };
}

export function nextNodeId(existing: ClusterNode[]): string {
  const used = new Set(existing.map((n) => n.id));
  for (let i = 1; i <= 99; i++) {
    const id = `shard-${String(i).padStart(2, '0')}`;
    if (!used.has(id)) return id;
  }
  return `shard-${existing.length + 1}`;
}

export function addClusterNode(nodes: ClusterNode[], zone?: string, weight = 1): ClusterNode[] {
  const id = nextNodeId(nodes);
  const assignedZone = zone ?? AVAILABILITY_ZONES[nodes.length % AVAILABILITY_ZONES.length];
  const color = NODE_PALETTE[nodes.length % NODE_PALETTE.length];
  return [
    ...nodes,
    {
      id,
      label: id,
      zone: assignedZone,
      weight,
      active: true,
      color
    }
  ];
}

export function compareStrategies(
  currentNodes: ClusterNode[],
  previousNodes: ClusterNode[] | null,
  keys: string[],
  baseConfig: RouterConfig
): StrategyComparisonRow[] {
  const currentActiveCount = currentNodes.filter((n) => n.active && n.weight > 0).length;
  const previousActiveCount = previousNodes
    ? previousNodes.filter((n) => n.active && n.weight > 0).length
    : currentActiveCount;

  return ALL_STRATEGIES.map((strategy) => {
    const cfg: RouterConfig = { ...baseConfig, strategy };
    const router = createRouter(currentNodes, cfg);
    const placements = router.routeBatch(keys);
    const metrics = computeDistributionMetrics(
      strategy,
      currentNodes,
      placements,
      STRATEGY_METADATA[strategy].supportsWeights
    );

    let diff = null;
    if (previousNodes) {
      const prevRouter = createRouter(previousNodes, cfg);
      const prevPlacements = prevRouter.routeBatch(keys);
      diff = computeMigrationDiff(
        strategy,
        prevPlacements,
        placements,
        previousActiveCount,
        currentActiveCount
      );
    }

    return {
      strategy,
      label: STRATEGY_METADATA[strategy].shortLabel,
      metrics,
      diff
    };
  });
}

export function inspectKeyAcrossStrategies(
  key: string,
  nodes: ClusterNode[],
  baseConfig: RouterConfig
): Array<{ strategy: StrategyId; label: string; result: PlacementResult }> {
  return ALL_STRATEGIES.map((strategy) => {
    const router = createRouter(nodes, { ...baseConfig, strategy });
    return {
      strategy,
      label: STRATEGY_METADATA[strategy].shortLabel,
      result: router.route(key)
    };
  });
}
