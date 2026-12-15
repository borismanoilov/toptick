import { getBase64Decoder } from '@solana/kit'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native'

import { save } from './api'
import { buzz } from './fx'
import { deviceId, savedAddress, setSavedAddress } from './store'
import { C, F } from './theme'

export const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`

type St = { k: 'idle' } | { k: 'busy' } | { k: 'saved'; addr: string } | { k: 'err'; msg: string }

function errMsg(e: unknown) {
  const s = `${(e as any)?.code ?? ''} ${(e as any)?.message ?? e}`.toLowerCase()
  if (/wallet.?not.?found|no installed|activitynotfound|no wallet/.test(s)) return 'NO WALLET'
  if (/cancel|declin|reject|dismiss|4001/.test(s)) return 'CANCELLED'
  return 'RETRY'
}

/** Connect with Mobile Wallet Adapter, sign the day's score message, server verifies and saves. */
export function SaveButton({ date, sign }: { date: string; sign: string | null }) {
  const { signMessages, store } = useMobileWallet()
  const [st, setSt] = useState<St>(() => {
    const a = savedAddress(date)
    return a ? { k: 'saved', addr: a } : { k: 'idle' }
  })

  const run = async () => {
    if (!sign || st.k === 'busy' || st.k === 'saved') return
    setSt({ k: 'busy' })
    try {
      // signMessages connects first if needed, so connect + sign is ONE wallet session.
      // Two back-to-back sessions (connect, then sign) can cancel each other.
      const signed = await signMessages(new TextEncoder().encode(sign))
      const acc = store.$selectedAccount.get()
      if (!acc) throw new Error('no account')
      const r = await save({ date, device: deviceId(), address: acc.address, signed: getBase64Decoder().decode(signed) })
      setSavedAddress(date, r.address)
      buzz.go()
      setSt({ k: 'saved', addr: r.address })
    } catch (e) {
      console.warn(`sign and save: ${e}`)
      setSt({ k: 'err', msg: errMsg(e) })
    }
  }

  const saved = st.k === 'saved'
  return (
    <Pressable onPress={run} disabled={!sign || saved} style={[s.btn, saved && s.saved, !sign && { opacity: 0.4 }]}>
      {st.k === 'busy' ? <ActivityIndicator color={C.acc} /> : (
        <>
          <Text style={[s.txt, saved && { color: C.up }]}>{saved ? '✓ SAVED' : st.k === 'err' ? st.msg : 'SIGN & SAVE'}</Text>
          {saved && <Text style={s.addr}>{short(st.addr)}</Text>}
        </>
      )}
    </Pressable>
  )
}

const s = StyleSheet.create({
  btn: { flex: 1, height: 60, borderWidth: 2, borderColor: C.acc, alignItems: 'center', justifyContent: 'center' },
  saved: { borderColor: C.up },
  txt: { fontFamily: F.b, color: C.acc, fontSize: 14, letterSpacing: 1.5 },
  addr: { fontFamily: F.m, color: C.dim, fontSize: 10, marginTop: 2 },
})
