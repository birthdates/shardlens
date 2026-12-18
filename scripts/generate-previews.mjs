import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  addClusterNode,
  compareStrategies,
  createDefaultCluster,
  createDefaultRouterConfig,
  createRouter,
  formatHex32,
  generateWorkload
} from '../dist-cli/core/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const assetsDir = join(__dirname, '..', 'docs', 'assets');

const nodes = createDefaultCluster();
const afterNodes = addClusterNode(nodes);
const config = createDefaultRouterConfig();
const keys = generateWorkload({
  pattern: 'uniform',
  keyCount: 5000,
  zipfExponent: 1.15,
  tenantCount: 40,
  seed: 42,
  customKeys: []
});

const colorById = new Map(nodes.map((n) => [n.id, n.color]));
const router = createRouter(nodes, config);
const arcs = router.getRingArcs();
const vnodes = router.getVirtualNodes();
const placements = router.routeBatch(keys);
const lookup = router.route('user:42891');
const rows = compareStrategies(afterNodes, nodes, keys, config);

function polar(cx, cy, frac, r) {
  const angle = frac * Math.PI * 2 - Math.PI / 2;
  return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
}

function arcPath(cx, cy, startFrac, endFrac, r) {
  let span = endFrac - startFrac;
  if (span <= 0) return '';
  if (span >= 0.9999) span = 0.9999;
  const [x1, y1] = polar(cx, cy, startFrac, r);
  const [x2, y2] = polar(cx, cy, startFrac + span, r);
  const large = span > 0.5 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

// 1. Ring preview SVG
const cx = 250;
const cy = 245;
const ringSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 920 490" width="920" height="490">
  <rect width="920" height="490" rx="16" fill="#090d14" stroke="#1e293b"/>
  <text x="34" y="42" fill="#f1f5f9" font-family="ui-sans-serif, system-ui, sans-serif" font-size="20" font-weight="700">ShardLens — Consistent Hashing Ring Workbench</text>
  <text x="34" y="64" fill="#94a3b8" font-family="ui-monospace, monospace" font-size="12">6 nodes · 720 virtual tokens · MurmurHash3 · R=3 zone-aware · 5,000 keys</text>

  <!-- Ring -->
  <circle cx="${cx}" cy="${cy}" r="168" fill="none" stroke="#1e293b" stroke-width="1" stroke-dasharray="3 5"/>
  <circle cx="${cx}" cy="${cy}" r="118" fill="none" stroke="#1e293b" stroke-width="1" stroke-opacity="0.5"/>
  ${arcs
    .map((a) => {
      const d = arcPath(cx, cy, a.angleStart, a.angleEnd, 146);
      if (!d) return '';
      return `<path d="${d}" fill="none" stroke="${colorById.get(a.nodeId) ?? '#64748b'}" stroke-width="22" stroke-opacity="0.78"/>`;
    })
    .join('\n  ')}
  ${vnodes
    .filter((_, i) => i % 4 === 0)
    .map((vn) => {
      const f = vn.hash / 0x100000000;
      const [x1, y1] = polar(cx, cy, f, 158);
      const [x2, y2] = polar(cx, cy, f, 165);
      return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${colorById.get(vn.nodeId) ?? '#94a3b8'}" stroke-width="1.2" stroke-opacity="0.85"/>`;
    })
    .join('\n  ')}
  ${placements
    .filter((_, i) => i % 28 === 0)
    .slice(0, 170)
    .map((p, i) => {
      const [x, y] = polar(cx, cy, p.ringPosition, 118 - (i % 3) * 8);
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.2" fill="${colorById.get(p.primary) ?? '#94a3b8'}" fill-opacity="0.82"/>`;
    })
    .join('\n  ')}

  ${(() => {
    const [ix, iy] = polar(cx, cy, lookup.ringPosition, 134);
    const [ox, oy] = polar(cx, cy, lookup.ringPosition, 176);
    const c = colorById.get(lookup.primary) ?? '#38bdf8';
    return `<line x1="${cx}" y1="${cy}" x2="${ox.toFixed(1)}" y2="${oy.toFixed(1)}" stroke="${c}" stroke-width="2" stroke-dasharray="4 3"/>
  <circle cx="${ix.toFixed(1)}" cy="${iy.toFixed(1)}" r="5.5" fill="${c}" stroke="#fff" stroke-width="2"/>`;
  })()}

  <circle cx="${cx}" cy="${cy}" r="66" fill="#0f1623" stroke="#1e293b"/>
  <text x="${cx}" y="${cy - 14}" text-anchor="middle" fill="#64748b" font-family="ui-sans-serif, system-ui, sans-serif" font-size="10" letter-spacing="0.08em">ACTIVE RING</text>
  <text x="${cx}" y="${cy + 10}" text-anchor="middle" fill="#f1f5f9" font-family="ui-monospace, monospace" font-size="20" font-weight="700">6 nodes</text>
  <text x="${cx}" y="${cy + 30}" text-anchor="middle" fill="#94a3b8" font-family="ui-monospace, monospace" font-size="11">${vnodes.length} tokens</text>

  <!-- Right Panel: Load Bars -->
  <rect x="478" y="92" width="408" height="240" rx="12" fill="#0f1623" stroke="#1e293b"/>
  <text x="500" y="120" fill="#f1f5f9" font-family="ui-sans-serif, system-ui, sans-serif" font-size="14" font-weight="600">Shard Load Distribution (5,000 keys)</text>
  ${(() => {
    const stats = rows[0].metrics.nodeStats.filter((s) => s.active).slice(0, 6);
    const counts = new Map();
    for (const p of placements) counts.set(p.primary, (counts.get(p.primary) ?? 0) + 1);
    const ideal = keys.length / nodes.length;
    const maxV = Math.max(ideal * 1.2, ...Array.from(counts.values()));
    return nodes
      .map((n, idx) => {
        const y = 148 + idx * 29;
        const count = counts.get(n.id) ?? 0;
        const w = (count / maxV) * 235;
        const iw = (ideal / maxV) * 235;
        const pct = (((count - ideal) / ideal) * 100).toFixed(1);
        const sign = Number(pct) > 0 ? '+' : '';
        return `<circle cx="506" cy="${y + 4}" r="4" fill="${n.color}"/>
  <text x="518" y="${y + 8}" fill="#e2e8f0" font-family="ui-monospace, monospace" font-size="11.5">${n.id}</text>
  <rect x="590" y="${y - 2}" width="235" height="11" rx="4" fill="#090d14" stroke="#1e293b"/>
  <rect x="590" y="${y - 2}" width="${w.toFixed(1)}" height="11" rx="4" fill="${n.color}" fill-opacity="0.88"/>
  <line x1="${(590 + iw).toFixed(1)}" y1="${y - 5}" x2="${(590 + iw).toFixed(1)}" y2="${y + 12}" stroke="#e2e8f0" stroke-width="1.5" stroke-opacity="0.7"/>
  <text x="868" y="${y + 8}" text-anchor="end" fill="#94a3b8" font-family="ui-monospace, monospace" font-size="10.5">${sign}${pct}%</text>`;
      })
      .join('\n  ') + (stats.length ? '' : '');
  })()}

  <!-- Right Panel: Key Lookup -->
  <rect x="478" y="348" width="408" height="106" rx="12" fill="#0f1623" stroke="#1e293b"/>
  <text x="500" y="376" fill="#f1f5f9" font-family="ui-sans-serif, system-ui, sans-serif" font-size="14" font-weight="600">Inspected Key Placement</text>
  <text x="864" y="376" text-anchor="end" fill="#38bdf8" font-family="ui-monospace, monospace" font-size="12">${formatHex32(lookup.keyHash)}</text>
  <text x="500" y="402" fill="#94a3b8" font-family="ui-monospace, monospace" font-size="12">key: "user:42891"  ·  ring pos: ${(lookup.ringPosition * 100).toFixed(1)}%</text>
  <text x="500" y="428" fill="#e2e8f0" font-family="ui-monospace, monospace" font-size="12">replicas: ${lookup.replicas.join('  →  ')}</text>
</svg>
`;

writeFileSync(join(assetsDir, 'ring-preview.svg'), ringSvg, 'utf8');

// 2. Churn comparison SVG
const churnSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 920 340" width="920" height="340">
  <rect width="920" height="340" rx="16" fill="#090d14" stroke="#1e293b"/>
  <text x="34" y="42" fill="#f1f5f9" font-family="ui-sans-serif, system-ui, sans-serif" font-size="19" font-weight="700">Rebalancing Churn: Scale Cluster 6 → 7 Nodes</text>
  <text x="34" y="64" fill="#94a3b8" font-family="ui-monospace, monospace" font-size="12">5,000 uniform keys · MurmurHash3 · 120 vnodes/node · theoretical minimum = 14.3%</text>

  ${rows
    .map((row, idx) => {
      const y = 104 + idx * 42;
      const churn = row.diff?.churnPercent ?? 0;
      const moved = row.diff?.movedKeys ?? 0;
      const width = (churn / 100) * 560;
      const color = churn > 50 ? '#fb7185' : churn > 25 ? '#fbbf24' : '#34d399';
      return `<text x="34" y="${y + 15}" fill="#e2e8f0" font-family="ui-sans-serif, system-ui, sans-serif" font-size="13" font-weight="600">${row.label}</text>
  <rect x="172" y="${y}" width="560" height="22" rx="6" fill="#0f1623" stroke="#1e293b"/>
  <rect x="172" y="${y}" width="${width.toFixed(1)}" height="22" rx="6" fill="${color}" fill-opacity="0.88"/>
  <text x="748" y="${y + 15}" fill="${color}" font-family="ui-monospace, monospace" font-size="13" font-weight="700">${churn.toFixed(1)}%</text>
  <text x="886" y="${y + 15}" text-anchor="end" fill="#94a3b8" font-family="ui-monospace, monospace" font-size="11.5">${moved.toLocaleString()} moved</text>`;
    })
    .join('\n  ')}

  <!-- Theoretical min vertical line (14.3%) -->
  <line x1="${(172 + 0.1428 * 560).toFixed(1)}" y1="92" x2="${(172 + 0.1428 * 560).toFixed(1)}" y2="306" stroke="#38bdf8" stroke-width="1.5" stroke-dasharray="4 4"/>
  <text x="${(172 + 0.1428 * 560).toFixed(1)}" y="324" text-anchor="middle" fill="#38bdf8" font-family="ui-monospace, monospace" font-size="10.5">ideal min (14.3%)</text>
</svg>
`;

writeFileSync(join(assetsDir, 'churn-comparison.svg'), churnSvg, 'utf8');
console.log('Generated docs/assets/ring-preview.svg and docs/assets/churn-comparison.svg');
