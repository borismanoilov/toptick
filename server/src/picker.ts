// Pure chart-picking logic. No I/O, so the Worker and local scripts share it.

export type Candle = { t: number; o: number; h: number; l: number; c: number; v: number };
export type Kind = 'down' | 'flat' | 'up';
export type PoolInfo = {
  pool: string; token: string; symbol: string; name: string;
  createdAt: number; // unix seconds, pool creation
  supply: number | null; // fdv / price at listing time, null if unknown
};
export type Stretch = PoolInfo & {
  id: string;            // `${pool}:${start}`
  start: number;         // unix seconds of first candle (history included)
  candles: Candle[];     // HIST + PLAY candles, oldest first
  pre?: Candle[];        // up to PRE extra minutes before the window, for context only (never scored)
  B: number;             // best buy-then-sell return in the play part
  end: number;           // last play close / first play close - 1
  kind: Kind;
  playVol: number;
};

export const HIST = 20, PLAY = 60, WIN = HIST + PLAY, STEP_S = 60, PRE = 60;
export const MIN_PLAY_VOL = 20_000, MAX_EMPTY = 0.25, MIN_B = 0.5;
export const DOWN_AT = -0.3, UP_AT = 0.5;
const BAD_NAME = /(nigg|fag|retard|hitler|nazi|rape|kike|porn|sex|cum|jew|pedo)/i;

export const nameOk = (s: string) => !BAD_NAME.test(s);
export const kindOf = (end: number): Kind => (end <= DOWN_AT ? 'down' : end >= UP_AT ? 'up' : 'flat');

export function bestReturn(play: Candle[]): number {
  let minP = Infinity, best = -1;
  for (const k of play) { if (k.c > 0) { minP = Math.min(minP, k.c); best = Math.max(best, k.c / minP - 1); } }
  return best;
}

/** All qualifying 80-candle stretches in a candle series (oldest first), sampled every `step` candles. */
export function findStretches(info: PoolInfo, candles: Candle[], step = 5): Stretch[] {
  if (!nameOk(info.name) || !nameOk(info.symbol)) return [];
  const out: Stretch[] = [];
  for (let s = 0; s + WIN <= candles.length; s += step) {
    const w = candles.slice(s, s + WIN);
    if (w.some((k, i) => i && k.t - w[i - 1].t !== STEP_S)) continue; // must be contiguous minutes
    const play = w.slice(HIST);
    const playVol = play.reduce((a, k) => a + k.v, 0);
    const empty = w.filter((k) => k.v === 0).length / WIN;
    if (playVol < MIN_PLAY_VOL || empty > MAX_EMPTY || play[0].c <= 0) continue;
    const B = bestReturn(play);
    if (B < MIN_B) continue;
    const end = play[PLAY - 1].c / play[0].c - 1;
    // extra context before the window: the contiguous run of minutes just before it
    const pre: Candle[] = [];
    for (let j = s - 1; j >= Math.max(0, s - PRE) && candles[j + 1].t - candles[j].t === STEP_S; j--) pre.unshift(candles[j]);
    out.push({ ...info, id: `${info.pool}:${w[0].t}`, start: w[0].t, candles: w, pre, B, end, kind: kindOf(end), playVol });
  }
  return out;
}

/** Two stretches clash if they are the same token (any pool) and their time ranges overlap. */
export const overlaps = (a: Stretch, b: Stretch) =>
  a.token === b.token && Math.abs(a.start - b.start) < WIN * STEP_S;

// Small seeded RNG so a given date always gives the same set.
export function rng(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
const shuffle = <T>(a: T[], r: () => number) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** Random down/flat/up counts for the day: each 1-3, summing to n. No fixed pattern to learn. */
function quota(n: number, r: () => number): Record<Kind, number> {
  for (;;) {
    const d = 1 + Math.floor(r() * 3), u = 1 + Math.floor(r() * 3), f = n - d - u;
    if (f >= 1 && f <= 3) return { down: d, flat: f, up: u };
  }
}

/**
 * Daily set: n stretches, every one a different token address AND a different symbol,
 * outcome mix from a seeded quota, falling back to any kind if a bucket runs short.
 * `avoid`: stretch ids used recently (not repeated).
 */
export function pickDaily(all: Stretch[], seed: string, n = 6, avoid = new Set<string>()): Stretch[] {
  const r = rng(seed);
  const pool = shuffle(all.filter((s) => !avoid.has(s.id)), r);
  const q = quota(n, r);
  const picked: Stretch[] = [];
  const ok = (s: Stretch) => !picked.some((p) => p.token === s.token || p.symbol.toLowerCase() === s.symbol.toLowerCase());
  for (const kind of ['down', 'up', 'flat'] as Kind[])
    for (const s of pool) { if (q[kind] <= 0) break; if (s.kind === kind && ok(s)) { picked.push(s); q[kind]--; } }
  for (const s of pool) { if (picked.length >= n) break; if (ok(s)) picked.push(s); }
  return shuffle(picked, r).slice(0, n);
}

/** Practice set: no stretch overlaps another or any daily one. Spread across tokens, mixed kinds. */
export function pickPractice(all: Stretch[], daily: Stretch[], seed: string, max = 30): Stretch[] {
  const r = rng(seed + ':practice');
  const taken = [...daily];
  const out: Stretch[] = [];
  const perToken = new Map<string, number>();
  // Prefer crashes first (they are scarce), then the rest; cap 4 per token so one coin can't dominate.
  const order = [...shuffle(all.filter((s) => s.kind === 'down'), r), ...shuffle(all.filter((s) => s.kind !== 'down'), r)];
  for (const s of order) {
    if (out.length >= max) break;
    if ((perToken.get(s.token) ?? 0) >= 4) continue;
    if (taken.some((t) => overlaps(t, s))) continue;
    taken.push(s); out.push(s); perToken.set(s.token, (perToken.get(s.token) ?? 0) + 1);
  }
  return shuffle(out, r);
}
