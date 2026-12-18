# ShardLens

**Interactive consistent hashing, bounded-load ring, rendezvous (HRW), jump consistent hash, and shard rebalancing workbench & CLI.**

[![CI](https://github.com/birthdates/shardlens/actions/workflows/ci.yml/badge.svg)](https://github.com/birthdates/shardlens/actions/workflows/ci.yml)
[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](LICENSE)

ShardLens is a zero-runtime-dependency TypeScript hashing engine paired with an interactive browser workbench and terminal CLI. It lets distributed-systems engineers inspect key placement, compare five sharding algorithms side by side, simulate availability-zone outages and hot-key spikes, and measure exact rebalancing churn before deploying topology changes to production.

![ShardLens Consistent Hashing Ring Preview](docs/assets/ring-preview.svg)

## Why ShardLens?

Choosing a sharding strategy involves real tradeoffs between **rebalancing churn**, **load balance / tail skew**, **memory overhead**, **lookup latency**, **weighted heterogeneity**, and **multi-AZ fault tolerance**. ShardLens makes every tradeoff tangible:

![ShardLens Rebalancing Churn Comparison](docs/assets/churn-comparison.svg)

## Features

- **5 Production Hashing Strategies**
  - **Consistent Hashing Ring**: Weighted virtual nodes (`1–320` per unit) with `O(log(N·V))` binary search and optional zone-aware replica selection.
  - **Bounded-Load Consistent Hashing** (*Mirrokni, Thorup, Zadimoghaddam*): Strictly caps each node at `⌈c · (keys / weight)⌉` to absorb hot-shard spikes without cascading overload.
  - **Weighted Rendezvous Hashing (HRW)**: Stateless `−weight / ln(u)` scoring with near-ideal proportional load distribution and minimal churn.
  - **Jump Consistent Hash** (*Lamping & Veach*): Canonical 64-bit LCG implementation running in `O(ln N)` time and `O(1)` memory.
  - **Naive Modulo Baseline**: `hash(key) % N` reference to contrast catastrophic ~85% remapping against consistent algorithms.
- **Deterministic Hashing & Workloads**
  - 32-bit **MurmurHash3** (x86_32) and **FNV-1a** implementations, plus seeded 64-bit derivation and Mulberry32 PRNG.
  - Synthetic workloads: **Uniform IDs**, **Zipfian hot-key skew**, **Sequential IDs**, **Multi-tenant composite keys**, and **Custom key lists**.
- **Rigorous Operational Metrics**
  - Exact rebalancing churn `%`, moved key count, amplification over the theoretical minimum `|ΔN| / max(N₁, N₂)`, hot skew (`max / ideal`), coefficient of variation (CV), Gini coefficient, Jain's fairness index, and AZ diversity score.
  - Directed migration edges (`from → to`) and per-node delta tracking.
- **Interactive Web Workbench + Terminal CLI**
  - SVG ring visualizer with ownership arcs, virtual node ticks, sample key dots, and live key-lookup ray inspection.
  - Scriptable `shardlens` CLI supporting formatted ASCII reports and structured `--json` output for CI pipelines.

## Quick Start

```bash
git clone https://github.com/birthdates/shardlens.git
cd shardlens
npm install
npm run dev
```

Open the local URL printed by Vite to launch the interactive workbench.

### Build, Test, and Typecheck

```bash
npm run typecheck   # Strict TypeScript checking across core, UI, and tests
npm test            # Vitest unit & property test suite
npm run build       # Production Vite bundle (dist/) + CLI build (dist-cli/)
```

## CLI Usage

```bash
# Compare all 5 strategies on a 6 -> 7 node scale-up
node dist-cli/cli.js bench --nodes 6 --vnodes 120 --keys 5000 --action add

# Simulate an availability-zone outage with Zipfian hot-key skew
node dist-cli/cli.js bench --nodes 6 --pattern zipf --action az-outage

# Inspect replica placement for a single key across every strategy
node dist-cli/cli.js lookup --key user:42891

# Emit structured JSON for automation
node dist-cli/cli.js bench --nodes 8 --action remove --json
```

### Example Terminal Output

```text
ShardLens Benchmark
══════════════════════════════════════════════════════════════════════════════
Topology: Add node (6 -> 7) | Keys: 5000 (uniform) | Vnodes: 120 | Hash: murmur3

Strategy         Churn %    Moved    Skew    CV %    Jain   AZ Div   Churn Bar
────────────────────────────────────────────────────────────────────────────────────────────────
Consistent         13.5%      673   1.13x    6.4%   0.996     100%   ██░░░░░░░░░░░░░░░░
Bounded Load       13.5%      673   1.13x    6.4%   0.996     100%   ██░░░░░░░░░░░░░░░░
Rendezvous         14.4%      719   1.04x    2.3%   0.999     100%   ███░░░░░░░░░░░░░░░
Jump Hash          14.0%      700   1.07x    5.0%   0.997     100%   ███░░░░░░░░░░░░░░░
Modulo             85.4%     4272   1.05x    3.8%   0.999     100%   ███████████████░░░

Theoretical minimum uniform churn: 14.3%
```

```text
Key Lookup: "user:42891" (6 nodes, R=3, murmur3)
══════════════════════════════════════════════════════════════════════════════
Strategy       Hash         Primary     Replica Set                       Hops
──────────────────────────────────────────────────────────────────────────────
Consistent     0x64fe63be   shard-03    shard-03 -> shard-05 -> shard-04     4
Bounded Load   0x64fe63be   shard-03    shard-03 -> shard-05 -> shard-04     1
Rendezvous     0x64fe63be   shard-03    shard-03 -> shard-02 -> shard-04     6
Jump Hash      0x64fe63be   shard-01    shard-01 -> shard-02 -> shard-03     2
Modulo         0x64fe63be   shard-05    shard-05 -> shard-06 -> shard-01     1
```

## Architecture

```text
shardlens/
├── src/
│   ├── core/                     # Zero-dependency pure TypeScript engine
│   │   ├── hash.ts               # MurmurHash3 (32-bit), FNV-1a, 64-bit helper, Mulberry32 PRNG
│   │   ├── metrics.ts            # CV, Gini, Jain fairness, skew, migration diff & edges
│   │   ├── workload.ts           # Uniform, Zipf, sequential, multi-tenant, custom generators
│   │   ├── simulation.ts         # Cluster state helpers & cross-strategy runners
│   │   ├── types.ts              # Shared domain types and strategy metadata
│   │   └── strategies/           # Consistent, Bounded-Load, Rendezvous, Jump, Modulo
│   ├── cli.ts                    # Terminal benchmark & lookup CLI
│   └── ui/                       # React + Vite interactive workbench
│       ├── App.tsx
│       ├── styles.css
│       └── components/           # HashRingSvg, LoadBarChart, StrategyComparisonTable, MigrationPanel
├── tests/                        # Unit & property tests (Vitest)
├── scripts/generate-previews.mjs # Generates real engine-backed SVG previews
├── docs/
│   ├── ARCHITECTURE.md
│   ├── STRATEGIES.md
│   └── assets/
└── .github/workflows/ci.yml      # Matrix CI across Node 20 & 22
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/STRATEGIES.md](docs/STRATEGIES.md) for deep dives.

## Regenerating README Previews

```bash
npm run build:cli && npm run previews
```

## Contributing

Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) for development guidelines.

## License

ShardLens is licensed under the **GNU General Public License v3.0 (GPL-3.0)**. See [LICENSE](LICENSE) for the full text.
