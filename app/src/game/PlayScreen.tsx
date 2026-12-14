import { useCallback, useEffect, useRef, useState } from 'react'
import { Animated, AppState, Pressable, StyleSheet, Text, View } from 'react-native'

import type { ChartData } from './api'
import { Chart } from './Chart'
import { age, money, pct, usd } from './format'
import { Slots } from './Slots'
import { C, F, HIST, LIFT_GRACE_MS, PLAY, TICK_MS } from './theme'

type Props = {
  chart: ChartData
  index: number            // 0..5
  scores: number[]         // points of finished charts
  bag: number
  firstEver: boolean       // show the pulsing ring on the pad
  onDone: (t: { buy: number | null; sell: number | null }) => void
}

export function PlayScreen({ chart, index, scores, bag, firstEver, onDone }: Props) {
  const { candles } = chart
  const [shown, setShown] = useState(HIST + 1) // first play candle visible
  const [count, setCount] = useState<number | null>(3)
  const [entry, setEntry] = useState<number | null>(null)
  const [exit, setExit] = useState<number | null>(null)
  const holding = entry !== null && exit === null

  // refs mirror state for timers and touch handlers
  const shownRef = useRef(shown), entryRef = useRef(entry), exitRef = useRef(exit)
  const pressed = useRef(false), liftTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const paused = useRef(false), finished = useRef(false)
  shownRef.current = shown; entryRef.current = entry; exitRef.current = exit
  const idx = () => shownRef.current - 1 - HIST // latest play candle

  const finish = useCallback(() => {
    if (finished.current) return
    finished.current = true
    if (liftTimer.current) clearTimeout(liftTimer.current)
    // still holding at the end = sold at the last candle (server does the same with sell = null)
    onDone({ buy: entryRef.current, sell: entryRef.current === null ? null : exitRef.current ?? PLAY - 1 })
  }, [onDone])

  // 3-2-1, then candles tick in
  useEffect(() => {
    if (count === null) return
    const t = setTimeout(() => setCount(count > 1 ? count - 1 : null), 600)
    return () => clearTimeout(t)
  }, [count])

  useEffect(() => {
    if (count !== null) return
    // came back from a pause with no finger on the pad: sell where we stopped
    if (entryRef.current !== null && exitRef.current === null && !pressed.current) setExit(idx())
    const t = setInterval(() => {
      if (paused.current) return
      if (shownRef.current >= HIST + PLAY) { clearInterval(t); finish(); return }
      setShown((s) => s + 1)
    }, TICK_MS)
    return () => clearInterval(t)
  }, [count, finish])

  // App to background: stop the clock, never count a system-cancelled touch as a sell
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') {
        paused.current = true
        if (liftTimer.current) { clearTimeout(liftTimer.current); liftTimer.current = null }
      } else if (paused.current) {
        paused.current = false
        if (!finished.current) setCount(3)
      }
    })
    return () => sub.remove()
  }, [])

  const onIn = () => {
    pressed.current = true
    if (count !== null || finished.current) return
    if (liftTimer.current) { clearTimeout(liftTimer.current); liftTimer.current = null; return } // micro-lift ignored
    if (entryRef.current === null) setEntry(idx())
  }
  const onOut = () => {
    pressed.current = false
    if (entryRef.current === null || exitRef.current !== null || paused.current) return
    const at = idx()
    liftTimer.current = setTimeout(() => { liftTimer.current = null; setExit(at) }, LIFT_GRACE_MS)
  }

  // hero number
  const last = candles[shown - 1]
  const live = entry !== null ? (candles[HIST + (exit ?? idx())].c / candles[HIST + entry].c - 1) : null
  const peak = Math.max(...candles.slice(0, shown).map((k) => k.h))
  const fromPeak = last.c / peak - 1
  const mins = chart.ageMin + Math.max(0, shown - 1)

  return (
    <View style={s.root}>
      <View style={s.top}>
        <View style={{ flex: 1 }}><Slots scores={scores} current={index} /></View>
        <Text style={s.bag}>{money(bag)}</Text>
      </View>

      <View style={s.hero}>
        {live === null ? (
          <>
            <Text style={s.heroLbl}>{chart.supply ? 'MCAP' : 'PRICE'}</Text>
            <Text style={s.heroNum} numberOfLines={1} adjustsFontSizeToFit>{usd(chart.supply ? last.c * chart.supply : last.c)}</Text>
          </>
        ) : (
          <>
            <Text style={s.heroLbl}>{exit === null ? 'YOU' : 'SOLD'}</Text>
            <Text style={[s.heroNum, { color: live >= 0 ? C.up : C.dn }]} numberOfLines={1} adjustsFontSizeToFit><Text style={s.heroArrow}>{live >= 0 ? "▲" : "▼"}</Text>{(live >= 0 ? "+" : "-") + (Math.abs(live) * 100).toFixed(1) + "%"}</Text>
          </>
        )}
        <View style={s.meta}>
          <Text style={s.metaTxt}>AGE <Text style={s.metaVal}>{age(mins)}</Text></Text>
          <Text style={s.metaTxt}>PEAK <Text style={[s.metaVal, { color: fromPeak < -0.005 ? C.dn : C.fg }]}>{fromPeak < -0.005 ? pct(fromPeak, 0) : 'AT PEAK'}</Text></Text>
        </View>
      </View>

      <View style={s.chart}>
        <Chart candles={candles} shown={shown} entry={entry} exit={exit} />
        {count !== null && (
          <View style={s.countWrap} pointerEvents="none"><Text style={s.count}>{count}</Text></View>
        )}
      </View>

      <Pad holding={holding} done={exit !== null} pulse={firstEver && entry === null && count === null} onIn={onIn} onOut={onOut} />
      <Text style={s.attr}>Powered by CoinGecko</Text>
    </View>
  )
}

function Pad({ holding, done, pulse, onIn, onOut }: { holding: boolean; done: boolean; pulse: boolean; onIn: () => void; onOut: () => void }) {
  const ring = useRef(new Animated.Value(0)).current
  useEffect(() => {
    if (!pulse) return
    const a = Animated.loop(Animated.timing(ring, { toValue: 1, duration: 1100, useNativeDriver: true }))
    a.start()
    return () => a.stop()
  }, [pulse, ring])
  return (
    <Pressable onPressIn={onIn} onPressOut={onOut} disabled={done} style={[s.pad, holding && s.padOn, done && s.padDone]}>
      {pulse && (
        <Animated.View pointerEvents="none" style={[s.ring, { opacity: ring.interpolate({ inputRange: [0, 1], outputRange: [0.9, 0] }), transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.6] }) }] }]} />
      )}
      <Text style={[s.padTxt, holding && { color: C.bg }, done && { color: C.dim }]}>{done ? 'SOLD' : holding ? 'LIFT TO SELL' : 'HOLD'}</Text>
    </Pressable>
  )
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg, paddingTop: 8 },
  top: { flexDirection: 'row', alignItems: 'flex-end', gap: 14, paddingHorizontal: 16 },
  bag: { fontFamily: F.m, color: C.fg, fontSize: 12 },
  hero: { paddingHorizontal: 16, paddingTop: 14 },
  heroArrow: { fontSize: 28 },
  heroLbl: { fontFamily: F.m, color: C.dim, fontSize: 10, letterSpacing: 1.5 },
  heroNum: { fontFamily: F.b, color: C.fg, fontSize: 44, letterSpacing: -1.5, lineHeight: 52 },
  meta: { flexDirection: 'row', gap: 18, marginTop: 2 },
  metaTxt: { fontFamily: F.r, color: C.dim, fontSize: 10, letterSpacing: 1 },
  metaVal: { fontFamily: F.m, color: C.fg },
  chart: { flex: 1, marginTop: 8, borderTopWidth: 1, borderTopColor: C.line },
  countWrap: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  count: { fontFamily: F.b, color: C.acc, fontSize: 96 },
  pad: { marginHorizontal: 12, marginTop: 10, height: 150, backgroundColor: C.panel, borderWidth: 1.5, borderColor: C.acc, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  padOn: { backgroundColor: C.acc },
  padDone: { borderColor: C.line },
  padTxt: { fontFamily: F.b, color: C.acc, fontSize: 22, letterSpacing: 3 },
  ring: { position: 'absolute', width: 120, height: 120, borderRadius: 60, borderWidth: 2, borderColor: C.acc },
  attr: { fontFamily: F.r, color: C.dim, fontSize: 10, textAlign: 'right', paddingHorizontal: 16, paddingVertical: 8 },
})
