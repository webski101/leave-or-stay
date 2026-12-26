import assert from "node:assert/strict";
import { test } from "node:test";
import { CHAINS } from "../src/chains.ts";
import { search, TooMany } from "../src/history.ts";
import type { Mark } from "../src/history.ts";
import { Q128 } from "../src/math.ts";
import type { Rpc } from "../src/rpc.ts";
import { rewardBetween, stranded } from "../src/stake.ts";
import type { Gauge, Place, State } from "../src/state.ts";

const aero = CHAINS.base.venues.find((v) => v.aero)!, gauge: Gauge = { gauge: aero.factory, voter: aero.factory, maker: aero.factory, referralPpm: 0n, penalty: { ppm: 1_000_000n, blocks: 150 } };
const place = { venue: aero, pool: aero.factory, lower: -10, upper: 10 } as unknown as Place;
const state = (block: number, growth: bigint) => ({ block, tick: 0, growth: [0n, 0n, growth], lower: { gross: 1n, outside: [0n, 0n, 0n], on: true }, upper: { gross: 1n, outside: [0n, 0n, 0n], on: true } }) as unknown as State;
const mark = (block: number, staked: boolean) => ({ block, liquidity: Q128, staked }) as Mark;
/** A node that knows the gauge's own counter at each block, and the penalty time that held there. */
const node = (at: Record<number, bigint>, rule = (_: number) => 150n) => ({ readAt: async (blocks: number[]) => blocks.map((b) => [at[b], BigInt(b), [rule(b), 1_000_000n], [`0x${"0".repeat(40)}`, 0n]]), read: async () => [at[0]] }) as unknown as Rpc;

test("reward counts only the staked time", async () => {
  const marks = [mark(1000, true), mark(2000, false), mark(3000, true)];
  assert.equal(await rewardBetween(node({ 1000: 10n, 2000: 60n, 3000: 100n }), place, gauge, 1n, mark(500, false), undefined, marks, state(4000, 130n), 0n), 80n);
});
test("staked before the window: only what grew inside it", async () => {
  assert.equal(await rewardBetween(node({}), place, gauge, 1n, mark(500, true), state(500, 40n), [], state(4000, 130n), 0n), 90n);
});
test("unstaking within the penalty time forfeits that stretch", async () => {
  const marks = [mark(1000, true), mark(1149, false)], n = node({ 1000: 10n, 1149: 60n, 1150: 60n });
  assert.equal(await rewardBetween(n, place, gauge, 1n, mark(500, false), undefined, marks, state(4000, 60n), 0n), 0n);
  assert.equal(await rewardBetween(n, place, gauge, 1n, mark(500, false), undefined, [marks[0]!, mark(1150, false)], state(4000, 60n), 0n), 50n, "one block later nothing is lost");
});
test("the penalty is the one of that block, not today's", async () => {
  // Aero #11053: 89 blocks staked while the penalty time was 7 blocks. That reward was paid. Today it would be 150.
  const marks = [mark(1000, true), mark(1089, true)], at = { 1000: 10n, 1089: 60n };
  assert.equal(await rewardBetween(node(at, (b) => (b < 2000 ? 7n : 150n)), place, gauge, 1n, mark(500, false), undefined, marks, state(4000, 100n), 0n), 90n);
  assert.equal(await rewardBetween(node(at), place, gauge, 1n, mark(500, false), undefined, marks, state(4000, 100n), 0n), 40n);
});
test("never staked: no reward and no question to a node", async () => {
  assert.equal(await rewardBetween({} as Rpc, place, gauge, 1n, mark(5, false), undefined, [mark(9, false)], state(10, 5n), 0n), 0n);
});
test("a token sent to the gauge without staking is found out", async () => {
  assert.equal(await stranded(node({ 0: 0n }), aero, gauge, 1n, 5), true);
  assert.equal(await stranded(node({ 0: 77n }), aero, gauge, 1n, 5), false);
});
test("the search finds every block of change, and gives up on too many", async () => {
  const quiet = { left: () => 60_000 } as Rpc, changes = [17, 18, 5000, 99_999];
  const marks = async (blocks: number[]) => blocks.map((b) => String(changes.filter((c) => c <= b).length));
  assert.deepEqual((await search(quiet, marks, 1, 100_000)).map(([b]) => b), changes);
  await assert.rejects(search(quiet, async (blocks) => blocks.map(String), 1, 100_000), TooMany);
});
