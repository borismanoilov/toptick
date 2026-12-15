import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Animated, Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { Attribution } from '@/game/Attribution'
import { getPractice, getToday, type DaySet } from '@/game/api'
import { Day, runDone } from '@/game/Day'
import { fx, preloadSounds, setMuted } from '@/game/fx'
import { C, F } from '@/game/theme'

type Mode = 'daily' | 'practice'

export default function Home() {
  const [today, setToday] = useState<DaySet | null>(null)
  const [err, setErr] = useState(false)
  const [run, setRun] = useState<{ mode: Mode; set: DaySet; key: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [about, setAbout] = useState(false)

  const load = () => { setErr(false); getToday().then(setToday, () => setErr(true)) }
  useEffect(load, [])
  useEffect(() => { preloadSounds() }, [])

  const play = () => today && setRun({ mode: 'daily', set: today, key: Date.now() })
  const practice = async () => {
    if (busy) return
    setBusy(true)
    try {
      const p = await getPractice()
      // 6 random past charts, not counted
      const pick = [...p.charts].sort(() => Math.random() - 0.5).slice(0, 6)
      setRun({ mode: 'practice', set: { ...p, charts: pick }, key: Date.now() })
    } catch { setErr(true) }
    setBusy(false)
  }

  if (run) return <Day key={run.key} set={run.set} mode={run.mode} onExit={() => setRun(null)} />

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={s.root}>
        <View style={s.top}>
          <Text style={s.day}>{today ? `#${today.day}` : ' '}</Text>
          <Pressable onPress={() => setAbout(true)} hitSlop={14} style={s.info}><Text style={s.infoTxt}>i</Text></Pressable>
        </View>

        <View style={s.mid}>
          <Text style={s.brand}>TOP{'\n'}TICK</Text>
          <Ticks />
        </View>

        <View style={s.bottom}>
          {err ? (
            <Pressable onPress={load} style={s.play}><Text style={s.playTxt}>RETRY</Text></Pressable>
          ) : (
            <Pressable onPress={play} disabled={!today} style={[s.play, !today && { opacity: 0.4 }]}>
              {today ? <Text style={s.playTxt}>{runDone(today) ? 'RESULT' : 'PLAY'}</Text> : <ActivityIndicator color={C.bg} />}
            </Pressable>
          )}
          <Pressable onPress={practice} hitSlop={10} style={s.practice}>
            <Text style={s.practiceTxt}>{busy ? '…' : 'PRACTICE'}</Text>
          </Pressable>
        </View>
      </View>
      <About open={about} onClose={() => setAbout(false)} />
    </SafeAreaView>
  )
}

/** Six small candles under the name, one per daily chart. */
function Ticks() {
  const hs = [18, 30, 22, 44, 34, 58]
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10, height: 60, marginTop: 22 }}>
      {hs.map((h, i) => <View key={i} style={{ width: 12, height: h, backgroundColor: i === 5 ? C.acc : 'transparent', borderWidth: 2, borderColor: i === 5 ? C.acc : C.dim }} />)}
    </View>
  )
}

function About({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [on, setOn] = useState(fx.on)
  const y = useRef(new Animated.Value(400)).current
  useEffect(() => { if (open) Animated.timing(y, { toValue: 0, duration: 260, useNativeDriver: true }).start(); else y.setValue(400) }, [open])
  const toggle = () => { setMuted(on); setOn(!on) }
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={s.backdrop} onPress={onClose} />
      <Animated.View style={[s.sheet, { transform: [{ translateY: y }] }]}>
        <Text style={s.sheetBrand}>TOP TICK</Text>
        <Pressable onPress={toggle} style={s.row}>
          <Text style={s.rowLbl}>SOUND</Text>
          <Text style={[s.rowVal, { color: on ? C.acc : C.dim }]}>{on ? 'ON' : 'OFF'}</Text>
        </Pressable>
        <Attribution style={s.cg} />
        <Text style={s.legal}>No real money. Not financial advice.</Text>
        <Pressable onPress={onClose} style={s.close}><Text style={s.closeTxt}>CLOSE</Text></Pressable>
      </Animated.View>
    </Modal>
  )
}

const s = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 20 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 14 },
  day: { fontFamily: F.b, color: C.dim, fontSize: 18, letterSpacing: 1 },
  info: { width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, borderColor: C.dim, alignItems: 'center', justifyContent: 'center' },
  infoTxt: { fontFamily: F.b, color: C.dim, fontSize: 15 },
  mid: { flex: 1, justifyContent: 'center' },
  brand: { fontFamily: F.b, color: C.acc, fontSize: 84, lineHeight: 88, letterSpacing: -4 },
  bottom: { paddingBottom: 18 },
  play: { height: 76, backgroundColor: C.acc, alignItems: 'center', justifyContent: 'center' },
  playTxt: { fontFamily: F.b, color: C.bg, fontSize: 26, letterSpacing: 4 },
  practice: { alignSelf: 'center', paddingVertical: 18 },
  practiceTxt: { fontFamily: F.m, color: C.dim, fontSize: 13, letterSpacing: 2 },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.7)' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: C.panel, borderTopWidth: 1.5, borderTopColor: C.acc, padding: 22, paddingBottom: 48 },
  sheetBrand: { fontFamily: F.b, color: C.acc, fontSize: 18, letterSpacing: 2, marginBottom: 18 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 16, borderTopWidth: 1, borderBottomWidth: 1, borderColor: C.line },
  rowLbl: { fontFamily: F.m, color: C.fg, fontSize: 13, letterSpacing: 1.5 },
  rowVal: { fontFamily: F.b, fontSize: 13, letterSpacing: 1.5 },
  cg: { fontFamily: F.m, color: C.fg, fontSize: 12, marginTop: 22 },
  legal: { fontFamily: F.r, color: C.dim, fontSize: 11, marginTop: 8 },
  close: { marginTop: 26, height: 52, borderWidth: 1.5, borderColor: C.dim, alignItems: 'center', justifyContent: 'center' },
  closeTxt: { fontFamily: F.b, color: C.fg, fontSize: 14, letterSpacing: 2 },
})
