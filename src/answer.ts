// Turns a request into an answer. All sums are BigInt, numbers become decimal only at the very end.
import { decodeFunctionResult, encodeFunctionData } from "viem";
import type { Hex } from "viem";
import { COIN, factoryAbi, L1FEE, MANAGER, poolAbi } from "./abi.ts";
import { CHAINS, SUPPORTED } from "./chains.ts";
import type { Chain, Coin, Venue } from "./chains.ts";
import { farmer, harvestAt, harvested } from "./farm.ts";
import { Gap, History, TooMany } from "./history.ts";
import type { Flow, Mark } from "./history.ts";
import { E12, Market, same } from "./market.ts";
import type { Ratio, Sale } from "./market.ts";
import { amountsFor, at0in1, feesFrom, isqrt, liquidityFor, MAX_TICK, MIN_TICK, Q128, Q192, sqrtAtTick, sub256, tickAtSqrt } from "./math.ts";
import { BadRequest, Unsupported } from "./parse.ts";
import type { ById, ByPool, Request } from "./parse.ts";
import { hex, NoArchive, Rpc, RpcDown } from "./rpc.ts";
import type { Read } from "./rpc.ts";
import { earnedSays, rewardBetween, rewardNow, simulateUnstake, stakerOf, stranded } from "./stake.ts";
import { gaugeOf, insideOf, stateAt, stateOf, statesAt, uncollected } from "./state.ts";
import type { Pair, Place, State, Triple } from "./state.ts";

const DAY = 86_400, DEFAULT_STOP = 2;
/** Withdraw and collect in one transaction, measured on real positions, see VERIFICATION.md. Only used when there is no token to simulate with. */
export const TYPICAL_GAS = 230_000n, UNSTAKE_GAS = 250_000n;
const TX_BYTES = 600n;
const add = (a: Pair, b: Pair): Pair => [a[0] + b[0], a[1] + b[1]], minus = (a: Pair, b: Pair): Pair => [a[0] - b[0], a[1] - b[1]];

export interface Money { value: number | null; [coin: string]: unknown }
export interface Compare { value: number; percent: number | null; price_loss: number; fees: number; fees_max?: number; rewards: number; holding: number; position: number; taken_out_earlier: number }
export interface Answer {
  verdict: "STAY" | "LEAVE" | "NOT ENOUGH DATA";
  headline: string; rule: string; unit: string;
  position: { chain: string; exchange: string; id: string | null; pool: string; pair: string; fee_percent: number; coins: { symbol: string; address: string; amount: string; fees_uncollected: string }[]; staked_in: string | null; reward: { symbol: string; address: string; uncollected: string } | null };
  from: { kind: "entry" | "since"; time: string; block: number } | null;
  against_holding: Compare | { unknown: string };
  range: { in_range: boolean; price: number; /** null: so far away that it is no limit. */ lower: number | null; upper: number | null; to_lower_percent: number | null; to_upper_percent: number | null; price_unit: string; ticks: [number, number] };
  exit: { asked_for: "both coins" | "USDC"; coins_value: number; of_which_fees: number; rewards_sold: number | null; rewards_route: string; gas: number | null; gas_how: string; net: number; to_usdc: { net: number; price_impact_and_fee_percent: number; route: string } | { unknown: string } };
  last_24h: { hours: number; fees: number; fees_max?: number; price_loss: number; rewards: number; net: number; percent: number | null } | { unknown: string };
  proof: { chain_id: number; entry_block: number | null; since_block: number | null; block: number; time: string; rpc: string[]; contracts: Record<string, string>; checked_by_simulation: string };
  confidence: { level: "HIGH" | "MEDIUM" | "LOW"; why: string };
  not_known: string[];
  next_request: string;
  note: string;
}
const iso = (t: number) => new Date(t * 1000).toISOString().slice(0, 19).replace("T", " ");
const clean = (s: unknown) => (typeof s === "string" ? s.replace(/[^A-Za-z0-9._$-]/g, "").slice(0, 12) : "");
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

/** `budget`: milliseconds for the network. Only the checks in scripts/ use more than the shop does. */
export async function answer(req: Request, budget?: number): Promise<Answer> {
  const chain = CHAINS[req.chain], rpc = new Rpc(chain, budget);
  const latest = Number(await rpc.one("eth_blockNumber", []));
  const now = latest - 5; // a few blocks back, so that every node has it
  return req.kind === "id" ? byId(req, chain, rpc, now) : byPool(req, chain, rpc, now);
}

/** True when the price reads better the other way round: dollars per coin, or gas coin per coin. */
const flipped = (chain: Chain, [a, b]: [Coin, Coin]) => {
  const dollar = (c: Coin) => chain.dollars.some((d) => same(d.address, c.address));
  return !dollar(b) && (dollar(a) || same(a.address, chain.native.address));
};
const COINS = (chain: Chain, coin: Hex): Read[] => [{ to: coin, abi: COIN, fn: "symbol" }, { to: coin, abi: COIN, fn: "decimals" }];
function coinFrom(chain: Chain, address: Hex, symbol: unknown, decimals: unknown): Coin {
  for (const known of [...chain.dollars, chain.native]) if (same(known.address, address)) return known;
  if (typeof decimals !== "number") throw new Unsupported(`The coin ${address} does not say how many decimals it has.`);
  return { address, symbol: clean(symbol) || address.slice(0, 10), decimals };
}
/** Both coins of a pool. A name that is not in plain letters, or is there twice, becomes the start of the address, which can be typed too. */
function coinsFrom(chain: Chain, a: Hex, b: Hex, [as, ad, bs, bd]: unknown[]): [Coin, Coin] {
  const two: [Coin, Coin] = [coinFrom(chain, a, as, ad), coinFrom(chain, b, bs, bd)];
  if (two[0].symbol.toLowerCase() !== two[1].symbol.toLowerCase()) return two;
  return [{ ...two[0], symbol: a.slice(0, 10) }, { ...two[1], symbol: b.slice(0, 10) }];
}
/** Does the buyer's word mean this coin? */
export const means = (chain: Chain, c: Coin, word: string): boolean => {
  const w = word.toLowerCase();
  return c.symbol.toLowerCase() === w || (same(c.address, chain.native.address) && w === chain.nativeSymbol.toLowerCase()) || (/^0x[0-9a-f]{8,40}$/.test(w) && c.address.toLowerCase().startsWith(w));
};
interface Window { /** Everything collected in the time, withdrawn coins and fees. */ taken: Pair; principal: Pair; out: Pair; put: Pair; start: Pair; fees: Pair; /** Everything the gauge paid or owes for the time, in the reward coin. */ reward: bigint }
/** Against holding: what is in the position now and all that ever came out, minus all that ever went in. Both sides at the price of now. */
function windowOf(startPrincipal: Pair, startFees: Pair, flows: Flow[], nowPrincipal: Pair, nowFees: Pair, reward = 0n): Window {
  let put: Pair = [0n, 0n], out: Pair = [0n, 0n], collected: Pair = [0n, 0n];
  for (const f of flows) {
    const a: Pair = [f.amount0, f.amount1];
    if (f.kind === "in") put = add(put, a);
    else if (f.kind === "out") out = add(out, a);
    else collected = add(collected, a);
  }
  return { taken: collected, principal: nowPrincipal, start: startPrincipal, put, out, fees: minus(minus(add(nowFees, collected), out), startFees), reward };
}

interface Facts {
  req: Request; chain: Chain; venue: Venue; rpc: Rpc; /** Set while it is staked. */ gauge?: Hex; rewardNow: bigint; coins: [Coin, Coin]; pool: Hex; fee: number; lower: number; upper: number; liquidity: bigint;
  now: State; nowTime: number; feesNow: Pair; feesNowMax?: Pair;
  main: { window: Window; feesMax?: Pair; kind: "entry" | "since"; time: number; block: number } | { unknown: string };
  day: { window: Window; feesMax?: Pair; seconds: number } | { unknown: string };
  gas: { units: bigint; how: string }; simulation: string; simulationOk: boolean | null;
  doubts: { level: "MEDIUM" | "LOW"; why: string }[]; notKnown: string[]; next: (stop: string) => string; contracts: Record<string, string>;
}

async function finish(f: Facts): Promise<Answer> {
  const { req, chain, venue, rpc, coins, now } = f;
  const principal = amountsFor(f.liquidity, now.sqrt, f.lower, f.upper), held = add(principal, f.feesNow);
  const market = new Market(chain, rpc, now.block), rewards = [f.rewardNow, "unknown" in f.main ? 0n : f.main.window.reward, "unknown" in f.day ? 0n : f.day.window.reward];
  const [price, nativeRate, gasPrice, l1, sales, paid] = await Promise.all([
    market.prices(coins, now.sqrt), market.native(),
    rpc.one("eth_gasPrice", []).then(BigInt),
    chain.l1Fee ? rpc.read(now.block, [{ to: chain.l1Fee, abi: L1FEE, fn: "getL1FeeUpperBound", args: [TX_BYTES] }]).then((r) => (r[0] as bigint | undefined) ?? 0n) : 0n,
    Promise.all(coins.map((c, i) => (same(c.address, chain.usd.address) || held[i] === 0n ? undefined : market.sell(c, held[i]!)))),
    // Rewards are worth what selling exactly that amount brings, not the price on the screen.
    Promise.all(rewards.map((x) => (x > 0n && venue.reward ? market.sell(venue.reward, x) : undefined))),
  ] as const);
  const { rate, unit } = price;
  const worth = (p: Pair) => (p[0] * rate[0].n) / rate[0].d + (p[1] * rate[1].n) / rate[1].d;
  const usdOf = (s: Sale | undefined) => ((s?.out ?? 0n) * E12) / 10n ** BigInt(chain.usd.decimals);
  /** undefined: there are rewards, and nobody quotes a price for them. */
  const [rewardNowUsd, rewardMain, rewardDay] = rewards.map((x, i) => (x <= 0n ? 0n : unit === "USD" && paid[i] ? usdOf(paid[i]) : undefined));
  const noQuote = `there is no quote for selling the ${venue.reward?.symbol} rewards`;
  const mainFact: Facts["main"] = rewardMain === undefined ? { unknown: noQuote } : f.main, dayFact: Facts["day"] = rewardDay === undefined ? { unknown: noQuote } : f.day;
  const gasIn = (units: bigint, l1Part = l1) => (nativeRate && unit === "USD" ? ((units * gasPrice + l1Part) * nativeRate.n) / nativeRate.d : undefined);

  const compare = (w: Window, reward: bigint, feesMax?: Pair): Compare & { diff: bigint; diffMax: bigint; hold: bigint } => {
    const hold = worth(add(w.start, w.put)), loss = worth(minus(add(w.principal, w.out), add(w.start, w.put))), fees = worth(w.fees), max = feesMax ? worth(feesMax) : fees;
    const diff = loss + fees + reward, share = w.reward > 0n && w.reward > f.rewardNow ? (reward * (w.reward - f.rewardNow)) / w.reward : 0n;
    return { value: num(diff), percent: pct(diff, hold), price_loss: num(loss), fees: num(fees), ...(feesMax ? { fees_max: num(max) } : {}), rewards: num(reward), holding: num(hold), position: num(hold + diff), taken_out_earlier: num(worth(w.taken) + share), diff, diffMax: loss + max + reward, hold };
  };
  const inRange = now.tick >= f.lower && now.tick < f.upper;
  const main = "unknown" in mainFact ? undefined : compare(mainFact.window, rewardMain!, mainFact.feesMax), day = "unknown" in dayFact ? undefined : compare(dayFact.window, rewardDay!, dayFact.feesMax);
  // Staked where nothing is paid any more: no swap fees and no rewards, in range or not.
  const dry = f.gauge !== undefined && venue.kind === "slipstream" && (now.paying === false || (now.paying === undefined && inRange && !("unknown" in f.day) && f.day.window.reward === 0n)), idle = !inRange || dry;

  // The verdict.
  const stop = req.stop ?? DEFAULT_STOP, kind = "unknown" in mainFact ? "entry" : mainFact.kind, from = kind === "since" ? "since your last look" : "since entry";
  const rule = req.stop === undefined
    ? `LEAVE if more than ${stop}% behind holding ${from}, or if ${venue.kind === "slipstream" ? "it earns nothing now (out of range, or staked without rewards)" : "out of range"} and not ahead of holding in the last 24 hours. Else STAY. (default, "stop N%" sets your own)`
    : `LEAVE if more than ${stop}% behind holding ${from}. Else STAY. (your stop)`;
  const limit = (h: bigint) => (-h * BigInt(Math.round(stop * 10_000))) / 1_000_000n;
  const leaves = (diff: bigint, dayDiff: bigint | undefined): boolean | undefined => {
    if (!main) return undefined;
    if (diff < limit(main.hold)) return true;
    if (req.stop !== undefined || !idle) return false;
    return dayDiff === undefined ? undefined : dayDiff <= 0n;
  };
  const low = main && leaves(main.diff, day?.diff), high = main && leaves(main.diffMax, day?.diffMax);
  let verdict: Answer["verdict"] = low === undefined || low !== high ? "NOT ENOUGH DATA" : low ? "LEAVE" : "STAY";
  const side = (d: bigint) => (d < 0n ? "behind" : "ahead of");
  const money = (x: number) => (unit === "USD" ? `$${Math.abs(x)}` : `${Math.abs(x)} ${unit}`);
  let headline: string;
  if (f.liquidity === 0n) { verdict = "NOT ENOUGH DATA"; headline = "this position is already closed, there is nothing left to decide"; }
  else if (!main) headline = `against holding is unknown: ${(mainFact as { unknown: string }).unknown}`;
  else if (verdict === "NOT ENOUGH DATA") headline = low !== high ? "the fees are only known between two bounds, and the rule gives different answers at the two" : `the last 24 hours are unknown: ${(dayFact as { unknown: string }).unknown}`;
  else {
    headline = main.value === 0 || main.percent === 0 ? `level with holding ${from}` : `${main.percent === null ? "" : `${Math.abs(main.percent)}% `}${side(main.diff)} holding (${money(main.value)}) ${from}`;
    if (low && main.diff >= limit(main.hold)) headline += dry ? ", staked in a gauge that pays nothing any more" : ", out of range and earning nothing over holding";
  }

  // Leaving now.
  const gas = gasIn(f.gas.units + (rewardNowUsd ? paid[0]!.gas : 0n), l1 * BigInt(1 + (rewardNowUsd ? paid[0]!.swaps : 0))), coinsValue = worth(held);
  const quoters = new Set<Venue>(rewardNowUsd ? paid[0]!.quoters : []);
  let toUsdc: Answer["exit"]["to_usdc"], impact = 0;
  if (unit !== "USD" || gas === undefined) toUsdc = { unknown: "no dollar price for this pair" };
  else if (sales.some((s, i) => s === undefined && held[i]! > 0n && !same(coins[i]!.address, chain.usd.address))) toUsdc = { unknown: `no supported exchange has a route to USDC for ${coins.filter((c, i) => sales[i] === undefined && !same(c.address, chain.usd.address)).map((c) => c.symbol).join(" and ")}` };
  else {
    let out = 0n, before = 0n, units = f.gas.units + (rewardNowUsd ? paid[0]!.gas : 0n), swaps = rewardNowUsd ? paid[0]!.swaps : 0;
    const routes: string[] = [];
    coins.forEach((_, i) => {
      const s = sales[i];
      if (!s) { if (same(coins[i]!.address, chain.usd.address)) out += held[i]!; return; }
      out += s.out; units += s.gas; swaps += s.swaps; routes.push(s.route); s.quoters.forEach((q) => quoters.add(q));
      before += worth(i === 0 ? [held[0], 0n] : [0n, held[1]]);
    });
    const outWorth = (out * E12) / 10n ** BigInt(chain.usd.decimals);
    impact = pct(coinsValue - outWorth, before) ?? 0;
    toUsdc = { net: num(outWorth + (rewardNowUsd ?? 0n) - gasIn(units, l1 * BigInt(1 + swaps))!), price_impact_and_fee_percent: impact, route: routes.join(", ") || "nothing to sell" };
  }

  // Prices as a person reads them: dollars per coin where there are dollars.
  const flip = flipped(chain, coins);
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
  if (Math.abs(impact) > 5) doubts.push({ level: "LOW", why: impact > 0 ? `selling moves the price: ${impact}% less than the pool price says` : `the pool price is stale: selling elsewhere brings ${-impact}% more` });
  if (rewardNowUsd === undefined) doubts.push({ level: "LOW", why: noQuote });
  const share = inRange && now.depth > 0n ? Number((f.liquidity * 10_000n) / now.depth) / 100 : 0;
  if (share > 20) doubts.push({ level: "MEDIUM", why: `the position is ${share}% of the active liquidity, so the sale quote still leans on its own coins` });
  const level = doubts.some((d) => d.level === "LOW") ? "LOW" : doubts.length ? "MEDIUM" : "HIGH";
  const why = doubts.length ? doubts.map((d) => d.why).join("; ") : `entry, fees and exit all read from the chain, ${f.simulation}`;

  const cmp = (c: ReturnType<typeof compare>): Compare => { const { diff: _, diffMax: __, hold: ___, ...rest } = c; return rest; };
  const main0 = mainFact;
  return {
    verdict, headline, rule, unit,
    position: {
      chain: chain.name, exchange: venue.name, id: req.kind === "id" ? String(req.id) : null, pool: f.pool, pair: `${coins[0].symbol}/${coins[1].symbol}`, fee_percent: f.fee / 10_000, staked_in: f.gauge ?? null, reward: f.gauge && venue.reward ? { symbol: venue.reward.symbol, address: venue.reward.address, uncollected: decimal(f.rewardNow, venue.reward.decimals) } : null,
      coins: coins.map((c, i) => ({ symbol: c.symbol, address: c.address, amount: decimal(principal[i]!, c.decimals), fees_uncollected: decimal(f.feesNow[i]!, c.decimals) })),
    },
    from: "unknown" in main0 ? null : { kind: main0.kind, time: `${iso(main0.time)} UTC`, block: main0.block },
    against_holding: main ? cmp(main) : { unknown: (main0 as { unknown: string }).unknown },
    range: {
      in_range: inRange, price: here, lower: far[0] ? null : edges[0], upper: far[1] ? null : edges[1], to_lower_percent: far[0] ? null : Number(((edges[0] / here - 1) * 100).toFixed(2)), to_upper_percent: far[1] ? null : Number(((edges[1] / here - 1) * 100).toFixed(2)),
      price_unit: flip ? `${coins[0].symbol} per ${coins[1].symbol}` : `${coins[1].symbol} per ${coins[0].symbol}`, ticks: [f.lower, f.upper],
    },
    exit: { asked_for: req.exitToUsd ? "USDC" : "both coins", coins_value: num(coinsValue), of_which_fees: num(worth(f.feesNow)), rewards_sold: rewardNowUsd === undefined ? null : num(rewardNowUsd), rewards_route: rewardNowUsd ? paid[0]!.route : "nothing to sell", gas: gas === undefined ? null : num(gas), gas_how: f.gas.how, net: num(coinsValue + (rewardNowUsd ?? 0n) - (gas ?? 0n)), to_usdc: toUsdc },
    last_24h: day && !("unknown" in dayFact)
      ? { hours: Number((dayFact.seconds / 3600).toFixed(1)), fees: day.fees, ...(day.fees_max === undefined ? {} : { fees_max: day.fees_max }), price_loss: day.price_loss, rewards: day.rewards, net: day.value, percent: day.percent }
      : { unknown: (dayFact as { unknown: string }).unknown },
    proof: {
      chain_id: chain.id, entry_block: !("unknown" in main0) && main0.kind === "entry" ? main0.block : null, since_block: !("unknown" in main0) && main0.kind === "since" ? main0.block : null,
      block: now.block, time: `${iso(f.nowTime)} UTC`, rpc: [...rpc.used], contracts: { ...f.contracts, ...Object.fromEntries([...quoters].map((v) => [`quoter of ${v.name.replace(/ Slipstream.*/, "")}`, v.quoter])) }, checked_by_simulation: f.simulation,
    },
    confidence: { level, why },
    not_known: [...f.notKnown, "Coins taken out earlier count as still held. Gas already spent and taxes are not in it. The past says nothing about tomorrow's price."],
    next_request: f.next(`${req.stop === undefined ? "" : ` stop ${req.stop}%`}${req.exitToUsd ? " exit to USDC" : ""}${req.json ? " json" : ""}`),
    note: "A calculation from chain data, not financial advice.",
  };
}

/** The contracts that know this token. Aerodrome has had four, and each counts from 1. */
async function locate(req: ById, chain: Chain, rpc: Rpc, block: number): Promise<{ venue: Venue; p: any; owner: Hex; note?: string }> {
  const some = chain.venues.filter((v) => (req.venue === "aerodrome" ? v.kind === "slipstream" : v.id === req.venue)), named = (v: Venue) => `${chain.name} ${v.id} #${req.id}`;
  const r = await rpc.read(block, some.flatMap((v) => [{ to: v.manager, abi: MANAGER, fn: "positions", args: [req.id] }, { to: v.manager, abi: MANAGER, fn: "ownerOf", args: [req.id] }]));
  const there = some.map((venue, i) => ({ venue, p: r[2 * i], owner: r[2 * i + 1] as Hex })).filter((x) => x.p && x.owner), live = there.filter((x) => x.p[7] > 0n), pick = live.length ? live : there;
  if (!pick.length) throw new BadRequest(`${req.venue === "aerodrome" ? "Aerodrome" : some[0]!.name} on ${chain.title} has no position #${req.id}. It was never made, or it was burned.`);
  if (pick.length > 1) throw new BadRequest(`Aerodrome has used several contracts, and #${req.id} exists in ${pick.length} of them. Say which: ${pick.map((x) => `"${named(x.venue)}"`).join(" or ")}.`);
  const others = there.filter((x) => x !== pick[0]);
  return { ...pick[0]!, ...(others.length ? { note: `The same number also exists as ${others.map((x) => `"${named(x.venue)}"`).join(" and ")}, already closed.` } : {}) };
}

async function byId(req: ById, chain: Chain, rpc: Rpc, block: number): Promise<Answer> {
  const [{ venue, p, owner, note }, nowTime] = await Promise.all([locate(req, chain, rpc, block), rpc.time(block)]);
  const [token0, token1, step, lower, upper, liquidity] = [p[2], p[3], p[4], p[5], p[6], p[7]] as [Hex, Hex, number, number, number, bigint];
  const first = await rpc.read(block, [{ to: venue.factory, abi: factoryAbi(venue), fn: "getPool", args: [token0, token1, step] }, ...COINS(chain, token0), ...COINS(chain, token1)]);
  const pool = first[0] as Hex, coins = coinsFrom(chain, token0, token1, first.slice(1, 5));
  const [gauge, feeRead] = await Promise.all([gaugeOf(rpc, venue, pool, block), rpc.read(block, [{ to: pool, abi: poolAbi(venue), fn: "fee" }])]);
  const staked = gauge !== undefined && same(owner, gauge.gauge), place: Place = { venue, pool, lower, upper, ...(gauge ? { gauge: gauge.gauge, voter: gauge.voter } : {}) };
  const chef = venue.farm !== undefined, given = staked && !chef;
  if (staked && (chef ? !(await farmer(rpc, venue, req.id, block)) : await stranded(rpc, venue, gauge, req.id, block))) throw new BadRequest(`#${req.id} lies in the staking contract ${gauge.gauge}, but was sent there by a plain transfer instead of being staked. The contract does not know whose it is, so it earns nothing and I see no way to take it out.`);
  const past = rpc.early(3500), history = new History(past, venue, req.id, chef ? undefined : gauge?.gauge);
  const states = (b: number, r = rpc) => stateOf(r, place, req.id, b);
  const reason = (e: unknown) => {
    if (e instanceof NoArchive) return "no free node has the old chain state for it";
    if (e instanceof TooMany) return `I could not follow the position back to its entry (${e.message}). Add "since" with a recent time`;
    if (e instanceof RpcDown) return "the free nodes were too slow or too busy for its history. Try again, or add \"since\" with a recent time";
    if (e instanceof Gap) return e.message;
    throw e;
  };
  const head = { number: block, time: nowTime };
  /** All changes in (from, to], and what moved in them. */
  const between = async (from: number, to: number): Promise<{ marks: Mark[]; flows: Flow[] }> => {
    const marks = await history.changes(from, to);
    return { marks, flows: marks.length ? await history.flows(marks.map((m) => m.block)) : [] };
  };
  const exit = exitCalls(req.id, owner, liquidity, nowTime);
  const [now, blockDay, blockSince, checked] = await Promise.all([
    states(block), rpc.blockAt(nowTime - DAY, head), req.since === undefined ? undefined : rpc.blockAt(req.since, head),
    staked ? (chef ? farmer(rpc, venue, req.id, block) : stakerOf(rpc, venue, gauge, req.id, block)).then(async (who) => {
      if (!who) return {};
      const [run, says] = await Promise.all([simulateUnstake(rpc, venue, gauge, req.id, who, exitCalls(req.id, who, liquidity, nowTime), block), chef ? harvestAt(rpc, venue, req.id, [block]).then(([x]) => x) : earnedSays(rpc, venue, gauge, req.id, who, block)]);
      return { coins: run?.coins, gas: run?.gas, says };
    }).catch((e) => { if (e instanceof NoArchive || e instanceof RpcDown) return {}; throw e; })
      : Promise.all([simulate(rpc, venue, owner, exit, block), exitGas(rpc, venue, owner, exit)]).then(([c, g]) => ({ coins: c, gas: g, says: undefined })),
  ]) as [State, number, number | undefined, { coins?: Pair; gas?: bigint; says?: bigint }];
  const feesNow = uncollected(now, lower, upper, given), principalNow = amountsFor(liquidity, now.sqrt, lower, upper);
  const reward = given ? await rewardNow(rpc, place, gauge, req.id, now) : { now: chef && staked ? (checked.says ?? (await harvestAt(rpc, venue, req.id, [block]))[0]!) : 0n, lost: 0n };

  /** The comparison since the end of a block, or since the beginning when there was nothing yet. */
  const since = async (from: number, moves: Promise<{ marks: Mark[]; flows: Flow[] }>): Promise<{ window: Window; block: number; begun: boolean }> => {
    const cake = chef ? Promise.all([harvested(past, venue, req.id, from, block), from > 0 ? harvestAt(past, venue, req.id, [from]).then(([x]) => x!) : 0n]) : undefined;
    cake?.catch(() => {});
    const [start, mark, all] = await Promise.all([from > 0 ? states(from, past).catch((e) => { if (e instanceof BadRequest) return undefined; throw e; }) : undefined, history.at(from), moves]);
    const list = all.flows.filter((f) => f.block > from), had = start?.stored;
    if (list.reduce((s, f) => s + (f.kind === "in" ? f.liquidity : f.kind === "out" ? -f.liquidity : 0n), had?.liquidity ?? 0n) !== liquidity) throw new Gap("the logs I found do not add up to the liquidity of now");
    const earned = cake ? await cake.then(([paid, owed]) => paid + reward.now - owed) : gauge ? await rewardBetween(past, place, gauge, req.id, mark, start, all.marks.filter((m) => m.block > from), now, reward.lost) : 0n;
    const window = windowOf(had ? amountsFor(had.liquidity, start!.sqrt, lower, upper) : [0n, 0n], had ? uncollected(start!, lower, upper, mark.staked && !chef) : [0n, 0n], list, principalNow, feesNow, earned);
    return { window, block: had ? from : (list[0]?.block ?? from), begun: !had };
  };
  // Two searches side by side: the last day, and everything before it back to the entry or to the buyer's time.
  const early = blockSince ?? 0, cut = Math.max(early, blockDay);
  const recent = between(cut, block), older = early < cut || blockDay < cut ? between(Math.min(early, blockDay), cut) : Promise.resolve({ marks: [], flows: [] });
  const all = Promise.all([older, recent]).then(([a, b]) => ({ marks: [...a.marks, ...b.marks], flows: [...a.flows, ...b.flows] }));
  const dayMoves = blockDay >= cut ? recent : all;
  for (const x of [recent, older, all]) x.catch(() => {});
  const [mainSide, daySide] = await Promise.allSettled([since(early, all), since(blockDay, dayMoves)]);
  let main: Facts["main"], day: Facts["day"];
  if (mainSide.status === "rejected") main = { unknown: reason(mainSide.reason) };
  else {
    const m = mainSide.value;
    main = { window: m.window, kind: m.begun ? "entry" : "since", block: m.block, time: m.begun ? await rpc.time(m.block) : req.since! };
  }
  if (daySide.status === "rejected") day = { unknown: reason(daySide.reason) };
  else day = { window: daySide.value.window, seconds: daySide.value.begun ? nowTime - (await rpc.time(daySide.value.block)) : DAY };

  let simulation = "the node could not simulate the exit", simulationOk: boolean | null = null;
  const near = (a: bigint, b: bigint) => { const d = Math.abs(Number(a - b)); return d <= 3 || d / Math.max(1, Number(b)) < 0.001; };
  const { coins: simulated, gas: units, says } = checked;
  if (simulated && (!staked || says !== undefined)) {
    const mine = add(principalNow, feesNow);
    simulationOk = near(mine[0], simulated[0]) && near(mine[1], simulated[1]) && (says === undefined || near(reward.now, says));
    simulation = simulationOk ? `the contract's own exit, simulated at this block, pays the same${!staked ? "" : chef ? ", with the CAKE its harvest pays" : ", and the gauge owes the same reward"}` : "the contract's own simulated exit pays something else";
  }
  return finish({
    req, chain, venue, rpc, coins, pool, fee: feeRead[0] ?? 0, lower, upper, liquidity, now, nowTime, feesNow, rewardNow: reward.now, main, day, ...(staked ? { gauge: gauge.gauge } : {}),
    gas: units ? { units, how: "estimated for this position" } : { units: TYPICAL_GAS + (staked ? UNSTAKE_GAS : 0n), how: "typical, the node could not estimate it" },
    simulation, simulationOk, doubts: simulationOk === null ? [{ level: "MEDIUM", why: simulation }] : [],
    notKnown: [...(note ? [note] : []), ...(reward.lost > 0n ? [`Leaving this soon after staking forfeits ${decimal(reward.lost, venue.reward!.decimals)} ${venue.reward!.symbol}, already left out.`] : []),
      ...(history.blurred ? ["These older gauges keep no staking time: unstaking and staking again between my samples of the history would be missed."] : [])],
    contracts: { position_manager: venue.manager, factory: venue.factory, pool, ...(staked ? { [chef ? "farm" : "gauge"]: gauge.gauge } : {}) },
    next: (tail) => `${chain.name} ${venue.id} #${req.id} since ${iso(nowTime)}${tail}`,
  });
}
const MAX128 = (1n << 128n) - 1n;
export const exitCalls = (id: bigint, owner: Hex, liquidity: bigint, time: number): Hex => {
  const calls: Hex[] = [];
  if (liquidity > 0n) calls.push(encodeFunctionData({ abi: MANAGER, functionName: "decreaseLiquidity", args: [{ tokenId: id, liquidity, amount0Min: 0n, amount1Min: 0n, deadline: BigInt(time + DAY) }] }));
  calls.push(encodeFunctionData({ abi: MANAGER, functionName: "collect", args: [{ tokenId: id, recipient: owner, amount0Max: MAX128, amount1Max: MAX128 }] }));
  return encodeFunctionData({ abi: MANAGER, functionName: "multicall", args: [calls] });
};
/** Asks the contract itself what a full exit would pay. Nothing is sent. */
async function simulate(rpc: Rpc, venue: Venue, owner: Hex, data: Hex, block: number): Promise<Pair | undefined> {
  const got = (await rpc.many([{ method: "eth_call", params: [{ from: owner, to: venue.manager, data }, hex(block)] }]))[0]!;
  if ("revert" in got) return undefined;
  const parts = decodeFunctionResult({ abi: MANAGER, functionName: "multicall", data: got.ok });
  return [...decodeFunctionResult({ abi: MANAGER, functionName: "collect", data: parts.at(-1)! })] as Pair;
}
async function exitGas(rpc: Rpc, venue: Venue, owner: Hex, data: Hex): Promise<bigint | undefined> {
  const got = (await rpc.many([{ method: "eth_estimateGas", params: [{ from: owner, to: venue.manager, data }] }]))[0]!;
  return "revert" in got ? undefined : BigInt(got.ok);
}

async function byPool(req: ByPool, chain: Chain, rpc: Rpc, block: number): Promise<Answer> {
  const pool = req.pool;
  const [r, nowTime] = await Promise.all([rpc.read(block, ["factory", "token0", "token1", "fee", "tickSpacing"].map((fn) => ({ to: pool, abi: poolAbi(chain.venues[0]!), fn }))), rpc.time(block)]);
  const [factory, token0, token1, fee, spacing] = r as [Hex, Hex, Hex, number, number];
  if (r.some((x) => x === undefined)) throw new BadRequest(`${pool} is not a pool I can read on ${chain.title}.`);
  const venue = chain.venues.find((v) => same(v.factory, factory));
  if (!venue) throw new Unsupported(`This pool belongs to the factory ${factory}. Supported now: ${SUPPORTED}.`);
  const meta = await rpc.read(block, [{ to: venue.factory, abi: factoryAbi(venue), fn: "getPool", args: [token0, token1, venue.kind === "slipstream" ? spacing : fee] }, ...COINS(chain, token0), ...COINS(chain, token1)]);
  if (!meta[0] || !same(meta[0], pool)) throw new BadRequest(`${venue.name} does not know the pool ${pool}. It only says that it is one.`);
  if (req.staked && venue.farm) throw new Unsupported(`${venue.name} with "staked" needs the token ID, the farm keeps CAKE by token. The swap fees are the same staked or not: leave "staked" out to get everything but CAKE.`);
  const gauge = await gaugeOf(rpc, venue, pool, block);
  if (req.staked && !gauge) throw new BadRequest(venue.kind === "slipstream" ? "This pool has no gauge, so nothing can be staked in it." : `${venue.name} has no staking. Leave "staked" out.`);
  const coins = coinsFrom(chain, token0, token1, meta.slice(1, 5));
  const flip = flipped(chain, coins);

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
    const i = coins.findIndex((c) => means(chain, c, a.symbol));
    if (i < 0) throw new BadRequest(`This pool holds ${coins[0].symbol} and ${coins[1].symbol}, not ${a.symbol}.`);
    if (seen.has(i)) throw new BadRequest(`${a.symbol} is there twice.`);
    seen.add(i);
    amounts[i] = rawOf(a.text, coins[i]!);
  }
  if (amounts[0] + amounts[1] === 0n) throw new BadRequest("Both entry amounts are 0.");

  const head = { number: block, time: nowTime }, place: Place = { venue, pool, lower, upper, ...(gauge ? { gauge: gauge.gauge, voter: gauge.voter } : {}) };
  const states = (b: number) => stateAt(rpc, place, b);
  const [now, entryBlock, blockDay] = await Promise.all([states(block), rpc.blockAt(req.since, head), rpc.blockAt(nowTime - DAY, head)]);
  const doubts: Facts["doubts"] = [], notKnown: string[] = [];
  let start: State | undefined, lost = "";
  try { start = await states(entryBlock); } catch (e) { if (!(e instanceof NoArchive)) throw e; lost = "no free node has the chain state of the entry time"; }

  const base = { req, chain, venue, rpc, coins, pool, fee, lower, upper, now, nowTime, doubts, notKnown, gas: { units: TYPICAL_GAS + (req.staked ? UNSTAKE_GAS : 0n), how: "typical for this exchange" }, ...(req.staked ? { gauge: gauge!.gauge } : {}),
    simulation: "there is no token ID to simulate with", simulationOk: null, contracts: { factory: venue.factory, pool, ...(req.staked ? { gauge: gauge!.gauge } : {}) } };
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
  let bounds: ((a: State, b: State) => Promise<[Triple, Triple]>);
  if (real) {
    bounds = async (a, b) => { const x = insideOf(a, lower, upper), y = insideOf(b, lower, upper), f = grown(liquidity, x, y); return [f, f]; };
    doubts.push({ level: "MEDIUM", why: "entry amounts and time are yours, not read from a token" });
  } else {
    bounds = (a, b) => feeBounds(rpc, place, spacing, liquidity, a, b);
    doubts.push({ level: "LOW", why: "no position with these exact edges is in the pool, so fees are given as a lower and an upper bound from the nearest used ticks" });
  }
  const principalNow = amountsFor(liquidity, now.sqrt, lower, upper);
  const windowFrom = async (a: State) => {
    const [lo, hi] = await bounds(a, now);
    // Staked, the swap fees go to the gauge. Not staked, the rewards go to others.
    const fees = (t: Triple): Pair => (req.staked ? [0n, 0n] : [t[0], t[1]]), reward = req.staked ? lo[2] - (lo[2] * gauge!.referralPpm) / 1_000_000n : 0n;
    if (req.staked && !real) doubts.push({ level: "LOW", why: "the reward is the lower bound" });
    return { window: windowOf(amountsFor(liquidity, a.sqrt, lower, upper), [0n, 0n], [], principalNow, fees(lo), reward), lo: fees(lo), reward, ...(real || req.staked ? {} : { feesMax: fees(hi) }) };
  };
  const whole = await windowFrom(start);
  let day: Facts["day"];
  if (blockDay <= start.block) day = { window: whole.window, ...(whole.feesMax ? { feesMax: whole.feesMax } : {}), seconds: nowTime - req.since };
  else {
    try { const d = await windowFrom(await states(blockDay)); day = { window: d.window, ...(d.feesMax ? { feesMax: d.feesMax } : {}), seconds: DAY }; }
    catch (e) { if (!(e instanceof NoArchive)) throw e; day = { unknown: "no free node has the old chain state for it" }; }
  }
  if (venue.kind === "slipstream" && !req.staked) notKnown.push(gauge ? 'Counted as not staked: swap fees, no AERO. If it is staked, add the word "staked".' : "This pool has no gauge, so there are swap fees only.");
  if (venue.farm) notKnown.push("CAKE from staking is not in it. It takes the token ID.");
  notKnown.push(req.staked ? "Counted as staked from the entry on and never claimed. Deposits or withdrawals after the entry are not seen without a token ID." : "Fees are counted as if never collected. Deposits or withdrawals after the entry are not seen without a token ID.");
  return finish({
    ...base, liquidity, feesNow: whole.lo, rewardNow: whole.reward, main: { window: whole.window, ...(whole.feesMax ? { feesMax: whole.feesMax } : {}), kind: "entry", time: req.since, block: start.block }, day,
    next: (tail) => `${chain.name} pool ${pool} ticks ${lower} ${upper} in ${principalNow.map((a, i) => (a > 0n ? `${decimal(a, coins[i]!.decimals)} ${coins[i]!.symbol}` : "")).filter(Boolean).join(" + ")} since ${iso(nowTime)}${req.staked ? " staked" : ""}${tail}`,
  });
}

/** What a range earned between two readings of its growth: both fees, and the reward if it was staked. */
export const grown = (liquidity: bigint, from: Triple, to: Triple) => [0, 1, 2].map((i) => feesFrom(liquidity, to[i]!, from[i]!)) as Triple;
/** Fees of a range whose edges no position uses: at least those of the widest used range inside it, at most those of the narrowest used range around it.
 *  `hide` leaves out the edges themselves, to test this on positions whose exact fees are known. */
export async function feeBounds(rpc: Rpc, place: Place, spacing: number, liquidity: bigint, a: State, b: State, hide = false): Promise<[Triple, Triple]> {
  const near = await neighbours(rpc, place, spacing, a.block, b.block, hide), all = a.growth.map((g, i) => (sub256(b.growth[i]!, g) * liquidity) / Q128) as Triple;
  const under = (x: Triple, y: Triple) => x.every((v, i) => v <= y[i]!);
  const within = async (pair: [number, number] | undefined): Promise<Triple | undefined> => {
    if (!pair) return undefined;
    const [x, y] = (await statesAt(rpc, { ...place, lower: pair[0], upper: pair[1] }, [a.block, b.block])).map((s) => insideOf(s, ...pair)), f = grown(liquidity, x!, y!);
    return under(f, all) ? f : undefined; // more than the whole pool earned: an edge was emptied in between
  };
  const [lo, hi] = await Promise.all([within(near.inner), within(near.outer)]), most = hi ?? all;
  return [lo && under(lo, most) ? lo : [0n, 0n, 0n], most];
}

/** The nearest used ticks around and inside a range, used both then and now. */
async function neighbours(rpc: Rpc, { venue, pool, lower, upper }: Place, spacing: number, a: number, b: number, hide: boolean): Promise<{ inner?: [number, number]; outer?: [number, number] }> {
  const word = (t: number) => Math.floor(Math.floor(t / spacing) / 256), first = word(lower) - 3, last = word(upper) + 3;
  const lowest = word(MIN_TICK), highest = word(MAX_TICK), from = Math.max(first, lowest), to = Math.min(last, highest, from + 120);
  const words = Array.from({ length: to - from + 1 }, (_, i) => from + i), reads = words.map((w) => ({ to: pool, abi: poolAbi(venue), fn: "tickBitmap", args: [w] }));
  const middle = [1, 2, 3].map((k) => a + Math.floor(((b - a) * k) / 4)).filter((m) => m > a && m < b);
  const maps = await rpc.readAt([a, ...middle, b], reads);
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
