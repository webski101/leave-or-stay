// An independent opinion: Revert's public API against this program, on the same tokens. node scripts/verify-revert.ts EXCHANGE ID...
import { spawn } from "node:child_process";
const run = (line: string) => new Promise<string>((done) => { const c = spawn(process.execPath, [new URL("../src/cli.ts", import.meta.url).pathname], { stdio: ["pipe", "pipe", "ignore"] }); let o = ""; c.stdout.on("data", (d) => (o += d)); c.on("close", () => done(o)); c.stdin.end(line); });
const rows: string[] = [], [venue = "uniswap", ...ids] = process.argv.slice(2), theirs = venue === "uniswap" ? "uniswapv3" : venue === "pancakeswap" ? "pancakeswapv3" : venue.replace(/-\d$/, "");
await Promise.all(ids.map(async (id) => {
  const [text, res] = await Promise.all([run(`base ${venue} #${id} json`), fetch(`https://api.revert.finance/v1/positions/base/${theirs}/${id}`, { headers: { "user-agent": "Mozilla/5.0" } }).then((r) => r.json()) as Promise<any>]);
  let a: any; try { a = JSON.parse(text); } catch { return void rows.push(`| ${id} | no answer from this program |`); }
  if (!res.data) return void rows.push(`| ${id} | Revert does not know it |`);
  const r = res.data, h = r.performance.hodl, m = a.against_holding, f = (x: unknown) => Number(x).toFixed(2);
  if (m.unknown) return void rows.push(`| ${id} | ${m.unknown} |`);
  rows.push(`| ${id} | ${a.position.pair} | ${Math.round(r.age)} | ${f(m.value)} / ${f(h.pnl)} | ${f(m.price_loss)} / ${f(h.il)} | ${f(m.fees)} / ${f(h.pool_pnl - h.il)} | ${f(m.rewards)} / ${f(h.pnl - h.pool_pnl)} | ${m.percent}% / ${f(h.roi)}% | ${((m.value / Number(h.pnl) - 1) * 100).toFixed(2)}% |`);
}));
console.log(`| Token | Pair | Days | Against holding $, mine / Revert | Price loss | Fees | Rewards | Percent | Difference |\n|---|---|---|---|---|---|---|---|---|\n${rows.join("\n")}`);
