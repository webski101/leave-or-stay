// The three families differ in small ways that matter: the width of a field, two more words in an event, another name for the same call.
import { parseAbi } from "viem";
import type { Venue } from "./chains.ts";

const pool = [
  "function liquidity() view returns (uint128)", "function factory() view returns (address)", "function fee() view returns (uint24)", "function tickSpacing() view returns (int24)",
  "function token0() view returns (address)", "function token1() view returns (address)",
  "function feeGrowthGlobal0X128() view returns (uint256)", "function feeGrowthGlobal1X128() view returns (uint256)", "function tickBitmap(int16) view returns (uint256)",
] as const;
const ticks = "function ticks(int24) view returns (uint128 gross, int128 net, uint256 outside0, uint256 outside1, int56 a, uint160 b, uint32 c, bool initialized)";
const UNISWAP_POOL = parseAbi([...pool, ticks, "function slot0() view returns (uint160 sqrtPriceX96, int24 tick, uint16 a, uint16 b, uint16 c, uint8 d, bool e)"]);
const PANCAKE_POOL = parseAbi([...pool, ticks, "function slot0() view returns (uint160 sqrtPriceX96, int24 tick, uint16 a, uint16 b, uint16 c, uint32 d, bool e)", "function lmPool() view returns (address)"]);
const SLIPSTREAM_POOL = parseAbi([
  ...pool, "function slot0() view returns (uint160 sqrtPriceX96, int24 tick, uint16 a, uint16 b, uint16 c, bool e)",
  "function ticks(int24) view returns (uint128 gross, int128 net, int128 stakedNet, uint256 outside0, uint256 outside1, uint256 rewardOutside, int56 a, uint160 b, uint32 c, bool initialized)",
  "function gauge() view returns (address)", "function rewardGrowthGlobalX128() view returns (uint256)", "function stakedLiquidity() view returns (uint128)", "function lastUpdated() view returns (uint256)",
  "function rewardRate() view returns (uint256)", "function rewardReserve() view returns (uint256)", // old generations only
]);
export const poolAbi = (v: Venue) => (v.kind === "uniswap" ? UNISWAP_POOL : v.kind === "pancake" ? PANCAKE_POOL : SLIPSTREAM_POOL);
const BY_FEE = parseAbi(["function getPool(address,address,uint24) view returns (address)"]), BY_SPACING = parseAbi(["function getPool(address,address,int24) view returns (address)"]);
export const factoryAbi = (v: Venue) => (v.kind === "slipstream" ? BY_SPACING : BY_FEE);

export const MANAGER = parseAbi([
  // The fifth word is the fee on Uniswap and PancakeSwap, the tick spacing on Slipstream. Both fit.
  "function positions(uint256) view returns (uint96 nonce, address operator, address token0, address token1, uint24 step, int24 lower, int24 upper, uint128 liquidity, uint256 inside0, uint256 inside1, uint128 owed0, uint128 owed1)",
  "function ownerOf(uint256) view returns (address)",
  "function collect((uint256 tokenId, address recipient, uint128 amount0Max, uint128 amount1Max)) payable returns (uint256 amount0, uint256 amount1)",
  "function decreaseLiquidity((uint256 tokenId, uint128 liquidity, uint256 amount0Min, uint256 amount1Min, uint256 deadline)) payable returns (uint256 amount0, uint256 amount1)",
  "function multicall(bytes[]) payable returns (bytes[])",
]);
export const FLOWS = parseAbi([
  "event IncreaseLiquidity(uint256 indexed tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)",
  "event DecreaseLiquidity(uint256 indexed tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)",
  "event Collect(uint256 indexed tokenId, address recipient, uint256 amount0, uint256 amount1)",
]);
/** The new Aero manager says more in this event, so it has another signature. */
export const AERO_INCREASE = parseAbi(["event IncreaseLiquidity(uint256 indexed tokenId, uint128 liquidity, uint256 amount0, uint256 amount1, int24 tickLower, int24 tickUpper)"]);
export const TRANSFER_NFT = parseAbi(["event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)"]);
export const TRANSFER = parseAbi(["event Transfer(address indexed from, address indexed to, uint256 value)"]);
export const COIN = parseAbi(["function symbol() view returns (string)", "function decimals() view returns (uint8)", "function balanceOf(address) view returns (uint256)"]);

export const QUOTER_FEE = parseAbi(["function quoteExactInputSingle((address tokenIn, address tokenOut, uint256 amountIn, uint24 step, uint160 limit)) returns (uint256 amountOut, uint160 sqrtPriceAfter, uint32 ticksCrossed, uint256 gasEstimate)"]);
export const QUOTER_SPACING = parseAbi(["function quoteExactInputSingle((address tokenIn, address tokenOut, uint256 amountIn, int24 step, uint160 limit)) returns (uint256 amountOut, uint160 sqrtPriceAfter, uint32 ticksCrossed, uint256 gasEstimate)"]);
export const QUOTER_POOL = parseAbi(["function quoteExactInputSingleV3(address pool, address tokenIn, uint256 amountIn, uint160 limit) returns (uint256 amountOut, uint160 sqrtPriceAfter, uint32 ticksCrossed)"]);

export const GAUGE = parseAbi([
  "function rewardGrowthInside(uint256) view returns (uint256)", "function gaugeFactory() view returns (address)", "function voter() view returns (address)", "function withdraw(uint256)",
  "function rewards(uint256) view returns (uint256)", "function lastUpdateTime(uint256) view returns (uint256)", "function earned(address,uint256) view returns (uint256)", "function depositTimestamp(uint256) view returns (uint256)", "function stakedContains(address,uint256) view returns (bool)",
  "function penaltyRate() view returns (uint256)", "function minStakeTimes(address) view returns (uint256)",
]);
export const AERO_GAUGE = parseAbi([
  "function earned(address,uint256[]) view returns (uint256)", "function depositBlock(uint256) view returns (uint256)", "function lastCumulativeRewardShare() view returns (uint256)",
  "function projectedCumulativeRewardShare(address) view returns (uint256)", "function effectivePenaltyConfig(address) view returns (uint256 minStakeBlocks, uint256 penaltyRate)", "function referralConfig(address) view returns (address, uint256)",
  "event Deposit(address indexed caller, address indexed user, uint256 indexed tokenId, uint128 liquidity)",
]);
export const CHEF = parseAbi([
  "function userPositionInfos(uint256) view returns (uint128 liquidity, uint128 boostLiquidity, int24 lower, int24 upper, uint256 growth, uint256 reward, address user, uint256 pid, uint256 boost)",
  "function harvest(uint256 tokenId, address to) returns (uint256 reward)", "function withdraw(uint256 tokenId, address to) returns (uint256 reward)", "function pendingCake(uint256) view returns (uint256)",
  "event Harvest(address indexed sender, address to, uint256 indexed pid, uint256 indexed tokenId, uint256 reward)",
]);
export const MIGRATION = parseAbi(["function paused() view returns (bool)", "function remaining() view returns (uint256)"]);
export const CLOCK = parseAbi(["function getCurrentBlockTimestamp() view returns (uint256)"]);
export const L1FEE = parseAbi(["function getL1FeeUpperBound(uint256) view returns (uint256)"]);
