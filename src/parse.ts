// The request is a stranger's text. Every word has to be known, everything else gets a short correction.
import { CHAINS, SUPPORTED } from "./chains.ts";
import type { ChainName } from "./chains.ts";

export class BadRequest extends Error {}
/** We understood, but this shop does not do it. */
export class Unsupported extends BadRequest {}
export const LONGEST = 600;
export const EXAMPLES = [
  "base uniswap #6631522 stop 2%",
  "base aero #9870907 stop 2%",
  "base pool 0xd0b53D9277642d899DF5C87A3966A349A798F224 range 1400-1700 in 0.05 WETH + 47 USDC since 2026-12-23 14:00 stop 2%",
];

export interface Amount { text: string; symbol: string }
interface Common { chain: ChainName; stop?: number; exitToUsd: boolean; json: boolean; since?: number; sinceText?: string }
export interface ById extends Common { kind: "id"; venue: string; id: bigint }
export interface ByPool extends Common {
  kind: "pool"; pool: `0x${string}`; since: number; amounts: [Amount, Amount] | [Amount];
  staked: boolean;
  range: { prices: [string, string] } | { ticks: [number, number] };
}
export type Request = ById | ByPool;

const NUMBER = /^\d{1,24}(\.\d{1,30})?$/;
/** "aerodrome" alone is any of its contracts, the chain says which one has the token. */
const VENUES: Record<string, string> = {
  uniswap: "uniswap", uni: "uniswap", "uniswap-v3": "uniswap",
  aerodrome: "aerodrome", slipstream: "aerodrome", "aerodrome-1": "aerodrome-1", "aerodrome-2": "aerodrome-2", "aerodrome-3": "aerodrome-3", aero: "aero",
  pancakeswap: "pancakeswap", pancake: "pancakeswap", pcs: "pancakeswap", "pancakeswap-v3": "pancakeswap",
};

/** Seconds since 1970. UTC only. */
export function timeOf(date: string, clock?: string): number {
  const d = /^(\d{4})-(\d\d)-(\d\d)$/.exec(date), c = /^(\d\d):(\d\d)(?::(\d\d))?$/.exec(clock ?? "00:00");
  const bad = () => new BadRequest(`"${date}${clock ? ` ${clock}` : ""}" is not a time I can read. Write it in UTC like 2026-12-23 14:00.`);
  if (!d || !c) throw bad();
  const [y, mo, da, h, mi, s] = [d[1], d[2], d[3], c[1], c[2], c[3] ?? "0"].map(Number) as [number, number, number, number, number, number];
  const at = Date.UTC(y, mo - 1, da, h, mi, s), back = new Date(at);
  if (back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== da || h > 23 || mi > 59 || s > 59) throw bad();
  return at / 1000;
}

export function parse(input: string, now = Math.floor(Date.now() / 1000)): Request {
  if (input.length > LONGEST) throw new BadRequest(`The request is longer than ${LONGEST} characters. Send one position.`);
  const text = input.trim();
  if (!text) throw new BadRequest("The request is empty.");
  if (/[^\x20-\x7e\s]/.test(text)) throw new BadRequest("The request has characters I do not read. Use plain letters and digits.");
  // "0.05 WETH+160 USDC", "2%" and "2026-12-23T14:00Z" are common ways to write it.
  const words = text.replace(/(\d{4}-\d\d-\d\d)[Tt](\d\d:\d\d(?::\d\d)?)(\.\d+)?/g, "$1 $2").replace(/(\d\d:\d\d(?::\d\d)?)[Zz]/g, "$1")
    .replace(/\+/g, " + ").replace(/#\s+/g, "#").split(/[\s,]+/).filter(Boolean);
  if (words.length > 40) throw new BadRequest("The request has too many words. Send one position.");
  let i = 0;
  const shown = (w: string | undefined) => (w === undefined ? "nothing" : `"${w.slice(0, 40)}"`);
  const next = (what: string) => { const w = words[i++]; if (w === undefined) throw new BadRequest(`${what} is missing at the end.`); return w; };
  const once = (what: string, there: unknown) => { if (there !== undefined && there !== false) throw new BadRequest(`"${what}" is there twice.`); };

  let chain: ChainName | undefined, venue: string | undefined, id: bigint | undefined, pool: `0x${string}` | undefined;
  let range: ByPool["range"] | undefined, amounts: ByPool["amounts"] | undefined, since: number | undefined, sinceText: string | undefined, stop: number | undefined;
  let exitToUsd = false, json = false, staked = false;
  while (i < words.length) {
    const word = words[i++]!, w = word.toLowerCase();
    if (Object.hasOwn(CHAINS, w)) { once("chain", chain); chain = w as ChainName; }
    else if (["bsc", "bnbchain"].includes(w)) { once("chain", chain); chain = "bnb"; }
    else if (["ethereum", "eth", "mainnet", "arbitrum", "optimism", "op", "polygon", "avalanche", "unichain", "solana"].includes(w)) throw new Unsupported(`${word} is not supported. Supported now: ${SUPPORTED}.`);
    else if (Object.hasOwn(VENUES, w)) { once("exchange", venue); venue = VENUES[w]; }
    else if (w === "v3") continue;
    else if (w === "v2" || w === "v4") throw new Unsupported(`${w} positions are not supported, only v3 ones.`);
    else if (/^#\d{1,30}$/.test(w)) { once("token ID", id); id = BigInt(w.slice(1)); }
    else if (w === "pool") {
      once("pool", pool);
      const a = next("The pool address");
      if (!/^0x[0-9a-fA-F]{40}$/.test(a)) throw new BadRequest(`${shown(a)} is not a pool address. It is 0x and 40 hex digits.`);
      pool = a.toLowerCase() as `0x${string}`;
    } else if (w === "range") {
      once("range", range);
      let a = next("The price range");
      const dash = /^([\d.]+)-([\d.]+)$/.exec(a);
      let b = dash ? dash[2]! : next("The upper price");
      if (dash) a = dash[1]!;
      else if (b === "-" || b.toLowerCase() === "to") b = next("The upper price");
      if (!NUMBER.test(a) || !NUMBER.test(b)) throw new BadRequest(`The range ${shown(`${a}-${b}`)} is not two prices. Write it like range 1400-1700, without thousands separators.`);
      if (!(Number(a) > 0 && Number(a) < Number(b))) throw new BadRequest("The range must go from a lower to a higher price, both above 0.");
      range = { prices: [a, b] };
    } else if (w === "ticks" || w === "tick") {
      once("range", range);
      let a = next("The lower tick");
      const both = /^(-?\d+)(?:\.\.|:)(-?\d+)$/.exec(a);
      let b = both ? both[2]! : next("The upper tick");
      if (both) a = both[1]!;
      else if (b.toLowerCase() === "to") b = next("The upper tick");
      if (!/^-?\d{1,6}$/.test(a) || !/^-?\d{1,6}$/.test(b) || Math.abs(+a) > 887272 || Math.abs(+b) > 887272 || +a >= +b)
        throw new BadRequest("Ticks are two whole numbers, the lower one first, like ticks -204000 -202000.");
      range = { ticks: [+a, +b] };
    } else if (w === "in") {
      once("in", amounts);
      const one = (): Amount => {
        const n = next("An entry amount"), s = next("The coin after the amount");
        if (!NUMBER.test(n)) throw new BadRequest(`${shown(n)} is not an amount. Write it like in 0.05 WETH + 75 USDC.`);
        if (!/^([A-Za-z0-9._$-]{1,20}|0x[0-9a-fA-F]{40})$/.test(s)) throw new BadRequest(`${shown(s)} is not a coin symbol or address.`);
        return { text: n, symbol: s };
      };
      const first = one();
      if (words[i] === "+" || words[i]?.toLowerCase() === "and") { i++; amounts = [first, one()]; } else amounts = [first];
    } else if (w === "since") {
      once("since", since);
      const d = next("The time after since"), c = /^\d\d:\d\d/.test(words[i] ?? "") ? words[i++] : undefined;
      if (words[i]?.toLowerCase() === "utc") i++;
      since = timeOf(d, c);
      sinceText = c ? `${d} ${c}` : d;
      if (since > now) throw new BadRequest(`The time ${sinceText} UTC is in the future. It is ${new Date(now * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC now.`);
      if (since < Date.UTC(2021, 4, 1) / 1000) throw new BadRequest(`The time ${sinceText} is before Uniswap v3 existed.`);
    } else if (w === "stop") {
      once("stop", stop);
      const m = /^(\d{1,2}(?:\.\d{1,4})?)%?$/.exec(next("The limit after stop"));
      if (words[i] === "%") i++;
      if (!m || +m[1]! <= 0) throw new BadRequest("The limit after stop must be a percentage above 0 and below 100, like stop 2%.");
      stop = +m[1]!;
    } else if (w === "exit") {
      const t = next("The words after exit"), s = next("The coin after exit to");
      if (t.toLowerCase() !== "to" || s.toLowerCase() !== "usdc") throw new BadRequest('The only exit coin I quote is USDC. Write "exit to USDC".');
      exitToUsd = true;
    } else if (w === "json") json = true;
    else if (w === "staked") staked = true;
    else throw new BadRequest(`I do not know the word ${shown(word)}.`);
  }
  if (!chain) throw new BadRequest('The chain is missing. Begin with "base" or "bnb".');
  const common = { chain, exitToUsd, json, ...(stop === undefined ? {} : { stop }), ...(sinceText === undefined ? {} : { sinceText }) };
  if (id !== undefined && pool) throw new BadRequest("Send either a token ID or a pool with a range, not both.");
  if (id !== undefined) {
    if (range || amounts || staked) throw new BadRequest("With a token ID I read range, amounts and staking from the chain. Leave them out.");
    if (!venue) throw new BadRequest("The exchange is missing before the token ID.");
    if (!CHAINS[chain].venues.some((v) => v.id === venue || (venue === "aerodrome" && v.kind === "slipstream"))) throw new Unsupported(`${venue} is not on ${CHAINS[chain].title}. Supported now: ${SUPPORTED}.`);
    return { kind: "id", ...common, venue, id, ...(since === undefined ? {} : { since }) };
  }
  if (!pool) throw new BadRequest("There is no position in the request.");
  if (!range) throw new BadRequest('The price range is missing, like "range 1400-1700" or "ticks -204000 -202000".');
  if (!amounts) throw new BadRequest('The entry amounts are missing, like "in 0.05 WETH + 75 USDC".');
  if (since === undefined) throw new BadRequest('The entry time is missing, like "since 2026-12-23 14:00" (UTC).');
  return { kind: "pool", ...common, pool, range, amounts, since, staked };
}
export const correction = (e: BadRequest) =>
  [e instanceof Unsupported ? `NOT SUPPORTED: ${e.message}` : `REQUEST NOT ANSWERED: ${e.message}`, "", "Send one of these:", ...EXAMPLES.map((x) => `  ${x}`),
    'Options: "stop 2%", "exit to USDC", "since 2026-12-23 14:00" (UTC), "json". With a pool also "staked".', ""].join("\n");
