// PancakeSwap's MasterChef: a staked token keeps earning swap fees, and CAKE on top while its pool is in the farm.
import { decodeFunctionResult, encodeEventTopics, encodeFunctionData } from "viem";
import type { Hex } from "viem";
import { CHEF } from "./abi.ts";
import type { Venue } from "./chains.ts";
import { NONE, search } from "./history.ts";
import { hex } from "./rpc.ts";
import type { Rpc } from "./rpc.ts";

/** Who staked the token. undefined: the farm holds it, but does not know it. */
export async function farmer(rpc: Rpc, venue: Venue, id: bigint, block: number): Promise<Hex | undefined> {
  const [info] = await rpc.read(block, [{ to: venue.farm!, abi: CHEF, fn: "userPositionInfos", args: [id] }]);
  return info && BigInt(info[6]) !== 0n ? info[6] : undefined;
}
/** What harvest() would pay at the end of each of these blocks. The view pendingCake() is behind by the time since the pool was last touched, so the harvest itself is simulated. */
export async function harvestAt(rpc: Rpc, venue: Venue, id: bigint, blocks: number[]): Promise<bigint[]> {
  const who = await Promise.all(blocks.map((b) => farmer(rpc, venue, id, b)));
  const got = await rpc.many(blocks.map((b, i) => ({ method: "eth_call", params: [{ from: who[i] ?? venue.farm!, to: venue.farm!, data: encodeFunctionData({ abi: CHEF, functionName: "harvest", args: [id, who[i] ?? venue.farm!] }) }, hex(b)] })));
  return got.map((g, i) => (!who[i] || "revert" in g || g.ok === "0x" ? 0n : decodeFunctionResult({ abi: CHEF, functionName: "harvest", data: g.ok })));
}
/** All CAKE paid out for this token in (from, to], from the farm's own log. */
export async function harvested(rpc: Rpc, venue: Venue, id: bigint, from: number, to: number): Promise<bigint> {
  const marks = async (blocks: number[]) => (await rpc.readAt(blocks, [{ to: venue.farm!, abi: CHEF, fn: "userPositionInfos", args: [id] }])).map(([p]) => (!p || BigInt(p[6]) === 0n ? NONE : `${p[4]}|${p[5]}|${p[6]}`));
  const blocks = (await search(rpc, marks, from, to)).map(([b]) => b);
  if (!blocks.length) return 0n;
  // Every change of the farm's notes leaves some log of the farm in that block, so an empty answer is a node without the block.
  const [topic] = encodeEventTopics({ abi: CHEF, eventName: "Harvest" }), token = `0x${id.toString(16).padStart(64, "0")}`;
  const got = await rpc.many(blocks.map((b) => ({ method: "eth_getLogs", params: [{ address: venue.farm!, fromBlock: hex(b), toBlock: hex(b), topics: [] }], good: (r: unknown) => Array.isArray(r) && r.length > 0 })));
  return got.flatMap((g) => (g as { ok: any[] }).ok).filter((l) => l.topics[0] === topic && l.topics[3] === token).reduce((s: bigint, l) => s + BigInt(`0x${l.data.slice(66, 130)}`), 0n);
}
