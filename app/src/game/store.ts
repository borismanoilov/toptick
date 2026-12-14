import { createMMKV } from 'react-native-mmkv'

const kv = createMMKV({ id: 'toptick' })

/** Random id for this install. Lets the server keep one score per device per day. Not linked to a wallet. */
export function deviceId(): string {
  let id = kv.getString('device')
  if (!id) {
    id = Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 10)).join('-')
    kv.set('device', id)
  }
  return id
}

/** Wallet address that signed this day's score, once the server accepted it. */
export const savedAddress = (date: string) => kv.getString(`saved:${date}`) ?? null
export const setSavedAddress = (date: string, addr: string) => kv.set(`saved:${date}`, addr)
export const kvGet = (k: string) => kv.getString(k)
export const kvSet = (k: string, v: string) => kv.set(k, v)

export function getJSON<T>(k: string): T | null {
  const v = kv.getString(k)
  if (!v) return null
  try { return JSON.parse(v) as T } catch { return null }
}
export const setJSON = (k: string, v: unknown) => kv.set(k, JSON.stringify(v))
