// Slipstream gauges: how much AERO a staked token earned, who staked it, and what unstaking really pays.
import { decodeFunctionResult, encodeEventTopics, encodeFunctionData } from "viem";
import type { Hex } from "viem";
import { AERO_GAUGE, CHEF, CLOCK, GAUGE, MANAGER, TRANSFER, TRANSFER_NFT } from "./abi.ts";
import { MULTICALL } from "./chains.ts";
import type { Venue } from "./chains.ts";
import type { Mark } from "./history.ts";
import { same } from "./market.ts";
import { feesFrom } from "./math.ts";
import { hex } from "./rpc.ts";
import type { Read, Rpc } from "./rpc.ts";
import { insideOf, termReads, termsFrom } from "./state.ts";
import type { Gauge, Pair, Place, State } from "./state.ts";

const topic = (x: bigint | Hex) => `0x${BigInt(x).toString(16).padStart(64, "0")}` as Hex;
export interface Reward { /** Paid when the position leaves now, after penalty and referral. */ now: bigint; /** Lost to them. */ lost: bigint }

/** Tokens that somebody sent to the gauge by a plain transfer. The gauge owns them, but does not know them, so nobody can take them out. */
export async function stranded(rpc: Rpc, venue: Venue, g: Gauge, id: bigint, block: number): Promise<boolean> {
  const [since] = await rpc.read(block, [venue.aero ? { to: g.gauge, abi: AERO_GAUGE, fn: "depositBlock", args: [id] } : { to: g.gauge, abi: GAUGE, fn: "lastUpdateTime", args: [id] }]);
  return since === 0n;
}
/** The gauge's earned(), counted by hand from its own marks. */
export async function rewardNow(rpc: Rpc, place: Place, g: Gauge, id: bigint, s: State): Promise<Reward> {
  const q: Read[] = [{ to: g.gauge, abi: GAUGE, fn: "rewardGrowthInside", args: [id] }, { to: MULTICALL, abi: CLOCK, fn: "getCurrentBlockTimestamp" }];
  if (place.venue.aero) q.push({ to: g.gauge, abi: AERO_GAUGE, fn: "depositBlock", args: [id] });
  else q.push({ to: g.gauge, abi: GAUGE, fn: "rewards", args: [id] }, { to: g.gauge, abi: GAUGE, fn: "depositTimestamp", args: [id] });
  const r = await rpc.read(s.block, q), kept = place.venue.aero ? 0n : (r[2] as bigint);
  const all = kept + feesFrom(s.stored!.liquidity, insideOf(s, place.lower, place.upper)[2], r[0]);
  const young = g.penalty && (g.penalty.blocks ? s.block < Number(r[2]) + g.penalty.blocks : Number(r[1]) < Number(r[3] ?? 0n) + g.penalty.seconds!);
  const net = young ? all - (all * g.penalty!.ppm) / 1_000_000n : all, paid = net - (net * g.referralPpm) / 1_000_000n;
  return { now: paid, lost: all - paid };
}
/** Everything earned between two states, claimed or not. A claim moves nothing here, only staking, unstaking and a change of size start a new stretch.
 *  At those the gauge writes down the counter itself, so no block is read half way. */
export async function rewardBetween(rpc: Rpc, place: Place, g: Gauge, id: bigint, first: Mark, from: State | undefined, marks: Mark[], now: State, lostNow: bigint): Promise<bigint> {
  if (!first.staked && !marks.some((m) => m.staked)) return 0n;
  const at = await rpc.readAt(marks.map((m) => m.block), [{ to: g.gauge, abi: GAUGE, fn: "rewardGrowthInside", args: [id] }, { to: MULTICALL, abi: CLOCK, fn: "getCurrentBlockTimestamp" }, ...(g.maker ? termReads(place.venue, place.pool, g.gauge, g.maker) : [])]);
  let cur = first, begin = first.staked ? insideOf(from!, place.lower, place.upper)[2] : 0n, staked: [number, number] | undefined, sum = 0n;
  marks.forEach((m, i) => {
    const [growth, time, ...said] = at[i] as [bigint, bigint, ...unknown[]], { penalty, referralPpm } = termsFrom(place.venue, said);
    if (cur.staked) {
      // A gauge has no way to change a staked position, so every change is an unstaking, even when it is staked again in the same block.
      const early = penalty && staked && (penalty.blocks ? m.block < staked[0] + penalty.blocks : Number(time) < staked[1] + penalty.seconds!), x = feesFrom(cur.liquidity, growth, begin);
      const net = early ? x - (x * penalty!.ppm) / 1_000_000n : x;
      sum += net - (net * referralPpm) / 1_000_000n;
    }
    if (m.staked) { staked = [m.block, Number(time)]; begin = growth; }
    cur = m;
  });
  if (cur.staked) sum += feesFrom(cur.liquidity, insideOf(now, place.lower, place.upper)[2], begin) - lostNow;
  return sum;
}

/** Who staked the token. The gauge does not tell it by token, its log does. */
export async function stakerOf(rpc: Rpc, venue: Venue, g: Gauge, id: bigint, block: number): Promise<Hex | undefined> {
  let at: number;
  if (venue.aero) at = Number((await rpc.read(block, [{ to: g.gauge, abi: AERO_GAUGE, fn: "depositBlock", args: [id] }]))[0] ?? 0n);
  else {
    let lo = 0, hi = block; // not staked at lo, staked at hi
    while (hi - lo > 1) {
      const n = Math.min(15, hi - lo - 1), points = Array.from({ length: n }, (_, k) => lo + Math.floor(((hi - lo) * (k + 1)) / (n + 1)));
      const own = await rpc.readAt(points, [{ to: venue.manager, abi: MANAGER, fn: "ownerOf", args: [id] }]), is = own.map(([o]) => o !== undefined && same(o, g.gauge));
      const last = is.lastIndexOf(false);
      [lo, hi] = [last < 0 ? lo : points[last]!, points[last + 1] ?? hi];
    }
    at = hi;
  }
  if (!at) return undefined;
  const topics = venue.aero ? [encodeEventTopics({ abi: AERO_GAUGE, eventName: "Deposit" })[0]!, null, null, topic(id)] : [encodeEventTopics({ abi: TRANSFER_NFT, eventName: "Transfer" })[0]!, null, topic(g.gauge), topic(id)];
  const [got] = await rpc.many([{ method: "eth_getLogs", params: [{ address: venue.aero ? g.gauge : venue.manager, fromBlock: hex(at), toBlock: hex(at), topics }], good: (r) => Array.isArray(r) && r.length > 0 }]);
  const log = (got as { ok: any[] }).ok.at(-1);
  return `0x${log.topics[venue.aero ? 2 : 1].slice(26)}` as Hex;
}
/** Unstake, withdraw and collect one after the other in a simulated block on top of this one. Nothing is sent. */
export async function simulateUnstake(rpc: Rpc, venue: Venue, g: Gauge, id: bigint, staker: Hex, exit: Hex, block: number): Promise<{ coins: Pair; reward: bigint; gas: bigint } | undefined> {
  const calls = [{ from: staker, to: g.gauge, data: venue.farm ? encodeFunctionData({ abi: CHEF, functionName: "withdraw", args: [id, staker] }) : encodeFunctionData({ abi: GAUGE, functionName: "withdraw", args: [id] }) }, { from: staker, to: venue.manager, data: exit }];
  const got = await rpc.many([{ method: "eth_simulateV1", params: [{ blockStateCalls: [{ calls }], validation: false }, hex(block)], good: (r) => r?.[0]?.calls?.length === 2 }]).catch(() => undefined);
  if (!got || "revert" in got[0]!) return undefined;
  const [out, leave] = (got[0] as { ok: any }).ok[0].calls;
  if (out.status !== "0x1" || leave.status !== "0x1") return undefined;
  const paid = out.logs.filter((l: any) => same(l.address, venue.reward!.address) && l.topics[0] === encodeEventTopics({ abi: TRANSFER, eventName: "Transfer" })[0] && l.topics[2] === topic(staker));
  const parts = decodeFunctionResult({ abi: MANAGER, functionName: "multicall", data: leave.returnData });
  return { coins: [...decodeFunctionResult({ abi: MANAGER, functionName: "collect", data: parts.at(-1)! })] as Pair, reward: paid.reduce((s: bigint, l: any) => s + BigInt(l.data), 0n), gas: BigInt(out.gasUsed) + BigInt(leave.gasUsed) };
}
/** The gauge's own word. */
export const earnedSays = async (rpc: Rpc, venue: Venue, g: Gauge, id: bigint, staker: Hex, block: number): Promise<bigint | undefined> =>
  (await rpc.read(block, [venue.aero ? { to: g.gauge, abi: AERO_GAUGE, fn: "earned", args: [staker, [id]] } : { to: g.gauge, abi: GAUGE, fn: "earned", args: [staker, id] }]))[0];
