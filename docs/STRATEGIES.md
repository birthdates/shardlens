# Hashing Strategies Reference

| Strategy | Lookup Time | Memory | Weighted | Bounded Load | Ideal Churn (N → N+1) | Best For |
| --- | --- | --- | --- | --- | --- | --- |
| **Consistent Ring** | `O(log(N·V))` | `O(N·V)` | Yes | No | `~1 / (N+1)` | General-purpose caches, Dynamo-style rings |
| **Bounded-Load Ring** | `O(log(N·V) + k)` | `O(N·V)` | Yes | Yes | `~1 / (N+1)` + bounded overflow | Hot-key / skewed workloads, multi-tenant stores |
| **Rendezvous (HRW)** | `O(N)` | `O(N)` | Yes | No | `~1 / (N+1)` | Small-to-medium clusters with zero ring state |
| **Jump Consistent Hash** | `O(ln N)` | `O(1)` | No | No | `~1 / (N+1)` | Uniform sharded storage indexed `0..N-1` |
| **Naive Modulo** | `O(1)` | `O(N)` | No | No | `~N / (N+1)` | Baseline comparison only |

## Mathematical Notes

### Consistent Hashing with Virtual Nodes
Each active node of weight `w` receives `round(w × vnodesPerUnit)` virtual tokens hashed onto the 32-bit ring `[0, 2^32)`. A key's primary node is found via binary search (`lowerBound`) clockwise from `hash(key)`. Higher `vnodesPerUnit` reduces variance approximately as `O(1 / √V)` at the cost of extra ring memory.

### Bounded-Load Consistent Hashing
Based on Mirrokni, Thorup, and Zadimoghaddam (2018). For a load cap multiplier `c ≥ 1.0`, each active node `i` is bounded by:

$$
\text{cap}_i = \left\lceil c \cdot \text{totalKeys} \cdot \frac{w_i}{\sum_j w_j} \right\rceil
$$

If a key's primary node is already at capacity, the router probes clockwise along the ring until an under-capacity node accepts it.

### Weighted Rendezvous Hashing (HRW)
For each `(key, node)` pair, ShardLens computes a uniform variate `u ∈ (0, 1)` and assigns score:

$$
\text{score}(k, i) = -\frac{w_i}{\ln(u_{k,i})}
$$

Maximizing this score yields exact proportional placement across heterogeneous weights without storing a ring.

### Jump Consistent Hash
Implements Lamping & Veach's (2014) stateless algorithm over a 64-bit LCG (`k = k * 2862933555777941757 + 1 (mod 2^64)`). It guarantees monotonic bucket jumps when resizing `N → N+1` with `O(1)` memory. Note that Jump Hash assumes nodes are densely indexed `0..N-1` and cannot remove arbitrary interior buckets without re-indexing.
