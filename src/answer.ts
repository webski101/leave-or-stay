// Turns a request into an answer. All sums are BigInt, numbers become decimal only at the very end.
import { concatHex, decodeFunctionResult, encodeFunctionData, numberToHex } from "viem";
import type { Hex } from "viem";
import { COIN, FACTORY, L1FEE, MANAGER, POOL, QUOTER } from "./abi.ts";
import { CHAINS } from "./chains.ts";
import type { Chain, Coin, Venue } from "./chains.ts";
import { Gap, History, TooMany } from "./history.ts";
import type { Flow } from "./history.ts";
import { amountsFor, at0in1, feesFrom, growthInside, isqrt, liquidityFor, MAX_TICK, MIN_TICK, Q128, Q192, sqrtAtTick, sub256, tickAtSqrt } from "./math.ts";
import { BadRequest, Unsupported } from "./parse.ts";
import type { ById, ByPool, Request } from "./parse.ts";
import { hex, NoArchive, Rpc } from "./rpc.ts";
import type { Read } from "./rpc.ts";

type Pair = [bigint, bigint];
const E12 = 10n ** 12n, DAY = 86_400, DEFAULT_STOP = 2;
/** Withdraw and collect in one transaction, measured on real positions, see VERIFICATION.md. Only used when there is no token to simulate with. */
export const TYPICAL_GAS = 230_000n;
const TX_BYTES = 600n;
const add = (a: Pair, b: Pair): Pair => [a[0] + b[0], a[1] + b[1]], minus = (a: Pair, b: Pair): Pair => [a[0] - b[0], a[1] - b[1]];

export interface Money { value: number | null; [coin: string]: unknown }
export interface Compare { value: number; percent: number | null; price_loss: number; fees: number; fees_max?: number; rewards: number; holding: number; position: number; taken_out_earlier: number }
export interface Answer {
  verdict: "STAY" | "LEAVE" | "NOT ENOUGH DATA";
  headline: string; rule: string; unit: string;
  position: { chain: string; exchange: string; id: string | null; pool: string; pair: string; fee_percent: number; coins: { symbol: string; address: string; amount: string; fees_uncollected: string }[] };
  from: { kind: "entry" | "since"; time: string; block: number } | null;
  against_holding: Compare | { unknown: string };
  range: { in_range: boolean; price: number; /** null: so far away that it is no limit. */ lower: number | null; upper: number | null; to_lower_percent: number | null; to_upper_percent: number | null; price_unit: string; ticks: [number, number] };
  exit: { asked_for: "both coins" | "USDC"; coins_value: number; of_which_fees: number; rewards_sold: number; gas: number | null; gas_how: string; net: number; to_usdc: { net: number; price_impact_and_fee_percent: number; route: string } | { unknown: string } };
  last_24h: { hours: number; fees: number; fees_max?: number; price_loss: number; rewards: number; net: number; percent: number | null } | { unknown: string };
  proof: { chain_id: number; entry_block: number | null; since_block: number | null; block: number; time: string; rpc: string[]; contracts: Record<string, string>; checked_by_simulation: string };
  confidence: { level: "HIGH" | "MEDIUM" | "LOW"; why: string };
  not_known: string[];
  next_request: string;
  note: string;
}
interface Ratio { n: bigint; d: bigint }
interface State { block: number; sqrt: bigint; tick: number; depth: bigint; global: Pair; lower: Edge; upper: Edge; stored?: Stored }
interface Edge { gross: bigint; outside: Pair; on: boolean }
interface Stored { liquidity: bigint; inside: Pair; owed: Pair }

const iso = (t: number) => new Date(t * 1000).toISOString().slice(0, 19).replace("T", " ");
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const clean = (s: unknown) => (typeof s === "string" ? s.replace(/[^A-Za-z0-9._$-]/g, "").slice(0, 12) : "") || "?";
export function decimal(raw: bigint, decimals: number): string {
  const s = (raw < 0n ? -raw : raw).toString().padStart(decimals + 1, "0"), cut = s.length - decimals;
  const f = s.slice(cut).replace(/0+$/, "");
  return `${raw < 0n ? "-" : ""}${s.slice(0, cut)}${f ? `.${f}` : ""}`;
}
export function rawOf(text: string, coin: { decimals: number; symbol: string }): bigint {
  const [w, f = ""] = text.split(".") as [string, string?];
  if (f.length > coin.decimals) throw new BadRequest(`${coin.symbol} has ${coin.decimals} decimals, ${text} has more.`);
  return BigInt(w + f.padEnd(coin.decimals, "0"));
}
/** E12 fixed point to a number with cents, or finer for small sums. */
const num = (e12: bigint) => { const x = Number(e12) / 1e12, a = Math.abs(x); return Number(x.toFixed(a >= 1 ? 2 : a >= 0.01 ? 4 : 6)); };
const pct = (part: bigint, whole: bigint) => (whole > 0n ? Number((Number((part * 100_000_000n) / whole) / 1e6).toFixed(3)) : null);

export async function answer(req: Request): Promise<Answer> {
  const chain = CHAINS[req.chain], rpc = new Rpc(chain);
  const latest = Number(await rpc.one("eth_blockNumber", []));
  const now = latest - 5; // a few blocks back, so that every node has it
  return req.kind === "id" ? byId(req, chain, rpc, now) : byPool(req, chain, rpc, now);
}

const COINS = (chain: Chain, coin: Hex): Read[] => [{ to: coin, abi: COIN, fn: "symbol" }, { to: coin, abi: COIN, fn: "decimals" }];
function coinFrom(chain: Chain, address: Hex, symbol: unknown, decimals: unknown): Coin {
  for (const known of [chain.usd, chain.native]) if (same(known.address, address)) return known;
  if (typeof decimals !== "number") throw new Unsupported(`The coin ${address} does not say how many decimals it has.`);
  return { address, symbol: clean(symbol), decimals };
}
const poolReads = (pool: Hex, lower: number, upper: number): Read[] => [
  { to: pool, abi: POOL, fn: "slot0" }, { to: pool, abi: POOL, fn: "liquidity" }, { to: pool, abi: POOL, fn: "feeGrowthGlobal0X128" }, { to: pool, abi: POOL, fn: "feeGrowthGlobal1X128" },
  { to: pool, abi: POOL, fn: "ticks", args: [lower] }, { to: pool, abi: POOL, fn: "ticks", args: [upper] },
];
const edge = (t: any): Edge => ({ gross: t[0], outside: [t[2], t[3]], on: t[7] });
const stored = (p: any): Stored | undefined => p && { liquidity: p[7], inside: [p[8], p[9]], owed: [p[10], p[11]] };
function stateFrom(block: number, r: any[]): State {
  if (r.slice(0, 6).some((x) => x === undefined)) throw new BadRequest("This pool did not exist yet at that time.");
  if (r[0][0] === 0n) throw new BadRequest("This pool had no price yet at that time.");
  const s = stored(r[6]);
  return { block, sqrt: r[0][0], tick: r[0][1], depth: r[1], global: [r[2], r[3]], lower: edge(r[4]), upper: edge(r[5]), ...(s ? { stored: s } : {}) };
}
const insideOf = (s: State, lower: number, upper: number): Pair =>
  [0, 1].map((i) => growthInside(s.tick, lower, upper, s.global[i]!, s.lower.outside[i]!, s.upper.outside[i]!)) as Pair;
/** What collect() would pay right now, without any withdrawal. */
export function uncollected(s: State, lower: number, upper: number): Pair {
  const p = s.stored!, inside = insideOf(s, lower, upper);
  return [p.owed[0] + feesFrom(p.liquidity, inside[0], p.inside[0]), p.owed[1] + feesFrom(p.liquidity, inside[1], p.inside[1])];
}

/** Dollar worth of both coins as fractions of E12 per smallest unit. USDC counts as one dollar. */
async function prices(chain: Chain, venue: Venue, rpc: Rpc, block: number, coins: [Coin, Coin], sqrt: bigint): Promise<{ rate: [Ratio, Ratio]; unit: string; via: string }> {
  const usd: Ratio = { n: E12, d: 10n ** BigInt(chain.usd.decimals) };
  const is = (c: Coin, k: Coin) => same(c.address, k.address);
  const other = (known: 0 | 1, r: Ratio): [Ratio, Ratio] =>
    known === 1 ? [{ n: r.n * sqrt * sqrt, d: r.d * Q192 }, r] : [r, { n: r.n * Q192, d: r.d * sqrt * sqrt }];
  const at = coins.findIndex((c) => is(c, chain.usd)) as -1 | 0 | 1;
  if (at >= 0) return { rate: other(at as 0 | 1, usd), unit: "USD", via: "this pool" };

  // Worth of a coin in USDC over the pool with the most of a well known coin in it.
  async function worth(coin: Coin, base: Coin, baseRate: Ratio, least: bigint): Promise<Ratio | undefined> {
    const pools = (await rpc.read(block, venue.fees.map((f) => ({ to: venue.factory, abi: FACTORY, fn: "getPool", args: [coin.address, base.address, f] })))).filter((p) => p && BigInt(p) !== 0n) as Hex[];
    if (!pools.length) return undefined;
    const r = await rpc.read(block, pools.flatMap((p): Read[] => [{ to: base.address, abi: COIN, fn: "balanceOf", args: [p] }, { to: p, abi: POOL, fn: "slot0" }]));
    let best = -1;
    pools.forEach((_, i) => { if (r[2 * i] !== undefined && r[2 * i + 1]?.[0] > 0n && (best < 0 || r[2 * i] > r[2 * best])) best = i; });
    if (best < 0 || (r[2 * best] * baseRate.n) / baseRate.d < least) return undefined;
    const q = r[2 * best + 1][0] as bigint, first = BigInt(coin.address) < BigInt(base.address);
    return first ? { n: baseRate.n * q * q, d: baseRate.d * Q192 } : { n: baseRate.n * Q192, d: baseRate.d * q * q };
  }
  const eth = await worth(chain.native, chain.usd, usd, 50_000n * E12);
  const w = coins.findIndex((c) => is(c, chain.native)) as -1 | 0 | 1;
  if (w >= 0 && eth) return { rate: other(w as 0 | 1, eth), unit: "USD", via: `${chain.native.symbol}/${chain.usd.symbol} pool` };
  for (const i of [1, 0] as const) {
    const r = (await worth(coins[i]!, chain.usd, usd, 5_000n * E12)) ?? (eth && (await worth(coins[i]!, chain.native, eth, 5_000n * E12)));
    if (r) return { rate: other(i, r), unit: "USD", via: `${coins[i]!.symbol} pools` };
  }
  return { rate: other(1, { n: E12, d: 10n ** BigInt(coins[1]!.decimals) }), unit: coins[1]!.symbol, via: "this pool, no dollar price found" };
}

/** The best the exchange itself offers for exactly this amount. */
async function sale(chain: Chain, venue: Venue, rpc: Rpc, block: number, coin: Coin, amount: bigint): Promise<{ out: bigint; gas: bigint; route: string } | undefined> {
  const { usd, native } = chain, routes: { route: string; data: Hex }[] = [];
  const fee = (f: number) => `${f / 10_000}%`;
  for (const f of venue.fees) {
    routes.push({ route: `${coin.symbol}>${usd.symbol} ${fee(f)}`, data: encodeFunctionData({ abi: QUOTER, functionName: "quoteExactInputSingle", args: [{ tokenIn: coin.address, tokenOut: usd.address, amountIn: amount, fee: f, sqrtPriceLimitX96: 0n }] }) });
    if (!same(coin.address, native.address)) for (const g of [100, 500, 3000]) routes.push({
      route: `${coin.symbol}>${native.symbol} ${fee(f)}>${usd.symbol} ${fee(g)}`,
      data: encodeFunctionData({ abi: QUOTER, functionName: "quoteExactInput", args: [concatHex([coin.address, numberToHex(f, { size: 3 }), native.address, numberToHex(g, { size: 3 }), usd.address]), amount] }),
    });
  }
  const got = await rpc.many(routes.map((r) => ({ method: "eth_call", params: [{ to: venue.quoter, data: r.data }, hex(block)] })));
  let best: { out: bigint; gas: bigint; route: string } | undefined;
  got.forEach((g, i) => {
    if ("revert" in g || g.ok === "0x") return;
    const r = decodeFunctionResult({ abi: QUOTER, functionName: i >= 0 && routes[i]!.route.split(">").length === 2 ? "quoteExactInputSingle" : "quoteExactInput", data: g.ok }) as readonly [bigint, unknown, unknown, bigint];
    if (!best || r[0] > best.out) best = { out: r[0], gas: r[3], route: routes[i]!.route };
  });
  return best;
}

interface Window { /** Everything collected in the time, withdrawn coins and fees. */ taken: Pair; principal: Pair; out: Pair; put: Pair; start: Pair; fees: Pair }
/** Against holding: what is in the position now and all that ever came out, minus all that ever went in. Both sides at the price of now. */
function windowOf(startPrincipal: Pair, startFees: Pair, flows: Flow[], nowPrincipal: Pair, nowFees: Pair): Window {
  let put: Pair = [0n, 0n], out: Pair = [0n, 0n], collected: Pair = [0n, 0n];
  for (const f of flows) {
    const a: Pair = [f.amount0, f.amount1];
    if (f.kind === "in") put = add(put, a);
    else if (f.kind === "out") out = add(out, a);
    else collected = add(collected, a);
  }
  return { taken: collected, principal: nowPrincipal, start: startPrincipal, put, out, fees: minus(minus(add(nowFees, collected), out), startFees) };
}

interface Facts {
  req: Request; chain: Chain; venue: Venue; rpc: Rpc; coins: [Coin, Coin]; pool: Hex; fee: number; lower: number; upper: number; liquidity: bigint;
  now: State; nowTime: number; feesNow: Pair; feesNowMax?: Pair;
  main: { window: Window; feesMax?: Pair; kind: "entry" | "since"; time: number; block: number } | { unknown: string };
  day: { window: Window; feesMax?: Pair; seconds: number } | { unknown: string };
  gas: { units: bigint; how: string }; simulation: string; simulationOk: boolean | null;
  doubts: { level: "MEDIUM" | "LOW"; why: string }[]; notKnown: string[]; next: (stop: string) => string; contracts: Record<string, string>;
}

async function finish(f: Facts): Promise<Answer> {
  const { req, chain, venue, rpc, coins, now } = f;
  const principal = amountsFor(f.liquidity, now.sqrt, f.lower, f.upper), held = add(principal, f.feesNow);
  const [price, gasPrice, l1, ...sales] = await Promise.all([
    prices(chain, venue, rpc, now.block, coins, now.sqrt),
    rpc.one("eth_gasPrice", []).then(BigInt),
    chain.l1Fee ? rpc.read(now.block, [{ to: chain.l1Fee, abi: L1FEE, fn: "getL1FeeUpperBound", args: [TX_BYTES] }]).then((r) => (r[0] as bigint | undefined) ?? 0n) : 0n,
    ...coins.map((c, i) => (same(c.address, chain.usd.address) || held[i] === 0n ? null : sale(chain, venue, rpc, now.block, c, held[i]!))),
  ] as const);
  const { rate, unit } = price;
  const worth = (p: Pair) => (p[0] * rate[0].n) / rate[0].d + (p[1] * rate[1].n) / rate[1].d;
  // The gas coin in the same unit as everything else.
  const nativeAt = coins.findIndex((c) => same(c.address, chain.native.address));
  let nativeRate: Ratio | undefined = nativeAt >= 0 ? rate[nativeAt as 0 | 1] : undefined;
  if (!nativeRate && unit === "USD") nativeRate = (await prices(chain, venue, rpc, now.block, [chain.native, chain.native], 1n << 96n)).rate[0];
  const gasIn = (units: bigint, l1Part = l1) => (nativeRate ? ((units * gasPrice + l1Part) * nativeRate.n) / nativeRate.d : undefined);

  const compare = (w: Window, feesMax?: Pair): Compare & { diff: bigint; diffMax: bigint; hold: bigint } => {
    const hold = worth(add(w.start, w.put)), loss = worth(minus(add(w.principal, w.out), add(w.start, w.put))), fees = worth(w.fees), max = feesMax ? worth(feesMax) : fees;
    return { value: num(loss + fees), percent: pct(loss + fees, hold), price_loss: num(loss), fees: num(fees), ...(feesMax ? { fees_max: num(max) } : {}), rewards: 0, holding: num(hold), position: num(hold + loss + fees), taken_out_earlier: num(worth(w.taken)), diff: loss + fees, diffMax: loss + max, hold };
  };
  const inRange = now.tick >= f.lower && now.tick < f.upper;
  const main = "unknown" in f.main ? undefined : compare(f.main.window, f.main.feesMax), day = "unknown" in f.day ? undefined : compare(f.day.window, f.day.feesMax);

  // The verdict.
  const stop = req.stop ?? DEFAULT_STOP, kind = "unknown" in f.main ? "entry" : f.main.kind, from = kind === "since" ? "since your last look" : "since entry";
  const rule = req.stop === undefined
    ? `LEAVE if more than ${stop}% behind holding ${from}, or if out of range and not ahead of holding in the last 24 hours. Else STAY. (default, "stop N%" sets your own)`
    : `LEAVE if more than ${stop}% behind holding ${from}. Else STAY. (your stop)`;
  const limit = (h: bigint) => (-h * BigInt(Math.round(stop * 10_000))) / 1_000_000n;
  const leaves = (diff: bigint, dayDiff: bigint | undefined): boolean | undefined => {
    if (!main) return undefined;
    if (diff < limit(main.hold)) return true;
    if (req.stop !== undefined || inRange) return false;
    return dayDiff === undefined ? undefined : dayDiff <= 0n;
  };
  const low = main && leaves(main.diff, day?.diff), high = main && leaves(main.diffMax, day?.diffMax);
  let verdict: Answer["verdict"] = low === undefined || low !== high ? "NOT ENOUGH DATA" : low ? "LEAVE" : "STAY";
  const side = (d: bigint) => (d < 0n ? "behind" : "ahead of");
  const money = (x: number) => (unit === "USD" ? `$${Math.abs(x)}` : `${Math.abs(x)} ${unit}`);
  let headline: string;
  if (f.liquidity === 0n) { verdict = "NOT ENOUGH DATA"; headline = "this position is already closed, there is nothing left to decide"; }
  else if (!main) headline = `against holding is unknown: ${(f.main as { unknown: string }).unknown}`;
  else if (verdict === "NOT ENOUGH DATA") headline = low !== high ? "the fees are only known between two bounds, and the rule gives different answers at the two" : `the last 24 hours are unknown: ${(f.day as { unknown: string }).unknown}`;
  else {
    headline = main.value === 0 ? `level with holding ${from}` : `${main.percent === null ? "" : `${Math.abs(main.percent)}% `}${side(main.diff)} holding (${money(main.value)}) ${from}`;
    if (low && main.diff >= limit(main.hold)) headline += ", out of range and earning nothing over holding";
  }

  // Leaving now.
  const gas = gasIn(f.gas.units), coinsValue = worth(held);
  let toUsdc: Answer["exit"]["to_usdc"], impact = 0;
  if (unit !== "USD" || gas === undefined) toUsdc = { unknown: "no dollar price for this pair" };
  else if (sales.some((s, i) => s === undefined && held[i]! > 0n)) toUsdc = { unknown: `${venue.name} has no route to USDC for ${coins.filter((_, i) => sales[i] === undefined).map((c) => c.symbol).join(" and ")}` };
  else {
    let out = 0n, before = 0n, units = f.gas.units;
    const routes: string[] = [];
    coins.forEach((_, i) => {
      const s = sales[i];
      if (!s) { if (same(coins[i]!.address, chain.usd.address)) out += held[i]!; return; }
      out += s.out; units += s.gas; routes.push(s.route);
      before += worth(i === 0 ? [held[0], 0n] : [0n, held[1]]);
    });
    const outWorth = (out * E12) / 10n ** BigInt(chain.usd.decimals);
    impact = pct(coinsValue - outWorth, before) ?? 0;
    toUsdc = { net: num(outWorth - gasIn(units, l1 * BigInt(1 + routes.length))!), price_impact_and_fee_percent: impact, route: routes.join(", ") || "nothing to sell" };
  }

  // Prices as a person reads them: dollars per coin where there are dollars.
  const flip = same(coins[0].address, chain.usd.address) || (same(coins[0].address, chain.native.address) && !same(coins[1].address, chain.usd.address));
  const at = (sqrt: bigint) => {
    const x = (Number((sqrt * sqrt * 10n ** 24n) / Q192) / 1e24) * 10 ** (coins[0].decimals - coins[1].decimals) || Number(sqrt) ** 2 / 2 ** 192 * 10 ** (coins[0].decimals - coins[1].decimals);
    return Number((flip ? 1 / x : x).toPrecision(8));
  };
  const edges = [at(sqrtAtTick(f.lower)), at(sqrtAtTick(f.upper))].sort((a, b) => a - b) as [number, number], here = at(now.sqrt), far = [edges[0] < here / 1e6, edges[1] > here * 1e6];

  // How sure this is.
  const doubts = [...f.doubts];
  if (f.simulationOk === false) doubts.push({ level: "LOW", why: "my fee sum and the contract's own simulation differ by more than 0.1%" });
  if (!main) doubts.push({ level: "LOW", why: "the comparison with holding is missing" });
  if (!day) doubts.push({ level: "MEDIUM", why: "the last 24 hours are missing" });
  if (unit !== "USD") doubts.push({ level: "MEDIUM", why: "there is no dollar price deep enough to trust" });
  if (impact > 5) doubts.push({ level: "LOW", why: `selling moves the price: ${impact}% less than the pool price says` });
  const share = inRange && now.depth > 0n ? Number((f.liquidity * 10_000n) / now.depth) / 100 : 0;
  if (share > 20) doubts.push({ level: "MEDIUM", why: `the position is ${share}% of the active liquidity, so the sale quote still leans on its own coins` });
  const level = doubts.some((d) => d.level === "LOW") ? "LOW" : doubts.length ? "MEDIUM" : "HIGH";
  const why = doubts.length ? doubts.map((d) => d.why).join("; ") : `entry, fees and exit all read from the chain, ${f.simulation}`;

  const cmp = (c: ReturnType<typeof compare>): Compare => { const { diff: _, diffMax: __, hold: ___, ...rest } = c; return rest; };
  const main0 = f.main;
  return {
    verdict, headline, rule, unit,
    position: {
      chain: chain.name, exchange: venue.name, id: req.kind === "id" ? String(req.id) : null, pool: f.pool, pair: `${coins[0].symbol}/${coins[1].symbol}`, fee_percent: f.fee / 10_000,
      coins: coins.map((c, i) => ({ symbol: c.symbol, address: c.address, amount: decimal(principal[i]!, c.decimals), fees_uncollected: decimal(f.feesNow[i]!, c.decimals) })),
    },
    from: "unknown" in main0 ? null : { kind: main0.kind, time: `${iso(main0.time)} UTC`, block: main0.block },
    against_holding: main ? cmp(main) : { unknown: (main0 as { unknown: string }).unknown },
    range: {
      in_range: inRange, price: here, lower: far[0] ? null : edges[0], upper: far[1] ? null : edges[1], to_lower_percent: far[0] ? null : Number(((edges[0] / here - 1) * 100).toFixed(2)), to_upper_percent: far[1] ? null : Number(((edges[1] / here - 1) * 100).toFixed(2)),
      price_unit: flip ? `${coins[0].symbol} per ${coins[1].symbol}` : `${coins[1].symbol} per ${coins[0].symbol}`, ticks: [f.lower, f.upper],
    },
    exit: { asked_for: req.exitToUsd ? "USDC" : "both coins", coins_value: num(coinsValue), of_which_fees: num(worth(f.feesNow)), rewards_sold: 0, gas: gas === undefined ? null : num(gas), gas_how: f.gas.how, net: num(coinsValue - (gas ?? 0n)), to_usdc: toUsdc },
    last_24h: day && !("unknown" in f.day)
      ? { hours: Number((f.day.seconds / 3600).toFixed(1)), fees: day.fees, ...(day.fees_max === undefined ? {} : { fees_max: day.fees_max }), price_loss: day.price_loss, rewards: 0, net: day.value, percent: day.percent }
      : { unknown: (f.day as { unknown: string }).unknown },
    proof: {
      chain_id: chain.id, entry_block: !("unknown" in main0) && main0.kind === "entry" ? main0.block : null, since_block: !("unknown" in main0) && main0.kind === "since" ? main0.block : null,
      block: now.block, time: `${iso(f.nowTime)} UTC`, rpc: [...rpc.used], contracts: f.contracts, checked_by_simulation: f.simulation,
    },
    confidence: { level, why },
    not_known: [...f.notKnown, "Coins taken out earlier count as still held. Gas already spent and taxes are not in it. The past says nothing about tomorrow's price."],
    next_request: f.next(`${req.stop === undefined ? "" : ` stop ${req.stop}%`}${req.exitToUsd ? " exit to USDC" : ""}${req.json ? " json" : ""}`),
    note: "A calculation from chain data, not financial advice.",
  };
}

async function byId(req: ById, chain: Chain, rpc: Rpc, block: number): Promise<Answer> {
  const venue = chain.venues.find((v) => v.id === req.venue)!;
  const [p, owner, nowTime] = await Promise.all([
    rpc.read(block, [{ to: venue.manager, abi: MANAGER, fn: "positions", args: [req.id] }, { to: venue.manager, abi: MANAGER, fn: "ownerOf", args: [req.id] }]).then((r) => r),
    undefined, rpc.time(block),
  ]).then(([r, , t]) => [r[0], r[1] as Hex | undefined, t] as const);
  if (!p || !owner) throw new BadRequest(`${venue.name} on ${chain.title} has no position #${req.id}. It was never made, or it was burned.`);
  const [token0, token1, fee, lower, upper, liquidity] = [p[2], p[3], p[4], p[5], p[6], p[7]] as [Hex, Hex, number, number, number, bigint];
  const history = new History(rpc, venue.manager, req.id);
  const first = await rpc.read(block, [{ to: venue.factory, abi: FACTORY, fn: "getPool", args: [token0, token1, fee] }, ...COINS(chain, token0), ...COINS(chain, token1)]);
  const pool = first[0] as Hex, coins: [Coin, Coin] = [coinFrom(chain, token0, first[1], first[2]), coinFrom(chain, token1, first[3], first[4])];
  const states = (b: number) => rpc.read(b, [...poolReads(pool, lower, upper), { to: venue.manager, abi: MANAGER, fn: "positions", args: [req.id] }]).then((r) => stateFrom(b, r));
  const reason = (e: unknown) => {
    if (e instanceof NoArchive) return "no free node has the old chain state for it";
    if (e instanceof TooMany) return `I could not follow the position back to its entry (${e.message}). Add "since" with a recent time`;
    if (e instanceof Gap) return e.message;
    throw e;
  };
  const head = { number: block, time: nowTime };
  /** All flows in (from, to], checked against the liquidity on both sides. */
  const flowsIn = async (from: number, to: number) => {
    const blocks = await history.changes(from, to);
    return blocks.length ? history.flows(blocks) : [];
  };
  const [now, blockDay, blockSince, simulated, units] = await Promise.all([
    states(block), rpc.blockAt(nowTime - DAY, head), req.since === undefined ? undefined : rpc.blockAt(req.since, head),
    simulate(rpc, venue, req.id, owner, liquidity, block, nowTime), exitGas(rpc, venue, req.id, owner, liquidity, nowTime),
  ]);
  const feesNow = uncollected(now, lower, upper), principalNow = amountsFor(liquidity, now.sqrt, lower, upper);

  /** The comparison since the end of a block, or since the beginning when there was nothing yet. */
  const since = async (from: number, flows: Promise<Flow[]>): Promise<{ window: Window; block: number; begun: boolean }> => {
    const [start, all] = await Promise.all([from > 0 ? states(from).catch((e) => { if (e instanceof BadRequest) return undefined; throw e; }) : undefined, flows]);
    const list = all.filter((f) => f.block > from), had = start?.stored;
    const startLiquidity = had?.liquidity ?? 0n;
    if (list.reduce((s, f) => s + (f.kind === "in" ? f.liquidity : f.kind === "out" ? -f.liquidity : 0n), startLiquidity) !== liquidity) throw new Gap("the logs I found do not add up to the liquidity of now");
    const window = windowOf(had ? amountsFor(had.liquidity, start!.sqrt, lower, upper) : [0n, 0n], had ? uncollected(start!, lower, upper) : [0n, 0n], list, principalNow, feesNow);
    return { window, block: had ? from : (list[0]?.block ?? from), begun: !had };
  };
  // Two searches side by side: the last day, and everything before it back to the entry or to the buyer's time.
  const early = blockSince ?? 0, cut = Math.max(early, blockDay);
  const recent = flowsIn(cut, block), older = early < cut || blockDay < cut ? flowsIn(Math.min(early, blockDay), cut) : Promise.resolve([]);
  const all = Promise.all([older, recent]).then((x) => x.flat());
  const dayFlows = blockDay >= cut ? recent : all;
  for (const x of [recent, older, all]) x.catch(() => {});
  const [mainSide, daySide] = await Promise.allSettled([since(early, all), since(blockDay, dayFlows)]);
  const timeOfBlock = (b: number) => rpc.time(b);
  let main: Facts["main"], day: Facts["day"];
  if (mainSide.status === "rejected") main = { unknown: reason(mainSide.reason) };
  else {
    const m = mainSide.value;
    main = { window: m.window, kind: m.begun ? "entry" : "since", block: m.block, time: m.begun ? await timeOfBlock(m.block) : req.since! };
  }
  if (daySide.status === "rejected") day = { unknown: reason(daySide.reason) };
  else day = { window: daySide.value.window, seconds: daySide.value.begun ? nowTime - (await timeOfBlock(daySide.value.block)) : DAY };

  let simulation = "the node could not simulate the exit", simulationOk: boolean | null = null;
  if (simulated) {
    const mine = add(principalNow, feesNow), off = [0, 1].map((i) => { const d = Number(mine[i]! - simulated[i]!); return d === 0 ? 0 : Math.abs(d) / Math.max(1, Number(simulated[i]!)); });
    simulationOk = [0, 1].every((i) => off[i]! < 0.001 || Math.abs(Number(mine[i]! - simulated[i]!)) <= 3);
    simulation = simulationOk ? "the contract's own exit, simulated at this block, pays the same" : "the contract's own simulated exit pays something else";
  }
  const v = venue.id, notKnown: string[] = [];
  return finish({
    req, chain, venue, rpc, coins, pool, fee, lower, upper, liquidity, now, nowTime, feesNow, main, day,
    gas: units ? { units, how: "estimated for this position" } : { units: TYPICAL_GAS, how: "typical, the node could not estimate it" },
    simulation, simulationOk, doubts: simulated ? [] : [{ level: "MEDIUM", why: simulation }], notKnown,
    contracts: { position_manager: venue.manager, factory: venue.factory, pool, quoter: venue.quoter },
    next: (tail) => `${chain.name} ${v} #${req.id} since ${iso(nowTime)}${tail}`,
  });
}
const MAX128 = (1n << 128n) - 1n;
const exitCalls = (id: bigint, owner: Hex, liquidity: bigint, time: number): Hex => {
  const calls: Hex[] = [];
  if (liquidity > 0n) calls.push(encodeFunctionData({ abi: MANAGER, functionName: "decreaseLiquidity", args: [{ tokenId: id, liquidity, amount0Min: 0n, amount1Min: 0n, deadline: BigInt(time + DAY) }] }));
  calls.push(encodeFunctionData({ abi: MANAGER, functionName: "collect", args: [{ tokenId: id, recipient: owner, amount0Max: MAX128, amount1Max: MAX128 }] }));
  return encodeFunctionData({ abi: MANAGER, functionName: "multicall", args: [calls] });
};
/** Asks the contract itself what a full exit would pay. Nothing is sent. */
async function simulate(rpc: Rpc, venue: Venue, id: bigint, owner: Hex, liquidity: bigint, block: number, time: number): Promise<Pair | undefined> {
  const got = (await rpc.many([{ method: "eth_call", params: [{ from: owner, to: venue.manager, data: exitCalls(id, owner, liquidity, time) }, hex(block)] }]))[0]!;
  if ("revert" in got) return undefined;
  const parts = decodeFunctionResult({ abi: MANAGER, functionName: "multicall", data: got.ok });
  return [...decodeFunctionResult({ abi: MANAGER, functionName: "collect", data: parts.at(-1)! })] as Pair;
}
async function exitGas(rpc: Rpc, venue: Venue, id: bigint, owner: Hex, liquidity: bigint, time: number): Promise<bigint | undefined> {
  const got = (await rpc.many([{ method: "eth_estimateGas", params: [{ from: owner, to: venue.manager, data: exitCalls(id, owner, liquidity, time) }] }]))[0]!;
  return "revert" in got ? undefined : BigInt(got.ok);
}

async function byPool(req: ByPool, chain: Chain, rpc: Rpc, block: number): Promise<Answer> {
  const pool = req.pool;
  const [r, nowTime] = await Promise.all([rpc.read(block, ["factory", "token0", "token1", "fee", "tickSpacing"].map((fn) => ({ to: pool, abi: POOL, fn }))), rpc.time(block)]);
  const [factory, token0, token1, fee, spacing] = r as [Hex, Hex, Hex, number, number];
  if (r.some((x) => x === undefined)) throw new BadRequest(`${pool} is not a pool I can read on ${chain.title}.`);
  const venue = chain.venues.find((v) => same(v.factory, factory));
  if (!venue) throw new Unsupported(`This pool belongs to the factory ${factory}. Supported now: Uniswap v3 on Base.`);
  const meta = await rpc.read(block, [{ to: venue.factory, abi: FACTORY, fn: "getPool", args: [token0, token1, fee] }, ...COINS(chain, token0), ...COINS(chain, token1)]);
  if (!meta[0] || !same(meta[0], pool)) throw new BadRequest(`${venue.name} does not know the pool ${pool}. It only says that it is one.`);
  const coins: [Coin, Coin] = [coinFrom(chain, token0, meta[1], meta[2]), coinFrom(chain, token1, meta[3], meta[4])];
  const usdAt = coins.findIndex((c) => same(c.address, chain.usd.address)), ethAt = coins.findIndex((c) => same(c.address, chain.native.address));
  const flip = usdAt === 0 || (ethAt === 0 && usdAt < 0);

  // The range, on ticks this pool can use.
  let lower: number, upper: number;
  if ("ticks" in req.range) {
    [lower, upper] = req.range.ticks;
    if (lower % spacing || upper % spacing) throw new BadRequest(`Ticks of this pool are multiples of ${spacing}.`);
  } else {
    const tickOf = (price: string) => {
      const [w, f = ""] = price.split(".") as [string, string?], p = BigInt(w + f), ten = 10n ** BigInt(f.length);
      const [d0, d1] = [10n ** BigInt(coins[0].decimals), 10n ** BigInt(coins[1].decimals)];
      const [n, d] = flip ? [ten * d1, p * d0] : [p * d1, ten * d0]; // token1 per token0 in smallest units
      const sqrt = isqrt((n * Q192) / d), tick = sqrt < 4295128739n ? MIN_TICK : tickAtSqrt(sqrt);
      return Math.round(tick / spacing) * spacing;
    };
    const t = req.range.prices.map(tickOf) as [number, number];
    lower = Math.min(...t); upper = Math.max(...t);
    if (lower === upper) throw new BadRequest(`The range is narrower than one step of this pool (${spacing} ticks).`);
  }
  if (lower < MIN_TICK || upper > MAX_TICK) throw new BadRequest("The range is wider than the pool allows.");

  const amounts: Pair = [0n, 0n];
  const seen = new Set<number>();
  for (const a of req.amounts) {
    const is = (c: Coin) => c.symbol.toLowerCase() === a.symbol.toLowerCase() || (same(c.address, chain.native.address) && a.symbol.toUpperCase() === chain.nativeSymbol);
    const i = coins.findIndex(is);
    if (i < 0) throw new BadRequest(`This pool holds ${coins[0].symbol} and ${coins[1].symbol}, not ${a.symbol}.`);
    if (seen.has(i)) throw new BadRequest(`${a.symbol} is there twice.`);
    seen.add(i);
    amounts[i] = rawOf(a.text, coins[i]!);
  }
  if (amounts[0] + amounts[1] === 0n) throw new BadRequest("Both entry amounts are 0.");

  const head = { number: block, time: nowTime };
  const states = (b: number) => rpc.read(b, poolReads(pool, lower, upper)).then((x) => stateFrom(b, x));
  const [now, entryBlock, blockDay] = await Promise.all([states(block), rpc.blockAt(req.since, head), rpc.blockAt(nowTime - DAY, head)]);
  const doubts: Facts["doubts"] = [], notKnown: string[] = [];
  let start: State | undefined, lost = "";
  try { start = await states(entryBlock); } catch (e) { if (!(e instanceof NoArchive)) throw e; lost = "no free node has the chain state of the entry time"; }

  const base = { req, chain, venue, rpc, coins, pool, fee, lower, upper, now, nowTime, doubts, notKnown, gas: { units: TYPICAL_GAS, how: "typical for this exchange" },
    simulation: "there is no token ID to simulate with", simulationOk: null, contracts: { factory: venue.factory, pool, quoter: venue.quoter } };
  if (!start) {
    // Without the entry price nobody can say how much liquidity the coins made.
    throw new NoArchive(lost);
  }
  const liquidity = liquidityFor(amounts[0], amounts[1], start.sqrt, lower, upper);
  const used = amountsFor(liquidity, start.sqrt, lower, upper);
  const priceThen = (Number(start.sqrt) ** 2 / 2 ** 192) * 10 ** (coins[0].decimals - coins[1].decimals), shown = Number((flip ? 1 / priceThen : priceThen).toPrecision(6));
  const unusable = [0, 1].find((i) => amounts[i]! > 0n && used[i] === 0n);
  if (liquidity === 0n || unusable !== undefined) {
    const only = start.sqrt <= sqrtAtTick(lower) ? coins[0].symbol : start.sqrt >= sqrtAtTick(upper) ? coins[1].symbol : `both ${coins[0].symbol} and ${coins[1].symbol}`;
    throw new BadRequest(`These amounts do not fit. The price was ${shown} at ${iso(req.since)} UTC, and with this range a position then took ${only.startsWith("both") ? only : `only ${only}`}. Check the range, the amounts and the time (UTC).`);
  }
  const left = minus(amounts, used), leftIn1 = at0in1(left[0], start.sqrt) + left[1], allIn1 = at0in1(amounts[0], start.sqrt) + amounts[1];
  if (leftIn1 * 100n > allIn1 * 2n) doubts.push({ level: "MEDIUM", why: `at that time's price only ${used.map((u, i) => `${Number(Number(decimal(u, coins[i]!.decimals)).toPrecision(5))} ${coins[i]!.symbol}`).join(" and ")} fit, the rest is left out` });

  // Fees: exact when both boundary ticks were in use the whole time, as they are when the position is real.
  const real = [start, now].every((s) => s.lower.on && s.upper.on && s.lower.gross >= liquidity && s.upper.gross >= liquidity);
  let bounds: ((a: State, b: State) => Promise<[Pair, Pair]>);
  if (real) {
    bounds = async (a, b) => { const x = insideOf(a, lower, upper), y = insideOf(b, lower, upper), f: Pair = [feesFrom(liquidity, y[0], x[0]), feesFrom(liquidity, y[1], x[1])]; return [f, f]; };
    doubts.push({ level: "MEDIUM", why: "entry amounts and time are yours, not read from a token" });
  } else {
    bounds = (a, b) => feeBounds(rpc, pool, spacing, lower, upper, liquidity, a, b);
    doubts.push({ level: "LOW", why: "no position with these exact edges is in the pool, so fees are given as a lower and an upper bound from the nearest used ticks" });
  }
  const principalNow = amountsFor(liquidity, now.sqrt, lower, upper);
  const windowFrom = async (a: State) => {
    const [lo, hi] = await bounds(a, now);
    const window = windowOf(amountsFor(liquidity, a.sqrt, lower, upper), [0n, 0n], [], principalNow, lo);
    return { window, lo, hi, ...(real ? {} : { feesMax: hi }) };
  };
  const whole = await windowFrom(start);
  let day: Facts["day"];
  if (blockDay <= start.block) day = { window: whole.window, ...(whole.feesMax ? { feesMax: whole.feesMax } : {}), seconds: nowTime - req.since };
  else {
    try { const d = await windowFrom(await states(blockDay)); day = { window: d.window, ...(d.feesMax ? { feesMax: d.feesMax } : {}), seconds: DAY }; }
    catch (e) { if (!(e instanceof NoArchive)) throw e; day = { unknown: "no free node has the old chain state for it" }; }
  }
  notKnown.push("Fees are counted as if never collected. Deposits or withdrawals after the entry are not seen without a token ID.");
  return finish({
    ...base, liquidity, feesNow: whole.lo, main: { window: whole.window, ...(whole.feesMax ? { feesMax: whole.feesMax } : {}), kind: "entry", time: req.since, block: start.block }, day,
    next: (tail) => `${chain.name} pool ${pool} ticks ${lower} ${upper} in ${principalNow.map((a, i) => (a > 0n ? `${decimal(a, coins[i]!.decimals)} ${coins[i]!.symbol}` : "")).filter(Boolean).join(" + ")} since ${iso(nowTime)}${tail}`,
  });
}

/** Fees of a range whose edges no position uses: at least those of the widest used range inside it, at most those of the narrowest used range around it.
 *  `hide` leaves out the edges themselves, to test this on positions whose exact fees are known. */
export async function feeBounds(rpc: Rpc, pool: Hex, spacing: number, lower: number, upper: number, liquidity: bigint, a: State, b: State, hide = false): Promise<[Pair, Pair]> {
  const near = await neighbours(rpc, pool, spacing, lower, upper, a.block, b.block, hide);
  const all: Pair = [(sub256(b.global[0], a.global[0]) * liquidity) / Q128, (sub256(b.global[1], a.global[1]) * liquidity) / Q128];
  const within = async (pair: [number, number] | undefined): Promise<Pair | undefined> => {
    if (!pair) return undefined;
    const [x, y] = await Promise.all([a.block, b.block].map((n) => rpc.read(n, poolReads(pool, ...pair)).then((q) => insideOf(stateFrom(n, q), ...pair))));
    const f: Pair = [feesFrom(liquidity, y![0], x![0]), feesFrom(liquidity, y![1], x![1])];
    return f[0] <= all[0] && f[1] <= all[1] ? f : undefined; // more than the whole pool earned: an edge was emptied in between
  };
  const [lo, hi] = await Promise.all([within(near.inner), within(near.outer)]);
  const most = hi ?? all, least = lo && lo[0] <= most[0] && lo[1] <= most[1] ? lo : ([0n, 0n] as Pair);
  return [least, most];
}
export const stateAt = (rpc: Rpc, pool: Hex, lower: number, upper: number, block: number) => rpc.read(block, poolReads(pool, lower, upper)).then((r) => stateFrom(block, r));

/** The nearest used ticks around and inside a range, used both then and now. */
async function neighbours(rpc: Rpc, pool: Hex, spacing: number, lower: number, upper: number, a: number, b: number, hide: boolean): Promise<{ inner?: [number, number]; outer?: [number, number] }> {
  const word = (t: number) => Math.floor(Math.floor(t / spacing) / 256), first = word(lower) - 3, last = word(upper) + 3;
  const lowest = word(MIN_TICK), highest = word(MAX_TICK), from = Math.max(first, lowest), to = Math.min(last, highest, from + 120);
  const words = Array.from({ length: to - from + 1 }, (_, i) => from + i), reads = words.map((w) => ({ to: pool, abi: POOL, fn: "tickBitmap", args: [w] }));
  const middle = [1, 2, 3].map((k) => a + Math.floor(((b - a) * k) / 4)).filter((m) => m > a && m < b);
  const maps = await Promise.all([a, ...middle, b].map((n) => rpc.read(n, reads)));
  const used: number[] = [];
  words.forEach((w, i) => {
    let bits = maps.reduce((x, m) => x & ((m[i] as bigint | undefined) ?? 0n), (1n << 256n) - 1n);
    for (let k = 0; bits; k++, bits >>= 1n) if (bits & 1n) { const t = (w * 256 + k) * spacing; if (!hide || (t !== lower && t !== upper)) used.push(t); }
  });
  const outer = [used.filter((t) => t <= lower).at(-1), used.find((t) => t >= upper)], inner = [used.find((t) => t >= lower), used.filter((t) => t <= upper).at(-1)];
  return {
    ...(outer[0] !== undefined && outer[1] !== undefined ? { outer: outer as [number, number] } : {}),
    ...(inner[0] !== undefined && inner[1] !== undefined && inner[0] < inner[1] ? { inner: inner as [number, number] } : {}),
  };
}
