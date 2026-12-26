// Form 1 (no token) against form 2 (token) for the same real positions. And: do the bounds for unused edges really hold the true fees?
import { answer, decimal, feeBounds, grown } from "../src/answer.ts";
import { CHAINS } from "../src/chains.ts";
import { History } from "../src/history.ts";
import { Rpc } from "../src/rpc.ts";
import { parse } from "../src/parse.ts";
import { COIN, MANAGER, poolAbi } from "../src/abi.ts";
import { gaugeOf, insideOf, statesAt } from "../src/state.ts";
// node scripts/verify-forms.ts [CHAIN:]EXCHANGE ID...
const [where, what] = process.argv[2]!.includes(":") ? process.argv[2]!.split(":") as ["base" | "bnb", string] : ["base" as const, process.argv[2]!];
const chain = CHAINS[where], venue = chain.venues.find((v) => v.id === what)!;
console.log("| Token | Fees $, token / form 1 | Rewards $, token / form 1 | Against holding %, token / form 1 | Lower bound (raw) | Exact fee (raw) | Upper bound (raw) | Bounds hold it? |\n|---|---|---|---|---|---|---|---|");
const skipped: string[] = [], failed: string[] = [];
await Promise.all(process.argv.slice(3).map((id) => one(id).catch((e) => void failed.push(`${id}: ${e.message.slice(0, 200)}`))));
async function one(id: string) {
  const rpc = new Rpc(chain, 50_000), n = Number(await rpc.one("eth_blockNumber", [])) - 5, [p0] = await rpc.read(n, [{ to: venue.manager, abi: MANAGER, fn: "positions", args: [BigInt(id)] }]);
  const first: any = await answer(parse(`${where} ${venue.id} #${id}`), 50_000), staked = first.position.staked_in !== null, pool = first.position.pool, g = await gaugeOf(rpc, venue, pool, n), h = new History(rpc, venue, BigInt(id), g?.gauge);
  const marks = await h.changes(0, n), flows = (await h.flows(marks.map((m) => m.block))).filter((f) => f.kind !== "collect" || f.amount0 + f.amount1 > 0n);
  // Usable: one deposit and nothing else, and when staked, staked all the time but for a moment.
  if (flows.length !== 1 || (staked && !(marks.length <= 2 && marks.at(-1)!.block - marks[0]!.block < 600))) return void skipped.push(`${id} (${marks.length} changes)`);
  const p = p0;
  const a = first, c = a.position.coins, t = new Date((await rpc.time(flows[0]!.block)) * 1000).toISOString().slice(0, 19);
  const meta = await rpc.read(n, [p[2], p[3]].map((to: `0x${string}`) => ({ to, abi: COIN, fn: "decimals" })));
  const coins = [flows[0]!.amount0, flows[0]!.amount1].map((x, i) => (x ? `${decimal(x, meta[i])} ${c[i].symbol}` : "")).filter(Boolean).join(" + ");
  const b: any = await answer(parse(`${where} pool ${a.position.pool} ticks ${p[5]} ${p[6]} in ${coins} since ${t}${staked && !venue.farm ? " staked" : ""}`), 50_000), m = a.against_holding, q = b.against_holding;
  const place = { venue, pool, lower: p[5], upper: p[6], ...(g ? { gauge: g.gauge, voter: g.voter } : {}) }, [x, y] = await statesAt(rpc, place, [flows[0]!.block, n]);
  const exact = grown(p[7], insideOf(x!, p[5], p[6]), insideOf(y!, p[5], p[6]));
  const spacing = Number((await rpc.read(n, [{ to: a.position.pool, abi: poolAbi(venue), fn: "tickSpacing" }]))[0]);
  const [lo, hi] = await feeBounds(rpc, place, spacing, p[7], x!, y!, true);
  console.log(`| ${id} | ${m.fees} / ${q.fees} | ${m.rewards} / ${q.rewards} | ${m.percent} / ${q.percent} | ${lo.join(" / ")} | ${exact.join(" / ")} | ${hi.join(" / ")} | ${[0, 1, 2].every((i) => lo[i]! <= exact[i]! && exact[i]! <= hi[i]!) ? "yes" : "NO"} |`);
}
if (failed.length) console.log(`\nNo result: ${failed.join("; ")}`);
console.log(`\nSkipped, changed after entry: ${skipped.join(", ")}`);
