import { Canvas, Circle, DashPathEffect, Group, LinearGradient, Line, Path, Skia, rect, vec } from '@shopify/react-native-skia'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, Animated, Easing, Pressable, ScrollView, Share, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native'
import { useDerivedValue, useSharedValue, withTiming, Easing as REasing } from 'react-native-reanimated'

import type { DayResult } from './api'
import { money } from './format'
import { buzz } from './fx'
import { article, CALLOUT_COL, traderType } from './trader'
import { SaveButton } from './Save'
import { shareCard, useShareFonts } from './ShareCard'
import { C, F } from './theme'

export type Round = { points: number; callout: string; r: number | null }

type Props = {
  date: string
  day: number
  rounds: Round[]
  bag: number
  res: DayResult | null     // null while the server answers
  failed: boolean
  onRetry: () => void
  onOpen: (i: number) => void
  onHome: () => void
}

const CURVE_H = 132, CURVE_MS = 1300

export function Result({ date, day, rounds, bag, res, failed, onRetry, onOpen, onHome }: Props) {
  const total = rounds.reduce((a, r) => a + r.points, 0)
  const [shownTotal, setShownTotal] = useState(0)
  const type = traderType(rounds.map((r) => r.callout), total)

  // score counts up
  useEffect(() => {
    const t0 = Date.now(), dur = 1100
    const iv = setInterval(() => {
      const k = Math.min(1, (Date.now() - t0) / dur)
      setShownTotal(Math.round(total * (1 - Math.pow(1 - k, 3))))
      if (k >= 1) clearInterval(iv)
    }, 30)
    return () => clearInterval(iv)
  }, [total])

  const fonts = useShareFonts()
  const [sharing, setSharing] = useState(false)
  const share = async () => {
    if (!fonts || sharing) return
    setSharing(true)
    try {
      await shareCard({
        day, total, points: rounds.map((r) => r.points), callouts: rounds.map((r) => r.callout), type,
        curve: res?.curve ?? null, better: res?.better ?? null, source: res?.source ?? null,
      }, fonts)
    } catch {
      Share.share({ message: `TOP TICK #${day}  ${total}/600` }).catch(() => {})
    }
    setSharing(false)
  }

  return (
    <View style={s.root}>
      <View style={s.head}>
        <Pressable onPress={onHome} hitSlop={12}><Text style={s.brand}>← TOP TICK</Text></Pressable>
        <Text style={s.day}>#{day}</Text>
      </View>

      <View style={s.scoreRow}>
        <Text style={s.score}>{shownTotal}</Text>
        <Text style={s.of}>/600</Text>
      </View>

      <Curve res={res} total={total} />
      <View style={s.better}>
        {res ? (
          <Text style={s.betterTxt}>
            BETTER THAN <Text style={{ color: C.acc }}>{res.better}%</Text> OF {res.source === 'players' ? "TODAY'S PLAYERS" : 'RANDOM TRADERS'}
          </Text>
        ) : failed ? (
          <Pressable onPress={onRetry}><Text style={[s.betterTxt, { color: C.acc }]}>RETRY</Text></Pressable>
        ) : <ActivityIndicator color={C.acc} size="small" />}
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 16 }}>
        <Text style={s.lbl}>TRADE LOG</Text>
        <TradeLog rounds={rounds} onOpen={onOpen} />
        <View style={s.typeBox}>
          <Text style={s.lbl}>YOU TRADE LIKE {article(type).toUpperCase()}</Text>
          <Text style={s.type}>{type}</Text>
        </View>
        <View style={s.bagRow}>
          <Text style={s.lbl}>BAG</Text>
          <Text style={s.bag}>{money(1000)} → <Text style={{ color: bag > 1000 ? C.up : bag < 1000 ? C.dn : C.fg }}>{money(bag)}</Text></Text>
        </View>
        <Stats rounds={rounds} />
        <Text style={s.attr}>Powered by CoinGecko</Text>
      </ScrollView>

      <View style={s.bottom}>
        <SaveButton date={date} sign={res?.sign ?? null} />
        <Pressable onPress={share} style={[s.share, (!fonts || sharing) && { opacity: 0.6 }]}><Text style={s.shareTxt}>SHARE</Text></Pressable>
      </View>
    </View>
  )
}

/** Smooth distribution of day scores 0..600 with area fill. Draws in, then the YOU marker appears. */
function Curve({ res, total }: { res: DayResult | null; total: number }) {
  const [w, setW] = useState(0)
  const p = useSharedValue(0)
  const H = CURVE_H, top = 10, base = H - 18
  const X = (v: number) => 6 + (v / 600) * (w - 12)

  const { line, area } = useMemo(() => {
    const b = Skia.PathBuilder.Make()
    if (!res || !w) return { line: b.build(), area: b.build() }
    const pts = res.curve.map((d, i) => ({ x: X(i * 10), y: base - d * (base - top) }))
    b.moveTo(pts[0].x, pts[0].y)
    for (let i = 0; i < pts.length - 1; i++) { // Catmull-Rom to cubic: smooth through every point
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)]
      b.cubicTo(p1.x + (p2.x - p0.x) / 6, p1.y + (p2.y - p0.y) / 6, p2.x - (p3.x - p1.x) / 6, p2.y - (p3.y - p1.y) / 6, p2.x, p2.y)
    }
    const line = b.build()
    const a = Skia.PathBuilder.MakeFromPath(line).lineTo(pts[pts.length - 1].x, base).lineTo(pts[0].x, base).close()
    return { line, area: a.build() }
  }, [res, w])

  useEffect(() => {
    if (res && w) p.value = withTiming(1, { duration: CURVE_MS, easing: REasing.out(REasing.cubic) })
  }, [res, w])

  const youX = X(Math.min(600, Math.max(0, total)))
  const youY = useMemo(() => {
    if (!res) return base
    const f = total / 10, i = Math.min(59, Math.floor(f)), d = res.curve[i] + (res.curve[i + 1] - res.curve[i]) * (f - i)
    return base - d * (base - top)
  }, [res, total, w])
  const clip = useDerivedValue(() => rect(0, 0, w * p.value, H))
  const youOn = useDerivedValue(() => Math.max(0, Math.min(1, (p.value * w - youX) / 20 + 1)) * (p.value > 0.02 ? 1 : 0))

  return (
    <View style={{ height: H, marginHorizontal: 12 }} onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}>
      {w > 0 && (
        <Canvas style={{ flex: 1 }}>
          <Line p1={vec(0, base)} p2={vec(w, base)} color={C.line} strokeWidth={1} />
          <Group clip={clip}>
            <Path path={area}>
              <LinearGradient start={vec(0, top)} end={vec(0, base)} colors={['rgba(228,255,60,0.35)', 'rgba(228,255,60,0.02)']} />
            </Path>
            <Path path={line} style="stroke" strokeWidth={2} color={C.acc} />
          </Group>
          <Group opacity={youOn}>
            <Line p1={vec(youX, top - 6)} p2={vec(youX, base)} color={C.fg} strokeWidth={1.5} />
            <Circle cx={youX} cy={youY} r={5} color={C.fg} />
            <Circle cx={youX} cy={youY} r={9} color={C.fg} opacity={0.2} />
          </Group>
        </Canvas>
      )}
      <View style={s.axis} pointerEvents="none">
        {[0, 300, 600].map((v) => <Text key={v} style={s.axisTxt}>{v}</Text>)}
      </View>
      {w > 0 && res && <YouLabel x={youX} w={w} />}
    </View>
  )
}

function YouLabel({ x, w }: { x: number; w: number }) {
  const o = useRef(new Animated.Value(0)).current
  useEffect(() => { Animated.timing(o, { toValue: 1, duration: 250, delay: CURVE_MS * (x / w), useNativeDriver: true }).start() }, [])
  return <Animated.Text style={[s.you, { opacity: o, left: Math.max(0, Math.min(w - 30, x - 15)) }]}>YOU</Animated.Text>
}

const LOG_H = 234, LOG_PAD_L = 30, LOG_PAD_B = 36, LOG_PAD_T = 36

/** x = charts 1-6, y = 0-100 points. Each chart drops in as a glowing candle on a stem. Tap to reopen. */
function TradeLog({ rounds, onOpen }: { rounds: Round[]; onOpen: (i: number) => void }) {
  const [w, setW] = useState(0)
  const drops = useRef(rounds.map(() => new Animated.Value(0))).current
  const plotH = LOG_H - LOG_PAD_B - LOG_PAD_T
  const Y = (pts: number) => LOG_PAD_T + plotH * (1 - pts / 100)

  useEffect(() => {
    if (!w) return
    const t = setTimeout(() => {
      Animated.stagger(240, drops.map((d) => Animated.timing(d, { toValue: 1, duration: 420, easing: Easing.bounce, useNativeDriver: true }))).start()
      drops.forEach((_, i) => setTimeout(() => buzz.tick(), 240 * i + 300))
    }, CURVE_MS)
    return () => clearTimeout(t)
  }, [w])

  const col = (i: number) => LOG_PAD_L + ((w - LOG_PAD_L) / 6) * (i + 0.5)
  return (
    <View style={{ height: LOG_H, marginHorizontal: 12, overflow: 'hidden' }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0 && (
        <Canvas style={StyleSheet.absoluteFill}>
          {[25, 50, 75].map((v) => (
            <Line key={v} p1={vec(LOG_PAD_L, Y(v))} p2={vec(w, Y(v))} color={C.line} strokeWidth={1}><DashPathEffect intervals={[4, 4]} /></Line>
          ))}
          <Line p1={vec(LOG_PAD_L, Y(0))} p2={vec(w, Y(0))} color={C.dim} strokeWidth={1} />
        </Canvas>
      )}
      {[0, 25, 50, 75, 100].map((v) => <Text key={v} style={[s.yTxt, { top: Y(v) - 7 }]}>{v}</Text>)}
      {w > 0 && rounds.map((r, i) => {
        const c = CALLOUT_COL[r.callout] ?? C.fg, x = col(i), y = Y(r.points), good = r.points >= 50
        const drop = drops[i]
        return (
          <Pressable key={i} onPress={() => onOpen(i)} style={[s.hit, { left: x - 26, width: 52 }]}>
            <Animated.View style={{ ...StyleSheet.absoluteFill, opacity: drop, transform: [{ translateY: drop.interpolate({ inputRange: [0, 1], outputRange: [-90, 0] }) }] }}>
              <View style={[s.stem, { left: 25.25, top: y, height: Y(0) - y, backgroundColor: c }]} />
              <View style={[s.glow2, { left: 26 - 17, top: y - 22, backgroundColor: c }]} />
              <View style={[s.glow1, { left: 26 - 12, top: y - 17, backgroundColor: c }]} />
              <View style={[s.candle, { left: 26 - 6, top: y - 13, borderColor: c, backgroundColor: good ? c : C.bg }]} />
              <Text style={[s.ptsTxt, { top: y - 34, color: c }]}>{r.points}</Text>
            </Animated.View>
            <Text style={[s.xTxt, { top: Y(0) + 17 }]}>{i + 1}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

function Stats({ rounds }: { rounds: Round[] }) {
  const taken = rounds.filter((r) => r.r !== null)
  const best = taken.length ? Math.max(...taken.map((r) => r.r!)) : null
  const wins = taken.filter((r) => r.r! > 0).length
  const dodged = rounds.filter((r) => r.callout === 'DODGED').length
  const chips: [string, string, string][] = [
    ['BEST TRADE', best === null ? '—' : `${best >= 0 ? '+' : ''}${(best * 100).toFixed(0)}%`, best === null ? C.dim : best >= 0 ? C.up : C.dn],
    ['WINNING', `${wins}/${taken.length}`, C.fg],
    ['DODGED', String(dodged), C.fg],
  ]
  return (
    <View style={s.chips}>
      {chips.map(([l, v, c]) => (
        <View key={l} style={s.chip}>
          <Text style={s.chipLbl}>{l}</Text>
          <Text style={[s.chipVal, { color: c }]} numberOfLines={1} adjustsFontSizeToFit>{v}</Text>
        </View>
      ))}
    </View>
  )
}

const s = StyleSheet.create({
  chips: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, marginTop: 14 },
  chip: { flex: 1, borderWidth: 1, borderColor: C.line, backgroundColor: C.panel, paddingVertical: 10, paddingHorizontal: 10 },
  chipLbl: { fontFamily: F.m, color: C.dim, fontSize: 9, letterSpacing: 1 },
  chipVal: { fontFamily: F.b, fontSize: 20, marginTop: 4 },
  attr: { fontFamily: F.r, color: C.dim, fontSize: 10, textAlign: 'right', paddingHorizontal: 16, marginTop: 14 },
  ptsTxt: { position: 'absolute', left: 0, width: 52, textAlign: 'center', fontFamily: F.b, fontSize: 11 },
  root: { flex: 1, backgroundColor: C.bg },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 16, paddingTop: 14 },
  brand: { fontFamily: F.b, color: C.acc, fontSize: 15, letterSpacing: 2 },
  day: { fontFamily: F.m, color: C.dim, fontSize: 13 },
  scoreRow: { flexDirection: 'row', alignItems: 'baseline', paddingHorizontal: 16, marginTop: 4 },
  score: { fontFamily: F.b, color: C.fg, fontSize: 84, letterSpacing: -4, lineHeight: 100 },
  of: { fontFamily: F.m, color: C.dim, fontSize: 22, marginLeft: 6 },
  axis: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 2 },
  axisTxt: { fontFamily: F.r, color: C.dim, fontSize: 9 },
  you: { position: 'absolute', top: -4, width: 30, textAlign: 'center', fontFamily: F.b, color: C.fg, fontSize: 9 },
  better: { height: 34, justifyContent: 'center', paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: C.line },
  betterTxt: { fontFamily: F.m, color: C.fg, fontSize: 11, letterSpacing: 0.5 },
  lbl: { fontFamily: F.m, color: C.dim, fontSize: 10, letterSpacing: 1.5, paddingHorizontal: 16, marginTop: 14, marginBottom: 6 },
  yTxt: { position: 'absolute', left: 0, width: 24, textAlign: 'right', fontFamily: F.r, color: C.dim, fontSize: 9 },
  xTxt: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontFamily: F.m, color: C.dim, fontSize: 10 },
  hit: { position: 'absolute', top: 0, bottom: 0 },
  stem: { position: 'absolute', width: 1.5, opacity: 0.6 },
  glow2: { position: 'absolute', width: 34, height: 44, borderRadius: 17, opacity: 0.08 },
  glow1: { position: 'absolute', width: 24, height: 34, borderRadius: 12, opacity: 0.16 },
  candle: { position: 'absolute', width: 12, height: 26, borderWidth: 2 },
  typeBox: { marginTop: 6 },
  type: { fontFamily: F.b, color: C.acc, fontSize: 34, letterSpacing: -1, paddingHorizontal: 16 },
  bagRow: { marginTop: 4 },
  bag: { fontFamily: F.b, color: C.fg, fontSize: 18, paddingHorizontal: 16 },
  bottom: { flexDirection: 'row', gap: 8, marginHorizontal: 12, marginBottom: 8 },
  share: { flex: 1, height: 60, backgroundColor: C.acc, alignItems: 'center', justifyContent: 'center' },
  shareTxt: { fontFamily: F.b, color: C.bg, fontSize: 20, letterSpacing: 3 },
})
