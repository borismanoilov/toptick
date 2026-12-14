export const API = 'https://toptick.toptick-server.workers.dev'

export type Candle = { t: number; o: number; h: number; l: number; c: number; v: number }
export type ChartData = { i: number; candles: Candle[]; pre: Candle[]; supply: number | null; ageMin: number | null }
export type DaySet = { date: string; day: number; charts: ChartData[] }
export type RevealResult = {
  points: number; callout: string; r: number | null; B: number; end: number;
  best: { buy: number; sell: number }; tag: string; worst: number | null
  symbol: string; name: string; image: string | null
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(API + path)
  if (!res.ok) throw new Error(`${res.status}`)
  return res.json()
}

export const getToday = () => get<DaySet>('/today')
export const getPractice = () => get<DaySet>('/practice')

export async function reveal(body: { date: string; mode: 'daily' | 'practice'; i: number; buy: number | null; sell: number | null }) {
  const res = await fetch(API + '/reveal', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  if (!res.ok) throw new Error(`${res.status}`)
  return (await res.json()) as RevealResult
}

export type DayResult = { total: number; points: number[]; source: 'players' | 'random'; players: number; curve: number[]; better: number }

export async function submit(body: { date: string; device: string; trades: { buy: number | null; sell: number | null }[] }) {
  const res = await fetch(API + '/submit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  if (!res.ok) throw new Error(`${res.status}`)
  return (await res.json()) as DayResult
}
