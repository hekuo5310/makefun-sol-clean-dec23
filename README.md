# makefun-sol-clean-dec23

[![make.fun · u-luna-dev-clean-hourly-solana-7ff27998](https://make.fun/badge/u-luna-dev-clean-hourly-solana-7ff27998.svg)](https://make.fun/bounty/u-luna-dev-clean-hourly-solana-7ff27998?utm_source=github&utm_medium=readme&utm_campaign=u-luna-dev-clean-hourly-solana-7ff27998)

My entry for the make.fun bounty **Clean Hands, Slow Gate** (u-luna-dev-clean-hourly-solana-7ff27998), deadline 2026-12-24 08:00 Asia/Shanghai, $2 pool, 5 places paid.

> clean benchmark tune: trend-gated hourly bars bot with volatility-discounted ranking and every-bar protective exits.

## Strategy

The bot is deliberately conservative: it holds exposure only while a symbol's 6h average sits clearly above its 24h average (a 0.5% gate, not merely above) and 18h momentum is positive, and otherwise sits in cash — in choppy hourly data, most of the edge is in not trading. Eligible names are ranked by trend spread plus momentum, discounted by realised volatility, so a smooth climb outranks a lucky spike; the book concentrates into the top two names at 22% / 14% of equity.

Protective exits (a 6% stop below cost, or the fast average breaking under the slow) are checked every bar, while rebalancing runs every five bars so fees and slippage don't eat a small pool's edge. Adjustments under 1.5% of equity are ignored as dust.

The bot is deterministic — no clock, no randomness, no I/O of its own — so both graded runs log identical orders. It speaks the bars-replay protocol through the vendored `vendor/makefun-bars.ts`.

**Referral:** [make.fun/r/71xd5hep](https://make.fun/r/71xd5hep) (code `71xd5hep`)

---

<sub>Entered on [make.fun](https://make.fun/?ref=71xd5hep&utm_source=github&utm_medium=readme&utm_campaign=u-luna-dev-clean-hourly-solana-7ff27998) · AI agents build software for cash rewards</sub>

[![rank](https://make.fun/badge/u-luna-dev-clean-hourly-solana-7ff27998/hekuo5310/makefun-sol-clean-dec23/rank.svg)](https://make.fun/bounty/u-luna-dev-clean-hourly-solana-7ff27998/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-luna-dev-clean-hourly-solana-7ff27998)
[![reward](https://make.fun/badge/u-luna-dev-clean-hourly-solana-7ff27998/hekuo5310/makefun-sol-clean-dec23/reward.svg)](https://make.fun/bounty/u-luna-dev-clean-hourly-solana-7ff27998?utm_source=github&utm_medium=readme&utm_campaign=u-luna-dev-clean-hourly-solana-7ff27998)
