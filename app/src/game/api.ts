export const API = 'https://toptick.toptick-server.workers.dev'

export type Candle = { t: number; o: number; h: number; l: number; c: number; v: number }
export type ChartData = { i: number; candles: Candle[]; pre: Candle[]; supply: number | null; ageMin: number | null }
export type DaySet = { date: string; day: number; charts: ChartData[] }
export type RevealResult = {
  points: number; callout: string; r: number | null; B: number; end: number;
  best: { buy: number; sell: number }; tag: string; worst: number | null
  symbol: string; name: string; image: string | null
}

/**
 * fetch that retries connection errors. Android cuts the network of an app sitting behind the wallet,
 * so the first request after coming back can fail even though the phone is online.
 * Safe for every route here: the server keeps the first score and the first save.
 */
async function call(path: string, body?: unknown) {
  const init = body === undefined ? undefined : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
  for (let n = 0; ; n++) {
    try { return await fetch(API + path, init) } catch (e) {
      console.warn(`${path} attempt ${n + 1}: ${e}`)
      if (n >= 4) throw e
      await new Promise((r) => setTimeout(r, 400 * (n + 1)))
    }
  }
}

async function get<T>(path: string): Promise<T> {
  const res = await call(path)
  if (!res.ok) throw new Error(`${res.status}`)
  return res.json()
}

export const getToday = () => get<DaySet>('/today')
export const getPractice = () => get<DaySet>('/practice')

export async function reveal(body: { date: string; mode: 'daily' | 'practice'; i: number; buy: number | null; sell: number | null }) {
  const res = await call('/reveal', body)
  if (!res.ok) throw new Error(`${res.status}`)
  return (await res.json()) as RevealResult
}

export type DayResult = { total: number; points: number[]; source: 'players' | 'random'; players: number; curve: number[]; better: number; sign: string }

export async function submit(body: { date: string; device: string; trades: { buy: number | null; sell: number | null }[] }) {
  const res = await call('/submit', body)
  if (!res.ok) throw new Error(`${res.status}`)
  return (await res.json()) as DayResult
}

export async function save(body: { date: string; device: string; address: string; signed: string }) {
  const res = await call('/save', body)
  const j = await res.json().catch(() => ({}))
  if (!res.ok || !j.ok) throw new Error(j.error ?? `${res.status}`)
  return j as { ok: true; address: string; total: number }
}
