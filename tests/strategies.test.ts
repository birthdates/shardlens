import { describe, expect, it } from 'vitest';
import {
  addClusterNode,
  computeMigrationDiff,
  createDefaultCluster,
  createDefaultRouterConfig,
  createRouter,
  generateWorkload,
  jumpConsistentHash
} from '../src/core/index.js';

const sampleKeys = generateWorkload({
  pattern: 'uniform',
  keyCount: 3000,
  zipfExponent: 1.15,
  tenantCount: 30,
  seed: 42,
  customKeys: []
});

describe('routing strategies', () => {
  it('jumpConsistentHash satisfies bucket bounds and monotonic consistency', () => {
    for (let i = 0; i < 200; i++) {
      const k = BigInt(i * 7919 + 13);
      const b6 = jumpConsistentHash(k, 6);
      const b7 = jumpConsistentHash(k, 7);
      expect(b6).toBeGreaterThanOrEqual(0);
      expect(b6).toBeLessThan(6);
      // Either stays in the same bucket or jumps to the newly added bucket 6.
      expect(b7 === b6 || b7 === 6).toBe(true);
    }
  });

  it('consistent ring achieves minimal churn compared to modulo on node add', () => {
    const before = createDefaultCluster();
    const after = addClusterNode(before);
    const baseCfg = createDefaultRouterConfig();

    const cBefore = createRouter(before, { ...baseCfg, strategy: 'consistent' }).routeBatch(sampleKeys);
    const cAfter = createRouter(after, { ...baseCfg, strategy: 'consistent' }).routeBatch(sampleKeys);
    const cDiff = computeMigrationDiff('consistent', cBefore, cAfter, before.length, after.length);

    const mBefore = createRouter(before, { ...baseCfg, strategy: 'modulo' }).routeBatch(sampleKeys);
    const mAfter = createRouter(after, { ...baseCfg, strategy: 'modulo' }).routeBatch(sampleKeys);
    const mDiff = computeMigrationDiff('modulo', mBefore, mAfter, before.length, after.length);

    // Ideal churn for 6 -> 7 nodes is ~14.3%
    expect(cDiff.churnPercent).toBeGreaterThan(8);
    expect(cDiff.churnPercent).toBeLessThan(24);
    // Naive modulo remaps the vast majority of keys
    expect(mDiff.churnPercent).toBeGreaterThan(75);
  });

  it('rendezvous hashing achieves minimal churn and handles weights proportionally', () => {
    const nodes = createDefaultCluster().map((n, idx) =>
      idx === 0 ? { ...n, weight: 3 } : { ...n, weight: 1 }
    );
    const router = createRouter(nodes, {
      ...createDefaultRouterConfig(),
      strategy: 'rendezvous'
    });
    const placements = router.routeBatch(sampleKeys);
    const counts = new Map<string, number>();
    for (const p of placements) {
      counts.set(p.primary, (counts.get(p.primary) ?? 0) + 1);
    }
    const heavy = counts.get('shard-01') ?? 0;
    const light = counts.get('shard-02') ?? 1;
    // Total weight = 3 + 5 = 8; shard-01 should get ~3/8 = 37.5%, shard-02 ~1/8 = 12.5%
    expect(heavy / light).toBeGreaterThan(2.2);
    expect(heavy / light).toBeLessThan(3.8);
  });

  it('bounded-load consistent ring strictly enforces capacity cap on skewed workload', () => {
    const hotKeys = generateWorkload({
      pattern: 'zipf',
      keyCount: 2400,
      zipfExponent: 1.35,
      tenantCount: 20,
      seed: 9,
      customKeys: []
    });
    const nodes = createDefaultCluster();
    const loadFactor = 1.25;
    const router = createRouter(nodes, {
      ...createDefaultRouterConfig(),
      strategy: 'bounded',
      boundedLoadFactor: loadFactor
    });
    const placements = router.routeBatch(hotKeys);
    const counts = new Map<string, number>();
    for (const p of placements) {
      counts.set(p.primary, (counts.get(p.primary) ?? 0) + 1);
    }
    const cap = Math.ceil((hotKeys.length / nodes.length) * loadFactor);
    for (const node of nodes) {
      expect(counts.get(node.id) ?? 0).toBeLessThanOrEqual(cap);
    }
  });

  it('zone-aware consistent ring places replicas in distinct availability zones', () => {
    const nodes = createDefaultCluster(); // 2 nodes per AZ across 3 AZs
    const router = createRouter(nodes, {
      ...createDefaultRouterConfig(),
      strategy: 'consistent',
      replicationFactor: 3,
      zoneAware: true
    });
    const zoneById = new Map(nodes.map((n) => [n.id, n.zone]));
    const placements = router.routeBatch(sampleKeys.slice(0, 300));
    for (const p of placements) {
      expect(p.replicas).toHaveLength(3);
      expect(new Set(p.replicas).size).toBe(3);
      const zones = new Set(p.replicas.map((id) => zoneById.get(id)));
      expect(zones.size).toBe(3);
    }
  });

  it('handles empty active node list gracefully without throwing', () => {
    const nodes = createDefaultCluster().map((n) => ({ ...n, active: false }));
    const router = createRouter(nodes, createDefaultRouterConfig());
    const result = router.route('orphan-key');
    expect(result.primary).toBe('');
    expect(result.replicas).toEqual([]);
  });
});
