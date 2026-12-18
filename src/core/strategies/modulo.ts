import { hash32, hashToUnit, UINT32_MAX } from '../hash.js';
import type {
  ClusterNode,
  ClusterRouter,
  PlacementResult,
  RingArc,
  RouterConfig,
  VirtualNode
} from '../types.js';

/**
 * Naive Modulo Hashing baseline: hash(key) % N.
 * Included to contrast its catastrophic remapping churn against consistent algorithms.
 */
export class ModuloRouter implements ClusterRouter {
  readonly strategy = 'modulo' as const;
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

    const idx = keyHash % n;
    const desiredReplicas = Math.max(1, Math.min(this.config.replicationFactor, n));
    const replicas: string[] = [];
    for (let offset = 0; offset < desiredReplicas; offset++) {
      replicas.push(this.nodes[(idx + offset) % n].id);
    }

    return {
      key,
      keyHash,
      primary: replicas[0],
      replicas,
      hops: 1,
      overflowed: false,
      ringPosition: hashToUnit(keyHash)
    };
  }

  routeBatch(keys: string[]): PlacementResult[] {
    return keys.map((key) => this.route(key));
  }
}
