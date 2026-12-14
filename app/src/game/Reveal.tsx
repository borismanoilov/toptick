import { useEffect, useMemo, useRef, useState } from 'react'
import { Animated, Dimensions, Easing, Image, Pressable, StyleSheet, Text, View } from 'react-native'

import type { ChartData, RevealResult } from './api'
import { BEST, Chart } from './Chart'
import { money, pct } from './format'
import { buzz } from './fx'
import { C, F, HIST, PLAY } from './theme'

type Props = {
  chart: ChartData
  trade: { buy: number | null; sell: number | null }
  result: RevealResult
  bagBefore: number
  bagAfter: number
  onNext: () => void
  nextLabel?: string
  label: string
}

const LADDER = [0, 10, 25, 50, 75, 100]
// when each part comes in (ms after the card starts sliding up)
const T = { slam: 320, count: 480, chart: 900, meter: 1250, rest: 1850 }
const H = Dimensions.get('window').height

/** Effects grow with the score. Only TOP TICK gets the flash and the burst. */
function power(points: number) {
  if (points >= 100) return { from: 3.2, shake: 16 }
  if (points >= 75) return { from: 2.6, shake: 10 }
  if (points >= 50) return { from: 2.0, shake: 6 }
  if (points >= 25) return { from: 1.6, shake: 0 }
  return { from: 1.3, shake: 3 }
}

export function Reveal({ chart, trade, result, bagBefore, bagAfter, onNext, nextLabel = 'NEXT', label }: Props) {
  const all = useMemo(() => [...(chart.pre ?? []), ...chart.candles], [chart])
  const P = chart.pre?.length ?? 0
  const pw = power(result.points)
  const topTick = result.points >= 100
  const col = result.points >= 50 ? C.acc : result.points >= 25 ? C.fg : C.dn

  const slide = useRef(new Animated.Value(H)).current
  const slam = useRef(new Animated.Value(0)).current
  const shake = useRef(new Animated.Value(0)).current
  const flash = useRef(new Animated.Value(0)).current
  const burst = useRef(new Animated.Value(0)).current
  const chartIn = useRef(new Animated.Value(0)).current
  const meter = useRef(new Animated.Value(0)).current
  const restIn = useRef(new Animated.Value(0)).current
  const [pts, setPts] = useState(0)
  const [skipped, setSkipped] = useState(false)

  const captured = result.r === null || result.B <= 0 ? 0 : Math.max(0, Math.min(1, result.r / result.B))

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = []
    const at = (ms: number, f: () => void) => timers.push(setTimeout(f, ms))
    Animated.spring(slide, { toValue: 0, useNativeDriver: true, speed: 18, bounciness: 4 }).start()
    at(T.slam, () => {
      Animated.timing(slam, { toValue: 1, duration: 170, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(() => {
        buzz.reveal(result.points)
        if (pw.shake) {
          const a = pw.shake
          Animated.sequence([a, -a, a * 0.6, -a * 0.6, a * 0.3, 0].map((v) => Animated.timing(shake, { toValue: v, duration: 45, useNativeDriver: true }))).start()
        }
        if (topTick) {
          flash.setValue(1)
          Animated.timing(flash, { toValue: 0, duration: 900, easing: Easing.out(Easing.quad), useNativeDriver: true }).start()
          Animated.timing(burst, { toValue: 1, duration: 1000, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start()
        }
      })
    })
    at(T.count, () => {
      const t0 = Date.now(), dur = 650
      const iv = setInterval(() => {
        const k = Math.min(1, (Date.now() - t0) / dur)
        setPts(Math.round(result.points * (1 - Math.pow(1 - k, 2))))
        if (k >= 1) clearInterval(iv)
      }, 30)
      timers.push(iv as unknown as ReturnType<typeof setTimeout>)
    })
    at(T.chart, () => Animated.timing(chartIn, { toValue: 1, duration: 350, useNativeDriver: true }).start())
    at(T.meter, () => Animated.timing(meter, { toValue: captured, duration: 600, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start())
    at(T.rest, () => Animated.timing(restIn, { toValue: 1, duration: 250, useNativeDriver: true }).start())
    return () => timers.forEach((t) => { clearTimeout(t); clearInterval(t as unknown as number) })
  }, [])

  // tap anywhere: jump to the end
  const skip = () => {
    if (skipped) return
    setSkipped(true)
    slide.setValue(0); slam.setValue(1); chartIn.setValue(1); meter.setValue(captured); restIn.setValue(1)
    setPts(result.points)
  }

  const sell = trade.buy === null ? null : trade.sell ?? PLAY - 1
  const lit = LADDER.filter((v) => v <= pts).pop() ?? 0
  const final = pts === result.points

  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, s.backdrop, { opacity: slide.interpolate({ inputRange: [0, H], outputRange: [1, 0] }) }]} />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: C.acc, opacity: flash }]} />
      <Animated.View style={[s.card, { transform: [{ translateY: slide }, { translateX: shake }] }]}>
        <Pressable style={{ flex: 1 }} onPress={skip}>
          <View style={s.head}>
            <TokenImage uri={result.image} symbol={result.symbol} />
            <View style={{ flex: 1 }}>
              <Text style={s.name} numberOfLines={1}>{result.name}</Text>
              <Text style={s.sym} numberOfLines={1}>${result.symbol}</Text>
            </View>
            <Text style={s.chartNo}>{label}</Text>
          </View>

          <View style={s.calloutWrap}>
            <Animated.Text
              style={[s.callout, { color: col, opacity: slam, transform: [{ scale: slam.interpolate({ inputRange: [0, 1], outputRange: [pw.from, 1] }) }] }]}
              numberOfLines={1} adjustsFontSizeToFit>
              {result.callout}
            </Animated.Text>
            {topTick && <Burst v={burst} />}
          </View>

          <View style={s.ptsRow}>
            <Text style={[s.pts, { color: col }]}>+{pts}</Text>
            <View style={s.ladder}>
              {LADDER.map((v) => {
                const on = v === lit && (final ? v === result.points : true)
                return (
                  <View key={v} style={[s.rung, on && { backgroundColor: final ? col : C.line, borderColor: final ? col : C.dim }]}>
                    <Text style={[s.rungTxt, on && final && { color: C.bg }]}>{v}</Text>
                  </View>
                )
              })}
            </View>
          </View>

          <Animated.View style={[s.chartWrap, { opacity: chartIn }]}>
            <View style={s.legend}>
              <Text style={[s.legendTxt, { color: C.acc }]}>■ YOU</Text>
              <Text style={[s.legendTxt, { color: BEST }]}>■ BEST</Text>
              {result.worst != null && result.worst !== trade.buy && result.worst !== sell && <Text style={[s.legendTxt, { color: C.dn }]}>✕ WORST</Text>}
            </View>
            <View style={{ flex: 1 }}>
              <Chart all={all} p0={P + HIST} shown={all.length} view={{ start: P, count: HIST + PLAY }}
                entry={trade.buy} exit={sell} best={result.best} worst={result.worst} />
            </View>
          </Animated.View>

          <View style={s.meterBox}>
            <View style={s.youBest}>
              <Text style={s.ybLbl}>YOU <Text style={[s.ybVal, { color: result.r === null ? C.dim : result.r >= 0 ? C.up : C.dn }]}>{result.r === null ? 'OUT' : pct(result.r, 0)}</Text></Text>
              <Text style={s.ybLbl}>BEST <Text style={[s.ybVal, { color: C.fg }]}>{pct(result.B, 0)}</Text></Text>
            </View>
            <View style={s.meter}>
              <Animated.View style={[s.meterFill, { backgroundColor: col, width: meter.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]} />
            </View>
            <Text style={s.capt}>{Math.round(captured * 100)}% CAPTURED</Text>
          </View>

          <Animated.View style={[s.bottom, { opacity: restIn }]}>
            <View style={s.tagRow}>
              <Text style={s.tag}>{result.tag}</Text>
              <Text style={s.bag}>{money(bagBefore)} → <Text style={{ color: Math.round(bagAfter) === Math.round(bagBefore) ? C.fg : bagAfter > bagBefore ? C.up : C.dn }}>{money(bagAfter)}</Text></Text>
            </View>
            <Pressable onPress={onNext} style={s.next}><Text style={s.nextTxt}>{nextLabel}</Text></Pressable>
            <Text style={s.attr}>Powered by CoinGecko</Text>
          </Animated.View>
        </Pressable>
      </Animated.View>
    </View>
  )
}

function TokenImage({ uri, symbol }: { uri: string | null; symbol: string }) {
  const [bad, setBad] = useState(false)
  if (!uri || bad) {
    return <View style={[s.img, s.imgFallback]}><Text style={s.imgLetter}>{symbol.slice(0, 1).toUpperCase()}</Text></View>
  }
  return <Image source={{ uri, headers: { 'User-Agent': 'TopTick/1.0 (Android)' } }} style={s.img} onError={() => setBad(true)} />
}

/** Small squares flying out from the callout. TOP TICK only. */
function Burst({ v }: { v: Animated.Value }) {
  const bits = useMemo(() => Array.from({ length: 18 }, (_, i) => {
    const a = (i / 18) * Math.PI * 2 + (i % 2) * 0.2, d = 90 + (i % 3) * 45
    return { dx: Math.cos(a) * d * 1.6, dy: Math.sin(a) * d * 0.7, r: (i % 2 ? 1 : -1) * 270 }
  }), [])
  return (
    <View pointerEvents="none" style={s.burst}>
      {bits.map((b, i) => (
        <Animated.View key={i} style={[s.bit, {
          opacity: v.interpolate({ inputRange: [0, 0.1, 0.8, 1], outputRange: [0, 1, 1, 0] }),
          transform: [
            { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, b.dx] }) },
            { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, b.dy] }) },
            { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${b.r}deg`] }) },
          ],
        }]} />
      ))}
    </View>
  )
}

const s = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(0,0,0,0.88)' },
  card: { position: 'absolute', left: 0, right: 0, bottom: 0, top: 28, backgroundColor: C.bg, borderTopWidth: 2, borderTopColor: C.acc },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 14 },
  img: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.panel },
  imgFallback: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.line },
  imgLetter: { fontFamily: F.b, color: C.acc, fontSize: 16 },
  name: { fontFamily: F.b, color: C.fg, fontSize: 16 },
  sym: { fontFamily: F.m, color: C.dim, fontSize: 11, marginTop: 1 },
  chartNo: { fontFamily: F.m, color: C.dim, fontSize: 10, letterSpacing: 1.5, alignSelf: 'flex-start', marginTop: 3 },
  calloutWrap: { paddingHorizontal: 16, marginTop: 10, alignItems: 'flex-start', justifyContent: 'center' },
  callout: { fontFamily: F.b, fontSize: 52, letterSpacing: -2, lineHeight: 62 },
  burst: { position: 'absolute', left: '50%', top: '50%' },
  bit: { position: 'absolute', width: 8, height: 8, backgroundColor: C.acc },
  ptsRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  pts: { fontFamily: F.b, fontSize: 30, minWidth: 92 },
  ladder: { flex: 1, flexDirection: 'row', gap: 4 },
  rung: { flex: 1, height: 28, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  rungTxt: { fontFamily: F.m, color: C.dim, fontSize: 10 },
  chartWrap: { flex: 1, marginTop: 12, borderTopWidth: 1, borderTopColor: C.line },
  legend: { flexDirection: 'row', gap: 14, paddingHorizontal: 16, paddingTop: 8 },
  legendTxt: { fontFamily: F.m, color: C.fg, fontSize: 10 },
  meterBox: { paddingHorizontal: 16, paddingTop: 8 },
  youBest: { flexDirection: 'row', justifyContent: 'space-between' },
  ybLbl: { fontFamily: F.m, color: C.dim, fontSize: 11, letterSpacing: 1 },
  ybVal: { fontFamily: F.b, fontSize: 15 },
  meter: { height: 10, backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, marginTop: 6 },
  meterFill: { height: '100%' },
  capt: { fontFamily: F.m, color: C.dim, fontSize: 10, marginTop: 4, letterSpacing: 1 },
  bottom: { paddingHorizontal: 12, gap: 10, paddingTop: 10 },
  tagRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 },
  tag: { fontFamily: F.b, color: C.bg, backgroundColor: C.fg, fontSize: 13, letterSpacing: 1.5, paddingHorizontal: 10, paddingVertical: 6 },
  bag: { fontFamily: F.m, color: C.dim, fontSize: 12 },
  next: { height: 60, backgroundColor: C.acc, alignItems: 'center', justifyContent: 'center' },
  nextTxt: { fontFamily: F.b, color: C.bg, fontSize: 20, letterSpacing: 3 },
  attr: { fontFamily: F.r, color: C.dim, fontSize: 10, textAlign: 'right', paddingHorizontal: 4, paddingBottom: 6 },
})
