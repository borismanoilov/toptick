// Points, callout and lesson tag for one chart. Runs on the server so scores can't be typed in.
import { HIST, PLAY, DOWN_AT, UP_AT, bestReturn, rng, type Candle } from './picker.ts';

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

/** Points and callout for one trade on the 60 play candles. Shared by real scoring and the random-trader baseline. */
export function points(play: Candle[], B: number, end: number, t: Trade): { points: number; callout: string; r: number | null; buy: number | null; sell: number | null } {
  // Never bought: up without you = 0; flat or a small dip = 25; dropped more than 10% = 50.
  if (t.buy === null || t.buy < 0 || t.buy >= PLAY) {
    if (end > 0) return { points: 0, callout: 'MISSED IT', r: null, buy: null, sell: null };
    if (end >= -0.1) return { points: 25, callout: 'SAT OUT', r: null, buy: null, sell: null };
    return { points: 50, callout: 'DODGED', r: null, buy: null, sell: null };
  }
  const sell = t.sell === null || t.sell < t.buy || t.sell >= PLAY ? PLAY - 1 : t.sell;
  const r = play[sell].c / play[t.buy].c - 1;
  let p = 0, callout = 'EXIT LIQUIDITY';
  if (r >= 0.8 * B && r >= 0.25) { p = 100; callout = 'TOP TICK'; }
  else if (r >= 0.5 * B && r >= 0.25) { p = 75; callout = 'SNIPER'; }
  else if (r >= 0.25) { p = 50; callout = 'CLEAN EXIT'; }
  else if (r >= -0.05) { p = 25; callout = 'PAPER HANDS'; }
  else if (r > -0.8) { p = 10; callout = 'BAGHOLDER'; }
  return { points: p, callout, r, buy: t.buy, sell };
}

export function score(candles: Candle[], t: Trade): Result {
  const play = candles.slice(HIST, HIST + PLAY);
  const B = bestReturn(play), bt = bestTrade(play);
  const end = play[PLAY - 1].c / play[0].c - 1;
  const p = points(play, B, end, t);
  let worst: number | null = null;
  if (p.buy !== null) for (let i = p.buy; i < PLAY; i++) if (worst === null || play[i].c < play[worst].c) worst = i;
  return { B, best: { buy: bt.buy, sell: bt.sell }, end, tag: lessonTag(candles), worst, points: p.points, callout: p.callout, r: p.r };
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

/** Day totals of simulated random traders (random buy, random later sell) on the given charts. */
export function randomTotals(sets: Candle[][], seed: string, n = 2000): number[] {
  const r = rng(seed + ':random');
  const pre = sets.map((c) => { const play = c.slice(HIST, HIST + PLAY); return { play, B: bestReturn(play), end: play[PLAY - 1].c / play[0].c - 1 }; });
  const out: number[] = [];
  for (let k = 0; k < n; k++) {
    let tot = 0;
    for (const x of pre) {
      const buy = Math.floor(r() * (PLAY - 1)), sell = buy + 1 + Math.floor(r() * (PLAY - 1 - buy));
      tot += points(x.play, x.B, x.end, { buy, sell }).points;
    }
    out.push(tot);
  }
  return out;
}

/** Smooth density of day totals on 0..600 (61 points, peak = 1) and the share of totals below `mine`. */
export function distribution(totals: number[], mine: number) {
  const bw = 22, curve: number[] = [];
  for (let x = 0; x <= 600; x += 10) {
    let d = 0;
    for (const t of totals) d += Math.exp(-0.5 * ((x - t) / bw) ** 2);
    curve.push(d);
  }
  const top = Math.max(...curve) || 1;
  const below = totals.filter((t) => t < mine).length + 0.5 * totals.filter((t) => t === mine).length;
  return { curve: curve.map((d) => +(d / top).toFixed(4)), better: Math.round((100 * below) / Math.max(1, totals.length)) };
}
