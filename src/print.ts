import type { Answer } from "./answer.ts";
/** The answer as text, under 40 lines. Every number is the one in the JSON. */
export function print(a: Answer): string {
  const usd = a.unit === "USD";
  const m = (x: number) => (usd ? `${x < 0 ? "-" : ""}$${cents(Math.abs(x))}` : `${group(x)} ${a.unit}`), s = (x: number) => `${x < 0 ? "-" : x > 0 ? "+" : ""}${m(Math.abs(x))}`;
  const p = (x: number | null) => (x === null ? "?%" : `${Math.abs(x) > 1e6 ? "more than " : ""}${x < 0 ? "-" : x > 0 ? "+" : ""}${group(Math.min(1e6, Math.abs(x)))}%`);
  const span = (lo: number, hi?: number) => (hi === undefined ? s(lo) : `between ${s(lo)} and ${s(hi)}`);
  const h = a.against_holding, d = a.last_24h, e = a.exit, r = a.range, q = a.proof;
  const short = (x: string) => { const n = Number(x); return n === 0 ? "0" : n >= 1000 ? group(Number(n.toFixed(2))) : String(Number(n.toPrecision(6))); };
  const moved = (x: number) => `${x > 0 ? "price gain" : "price loss"} ${s(x)}`;
  const u = e.to_usdc, sold = "unknown" in u ? `unknown, ${u.unknown}` : `${m(u.net)} after gas, ${Math.abs(u.price_impact_and_fee_percent)}% ${u.price_impact_and_fee_percent < 0 ? "better" : "worse"} than the pool price (${u.route})`;
  const coins = `${a.position.coins.map((c) => `${short(c.amount)} ${c.symbol}`).join(" + ")}, plus fees ${a.position.coins.map((c) => `${short(c.fees_uncollected)} ${c.symbol}`).join(" + ")} (${m(e.of_which_fees)})`;
  const both = `${m(e.net)} after gas${e.rewards_sold ? " and with the rewards sold" : ""}`, gas = `gas ${e.gas === null ? "unknown" : m(e.gas)} (${e.gas_how}), rewards to sell: ${e.rewards_sold === null ? "no quote" : e.rewards_sold === 0 ? "none" : `${short(a.position.reward!.uncollected)} ${a.position.reward!.symbol} for ${m(e.rewards_sold)} (${e.rewards_route})`}`;
  const w = a.position, given = w.staked_in && !a.position.exchange.startsWith("Pancake") ? "none, staked positions leave them to the gauge" : undefined;
  const leave = e.asked_for === "USDC"
    ? [`IF YOU LEAVE NOW  all as USDC: ${sold}`, `  out come ${coins}`, `  ${gas}`, `  kept as the two coins: ${both}, no price impact`]
    : [`IF YOU LEAVE NOW  ${both}, as the two coins`, `  ${coins}`, `  ${gas}${e.rewards_sold ? "" : ", no price impact"}`, `  all as USDC: ${sold}`];
  const lines = [
    `${a.verdict}: ${a.headline}`,
    `Rule: ${a.rule}`,
    `${a.note}`,
    "",
    `POSITION  ${a.position.exchange} on ${a.position.chain}${a.position.id ? ` #${a.position.id}` : ""}, ${a.position.pair} ${a.position.fee_percent}%${w.staked_in ? ", staked" : ""}`,
    ..."unknown" in h ? [`AGAINST HOLDING  unknown: ${h.unknown}`] : [
      `AGAINST HOLDING  ${s(h.value)} (${p(h.percent)}) since ${a.from!.kind === "entry" ? "entry " : ""}${a.from!.time}${h.fees_max === undefined ? "" : ", with the lower fee bound"}`,
      `  position ${m(h.position)} with all fees${w.staked_in || h.rewards ? " and rewards" : ""}${h.taken_out_earlier > 0 ? ` (${m(h.taken_out_earlier)} of it taken out earlier)` : ""}, holding ${m(h.holding)}, both at today's price`,
      `  ${moved(h.price_loss)}, fees ${given && h.fees === 0 ? given : span(h.fees, h.fees_max)}, rewards ${h.rewards !== 0 ? s(h.rewards) : w.staked_in ? "$0" : a.position.exchange.startsWith("Uniswap") ? "none, Uniswap v3 pays none" : "none, not staked"}`,
    ],
    `RANGE  ${r.in_range ? "in range" : "OUT OF RANGE, earning nothing"}, price ${group(r.price)} ${r.price_unit}`,
    `  lower edge ${r.lower === null ? "none" : `${group(r.lower)} (${p(r.to_lower_percent)})`}, upper edge ${r.upper === null ? "none" : `${group(r.upper)} (${p(r.to_upper_percent)})`}`,
    ...leave,
    ..."unknown" in d ? [`LAST 24 HOURS  unknown: ${d.unknown}`] : [`LAST ${d.hours === 24 ? "24 HOURS" : `${d.hours} HOURS (all there is)`}  ${s(d.net)} (${p(d.percent)}) against holding: fees ${span(d.fees, d.fees_max)}, rewards ${s(d.rewards)}, ${moved(d.price_loss)}`],
    `PROOF  chain ${q.chain_id}, ${q.entry_block !== null ? `entry block ${q.entry_block}, ` : q.since_block !== null ? `since block ${q.since_block}, ` : ""}read at block ${q.block}, ${q.time}`,
    `  RPC ${q.rpc.join(", ")}`,
    ...Object.entries(q.contracts).map(([k, v]) => `  ${k.replaceAll("_", " ")} ${v}`),
    `CONFIDENCE  ${a.confidence.level}: ${a.confidence.why}`,
    ...a.not_known.map((x) => `NOT KNOWN  ${x}`),
    `NEXT TIME  ${a.next_request}`,
  ];
  return lines.join("\n") + "\n";
}
const group = (x: number) => (Math.abs(x) >= 1e4 ? x.toLocaleString("en-US", { maximumFractionDigits: 2 }) : x !== 0 && Math.abs(x) < 1e-3 ? String(Number(x.toPrecision(5))) : String(Number(x.toPrecision(8))));
const cents = (x: number) => (x >= 1 ? x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(x));
