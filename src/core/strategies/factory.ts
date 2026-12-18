import type { ClusterNode, ClusterRouter, RouterConfig } from '../types.js';
import { BoundedLoadRingRouter } from './boundedLoadRing.js';
import { ConsistentRingRouter } from './consistentRing.js';
import { JumpHashRouter } from './jumpHash.js';
import { ModuloRouter } from './modulo.js';
import { RendezvousRouter } from './rendezvous.js';

export function createRouter(nodes: ClusterNode[], config: RouterConfig): ClusterRouter {
  switch (config.strategy) {
    case 'consistent':
      return new ConsistentRingRouter(nodes, config);
    case 'bounded':
      return new BoundedLoadRingRouter(nodes, config);
    case 'rendezvous':
      return new RendezvousRouter(nodes, config);
    case 'jump':
      return new JumpHashRouter(nodes, config);
    case 'modulo':
      return new ModuloRouter(nodes, config);
  }
}
