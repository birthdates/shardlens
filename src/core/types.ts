export type StrategyId =
  | 'consistent'
  | 'bounded'
  | 'rendezvous'
  | 'jump'
  | 'modulo';

export type HashAlgorithm = 'murmur3' | 'fnv1a';

export type WorkloadPattern =
  | 'uniform'
  | 'zipf'
  | 'sequential'
  | 'multitenant'
  | 'custom';

export interface ClusterNode {
  id: string;
  label: string;
  zone: string;
  weight: number;
  active: boolean;
  color: string;
}

export interface RouterConfig {
  strategy: StrategyId;
  hashAlgorithm: HashAlgorithm;
  vnodesPerUnit: number;
  replicationFactor: number;
  zoneAware: boolean;
  boundedLoadFactor: number;
  seed: number;
}

export interface VirtualNode {
  hash: number;
  nodeId: string;
  zone: string;
  replicaIndex: number;
}

export interface RingArc {
  startHash: number;
  endHash: number;
  nodeId: string;
  zone: string;
  angleStart: number;
  angleEnd: number;
}

export interface PlacementResult {
  key: string;
  keyHash: number;
  primary: string;
  replicas: string[];
  hops: number;
  overflowed: boolean;
  ringPosition: number;
}

export interface WorkloadConfig {
  pattern: WorkloadPattern;
  keyCount: number;
  zipfExponent: number;
  tenantCount: number;
  seed: number;
  customKeys: string[];
}

export interface NodeLoadStats {
  nodeId: string;
  label: string;
  zone: string;
  weight: number;
  active: boolean;
  count: number;
  ideal: number;
  share: number;
  idealShare: number;
  deltaPercent: number;
  ratioToIdeal: number;
  replicaCount: number;
}

export interface DistributionMetrics {
  strategy: StrategyId;
  totalKeys: number;
  activeNodes: number;
  minLoad: number;
  maxLoad: number;
  meanLoad: number;
  stdDev: number;
  cv: number;
  gini: number;
  jainFairness: number;
  skewFactor: number;
  overflowCount: number;
  zoneDiversityScore: number;
  nodeStats: NodeLoadStats[];
}

export interface NodeDelta {
  nodeId: string;
  before: number;
  after: number;
  delta: number;
  gained: number;
  lost: number;
}

export interface MigrationEdge {
  from: string;
  to: string;
  count: number;
}

export interface MigrationDiff {
  strategy: StrategyId;
  totalKeys: number;
  movedKeys: number;
  churnPercent: number;
  theoreticalMinPercent: number;
  amplification: number;
  nodeDeltas: NodeDelta[];
  edges: MigrationEdge[];
  sampleMoves: Array<{
    key: string;
    from: string;
    to: string;
    keyHash: number;
  }>;
}

export interface StrategyComparisonRow {
  strategy: StrategyId;
  label: string;
  metrics: DistributionMetrics;
  diff: MigrationDiff | null;
}

export interface StrategyMetadata {
  id: StrategyId;
  label: string;
  shortLabel: string;
  timeComplexity: string;
  memoryComplexity: string;
  summary: string;
  supportsWeights: boolean;
  supportsVnodes: boolean;
  supportsBoundedLoad: boolean;
}

export const STRATEGY_METADATA: Record<StrategyId, StrategyMetadata> = {
  consistent: {
    id: 'consistent',
    label: 'Consistent Hashing Ring',
    shortLabel: 'Consistent',
    timeComplexity: 'O(log(N·V))',
    memoryComplexity: 'O(N·V)',
    summary:
      'Virtual nodes placed on a 32-bit hash ring minimize key remapping to ~1/N when nodes join or fail.',
    supportsWeights: true,
    supportsVnodes: true,
    supportsBoundedLoad: false
  },
  bounded: {
    id: 'bounded',
    label: 'Bounded-Load Consistent',
    shortLabel: 'Bounded Load',
    timeComplexity: 'O(log(N·V) + k)',
    memoryComplexity: 'O(N·V)',
    summary:
      'Caps each node at c·(keys/weight) by probing clockwise along the ring, preventing hot-shard overload.',
    supportsWeights: true,
    supportsVnodes: true,
    supportsBoundedLoad: true
  },
  rendezvous: {
    id: 'rendezvous',
    label: 'Rendezvous (HRW)',
    shortLabel: 'Rendezvous',
    timeComplexity: 'O(N)',
    memoryComplexity: 'O(N)',
    summary:
      'Highest Random Weight computes a deterministic score per (key, node) pair with zero ring state.',
    supportsWeights: true,
    supportsVnodes: false,
    supportsBoundedLoad: false
  },
  jump: {
    id: 'jump',
    label: 'Jump Consistent Hash',
    shortLabel: 'Jump Hash',
    timeComplexity: 'O(ln N)',
    memoryComplexity: 'O(1)',
    summary:
      'Lamping & Veach stateless bucket hash with near-perfect uniformity and zero memory overhead.',
    supportsWeights: false,
    supportsVnodes: false,
    supportsBoundedLoad: false
  },
  modulo: {
    id: 'modulo',
    label: 'Naive Modulo (Baseline)',
    shortLabel: 'Modulo',
    timeComplexity: 'O(1)',
    memoryComplexity: 'O(N)',
    summary:
      'Simple hash(key) % N baseline that suffers catastrophic key churn on almost every topology change.',
    supportsWeights: false,
    supportsVnodes: false,
    supportsBoundedLoad: false
  }
};

export interface ClusterRouter {
  readonly strategy: StrategyId;
  route(key: string): PlacementResult;
  routeBatch(keys: string[]): PlacementResult[];
  getVirtualNodes(): VirtualNode[];
  getRingArcs(): RingArc[];
}
