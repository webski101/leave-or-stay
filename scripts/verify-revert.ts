// An independent opinion: Revert's public API against this program, on the same tokens. node scripts/verify-revert.ts ID...
import { spawn } from "node:child_process";
const run = (line: string) => new Promise<string>((done) => { const c = spawn(process.execPath, [new URL("../src/cli.ts", import.meta.url).pathname], { stdio: ["pipe", "pipe", "ignore"] }); let o = ""; c.stdout.on("data", (d) => (o += d)); c.on("close", () => done(o)); c.stdin.end(line); });
const rows: string[] = [];
for (const id of process.argv.slice(2)) {
  const [text, res] = await Promise.all([run(`base uniswap #${id} json`), fetch(`https://api.revert.finance/v1/positions/base/uniswapv3/${id}`, { headers: { "user-agent": "Mozilla/5.0" } }).then((r) => r.json()) as Promise<any>]);
  let a: any; try { a = JSON.parse(text); } catch { rows.push(`| ${id} | no answer from this program |`); continue; }
  const r = res.data, h = r.performance.hodl, m = a.against_holding, f = (x: unknown) => Number(x).toFixed(2);
  if (m.unknown) { rows.push(`| ${id} | ${m.unknown} |`); continue; }
  rows.push(`| ${id} | ${a.position.pair} | ${Math.round(r.age)} | ${f(m.value)} / ${f(h.pool_pnl)} | ${f(m.price_loss)} / ${f(h.il)} | ${f(m.fees)} / ${f(h.pool_pnl - h.il)} | ${m.percent}% / ${f(h.pool_roi)}% | ${((m.value / Number(h.pool_pnl) - 1) * 100).toFixed(2)}% |`);
}
console.log(`| Token | Pair | Days | Against holding $, mine / Revert | Price loss | Fees | Percent | Difference |\n|---|---|---|---|---|---|---|---|\n${rows.join("\n")}`);
