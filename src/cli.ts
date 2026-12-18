#!/usr/bin/env node
import {
  addClusterNode,
  compareStrategies,
  createDefaultCluster,
  createDefaultRouterConfig,
  formatHex32,
  generateWorkload,
  inspectKeyAcrossStrategies,
  type HashAlgorithm,
  type RouterConfig,
  type StrategyId,
  type WorkloadPattern
} from './core/index.js';

interface CliOptions {
  command: 'bench' | 'lookup' | 'help';
  nodes: number;
  vnodes: number;
  keys: number;
  replicas: number;
  loadFactor: number;
  pattern: WorkloadPattern;
  hash: HashAlgorithm;
  action: 'add' | 'remove' | 'az-outage';
  key: string;
  json: boolean;
  strategy: StrategyId | 'all';
}

function parseArgs(argv: string[]): CliOptions {
  const opts: CliOptions = {
    command: 'bench',
    nodes: 6,
    vnodes: 120,
    keys: 5000,
    replicas: 3,
    loadFactor: 1.25,
    pattern: 'uniform',
    hash: 'murmur3',
    action: 'add',
    key: 'user:42891',
    json: false,
    strategy: 'all'
  };

  let i = 0;
  if (argv[0] && !argv[0].startsWith('-')) {
    if (argv[0] === 'bench' || argv[0] === 'lookup' || argv[0] === 'help') {
      opts.command = argv[0];
      i = 1;
    }
  }

  for (; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];
    switch (arg) {
      case '-h':
      case '--help':
        opts.command = 'help';
        break;
      case '--nodes':
        opts.nodes = Math.max(2, Math.min(24, Number(next) || 6));
        i++;
        break;
      case '--vnodes':
        opts.vnodes = Math.max(1, Math.min(512, Number(next) || 120));
        i++;
        break;
      case '--keys':
        opts.keys = Math.max(100, Math.min(50000, Number(next) || 5000));
        i++;
        break;
      case '--replicas':
        opts.replicas = Math.max(1, Math.min(5, Number(next) || 3));
        i++;
        break;
      case '--load-factor':
        opts.loadFactor = Math.max(1.05, Math.min(3, Number(next) || 1.25));
        i++;
        break;
      case '--pattern':
        if (
          next === 'uniform' ||
          next === 'zipf' ||
          next === 'sequential' ||
          next === 'multitenant'
        ) {
          opts.pattern = next;
        }
        i++;
        break;
      case '--hash':
        if (next === 'murmur3' || next === 'fnv1a') {
          opts.hash = next;
        }
        i++;
        break;
      case '--action':
        if (next === 'add' || next === 'remove' || next === 'az-outage') {
          opts.action = next;
        }
        i++;
        break;
      case '--key':
        if (next) opts.key = next;
        i++;
        break;
      case '--strategy':
        if (
          next === 'all' ||
          next === 'consistent' ||
          next === 'bounded' ||
          next === 'rendezvous' ||
          next === 'jump' ||
          next === 'modulo'
        ) {
          opts.strategy = next;
        }
        i++;
        break;
      case '--json':
        opts.json = true;
        break;
    }
  }

  return opts;
}

function buildCluster(count: number) {
  let nodes = createDefaultCluster();
  while (nodes.length > count) nodes = nodes.slice(0, -1);
  while (nodes.length < count) nodes = addClusterNode(nodes);
  return nodes;
}

function padRight(value: string, width: number): string {
  return value.length >= width ? value : value + ' '.repeat(width - value.length);
}

function padLeft(value: string, width: number): string {
  return value.length >= width ? value : ' '.repeat(width - value.length) + value;
}

function bar(percent: number, width = 18): string {
  const filled = Math.max(0, Math.min(width, Math.round((percent / 100) * width)));
  return '█'.repeat(filled) + '░'.repeat(width - filled);
}

function printHelp() {
  console.log(`ShardLens CLI — Consistent Hashing & Shard Rebalancing Workbench

Usage:
  shardlens bench [options]    Compare all strategies & simulate topology churn
  shardlens lookup [options]   Inspect a single key across every strategy

Options:
  --nodes <n>          Initial active cluster nodes (default: 6)
  --vnodes <n>         Virtual nodes per weight unit (default: 120)
  --keys <n>           Number of workload keys (default: 5000)
  --replicas <n>       Replication factor (default: 3)
  --load-factor <c>    Bounded-load cap multiplier (default: 1.25)
  --pattern <name>     uniform | zipf | sequential | multitenant (default: uniform)
  --hash <algo>        murmur3 | fnv1a (default: murmur3)
  --action <type>      add | remove | az-outage (default: add)
  --key <string>       Key to inspect in lookup mode (default: user:42891)
  --json               Emit structured JSON output
  -h, --help           Show this help message
`);
}

function runBench(opts: CliOptions) {
  const beforeNodes = buildCluster(opts.nodes);
  let afterNodes = beforeNodes.map((n) => ({ ...n }));
  let actionLabel = '';

  if (opts.action === 'add') {
    afterNodes = addClusterNode(afterNodes);
    actionLabel = `Add node (${beforeNodes.length} -> ${afterNodes.length})`;
  } else if (opts.action === 'remove') {
    const removed = afterNodes[afterNodes.length - 1];
    afterNodes = afterNodes.map((n) => (n.id === removed.id ? { ...n, active: false } : n));
    actionLabel = `Drain ${removed.id} (${beforeNodes.length} -> ${beforeNodes.length - 1})`;
  } else {
    const zone = beforeNodes[0].zone;
    afterNodes = afterNodes.map((n) => (n.zone === zone ? { ...n, active: false } : n));
    const remaining = afterNodes.filter((n) => n.active).length;
    actionLabel = `AZ outage ${zone} (${beforeNodes.length} -> ${remaining})`;
  }

  const config: RouterConfig = {
    ...createDefaultRouterConfig(),
    hashAlgorithm: opts.hash,
    vnodesPerUnit: opts.vnodes,
    replicationFactor: opts.replicas,
    boundedLoadFactor: opts.loadFactor
  };

  const keys = generateWorkload({
    pattern: opts.pattern,
    keyCount: opts.keys,
    zipfExponent: 1.15,
    tenantCount: 40,
    seed: 42,
    customKeys: []
  });

  const rows = compareStrategies(afterNodes, beforeNodes, keys, config);

  if (opts.json) {
    console.log(JSON.stringify({ options: opts, action: actionLabel, results: rows }, null, 2));
    return;
  }

  console.log('');
  console.log('ShardLens Benchmark');
  console.log('══════════════════════════════════════════════════════════════════════════════');
  console.log(
    `Topology: ${actionLabel} | Keys: ${keys.length} (${opts.pattern}) | Vnodes: ${opts.vnodes} | Hash: ${opts.hash}`
  );
  console.log('');

  const header = [
    padRight('Strategy', 14),
    padLeft('Churn %', 9),
    padLeft('Moved', 8),
    padLeft('Skew', 7),
    padLeft('CV %', 7),
    padLeft('Jain', 7),
    padLeft('AZ Div', 8),
    '  Churn Bar'
  ].join(' ');
  console.log(header);
  console.log('─'.repeat(header.length + 18));

  for (const row of rows) {
    const churn = row.diff ? row.diff.churnPercent : 0;
    const moved = row.diff ? row.diff.movedKeys : 0;
    console.log(
      [
        padRight(row.label, 14),
        padLeft(`${churn.toFixed(1)}%`, 9),
        padLeft(String(moved), 8),
        padLeft(`${row.metrics.skewFactor.toFixed(2)}x`, 7),
        padLeft(`${(row.metrics.cv * 100).toFixed(1)}%`, 7),
        padLeft(row.metrics.jainFairness.toFixed(3), 7),
        padLeft(`${row.metrics.zoneDiversityScore.toFixed(0)}%`, 8),
        `  ${bar(churn)}`
      ].join(' ')
    );
  }

  const idealMin = rows[0]?.diff?.theoreticalMinPercent ?? 0;
  console.log('');
  console.log(`Theoretical minimum uniform churn: ${idealMin.toFixed(1)}%`);
  console.log('');
}

function runLookup(opts: CliOptions) {
  const nodes = buildCluster(opts.nodes);
  const config: RouterConfig = {
    ...createDefaultRouterConfig(),
    hashAlgorithm: opts.hash,
    vnodesPerUnit: opts.vnodes,
    replicationFactor: opts.replicas,
    boundedLoadFactor: opts.loadFactor
  };

  const results = inspectKeyAcrossStrategies(opts.key, nodes, config);
  if (opts.json) {
    console.log(JSON.stringify({ key: opts.key, nodes: nodes.length, results }, null, 2));
    return;
  }

  console.log('');
  console.log(`Key Lookup: "${opts.key}" (${nodes.length} nodes, R=${opts.replicas}, ${opts.hash})`);
  console.log('══════════════════════════════════════════════════════════════════════════════');
  console.log(
    [
      padRight('Strategy', 14),
      padRight('Hash', 12),
      padRight('Primary', 11),
      padRight('Replica Set', 32),
      padLeft('Hops', 5)
    ].join(' ')
  );
  console.log('─'.repeat(78));

  for (const entry of results) {
    console.log(
      [
        padRight(entry.label, 14),
        padRight(formatHex32(entry.result.keyHash), 12),
        padRight(entry.result.primary, 11),
        padRight(entry.result.replicas.join(' -> '), 32),
        padLeft(String(entry.result.hops), 5)
      ].join(' ')
    );
  }
  console.log('');
}

const options = parseArgs(process.argv.slice(2));
if (options.command === 'help') {
  printHelp();
} else if (options.command === 'lookup') {
  runLookup(options);
} else {
  runBench(options);
}
