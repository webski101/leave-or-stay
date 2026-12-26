// Form 1 (no token) against form 2 (token) for the same real positions. And: do the bounds for unused edges really hold the true fees?
import { answer, feeBounds, stateAt } from "../src/answer.ts";
import { CHAINS } from "../src/chains.ts";
import { History } from "../src/history.ts";
import { Rpc } from "../src/rpc.ts";
import { parse } from "../src/parse.ts";
import { feesFrom, growthInside } from "../src/math.ts";
import { MANAGER, POOL } from "../src/abi.ts";
const venue = CHAINS.base.venues[0]!;
console.log("| Token | Fees $, token / form 1 | Against holding %, token / form 1 | Lower bound (raw) | Exact fee (raw) | Upper bound (raw) | Bounds hold it? |\n|---|---|---|---|---|---|---|");
const skipped: string[] = [];
await Promise.all(process.argv.slice(2).map(async (id) => {
  const rpc = new Rpc(CHAINS.base, 50_000), n = Number(await rpc.one("eth_blockNumber", [])) - 5, h = new History(rpc, venue.manager, BigInt(id));
  const flows = await h.flows(await h.changes(0, n));
  if (flows.length !== 1) return void skipped.push(`${id} (${flows.length} changes)`);
  const [p] = await rpc.read(n, [{ to: venue.manager, abi: MANAGER, fn: "positions", args: [BigInt(id)] }]);
  const a: any = await answer(parse(`base uniswap #${id}`)), c = a.position.coins, t = new Date((await rpc.time(flows[0]!.block)) * 1000).toISOString().slice(0, 19);
  const { decimal } = await import("../src/answer.ts"), meta = await rpc.read(n, [p[2], p[3]].map((to: `0x${string}`) => ({ to, abi: [{ type: "function", name: "decimals", inputs: [], outputs: [{ type: "uint8" }], stateMutability: "view" }], fn: "decimals" })));
  const coins = [flows[0]!.amount0, flows[0]!.amount1].map((x, i) => (x ? `${decimal(x, meta[i])} ${c[i].symbol}` : "")).filter(Boolean).join(" + ");
  const b: any = await answer(parse(`base pool ${a.position.pool} ticks ${p[5]} ${p[6]} in ${coins} since ${t}`)), m = a.against_holding, q = b.against_holding;
  const [x, y] = await Promise.all([stateAt(rpc, a.position.pool, p[5], p[6], flows[0]!.block), stateAt(rpc, a.position.pool, p[5], p[6], n)]);
  const exact = [0, 1].map((i) => { const g = (s: typeof x) => growthInside(s.tick, p[5], p[6], s.global[i]!, s.lower.outside[i]!, s.upper.outside[i]!); return feesFrom(p[7], g(y), g(x)); });
  const spacing = Number((await rpc.read(n, [{ to: a.position.pool, abi: POOL, fn: "tickSpacing" }]))[0]);
  const [lo, hi] = await feeBounds(rpc, a.position.pool, spacing, p[5], p[6], p[7], x, y, true);
  console.log(`| ${id} | ${m.fees} / ${q.fees} | ${m.percent} / ${q.percent} | ${lo.join(" / ")} | ${exact.join(" / ")} | ${hi.join(" / ")} | ${[0, 1].every((i) => lo[i]! <= exact[i]! && exact[i]! <= hi[i]!) ? "yes" : "NO"} |`);
}));
console.log(`\nSkipped, changed after entry: ${skipped.join(", ")}`);
