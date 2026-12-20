/**
 * Selects and removes one item from `pool` using positive weights returned by `getWeight`.
 * Returns `undefined` when the pool is empty.
 */
export function pickWeighted<T>(
  pool: T[],
  getWeight: (entry: T) => number,
  rng: () => number = Math.random,
): T | undefined {
  if (pool.length === 0) return undefined;

  let totalWeight = 0;
  for (let i = 0; i < pool.length; i++) {
    totalWeight += Math.max(0, getWeight(pool[i]!));
  }

  if (totalWeight <= 0) {
    return pool.splice(pool.length - 1, 1)[0];
  }

  let roll = rng() * totalWeight;
  let idx = pool.length - 1;
  for (let i = 0; i < pool.length; i++) {
    roll -= Math.max(0, getWeight(pool[i]!));
    if (roll <= 0) {
      idx = i;
      break;
    }
  }
  return pool.splice(idx, 1)[0];
}
