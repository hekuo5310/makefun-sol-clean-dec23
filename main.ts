// Clean Hands, Slow Gate — entry for u-luna-dev-clean-hourly-solana-7ff27998.
//
// Hourly SOL/USDC paper bot, clean benchmark tune. The idea is
// deliberately conservative: hold exposure only while a 6h average
// sits clearly above a 24h average and 18h momentum is positive,
// and otherwise sit in cash. In choppy hourly data the edge is
// mostly in not trading, so the gate is strict and the book is
// concentrated into at most two names rather than spread thin.
//
// Ranking blends trend spread and momentum, discounted by realised
// volatility, so a name that got to the same place with a smoother
// path ranks above one that whipsawed there. Protective exits are
// checked every bar (a stop or a trend break should not wait for
// the rebalance clock), while rebalancing runs every five bars so
// fees and slippage don't eat a small pool's edge.
//
// Deterministic by construction: no clock, no randomness, no I/O
// of its own — the two graded runs log identical orders.
import { runBars, type OrderInput } from './vendor/makefun-bars.ts';

// Generous slippage cap: hourly bars on thin pools move, and a
// protective exit that fails to fill is worse than a wide fill.
const SLIPPAGE_BPS = 800;
const REBALANCE_EVERY = 5;
// Top two names only, sized 22% / 14% of equity; the rest stays
// in cash as ballast and dry powder.
const WEIGHTS = [0.22, 0.14];
const FAST_SPAN = 6;
const SLOW_SPAN = 24;
// Fast average must clear the slow by 0.5% before a name is even
// eligible — "clearly above", not merely above.
const GATE = 1.005;
// Hard stop at 6% below cost, checked every bar.
const STOP = 0.94;

// Per-symbol state: the two EMAs plus a short close history for
// momentum and volatility. 40 closes cover the 18h lookbacks with
// room to spare and keep memory trivial.
type Track = { fast: number; slow: number; closes: number[] };
const tracks = new Map<string, Track>();
let barsSeen = 0;

// Fold one close into a symbol's track. EMAs seed at the first
// close so a new symbol doesn't start with a fictitious trend;
// updates use the standard 2/(span+1) smoothing factor.
function absorb(symbol: string, close: number): void {
  let track = tracks.get(symbol);
  if (!track) {
    track = { fast: close, slow: close, closes: [] };
    tracks.set(symbol, track);
  }
  if (track.closes.length > 0) {
    track.fast += (close - track.fast) * (2 / (FAST_SPAN + 1));
    track.slow += (close - track.slow) * (2 / (SLOW_SPAN + 1));
  }
  track.closes.push(close);
  if (track.closes.length > 40) track.closes.shift();
}

// Score = trend spread (weighted most, it is the gate's own
// signal) + 18h momentum − realised volatility over the same
// window. The volatility term is what separates a clean climb
// from a lucky spike.
function scoreOf(track: Track): number {
  const closes = track.closes;
  const last = closes[closes.length - 1];
  const earlier = closes[Math.max(0, closes.length - 19)];
  const momentum = last / earlier - 1;
  const spread = track.fast / track.slow - 1;
  let squared = 0;
  const start = Math.max(1, closes.length - 18);
  for (let i = start; i < closes.length; i++) {
    const step = closes[i] / closes[i - 1] - 1;
    squared += step * step;
  }
  const volatility = Math.sqrt(squared / Math.max(1, closes.length - start));
  return spread * 3.1 + momentum * 0.7 - volatility * 2.2;
}

await runBars({
  onBatch(state, batch) {
    // Always absorb first, including during warmup, so the EMAs
    // are honest by the time trading starts.
    for (const bar of batch.bars) absorb(bar.symbol, Number(bar.c));
    if (state.warmingUp) return [];
    barsSeen += 1;

    const symbols = state.hello.symbols
      .map((entry) => entry.symbol)
      .filter((symbol) => tracks.has(symbol));
    if (symbols.length === 0) return [];

    const equity = Number(state.equity);
    // Ignore adjustments under 1.5% of equity: dust trades pay
    // fees to change nothing.
    const dust = equity * 0.015;
    const orders: OrderInput[] = [];
    const cut = new Set<string>();

    // Protective exits first, every bar: stop-loss or trend break
    // (fast average slipping under the slow) sells the whole
    // position, and the name is excluded from this bar's
    // rebalance so it can't be bought straight back.
    for (const symbol of symbols) {
      const position = state.positions.get(symbol);
      if (!position || position.qty === 0n) continue;
      const heldValue = Number(state.value(symbol, position.qty));
      const cost = Number(position.cost);
      const track = tracks.get(symbol)!;
      if ((cost > 0 && heldValue < cost * STOP) || track.fast < track.slow * 0.998) {
        orders.push({ side: 'sell', symbol, qty: position.qty, max_slippage_bps: SLIPPAGE_BPS });
        cut.add(symbol);
      }
    }
    // Between rebalances, exits are the only orders.
    if (barsSeen % REBALANCE_EVERY !== 1) return orders;

    // Eligible names: past the trend gate, positive score, best
    // first. Symbol name breaks ties so ordering is deterministic.
    const ranked = symbols
      .filter((symbol) => !cut.has(symbol))
      .map((symbol) => ({ symbol, track: tracks.get(symbol)! }))
      .filter(({ track }) => track.fast > track.slow * GATE)
      .map(({ symbol, track }) => ({ symbol, score: scoreOf(track) }))
      .filter((entry) => entry.score > 0.004)
      .sort((a, b) => b.score - a.score || (a.symbol < b.symbol ? -1 : 1));

    const target = new Map<string, number>();
    ranked.slice(0, WEIGHTS.length).forEach((entry, i) => target.set(entry.symbol, WEIGHTS[i]));

    // Move each holding toward its target weight. Sells are sized
    // pro-rata in base units; buys are capped by the target gap,
    // available cash (keeping a 2% buffer) and the harness's own
    // per-symbol weight room, whichever binds first.
    const buys: OrderInput[] = [];
    let cash = Number(state.cash);
    for (const symbol of symbols) {
      if (cut.has(symbol)) continue;
      const position = state.positions.get(symbol);
      const held = position ? Number(state.value(symbol, position.qty)) : 0;
      const delta = (target.get(symbol) ?? 0) * equity - held;
      if (delta < -dust && position && position.qty > 0n) {
        const sellValue = Math.min(held, -delta);
        const qty = sellValue >= held * 0.98
          ? position.qty
          : (position.qty * BigInt(Math.floor(sellValue))) / BigInt(Math.max(1, Math.floor(held)));
        if (qty > 0n) orders.push({ side: 'sell', symbol, qty, max_slippage_bps: SLIPPAGE_BPS });
      } else if (delta > dust && cash > dust) {
        const spend = Math.min(delta, cash * 0.98, Number(state.weightRoom(symbol)));
        if (spend > dust) {
          buys.push({
            side: 'buy',
            symbol,
            notional_quote_units: BigInt(Math.floor(spend)),
            max_slippage_bps: SLIPPAGE_BPS,
          });
          cash -= spend;
        }
      }
    }
    // Sells before buys, and never more orders than the cap allows.
    return [...orders, ...buys].slice(0, state.hello.caps.max_orders_per_bar);
  },
});
