import { hash32, hashToUnit, UINT32_MAX } from '../hash.js';
import type {
  ClusterNode,
  ClusterRouter,
  PlacementResult,
  RingArc,
  RouterConfig,
  VirtualNode
} from '../types.js';

export function buildVirtualRing(
  nodes: ClusterNode[],
  config: Pick<RouterConfig, 'hashAlgorithm' | 'vnodesPerUnit' | 'seed'>
): VirtualNode[] {
  const ring: VirtualNode[] = [];
  const activeNodes = nodes.filter((n) => n.active && n.weight > 0);
  const vnodesPerUnit = Math.max(1, Math.round(config.vnodesPerUnit));

  for (const node of activeNodes) {
    const count = Math.max(1, Math.round(node.weight * vnodesPerUnit));
    for (let i = 0; i < count; i++) {
      const token = `${node.id}#vnode:${i}`;
      ring.push({
        hash: hash32(token, config.hashAlgorithm, config.seed),
        nodeId: node.id,
        zone: node.zone,
        replicaIndex: i
      });
    }
  }

  ring.sort((a, b) => {
    if (a.hash !== b.hash) return a.hash - b.hash;
    if (a.nodeId !== b.nodeId) return a.nodeId.localeCompare(b.nodeId);
    return a.replicaIndex - b.replicaIndex;
  });

  return ring;
}

export function buildRingArcs(ring: VirtualNode[]): RingArc[] {
  if (ring.length === 0) return [];
  const arcs: RingArc[] = [];
  for (let i = 0; i < ring.length; i++) {
    const current = ring[i];
    const next = ring[(i + 1) % ring.length];
    const startHash = current.hash;
    const endHash = next.hash;
    const angleStart = startHash / UINT32_MAX;
    const angleEnd = i === ring.length - 1 ? 1 : endHash / UINT32_MAX;
    arcs.push({
      startHash,
      endHash,
      nodeId: current.nodeId,
      zone: current.zone,
      angleStart,
      angleEnd
    });
  }
  return arcs;
}

export function lowerBound(ring: VirtualNode[], targetHash: number): number {
  let lo = 0;
  let hi = ring.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (ring[mid].hash < targetHash) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo === ring.length ? 0 : lo;
}

export class ConsistentRingRouter implements ClusterRouter {
  readonly strategy = 'consistent' as const;
  protected readonly nodes: ClusterNode[];
  protected readonly config: RouterConfig;
  protected readonly ring: VirtualNode[];
  protected readonly arcs: RingArc[];
  protected readonly distinctZones: number;

  constructor(nodes: ClusterNode[], config: RouterConfig) {
    this.nodes = nodes.filter((n) => n.active && n.weight > 0);
    this.config = config;
    this.ring = buildVirtualRing(this.nodes, config);
    this.arcs = buildRingArcs(this.ring);
    this.distinctZones = new Set(this.nodes.map((n) => n.zone)).size;
  }

  getVirtualNodes(): VirtualNode[] {
    return this.ring;
  }

  getRingArcs(): RingArc[] {
    return this.arcs;
  }

  route(key: string): PlacementResult {
    const keyHash = hash32(key, this.config.hashAlgorithm, this.config.seed);
    if (this.ring.length === 0) {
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

    const startIdx = lowerBound(this.ring, keyHash);
    const desiredReplicas = Math.max(
      1,
      Math.min(this.config.replicationFactor, this.nodes.length)
    );

    const replicas: string[] = [];
    const seenNodes = new Set<string>();
    const seenZones = new Set<string>();
    let hops = 0;

    // Pass 1: if zone-aware, prefer distinct availability zones first.
    if (this.config.zoneAware && this.distinctZones > 1) {
      for (let step = 0; step < this.ring.length && replicas.length < desiredReplicas; step++) {
        const vnode = this.ring[(startIdx + step) % this.ring.length];
        hops++;
        if (seenNodes.has(vnode.nodeId)) continue;
        if (seenZones.has(vnode.zone)) continue;
        seenNodes.add(vnode.nodeId);
        seenZones.add(vnode.zone);
        replicas.push(vnode.nodeId);
      }
    }

    // Pass 2: fill any remaining replica slots with distinct physical nodes.
    for (let step = 0; step < this.ring.length && replicas.length < desiredReplicas; step++) {
      const vnode = this.ring[(startIdx + step) % this.ring.length];
      hops++;
      if (seenNodes.has(vnode.nodeId)) continue;
      seenNodes.add(vnode.nodeId);
      replicas.push(vnode.nodeId);
    }

    return {
      key,
      keyHash,
      primary: replicas[0] ?? '',
      replicas,
      hops,
      overflowed: false,
      ringPosition: hashToUnit(keyHash)
    };
  }

  routeBatch(keys: string[]): PlacementResult[] {
    return keys.map((key) => this.route(key));
  }
}
