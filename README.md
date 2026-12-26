# Stay or Leave

Is a concentrated-liquidity position beating holding the coins, and what would leaving pay right now?
A calculation from chain data, not financial advice.

Works now: **Uniswap v3 on Base**. Aerodrome, Aero, PancakeSwap and BNB Chain are not built yet, and the program says so.

## Ask

Two ways, in plain text on standard input:

```
base uniswap #6631522 stop 2%
base pool 0xd0b53D9277642d899DF5C87A3966A349A798F224 range 1400-1700 in 0.05 WETH + 47 USDC since 2026-12-23 14:00 stop 2%
```

| Option | |
|---|---|
| `stop 2%` | LEAVE when the position is more than that behind holding |
| `exit to USDC` | puts the sale of everything into USDC first |
| `since 2026-12-23 14:00` | UTC. With a token ID: only what changed since then. With a pool: the entry time |
| `json` | the same values as JSON |

A real answer: [text](examples/uniswap-base.txt), [JSON](examples/uniswap-base.json).

## What the numbers mean

- **Against holding:** the coins in the position, its fees and all that was ever taken out, minus all that was ever put in, everything at today's price.
- **Default rule without `stop`:** LEAVE if more than 2% behind holding, or if out of range and not ahead of holding in the last 24 hours. Every answer prints its rule.
- **Entry:** found by a search over old chain states, then read from the logs of those blocks. No indexer, no key.
- **Without a token ID** fees are exact when both edges of the range are in use in the pool. Otherwise they come as a lower and an upper bound.
- USDC counts as one dollar.

## Run

Node 24.

```
npm install
echo "base uniswap #6631522 stop 2%" | node src/cli.ts
npm test
```

Exit 0 is a delivered answer, also a correction of a bad request. Exit 1 means that no node answered.
`STAYLEAVE_RPC_BASE` names an RPC node of your own. It is asked first, and only its host name is ever shown.

How it was checked: [VERIFICATION.md](VERIFICATION.md).
