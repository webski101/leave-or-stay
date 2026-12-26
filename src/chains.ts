// Every address here comes from the exchange's own documentation and was confirmed on chain, see VERIFICATION.md.
export type ChainName = "base";
export interface Venue {
  id: string;
  name: string;
  factory: `0x${string}`;
  manager: `0x${string}`;
  quoter: `0x${string}`;
  fees: number[];
  source: string;
}
export interface Coin { address: `0x${string}`; symbol: string; decimals: number }
export interface Chain {
  name: ChainName;
  id: number;
  title: string;
  /** Free public nodes, the best first. `batch` is how many calls one HTTP request may carry. `receipts`: refuses logs, but gives whole blocks of receipts. */
  rpcs: { url: string; batch: number; receipts?: boolean }[];
  usd: Coin;
  native: Coin;
  nativeSymbol: string;
  /** The rollup's contract that prices the L1 part of a transaction. */
  l1Fee?: `0x${string}`;
  venues: Venue[];
}
export const MULTICALL = "0xcA11bde05977b3631167028862bE2a173976CA11" as const;

export const CHAINS: Record<ChainName, Chain> = {
  base: {
    name: "base", id: 8453, title: "Base",
    rpcs: [
      { url: "https://mainnet.base.org", batch: 20, receipts: true },
      { url: "https://base-public.nodies.app", batch: 10 },
      { url: "https://base-mainnet.public.blastapi.io", batch: 2 },
      { url: "https://base-rpc.publicnode.com", batch: 10 },
      { url: "https://base.drpc.org", batch: 3 },
    ],
    usd: { address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", symbol: "USDC", decimals: 6 },
    native: { address: "0x4200000000000000000000000000000000000006", symbol: "WETH", decimals: 18 },
    nativeSymbol: "ETH",
    l1Fee: "0x420000000000000000000000000000000000000F",
    venues: [
      {
        id: "uniswap", name: "Uniswap v3",
        factory: "0x33128a8fC17869897dcE68Ed026d694621f6FDfD",
        manager: "0x03a520b32C04BF3bEEf7BEb72E919cf822Ed34f1",
        quoter: "0x3d4e44Eb1374240CE5F1B871ab261CD16335B76a",
        fees: [100, 500, 3000, 10000],
        source: "https://developers.uniswap.org/contracts/v3/reference/deployments/base-deployments",
      },
    ],
  },
};
/** Known to exist, not built yet: the answer says so instead of guessing. */
export const NOT_YET = ["pancakeswap", "pancake", "aerodrome", "aero"];
