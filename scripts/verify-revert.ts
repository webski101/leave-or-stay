// An independent opinion: Revert's public API against this program, on the same tokens. node scripts/verify-revert.ts [CHAIN:]EXCHANGE ID...
import { answer } from "../src/answer.ts";
import { parse } from "../src/parse.ts";
const rows: string[] = [], [what = "uniswap", ...ids] = process.argv.slice(2), venue = what.split(":").at(-1)!, chain = what.includes(":") ? what.split(":")[0]! : "base", theirs = venue === "uniswap" ? "uniswapv3" : venue === "pancakeswap" ? "pancakeswapv3" : venue.replace(/-\d$/, "");
await Promise.all(ids.map(async (id) => {
  const [a, res]: [any, any] = await Promise.all([answer(parse(`${chain} ${venue} #${id}`), 50_000).catch((e) => ({ failed: e.message.slice(0, 120) })), fetch(`https://api.revert.finance/v1/positions/${chain}/${theirs}/${id}`, { headers: { "user-agent": "Mozilla/5.0" } }).then((r) => r.json()) as Promise<any>]);
  if (a.failed) return void rows.push(`| ${id} | no answer from this program: ${a.failed} |`);
  if (!res.data) return void rows.push(`| ${id} | Revert does not know it |`);
  const r = res.data, h = r.performance.hodl, m = a.against_holding, f = (x: unknown) => Number(x).toFixed(2);
  if (m.unknown) return void rows.push(`| ${id} | ${m.unknown} |`);
  rows.push(`| ${id} | ${a.position.pair} | ${Math.round(r.age)} | ${f(m.value)} / ${f(h.pnl)} | ${f(m.price_loss)} / ${f(h.il)} | ${f(m.fees)} / ${f(h.pool_pnl - h.il)} | ${f(m.rewards)} / ${f(h.pnl - h.pool_pnl)} | ${m.percent}% / ${f(h.roi)}% | ${((m.value / Number(h.pnl) - 1) * 100).toFixed(2)}% |`);
}));
console.log(`| Token | Pair | Days | Against holding $, mine / Revert | Price loss | Fees | Rewards | Percent | Difference |\n|---|---|---|---|---|---|---|---|---|\n${rows.join("\n")}`);
