// Points, callout and lesson tag for one chart. Runs on the server so scores can't be typed in.
import { HIST, PLAY, DOWN_AT, UP_AT, bestReturn, type Candle } from './picker.ts';

export type Trade = { buy: number | null; sell: number | null }; // indexes into the 60 play candles
export type Result = {
  points: number; callout: string; r: number | null; B: number;
  best: { buy: number; sell: number }; end: number; tag: string;
  worst: number | null; // play index of the lowest close after my buy (the worst place to sell)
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
  const base = { B, best: { buy: bt.buy, sell: bt.sell }, end, tag: lessonTag(candles), worst: null as number | null };

  // Never bought: it went up without you = 0, otherwise staying out was right = 50.
  if (t.buy === null || t.buy < 0 || t.buy >= PLAY) {
    if (end > 0) return { ...base, points: 0, callout: 'MISSED IT', r: null };
    return { ...base, points: 50, callout: 'DODGED', r: null };
  }
  const sell = t.sell === null || t.sell < t.buy || t.sell >= PLAY ? PLAY - 1 : t.sell;
  for (let i = t.buy; i < PLAY; i++) if (base.worst === null || play[i].c < play[base.worst].c) base.worst = i;
  const r = play[sell].c / play[t.buy].c - 1;
  let points = 0, callout = 'EXIT LIQUIDITY';
  if (r >= 0.8 * B && r >= 0.25) { points = 100; callout = 'TOP TICK'; }
  else if (r >= 0.5 * B && r >= 0.25) { points = 75; callout = 'SNIPER'; }
  else if (r >= 0.25) { points = 50; callout = 'CLEAN EXIT'; }
  else if (r >= -0.05) { points = 25; callout = 'PAPER HANDS'; }
  else if (r > -0.8) { points = 10; callout = 'BAGHOLDER'; }
  return { ...base, points, callout, r };
}

/** One factual tag about what the chart did. Never a prediction. Decided by the overall move first. */
export function lessonTag(candles: Candle[]): string {
  const play = candles.slice(HIST, HIST + PLAY);
  const first = play[0].c, last = play[PLAY - 1].c;
  const pk = play.reduce((m, k, i) => (k.h > play[m].h ? i : m), 0);
  const end = last / first - 1;
  const rise = play[pk].h / first - 1;            // how far it went up at the top
  const fromPeak = last / play[pk].h - 1;          // where it ended vs the top
  const vol = (a: number, b: number) => play.slice(a, b).reduce((s, k) => s + k.v, 0) / Math.max(1, b - a);
  const spike = play.some((k) => k.o > 0 && k.c / k.o - 1 >= 0.3);          // one candle +30%
  const p = play[pk], body = Math.abs(p.c - p.o), wick = p.h - Math.max(p.o, p.c);
  const longWick = wick > 2 * Math.max(body, p.h * 0.005);                 // sellers waiting at the top
  const faded = pk > 5 && pk < PLAY - 5 && vol(pk, PLAY) < 0.5 * vol(Math.max(0, pk - 10), pk);
  const histHigh = Math.max(...candles.slice(0, HIST).map((k) => k.h));
  const bigDrop = play.some((k) => k.o > 0 && k.c / k.o - 1 <= -0.2);
  const whyTop = () => (faded ? 'VOLUME FADED' : longWick ? 'LONG WICK' : spike ? 'VERTICAL SPIKE' : 'FELL FROM PEAK');

  // Went up and gave most of it back (or more): the story is the top.
  if (rise >= 0.3 && fromPeak <= -0.35) return whyTop();
  if (end >= UP_AT) {
    if (fromPeak > -0.15 && last > histHigh) return 'HELD THE BREAKOUT';
    if (spike) return 'VERTICAL SPIKE';
    return 'STEADY CLIMB';
  }
  if (end <= DOWN_AT) return bigDrop ? 'SHARP DROP' : 'SLOW BLEED';
  if (end >= 0.15) return 'GRINDING UP';
  if (end <= -0.15) return 'DRIFTING DOWN';
  return 'CHOPPY';
}
