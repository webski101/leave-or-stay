# Friction log

Only problems that really happened, with the command, the error and the fix. Times are UTC.

## 2026-12-26, reading and checking facts (before any Quiet Bill command was run)

1. **Base blocks now take 0.2 s, not 2 s.**
   `eth_getBlockByNumber` on block 75320018 and block 75210029 (109,989 blocks apart) gave timestamps only 21,998 s apart.
   A first archive test that assumed 2 s per block therefore looked at the wrong dates.
   Fix: find a block by searching on its timestamp, never by dividing by a block time.

2. **Free archive state on BNB Chain is scarce.**
   `eth_call` (WBNB `totalSupply`) at a block one day old:
   `bsc-dataseed.bnbchain.org` -> `missing trie node`;
   `bsc-rpc.publicnode.com` -> `Archive requests require a personal token`;
   `bsc.drpc.org` -> `You reached Public endpoint rate limit`.
   Only `bsc-mainnet.public.blastapi.io` answered (1, 3 and 30 days back), and it often returns HTTP 429.
   Fix: open. Retry with a pause, or use a free key from an RPC provider.

3. **Public nodes limit `eth_getLogs` too much to read a position's history.**
   `base-rpc.publicnode.com` -> `exceed maximum block range: 50000` (under 3 hours of Base);
   `base.drpc.org` -> `ranges over 100 blocks are not supported on free plan`.
   Fix: find the entry block by searching archive state for the token ID, then read logs of single blocks only.

4. **Aero's addresses are not where one looks first.**
   `https://docs.aero.xyz` does not resolve, and `https://aerodrome.finance/security` is empty without JavaScript.
   Fix: `https://app.aero.xyz/docs/security/`, rendered in a browser.

5. **`mainnet.base.org` refuses `eth_getLogs` even for one block.**
   Error: `{"code":-32011,"message":"request limit reached"}` with HTTP 429, on the first call.
   Fix: `eth_getBlockReceipts` of the same block works there and holds the same logs.
