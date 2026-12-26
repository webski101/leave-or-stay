# Verification

Real results, failures included. Every table is the output of a script in `scripts/`, run again with `node scripts/NAME.ts`.
Step 2, 2026-12-26: Uniswap v3 on Base. The other exchanges follow.

## Addresses

| Chain | Contract | Address | Bytes of code | Names the factory |
|---|---|---|---|---|
| base | Multicall3 | 0xcA11bde05977b3631167028862bE2a173976CA11 | 3808 | - |
| base | USDC | 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 | 1852 | - |
| base | WETH | 0x4200000000000000000000000000000000000006 | 2041 | - |
| base | Uniswap v3 factory | 0x33128a8fC17869897dcE68Ed026d694621f6FDfD | 24535 | - |
| base | Uniswap v3 position manager | 0x03a520b32C04BF3bEEf7BEb72E919cf822Ed34f1 | 24384 | yes |
| base | Uniswap v3 quoter | 0x3d4e44Eb1374240CE5F1B871ab261CD16335B76a | 8273 | yes |

Sources: [Uniswap](https://developers.uniswap.org/contracts/v3/reference/deployments/base-deployments), [USDC: Circle](https://developers.circle.com/stablecoins/usdc-contract-addresses), [WETH and the L1 fee contract: Base](https://docs.base.org/specifications/reference/base-contracts), [Multicall3](https://github.com/mds1/multicall3).

## Uncollected fees against the contract's own collect()

`scripts/verify-fees.ts` picks live positions at random and simulates `collect()` from the owner with `eth_call` at the same block. Nothing is sent.
Uniswap v3 on Base, block 75326169, 14 positions, 0 off by more than 0.1%. The first run, 14 other positions, all in range, at block 75323310, was exact too.

| Token | Price against range | My sum (token0 / token1, raw) | collect() | Difference |
|---|---|---|---|---|
| 7045249 | inside | 920486320209519 / 53440 | 920486320209519 / 53440 | 0.000000% |
| 7044831 | inside | 43453115188942 / 54404 | 43453115188942 / 54404 | 0.000000% |
| 7029368 | inside | 230421443797028 / 433498 | 230421443797028 / 433498 | 0.000000% |
| 6983222 | inside | 392584581054557 / 671575 | 392584581054557 / 671575 | 0.000000% |
| 6982271 | inside | 8572606864408824 / 3010088 | 8572606864408824 / 3010088 | 0.000000% |
| 7042194 | inside | 137386463189317 / 343 | 137386463189317 / 343 | 0.000000% |
| 7047115 | inside | 535568026131829 / 650617 | 535568026131829 / 650617 | 0.000000% |
| 5994834 | below | 1988355 / 16553 | 1988355 / 16553 | 0.000000% |
| 7054477 | below | 2199 / 0 | 2199 / 0 | 0.000000% |
| 7000468 | above | 1 / 0 | 1 / 0 | 0.000000% |
| 7018242 | above | 108042590755263 / 167817 | 108042590755263 / 167817 | 0.000000% |
| 7012093 | above | 440598578060 / 895 | 440598578060 / 895 | 0.000000% |
| 6679113 | above | 1658293228031224 / 4807 | 1658293228031224 / 4807 | 0.000000% |
| 6256798 | below | 8009965736620036299437 / 45692441 | 8009965736620036299437 / 45692441 | 0.000000% |

Not covered: a pool whose fee counter really wrapped around uint256 between two reads. That is tested with made-up numbers only (`test/math.test.ts`).
Every answer with a token ID also runs the full exit (withdraw and collect) as a simulation and drops to LOW confidence when it differs by 0.1% or more.

## Against holding, compared with Revert

`scripts/verify-revert.ts`, Revert's public API, eight positions from 1 to 1,081 days old.

| Token | Pair | Days | Against holding $, mine / Revert | Price loss | Fees | Percent | Difference |
|---|---|---|---|---|---|---|---|
| 6631522 | WETH/USDC | 35 | 809.67 / 809.77 | 550.44 / 550.50 | 259.24 / 259.27 | 4.814% / 4.81% | -0.01% |
| 58692 | WETH/OSAK | 1027 | 22322.11 / 22324.79 | 18229.09 / 18231.28 | 4093.02 / 4093.52 | 345.857% / 345.86% | -0.01% |
| 394705 | WETH/DOCU | 970 | 7687.24 / 7691.00 | 6331.74 / 6324.08 | 1355.50 / 1366.92 | 172.897% / 155.15% | -0.05% |
| 6005333 | WETH/USDC | 101 | 1506.91 / 1507.09 | 1453.80 / 1453.97 | 53.11 / 53.12 | 20.34% / 20.34% | -0.01% |
| 101236 | WETH/$mfer | 1001 | 331689.55 / 331731.40 | 0.00 / 0.00 | 331689.55 / 331731.40 | 3215.623% / 3212.40% | -0.01% |
| 29574 | WETH/OSAK | 1081 | 10322.73 / 10323.97 | 7802.75 / 7803.69 | 2519.98 / 2520.28 | 61.927% / 61.93% | -0.01% |
| 7038075 | WETH/PENGUINS | 1 | 47.58 / 47.61 | -1.70 / -1.67 | 49.28 / 49.28 | 4.523% / 4.52% | -0.07% |
| 105555 | HIGHER/WETH | 1000 | 39327.38 / 39332.13 | 0.00 / -0.00 | 39327.38 / 39332.13 | 3615.572% / 3611.62% | -0.01% |

Differences, explained:
- **0.01 to 0.07% in dollars.** The two programs read a few seconds or minutes apart and take the ETH price from different places. When Revert's price was older, the gap was a steady 0.05%.
- **#394705: same dollars, other percentage.** I divide by everything ever deposited, at today's price: $4,446. Revert's percentage implies a base of about $4,957. How it gets there I do not know. Its split into price loss and fees also differs by about $11, in opposite directions.
- **#101236 and #105555: 0.1% apart in the percentage.** The dollars agree. Not explained.

## A position without a token ID (form 1)

`scripts/verify-forms.ts` takes real positions that never changed, describes them by pool, ticks, amounts and time only, and compares with the answer by token ID.
It also hides the position's own ticks, builds the fee bounds from the neighbouring ones, and looks whether the exact fee lies between them.

| Token | Fees $, token / form 1 | Against holding %, token / form 1 | Lower bound (raw) | Exact fee (raw) | Upper bound (raw) | Bounds hold it? |
|---|---|---|---|---|---|---|
| 7033550 | 0.7132 / 0.7132 | 0.757 / 0.757 | 227459341750255 / 355979 | 227459341750255 / 355979 | 227459341750255 / 355979 | yes |
| 7033965 | 0.4234 / 0.4234 | -0.028 / -0.028 | 42417387646050 / 4976582223256261 | 79705675120304 / 9222903353144887 | 105010856821224 / 12024805088043945 | yes |
| 7042514 | 1.07 / 1.07 | 0.203 / 0.203 | 313470406817830 / 1033 | 334592351658585 / 1112 | 352411386094666 / 1169 | yes |
| 7034961 | 2.09 / 2.09 | 1.108 / 1.108 | 657484869597283 / 1014648 | 672642246453254 / 1037684 | 690180863049126 / 1065104 | yes |
| 7029234 | 0.1782 / 0.1782 | 0.024 / 0.024 | 51097016901509 / 97937 | 51097016901509 / 97937 | 51097016901509 / 97937 | yes |
| 7034712 | 0.0969 / 0.0969 | 1.02 / 1.02 | 30884502054090 / 48360 | 30884502054090 / 48360 | 30884502054090 / 48360 | yes |
| 7037285 | 0.0495 / 0.0494 | 0.142 / 0.144 | 76352212228041860 / 15625495196052 | 76352212228041860 / 15625495196052 | 76352212228041860 / 15625495196052 | yes |
| 7036455 | 0.3211 / 0.3211 | 0.126 / 0.126 | 150510 / 5241086424580634 | 150510 / 5241086424580634 | 150510 / 5241086424580634 | yes |
| 7038447 | 0.8319 / 0.8319 | 0.408 / 0.408 | 224526 / 460 | 410332 / 853 | 623667 / 1402 | yes |
| 7042348 | 1.23 / 1.23 | 0.069 / 0.069 | 338336965805540 / 1416 | 338336965805540 / 1416 | 338336965805540 / 1416 | yes |

#7037285 differs by $0.0001. The likely reason, not proven: a second on Base has five blocks, and a time without a block number means the last of them.

## Failures found on the way, and what became of them

- Two of 18 positions, both with a long history (#105555, #3186402), ended in exit 1: the free nodes refused under load. Now busy nodes rest, nodes without old state are skipped, and whole-block receipts stand in for refused logs. Both answered afterwards.
- #3522635 still ran out of time, three tests at once. Such a request now gets everything but the comparison since entry, and says to use "since". With "since 2026-12-01" it worked.
- Positions with more than 60 changes (#2632181, #2470965) get no comparison since entry, for the same reason and with the same advice.
- A time before Base existed crashed the program. It now says that the pool did not exist yet.

## Speed

Seven positions, one after the other, from this container: 2.9 to 6.2 seconds. Three at once on 1,000-day-old positions: up to 13.4 seconds. The program gives up at 13.5 seconds of network time.
