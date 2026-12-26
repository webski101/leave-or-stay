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

## 2026-12-26, building the other exchanges

6. **A staked Slipstream token shows moving fee counters.**
   The position manager's `positions()` gives a live fee growth for staked tokens. The search for changes took every block for a change: `more than 60 changes`.
   Fix: while a token is staked, only its liquidity, owed coins and staking mark count.

7. **Aero's `IncreaseLiquidity` event is not Uniswap's.**
   It has two more fields, so another topic. The deposit was not found in the log of its own block.
   Fix: look for both.

8. **The same token number exists up to four times on Aerodrome.**
   Each generation of contracts counts from 1. Revert answers for #5353781 with a position from another generation.
   Fix: look in all of them, and ask when more than one is live.

9. **A token inside a gauge is not always staked.**
   Aerodrome #1755206 was sent there by a plain transfer. `earned()` reverts, and a sum by hand gives 57 AERO that nobody can get.
   Fix: ask the gauge for the staking time, and refuse when there is none.

10. **PancakeSwap's `pendingCake()` can be behind.**
    It leaves out the time since the pool was last touched.
    Fix: simulate `harvest()` instead.

11. **BNB Chain history, again.**
    `echo "bnb pancakeswap #7754294" | node src/cli.ts` ended in exit 1 after 13.5 s: `bsc-rpc.publicnode.com Archive requests require a personal token`, `bsc-mainnet.public.blastapi.io Your request has been rate-limited`.
    Fix, in part: the search for the entry now stops 3.5 s earlier, and the rest of the answer is delivered with that part unknown. With a free Alchemy key in `STAYLEAVE_RPC_BNB` the same request takes 3.8 s and gives a full answer.

12. **Coins without a readable symbol.**
    On BNB Chain many symbols are not in plain letters. They came out as `?`, and `in 5 ?` was refused: `"?" is not a coin symbol`.
    Fix: such a coin is called by the start of its address, and addresses can be typed.

13. **A free archive key runs dry with two requests at once.**
    Alchemy: `Your app has exceeded its compute units per second capacity`. One answer asked for up to 6,600 units, the free plan gives 300 a second.
    Fix: fewer probes per round in the search for the entry. Four at once work now.

14. **Aero changed its early-unstaking penalty from 7 to 70 to 150 blocks.**
    Using today's value for old unstakings left out a reward that had been paid (Aero #11053).
    Fix: read `effectivePenaltyConfig` at the block of the unstaking.

## 2026-12-26, preparing the shop

15. **`quietbill sell` opens for a wallet that is not registered in the pool.**
    With a fresh wallet it printed `Open: ... leads here, buyers get your bill.` and handed out 402 bills, although `quietbill setup` said `registered: false`.
    Fix: the start script asks `setup --json` first and answers 503 until the wallet is registered.

16. **nginx could not open its log in the container script.**
    `open() "/dev/stderr" failed (13: Permission denied)`: the pipe belongs to root, nginx runs as a normal user.
    Fix: send all output through a pipe of the normal user, `exec > >(cat) 2>&1`.

17. **Render could not read a private repository.**
    `POST /v1/services` -> 400 `passed in repository URL is invalid or unfetchable`.
    Fix: give Render's GitHub app access to it, or make it public. It is public now.

18. **`quietbill setup --send` made two transactions where its text speaks of one registration.**
    `setup` said `registers this address in the pool's keystore, about 0.0000175 BNB`. Sent were 0x5eabb0e1... and 0x620ec08e..., together 0.0000162 BNB, so the price was right. Right after them it still said `registered: false`; the shop opened less than 30 seconds later.
    Fix: none needed, the start script asks again until it says `true`.

19. **The container did not stop cleanly.**
    `[FATAL tini (1)] Unexpected error when forwarding signal: 'Operation not permitted'` at each new deploy: tini ran as root without the right to signal processes of the normal user.
    Fix: start tini as that same user. The next deploy will show whether it is gone.
