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
 * Weighted Rendezvous Hashing (Highest Random Weight / HRW).
 * Uses logarithmic weighted scoring: score = -weight / ln(u), which achieves
 * exact proportional weight distribution and minimal churn on node changes.
 */
export class RendezvousRouter implements ClusterRouter {
  readonly strategy = 'rendezvous' as const;
  private readonly nodes: ClusterNode[];
  private readonly config: RouterConfig;
  private readonly distinctZones: number;

  constructor(nodes: ClusterNode[], config: RouterConfig) {
    this.nodes = nodes.filter((n) => n.active && n.weight > 0);
    this.config = config;
    this.distinctZones = new Set(this.nodes.map((n) => n.zone)).size;
  }

  getVirtualNodes(): VirtualNode[] {
    return this.nodes.map((node) => ({
      hash: hash32(node.id, this.config.hashAlgorithm, this.config.seed),
      nodeId: node.id,
      zone: node.zone,
      replicaIndex: 0
    }));
  }

  getRingArcs(): RingArc[] {
    const totalWeight = this.nodes.reduce((sum, n) => sum + n.weight, 0);
    if (totalWeight <= 0) return [];
    let cursor = 0;
    return this.nodes.map((node) => {
      const share = node.weight / totalWeight;
      const start = cursor;
      const end = cursor + share;
      cursor = end;
      return {
        startHash: Math.floor(start * UINT32_MAX),
        endHash: Math.floor(end * UINT32_MAX),
        nodeId: node.id,
        zone: node.zone,
        angleStart: start,
        angleEnd: end
      };
    });
  }

  private score(key: string, node: ClusterNode): number {
    const h = hash32(`${key}\0${node.id}`, this.config.hashAlgorithm, this.config.seed);
    // Avoid ln(0) by clamping u strictly inside (0, 1).
    const u = (h + 0.5) / (UINT32_MAX + 1);
    return -node.weight / Math.log(u);
  }

  route(key: string): PlacementResult {
    const keyHash = hash32(key, this.config.hashAlgorithm, this.config.seed);
    if (this.nodes.length === 0) {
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

    const scored = this.nodes
      .map((node) => ({ node, score: this.score(key, node) }))
      .sort((a, b) => b.score - a.score);

    const desiredReplicas = Math.max(
      1,
      Math.min(this.config.replicationFactor, this.nodes.length)
    );
    const replicas: string[] = [];
    const seenNodes = new Set<string>();
    const seenZones = new Set<string>();

    if (this.config.zoneAware && this.distinctZones > 1) {
      for (const entry of scored) {
        if (replicas.length >= desiredReplicas) break;
        if (seenZones.has(entry.node.zone)) continue;
        seenZones.add(entry.node.zone);
        seenNodes.add(entry.node.id);
        replicas.push(entry.node.id);
      }
    }

    for (const entry of scored) {
      if (replicas.length >= desiredReplicas) break;
      if (seenNodes.has(entry.node.id)) continue;
      seenNodes.add(entry.node.id);
      replicas.push(entry.node.id);
    }

    return {
      key,
      keyHash,
      primary: replicas[0],
      replicas,
      hops: this.nodes.length,
      overflowed: false,
      ringPosition: hashToUnit(keyHash)
    };
  }

  routeBatch(keys: string[]): PlacementResult[] {
    return keys.map((key) => this.route(key));
  }
}
