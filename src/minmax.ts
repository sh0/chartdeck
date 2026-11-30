/**
 * The lowest and highest of a list, by a loop. `Math.min(...values)` passes every value as an
 * argument, which throws a RangeError once a list is long enough (a busy sensor over a month).
 * Like `Math.min()` and `Math.max()`, an empty list gives Infinity and -Infinity.
 */
export function minOf(values: readonly number[]): number {
  let lo = Infinity;
  for (const v of values) {
    if (v < lo) lo = v;
    else if (v !== v) return NaN;
  }
  return lo;
}

export function maxOf(values: readonly number[]): number {
  let hi = -Infinity;
  for (const v of values) {
    if (v > hi) hi = v;
    else if (v !== v) return NaN;
  }
  return hi;
}
