// The reward the program counts since entry, against what the chain really paid: every claim in the logs, plus what the gauge says it owes now.
// And: does the old AERO really turn into the new one, one to one?   node scripts/verify-rewards.ts EXCHANGE ID...
import { decodeEventLog, encodeEventTopics, encodeFunctionData, parseAbi } from "viem";
import { GAUGE, TRANSFER } from "../src/abi.ts";
import { answer } from "../src/answer.ts";
import { CHAINS } from "../src/chains.ts";
import { parse } from "../src/parse.ts";
import { hex, Rpc } from "../src/rpc.ts";
import { History } from "../src/history.ts";
import { earnedSays, rewardBetween, rewardNow, stakerOf } from "../src/stake.ts";
import { gaugeOf, stateOf } from "../src/state.ts";
import type { Gauge, Place } from "../src/state.ts";
/** The program's own raw sum, before it becomes dollars. */
async function counted(rpc: Rpc, id: bigint, g: Gauge, place: Place, n: number): Promise<bigint> {
  const now = await stateOf(rpc, place, id, n), marks = await new History(rpc, venue, id, g.gauge).changes(0, n), { lost } = await rewardNow(rpc, place, g, id, now);
  return rewardBetween(rpc, place, g, id, { block: 0, liquidity: 0n, staked: false }, undefined, marks, now, lost);
}
const CLAIMED = parseAbi(["event EmissionsClaimed(address indexed account, uint256 indexed tokenId, address indexed recipient, uint256 amount)"]);
const chain = CHAINS.base, venue = chain.venues.find((v) => v.id === process.argv[2])!, rows: string[] = [];
await Promise.all(process.argv.slice(3).map(async (text) => {
  const id = BigInt(text), rpc = new Rpc(chain, 50_000), a: any = await answer(parse(`base ${venue.id} #${id} json`)), n = a.proof.block, pool = a.position.pool;
  if (a.against_holding.unknown || !a.position.staked_in) return void rows.push(`| ${id} | ${a.against_holding.unknown ?? "not staked"} |`);
  const g = (await gaugeOf(rpc, venue, pool, n))!, who = (await stakerOf(rpc, venue, g, id, n))!, from = a.proof.entry_block;
  const [lower, upper] = a.range.ticks, place: Place = { venue, pool, lower, upper, gauge: g.gauge, voter: g.voter };
  // The gauge writes its counter for this token at every claim: search those blocks.
  const growth = async (b: number[]) => (await rpc.readAt(b, [{ to: g.gauge, abi: GAUGE, fn: "rewardGrowthInside", args: [id] }])).map(([x]) => String(x));
  let open = [[from - 1, n]], blocks: number[] = [];
  while (open.length && blocks.length + open.length < 80) {
    const cuts = open.map(([lo, hi]) => [...new Set([lo!, ...Array.from({ length: open.length > 6 ? 5 : 15 }, (_, k, m = open.length > 6 ? 6 : 16) => lo! + Math.floor(((hi! - lo!) * (k + 1)) / m)), hi!])]), got = await growth(cuts.flat());
    let k = 0; const next: number[][] = [];
    for (const c of cuts) { const v = c.map(() => got[k++]); for (let i = 1; i < c.length; i++) if (v[i] !== v[i - 1]) c[i]! - c[i - 1]! === 1 ? blocks.push(c[i]!) : next.push([c[i - 1]!, c[i]!]); }
    open = next;
  }
  if (open.length) return void rows.push(`| ${id} | too many claims to check by hand |`);
  // At the block of staking nothing is owed yet. Coins the staker got there came from another position of theirs.
  const stakes = new Set((await new History(rpc, venue, id, g.gauge).changes(0, n)).filter((m, i, l) => m.staked && !l[i - 1]?.staked).map((m) => m.block));
  // New gauges name the token in the event. Old ones do not, so there it is all reward coins that went from the gauge to the staker in those blocks.
  const topic = `0x${who.slice(2).toLowerCase().padStart(64, "0")}`, [sig] = encodeEventTopics({ abi: TRANSFER, eventName: "Transfer" });
  let claimed = 0n, claims = 0;
  const [named] = encodeEventTopics({ abi: CLAIMED, eventName: "EmissionsClaimed" }), idTopic = `0x${id.toString(16).padStart(64, "0")}`;
  for (const b of blocks.filter((x) => !stakes.has(x))) {
    const receipts = await rpc.one("eth_getBlockReceipts", [hex(b)]), logs = receipts.flatMap((r: any) => r.logs);
    if (venue.aero) for (const l of logs) { if (l.address.toLowerCase() === g.gauge.toLowerCase() && l.topics[0] === named && l.topics[2] === idTopic) { claimed += BigInt(l.data); claims++; } }
    else for (const l of logs) if (l.address.toLowerCase() === venue.reward!.address.toLowerCase() && l.topics[0] === sig && l.topics[2] === topic) {
      const e = decodeEventLog({ abi: TRANSFER, data: l.data, topics: l.topics }).args;
      if (e.from.toLowerCase() === g.gauge.toLowerCase()) { claimed += e.value; claims++; }
    }
  }
  const owed = (await earnedSays(rpc, venue, g, id, who, n))!, real = claimed + owed, mine = await counted(rpc, id, g, place, n);
  rows.push(`| ${venue.id} #${id} | ${claims} | ${claimed} | ${owed} | ${real} | ${mine} | ${(Number(((mine - real) * 1_000_000_000n) / (real || 1n)) / 1e7).toFixed(6)}% |`);
}));
console.log(`| Position | Claims found | Claimed (raw) | Owed now, earned() | Together | The program | Difference |\n|---|---|---|---|---|---|---|\n${rows.join("\n")}`);
if (venue.reward === chain.moved?.from) {
  // Whoever holds a lot: approve and migrate one coin, simulated.
  const rpc = new Rpc(chain, 20_000), { from, to, by } = chain.moved!, n = Number(await rpc.one("eth_blockNumber", [])) - 5, holder = chain.venues[1]!.factory, one = 10n ** 18n;
  const abi = parseAbi(["function approve(address,uint256) returns (bool)", "function depositLiquid(uint256,address) payable"]), gauge = "0xF33a96b5932D9E9B9A0eDA447AbD8C9d48d2e0c8" as const;
  const calls = [{ from: gauge, to: from.address, data: encodeFunctionData({ abi, functionName: "approve", args: [by, one] }) }, { from: gauge, to: by, data: encodeFunctionData({ abi, functionName: "depositLiquid", args: [one, holder] }) }];
  const [r] = await rpc.many([{ method: "eth_simulateV1", params: [{ blockStateCalls: [{ calls }], validation: false }, hex(n)] }]), out = (r as any).ok[0].calls;
  const got = out[1].logs.filter((l: any) => l.address.toLowerCase() === to.address.toLowerCase()).map((l: any) => BigInt(l.data));
  console.log(`\nMigration of ${one} old AERO, simulated at block ${n}: ${out.map((c: any) => (c.status === "0x1" ? "ok" : "failed")).join(", ")}, new AERO received: ${got.join(", ") || "none"}, gas ${out.map((c: any) => Number(c.gasUsed)).join(" + ")}`);
}
