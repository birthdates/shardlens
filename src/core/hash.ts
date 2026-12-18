import type { HashAlgorithm } from './types.js';

const encoder = new TextEncoder();

export const UINT32_MAX = 0x100000000;

/**
 * 32-bit MurmurHash3 (x86_32) with full avalanche finalizer.
 * Produces well-distributed unsigned 32-bit integers.
 */
export function murmur3_32(input: string, seed = 0): number {
  const bytes = encoder.encode(input);
  const len = bytes.length;
  const c1 = 0xcc9e2d51;
  const c2 = 0x1b873593;

  let h1 = seed >>> 0;
  const nblocks = len >>> 2;

  for (let i = 0; i < nblocks; i++) {
    const offset = i * 4;
    let k1 =
      (bytes[offset] & 0xff) |
      ((bytes[offset + 1] & 0xff) << 8) |
      ((bytes[offset + 2] & 0xff) << 16) |
      ((bytes[offset + 3] & 0xff) << 24);

    k1 = Math.imul(k1, c1);
    k1 = (k1 << 15) | (k1 >>> 17);
    k1 = Math.imul(k1, c2);

    h1 ^= k1;
    h1 = (h1 << 13) | (h1 >>> 19);
    h1 = (Math.imul(h1, 5) + 0xe6546b64) >>> 0;
  }

  let k1 = 0;
  const tail = nblocks * 4;
  const rem = len & 3;
  if (rem > 0) {
    if (rem >= 3) k1 ^= (bytes[tail + 2] & 0xff) << 16;
    if (rem >= 2) k1 ^= (bytes[tail + 1] & 0xff) << 8;
    k1 ^= bytes[tail] & 0xff;
    k1 = Math.imul(k1, c1);
    k1 = (k1 << 15) | (k1 >>> 17);
    k1 = Math.imul(k1, c2);
    h1 ^= k1;
  }

  h1 ^= len;
  h1 ^= h1 >>> 16;
  h1 = Math.imul(h1, 0x85ebca6b);
  h1 ^= h1 >>> 13;
  h1 = Math.imul(h1, 0xc2b2ae35);
  h1 ^= h1 >>> 16;

  return h1 >>> 0;
}

/**
 * 32-bit FNV-1a hash function. Fast and simple non-cryptographic hash.
 */
export function fnv1a32(input: string, seed = 0): number {
  const bytes = encoder.encode(input);
  let hash = (0x811c9dc5 ^ (seed >>> 0)) >>> 0;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/**
 * Hash a string to an unsigned 32-bit integer using the selected algorithm.
 */
export function hash32(
  input: string,
  algorithm: HashAlgorithm = 'murmur3',
  seed = 0
): number {
  return algorithm === 'fnv1a' ? fnv1a32(input, seed) : murmur3_32(input, seed);
}

/**
 * Hash a string to a deterministic unsigned 64-bit BigInt (used by Jump Hash).
 */
export function hash64(
  input: string,
  algorithm: HashAlgorithm = 'murmur3',
  seed = 0
): bigint {
  const hi = BigInt(hash32(input, algorithm, seed));
  const lo = BigInt(hash32(input, algorithm, (seed + 0x9e3779b9) >>> 0));
  return (hi << 32n) | lo;
}

/**
 * Map an unsigned 32-bit hash onto [0, 1).
 */
export function hashToUnit(hash: number): number {
  return (hash >>> 0) / UINT32_MAX;
}

/**
 * Deterministic 32-bit PRNG (Mulberry32) for reproducible workloads.
 */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / UINT32_MAX;
  };
}

/**
 * Format an unsigned 32-bit integer as fixed-width hex (e.g. 0x9f3a1204).
 */
export function formatHex32(value: number): string {
  return `0x${(value >>> 0).toString(16).padStart(8, '0')}`;
}
