// Integer math of Uniswap v3 style pools. Everything is BigInt and rounds down like the contracts do.
export const Q96 = 1n << 96n, Q128 = 1n << 128n, Q192 = 1n << 192n, U256 = 1n << 256n;
export const MIN_TICK = -887272, MAX_TICK = 887272;

const RATIOS: bigint[] = [
  0xfffcb933bd6fad37aa2d162d1a594001n, 0xfff97272373d413259a46990580e213an, 0xfff2e50f5f656932ef12357cf3c7fdccn, 0xffe5caca7e10e4e61c3624eaa0941cd0n,
  0xffcb9843d60f6159c9db58835c926644n, 0xff973b41fa98c081472e6896dfb254c0n, 0xff2ea16466c96a3843ec78b326b52861n, 0xfe5dee046a99a2a811c461f1969c3053n,
  0xfcbe86c7900a88aedcffc83b479aa3a4n, 0xf987a7253ac413176f2b074cf7815e54n, 0xf3392b0822b70005940c7a398e4b70f3n, 0xe7159475a2c29b7443b29c7fa6e889d9n,
  0xd097f3bdfd2022b8845ad8f792aa5825n, 0xa9f746462d870fdf8a65dc1f90e061e5n, 0x70d869a156d2a1b890bb3df62baf32f7n, 0x31be135f97d08fd981231505542fcfa6n,
  0x9aa508b5b7a84e1c677de54f3e99bc9n, 0x5d6af8dedb81196699c329225ee604n, 0x2216e584f5fa1ea926041bedfe98n, 0x48a170391f7dc42444e8fa2n,
];
/** sqrt(1.0001^tick) * 2^96, the same number TickMath.getSqrtRatioAtTick gives. */
export function sqrtAtTick(tick: number): bigint {
  if (!Number.isInteger(tick) || Math.abs(tick) > MAX_TICK) throw new RangeError("tick out of range");
  const abs = Math.abs(tick);
  let r = Q128;
  for (let i = 0; i < 20; i++) if (abs & (1 << i)) r = (r * RATIOS[i]!) >> 128n;
  if (tick > 0) r = (U256 - 1n) / r;
  return (r >> 32n) + (r % (1n << 32n) === 0n ? 0n : 1n);
}
/** The highest tick whose price is not above the given one. */
export function tickAtSqrt(sqrt: bigint): number {
  let lo = MIN_TICK, hi = MAX_TICK;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (sqrtAtTick(mid) <= sqrt) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
export function isqrt(n: bigint): bigint {
  if (n < 2n) return n;
  let x = 1n << BigInt((n.toString(2).length + 1) >> 1);
  for (;;) {
    const y = (x + n / x) >> 1n;
    if (y >= x) return x;
    x = y;
  }
}
/** Coins inside a position at this price. */
export function amountsFor(liquidity: bigint, sqrt: bigint, lower: number, upper: number): [bigint, bigint] {
  const a = sqrtAtTick(lower), b = sqrtAtTick(upper);
  const p = sqrt < a ? a : sqrt > b ? b : sqrt;
  return [((liquidity << 96n) * (b - p)) / b / p, (liquidity * (p - a)) / Q96];
}
/** The most liquidity these amounts can make at this price. */
export function liquidityFor(amount0: bigint, amount1: bigint, sqrt: bigint, lower: number, upper: number): bigint {
  const a = sqrtAtTick(lower), b = sqrtAtTick(upper);
  const l0 = (p: bigint) => (amount0 * ((p * b) / Q96)) / (b - p), l1 = (p: bigint) => (amount1 * Q96) / (p - a);
  if (sqrt <= a) return l0(a);
  if (sqrt >= b) return l1(b);
  const x = l0(sqrt), y = l1(sqrt);
  return x < y ? x : y;
}
/** Subtraction on uint256. Fee counters are meant to wrap around. */
export const sub256 = (a: bigint, b: bigint) => (((a - b) % U256) + U256) % U256;

/** Fee growth inside a range, from the global counter and the two boundary ticks. */
export function growthInside(tick: number, lower: number, upper: number, global: bigint, outsideLower: bigint, outsideUpper: bigint): bigint {
  const below = tick >= lower ? outsideLower : sub256(global, outsideLower);
  const above = tick < upper ? outsideUpper : sub256(global, outsideUpper);
  return sub256(sub256(global, below), above);
}
export const feesFrom = (liquidity: bigint, inside: bigint, insideLast: bigint) => (sub256(inside, insideLast) * liquidity) / Q128;

/** token1 for an amount of token0 at the price of the pool, no fee and no price impact. */
export const at0in1 = (amount0: bigint, sqrt: bigint) => (amount0 * sqrt * sqrt) / Q192;
