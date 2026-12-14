// Points, callout and lesson tag for one chart. Runs on the server so scores can't be typed in.
import { HIST, PLAY, DOWN_AT, UP_AT, bestReturn, type Candle } from './picker.ts';

export type Trade = { buy: number | null; sell: number | null }; // indexes into the 60 play candles
export type Result = {
  points: number; callout: string; r: number | null; B: number;
  best: { buy: number; sell: number }; end: number; tag: string;
};

/** Best buy-then-later-sell on closes, as play indexes. */
export function bestTrade(play: Candle[]) {
  let lo = 0, best = { buy: 0, sell: 0, r: -1 };
  for (let i = 0; i < play.length; i++) {
    if (play[i].c < play[lo].c) lo = i;
    const r = play[i].c / play[lo].c - 1;
    if (r > best.r) best = { buy: lo, sell: i, r };
  }
  return best;
}

export function score(candles: Candle[], t: Trade): Result {
  const play = candles.slice(HIST, HIST + PLAY);
  const B = bestReturn(play), bt = bestTrade(play);
  const end = play[PLAY - 1].c / play[0].c - 1;
  const base = { B, best: { buy: bt.buy, sell: bt.sell }, end, tag: lessonTag(candles) };

  if (t.buy === null || t.buy < 0 || t.buy >= PLAY) {
    if (end <= DOWN_AT) return { ...base, points: 50, callout: 'DODGED', r: null };
    if (end >= UP_AT) return { ...base, points: 10, callout: 'MISSED IT', r: null };
    return { ...base, points: 25, callout: 'SAT OUT', r: null };
  }
  const sell = t.sell === null || t.sell < t.buy || t.sell >= PLAY ? PLAY - 1 : t.sell;
  const r = play[sell].c / play[t.buy].c - 1;
  let points = 0, callout = 'EXIT LIQUIDITY';
  if (r >= 0.8 * B && r >= 0.25) { points = 100; callout = 'TOP TICK'; }
  else if (r >= 0.5 * B && r >= 0.25) { points = 75; callout = 'SNIPER'; }
  else if (r >= 0.25) { points = 50; callout = 'CLEAN EXIT'; }
  else if (r >= -0.05) { points = 25; callout = 'PAPER HANDS'; }
  else if (r > -0.8) { points = 10; callout = 'BAGHOLDER'; }
  return { ...base, points, callout, r };
}

/** One factual tag about what the chart showed. Never a prediction. */
export function lessonTag(candles: Candle[]): string {
  const play = candles.slice(HIST, HIST + PLAY);
  const pk = play.reduce((m, k, i) => (k.h > play[m].h ? i : m), 0);
  const end = play[PLAY - 1].c / play[0].c - 1;
  const fromPeak = play[PLAY - 1].c / play[pk].h - 1;
  const vol = (a: number, b: number) => play.slice(a, b).reduce((s, k) => s + k.v, 0) / Math.max(1, b - a);
  // a single candle that jumped 30%+
  const spike = play.some((k) => k.o > 0 && k.c / k.o - 1 >= 0.3);
  // the peak candle left a long upper wick (sellers waiting)
  const p = play[pk], body = Math.abs(p.c - p.o), wick = p.h - Math.max(p.o, p.c);
  const longWick = wick > 2 * Math.max(body, p.h * 0.005);
  // volume before the peak vs after it
  const faded = pk > 5 && pk < PLAY - 5 && vol(pk, PLAY) < 0.5 * vol(Math.max(0, pk - 10), pk);
  const histHigh = Math.max(...candles.slice(0, HIST).map((k) => k.h));
  const heldBreakout = play[PLAY - 1].c > histHigh && fromPeak > -0.15;
  const bigDrop = play.some((k) => k.o > 0 && k.c / k.o - 1 <= -0.2);

  if (fromPeak <= -0.4 && faded) return 'VOLUME FADED';
  if (fromPeak <= -0.4 && longWick) return 'LONG WICK';
  if (end <= -0.3 && !bigDrop) return 'SLOW BLEED';
  if (fromPeak <= -0.4) return 'FELL FROM PEAK';
  if (spike && fromPeak <= -0.2) return 'VERTICAL SPIKE';
  if (heldBreakout) return 'HELD THE BREAKOUT';
  if (spike) return 'VERTICAL SPIKE';
  if (faded) return 'VOLUME FADED';
  return 'CHOPPY';
}
