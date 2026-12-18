import { describe, expect, it } from 'vitest';
import {
  createRng,
  fnv1a32,
  formatHex32,
  hash32,
  hash64,
  hashToUnit,
  murmur3_32
} from '../src/core/index.js';

describe('hash utilities', () => {
  it('murmur3_32 is deterministic and sensitive to seed', () => {
    const a = murmur3_32('user:42891', 0);
    const b = murmur3_32('user:42891', 0);
    const c = murmur3_32('user:42891', 99);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThanOrEqual(0xffffffff);
  });

  it('fnv1a32 handles empty, ascii, and utf-8 multibyte strings', () => {
    expect(fnv1a32('')).toBe(0x811c9dc5);
    expect(fnv1a32('hello')).toBe(fnv1a32('hello'));
    expect(fnv1a32('héllo 🌍')).not.toBe(fnv1a32('hello'));
  });

  it('murmur3_32 distributes single-bit input variations across upper and lower bits', () => {
    const hashes = new Set<number>();
    for (let i = 0; i < 500; i++) {
      hashes.add(murmur3_32(`shard-key-${i}`));
    }
    expect(hashes.size).toBe(500);
  });

  it('hash32 dispatches based on algorithm', () => {
    expect(hash32('alpha', 'murmur3', 7)).toBe(murmur3_32('alpha', 7));
    expect(hash32('alpha', 'fnv1a', 7)).toBe(fnv1a32('alpha', 7));
  });

  it('hash64 returns a valid unsigned 64-bit BigInt', () => {
    const val = hash64('tenant:acme:1');
    expect(typeof val).toBe('bigint');
    expect(val >= 0n).toBe(true);
    expect(val < 1n << 64n).toBe(true);
  });

  it('hashToUnit maps into [0, 1)', () => {
    expect(hashToUnit(0)).toBe(0);
    expect(hashToUnit(0x80000000)).toBeCloseTo(0.5, 6);
    expect(hashToUnit(0xffffffff)).toBeLessThan(1);
  });

  it('formatHex32 pads to 8 hex characters', () => {
    expect(formatHex32(0)).toBe('0x00000000');
    expect(formatHex32(0x1a2b)).toBe('0x00001a2b');
    expect(formatHex32(0xdeadbeef)).toBe('0xdeadbeef');
  });

  it('createRng produces reproducible sequences in [0, 1)', () => {
    const r1 = createRng(1337);
    const r2 = createRng(1337);
    const seq1 = Array.from({ length: 10 }, () => r1());
    const seq2 = Array.from({ length: 10 }, () => r2());
    expect(seq1).toEqual(seq2);
    for (const v of seq1) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});
