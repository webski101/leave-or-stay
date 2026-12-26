// Ground truth at one block. Swap fees against the contract's own collect(), simulated from the owner. Staked: the reward against the gauge's own earned(),
// and against the coins that arrive when unstaking and withdrawing are simulated.   node scripts/verify-fees.ts EXCHANGE [how many] [staked|-] [chain]
import { decodeFunctionResult, encodeFunctionData, parseAbi } from "viem";
import { factoryAbi, MANAGER, poolAbi } from "../src/abi.ts";
import { exitCalls } from "../src/answer.ts";
import { CHAINS } from "../src/chains.ts";
import type { ChainName } from "../src/chains.ts";
import { same } from "../src/market.ts";
import { farmer, harvestAt } from "../src/farm.ts";
import { hex, Rpc } from "../src/rpc.ts";
import { earnedSays, rewardNow, simulateUnstake, stakerOf, stranded } from "../src/stake.ts";
import { gaugeOf, stateOf, uncollected } from "../src/state.ts";
const [name = "uniswap", many = "12", wantStaked, on = "base"] = process.argv.slice(2), want = Number(many);
const chain = CHAINS[on as ChainName], venue = chain.venues.find((v) => v.id === name)!, rpc = new Rpc(chain, 55_000);
const MORE = parseAbi(["function totalSupply() view returns (uint256)", "function tokenByIndex(uint256) view returns (uint256)", "function balanceOf(address) view returns (uint256)", "function tokenOfOwnerByIndex(address,uint256) view returns (uint256)", "function allPools(uint256) view returns (address)", "function gauge() view returns (address)"]);
const block = Number(await rpc.one("eth_blockNumber", [])) - 5, max = (1n << 128n) - 1n, to = venue.manager, pick = (n: number) => Math.floor(Math.random() * n);
let ids: bigint[];
if (wantStaked === "staked" && venue.farm) {
  const [n] = await rpc.read(block, [{ to, abi: MORE, fn: "balanceOf", args: [venue.farm] }]);
  ids = (await rpc.heavy(block, Array.from({ length: 300 }, () => ({ to, abi: MORE, fn: "tokenOfOwnerByIndex", args: [venue.farm, BigInt(pick(Number(n)))] })), 150)).filter((x) => x !== undefined);
} else if (wantStaked === "staked") {
  // The tokens the gauges of the first 400 pools own.
  const pools = (await rpc.read(block, Array.from({ length: 400 }, (_, i) => ({ to: venue.factory, abi: MORE, fn: "allPools", args: [BigInt(i)] })))).filter(Boolean);
  const gauges = (await rpc.read(block, pools.map((p) => ({ to: p, abi: MORE, fn: "gauge" })))).filter((g) => g && BigInt(g) !== 0n);
  const n = await rpc.read(block, gauges.map((g) => ({ to, abi: MORE, fn: "balanceOf", args: [g] })));
  const some = gauges.map((g, i) => ({ g, n: Number(n[i] ?? 0) })).filter((x) => x.n > 0).sort(() => Math.random() - 0.5).slice(0, 40);
  ids = (await rpc.read(block, some.map((x) => ({ to, abi: MORE, fn: "tokenOfOwnerByIndex", args: [x.g, BigInt(pick(x.n))] })))).filter((x) => x !== undefined);
} else {
  const [supply] = await rpc.read(block, [{ to, abi: MORE, fn: "totalSupply" }]);
  ids = (await rpc.read(block, Array.from({ length: 700 }, (_, i) => ({ to, abi: MORE, fn: "tokenByIndex", args: [supply - 1n - BigInt(pick(Math.min(Number(supply), i % 2 ? 20_000 : 600_000)))] })))).filter((x) => x !== undefined);
}
const all = await rpc.read(block, ids.flatMap((id) => [{ to, abi: MANAGER, fn: "positions", args: [id] }, { to, abi: MANAGER, fn: "ownerOf", args: [id] }]));
const live = ids.map((id, i) => ({ id, p: all[2 * i], owner: all[2 * i + 1] })).filter((x) => x.p?.[7] > 0n);
const off = (a: bigint, b: bigint) => (a === b ? 0 : Math.abs(Number(a - b)) / Math.max(1, Number(b))), rows: string[] = [];
let bad = 0, n = 0, inside = 0, silent = 0;
const test = async ({ id, p, owner }: (typeof live)[number]) => {
  if (n >= want) return;
  const [pool] = await rpc.read(block, [{ to: venue.factory, abi: factoryAbi(venue), fn: "getPool", args: [p[2], p[3], p[4]] }]), g = await gaugeOf(rpc, venue, pool, block);
  const staked = g !== undefined && same(g.gauge, owner), place = { venue, pool, lower: p[5], upper: p[6], ...(g ? { gauge: g.gauge, voter: g.voter } : {}) }, s = await stateOf(rpc, place, id, block);
  const side = s.tick < p[5] ? "below" : s.tick >= p[6] ? "above" : "inside", mine = uncollected(s, p[5], p[6], staked && !venue.farm);
  if (staked !== (wantStaked === "staked")) return;
  if (staked && venue.farm) {
    const who = await farmer(rpc, venue, id, block);
    if (!who) return void rows.push(`| ${id} | ${side} | - | - | - | sent to the farm without staking, the program refuses it |`);
    const all = encodeFunctionData({ abi: MANAGER, functionName: "collect", args: [{ tokenId: id, recipient: who, amount0Max: max, amount1Max: max }] });
    const [[cake], run, got] = await Promise.all([harvestAt(rpc, venue, id, [block]), simulateUnstake(rpc, venue, g, id, who, exitCalls(id, who, p[7], Math.floor(Date.now() / 1000)), block), rpc.many([{ method: "eth_call", params: [{ from: who, to: venue.farm, data: all }, hex(block)] }])]);
    if ("revert" in got[0]! || !run) { silent++; return void rows.push(`| ${id} | ${side} | ${mine.join(" / ")} | ${"revert" in got[0]! ? "refused" : "ok"} | ${run ? "ok" : "the simulated unstaking failed"} | not compared |`); }
    const real = decodeFunctionResult({ abi: MANAGER, functionName: "collect", data: got[0]!.ok });
    if (real[0] + real[1] === 0n && cake === 0n) return;
    const d = Math.max(off(mine[0], real[0]), off(mine[1], real[1]));
    if (d > 0.001) bad++;
    n++;
    return void rows.push(`| ${id} | ${side} | ${mine.join(" / ")} | ${real.join(" / ")} | ${(d * 100).toFixed(6)}% | ${cake} | ${run.reward} |`);
  }
  if (staked) {
    if (await stranded(rpc, venue, g, id, block)) return void rows.push(`| ${id} | ${side} | - | - | - | sent to the gauge without staking, the program refuses it |`);
    const [who, reward] = await Promise.all([stakerOf(rpc, venue, g, id, block), rewardNow(rpc, place, g, id, s)]);
    if (!who) return void rows.push(`| ${id} | staker not found |`);
    const [says, run] = await Promise.all([earnedSays(rpc, venue, g, id, who, block), simulateUnstake(rpc, venue, g, id, who, exitCalls(id, who, p[7], Math.floor(Date.now() / 1000)), block)]);
    if (says === undefined || !run) { silent++; return void rows.push(`| ${id} | ${side} | ${reward.now} | ${says ?? "refused"} | ${run ? run.reward : "the simulated unstaking failed"} | not compared |`); }
    if (says === 0n && reward.now === 0n && silent++ >= 2) return; // nothing owed says little
    if (off(reward.now, says) > 0.001) bad++;
    n++;
    return void rows.push(`| ${id} | ${side} | ${reward.now} | ${says} | ${run.reward} | ${(off(reward.now, says) * 100).toFixed(6)}% |`);
  }
  const data = encodeFunctionData({ abi: MANAGER, functionName: "collect", args: [{ tokenId: id, recipient: owner, amount0Max: max, amount1Max: max }] });
  const got = (await rpc.many([{ method: "eth_call", params: [{ from: owner, to, data }, hex(block)] }]))[0]!;
  if ("revert" in got) { n++; return void rows.push(`| ${id} | ${side} | ${mine.join(" / ")} | collect() reverted | not compared |`); }
  const real = decodeFunctionResult({ abi: MANAGER, functionName: "collect", data: got.ok });
  if (real[0] + real[1] === 0n) return; // nothing earned says nothing
  if (side === "inside" && inside++ >= want / 2 && live.length > want * 2) return; // about half of the sample is out of range
  const d = Math.max(off(mine[0], real[0]), off(mine[1], real[1])), dust = p[7] < 1000n;
  if (d > 0.001) bad++;
  n++;
  rows.push(`| ${id}${dust ? ` (dust: liquidity ${p[7]})` : ""} | ${side} | ${mine.join(" / ")} | ${real.join(" / ")} | ${(d * 100).toFixed(6)}% |`);
};
for (let k = 0; k < live.length && n < want && rpc.left() > 6000; k += 5) await Promise.all(live.slice(k, k + 5).map(test));
console.log(`${venue.name} on ${chain.title}, ${wantStaked === "staked" ? "staked" : "not staked"}, block ${block}, ${n} positions, ${bad} off by more than 0.1%\n`);
console.log(wantStaked === "staked" && venue.farm ? "| Token | Price against range | My swap fees (token0 / token1, raw) | The farm's collect() | Difference | CAKE by harvest() | CAKE that arrives in the simulated unstaking, one block later |\n|---|---|---|---|---|---|---|" : wantStaked === "staked" ? "| Token | Price against range | My sum (AERO, raw) | The gauge's earned() | AERO that arrives in the simulated unstaking, one block later | Difference to earned() |\n|---|---|---|---|---|---|" : "| Token | Price against range | My sum (token0 / token1, raw) | collect() | Difference |\n|---|---|---|---|---|");
console.log(rows.join("\n"));
process.exit(bad ? 1 : 0);
