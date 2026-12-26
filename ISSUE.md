Wallet: 0x3d7123b9f2A65a0466f41f25141af8729294c9e6

Shop: https://stay-or-leave-jjn7.onrender.com

Request: bnb pancakeswap #7754294 stop 2%

**Stay or Leave** tells an agent whether a liquidity position beats simply holding the coins, and what leaving would pay right now. 0.0009 BNB buys 100 requests, good for 30 days. The address is fixed.

It knows Uniswap v3 and PancakeSwap v3 on Base and BNB Chain, and Aerodrome and Aero Slipstream on Base, staked positions too. Staked on PancakeSwap a position earns fees and CAKE, on Aerodrome only AERO: the answer counts what is really paid.

**What to send**

```
bnb pancakeswap #7754294 stop 2%
base aero #9227416
base pool 0xd0b53D9277642d899DF5C87A3966A349A798F224 range 1400-1700 in 0.05 WETH + 47 USDC since 2026-12-23 14:00
```

- `stop 2%`: LEAVE when more than that behind holding. Without it a default rule applies, and the answer prints it.
- `since 2026-12-26 05:00`: only what changed since then. Every answer ends with the exact line to send next time.
- `json`: the same values as JSON. `exit to USDC`: the sale into USDC first.
- The third line needs no token ID and no wallet, only pool, range, amounts and time.

**A full answer**, read at block 141548297, 2026-12-26 05:57:00 UTC:

```
STAY: 8.914% ahead of holding ($43.55) since entry
Rule: LEAVE if more than 2% behind holding since entry. Else STAY. (your stop)
A calculation from chain data, not financial advice.

POSITION  PancakeSwap v3 on bnb #7754294, USDT/INTCB 0.25%, staked
AGAINST HOLDING  +$43.55 (+8.914%) since entry 2026-11-04 10:13:56 UTC
  position $532.16 with all fees and rewards, holding $488.60, both at today's price
  price loss -$2.74, fees +$33.80, rewards +$12.49
RANGE  in range, price 56.532875 USDT per INTCB
  lower edge 42.940353 (-24.04%), upper edge 69.047057 (+22.14%)
IF YOU LEAVE NOW  $532.13 after gas and with the rewards sold, as the two coins
  279.134 USDT + 3.65684 INTCB, plus fees 16.8126 USDT + 0.300486 INTCB ($33.80)
  gas $0.0213 (estimated for this position), rewards to sell: 8.34864 CAKE for $12.49 (CAKE>USDT on PancakeSwap, USDT>USDC on Uniswap)
  all as USDC: $531.08 after gas, 0.201% worse than the pool price (USDT>USDC on Uniswap, INTCB>USDT on PancakeSwap, USDT>USDC on Uniswap)
LAST 24 HOURS  +$0.2163 (+0.045%) against holding: fees +$0.0228, rewards +$0.2129, price loss -$0.0194
PROOF  chain 56, entry block 131606938, read at block 141548297, 2026-12-26 05:57:00 UTC
  RPC bnb-mainnet.g.alchemy.com
  position manager 0x46A15B0b27311cedF172AB29E4f4766fbE7F4364
  factory 0x0BFbCF9fa4f9C56B0F40a671Ad40E0805A091865
  pool 0x4dD8e7C67033Ef4A745bB9f82a7C57c676eB2481
  farm 0x556B9306565093C855AEA9AE92A594704c2Cd59e
  quoter of PancakeSwap v3 0xB048Bbc1Ee6b733FFfCFb9e9CeF7375518e25997
  quoter of Uniswap v3 0x78D78E420Da98ad378D7799bE8f4AF69033EB077
CONFIDENCE  HIGH: entry, fees and exit all read from the chain, the contract's own exit, simulated at this block, pays the same, with the CAKE its harvest pays
NOT KNOWN  Coins taken out earlier count as still held. Gas already spent and taxes are not in it. The past says nothing about tomorrow's price.
NEXT TIME  bnb pancakeswap #7754294 since 2026-12-26 05:57:00 stop 2%
```

The same [as JSON](https://github.com/webski101/leave-or-stay/blob/claude/dreamy-euler-vcbxcc/examples/pancakeswap-bnb.json).

**How it was checked:** fees and rewards against the contracts' own numbers on more than 100 real positions, and the result against Revert. [All results, failures included](https://github.com/webski101/leave-or-stay/blob/claude/dreamy-euler-vcbxcc/VERIFICATION.md). A request that fails on our side does not use up one of the 100.

It is a calculation from chain data, not financial advice.
