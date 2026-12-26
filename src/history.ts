// What happened to a position, without an indexer: its stored numbers change with every deposit, withdrawal, collection and stake,
// so a search over old states finds the exact blocks, and the logs of those single blocks say what moved.
import { decodeEventLog, encodeEventTopics } from "viem";
import type { Hex } from "viem";
import { AERO_GAUGE, AERO_INCREASE, FLOWS, GAUGE, MANAGER } from "./abi.ts";
import type { Venue } from "./chains.ts";
import { hex } from "./rpc.ts";
import type { Rpc } from "./rpc.ts";

export class TooMany extends Error {}
export class Gap extends Error {}
export interface Flow { block: number; kind: "in" | "out" | "collect"; liquidity: bigint; amount0: bigint; amount1: bigint }
/** What the position looked like at the end of a block. */
export interface Mark { block: number; liquidity: bigint; staked: boolean }
const MOST = 60;
export const NONE = "none";
const markOf = (block: number, m: string): Mark => (m === NONE ? { block, liquidity: 0n, staked: false } : { block, liquidity: BigInt(m.split("|")[0]!), staked: m.endsWith("|s") });

/** All blocks in (from, to] after which the mark is another one, and that mark. `blurred`: marks can go there and back unseen, so look closer at first. */
export async function search(rpc: Rpc, marks: (blocks: number[]) => Promise<string[]>, from: number, to: number, blurred = () => false): Promise<[number, string][]> {
  const [a, b] = from < 1 ? [NONE, (await marks([to]))[0]!] : await marks([from, to]) as [string, string];
  let open = a === b && !blurred() ? [] : [{ lo: Math.max(0, from), hi: to, a, b }];
  const found: [number, string][] = [];
  let first = true;
  while (open.length) {
    if (open.length + found.length > MOST) throw new TooMany(`more than ${MOST} changes`);
    // The rest of the answer needs a few seconds too. Better an answer without the far past than none.
    if (rpc.left() < 500) throw new TooMany("the free nodes were too slow for its whole history");
    // Many cuts at first, to see every change. After that only the way down to each block is left, and few cuts ask far less of the nodes.
    const most = !first ? 5 : blurred() ? 60 : 15, cuts = Math.min(most, Math.max(1, Math.floor(60 / open.length)));
    first = false;
    const plan = open.map((o) => {
      const n = Math.min(cuts, o.hi - o.lo - 1);
      return { ...o, at: Array.from({ length: n }, (_, k) => o.lo + Math.floor(((o.hi - o.lo) * (k + 1)) / (n + 1))) };
    });
    const got = await marks(plan.flatMap((p) => p.at));
    let k = 0;
    const next: typeof open = [];
    for (const p of plan) {
      const at = [p.lo, ...p.at, p.hi], m = [p.a, ...p.at.map(() => got[k++]!), p.b];
      for (let i = 1; i < at.length; i++) {
        if (m[i] === m[i - 1]) continue;
        if (at[i]! - at[i - 1]! === 1) found.push([at[i]!, m[i]!]);
        else next.push({ lo: at[i - 1]!, hi: at[i]!, a: m[i - 1]!, b: m[i]! });
      }
    }
    open = next;
  }
  return found.sort((x, y) => x[0] - y[0]);
}

export class History {
  private readonly rpc: Rpc;
  private readonly venue: Venue;
  private readonly id: bigint;
  /** The gauge that holds the token while it is staked. */
  private readonly gauge: Hex | undefined;
  constructor(rpc: Rpc, venue: Venue, id: bigint, gauge?: Hex) { this.rpc = rpc; this.venue = venue; this.id = id; this.gauge = gauge; }

  /** Set when staking and unstaking again could be missed: the first two gauges keep no time of the stake. */
  blurred = false;
  /** Everything a change leaves behind: liquidity, both fee marks, both amounts owed. While staked the manager shows a fee mark that moves with every trade,
   *  so then it is liquidity, the amounts owed and the gauge's own mark of when it was staked. */
  private async marks(blocks: number[]): Promise<string[]> {
    const to = this.venue.manager, args = [this.id];
    const got = await this.rpc.readAt(blocks, [{ to, abi: MANAGER, fn: "positions", args }, ...(this.gauge ? [{ to, abi: MANAGER, fn: "ownerOf", args }, this.venue.aero ? { to: this.gauge, abi: AERO_GAUGE, fn: "depositBlock", args } : { to: this.gauge, abi: GAUGE, fn: "depositTimestamp", args }] : [])]);
    return got.map(([p, owner, since]) => {
      if (p === undefined) return NONE;
      if (!this.gauge || owner?.toLowerCase() !== this.gauge.toLowerCase()) return p.slice(7).join("|");
      if (since === undefined) this.blurred = true;
      return `${[p[7], p[10], p[11], since ?? "?"].join("|")}|s`;
    });
  }
  async at(block: number): Promise<Mark> { return block < 1 ? markOf(0, NONE) : markOf(block, (await this.marks([block]))[0]!); }
  /** The position after each block in (from, to] in which it changed. */
  async changes(from: number, to: number): Promise<Mark[]> {
    return (await search(this.rpc, (b) => this.marks(b), from, to, () => this.blurred)).map(([b, m]) => markOf(b, m));
  }
  async flows(blocks: number[]): Promise<Flow[]> {
    const topic = `0x${this.id.toString(16).padStart(64, "0")}`, abi = this.venue.aero ? [...AERO_INCREASE, ...FLOWS.slice(1)] as unknown as typeof FLOWS : FLOWS;
    const kinds = (["IncreaseLiquidity", "DecreaseLiquidity", "Collect"] as const).map((eventName) => encodeEventTopics({ abi, eventName })[0]);
    const got = await this.rpc.many(blocks.map((b) => ({
      method: "eth_getLogs", params: [{ address: this.venue.manager, fromBlock: hex(b), toBlock: hex(b), topics: [kinds, topic] }],
      good: (r: unknown) => Array.isArray(r) && r.length > 0, // the state changed here, so a node without a log does not have the block. Slipstream collects when it stakes and unstakes.
    })));
    return got.flatMap((g, i) => (g as { ok: any[] }).ok.map((l): Flow => {
      const e = decodeEventLog({ abi, data: l.data, topics: l.topics });
      const { amount0, amount1 } = e.args, liquidity = "liquidity" in e.args ? e.args.liquidity : 0n;
      return { block: blocks[i]!, kind: e.eventName === "Collect" ? "collect" : e.eventName === "IncreaseLiquidity" ? "in" : "out", liquidity, amount0, amount1 };
    }));
  }
}
