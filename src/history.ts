// What happened to a position, without an indexer: its stored numbers change with every deposit, withdrawal and collection,
// so a search over old states finds the exact blocks, and the logs of those single blocks say what moved.
import { decodeEventLog, encodeEventTopics, encodeFunctionData } from "viem";
import type { Hex } from "viem";
import { MANAGER } from "./abi.ts";
import { hex } from "./rpc.ts";
import type { Rpc } from "./rpc.ts";

export class TooMany extends Error {}
export class Gap extends Error {}
export interface Flow { block: number; kind: "in" | "out" | "collect"; liquidity: bigint; amount0: bigint; amount1: bigint }
const MOST = 60, NONE = "none";

export class History {
  private readonly rpc: Rpc;
  private readonly manager: Hex;
  private readonly id: bigint;
  constructor(rpc: Rpc, manager: Hex, id: bigint) { this.rpc = rpc; this.manager = manager; this.id = id; }

  /** Everything a change leaves behind: liquidity, both fee marks, both amounts owed. */
  async marks(blocks: number[]): Promise<string[]> {
    const data = encodeFunctionData({ abi: MANAGER, functionName: "positions", args: [this.id] });
    const got = await this.rpc.many(blocks.map((b) => ({ method: "eth_call", params: [{ to: this.manager, data }, hex(b)] })));
    return got.map((g) => ("revert" in g || g.ok === "0x" ? NONE : (g.ok as string).slice(2 + 64 * 7)));
  }
  /** The blocks after `from` up to `to` in which the position changed. */
  async changes(from: number, to: number): Promise<number[]> {
    const [a, b] = from < 1 ? [NONE, (await this.marks([to]))[0]!] : await this.marks([from, to]) as [string, string];
    let open = a === b ? [] : [{ lo: Math.max(0, from), hi: to, a, b }];
    const found: number[] = [];
    while (open.length) {
      if (open.length + found.length > MOST) throw new TooMany(`more than ${MOST} changes`);
      // The rest of the answer needs a few seconds too. Better an answer without the far past than none.
      if (this.rpc.left() < 4000) throw new TooMany("the free nodes were too slow for its whole history");
      const cuts = Math.min(15, Math.max(1, Math.floor(60 / open.length)));
      const plan = open.map((o) => {
        const n = Math.min(cuts, o.hi - o.lo - 1);
        return { ...o, at: Array.from({ length: n }, (_, k) => o.lo + Math.floor(((o.hi - o.lo) * (k + 1)) / (n + 1))) };
      });
      const marks = await this.marks(plan.flatMap((p) => p.at));
      let k = 0;
      const next: typeof open = [];
      for (const p of plan) {
        const at = [p.lo, ...p.at, p.hi], m = [p.a, ...p.at.map(() => marks[k++]!), p.b];
        for (let i = 1; i < at.length; i++) {
          if (m[i] === m[i - 1]) continue;
          if (at[i]! - at[i - 1]! === 1) found.push(at[i]!);
          else next.push({ lo: at[i - 1]!, hi: at[i]!, a: m[i - 1]!, b: m[i]! });
        }
      }
      open = next;
    }
    return found.sort((x, y) => x - y);
  }
  async flows(blocks: number[]): Promise<Flow[]> {
    const topic = `0x${this.id.toString(16).padStart(64, "0")}`;
    const kinds = (["IncreaseLiquidity", "DecreaseLiquidity", "Collect"] as const).map((eventName) => encodeEventTopics({ abi: MANAGER, eventName })[0]);
    const got = await this.rpc.many(blocks.map((b) => ({
      method: "eth_getLogs", params: [{ address: this.manager, fromBlock: hex(b), toBlock: hex(b), topics: [kinds, topic] }],
      good: (r: unknown) => Array.isArray(r) && r.length > 0, // the state changed here, so a node without a log does not have the block
    })));
    return got.flatMap((g, i) => (g as { ok: any[] }).ok.map((l): Flow => {
      const e = decodeEventLog({ abi: MANAGER, data: l.data, topics: l.topics });
      const { amount0, amount1 } = e.args, liquidity = "liquidity" in e.args ? e.args.liquidity : 0n;
      return { block: blocks[i]!, kind: e.eventName === "Collect" ? "collect" : e.eventName === "IncreaseLiquidity" ? "in" : "out", liquidity, amount0, amount1 };
    }));
  }
}
