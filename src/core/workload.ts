import { createRng } from './hash.js';
import type { WorkloadConfig } from './types.js';

/**
 * Generates deterministic synthetic key workloads for benchmarking and simulation.
 */
export function generateWorkload(config: WorkloadConfig): string[] {
  if (config.pattern === 'custom') {
    return config.customKeys
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
  }

  const count = Math.max(1, Math.min(50000, Math.round(config.keyCount)));
  const rng = createRng(config.seed);

  switch (config.pattern) {
    case 'uniform': {
      const keys: string[] = new Array(count);
      for (let i = 0; i < count; i++) {
        const a = Math.floor(rng() * 0xffffffff)
          .toString(16)
          .padStart(8, '0');
        const b = Math.floor(rng() * 0xffff)
          .toString(16)
          .padStart(4, '0');
        keys[i] = `obj:${a}-${b}`;
      }
      return keys;
    }

    case 'sequential': {
      const keys: string[] = new Array(count);
      for (let i = 0; i < count; i++) {
        keys[i] = `order:${String(100000 + i)}`;
      }
      return keys;
    }

    case 'multitenant': {
      const tenants = Math.max(2, Math.round(config.tenantCount));
      const keys: string[] = new Array(count);
      for (let i = 0; i < count; i++) {
        const tenantId = Math.floor(Math.pow(rng(), 1.6) * tenants) + 1;
        const userId = Math.floor(rng() * 100000);
        const kind = i % 3 === 0 ? 'session' : i % 3 === 1 ? 'profile' : 'cache';
        keys[i] = `t${tenantId}:${kind}:${userId}`;
      }
      return keys;
    }

    case 'zipf': {
      // Zipfian distribution over a hot vocabulary so popular keys repeat heavily.
      const s = Math.max(0.5, Math.min(2.2, config.zipfExponent));
      const vocabSize = Math.max(25, Math.min(250, Math.floor(count / 8)));
      const cdf: number[] = new Array(vocabSize);
      let harmonic = 0;
      for (let r = 1; r <= vocabSize; r++) {
        harmonic += 1 / Math.pow(r, s);
        cdf[r - 1] = harmonic;
      }
      for (let r = 0; r < vocabSize; r++) {
        cdf[r] /= harmonic;
      }

      const keys: string[] = new Array(count);
      for (let i = 0; i < count; i++) {
        const u = rng();
        let lo = 0;
        let hi = vocabSize - 1;
        while (lo < hi) {
          const mid = (lo + hi) >>> 1;
          if (cdf[mid] < u) lo = mid + 1;
          else hi = mid;
        }
        keys[i] = `hotkey:${String(lo + 1).padStart(3, '0')}`;
      }
      return keys;
    }
  }
}
