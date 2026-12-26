// What coins are worth: pool prices for the comparison, and real quotes for the exact amount for everything that has to be sold.
import type { Hex } from "viem";
import { COIN, factoryAbi, MIGRATION, poolAbi, QUOTER_FEE, QUOTER_POOL, QUOTER_SPACING } from "./abi.ts";
import type { Chain, Coin, Venue } from "./chains.ts";
import { Q192 } from "./math.ts";
import type { Read, Rpc } from "./rpc.ts";

export interface Ratio { n: bigint; d: bigint }
export const E12 = 10n ** 12n;
export const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
/** A pool with a coin and a well known coin in it. */
interface Pool { venue: Venue; step: number; address: Hex; depth: bigint; sqrt: bigint }
export interface Sale { out: bigint; gas: bigint; swaps: number; route: string; quoters: Venue[] }
/** One more transaction around a swap: base cost, approval, router. The quoters only know the pool's part. */
const AROUND = 75_000n, SWAP = 180_000n, MIGRATE = 376_000n; // the last one measured in a simulation
const ROUTES = 8;

export class Market {
  private readonly known = new Map<string, Promise<Pool[]>>();
  private readonly chain: Chain;
  private readonly rpc: Rpc;
  private readonly block: number;
  constructor(chain: Chain, rpc: Rpc, block: number) { this.chain = chain; this.rpc = rpc; this.block = block; }

  /** All pools of two coins on all supported exchanges of the chain, the deepest first. */
  private pools(coin: Coin, base: Coin): Promise<Pool[]> {
    const key = `${coin.address}${base.address}`.toLowerCase();
    let p = this.known.get(key);
    if (!p) this.known.set(key, (p = this.find(coin, base)));
    return p;
  }
  private async find(coin: Coin, base: Coin): Promise<Pool[]> {
    const all = this.chain.venues.flatMap((venue) => venue.steps.map((step) => ({ venue, step })));
    const at = await this.rpc.read(this.block, all.map(({ venue, step }) => ({ to: venue.factory, abi: factoryAbi(venue), fn: "getPool", args: [coin.address, base.address, step] })));
    const real = all.map((x, i) => ({ ...x, address: at[i] as Hex })).filter((x) => x.address && BigInt(x.address) !== 0n);
    if (!real.length) return [];
    const r = await this.rpc.read(this.block, real.flatMap((x): Read[] => [{ to: base.address, abi: COIN, fn: "balanceOf", args: [x.address] }, { to: x.address, abi: poolAbi(x.venue), fn: "slot0" }, { to: x.address, abi: poolAbi(x.venue), fn: "liquidity" }]));
    return real.map((x, i): Pool => ({ ...x, depth: r[3 * i] ?? 0n, sqrt: r[3 * i + 2] ? (r[3 * i + 1]?.[0] ?? 0n) : 0n })).filter((x) => x.sqrt > 0n && x.depth > 0n).sort((a, b) => (a.depth < b.depth ? 1 : -1));
  }

  /** Dollar worth of both coins of a pool as fractions of E12 per smallest unit. USDC counts as one dollar. */
  async prices(coins: [Coin, Coin], sqrt: bigint): Promise<{ rate: [Ratio, Ratio]; unit: string }> {
    const { chain } = this, dollar = (c: Coin): Ratio => ({ n: E12, d: 10n ** BigInt(c.decimals) });
    const other = (known: 0 | 1, r: Ratio): [Ratio, Ratio] => (known === 1 ? [{ n: r.n * sqrt * sqrt, d: r.d * Q192 }, r] : [r, { n: r.n * Q192, d: r.d * sqrt * sqrt }]);
    const at = (c: Coin) => coins.findIndex((x) => same(x.address, c.address)) as -1 | 0 | 1;
    const w = at(chain.native);
    for (const c of chain.dollars) if (at(c) >= 0) return { rate: other(at(c) as 0 | 1, dollar(c)), unit: "USD" };
    const eth = await this.native();
    if (w >= 0 && eth) return { rate: other(w as 0 | 1, eth), unit: "USD" };
    for (const i of [1, 0] as const) {
      const r = (await this.dollars(coins[i]!, 5_000n)) ?? (eth && (await this.worth(coins[i]!, chain.native, eth, 5_000n))?.rate);
      if (r) return { rate: other(i, r), unit: "USD" };
    }
    return { rate: other(1, { n: E12, d: 10n ** BigInt(coins[1]!.decimals) }), unit: coins[1]!.symbol };
  }
  /** Dollars per smallest unit of the gas coin. */
  native(): Promise<Ratio | undefined> { return this.dollars(this.chain.native, 50_000n); }
  /** Priced in the deepest pool with any dollar coin. */
  private async dollars(coin: Coin, least: bigint): Promise<Ratio | undefined> {
    const got = await Promise.all(this.chain.dollars.map((c) => this.worth(coin, c, { n: E12, d: 10n ** BigInt(c.decimals) }, least)));
    return got.filter((x) => x !== undefined).sort((a, b) => (a.deep < b.deep ? 1 : -1))[0]?.rate;
  }
  /** The price in the deepest pool with a well known coin, if at least so many dollars of that coin are in it. */
  private async worth(coin: Coin, base: Coin, rate: Ratio, least: bigint): Promise<{ rate: Ratio; deep: bigint } | undefined> {
    const [p] = await this.pools(coin, base);
    if (!p) return undefined;
    const deep = (p.depth * rate.n) / rate.d;
    if (deep < least * E12) return undefined;
    const first = BigInt(coin.address) < BigInt(base.address);
    return { deep, rate: first ? { n: rate.n * p.sqrt * p.sqrt, d: rate.d * Q192 } : { n: rate.n * Q192, d: rate.d * p.sqrt * p.sqrt } };
  }

  /** The best one swap from one coin to another gives, over all supported exchanges, for exactly this amount. */
  private async swap(from: Coin, to: Coin, amount: bigint): Promise<Sale | undefined> {
    const pools = (await this.pools(from, to)).slice(0, ROUTES), sqrtPriceLimit = 0n;
    if (!pools.length || amount <= 0n) return undefined;
    const got = await this.rpc.heavy(this.block, pools.map((p): Read => p.venue.aero
      ? { to: p.venue.quoter, abi: QUOTER_POOL, fn: "quoteExactInputSingleV3", args: [p.address, from.address, amount, sqrtPriceLimit] }
      : { to: p.venue.quoter, abi: p.venue.kind === "slipstream" ? QUOTER_SPACING : QUOTER_FEE, fn: "quoteExactInputSingle", args: [{ tokenIn: from.address, tokenOut: to.address, amountIn: amount, step: p.step, limit: sqrtPriceLimit }] }), 4);
    let best: Sale | undefined;
    got.forEach((r, i) => {
      const { venue } = pools[i]!;
      if (r && r[0] > 0n && (!best || r[0] > best.out)) best = { out: r[0], gas: ((r[3] as bigint | undefined) ?? SWAP) + AROUND, swaps: 1, route: `${from.symbol}>${to.symbol} on ${venue.name.replace(/ Slipstream.*| v3/, "")}`, quoters: [venue] };
    });
    return best;
  }
  /** Selling exactly this amount for USDC, directly or over the gas coin or another dollar. undefined: nobody buys it. */
  async sell(coin: Coin, amount: bigint): Promise<Sale | undefined> {
    const { usd, native, moved, dollars } = this.chain;
    const over = async (c: Coin): Promise<Sale | undefined> => {
      const over = async (hub: Coin): Promise<Sale | undefined> => {
        const half = await this.swap(c, hub, amount), rest = half && (await this.swap(hub, usd, half.out));
        return rest && { out: rest.out, gas: half.gas + rest.gas, swaps: 2, route: `${half.route}, ${rest.route}`, quoters: [...half.quoters, ...rest.quoters] };
      };
      const hubs = [native, ...dollars].filter((h) => !same(h.address, c.address) && !same(h.address, usd.address));
      return (await Promise.all([this.swap(c, usd, amount), ...hubs.map(over)])).filter((s) => s !== undefined).sort((a, b) => (a.out < b.out ? 1 : -1))[0];
    };
    if (!moved || !same(coin.address, moved.from.address)) return over(coin);
    // The old reward coin has thin pools left, but its successor is given one to one.
    const [here, there, open] = await Promise.all([over(coin), over(moved.to), this.rpc.read(this.block, [{ to: moved.by, abi: MIGRATION, fn: "paused" }, { to: moved.by, abi: MIGRATION, fn: "remaining" }])]);
    if (!there || open[0] !== false || !(open[1] >= amount) || (here && here.out >= there.out)) return here;
    return { ...there, gas: there.gas + MIGRATE, swaps: there.swaps + 1, route: `${coin.symbol} migrated 1:1 to ${moved.to.symbol}, ${there.route}` };
  }
}
