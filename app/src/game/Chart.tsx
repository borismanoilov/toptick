import { Canvas, Circle, DashPathEffect, Group, Line, Path, Rect, Skia, Text, useFont, vec, type SkFont, type SkPath, type SkPathBuilder } from '@shopify/react-native-skia'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { View, type LayoutChangeEvent } from 'react-native'

import type { Candle } from './api'
import { C } from './theme'

export type Win = { start: number; count: number } // which slots of `all` fill the width

type Props = {
  all: Candle[]           // extra history + 20 history + 60 play
  p0: number              // index in `all` of the first play candle
  shown: number           // how many of `all` are visible
  view: Win
  slideMs?: number        // when `view` changes, glide to it over this long
  entry: number | null    // play index of my buy
  exit: number | null     // play index of my sell
  best?: { buy: number; sell: number } // reveal only
  worst?: number | null   // reveal only: play index of the worst exit after my buy
}

const VOL_H = 0.16 // share of height for volume bars
const PAD_R = 44   // right gutter for labels
const TOP = 14
export const MA_N = 10
export const STOP = 0.15
const SPIKE_X = 4  // volume this many times the previous 20-minute average = spike (at most one per 5 minutes)
export const BEST = '#4FC3F7'
const FONT = require('@expo-google-fonts/martian-mono/600SemiBold/MartianMono_600SemiBold.ttf')
const FONT_B = require('@expo-google-fonts/martian-mono/800ExtraBold/MartianMono_800ExtraBold.ttf')

/** Moving average of closes and volume-spike flags. Each value only looks backwards. */
export function clues(all: Candle[]) {
  const ma: (number | null)[] = [], spike: boolean[] = []
  for (let i = 0; i < all.length; i++) {
    if (i >= MA_N - 1) { let s = 0; for (let j = i - MA_N + 1; j <= i; j++) s += all[j].c; ma.push(s / MA_N) } else ma.push(null)
    const from = Math.max(0, i - 20); let v = 0
    for (let j = from; j < i; j++) v += all[j].v
    const avg = i > from ? v / (i - from) : 0
    const recent = spike.slice(Math.max(0, i - 5)).some(Boolean)
    spike.push(i >= 5 && avg > 0 && all[i].v >= SPIKE_X * avg && !recent)
  }
  return { ma, spike }
}

/** Price range of the candles that are both shown and inside the window. */
function rangeOf(all: Candle[], shown: number, v: Win) {
  const a = Math.max(0, Math.ceil(v.start - 0.01)), b = Math.min(shown, Math.ceil(v.start + v.count))
  let hi = -Infinity, lo = Infinity, vmax = 0
  for (let i = a; i < b; i++) { hi = Math.max(hi, all[i].h); lo = Math.min(lo, all[i].l); vmax = Math.max(vmax, all[i].v) }
  if (!isFinite(hi)) { hi = all[shown - 1].h; lo = all[shown - 1].l }
  return { hi, lo, vmax: vmax || 1 }
}

type Layers = { wick: SkPathBuilder; wickDn: SkPathBuilder; up: SkPathBuilder; dn: SkPathBuilder; volUp: SkPathBuilder; volDn: SkPathBuilder; ma: SkPathBuilder; n: number; maStarted: boolean }

/**
 * Candles + volume + clues, drawn with Skia. Candle shapes are built once, in data units
 * (x = candle index, y = price / reference), and only new candles are appended each tick.
 * Each frame just maps those shapes to the screen with one matrix.
 */
export const Chart = memo(function Chart({ all, p0, shown, view, slideMs = 0, entry, exit, best, worst }: Props) {
  const [size, setSize] = useState({ w: 0, h: 0 })
  const onLayout = (e: LayoutChangeEvent) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })
  const font = useFont(FONT, 9), fontB = useFont(FONT_B, 9)
  const { ma, spike } = useMemo(() => clues(all), [all])
  const ref = all[0]?.c || 1
  const vref = useMemo(() => Math.max(1, ...all.map((k) => k.v)), [all])

  // glide between windows (and between their price ranges) instead of jumping
  const [tw, setTw] = useState<{ from: Win; to: Win; e: number }>({ from: view, to: view, e: 1 })
  const cur = useRef(view)
  useEffect(() => {
    const from = cur.current, to = view
    if (from.start === to.start && from.count === to.count) return
    if (!slideMs) { cur.current = to; setTw({ from: to, to, e: 1 }); return }
    const t0 = Date.now()
    let raf = 0
    const step = () => {
      const k = Math.min(1, (Date.now() - t0) / slideMs), e = 1 - Math.pow(1 - k, 3)
      cur.current = { start: from.start + (to.start - from.start) * e, count: from.count + (to.count - from.count) * e }
      setTw({ from, to, e })
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [view.start, view.count, slideMs])
  const v: Win = { start: tw.from.start + (tw.to.start - tw.from.start) * tw.e, count: tw.from.count + (tw.to.count - tw.from.count) * tw.e }

  // shapes in data units, appended as candles arrive
  const layers = useRef<Layers | null>(null)
  const layersFor = useRef<Candle[] | null>(null)
  if (layersFor.current !== all) {
    const B = () => Skia.PathBuilder.Make()
    layers.current = { wick: B(), wickDn: B(), up: B(), dn: B(), volUp: B(), volDn: B(), ma: B(), n: 0, maStarted: false }
    layersFor.current = all
  }
  const L = layers.current!
  for (; L.n < shown; L.n++) {
    const i = L.n, k = all[i], up = k.c >= k.o
    const o = k.o / ref, c = k.c / ref;
    (up ? L.wick : L.wickDn).moveTo(i, k.h / ref).lineTo(i, k.l / ref)
    const body = Skia.XYWHRect(i - 0.35, Math.min(o, c), 0.7, Math.abs(c - o));
    (up ? L.up : L.dn).addRect(body);
    (up ? L.volUp : L.volDn).addRect(Skia.XYWHRect(i - 0.35, 0, 0.7, k.v / vref))
    if (ma[i] != null) { if (L.maStarted) L.ma.lineTo(i, ma[i]! / ref); else { L.ma.moveTo(i, ma[i]! / ref); L.maStarted = true } }
  }

  const { w, h } = size
  if (!w || !shown) return <View style={{ flex: 1 }} onLayout={onLayout} />

  // screen mapping (price range eases along with the window)
  const rTo = rangeOf(all, shown, tw.to), rFrom = tw.e < 1 ? rangeOf(all, shown, tw.from) : rTo
  const lerp = (a: number, b: number) => a + (b - a) * tw.e
  const hi = lerp(rFrom.hi, rTo.hi), lo = lerp(rFrom.lo, rTo.lo), vmax = lerp(rFrom.vmax, rTo.vmax)
  const priceH = h * (1 - VOL_H) - TOP - 10, volH = h * VOL_H - 2
  const span = hi - lo || hi * 0.01 || 1
  const slot = (w - PAD_R - 6) / v.count
  const X = (i: number) => 4 + (i - v.start) * slot + slot / 2
  const Y = (p: number) => TOP + ((hi - p) / span) * priceH
  const k = (priceH / span) * ref
  const mPrice = Skia.Matrix().postScale(slot, -k).postTranslate(4 + slot / 2 - v.start * slot, TOP + (hi / span) * priceH)
  const mVol = Skia.Matrix().postScale(slot, -(volH * vref) / vmax).postTranslate(4 + slot / 2 - v.start * slot, h)
  const map = (b: SkPathBuilder, m: ReturnType<typeof Skia.Matrix>): SkPath => Skia.PathBuilder.Make().addPath(b.build(), m).build()

  const last = all[shown - 1]
  const at = (j: number) => all[p0 + j]
  const entryPrice = entry !== null ? at(entry)?.c : null
  const lastMa = ma[shown - 1]
  // while holding: trailing stop 15% under the highest price since the buy (only ever moves up)
  let stopP: number | null = null
  if (entry !== null && exit === null && !best) {
    let top = 0
    for (let i = p0 + entry; i < shown; i++) top = Math.max(top, all[i].h)
    stopP = top * (1 - STOP)
  }
  const stopY = stopP !== null ? Y(stopP) : null
  // right-hand labels: keep STOP and MA clear of the NOW tag and of each other
  const nowY = Y(last.c)
  const clear = (y: number, from: number, gap: number) => (Math.abs(y - from) < gap ? from + (y >= from ? gap : -gap) : y)
  const stopLblY = stopY !== null ? clear(stopY, nowY, 15) : null
  let maLblY = lastMa != null ? clear(Y(lastMa), nowY, 15) : 0
  if (stopLblY !== null && Math.abs(maLblY - stopLblY) < 12) {
    maLblY = stopLblY + (maLblY >= stopLblY ? 12 : -12)
    if (Math.abs(maLblY - nowY) < 15) maLblY = stopLblY + (stopLblY >= nowY ? 12 : -12)
  }
  const plotR = w - PAD_R
  const spikes: number[] = []
  for (let i = Math.max(0, Math.floor(v.start)); i < shown; i++) if (spike[i]) spikes.push(i)

  return (
    <View style={{ flex: 1 }} onLayout={onLayout}>
      <Canvas style={{ flex: 1 }}>
        {[0, 1, 2, 3, 4].map((g) => <Line key={g} p1={vec(0, TOP + (g * priceH) / 4)} p2={vec(w, TOP + (g * priceH) / 4)} color={C.line} strokeWidth={1} />)}
        <Rect x={0} y={TOP} width={Math.max(0, Math.min(plotR, X(p0 - 1) + slot / 2))} height={priceH} color="rgba(255,255,255,0.025)" />
        <Line p1={vec(0, Y(hi))} p2={vec(plotR + 2, Y(hi))} color={C.dim} strokeWidth={1}><DashPathEffect intervals={[3, 3]} /></Line>
        <Group clip={Skia.XYWHRect(0, 0, plotR, h)}>
          <Path path={map(L.wick, mPrice)} style="stroke" strokeWidth={1} color={C.up} />
          <Path path={map(L.wickDn, mPrice)} style="stroke" strokeWidth={1} color={C.dn} />
          <Path path={map(L.up, mPrice)} color={C.up} />
          <Path path={map(L.up, mPrice)} style="stroke" strokeWidth={1} color={C.up} />
          <Path path={map(L.dn, mPrice)} color={C.bg} />
          <Path path={map(L.dn, mPrice)} style="stroke" strokeWidth={1} color={C.dn} />
          <Path path={map(L.volUp, mVol)} color={C.up} opacity={0.45} />
          <Path path={map(L.volDn, mVol)} color={C.dn} opacity={0.45} />
          {spikes.map((i) => <Circle key={i} cx={X(i)} cy={h - (all[i].v / vmax) * volH - 6} r={2.6} color={C.acc} />)}
          <Path path={map(L.ma, mPrice)} style="stroke" strokeWidth={1.3} color={C.fg} opacity={0.5} />
        </Group>
        {font && <Text x={plotR + 6} y={Y(hi) + 3.5} text="PEAK" font={font} color={C.dim} />}
        {entryPrice != null && !best && (
          <Group>
            <Line p1={vec(Math.max(0, X(p0 + entry!)), Y(entryPrice))} p2={vec(plotR + 2, Y(entryPrice))} color={C.acc} strokeWidth={1} />
            {font && <Text x={plotR + 6} y={Y(entryPrice) + 3.5} text="IN" font={font} color={C.acc} />}
          </Group>
        )}
        {stopY !== null && stopY >= TOP && stopY <= TOP + priceH && (
          <Group>
            <Line p1={vec(0, stopY)} p2={vec(plotR + 2, stopY)} color={C.dn} strokeWidth={1.2}><DashPathEffect intervals={[6, 4]} /></Line>
            {fontB && <Text x={plotR + 6} y={stopLblY! + 3.5} text="STOP" font={fontB} color={C.dn} />}
          </Group>
        )}
        {!best && lastMa != null && font && <Text x={plotR + 6} y={maLblY + 3.5} text={`MA${MA_N}`} font={font} color={C.dim} />}
        {!best && (
          <Group>
            <Rect x={plotR + 2} y={Y(last.c) - 8} width={PAD_R - 4} height={16} color={C.acc} />
            {fontB && <Text x={plotR + 6} y={Y(last.c) + 3.5} text="NOW" font={fontB} color={C.bg} />}
          </Group>
        )}
        {best && fontB && (
          <Marks fontB={fontB} X={X} Y={Y} p0={p0} at={at} entry={entry} exit={exit} best={best} worst={worst ?? null} top={TOP} bottom={TOP + priceH} plotR={plotR} />
        )}
      </Canvas>
    </View>
  )
})

type MarkProps = {
  fontB: SkFont; X: (i: number) => number; Y: (p: number) => number; p0: number; at: (j: number) => Candle
  entry: number | null; exit: number | null; best: { buy: number; sell: number }; worst: number | null
  top: number; bottom: number; plotR: number
}

/**
 * Reveal marks: dashed guide per trade point, a dot on the price, and a tag.
 * My tags sit in a row at the top, best ones in a row at the bottom; tags in a row never overlap.
 */
function Marks({ fontB, X, Y, p0, at, entry, exit, best, worst, top, bottom, plotR }: MarkProps) {
  type M = { j: number; label: string; col: string; row: 'top' | 'bot'; solid: boolean }
  const marks: M[] = [
    { j: best.buy, label: 'BEST BUY', col: BEST, row: 'bot', solid: false },
    { j: best.sell, label: 'BEST SELL', col: BEST, row: 'bot', solid: false },
  ]
  if (entry !== null) marks.push({ j: entry, label: 'BUY', col: C.acc, row: 'top', solid: true })
  if (entry !== null && exit !== null) marks.push({ j: exit, label: 'SELL', col: C.acc, row: 'top', solid: true })
  const TAG_H = 15, PADX = 4
  const placed: (M & { x: number; tx: number; tw: number; ty: number })[] = []
  for (const row of ['top', 'bot'] as const) {
    let right = -Infinity
    for (const m of marks.filter((q) => q.row === row).sort((a, b) => a.j - b.j)) {
      const tw = fontB.getTextWidth(m.label) + PADX * 2
      const x = X(p0 + m.j)
      let tx = Math.max(0, Math.min(plotR - tw, x - tw / 2))
      if (tx < right + 3) tx = right + 3
      if (tx + tw > plotR) { // no room on the right: push the earlier tags left instead
        tx = plotR - tw
        for (let q = placed.length - 1; q >= 0 && placed[q].row === row; q--) {
          const nx = Math.min(placed[q].tx, (q === placed.length - 1 ? tx : placed[q + 1].tx) - placed[q].tw - 3)
          placed[q].tx = Math.max(0, nx)
        }
      }
      right = tx + tw
      placed.push({ ...m, x, tx, tw, ty: row === 'top' ? top - 12 : bottom - TAG_H + 4 })
    }
  }
  return (
    <Group>
      {placed.map((m, i) => {
        const py = Y(at(m.j).c)
        return (
          <Group key={i}>
            <Line p1={vec(m.x, m.row === 'top' ? m.ty + TAG_H : m.ty)} p2={vec(m.x, py)} color={m.col} strokeWidth={1}><DashPathEffect intervals={[4, 3]} /></Line>
            <Circle cx={m.x} cy={py} r={3.5} color={m.col} />
            <Rect x={m.tx} y={m.ty} width={m.tw} height={TAG_H} color={m.solid ? m.col : C.bg} />
            {!m.solid && <Rect x={m.tx + 0.5} y={m.ty + 0.5} width={m.tw - 1} height={TAG_H - 1} color={m.col} style="stroke" strokeWidth={1} />}
            <Text x={m.tx + PADX} y={m.ty + 11} text={m.label} font={fontB} color={m.solid ? C.bg : m.col} />
          </Group>
        )
      })}
      {worst !== null && worst !== entry && worst !== exit && <Cross x={X(p0 + worst)} y={Y(at(worst).c)} />}
    </Group>
  )
}

function Cross({ x, y }: { x: number; y: number }) {
  const s = 4.5
  const b = Skia.PathBuilder.Make().moveTo(x - s, y - s).lineTo(x + s, y + s).moveTo(x + s, y - s).lineTo(x - s, y + s)
  return <Path path={b.build()} style="stroke" strokeWidth={2} color={C.dn} />
}
