import { hash32, hashToUnit } from '../hash.js';
import type {
  ClusterNode,
  ClusterRouter,
  PlacementResult,
  RingArc,
  RouterConfig,
  VirtualNode
} from '../types.js';
import { buildRingArcs, buildVirtualRing, lowerBound } from './consistentRing.js';

/**
 * Consistent Hashing with Bounded Loads (Mirrokni, Thorup, Zadimoghaddam 2018).
 * Enforces that no active node exceeds ceil(c * totalLoad * weight / totalWeight)
 * by probing clockwise along the virtual ring when a node reaches capacity.
 */
export class BoundedLoadRingRouter implements ClusterRouter {
  readonly strategy = 'bounded' as const;
  private readonly nodes: ClusterNode[];
  private readonly config: RouterConfig;
  private readonly ring: VirtualNode[];
  private readonly arcs: RingArc[];
  private readonly totalWeight: number;

  constructor(nodes: ClusterNode[], config: RouterConfig) {
    this.nodes = nodes.filter((n) => n.active && n.weight > 0);
    this.config = config;
    this.ring = buildVirtualRing(this.nodes, config);
    this.arcs = buildRingArcs(this.ring);
    this.totalWeight = this.nodes.reduce((sum, n) => sum + n.weight, 0);
  }

  getVirtualNodes(): VirtualNode[] {
    return this.ring;
  }

  getRingArcs(): RingArc[] {
    return this.arcs;
  }

  route(key: string): PlacementResult {
    const [result] = this.routeBatch([key]);
    return result;
  }

  routeBatch(keys: string[]): PlacementResult[] {
    if (this.ring.length === 0 || this.nodes.length === 0) {
      return keys.map((key) => {
        const keyHash = hash32(key, this.config.hashAlgorithm, this.config.seed);
        return {
          key,
          keyHash,
          primary: '',
          replicas: [],
          hops: 0,
          overflowed: false,
          ringPosition: hashToUnit(keyHash)
        };
      });
    }

    const loadFactor = Math.max(1.0, this.config.boundedLoadFactor);
    const totalKeys = Math.max(1, keys.length);
    const desiredReplicas = Math.max(
      1,
      Math.min(this.config.replicationFactor, this.nodes.length)
    );
    const distinctZones = new Set(this.nodes.map((n) => n.zone)).size;

    const capacity = new Map<string, number>();
    const currentLoad = new Map<string, number>();
    for (const node of this.nodes) {
      const share = node.weight / this.totalWeight;
      const cap = Math.max(1, Math.ceil(totalKeys * share * loadFactor));
      capacity.set(node.id, cap);
      currentLoad.set(node.id, 0);
    }

    return keys.map((key) => {
      const keyHash = hash32(key, this.config.hashAlgorithm, this.config.seed);
      const startIdx = lowerBound(this.ring, keyHash);
      const replicas: string[] = [];
      const seenNodes = new Set<string>();
      const seenZones = new Set<string>();
      let hops = 0;
      let overflowed = false;

      // Primary selection respects capacity bound.
      for (let step = 0; step < this.ring.length; step++) {
        const vnode = this.ring[(startIdx + step) % this.ring.length];
        hops++;
        if (seenNodes.has(vnode.nodeId)) continue;
        const load = currentLoad.get(vnode.nodeId) ?? 0;
        const cap = capacity.get(vnode.nodeId) ?? 1;
        if (load < cap) {
          replicas.push(vnode.nodeId);
          seenNodes.add(vnode.nodeId);
          seenZones.add(vnode.zone);
          currentLoad.set(vnode.nodeId, load + 1);
          if (step > 0) overflowed = true;
          break;
        }
        overflowed = true;
      }

      // Fallback if rounding/edge case leaves primary unfilled.
      if (replicas.length === 0) {
        const fallback = this.ring[startIdx];
        replicas.push(fallback.nodeId);
        seenNodes.add(fallback.nodeId);
        seenZones.add(fallback.zone);
        currentLoad.set(fallback.nodeId, (currentLoad.get(fallback.nodeId) ?? 0) + 1);
      }

      // Replica selection (zone-aware when enabled).
      if (this.config.zoneAware && distinctZones > 1) {
        for (
          let step = 0;
          step < this.ring.length && replicas.length < desiredReplicas;
          step++
        ) {
          const vnode = this.ring[(startIdx + step) % this.ring.length];
          if (seenNodes.has(vnode.nodeId) || seenZones.has(vnode.zone)) continue;
          seenNodes.add(vnode.nodeId);
          seenZones.add(vnode.zone);
          replicas.push(vnode.nodeId);
        }
      }

      for (
        let step = 0;
        step < this.ring.length && replicas.length < desiredReplicas;
        step++
      ) {
        const vnode = this.ring[(startIdx + step) % this.ring.length];
        if (seenNodes.has(vnode.nodeId)) continue;
        seenNodes.add(vnode.nodeId);
        replicas.push(vnode.nodeId);
      }

      return {
        key,
        keyHash,
        primary: replicas[0],
        replicas,
        hops,
        overflowed,
        ringPosition: hashToUnit(keyHash)
      };
    });
  }
}
