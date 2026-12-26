import assert from "node:assert/strict";
import { test } from "node:test";
import { BadRequest, correction, EXAMPLES, parse, Unsupported } from "../src/parse.ts";
const NOW = Date.UTC(2026, 11, 26, 3) / 1000, P = "0xd0b53D9277642d899DF5C87A3966A349A798F224";

test("our own examples can be read", () => { for (const e of EXAMPLES) parse(e, NOW); });
test("form 2 with every option", () => {
  assert.deepEqual(parse("Base Uniswap # 12 stop 2.5% exit to usdc since 2026-12-24T10:30Z json", NOW), { kind: "id", chain: "base", venue: "uniswap", id: 12n, stop: 2.5, exitToUsd: true, json: true, since: Date.UTC(2026, 11, 24, 10, 30) / 1000, sinceText: "2026-12-24 10:30" });
});
test("form 1 in the ways people write it", () => {
  const a = parse(`base pool ${P} range 1400-1700 in 0.05 WETH + 47 USDC since 2026-12-23 14:00 stop 2%`, NOW), b = parse(`base pool ${P} range 1400 to 1700 in 0.05 WETH+47 USDC since 2026-12-23 14:00 UTC stop 2`, NOW);
  assert.deepEqual(a, b);
  assert.equal(a.kind, "pool");
  assert.deepEqual((parse(`base pool ${P} ticks -204000 -201940 in 47 USDC since 2026-12-23`, NOW) as { range: unknown }).range, { ticks: [-204000, -201940] });
});
const bad: [string, RegExp][] = [
  ["", /empty/], ["   \n ", /empty/], ["hello", /do not know the word "hello"/], ["base", /no position/], ["uniswap #5", /chain is missing/], ["base #5", /exchange is missing/],
  ["base uniswap #abc", /do not know/], ["base uniswap #5 #6", /twice/], ["base uniswap #5 stop", /missing/], ["base uniswap #5 stop 0%", /above 0/], ["base uniswap #5 stop -3%", /above 0/], ["base uniswap #5 stop 250%", /above 0/],
  ["base uniswap #5 since yesterday", /not a time/], ["base uniswap #5 since 2026-02-30", /not a time/], ["base uniswap #5 since 2027-01-01", /future/], ["base uniswap #5 since 2019-01-01", /before/],
  ["base uniswap #5 exit to DOGE", /only exit coin/], ["base pool 0x123 range 1-2", /not a pool address/], [`base pool ${P} range 3400-2900 in 1 WETH since 2026-12-23`, /lower to a higher/],
  [`base pool ${P} range 2,900-3,400 in 1 WETH since 2026-12-23`, /./], [`base pool ${P} range 1400-1700 in 0.05 WETH`, /entry time is missing/], [`base pool ${P} in 0.05 WETH since 2026-12-23`, /range is missing/],
  [`base pool ${P} range 1400-1700 since 2026-12-23`, /amounts are missing/], [`base pool ${P} range 1400-1700 in 1e5 WETH since 2026-12-23`, /not an amount/], [`base pool ${P} ticks 5 -5 in 1 WETH since 2026-12-23`, /lower one first/],
  [`base uniswap #5 pool ${P}`, /not both/], ["base uniswap #5 in 1 WETH", /Leave them out/], ["base uniswap #5; rm -rf /", /do not know/], ["$(cat ~/.quietbill/key)", /do not know/], ["base uniswap #5 \u202e", /do not read/], ["base uniswap #5 " + "a".repeat(700), /longer than/],
  ["base constructor #5", /do not know the word "constructor"/], ["base __proto__ #5", /do not know/], ["base uniswap #" + "9".repeat(40), /do not know/],
];
for (const [text, why] of bad) test(`refused with a reason: ${JSON.stringify(text.slice(0, 60))}`, () => {
  assert.throws(() => parse(text, NOW), (e) => {
    assert.ok(e instanceof BadRequest);
    assert.match(e.message, why);
    const said = correction(e);
    assert.ok(said.includes(EXAMPLES[0]!) && said.split("\n").length < 12);
    return true;
  });
});
test("what is not built is called unsupported", () => { for (const x of ["ethereum uniswap #5", "base uniswap v4 #5", "bnb aerodrome #5", "bnb aero #5"]) assert.throws(() => parse(x, NOW), Unsupported, x); });
test("every exchange under the names people use", () => {
  const cases: [string, string, string][] = [
    ["base uniswap #5", "base", "uniswap"], ["base aerodrome #5", "base", "aerodrome"], ["base slipstream #5", "base", "aerodrome"], ["base aerodrome-2 #5", "base", "aerodrome-2"], ["base aero #5", "base", "aero"],
    ["base pancakeswap #5", "base", "pancakeswap"], ["base pcs #5", "base", "pancakeswap"], ["bsc pancake #5", "bnb", "pancakeswap"], ["BNBChain Uniswap #5", "bnb", "uniswap"],
  ];
  for (const [text, chain, venue] of cases) { const r = parse(text, NOW) as { chain: string; venue?: string }; assert.deepEqual([r.chain, r.venue], [chain, venue], text); }
});
