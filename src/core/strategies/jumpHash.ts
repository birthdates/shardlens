import { hash32, hash64, hashToUnit, UINT32_MAX } from '../hash.js';
import type {
  ClusterNode,
  ClusterRouter,
  PlacementResult,
  RingArc,
  RouterConfig,
  VirtualNode
} from '../types.js';

const LCG_MULTIPLIER = 2862933555777941757n;
const UINT64_MASK = (1n << 64n) - 1n;
const TWO_POW_31 = 2147483648; // 2^31

/**
 * Lamping & Veach (2014) Jump Consistent Hash.
 * Runs in O(ln N) time with O(1) memory and produces near-exact uniform buckets.
 */
export function jumpConsistentHash(key: bigint, numBuckets: number): number {
  if (numBuckets <= 1) return 0;
  let k = key & UINT64_MASK;
  let b = -1;
  let j = 0;

  while (j < numBuckets) {
    b = j;
    k = (k * LCG_MULTIPLIER + 1n) & UINT64_MASK;
    const upper = Number((k >> 33n) + 1n);
    j = Math.floor(((b + 1) * TWO_POW_31) / upper);
  }

  return b;
}

export class JumpHashRouter implements ClusterRouter {
  readonly strategy = 'jump' as const;
  private readonly nodes: ClusterNode[];
  private readonly config: RouterConfig;

  constructor(nodes: ClusterNode[], config: RouterConfig) {
    this.nodes = nodes.filter((n) => n.active && n.weight > 0);
    this.config = config;
  }

  getVirtualNodes(): VirtualNode[] {
    return this.nodes.map((node, index) => ({
      hash: Math.floor((index / Math.max(1, this.nodes.length)) * UINT32_MAX),
      nodeId: node.id,
      zone: node.zone,
      replicaIndex: index
    }));
  }

  getRingArcs(): RingArc[] {
    const n = this.nodes.length;
    if (n === 0) return [];
    return this.nodes.map((node, index) => ({
      startHash: Math.floor((index / n) * UINT32_MAX),
      endHash: Math.floor(((index + 1) / n) * UINT32_MAX),
      nodeId: node.id,
      zone: node.zone,
      angleStart: index / n,
      angleEnd: (index + 1) / n
    }));
  }

  route(key: string): PlacementResult {
    const keyHash = hash32(key, this.config.hashAlgorithm, this.config.seed);
    const n = this.nodes.length;
    if (n === 0) {
      return {
        key,
        keyHash,
        primary: '',
        replicas: [],
        hops: 0,
        overflowed: false,
        ringPosition: hashToUnit(keyHash)
      };
    }

    const k64 = hash64(key, this.config.hashAlgorithm, this.config.seed);
    const primaryIdx = jumpConsistentHash(k64, n);
    const desiredReplicas = Math.max(1, Math.min(this.config.replicationFactor, n));
    const distinctZones = new Set(this.nodes.map((node) => node.zone)).size;

    const replicas: string[] = [this.nodes[primaryIdx].id];
    const seenNodes = new Set<string>([this.nodes[primaryIdx].id]);
    const seenZones = new Set<string>([this.nodes[primaryIdx].zone]);

    if (this.config.zoneAware && distinctZones > 1) {
      for (let offset = 1; offset < n && replicas.length < desiredReplicas; offset++) {
        const candidate = this.nodes[(primaryIdx + offset) % n];
        if (seenNodes.has(candidate.id) || seenZones.has(candidate.zone)) continue;
        seenNodes.add(candidate.id);
        seenZones.add(candidate.zone);
        replicas.push(candidate.id);
      }
    }

    for (let offset = 1; offset < n && replicas.length < desiredReplicas; offset++) {
      const candidate = this.nodes[(primaryIdx + offset) % n];
      if (seenNodes.has(candidate.id)) continue;
      seenNodes.add(candidate.id);
      replicas.push(candidate.id);
    }

    return {
      key,
      keyHash,
      primary: replicas[0],
      replicas,
      hops: Math.max(1, Math.ceil(Math.log(Math.max(2, n)))),
      overflowed: false,
      ringPosition: hashToUnit(keyHash)
    };
  }

  routeBatch(keys: string[]): PlacementResult[] {
    return keys.map((key) => this.route(key));
  }
}
