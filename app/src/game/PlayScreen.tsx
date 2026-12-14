import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Animated, AppState, Pressable, StyleSheet, Text, View } from 'react-native'

import type { ChartData } from './api'
import { Chart, type Win } from './Chart'
import { age, money, pct, usd } from './format'
import { buzz } from './fx'
import { Slots } from './Slots'
import { C, F, HIST, LIFT_GRACE_MS, PLAY, TICK_MS } from './theme'

type Props = {
  chart: ChartData
  index: number            // 0..5
  scores: number[]         // points of finished charts
  bag: number
  firstEver: boolean       // show the pulsing ring on the pad
  label: string            // CHART 1/6
  onDone: (t: { buy: number | null; sell: number | null }) => void
  onProgress?: (t: { buy: number | null; sell: number | null; at: number }) => void // saved so a quit resumes at the next chart
}

const COUNT_FROM = 5, COUNT_MS = 1000, RESUME_FROM = 3, SLIDE_MS = 700

export function PlayScreen({ chart, index, scores, bag, firstEver, label, onDone, onProgress }: Props) {
  const all = useMemo(() => [...(chart.pre ?? []), ...chart.candles], [chart])
  const P = chart.pre?.length ?? 0, p0 = P + HIST, end = p0 + PLAY
  const [shown, setShown] = useState(p0 + 1) // first play candle visible
  const [count, setCount] = useState<number | null>(COUNT_FROM)
  const [view, setView] = useState<Win>({ start: 0, count: p0 + 1 }) // countdown: all history fills the width
  const [slid, setSlid] = useState(false)
  const [entry, setEntry] = useState<number | null>(null)
  const [exit, setExit] = useState<number | null>(null)
  const holding = entry !== null && exit === null

  // refs mirror state for timers and touch handlers
  const shownRef = useRef(shown), entryRef = useRef(entry), exitRef = useRef(exit)
  const pressed = useRef(false), liftTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const paused = useRef(false), finished = useRef(false)
  shownRef.current = shown; entryRef.current = entry; exitRef.current = exit
  const idx = () => shownRef.current - 1 - p0 // latest play candle

  const finish = useCallback(() => {
    if (finished.current) return
    finished.current = true
    if (liftTimer.current) clearTimeout(liftTimer.current)
    // still holding at the end = sold at the last candle (server does the same with sell = null)
    onDone({ buy: entryRef.current, sell: entryRef.current === null ? null : exitRef.current ?? PLAY - 1 })
  }, [onDone])

  // countdown, one buzz per number
  useEffect(() => {
    if (count === null) return
    buzz.count()
    const t = setTimeout(() => setCount(count > 1 ? count - 1 : null), COUNT_MS)
    return () => clearTimeout(t)
  }, [count])

  // after the first countdown: history slides left to make room for the 60 play minutes
  useEffect(() => {
    if (count !== null || slid) return
    buzz.go()
    setView({ start: P, count: HIST + PLAY }) // the chart glides there by itself
    const t = setTimeout(() => setSlid(true), SLIDE_MS)
    return () => clearTimeout(t)
  }, [count, slid, P, p0])

  useEffect(() => {
    if (count !== null || !slid) return
    // came back from a pause with no finger on the pad: sell where we stopped
    if (entryRef.current !== null && exitRef.current === null && !pressed.current) { setExit(idx()); buzz.sell() }
    // finger already on the pad when trading starts = buy the first candle
    if (entryRef.current === null && pressed.current && !finished.current) { setEntry(idx()); buzz.buy() }
    const t = setInterval(() => {
      if (paused.current) return
      if (shownRef.current >= end) { clearInterval(t); finish(); return }
      setShown((v) => v + 1)
    }, TICK_MS)
    return () => clearInterval(t)
  }, [count, slid, finish, end])

  // report the trade so far (buy, sell, latest candle) whenever it changes
  const progressRef = useRef(onProgress); progressRef.current = onProgress
  const report = () => progressRef.current?.({ buy: entryRef.current, sell: exitRef.current, at: Math.max(0, idx()) })
  useEffect(() => { if (entry !== null || exit !== null) report() }, [entry, exit])

  // App to background: stop the clock, never count a system-cancelled touch as a sell
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active') {
        if (!finished.current) report()
        paused.current = true
        if (liftTimer.current) { clearTimeout(liftTimer.current); liftTimer.current = null }
      } else if (paused.current) {
        paused.current = false
        if (!finished.current) setCount(RESUME_FROM)
      }
    })
    return () => sub.remove()
  }, [])

  const running = count === null && slid
  const onIn = () => {
    pressed.current = true
    if (!running || finished.current) return
    if (liftTimer.current) { clearTimeout(liftTimer.current); liftTimer.current = null; return } // micro-lift ignored
    if (entryRef.current === null) { setEntry(idx()); buzz.buy() }
  }
  const onOut = () => {
    pressed.current = false
    if (entryRef.current === null || exitRef.current !== null || paused.current) return
    const at = idx()
    liftTimer.current = setTimeout(() => { liftTimer.current = null; setExit(at); buzz.sell() }, LIFT_GRACE_MS)
  }

  // hero number and clues, all from candles already on screen
  const last = all[shown - 1]
  const live = entry !== null ? (all[p0 + (exit ?? idx())].c / all[p0 + entry].c - 1) : null
  const v0 = Math.max(0, Math.ceil(view.start - 0.01))
  const firstVis = all[v0]
  const peak = Math.max(...all.slice(v0, shown).map((k) => k.h))
  const offPeak = last.c / peak - 1
  const chg = last.c / (firstVis.o || firstVis.c) - 1
  const mins = chart.ageMin === null ? null : Math.max(0, chart.ageMin + (shown - 1 - P))
  const total = scores.reduce((a, b) => a + b, 0)

  return (
    <View style={s.root}>
      <View style={s.top}>
        <View style={{ flex: 1 }}><Text style={s.chartNo}>{label}</Text><Slots scores={scores} current={index} /></View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={s.score}>{total}<Text style={s.scoreOf}>/600</Text></Text>
          <Text style={s.bag}>{money(bag)}</Text>
        </View>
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
            <Text style={[s.heroNum, { color: live >= 0 ? C.up : C.dn }]} numberOfLines={1} adjustsFontSizeToFit><Text style={s.heroArrow}>{live >= 0 ? '▲' : '▼'}</Text>{(live >= 0 ? '+' : '-') + (Math.abs(live) * 100).toFixed(1) + '%'}</Text>
          </>
        )}
        <View style={s.meta}>
          {mins !== null && <Text style={s.metaTxt}>AGE <Text style={s.metaVal}>{age(mins)}</Text></Text>}
          <Text style={s.metaTxt}>CHG <Text style={[s.metaVal, { color: chg >= 0 ? C.up : C.dn }]}>{pct(chg, 0)}</Text></Text>
          <Text style={s.metaTxt}>OFF PEAK <Text style={[s.metaVal, { color: offPeak < -0.005 ? C.dn : C.fg }]}>{(offPeak * 100).toFixed(0)}%</Text></Text>
        </View>
      </View>

      <View style={s.chart}>
        <Chart all={all} p0={p0} shown={shown} view={view} slideMs={SLIDE_MS} entry={entry} exit={exit} />
        {count !== null && (
          <View style={s.countWrap} pointerEvents="none"><Text style={s.count}>{count}</Text></View>
        )}
      </View>

      <Pad holding={holding} done={exit !== null} pulse={firstEver && entry === null && running} onIn={onIn} onOut={onOut} />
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
  chartNo: { fontFamily: F.m, color: C.dim, fontSize: 10, letterSpacing: 1.5, marginBottom: 6 },
  score: { fontFamily: F.b, color: C.fg, fontSize: 16 },
  scoreOf: { fontFamily: F.m, color: C.dim, fontSize: 11 },
  bag: { fontFamily: F.m, color: C.dim, fontSize: 11, marginTop: 1 },
  hero: { paddingHorizontal: 16, paddingTop: 14 },
  heroArrow: { fontSize: 28 },
  heroLbl: { fontFamily: F.m, color: C.dim, fontSize: 10, letterSpacing: 1.5 },
  heroNum: { fontFamily: F.b, color: C.fg, fontSize: 44, letterSpacing: -1.5, lineHeight: 52 },
  meta: { flexDirection: 'row', gap: 14, marginTop: 2, flexWrap: 'wrap' },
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
