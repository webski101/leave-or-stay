// Every address here comes from the exchange's own documentation and was confirmed on chain, see VERIFICATION.md.
export type ChainName = "base" | "bnb";
type Address = `0x${string}`;
export interface Coin { address: Address; symbol: string; decimals: number }
export interface Venue {
  /** The word in a request. */
  id: string;
  name: string;
  /** slipstream: a staked position gives its swap fees away and earns only the reward coin. pancake: a staked position keeps its swap fees and gets the reward coin on top. uniswap: no staking. */
  kind: "uniswap" | "pancake" | "slipstream";
  factory: Address;
  manager: Address;
  quoter: Address;
  /** What tells the pools of a pair apart: the fee, or on Slipstream the tick spacing. */
  steps: number[];
  /** PancakeSwap's MasterChef, which holds every staked token. Slipstream has a gauge per pool instead, the pool names it. */
  farm?: Address;
  /** Paid to staked positions. */
  reward?: Coin;
  /** The 2026 contracts: emissions come through the voter, one more event field, a quoter that takes pool addresses. */
  aero?: boolean;
  source: string;
}
export interface Chain {
  name: ChainName;
  id: number;
  title: string;
  /** Free public nodes, the best first. `batch` is how many calls one HTTP request may carry. `receipts`: refuses logs, but gives whole blocks of receipts. */
  rpcs: { url: string; batch: number; receipts?: boolean }[];
  /** What everything is sold for. */
  usd: Coin;
  /** Coins that count as one dollar, `usd` among them. */
  dollars: Coin[];
  native: Coin;
  nativeSymbol: string;
  /** The rollup's contract that prices the L1 part of a transaction. */
  l1Fee?: Address;
  venues: Venue[];
  /** A reward coin that can be turned one to one into its successor. */
  moved?: { from: Coin; to: Coin; by: Address };
}
export const MULTICALL = "0xcA11bde05977b3631167028862bE2a173976CA11" as const;

const OLD_AERO: Coin = { address: "0x940181a94A35A4569E4529A3CDfB74e38FD98631", symbol: "AERO(old)", decimals: 18 };
const AERO: Coin = { address: "0x3f5bF3EdAc59d650D8fDf9657a71F2f904A3a4Ee", symbol: "AERO", decimals: 18 };
const BASE_USDC: Coin = { address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", symbol: "USDC", decimals: 6 };
const BNB_USDC: Coin = { address: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", symbol: "USDC", decimals: 18 }, BNB_USDT: Coin = { address: "0x55d398326f99059fF775485246999027B3197955", symbol: "USDT", decimals: 18 };
/** The same addresses on every chain but for the farm and its coin. */
const pancake = (farm: Address, cake: Address): Venue => ({
  id: "pancakeswap", name: "PancakeSwap v3", kind: "pancake", farm, reward: { address: cake, symbol: "CAKE", decimals: 18 },
  factory: "0x0BFbCF9fa4f9C56B0F40a671Ad40E0805A091865",
  manager: "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364",
  quoter: "0xB048Bbc1Ee6b733FFfCFb9e9CeF7375518e25997",
  steps: [100, 500, 2500, 10000], source: "https://developer.pancake.xyz/contracts/v3/addresses",
});
const SLIPSTREAM = "https://github.com/aerodrome-finance/slipstream", AERO_DOCS = "https://app.aero.xyz/docs/security/";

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
    usd: BASE_USDC, dollars: [BASE_USDC],
    native: { address: "0x4200000000000000000000000000000000000006", symbol: "WETH", decimals: 18 },
    nativeSymbol: "ETH",
    l1Fee: "0x420000000000000000000000000000000000000F",
    venues: [
      {
        id: "uniswap", name: "Uniswap v3", kind: "uniswap",
        factory: "0x33128a8fC17869897dcE68Ed026d694621f6FDfD",
        manager: "0x03a520b32C04BF3bEEf7BEb72E919cf822Ed34f1",
        quoter: "0x3d4e44Eb1374240CE5F1B871ab261CD16335B76a",
        steps: [100, 500, 3000, 10000],
        source: "https://developers.uniswap.org/contracts/v3/reference/deployments/base-deployments",
      },
      {
        id: "aerodrome-1", name: "Aerodrome Slipstream (1st contracts)", kind: "slipstream", reward: OLD_AERO,
        factory: "0x5e7BB104d84c7CB9B682AaC2F3d509f5F406809A",
        manager: "0x827922686190790b37229fd06084350E74485b72",
        quoter: "0x254cF9E1E6e233aa1AC962CB9B05b2cfeAaE15b0",
        steps: [1, 10, 50, 100, 200, 2000], source: SLIPSTREAM,
      },
      {
        id: "aerodrome-2", name: "Aerodrome Slipstream (2nd contracts)", kind: "slipstream", reward: OLD_AERO,
        factory: "0xaDe65c38CD4849aDBA595a4323a8C7DdfE89716a",
        manager: "0xa990C6a764b73BF43cee5Bb40339c3322FB9D55F",
        quoter: "0x3d4C22254F86f64B7eC90ab8F7aeC1FBFD271c6C",
        steps: [1, 10, 50, 100, 200, 500, 2000], source: SLIPSTREAM,
      },
      {
        id: "aerodrome-3", name: "Aerodrome Slipstream (3rd contracts)", kind: "slipstream", reward: OLD_AERO,
        factory: "0xf8f2eB4940CFE7d13603DDDD87f123820Fc061Ef",
        manager: "0xe1f8cd9AC4e4A65F54f38a5CdAfCA44f6dD68b53",
        quoter: "0x514c8B5f54112481E28028F1166Bd78501089259",
        steps: [1, 10, 50, 80, 100, 150, 200, 500, 2000], source: SLIPSTREAM,
      },
      {
        id: "aero", name: "Aero Slipstream", kind: "slipstream", reward: AERO, aero: true,
        factory: "0x9CB220581b91b0C83223012FE69688b92aD07a76",
        manager: "0x4857DB576eE0e45F10525eC59527BfD10beeC60b",
        quoter: "0x1dDfeC5058180C207F55BB77D95AcDd0d8227868",
        steps: [1, 10, 50, 100, 150, 200, 250], source: AERO_DOCS,
      },
      pancake("0xC6A2Db661D5a5690172d8eB0a7DEA2d3008665A3", "0x3055913c90Fcc1A6CE9a358911721eEb942013A1"),
    ],
    moved: { from: OLD_AERO, to: AERO, by: "0x22a2F7340a3fB4C7C389D91eE954766B12476721" },
  },
  bnb: {
    name: "bnb", id: 56, title: "BNB Chain",
    rpcs: [
      { url: "https://bsc-mainnet.public.blastapi.io", batch: 2 }, // the only free one with old states
      { url: "https://bsc-rpc.publicnode.com", batch: 10 },
      { url: "https://bsc-dataseed.bnbchain.org", batch: 10 },
      { url: "https://bsc.drpc.org", batch: 3 },
    ],
    usd: BNB_USDC, dollars: [BNB_USDT, BNB_USDC],
    native: { address: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", symbol: "WBNB", decimals: 18 },
    nativeSymbol: "BNB",
    venues: [
      pancake("0x556B9306565093C855AEA9AE92A594704c2Cd59e", "0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82"),
      {
        id: "uniswap", name: "Uniswap v3", kind: "uniswap",
        factory: "0xdB1d10011AD0Ff90774D0C6Bb92e5C5c8b4461F7",
        manager: "0x7b8A01B39D58278b5DE7e48c8449c9f4F5170613",
        quoter: "0x78D78E420Da98ad378D7799bE8f4AF69033EB077",
        steps: [100, 500, 3000, 10000],
        source: "https://developers.uniswap.org/contracts/v3/reference/deployments/bnb-deployments",
      },
    ],
  },
};
/** Said in every refusal, so it is written once. */
export const SUPPORTED = "Uniswap v3, PancakeSwap v3, Aerodrome Slipstream and Aero Slipstream on Base, Uniswap v3 and PancakeSwap v3 on BNB Chain";
