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
