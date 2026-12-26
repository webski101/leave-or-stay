# Verification

Real results, failures included. Every table is the output of a script in `scripts/`, run again with `node scripts/NAME.ts`.
All on 2026-12-26. BNB Chain against holding needs an archive node with a key, a free Alchemy one was used.

## Addresses

| Chain | Contract | Address | Bytes of code | Names the factory |
|---|---|---|---|---|
| base | Multicall3 | 0xcA11bde05977b3631167028862bE2a173976CA11 | 3808 | - |
| base | USDC | 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 | 1852 | - |
| base | WETH | 0x4200000000000000000000000000000000000006 | 2041 | - |
| base | Uniswap v3 factory | 0x33128a8fC17869897dcE68Ed026d694621f6FDfD | 24535 | - |
| base | Uniswap v3 position manager | 0x03a520b32C04BF3bEEf7BEb72E919cf822Ed34f1 | 24384 | yes |
| base | Uniswap v3 quoter | 0x3d4e44Eb1374240CE5F1B871ab261CD16335B76a | 8273 | yes |
| base | Aerodrome Slipstream (1st contracts) factory | 0x5e7BB104d84c7CB9B682AaC2F3d509f5F406809A | 4958 | - |
| base | Aerodrome Slipstream (1st contracts) position manager | 0x827922686190790b37229fd06084350E74485b72 | 24542 | yes |
| base | Aerodrome Slipstream (1st contracts) quoter | 0x254cF9E1E6e233aa1AC962CB9B05b2cfeAaE15b0 | 6934 | yes |
| base | Aerodrome Slipstream (2nd contracts) factory | 0xaDe65c38CD4849aDBA595a4323a8C7DdfE89716a | 5235 | - |
| base | Aerodrome Slipstream (2nd contracts) position manager | 0xa990C6a764b73BF43cee5Bb40339c3322FB9D55F | 24542 | yes |
| base | Aerodrome Slipstream (2nd contracts) quoter | 0x3d4C22254F86f64B7eC90ab8F7aeC1FBFD271c6C | 6934 | yes |
| base | Aerodrome Slipstream (3rd contracts) factory | 0xf8f2eB4940CFE7d13603DDDD87f123820Fc061Ef | 5235 | - |
| base | Aerodrome Slipstream (3rd contracts) position manager | 0xe1f8cd9AC4e4A65F54f38a5CdAfCA44f6dD68b53 | 24542 | yes |
| base | Aerodrome Slipstream (3rd contracts) quoter | 0x514c8B5f54112481E28028F1166Bd78501089259 | 6934 | yes |
| base | Aero Slipstream factory | 0x9CB220581b91b0C83223012FE69688b92aD07a76 | 9547 | - |
| base | Aero Slipstream position manager | 0x4857DB576eE0e45F10525eC59527BfD10beeC60b | 24516 | yes |
| base | Aero Slipstream quoter | 0x1dDfeC5058180C207F55BB77D95AcDd0d8227868 | 15299 | has no factory(), checked by its quotes |
| base | PancakeSwap v3 factory | 0x0BFbCF9fa4f9C56B0F40a671Ad40E0805A091865 | 5151 | - |
| base | PancakeSwap v3 position manager | 0x46A15B0b27311cedF172AB29E4f4766fbE7F4364 | 24466 | yes |
| base | PancakeSwap v3 quoter | 0xB048Bbc1Ee6b733FFfCFb9e9CeF7375518e25997 | 8331 | yes |
| bnb | Multicall3 | 0xcA11bde05977b3631167028862bE2a173976CA11 | 3808 | - |
| bnb | USDC | 0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d | 1596 | - |
| bnb | WBNB | 0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c | 3124 | - |
| bnb | PancakeSwap v3 factory | 0x0BFbCF9fa4f9C56B0F40a671Ad40E0805A091865 | 5151 | - |
| bnb | PancakeSwap v3 position manager | 0x46A15B0b27311cedF172AB29E4f4766fbE7F4364 | 24466 | yes |
| bnb | PancakeSwap v3 quoter | 0xB048Bbc1Ee6b733FFfCFb9e9CeF7375518e25997 | 8331 | yes |
| bnb | Uniswap v3 factory | 0xdB1d10011AD0Ff90774D0C6Bb92e5C5c8b4461F7 | 24535 | - |
| bnb | Uniswap v3 position manager | 0x7b8A01B39D58278b5DE7e48c8449c9f4F5170613 | 24384 | yes |
| bnb | Uniswap v3 quoter | 0x78D78E420Da98ad378D7799bE8f4AF69033EB077 | 8273 | yes |

Sources: Uniswap ([Base](https://developers.uniswap.org/contracts/v3/reference/deployments/base-deployments), [BNB](https://developers.uniswap.org/contracts/v3/reference/deployments/bnb-deployments)), [Aerodrome and Aero](https://app.aero.xyz/docs/security/), [PancakeSwap](https://developer.pancake.xyz/contracts/v3/addresses), [USDC: Circle](https://developers.circle.com/stablecoins/usdc-contract-addresses), [WETH and the L1 fee contract: Base](https://docs.base.org/specifications/reference/base-contracts), [Multicall3](https://github.com/mds1/multicall3).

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

### The other exchanges, not staked

Aerodrome Slipstream (1st contracts) on Base, not staked, block 75341617, 7 positions, 0 off by more than 0.1%

| Token | Price against range | My sum (token0 / token1, raw) | collect() | Difference |
|---|---|---|---|---|
| 79426627 | inside | 8414961040 / 0 | 8414961040 / 0 | 0.000000% |
| 79366010 | below | 7580467261606335 / 814 | 7580467261606335 / 814 | 0.000000% |
| 79426157 | inside | 34689945953 / 135534913739303 | 34689945953 / 135534913739303 | 0.000000% |
| 79415400 | inside | 28658526 / 60568 | 28658526 / 60568 | 0.000000% |
| 79393931 | below | 7716668828792324 / 487 | 7716668828792324 / 487 | 0.000000% |
| 79366092 | below | 7580467261606333 / 819 | 7580467261606333 / 819 | 0.000000% |
| 79365951 | below | 7585848311519340 / 649 | 7585848311519340 / 649 | 0.000000% |

Aerodrome Slipstream (2nd contracts) on Base, not staked, block 75341617, 3 positions, 0 off by more than 0.1%

| Token | Price against range | My sum (token0 / token1, raw) | collect() | Difference |
|---|---|---|---|---|
| 5351152 | inside | 642453625644224 / 1734260 | 642453625644224 / 1734260 | 0.000000% |
| 5353171 | above | 0 / 378 | 0 / 378 | 0.000000% |
| 5353781 | inside | 146770237425266 / 17705666179276633003 | 146770237425266 / 17705666179276633003 | 0.000000% |

Aerodrome Slipstream (2nd contracts) on Base, not staked, block 75349137, 2 positions, 0 off by more than 0.1%

| Token | Price against range | My sum (token0 / token1, raw) | collect() | Difference |
|---|---|---|---|---|
| 5351163 | below | 246066316550512905 / 3144 | 246066316550512905 / 3144 | 0.000000% |
| 5350764 | above | 44225651912172 / 43404876491668025713 | 44225651912172 / 43404876491668025713 | 0.000000% |

Aerodrome Slipstream (3rd contracts) on Base, not staked, block 75341617, 6 positions, 0 off by more than 0.1%

| Token | Price against range | My sum (token0 / token1, raw) | collect() | Difference |
|---|---|---|---|---|
| 8901909 | inside | 2 / 1 | 2 / 1 | 0.000000% |
| 8930963 | inside | 126306923115548 / 0 | 126306923115548 / 0 | 0.000000% |
| 8912551 | inside | 86024 / 0 | 86024 / 0 | 0.000000% |
| 8908268 | above | 2704481218052462 / 3866035481372911545 | 2704481218052462 / 3866035481372911545 | 0.000000% |
| 8905487 | below | 191 / 1343 | 191 / 1343 | 0.000000% |
| 8914443 | above | 4820735793530205 / 10793 | 4820735793530205 / 10793 | 0.000000% |

Aero Slipstream on Base, not staked, block 75341617, 6 positions, 2 off by more than 0.1%

| Token | Price against range | My sum (token0 / token1, raw) | collect() | Difference |
|---|---|---|---|---|
| 9742776 | inside | 3126918713628174 / 12734 | 3126918713628174 / 12734 | 0.000000% |
| 9828033 | above | 0 / 1 | 0 / 1 | 0.000000% |
| 9842599 | below | 0 / 10 | 0 / 4 | 150.000000% |
| 9805293 | above | 0 / 29 | 0 / 22 | 31.818182% |
| 9848710 | below | 0 / 3 | 0 / 3 | 0.000000% |
| 9941891 | inside | 1779350769849240891 / 53034 | 1779350769849240891 / 53034 | 0.000000% |

PancakeSwap v3 on Base, not staked, block 75343875, 9 positions, 0 off by more than 0.1%

| Token | Price against range | My sum (token0 / token1, raw) | collect() | Difference |
|---|---|---|---|---|
| 2180244 | above | 703773524329605 / 1308699 | 703773524329605 / 1308699 | 0.000000% |
| 2149898 | above | 13599 / 20547033723873081 | 13599 / 20547033723873081 | 0.000000% |
| 2190883 | above | 1213 / 2825126074178142 | 1213 / 2825126074178142 | 0.000000% |
| 2195611 | below | 23685055747707 / 76 | 23685055747707 / 76 | 0.000000% |
| 2145338 | inside | 277725767918476 / 781 | 277725767918476 / 781 | 0.000000% |
| 2138510 | inside | 0 / 6702491773328770112 | 0 / 6702491773328770112 | 0.000000% |
| 2164590 | inside | 1025463489430935 / 3212 | 1025463489430935 / 3212 | 0.000000% |
| 2153241 | below | 646 / 3700702782654306 | 646 / 3700702782654306 | 0.000000% |
| 2191023 | above | 2254 / 5229580735853938 | 2254 / 5229580735853938 | 0.000000% |

PancakeSwap v3 on BNB Chain, not staked, block 141536375, 6 positions, 0 off by more than 0.1%

| Token | Price against range | My sum (token0 / token1, raw) | collect() | Difference |
|---|---|---|---|---|
| 7927241 | inside | 673891317905355 / 60976969075683685116070 | 673891317905355 / 60976969075683685116070 | 0.000000% |
| 7939823 | inside | 3215372559059205 / 305469581864758805142570 | 3215372559059205 / 305469581864758805142570 | 0.000000% |
| 7937955 | inside | 74448700235309712 / 135530915730734963974 | 74448700235309712 / 135530915730734963974 | 0.000000% |
| 7531321 | above | 968756678287755155 / 154500821986177473788 | 968756678287755155 / 154500821986177473788 | 0.000000% |
| 7944518 | above | 1605239883167350 / 3251291398428883661 | 1605239883167350 / 3251291398428883661 | 0.000000% |
| 7250023 | below | 150197878828 / 0 | 150197878828 / 0 | 0.000000% |

Uniswap v3 on BNB Chain, not staked, block 141536374, 6 positions, 0 off by more than 0.1%

| Token | Price against range | My sum (token0 / token1, raw) | collect() | Difference |
|---|---|---|---|---|
| 3021710 | inside | 5956292843360163 / 9813739172059459 | 5956292843360163 / 9813739172059459 | 0.000000% |
| 3022895 | inside | 20896905392391 / 3682942381739257 | 20896905392391 / 3682942381739257 | 0.000000% |
| 3024841 | inside | 14709792859011071641 / 320611182533139 | 14709792859011071641 / 320611182533139 | 0.000000% |
| 3007104 | below | 833731703752356723 / 62308060190050384 | 833731703752356723 / 62308060190050384 | 0.000000% |
| 3003901 | above | 732126933840341 / 1270811284068954 | 732126933840341 / 1270811284068954 | 0.000000% |
| 3010621 | below | 5701700763469808 / 112380177993942 | 5701700763469808 / 112380177993942 | 0.000000% |

**Two failures on Aero, #9842599 and #9805293:** 6 and 7 units of the smallest kind too much, on sums of 4 and 22. Those positions are almost empty, and the pool rounds down each time it is touched. In percent that breaks the 0.1% limit, in money it is nothing. The program is not changed for it.
The 2nd Aerodrome contracts have few unstaked positions left: two runs were needed to get five.

Not covered: a pool whose fee counter really wrapped around uint256 between two reads. That is tested with made-up numbers only (`test/math.test.ts`).
Every answer with a token ID also runs the full exit (withdraw and collect) as a simulation and drops to LOW confidence when it differs by 0.1% or more.

## Staked positions

**Aerodrome and Aero:** a staked position gets AERO and no swap fees. My sum comes from the pool's own counters. It is compared with the gauge's `earned()`, and with the AERO that arrives when the unstaking is simulated.

Aerodrome Slipstream (1st contracts) on Base, staked, block 75341548, 10 positions, 0 off by more than 0.1%

| Token | Price against range | My sum (AERO, raw) | The gauge's earned() | AERO that arrives in the simulated unstaking, one block later | Difference to earned() |
|---|---|---|---|---|---|
| 6239290 | inside | 1470 | 1470 | 1470 | 0.000000% |
| 9531724 | above | 130847879454931682561 | 130847879454931682561 | 130847879454931682561 | 0.000000% |
| 1314345 | above | 1841418906 | 1841418906 | 1841418906 | 0.000000% |
| 47421 | above | 579743003559971756 | 579743003559971756 | 579743003559971756 | 0.000000% |
| 79217783 | below | 1067810039343149850 | 1067810039343149850 | 1067810039343149850 | 0.000000% |
| 322516 | below | 205552175492089555233 | 205552175492089555233 | 205552175492089555233 | 0.000000% |
| 3557287 | inside | 17778489549862329252 | 17778489549862329252 | 17778489549862329252 | 0.000000% |
| 656227 | below | 6400755852891573612 | 6400755852891573612 | 6400755852891573612 | 0.000000% |
| 11881005 | below | 30380277435220781 | 30380277435220781 | 30380277435220781 | 0.000000% |
| 3683733 | below | 0 | 0 | 0 | 0.000000% |

Aerodrome Slipstream (2nd contracts) on Base, staked, block 75341548, 8 positions, 0 off by more than 0.1%

| Token | Price against range | My sum (AERO, raw) | The gauge's earned() | AERO that arrives in the simulated unstaking, one block later | Difference to earned() |
|---|---|---|---|---|---|
| 4568538 | inside | 2944106492429 | 2944106492429 | 2944106492429 | 0.000000% |
| 4955123 | inside | 0 | 0 | 0 | 0.000000% |
| 313932 | inside | 51957105359707227 | 51957105359707227 | 51957105359707227 | 0.000000% |
| 5144421 | below | 4699743736746261 | 4699743736746261 | 4699743736746261 | 0.000000% |
| 313939 | inside | 0 | 0 | 0 | 0.000000% |
| 313973 | inside | 60215395895370866 | 60215395895370866 | 60215395895370866 | 0.000000% |
| 4943658 | above | 24784345256886768644 | 24784345256886768644 | 24784345256886768644 | 0.000000% |
| 4955131 | inside | 22162851605280 | 22162851605280 | 22162851605280 | 0.000000% |

Aerodrome Slipstream (3rd contracts) on Base, staked, block 75341548, 9 positions, 0 off by more than 0.1%

| Token | Price against range | My sum (AERO, raw) | The gauge's earned() | AERO that arrives in the simulated unstaking, one block later | Difference to earned() |
|---|---|---|---|---|---|
| 1089317 | inside | 0 | 0 | 0 | 0.000000% |
| 2758984 | below | 2126403135899435756 | 2126403135899435756 | 2126403135899435756 | 0.000000% |
| 4211454 | below | 3394684987727864 | 3394684987727864 | 3394684987727864 | 0.000000% |
| 2219071 | below | 0 | 0 | 0 | 0.000000% |
| 5977157 | above | 1931528917116583918 | 1931528917116583918 | 1931528917116583918 | 0.000000% |
| 1060406 | below | 141852936199877335 | 141852936199877335 | 141852936199877335 | 0.000000% |
| 396117 | above | 386486238715225278581 | 386486238715225278581 | 386486238715225278581 | 0.000000% |
| 2218427 | above | 33829323643690683 | 33829323643690683 | 33829323643690683 | 0.000000% |
| 1755206 | above | 57304757077831464543 | refused | the simulated unstaking failed | not compared |
| 4754982 | below | 144741701202755723 | 144741701202755723 | 144741701202755723 | 0.000000% |

Aero Slipstream on Base, staked, block 75341548, 10 positions, 0 off by more than 0.1%

| Token | Price against range | My sum (AERO, raw) | The gauge's earned() | AERO that arrives in the simulated unstaking, one block later | Difference to earned() |
|---|---|---|---|---|---|
| 9384609 | above | 766892416833576 | 766892416833576 | 766892416833576 | 0.000000% |
| 9640737 | inside | 17444275343196896269 | 17444275343196896269 | 17444275343196896269 | 0.000000% |
| 9924808 | inside | 25525598755983847755 | 25525598755983847755 | 25525598755983847755 | 0.000000% |
| 11053 | inside | 291692374943107532 | 291692374943107532 | 291692374943107532 | 0.000000% |
| 7621937 | inside | 396639172022627980866 | 396639172022627980866 | 396639172022627980866 | 0.000000% |
| 9409100 | inside | 5880993590854951274 | 5880993590854951274 | 5880993590854951274 | 0.000000% |
| 298 | inside | 82039405451797029 | 82039405451797029 | 82039405451797029 | 0.000000% |
| 9227416 | inside | 722558800916676962080 | 722558800916676962080 | 722558800916676962080 | 0.000000% |
| 9941573 | inside | 0 | 0 | 0 | 0.000000% |
| 6884192 | inside | 4739318657076571459 | 4739318657076571459 | 4739318657076571459 | 0.000000% |

#1755206 was sent to the gauge by a plain transfer, not staked. The gauge does not know it and nobody can take it out. My sum invented 57 AERO for it. The program now recognises such tokens and refuses with that reason.

**PancakeSwap:** a staked position keeps its swap fees and gets CAKE on top. Fees are compared with the farm's own `collect()`, CAKE with the simulated unstaking.

PancakeSwap v3 on Base, staked, block 75343933, 12 positions, 0 off by more than 0.1%

| Token | Price against range | My swap fees (token0 / token1, raw) | The farm's collect() | Difference | CAKE by harvest() | CAKE that arrives in the simulated unstaking, one block later |
|---|---|---|---|---|---|---|
| 348610 | below | 0 / 0 | 0 / 0 | 0.000000% | 562036 | 562036 |
| 2128434 | below | 1 / 0 | 1 / 0 | 0.000000% | 1731 | 1731 |
| 74312 | below | 0 / 0 | 0 / 0 | 0.000000% | 268 | 268 |
| 80711 | below | 0 / 0 | 0 / 0 | 0.000000% | 7408 | 7408 |
| 699863 | below | 214117648829480 / 498572 | 214117648829480 / 498572 | 0.000000% | 11578766747820724299 | 11578766747820724299 |
| 234133 | inside | 4571 / 7157482782253055 | 4571 / 7157482782253055 | 0.000000% | 3119388652192880 | 3119388652192880 |
| 82377 | above | 2 / 2 | 2 / 2 | 0.000000% | 35 | 35 |
| 610303 | above | 0 / 0 | ok | the simulated unstaking failed | not compared |
| 588333 | below | 0 / 0 | 0 / 0 | 0.000000% | 1197 | 1197 |
| 297014 | below | 0 / 0 | 0 / 0 | 0.000000% | 101545 | 101545 |
| 55402 | below | 16660278034840 / 63737 | 16660278034840 / 63737 | 0.000000% | 30222614046785302 | 30222614046785302 |
| 2170274 | below | 608195517866 / 1238 | 608195517866 / 1238 | 0.000000% | 842188854528265 | 842188854528265 |
| 463768 | below | 0 / 0 | 0 / 0 | 0.000000% | 1085 | 1085 |

PancakeSwap v3 on BNB Chain, staked, block 141536386, 7 positions, 0 off by more than 0.1%

| Token | Price against range | My swap fees (token0 / token1, raw) | The farm's collect() | Difference | CAKE by harvest() | CAKE that arrives in the simulated unstaking, one block later |
|---|---|---|---|---|---|---|
| 4473534 | below | 478898419573026 / 781313131282757 | 478898419573026 / 781313131282757 | 0.000000% | 227273636775 | 227273636775 |
| 3184517 | above | 0 / 0 | ok | the simulated unstaking failed | not compared |
| 79787 | inside | 1534598425594431280 / 3132840398495160195 | 1534598425594431280 / 3132840398495160195 | 0.000000% | 696479678229692734 | 696479682171963578 |
| 6425754 | above | 0 / 0 | ok | the simulated unstaking failed | not compared |
| 7754294 | inside | 16812551983049752200 / 300486479612234848 | 16812551983049752200 / 300486479612234848 | 0.000000% | 8339806524375205674 | 8339808170825832298 |
| 7488927 | below | 18326617101555049 / 13021429093666864 | 18326617101555049 / 13021429093666864 | 0.000000% | 1993712208872977 | 1993712208872977 |
| 6260268 | above | 77427829629602277 / 89786127419745 | 77427829629602277 / 89786127419745 | 0.000000% | 4150265191402697 | 4150265191402697 |
| 1538150 | above | 437420273492176806 / 677789966824052 | 437420273492176796 / 677789966824039 | 0.000000% | 147812872440478914 | 147812872440478914 |
| 7861146 | above | 139271619819302070 / 264785993879841 | 139271619819302070 / 264785993879841 | 0.000000% | 13696294076554828 | 13696294076554828 |

- "The simulated unstaking failed": looked into for two such tokens of an earlier run, #459587 and #460260 on Base. Their owner is a contract that cannot receive a position token (`ERC721: transfer to non ERC721Receiver`). The three in these tables were not looked into.
- #1538150 is 10 and 13 raw units off, out of 4 * 10^17 and 7 * 10^14.
- CAKE is a little higher in the simulation for two BNB positions, because it runs one block later. CAKE is paid by the farm's own `harvest()`, simulated, so that column is no independent check of my own math.

### Rewards that were claimed earlier

`scripts/verify-rewards.ts` adds up the claims in the gauge's log and what it owes now. The program never reads those claims, it counts from the pool.

| Position | Claims found | Claimed (raw) | Owed now, earned() | Together | The program | Difference |
|---|---|---|---|---|---|---|
| aero #9227416 | 0 | 0 | 726638977363706951857 | 726638977363706951857 | 726638977363706951857 | 0.000000% |
| aero #9640737 | 0 | 0 | 17677701380418841851 | 17677701380418841851 | 17677701380418841851 | 0.000000% |
| aero #298 | 2 | 1018532774314913 | 82048021060623679 | 83066553834938592 | 83066553834938593 | 0.000000% |
| aero #11053 | 10 | 30304975859276729804 | 294058945598892267 | 30599034804875622071 | 30599034804875622076 | 0.000000% |
| aero #9924808 | 0 | 0 | 38986229332387125740 | 38986229332387125740 | 38986229332387125740 | 0.000000% |
| aero #6884192 | 0 | 0 | 4743072285352770195 | 4743072285352770195 | 4743072285352770195 | 0.000000% |
| aero #7621937 | 0 | 0 | 396981358384782565361 | 396981358384782565361 | 396981358384782565361 | 0.000000% |
| aero #9409100 | 2 | 184114358072467339 | 5937583403081066869 | 6121697761153534208 | 6121697761153534208 | 0.000000% |
| aerodrome-3 #5977157 | 0 | 0 | 1931528917116583918 | 1931528917116583918 | 1931528917116583918 | 0.000000% |
| aerodrome-3 #2758984 | 0 | 0 | 2126403135899435756 | 2126403135899435756 | 2126403135899435756 | 0.000000% |
| aerodrome-3 #396117 | 0 | 0 | 386486238715225278581 | 386486238715225278581 | 386486238715225278581 | 0.000000% |
| aerodrome-1 #47421 | 0 | 0 | 579743003559971756 | 579743003559971756 | 579743003559971756 | 0.000000% |
| aerodrome-1 #322516 | 1 | 35359682842657598801 | 205552175492089555233 | 240911858334747154034 | 240911858334747154034 | 0.000000% |
| aerodrome-1 #656227 | 0 | 0 | 6400755852891573612 | 6400755852891573612 | 6400755852891573612 | 0.000000% |
| aerodrome-1 #393412 | 0 | 0 | 46330045003299850176 | 46330045003299850176 | 46330045003299850176 | 0.000000% |

Wrong at first, then fixed:
- #9640737 was 0.037% too high. It was unstaked and staked again within 150 blocks, and Aero then keeps the reward. The program now applies that rule at every change.
- That fix broke #11053, by 0.0019%, and a later run found it. It was staked again after 89 blocks, but the penalty time was 7 blocks then, later 70, and is 150 today. A reward that was really paid was left out. The program now reads the rule at the block it is needed for, and a unit test holds this case.
- #9227416 looked 48% off and #322516 0.37%. The mistake was in the check: it counted claims that the same owner made for other tokens.

Old AERO is worth new AERO only through the official 1:1 migration. Simulated for 1 AERO: 1 new AERO arrives, for 376,068 gas.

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

### Aerodrome and Aero

| Token | Pair | Days | Against holding $, mine / Revert | Price loss | Fees | Rewards | Percent | Difference |
|---|---|---|---|---|---|---|---|---|
| 9227416 | WETH/msETH | 5 | 293.46 / 293.75 | -3.70 / -3.73 | 0.00 / 0.00 | 297.16 / 297.48 | 1.208% / 1.21% | -0.10% |
| 9742776 | WETH/cbBTC | 2 | 10.17 / 10.10 | -0.94 / -0.98 | 11.11 / 11.09 | 0.00 / -0.02 | 0.328% / 0.33% | 0.72% |
| 7621937 | WETH/AAVE | 14 | 149.42 / 149.60 | -13.65 / -13.63 | 0.00 / 0.00 | 163.07 / 163.23 | 2.22% / 2.23% | -0.12% |
| 11053 | AERO/USDC | 65 | -17.98 / -18.67 | -30.56 / -31.24 | 0.00 / 0.00 | 12.58 / 12.57 | -3.151% / -3.28% | -3.68% |
| 322516 (Aerodrome) | | | 35.03 / 35.44 | | | | | |
| 9531724 (Aerodrome) | | | -89.33 / -92.39 | | | | | |
| 393412 (Aerodrome) | | | 12.17 / 14.23 | | | | | |

- **Up to 0.7% (#9227416, #7621937, #9742776):** read minutes apart.
- **#11053, 3.7%:** the same coin amounts. Revert's AERO price was 0.7% lower, and the result is a small difference of two large sums.
- **#322516, 1.2%:** not looked into further. The AERO amount is proven above.
- **#9531724, 3.4%:** its coin PRIME hardly trades, and the two programs price it differently.
- **#393412, 17%:** Revert counts $21.09 of rewards. The gauge owes 46.33 AERO, worth $19.04 when sold.
- Revert does not know the 2nd and 3rd Aerodrome contracts. The same token number exists there too, so it answers with another position. Those rows are left out.

### PancakeSwap on Base

| Token | Pair | Days | Against holding $, mine / Revert | Price loss | Fees | Rewards | Percent | Difference |
|---|---|---|---|---|---|---|---|---|
| 2164590 | WETH/cbBTC | 51 | 1.82 / 1.78 | -1.35 / -1.34 | 3.17 / 3.17 | 0.00 / -0.04 | 1.805% / 1.76% | 2.26% |
| 2190883 | USDC/ICNT | 9 | -0.01 / -0.02 | -0.02 / -0.02 | 0.00 / 0.00 | 0.00 / -0.01 | -34.654% / -43.37% | -30.45% |
| 2180244 | WETH/cbXRP | 28 | -1.22 / -1.29 | -3.36 / -3.36 | 2.14 / 2.14 | 0.00 / -0.07 | -2.471% / -2.61% | -5.17% |
| 2170274 | WETH/USDC | 44 | 0.00 / -0.07 | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / -0.07 | 0.008% / -0.16% | -105.06% |
| 699863 | WETH/USDT | 436 | -27.01 / -27.37 | -51.93 / -52.13 | 5.13 / 5.13 | 19.79 / 19.62 | -16.727% / -16.93% | -1.33% |

- Price loss and fees agree within a cent on four of five. **Revert also subtracts gas already spent**, I do not, and every answer says so. For #2170274 its records say $0.0715 of gas, for #2164590 $0.0406. That is the whole difference.
- **#699863, 1.3%:** 436 days old, CAKE claimed on the way. The price of the coins and of CAKE differs a little.

### BNB Chain

PancakeSwap:

| Token | Pair | Days | Against holding $, mine / Revert | Price loss | Fees | Rewards | Percent | Difference |
|---|---|---|---|---|---|---|---|---|
| 7927241 | WBNB/0xDa48237f | 5 | 0.34 / 0.20 | -0.00 / 0.04 | 0.34 / 0.31 | 0.00 / -0.16 | 0.073% / NaN% | 73.48% |
| 7754294 | USDT/INTCB | 52 | 43.55 / 43.94 | -2.74 / -2.38 | 33.80 / 33.87 | 12.49 / 12.45 | 8.913% / 8.99% | -0.89% |
| 7488927 | ASTER/USDT | 98 | -0.11 / -0.21 | -0.13 / -0.13 | 0.02 / 0.02 | 0.00 / -0.09 | -0.502% / -0.95% | -47.40% |

Uniswap:

| Token | Pair | Days | Against holding $, mine / Revert | Price loss | Fees | Rewards | Percent | Difference |
|---|---|---|---|---|---|---|---|---|
| 3022895 | ANTB/USDT | 3 | -0.02 / -0.04 | -0.02 / -0.02 | 0.01 / 0.01 | 0.00 / -0.03 | -0.202% / -0.49% | -58.76% |
| 3007104 | EDEN/USDT | 11 | -0.52 / -0.54 | -0.63 / -0.63 | 0.11 / 0.11 | 0.00 / -0.02 | -27.038% / -27.78% | -3.61% |
| 3021710 | ZEC/WBNB | 3 | 9.27 / 9.20 | -0.03 / -0.04 | 9.30 / 9.27 | 0.00 / -0.03 | 0.363% / 0.36% | 0.74% |

The large percentages are tiny amounts. The gap is the gas already spent, which Revert subtracts. By its own records: #7754294 $0.023, #7488927 $0.0979, #7927241 $0.1572, #3021710 $0.0293, #3022895 $0.027, #3007104 $0.0227. Without it, every total is within $0.40, or 0.9%.
#7754294 is that largest one: the price loss differs by $0.36, both programs read INTCB at slightly different prices. #7937955 is unknown to Revert.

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

### Aero (three of them staked)

| Token | Fees $, token / form 1 | Rewards $, token / form 1 | Against holding %, token / form 1 | Lower bound (raw) | Exact fee (raw) | Upper bound (raw) | Bounds hold it? |
|---|---|---|---|---|---|---|---|
| 9742776 | 11.11 / 11.11 | 0 / 0 | 0.328 / 0.328 | 3134158775731428 / 12742 / 26137782630019551196 | 3134158775731428 / 12742 / 26137782630019551196 | 3134158775731428 / 12742 / 26137782630019551196 | yes |
| 9227416 | 0 / 0 | 296.61 / 296.67 | 1.206 / 1.208 | 0 / 0 / 0 | 6860254286776647 / 9168005105918562 / 722885474541509053271 | 46654037148687595 / 56386028288066703 / 2632636906824805983273 | yes |
| 7621937 | 0 / 0 | 162.76 / 162.8 | 2.215 / 2.216 | 41682665046141410 / 689900354905540674 / 396669300803994239616 | 41682665046141410 / 689900354905540674 / 396669300803994239616 | 41682665046141410 / 689900354905540674 / 396669300803994239616 | yes |
| 6884192 | 0 / 0 | 1.95 / 1.95 | 0.834 / 0.834 | 500743632722594 / 1920 / 4739477378124423559 | 500743632722594 / 1920 / 4739477378124423559 | 500743632722594 / 1920 / 4739477378124423559 | yes |

### PancakeSwap on Base

| Token | Fees $, token / form 1 | Rewards $, token / form 1 | Against holding %, token / form 1 | Lower bound (raw) | Exact fee (raw) | Upper bound (raw) | Bounds hold it? |
|---|---|---|---|---|---|---|---|
| 2180244 | 2.14 / 2.14 | 0 / 0 | -2.477 / -2.477 | 0 / 0 / 0 | 703773524329605 / 1308699 / 0 | 807164517822573 / 1499202 / 0 | yes |
| 2190883 | 0.00196 / 0.00196 | 0 / 0 | -34.409 / -34.408 | 0 / 0 / 0 | 1213 / 2825126074178142 / 0 | 3582 / 8344849269459521 / 0 | yes |
| 2138510 | 6.7 / 6.7 | 0 / 0 | -0.005 / -0.005 | 0 / 0 / 0 | 0 / 6702491773328770112 / 0 | 0 / 6702491773328770112 / 0 | yes |
| 2164590 | 3.17 / 3.17 | 0 / 0 | 1.816 / 1.816 | 1024421371883891 / 3208 / 0 | 1025685010677188 / 3212 / 0 | 1030736357059942 / 3229 / 0 | yes |

### BNB Chain, Uniswap and PancakeSwap

| Token | Fees $, token / form 1 | Rewards $, token / form 1 | Against holding %, token / form 1 | Lower bound (raw) | Exact fee (raw) | Upper bound (raw) | Bounds hold it? |
|---|---|---|---|---|---|---|---|
| 3022895 | 0.006973 / 0.006973 | 0 / 0 | -0.18 / -0.18 | 20896905392391 / 3682942381739257 / 0 | 20896905392391 / 3682942381739257 / 0 | 20896905392391 / 3682942381739257 / 0 | yes |
| 3007104 | 0.1087 / 0.1087 | 0 / 0 | -27.038 / -27.038 | 0 / 0 / 0 | 833731703752356723 / 62308060190050384 / 0 | 1000136818288066112 / 75227835969540167 / 0 | yes |
| 7937955 | 0.1617 / 0.1617 | 0 / 0 | -0.863 / -0.863 | 57308461018032888 / 106867700314138183990 / 0 | 75192850200442616 / 136030246385708754368 / 0 | 75192850200442616 / 136030246385708754368 / 0 | yes |

#7927241 and #7939823 gave no result: new coins, and the price at the end of the entry block does not fit the amounts put in. Likely the price moved in that same block, not proven. The program refuses such a request instead of guessing.

The third number of a bound is the reward counter. For staked positions the wide bounds of #9227416 would be an honest but useless answer; there the ticks were really in use, so the answer was exact.
#2145338 gave no result: it has more than 60 changes, and the free nodes refused.

## Failures found on the way, and what became of them

- Two of 18 positions, both with a long history (#105555, #3186402), ended in exit 1: the free nodes refused under load. Now busy nodes rest, nodes without old state are skipped, and whole-block receipts stand in for refused logs. Both answered afterwards.
- #3522635 still ran out of time, three tests at once. Such a request now gets everything but the comparison since entry, and says to use "since". With "since 2026-12-01" it worked.
- Positions with more than 60 changes (#2632181, #2470965) get no comparison since entry, for the same reason and with the same advice.
- A time before Base existed crashed the program. It now says that the pool did not exist yet.

## BNB Chain without a key

The free nodes have too little old state or refuse under load. "Since entry" came back as NOT ENOUGH DATA for all four positions tried (#7754294, #7488927, #3021710, #3022895). With a free Alchemy key all four gave a full answer at HIGH confidence.

That key allows 300 units a second, and one answer used 5,400 to 6,600. With checks running beside it, two answers came back without the comparison. The search for the entry now asks about a third less: 3,700 to 5,400 units, the same changes found on four positions with 2 to 28 changes. Four requests at the same time then all got a full verdict, in 7.9 to 10.4 seconds.

## Speed

Seven positions, one after the other, from this container: 2.9 to 6.2 seconds. Three at once on 1,000-day-old positions: up to 13.4 seconds. The program gives up at 13.5 seconds of network time.

Step 3, Base, staked and unstaked: 4.3 to 8.4 seconds. BNB Chain with the key: 3.1 seconds alone, up to 10.4 with four at once. With free nodes only: 10.7 seconds, without the comparison since entry.

## The shop, rehearsed on this machine

With a throwaway wallet that was never funded, and a stand-in that says "registered". No payment was made. The container image was built on Render for the first time, on 2026-12-26 at 05:34 UTC, and started.

| Check | Result |
|---|---|
| Wallet not registered | 503, no bill |
| Open | 402 with a bill of our wallet, by our own check and by Quiet Bill's |
| Payment header of 8, 20 and 30 kB | reaches the shop |
| Payment header of 40 kB, body of 20 kB | 400 and 413 |
| 120 requests at once from one visitor | 18 bills, 102 times 429 |
| Shop process killed | visitors get 503, open again within 10 seconds |
| nginx killed | everything ends, so that the host starts the container again |
| The sold command reads the wallet, writes a file, starts a shell | refused, all three |
| `$(id)`, backticks and `; cat` in a request | read as unknown words |
| Five requests at once, two at a time | all answered, 3.6 to 15.1 seconds |
| Backup, opened again | same key; with a wrong password it does not open |
| Memory | 206 MB idle, about 100 MB more for each answer |

## The shop, live

https://stay-or-leave-jjn7.onrender.com, 2026-12-26, 05:52 to 05:58 UTC. **No purchase has been made yet**, so paying and collecting an answer through the public address is not tested by us.

| Check | Result |
|---|---|
| Registration | two transactions, both successful, blocks 141547703 and 141547705, 0.0000162 BNB together |
| Quiet Bill's own check of the public address | our bill, price, uses and wallet right |
| Payment header of 8, 16 and 30 kB through Render | reaches our proxy (tried while the shop was still closed) |
| 90 requests over one connection | 16 bills, 74 times 429 |
| The same with a faked `X-Forwarded-For` or `True-Client-IP` in each | 12 and 11 bills, the rest 429 |
| The same with a faked `CF-Connecting-IP` | all refused with 403 before they reach us |
| 90 requests from many addresses at once | 90 bills |
| The sold command on the server | full answers: Base 5.6 s, BNB Chain 3.6 s |
| Check of the public address by the server | first one at 05:56:21: 402 with our bill |
| Wallet after three restarts | same address |
| Memory | 147 MB at most in the first minutes, 512 MB there are |
