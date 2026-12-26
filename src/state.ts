// The numbers of a pool and of a position at one block, and what they say about fees and rewards.
import type { Hex } from "viem";
import { AERO_GAUGE, CLOCK, GAUGE, MANAGER, poolAbi } from "./abi.ts";
import { MULTICALL } from "./chains.ts";
import type { Venue } from "./chains.ts";
import { feesFrom, growthInside, Q128, U256 } from "./math.ts";
import { BadRequest } from "./parse.ts";
import type { Read, Rpc } from "./rpc.ts";

export type Pair = [bigint, bigint];
/** Both coins, and the reward coin. */
export type Triple = [bigint, bigint, bigint];
export interface Edge { gross: bigint; outside: Triple; on: boolean }
export interface Stored { liquidity: bigint; inside: Pair; owed: Pair }
/** `growth`: the global counters, the reward one brought up to the second of the block. `paying`: false when a gauge has nothing left to give. */
export interface State { block: number; sqrt: bigint; tick: number; depth: bigint; growth: Triple; lower: Edge; upper: Edge; paying?: boolean; stored?: Stored }
/** A pool with its gauge, and the two ticks that matter. */
export interface Place { venue: Venue; pool: Hex; lower: number; upper: number; gauge?: Hex; voter?: Hex }

const poolReads = ({ venue, pool, lower, upper, gauge, voter }: Place): Read[] => {
  const abi = poolAbi(venue), reads: Read[] = ["slot0", "liquidity", "feeGrowthGlobal0X128", "feeGrowthGlobal1X128"].map((fn) => ({ to: pool, abi, fn }));
  reads.push({ to: pool, abi, fn: "ticks", args: [lower] }, { to: pool, abi, fn: "ticks", args: [upper] });
  if (!gauge || venue.kind !== "slipstream") return reads;
  reads.push(...["rewardGrowthGlobalX128", "stakedLiquidity"].map((fn) => ({ to: pool, abi, fn })));
  if (venue.aero) reads.push({ to: gauge, abi: AERO_GAUGE, fn: "lastCumulativeRewardShare" }, { to: voter!, abi: AERO_GAUGE, fn: "projectedCumulativeRewardShare", args: [gauge] });
  else reads.push(...["lastUpdated", "rewardRate", "rewardReserve"].map((fn) => ({ to: pool, abi, fn })), { to: MULTICALL, abi: CLOCK, fn: "getCurrentBlockTimestamp" });
  return reads;
};
const edge = (venue: Venue, t: any): Edge => (venue.kind === "slipstream" ? { gross: t[0], outside: [t[3], t[4], t[5]], on: t[9] } : { gross: t[0], outside: [t[2], t[3], 0n], on: t[7] });
export const storedFrom = (p: any): Stored => ({ liquidity: p[7], inside: [p[8], p[9]], owed: [p[10], p[11]] });

function stateFrom(place: Place, block: number, r: any[]): State {
  const { venue, gauge } = place;
  if (r.slice(0, 6).some((x) => x === undefined)) throw new BadRequest("This pool did not exist yet at that time.");
  if (r[0][0] === 0n) throw new BadRequest("This pool had no price yet at that time.");
  const s: State = { block, sqrt: r[0][0], tick: r[0][1], depth: r[1], growth: [r[2], r[3], 0n] as Triple, lower: edge(venue, r[4]), upper: edge(venue, r[5]) };
  if (!gauge || r[6] === undefined) return s;
  // The pool only writes its reward counter when somebody touches it. The gauge adds the time since then, and so do we.
  const [global, staked] = [r[6], r[7]] as [bigint, bigint];
  let more = 0n;
  if (venue.aero) { const [last, next] = [r[8], r[9]] as [bigint?, bigint?]; if (last !== undefined && next !== undefined && next > last) more = next - last; }
  else {
    const [updated, rate, reserve, time] = [r[8], r[9], r[10], r[11]] as [bigint, bigint, bigint, bigint];
    s.paying = reserve > 0n;
    if (time > updated && reserve > 0n) { more = rate * (time - updated); if (more > reserve) more = reserve; }
  }
  s.growth[2] = staked > 0n ? (global + (more * Q128) / staked) % U256 : global;
  return s;
}
export const statesAt = async (rpc: Rpc, place: Place, blocks: number[]) => (await rpc.readAt(blocks, poolReads(place))).map((r, i) => stateFrom(place, blocks[i]!, r));
export const stateAt = async (rpc: Rpc, place: Place, block: number) => (await statesAt(rpc, place, [block]))[0]!;
/** The pool and what the position manager keeps about one token. */
export async function stateOf(rpc: Rpc, place: Place, id: bigint, block: number): Promise<State> {
  const r = await rpc.read(block, [{ to: place.venue.manager, abi: MANAGER, fn: "positions", args: [id] }, ...poolReads(place)]);
  return { ...stateFrom(place, block, r.slice(1)), ...(r[0] ? { stored: storedFrom(r[0]) } : {}) };
}
/** Growth of both fees and of the reward inside the range. */
export const insideOf = (s: State, lower: number, upper: number): Triple =>
  [0, 1, 2].map((i) => growthInside(s.tick, lower, upper, s.growth[i]!, s.lower.outside[i]!, s.upper.outside[i]!)) as Triple;
/** What collect() would pay right now, without any withdrawal. `given`: staked on Slipstream, where the gauge takes the swap fees of that time. */
export function uncollected(s: State, lower: number, upper: number, given = false): Pair {
  const p = s.stored!, inside = insideOf(s, lower, upper);
  if (given) return p.owed;
  return [p.owed[0] + feesFrom(p.liquidity, inside[0], p.inside[0]), p.owed[1] + feesFrom(p.liquidity, inside[1], p.inside[1])];
}

/** Leaving a gauge within this time after staking costs this share of the reward. */
export interface Penalty { blocks?: number; seconds?: number; ppm: bigint }
export interface Gauge { gauge: Hex; voter: Hex; /** Its factory. */ maker?: Hex; penalty?: Penalty; referralPpm: bigint }
export async function gaugeOf(rpc: Rpc, venue: Venue, pool: Hex, block: number): Promise<Gauge | undefined> {
  if (venue.farm) return { gauge: venue.farm, voter: venue.farm, referralPpm: 0n };
  if (venue.kind !== "slipstream") return undefined;
  const [gauge] = (await rpc.read(block, [{ to: pool, abi: poolAbi(venue), fn: "gauge" }])) as [Hex | undefined];
  if (!gauge || BigInt(gauge) === 0n) return undefined;
  const [voter, maker] = (await rpc.read(block, [{ to: gauge, abi: GAUGE, fn: "voter" }, { to: gauge, abi: GAUGE, fn: "gaugeFactory" }])) as [Hex, Hex];
  return { gauge, voter, maker, ...termsFrom(venue, await rpc.read(block, termReads(venue, pool, gauge, maker))) };
}
/** What the gauge keeps back is set by its factory and was changed before: Aero went from 7 blocks to 70 to 150. So it is read at the block it is needed for. Always two reads. */
export const termReads = (venue: Venue, pool: Hex, gauge: Hex, maker: Hex): Read[] => venue.aero
  ? [{ to: maker, abi: AERO_GAUGE, fn: "effectivePenaltyConfig", args: [gauge] }, { to: maker, abi: AERO_GAUGE, fn: "referralConfig", args: [gauge] }]
  : [{ to: maker, abi: GAUGE, fn: "penaltyRate" }, { to: maker, abi: GAUGE, fn: "minStakeTimes", args: [pool] }]; // only the third contracts have it
export function termsFrom(venue: Venue, [a, b]: any[]): Pick<Gauge, "penalty" | "referralPpm"> {
  if (venue.aero) return { ...(a && a[0] > 0n && a[1] > 0n ? { penalty: { blocks: Number(a[0]), ppm: a[1] } } : {}), referralPpm: b && BigInt(b[0]) !== 0n ? b[1] : 0n };
  return { ...(a > 0n && b > 0n ? { penalty: { seconds: Number(b), ppm: a * 100n } } : {}), referralPpm: 0n };
}
