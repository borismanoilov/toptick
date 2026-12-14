import { useEffect, useRef, useState } from 'react'
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native'

import type { ChartData, RevealResult } from './api'
import { Chart } from './Chart'
import { money, pct } from './format'
import { C, F } from './theme'

type Props = {
  chart: ChartData
  trade: { buy: number | null; sell: number | null }
  result: RevealResult
  bagBefore: number
  bagAfter: number
  onNext: () => void
}

// One moment at a time: 0 callout + points, 1 chart with spots + symbol, 2 tag, 3 NEXT
const STAGE_MS = [1300, 1300, 700]

export function Reveal({ chart, trade, result, bagBefore, bagAfter, onNext }: Props) {
  const [stage, setStage] = useState(0)
  const [pts, setPts] = useState(0)
  const topTick = result.callout === 'TOP TICK'
  const flash = useRef(new Animated.Value(topTick ? 1 : 0)).current
  const pop = useRef(new Animated.Value(0.6)).current

  useEffect(() => {
    Animated.spring(pop, { toValue: 1, useNativeDriver: true, speed: 30, bounciness: 8 }).start()
    if (topTick) Animated.timing(flash, { toValue: 0, duration: 900, easing: Easing.out(Easing.quad), useNativeDriver: false }).start()
    // points roll up
    const start = Date.now(), dur = 600
    const t = setInterval(() => {
      const k = Math.min(1, (Date.now() - start) / dur)
      setPts(Math.round(result.points * k))
      if (k >= 1) clearInterval(t)
    }, 30)
    return () => clearInterval(t)
  }, [flash, pop, result.points, topTick])

  useEffect(() => {
    if (stage >= 3) return
    const t = setTimeout(() => setStage(stage + 1), STAGE_MS[stage])
    return () => clearTimeout(t)
  }, [stage])

  const good = result.points >= 50
  const bg = flash.interpolate({ inputRange: [0, 1], outputRange: [C.bg, C.acc] })
  const sell = trade.buy === null ? null : trade.sell ?? 59

  return (
    <Animated.View style={[s.root, { backgroundColor: bg }]}>
      <Pressable style={{ flex: 1 }} onPress={() => setStage((v) => Math.min(3, v + 1))}>
        <View style={s.head}>
          <Animated.Text style={[s.callout, { color: good ? C.acc : C.fg, transform: [{ scale: pop }] }]} numberOfLines={1} adjustsFontSizeToFit>
            {result.callout}
          </Animated.Text>
          <Text style={s.pts}>+{pts}</Text>
          <View style={s.row}>
            {result.r !== null && <Text style={[s.small, { color: result.r >= 0 ? C.up : C.dn }]}>{pct(result.r)}</Text>}
            <Text style={s.small}>{money(bagBefore)} → <Text style={{ color: bagAfter >= bagBefore ? C.up : C.dn }}>{money(bagAfter)}</Text></Text>
          </View>
        </View>

        {stage >= 1 && (
          <View style={s.chartWrap}>
            <View style={s.symRow}>
              <Text style={s.sym}>${result.symbol}</Text>
              <View style={s.legend}>
                <Text style={[s.legendTxt, { color: C.acc }]}>▲▼ YOU</Text>
                <Text style={s.legendTxt}>△▽ BEST</Text>
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <Chart candles={chart.candles} shown={chart.candles.length} entry={trade.buy} exit={sell} best={result.best} />
            </View>
          </View>
        )}
        {stage < 1 && <View style={{ flex: 1 }} />}

        <View style={s.bottom}>
          {stage >= 2 && <Text style={s.tag}>{result.tag}</Text>}
          {stage >= 3 && (
            <Pressable onPress={onNext} style={s.next}><Text style={s.nextTxt}>NEXT</Text></Pressable>
          )}
          <Text style={s.attr}>Powered by CoinGecko</Text>
        </View>
      </Pressable>
    </Animated.View>
  )
}

const s = StyleSheet.create({
  root: { flex: 1 },
  head: { paddingHorizontal: 16, paddingTop: 28 },
  callout: { fontFamily: F.b, fontSize: 56, letterSpacing: -2 },
  pts: { fontFamily: F.b, color: C.fg, fontSize: 32, marginTop: 2 },
  row: { flexDirection: 'row', gap: 16, marginTop: 6 },
  small: { fontFamily: F.m, color: C.dim, fontSize: 12 },
  chartWrap: { flex: 1, marginTop: 16, borderTopWidth: 1, borderTopColor: C.line },
  symRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8 },
  sym: { fontFamily: F.b, color: C.fg, fontSize: 18 },
  legend: { flexDirection: 'row', gap: 12 },
  legendTxt: { fontFamily: F.m, color: C.fg, fontSize: 10 },
  bottom: { paddingHorizontal: 12, paddingBottom: 4, gap: 10 },
  tag: { alignSelf: 'flex-start', fontFamily: F.b, color: C.bg, backgroundColor: C.fg, fontSize: 14, letterSpacing: 1.5, paddingHorizontal: 10, paddingVertical: 6, marginLeft: 4 },
  next: { height: 64, backgroundColor: C.acc, alignItems: 'center', justifyContent: 'center' },
  nextTxt: { fontFamily: F.b, color: C.bg, fontSize: 20, letterSpacing: 3 },
  attr: { fontFamily: F.r, color: C.dim, fontSize: 10, textAlign: 'right', paddingHorizontal: 4, paddingBottom: 4 },
})
