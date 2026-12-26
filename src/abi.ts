import { parseAbi } from "viem";
export const POOL = parseAbi([
  "function slot0() view returns (uint160 sqrtPriceX96, int24 tick, uint16 a, uint16 b, uint16 c, uint8 d, bool e)",
  "function liquidity() view returns (uint128)", "function factory() view returns (address)", "function fee() view returns (uint24)", "function tickSpacing() view returns (int24)",
  "function token0() view returns (address)", "function token1() view returns (address)",
  "function feeGrowthGlobal0X128() view returns (uint256)", "function feeGrowthGlobal1X128() view returns (uint256)",
  "function ticks(int24) view returns (uint128 gross, int128 net, uint256 outside0, uint256 outside1, int56 a, uint160 b, uint32 c, bool initialized)",
  "function tickBitmap(int16) view returns (uint256)",
]);
export const FACTORY = parseAbi(["function getPool(address,address,uint24) view returns (address)"]);
export const MANAGER = parseAbi([
  "function positions(uint256) view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 lower, int24 upper, uint128 liquidity, uint256 inside0, uint256 inside1, uint128 owed0, uint128 owed1)",
  "function ownerOf(uint256) view returns (address)",
  "function collect((uint256 tokenId, address recipient, uint128 amount0Max, uint128 amount1Max)) payable returns (uint256 amount0, uint256 amount1)",
  "function decreaseLiquidity((uint256 tokenId, uint128 liquidity, uint256 amount0Min, uint256 amount1Min, uint256 deadline)) payable returns (uint256 amount0, uint256 amount1)",
  "function multicall(bytes[]) payable returns (bytes[])",
  "event IncreaseLiquidity(uint256 indexed tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)",
  "event DecreaseLiquidity(uint256 indexed tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)",
  "event Collect(uint256 indexed tokenId, address recipient, uint256 amount0, uint256 amount1)",
]);
export const COIN = parseAbi(["function symbol() view returns (string)", "function decimals() view returns (uint8)", "function balanceOf(address) view returns (uint256)"]);
export const QUOTER = parseAbi([
  "function quoteExactInputSingle((address tokenIn, address tokenOut, uint256 amountIn, uint24 fee, uint160 sqrtPriceLimitX96)) returns (uint256 amountOut, uint160 sqrtPriceAfter, uint32 ticksCrossed, uint256 gasEstimate)",
  "function quoteExactInput(bytes path, uint256 amountIn) returns (uint256 amountOut, uint160[] a, uint32[] b, uint256 gasEstimate)",
]);
export const L1FEE = parseAbi(["function getL1FeeUpperBound(uint256) view returns (uint256)"]);
