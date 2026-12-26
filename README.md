# Stay or Leave

Is a concentrated-liquidity position beating holding the coins, and what would leaving pay right now?
A calculation from chain data, not financial advice.

| | Base | BNB Chain |
|---|---|---|
| Uniswap v3 | yes | yes |
| PancakeSwap v3, also staked | yes | yes |
| Aerodrome Slipstream (three generations), also staked | yes | not there |
| Aero Slipstream, also staked | yes | not there |

BNB Chain needs an archive node of your own, a free Alchemy key is enough, for the comparison since entry (`STAYLEAVE_RPC_BNB`). With the free nodes that part came back as unknown every time so far, and the last 24 hours sometimes. Range, fees, exit value and a "since" of a few hours work.
Anything else, such as Uniswap v4 or another chain, is refused with a clear sentence.

## Ask

Two ways, in plain text on standard input:

```
base uniswap #6631522 stop 2%
base aerodrome #396117
bnb pancakeswap #7754294 since 2026-12-26 03:00
base pool 0xd0b53D9277642d899DF5C87A3966A349A798F224 range 1400-1700 in 0.05 WETH + 47 USDC since 2026-12-23 14:00 stop 2%
```

| Option | |
|---|---|
| `0.05 WETH` | a coin by symbol, or by address when the symbol is not in plain letters or is there twice |
| `stop 2%` | LEAVE when the position is more than that behind holding |
| `exit to USDC` | puts the sale of everything into USDC first |
| `since 2026-12-23 14:00` | UTC. With a token ID: only what changed since then. With a pool: the entry time |
| `staked` | only without a token ID, for Aerodrome and Aero: the position is staked in the gauge |
| `json` | the same values as JSON |

Real answers: Uniswap ([text](examples/uniswap-base.txt), [JSON](examples/uniswap-base.json)), Aero staked ([text](examples/aero-base.txt), [JSON](examples/aero-base.json)), Aerodrome staked ([text](examples/aerodrome-base.txt), [JSON](examples/aerodrome-base.json)), PancakeSwap staked ([text](examples/pancakeswap-base.txt), [JSON](examples/pancakeswap-base.json)). On BNB Chain: PancakeSwap staked ([text](examples/pancakeswap-bnb.txt), [JSON](examples/pancakeswap-bnb.json)), Uniswap ([text](examples/uniswap-bnb.txt), [JSON](examples/uniswap-bnb.json)).

## What the numbers mean

- **Against holding:** the coins in the position, its fees and all that was ever taken out, minus all that was ever put in, everything at today's price.
- **Default rule without `stop`:** LEAVE if more than 2% behind holding, or if it earns nothing now (out of range) and is not ahead of holding in the last 24 hours. On Aerodrome and Aero, staked in a gauge without rewards counts as earning nothing too. Every answer prints its rule.
- **Staked on Aerodrome or Aero:** AERO, and no swap fees. **Staked on PancakeSwap:** swap fees and CAKE.
- **Rewards** are worth what selling that exact amount would bring now, by the exchanges' own quoters.
- **Aerodrome numbers repeat** between the generations. When several live positions have the number, the answer asks which one is meant (`aerodrome-1`, `aerodrome-2`, `aerodrome-3`).
- **Entry:** found by a search over old chain states, then read from the logs of those blocks. No indexer, no key.
- **Without a token ID** fees are exact when both edges of the range are in use in the pool. Otherwise they come as a lower and an upper bound.
- USDC counts as one dollar, on BNB Chain USDT too.

## Run

Node 24.

```
npm install
echo "base uniswap #6631522 stop 2%" | node src/cli.ts
npm test
```

Exit 0 is a delivered answer, also a correction of a bad request. Exit 1 means that no node answered.
`STAYLEAVE_RPC_BASE` and `STAYLEAVE_RPC_BNB` name RPC nodes of your own. They are asked first, and only their host names are ever shown.

## The shop

[Quiet Bill](https://github.com/nobosslab/quietbill) sells it: one payment, 100 requests. `service/` and the `Dockerfile` hold all of it, `render.yaml` says how it is hosted.

| File | |
|---|---|
| `service/offer` | price, text and command. Fixed while the shop is open |
| `service/start` | starts everything. No bill is handed out before the wallet is registered in the pool |
| `service/nginx.conf` | headers up to 32 kB, 2 requests a second for each visitor, 20 for all, no visitor addresses in the log |
| `service/stay-or-leave` | runs one request: two at a time, no right to read the wallet, write files or start a shell |
| `service/watch.mjs` | every 5 minutes: does the public address answer 402 with our bill? Every 6 hours: does the sold command give a full answer on both chains? Written to `/data/checks.log` |
| `service/backup` | prints the wallet folder, locked with a password |

The disk holds the only copy of the wallet. **Run `backup` in the host's shell after opening and after sales**: the keys to money received are in that folder, and the wallet key alone does not bring them back.

How it was checked: [VERIFICATION.md](VERIFICATION.md).
