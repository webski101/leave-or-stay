import assert from "node:assert/strict";
import { test } from "node:test";
import { decimal, means, rawOf } from "../src/answer.ts";
import { CHAINS } from "../src/chains.ts";
import { uncollected } from "../src/state.ts";
import { amountsFor, feesFrom, growthInside, isqrt, liquidityFor, MAX_TICK, MIN_TICK, Q128, Q96, sqrtAtTick, sub256, tickAtSqrt, U256 } from "../src/math.ts";

test("tick math gives the constants of the Uniswap contracts", () => {
  assert.equal(sqrtAtTick(MIN_TICK), 4295128739n);
  assert.equal(sqrtAtTick(MAX_TICK), 1461446703485210103287273052203988822378723970342n);
  assert.equal(sqrtAtTick(0), Q96);
  assert.throws(() => sqrtAtTick(MAX_TICK + 1));
});
test("price to tick is the exact inverse, also one unit below a tick", () => {
  for (const t of [MIN_TICK, -204000, -1, 0, 1, 60, 321424, MAX_TICK]) {
    assert.equal(tickAtSqrt(sqrtAtTick(t)), t);
    if (t > MIN_TICK) assert.equal(tickAtSqrt(sqrtAtTick(t) - 1n), t - 1);
  }
});
test("below the range all is token0, above it all is token1, inside both", () => {
  const L = 10n ** 18n;
  const [b0, b1] = amountsFor(L, sqrtAtTick(-500), -100, 100), [i0, i1] = amountsFor(L, sqrtAtTick(0), -100, 100), [a0, a1] = amountsFor(L, sqrtAtTick(500), -100, 100);
  assert.ok(b0 > 0n && b1 === 0n);
  assert.ok(i0 > 0n && i1 > 0n);
  assert.ok(a0 === 0n && a1 > 0n);
  assert.deepEqual(amountsFor(L, sqrtAtTick(-100), -100, 100)[1], 0n, "exactly on the lower edge");
  assert.deepEqual(amountsFor(L, sqrtAtTick(100), -100, 100)[0], 0n, "exactly on the upper edge");
});
test("liquidity from amounts never needs more coins than there are", () => {
  for (const at of [-500, -100, -37, 0, 99, 100, 500]) {
    const s = sqrtAtTick(at), L = liquidityFor(123456789012345678n, 987654321n, s, -100, 100), [x, y] = amountsFor(L, s, -100, 100);
    assert.ok(x <= 123456789012345678n && y <= 987654321n, `tick ${at}`);
  }
});
test("fee growth wraps around like uint256", () => {
  assert.equal(sub256(5n, 10n), U256 - 5n);
  assert.equal(sub256(3n, U256 - 7n), 10n);
  // The counter ran over since the last collection: 10 units of growth on one Q128 of liquidity.
  assert.equal(feesFrom(Q128, 3n, U256 - 7n), 10n);
});
test("growth inside, with the price below, inside and above", () => {
  const g = 1000n, lo = 300n, hi = 200n;
  assert.equal(growthInside(0, -10, 10, g, lo, hi), 500n);
  assert.equal(growthInside(-20, -10, 10, g, lo, hi), 100n);
  assert.equal(growthInside(20, -10, 10, g, lo, hi), sub256(200n, 300n), "a negative number is normal, only differences count");
  assert.equal(growthInside(10, -10, 10, g, lo, hi), growthInside(20, -10, 10, g, lo, hi), "the upper tick itself is outside");
});
test("uncollected fees count what is already owed, also over a wrap", () => {
  const edge = (a: bigint, b: bigint) => ({ gross: 1n, outside: [a, b, 0n] as [bigint, bigint, bigint], on: true });
  const s = { block: 1, sqrt: Q96, tick: 0, depth: 1n, growth: [50n, 7n, 0n] as [bigint, bigint, bigint], lower: edge(0n, 0n), upper: edge(0n, 0n), stored: { liquidity: Q128, inside: [U256 - 50n, 7n] as [bigint, bigint], owed: [1n, 2n] as [bigint, bigint] } };
  assert.deepEqual(uncollected(s, -10, 10), [101n, 2n]);
  assert.deepEqual(uncollected(s, -10, 10, true), [1n, 2n], "staked on Slipstream: swap fees since then belong to the gauge");
});
test("decimals: exact both ways, and too many are refused", () => {
  assert.equal(rawOf("0.05", { decimals: 18, symbol: "WETH" }), 50000000000000000n);
  assert.equal(rawOf("160", { decimals: 6, symbol: "USDC" }), 160000000n);
  assert.equal(rawOf("5", { decimals: 0, symbol: "ONE" }), 5n);
  assert.throws(() => rawOf("0.0000001", { decimals: 6, symbol: "USDC" }), /6 decimals/);
  assert.equal(decimal(50000000000000000n, 18), "0.05");
  assert.equal(decimal(-1500000n, 6), "-1.5");
  assert.equal(decimal(7n, 0), "7");
});
test("integer square root", () => { for (const n of [0n, 1n, 2n, 15n, 16n, 17n, 10n ** 60n - 1n]) { const r = isqrt(n); assert.ok(r * r <= n && (r + 1n) ** 2n > n); } });
test("a coin is meant by symbol, gas coin name or address, never by part of a symbol", () => {
  const odd = { address: "0x0ab1C2d3e4F5061728394a5B6c7D8e9F00112233", symbol: "0x0ab1C2d3", decimals: 18 } as const, { native, dollars: [usdt] } = CHAINS.bnb;
  for (const w of ["0x0ab1c2d3", "0x0AB1C2D3", odd.address]) assert.ok(means(CHAINS.bnb, odd, w), w);
  for (const w of ["0x0ab1c2", "0x0ab1c2d4", "?", ""]) assert.ok(!means(CHAINS.bnb, odd, w), w);
  assert.ok(means(CHAINS.bnb, native, "bnb") && means(CHAINS.bnb, native, "WBNB") && !means(CHAINS.bnb, native, "WETH") && !means(CHAINS.bnb, usdt!, "USD"));
});
