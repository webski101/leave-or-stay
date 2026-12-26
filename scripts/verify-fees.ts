// Ground truth: my fee sum against the contract's own collect(), simulated by eth_call from the owner at the same block.
// node scripts/verify-fees.ts [how many] ; picks live positions at random out of all that exist.
import { decodeFunctionResult, encodeFunctionData, parseAbi } from "viem";
import { MANAGER, FACTORY, POOL } from "../src/abi.ts";
import { uncollected } from "../src/answer.ts";
import { CHAINS } from "../src/chains.ts";
import { hex, Rpc } from "../src/rpc.ts";
const want = Number(process.argv[2] ?? 12), chain = CHAINS.base, venue = chain.venues[0]!, rpc = new Rpc(chain, 55_000);
const MORE = parseAbi(["function totalSupply() view returns (uint256)", "function tokenByIndex(uint256) view returns (uint256)"]);
const block = Number(await rpc.one("eth_blockNumber", [])) - 5;
const [supply] = await rpc.read(block, [{ to: venue.manager, abi: MORE, fn: "totalSupply" }]);
const max = (1n << 128n) - 1n, rows: string[] = [];
const picks = Array.from({ length: 700 }, (_, i) => supply - 1n - BigInt(Math.floor(Math.random() * (i % 2 ? 20_000 : 600_000))));
const ids: bigint[] = (await rpc.read(block, picks.map((i) => ({ to: venue.manager, abi: MORE, fn: "tokenByIndex", args: [i] })))).filter((x) => x !== undefined);
const all = await rpc.read(block, ids.flatMap((id) => [{ to: venue.manager, abi: MANAGER, fn: "positions", args: [id] }, { to: venue.manager, abi: MANAGER, fn: "ownerOf", args: [id] }]));
const live = ids.map((id, i) => ({ id, p: all[2 * i], owner: all[2 * i + 1] })).filter((x) => x.p?.[7] > 0n);
let bad = 0, n = 0, inside = 0;
for (let k = 0; k < live.length && n < want; k++) {
  const { id, p, owner } = live[k]!;
  const [pool] = await rpc.read(block, [{ to: venue.factory, abi: FACTORY, fn: "getPool", args: [p[2], p[3], p[4]] }]);
  const r = await rpc.read(block, [...["slot0", "liquidity", "feeGrowthGlobal0X128", "feeGrowthGlobal1X128"].map((fn) => ({ to: pool, abi: POOL, fn })), { to: pool, abi: POOL, fn: "ticks", args: [p[5]] }, { to: pool, abi: POOL, fn: "ticks", args: [p[6]] }]);
  const e = (t: any) => ({ gross: t[0], outside: [t[2], t[3]] as [bigint, bigint], on: t[7] });
  const mine = uncollected({ block, sqrt: r[0][0], tick: r[0][1], depth: r[1], global: [r[2], r[3]], lower: e(r[4]), upper: e(r[5]), stored: { liquidity: p[7], inside: [p[8], p[9]], owed: [p[10], p[11]] } }, p[5], p[6]);
  const data = encodeFunctionData({ abi: MANAGER, functionName: "collect", args: [{ tokenId: id, recipient: owner, amount0Max: max, amount1Max: max }] });
  const got = (await rpc.many([{ method: "eth_call", params: [{ from: owner, to: venue.manager, data }, hex(block)] }]))[0]!;
  const side = r[0][1] < p[5] ? "below" : r[0][1] >= p[6] ? "above" : "inside";
  if ("revert" in got) { rows.push(`| ${id} | ${side} | ${mine.join(" / ")} | collect() reverted | not compared |`); n++; continue; }
  const real = decodeFunctionResult({ abi: MANAGER, functionName: "collect", data: got.ok });
  if (real[0] + real[1] === 0n) continue; // nothing earned says nothing
  if (side === "inside" && inside++ >= want / 2) continue; // at least half of the sample is out of range
  const off = Math.max(...[0, 1].map((i) => (real[i] === mine[i] ? 0 : Math.abs(Number(real[i]! - mine[i]!)) / Math.max(1, Number(real[i])))));
  if (off > 0.001) bad++;
  n++;
  rows.push(`| ${id} | ${side} | ${mine.join(" / ")} | ${real.join(" / ")} | ${(off * 100).toFixed(6)}% |`);
}
console.log(`${venue.name} on ${chain.title}, block ${block}, ${n} positions, ${bad} off by more than 0.1%\n| Token | Price against range | My sum (token0 / token1, raw) | collect() | Difference |\n|---|---|---|---|---|\n${rows.join("\n")}`);
process.exit(bad ? 1 : 0);
