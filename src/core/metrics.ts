import type {
  ClusterNode,
  DistributionMetrics,
  MigrationDiff,
  MigrationEdge,
  NodeDelta,
  NodeLoadStats,
  PlacementResult,
  StrategyId
} from './types.js';

/**
 * Computes statistical balance, skew, fairness, and AZ diversity metrics
 * for a batch of routed placements.
 */
export function computeDistributionMetrics(
  strategy: StrategyId,
  nodes: ClusterNode[],
  placements: PlacementResult[],
  respectWeights: boolean
): DistributionMetrics {
  const activeNodes = nodes.filter((n) => n.active && n.weight > 0);
  const totalKeys = placements.length;
  const totalWeight = activeNodes.reduce((sum, n) => sum + (respectWeights ? n.weight : 1), 0);

  const primaryCounts = new Map<string, number>();
  const replicaCounts = new Map<string, number>();
  const zoneByNode = new Map<string, string>();
  for (const node of nodes) {
    primaryCounts.set(node.id, 0);
    replicaCounts.set(node.id, 0);
    zoneByNode.set(node.id, node.zone);
  }

  let overflowCount = 0;
  let totalReplicaPairs = 0;
  let multiZoneKeys = 0;

  for (const p of placements) {
    if (p.primary) {
      primaryCounts.set(p.primary, (primaryCounts.get(p.primary) ?? 0) + 1);
    }
    if (p.overflowed) overflowCount++;
    for (const r of p.replicas) {
      replicaCounts.set(r, (replicaCounts.get(r) ?? 0) + 1);
    }
    if (p.replicas.length > 1) {
      totalReplicaPairs++;
      const zones = new Set(p.replicas.map((id) => zoneByNode.get(id) ?? ''));
      if (zones.size > 1) multiZoneKeys++;
    }
  }

  const nodeStats: NodeLoadStats[] = nodes.map((node) => {
    const isActive = node.active && node.weight > 0;
    const effectiveWeight = isActive ? (respectWeights ? node.weight : 1) : 0;
    const idealShare = totalWeight > 0 ? effectiveWeight / totalWeight : 0;
    const ideal = totalKeys * idealShare;
    const count = primaryCounts.get(node.id) ?? 0;
    const share = totalKeys > 0 ? count / totalKeys : 0;
    const ratioToIdeal = ideal > 0 ? count / ideal : 0;
    const deltaPercent = ideal > 0 ? ((count - ideal) / ideal) * 100 : 0;

    return {
      nodeId: node.id,
      label: node.label,
      zone: node.zone,
      weight: node.weight,
      active: isActive,
      count,
      ideal,
      share,
      idealShare,
      deltaPercent,
      ratioToIdeal,
      replicaCount: replicaCounts.get(node.id) ?? 0
    };
  });

  const activeStats = nodeStats.filter((s) => s.active);
  if (activeStats.length === 0) {
    return {
      strategy,
      totalKeys,
      activeNodes: 0,
      minLoad: 0,
      maxLoad: 0,
      meanLoad: 0,
      stdDev: 0,
      cv: 0,
      gini: 0,
      jainFairness: 0,
      skewFactor: 0,
      overflowCount: 0,
      zoneDiversityScore: 0,
      nodeStats
    };
  }

  const counts = activeStats.map((s) => s.count);
  const minLoad = Math.min(...counts);
  const maxLoad = Math.max(...counts);
  const meanLoad = counts.reduce((a, b) => a + b, 0) / activeStats.length;

  // Compute weight-normalized ratios so weighted clusters are evaluated fairly.
  const ratios = activeStats.map((s) => s.ratioToIdeal);
  const meanRatio = ratios.reduce((a, b) => a + b, 0) / ratios.length;
  const variance =
    ratios.reduce((sum, r) => sum + (r - meanRatio) * (r - meanRatio), 0) / ratios.length;
  const stdDev = Math.sqrt(variance) * meanLoad;
  const cv = meanRatio > 0 ? Math.sqrt(variance) / meanRatio : 0;

  // Jain's fairness index on normalized ratios: in [1/N, 1].
  const sumR = ratios.reduce((a, b) => a + b, 0);
  const sumRSq = ratios.reduce((a, b) => a + b * b, 0);
  const jainFairness = sumRSq > 0 ? (sumR * sumR) / (ratios.length * sumRSq) : 0;

  // Gini coefficient on normalized ratios: 0 = perfectly uniform, 1 = maximal inequality.
  const sortedRatios = [...ratios].sort((a, b) => a - b);
  let weightedSum = 0;
  for (let i = 0; i < sortedRatios.length; i++) {
    weightedSum += (2 * (i + 1) - sortedRatios.length - 1) * sortedRatios[i];
  }
  const gini =
    sumR > 0 ? Math.max(0, weightedSum / (sortedRatios.length * sumR)) : 0;

  const skewFactor = activeStats.reduce((max, s) => Math.max(max, s.ratioToIdeal), 0);
  const zoneDiversityScore =
    totalReplicaPairs > 0 ? (multiZoneKeys / totalReplicaPairs) * 100 : 100;

  return {
    strategy,
    totalKeys,
    activeNodes: activeStats.length,
    minLoad,
    maxLoad,
    meanLoad,
    stdDev,
    cv,
    gini,
    jainFairness,
    skewFactor,
    overflowCount,
    zoneDiversityScore,
    nodeStats
  };
}

/**
 * Compares two placement snapshots (before and after a topology change)
 * to calculate exact key movement / churn and migration matrix edges.
 */
export function computeMigrationDiff(
  strategy: StrategyId,
  beforePlacements: PlacementResult[],
  afterPlacements: PlacementResult[],
  beforeNodeCount: number,
  afterNodeCount: number,
  sampleLimit = 24
): MigrationDiff {
  const totalKeys = Math.min(beforePlacements.length, afterPlacements.length);
  const edgeMap = new Map<string, number>();
  const nodeIds = new Set<string>();
  const beforeCount = new Map<string, number>();
  const afterCount = new Map<string, number>();
  const gained = new Map<string, number>();
  const lost = new Map<string, number>();
  const sampleMoves: MigrationDiff['sampleMoves'] = [];

  let movedKeys = 0;

  for (let i = 0; i < totalKeys; i++) {
    const b = beforePlacements[i];
    const a = afterPlacements[i];
    if (b.primary) {
      nodeIds.add(b.primary);
      beforeCount.set(b.primary, (beforeCount.get(b.primary) ?? 0) + 1);
    }
    if (a.primary) {
      nodeIds.add(a.primary);
      afterCount.set(a.primary, (afterCount.get(a.primary) ?? 0) + 1);
    }
    if (b.primary !== a.primary) {
      movedKeys++;
      if (b.primary) lost.set(b.primary, (lost.get(b.primary) ?? 0) + 1);
      if (a.primary) gained.set(a.primary, (gained.get(a.primary) ?? 0) + 1);
      const edgeKey = `${b.primary}→${a.primary}`;
      edgeMap.set(edgeKey, (edgeMap.get(edgeKey) ?? 0) + 1);
      if (sampleMoves.length < sampleLimit) {
        sampleMoves.push({
          key: a.key,
          from: b.primary,
          to: a.primary,
          keyHash: a.keyHash
        });
      }
    }
  }

  const edges: MigrationEdge[] = Array.from(edgeMap.entries())
    .map(([key, count]) => {
      const [from, to] = key.split('→');
      return { from, to, count };
    })
    .sort((a, b) => b.count - a.count);

  const nodeDeltas: NodeDelta[] = Array.from(nodeIds)
    .sort()
    .map((nodeId) => {
      const b = beforeCount.get(nodeId) ?? 0;
      const a = afterCount.get(nodeId) ?? 0;
      return {
        nodeId,
        before: b,
        after: a,
        delta: a - b,
        gained: gained.get(nodeId) ?? 0,
        lost: lost.get(nodeId) ?? 0
      };
    });

  const churnPercent = totalKeys > 0 ? (movedKeys / totalKeys) * 100 : 0;

  // Theoretical minimum key movement for adding/removing 1 uniform node.
  const maxN = Math.max(beforeNodeCount, afterNodeCount, 1);
  const theoreticalMinPercent =
    beforeNodeCount === afterNodeCount ? 0 : (Math.abs(afterNodeCount - beforeNodeCount) / maxN) * 100;
  const amplification =
    theoreticalMinPercent > 0 ? churnPercent / theoreticalMinPercent : 0;

  return {
    strategy,
    totalKeys,
    movedKeys,
    churnPercent,
    theoreticalMinPercent,
    amplification,
    nodeDeltas,
    edges,
    sampleMoves
  };
}
