// Every 5 minutes: does the public address answer 402 with a bill of this wallet? Asked like a buyer, over the internet.
// At the start and every 6 hours: does the sold command still give a full answer on both chains?
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
const url = `${process.env.SHOP_URL.replace(/\/$/, "")}/`, log = join(process.env.QUIETBILL_HOME, "..", "checks.log"), EVERY = Number(process.env.CHECK_SECONDS ?? 300) * 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** "" when all is well, else what came instead. */
async function look(at, payee) {
  try {
    const r = await fetch(at, { headers: { "quietbill-payer": `0x${randomBytes(20).toString("hex")}` }, redirect: "manual", signal: AbortSignal.timeout(15_000) });
    await r.body?.cancel();
    if (r.status !== 402) return `it answers ${r.status} and not 402`;
    const [offer] = JSON.parse(Buffer.from(r.headers.get("payment-required") ?? "", "base64")).accepts;
    return offer.scheme === "quietbill" && offer.payTo.toLowerCase() === payee.toLowerCase() ? "" : `the bill is for ${offer.payTo}`;
  } catch (e) { return e.cause?.message || e.message; }
}
const twice = async (at, payee) => (await look(at, payee)) && (await sleep(5000), await look(at, payee));
/** One real answer, made the way a buyer gets it. */
const answer = (ask) => new Promise((done) => {
  const t = Date.now(), p = spawn("stay-or-leave", { stdio: ["pipe", "pipe", "inherit"] });
  let out = "";
  p.stdout.on("data", (d) => (out += d)); p.on("error", (e) => done(`BAD ${ask}: ${e.message}`)); p.stdin.end(ask);
  p.on("close", (code) => done(`${code === 0 && /^(STAY|LEAVE):/.test(out) ? "ok" : "BAD"} answer in ${((Date.now() - t) / 1000).toFixed(1)} s, exit ${code}: ${ask} -> ${out.split("\n")[0]} | ${/^  RPC (.*)$/m.exec(out)?.[1] ?? "no RPC"}`));
});
async function answers() {
  for (const ask of ["base uniswap #6631522", "bnb pancakeswap #7754294"]) { const said = await answer(ask); appendFileSync(log, `${new Date().toISOString()} ${said}\n`); console.log(`Self-test: ${said}`); }
}
void answers(); setInterval(() => void answers(), 6 * 3_600_000);
let bad = 0, last;
for (;;) {
  await sleep(last === undefined ? Math.min(EVERY, 60_000) : EVERY);
  if (existsSync("/tmp/not-open")) continue;
  const payee = readFileSync("/tmp/address", "utf8").trim(), why = await twice(url, payee);
  appendFileSync(log, `${new Date().toISOString()} ${why ? `BAD ${why}` : "ok 402"}\n`);
  if (why !== last) console.log(why ? `CHECK FAILED: ${url}: ${why}` : `Check: ${url} answers 402 with our bill.`);
  last = why;
  if (!why) { bad = 0; continue; }
  // Is it us, or the way to us? Only our own trouble is a reason to start again.
  if (++bad >= 2 && (await twice("http://127.0.0.1:8402/", payee))) { console.log("The shop itself does not answer either. Restarting."); process.exit(1); }
}
