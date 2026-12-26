// The addresses from the exchange's documentation, asked on chain: does each contract exist, and do they name each other?
import { parseAbi } from "viem";
import { CHAINS, MULTICALL } from "../src/chains.ts";
import { Rpc } from "../src/rpc.ts";
const ABI = parseAbi(["function factory() view returns (address)", "function WETH9() view returns (address)", "function symbol() view returns (string)", "function decimals() view returns (uint8)"]);
console.log("| Chain | Contract | Address | Bytes of code | Names the factory |\n|---|---|---|---|---|");
for (const chain of Object.values(CHAINS)) {
  const rpc = new Rpc(chain, 30_000), block = Number(await rpc.one("eth_blockNumber", [])) - 5;
  const list: [string, `0x${string}`, string?][] = [["Multicall3", MULTICALL], [chain.usd.symbol, chain.usd.address], [chain.native.symbol, chain.native.address]];
  for (const v of chain.venues) list.push([`${v.name} factory`, v.factory], [`${v.name} position manager`, v.manager, v.factory], [`${v.name} quoter`, v.quoter, v.factory]);
  const code = await rpc.many(list.map(([, a]) => ({ method: "eth_getCode", params: [a, `0x${block.toString(16)}`] })));
  const said = await rpc.read(block, list.map(([, to]) => ({ to, abi: ABI, fn: "factory" })));
  list.forEach(([name, a, want], i) => console.log(`| ${chain.name} | ${name} | ${a} | ${((code[i] as { ok: string }).ok.length - 2) / 2} | ${want ? (String(said[i]).toLowerCase() === want.toLowerCase() ? "yes" : said[i] === undefined ? "has no factory(), checked by its quotes" : `NO: ${said[i]}`) : "-"} |`));
  const coins = await rpc.read(block, [chain.usd, chain.native].flatMap((c) => [{ to: c.address, abi: ABI, fn: "symbol" }, { to: c.address, abi: ABI, fn: "decimals" }]));
  console.log(`\nCoins on ${chain.name} say: ${coins.join(", ")}\n`);
}
