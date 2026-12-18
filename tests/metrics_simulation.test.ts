import { describe, expect, it } from 'vitest';
import {
  ALL_STRATEGIES,
  addClusterNode,
  compareStrategies,
  computeDistributionMetrics,
  createDefaultCluster,
  createDefaultRouterConfig,
  createRouter,
  generateWorkload,
  inspectKeyAcrossStrategies
} from '../src/core/index.js';

describe('metrics, workloads, and simulation helpers', () => {
  it('generates deterministic workloads for every pattern', () => {
    const patterns = ['uniform', 'zipf', 'sequential', 'multitenant'] as const;
    for (const pattern of patterns) {
      const a = generateWorkload({
        pattern,
        keyCount: 250,
        zipfExponent: 1.2,
        tenantCount: 15,
        seed: 101,
        customKeys: []
      });
      const b = generateWorkload({
        pattern,
        keyCount: 250,
        zipfExponent: 1.2,
        tenantCount: 15,
        seed: 101,
        customKeys: []
      });
      expect(a).toHaveLength(250);
      expect(a).toEqual(b);
    }
  });

  it('trims and filters blank lines in custom workloads', () => {
    const keys = generateWorkload({
      pattern: 'custom',
      keyCount: 10,
      zipfExponent: 1,
      tenantCount: 1,
      seed: 1,
      customKeys: ['  a  ', '', '   ', 'b']
    });
    expect(keys).toEqual(['a', 'b']);
  });

  it('computes valid fairness, gini, cv, and skew metrics', () => {
    const nodes = createDefaultCluster();
    const cfg = createDefaultRouterConfig();
    const keys = generateWorkload({
      pattern: 'uniform',
      keyCount: 2000,
      zipfExponent: 1.1,
      tenantCount: 20,
      seed: 55,
      customKeys: []
    });
    const placements = createRouter(nodes, cfg).routeBatch(keys);
    const metrics = computeDistributionMetrics('consistent', nodes, placements, true);

    expect(metrics.totalKeys).toBe(2000);
    expect(metrics.activeNodes).toBe(6);
    expect(metrics.jainFairness).toBeGreaterThan(0.9);
    expect(metrics.jainFairness).toBeLessThanOrEqual(1);
    expect(metrics.gini).toBeGreaterThanOrEqual(0);
    expect(metrics.gini).toBeLessThan(0.2);
    expect(metrics.skewFactor).toBeGreaterThanOrEqual(1);
    expect(metrics.zoneDiversityScore).toBe(100);
  });

  it('compareStrategies returns a row for every strategy with migration diffs', () => {
    const before = createDefaultCluster();
    const after = addClusterNode(before);
    const keys = generateWorkload({
      pattern: 'sequential',
      keyCount: 1000,
      zipfExponent: 1.1,
      tenantCount: 10,
      seed: 7,
      customKeys: []
    });
    const rows = compareStrategies(after, before, keys, createDefaultRouterConfig());
    expect(rows.map((r) => r.strategy)).toEqual(ALL_STRATEGIES);
    for (const row of rows) {
      expect(row.diff).not.toBeNull();
      expect(row.diff?.totalKeys).toBe(1000);
    }
  });

  it('inspectKeyAcrossStrategies returns replica sets for all strategies', () => {
    const nodes = createDefaultCluster();
    const results = inspectKeyAcrossStrategies('session:9921', nodes, createDefaultRouterConfig());
    expect(results).toHaveLength(ALL_STRATEGIES.length);
    for (const entry of results) {
      expect(entry.result.primary).toBeTruthy();
      expect(entry.result.replicas).toHaveLength(3);
    }
  });
});
