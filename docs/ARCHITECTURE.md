# Architecture

ShardLens separates its algorithmic core from both the terminal CLI and the browser UI so that every metric, visualization, and benchmark shares identical deterministic behavior.

## Layer Overview

1. **Core Engine (`src/core/`)** — Zero runtime dependencies, pure ESM TypeScript.
   - `hash.ts`: Implements UTF-8 deterministic hashing (`murmur3_32`, `fnv1a32`, `hash64`) and a reproducible Mulberry32 PRNG (`createRng`).
   - `strategies/`: Five interchangeable routers implementing the `ClusterRouter` interface (`route`, `routeBatch`, `getVirtualNodes`, `getRingArcs`).
   - `workload.ts`: Deterministic synthetic key generators supporting uniform, Zipfian, sequential, multi-tenant, and custom pasted workloads.
   - `metrics.ts`: Weight-normalized distribution statistics (`cv`, `gini`, `jainFairness`, `skewFactor`, `zoneDiversityScore`) and exact migration diff computation (`movedKeys`, `churnPercent`, `amplification`, `edges`, `sampleMoves`).
   - `simulation.ts`: Convenience runners (`compareStrategies`, `inspectKeyAcrossStrategies`) and cluster mutation helpers.

2. **CLI (`src/cli.ts`)** — Compiled separately with `tsconfig.cli.json` into `dist-cli/` so it runs directly in Node >= 20 with no browser APIs or bundler required.

3. **Interactive Workbench (`src/ui/`)** — React 18 + Vite application that runs the core engine synchronously in the browser via `useMemo` hooks, keeping all topology mutations and parameter sweeps responsive for up to 20,000 keys.

## Design Invariants

- **Determinism**: Given the same `seed`, `nodes`, `hashAlgorithm`, and `workload`, every router produces byte-for-byte identical placements across Node and browsers.
- **Weight Fairness**: Statistical dispersion metrics normalize each active node's observed share by its configured weight share (`ratioToIdeal = observed / ideal`).
- **Zone Awareness**: When `zoneAware` is enabled and multiple availability zones are active, replica selection performs a two-pass ring/ranking scan: first picking distinct zones, then filling remaining replica slots from distinct physical nodes.
- **Zero External Core Dependencies**: Only `lucide-react`, `react`, and `react-dom` are runtime dependencies for the web UI; `src/core/` uses standard Web/ES2022 APIs (`TextEncoder`, `BigInt`) exclusively.
