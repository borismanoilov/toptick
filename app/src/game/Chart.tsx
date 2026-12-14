import { useMemo, useState } from 'react'
import { View, type LayoutChangeEvent } from 'react-native'
import Svg, { Circle, G, Line, Path, Polyline, Rect, Text as SvgText } from 'react-native-svg'

import type { Candle } from './api'
import { C, F } from './theme'

export type Win = { start: number; count: number } // which slots of `all` fill the width (fractional while sliding)

type Props = {
  all: Candle[]           // extra history + 20 history + 60 play
  p0: number              // index in `all` of the first play candle
  shown: number           // how many of `all` are visible
  view: Win
  entry: number | null    // play index of my buy
  exit: number | null     // play index of my sell
  best?: { buy: number; sell: number } // reveal only
  worst?: number | null   // reveal only: play index of the worst exit after my buy
}

const VOL_H = 0.16 // share of height for volume bars
const PAD_R = 44   // right gutter for labels
export const MA_N = 10
const SPIKE_X = 4  // volume this many times the previous 20-minute average = spike (at most one per 5 minutes)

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

/**
 * Candles + volume + clues. The price scale only uses candles already shown and in view,
 * so the axis never hints at what comes next.
 */
export function Chart({ all, p0, shown, view, entry, exit, best, worst }: Props) {
  const [size, setSize] = useState({ w: 0, h: 0 })
  const onLayout = (e: LayoutChangeEvent) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })
  const { ma, spike } = useMemo(() => clues(all), [all])
  const { w, h } = size

  const i0 = Math.max(0, Math.floor(view.start)), i1 = Math.min(shown, Math.ceil(view.start + view.count))
  const vis = all.slice(Math.max(0, Math.ceil(view.start - 0.01)), i1)

  let body = null
  if (w > 0 && vis.length) {
    const top = 14, priceH = h * (1 - VOL_H) - top - 10, volTop = h * (1 - VOL_H)
    const hi = Math.max(...vis.map((k) => k.h)), lo = Math.min(...vis.map((k) => k.l))
    const span = hi - lo || hi * 0.01 || 1
    const y = (v: number) => top + ((hi - v) / span) * priceH
    const slot = (w - PAD_R - 6) / view.count, bw = Math.max(1.2, slot * 0.7)
    const x = (i: number) => 4 + (i - view.start) * slot + slot / 2
    const vmax = Math.max(...vis.map((k) => k.v), 1)
    const last = all[i1 - 1]
    const label = (yy: number, txt: string, col: string) => (
      <SvgText x={w - PAD_R + 6} y={yy + 3.5} fill={col} fontSize={9} fontFamily={F.m}>{txt}</SvgText>
    )
    const at = (j: number) => all[p0 + j]
    const entryPrice = entry !== null ? at(entry)?.c : null
    const idx: number[] = []
    for (let i = i0; i < i1; i++) idx.push(i)
    const maPts = idx.filter((i) => ma[i] != null && x(i) >= 0).map((i) => `${x(i).toFixed(1)},${y(ma[i]!).toFixed(1)}`).join(' ')
    const lastMa = ma[i1 - 1]

    body = (
      <Svg width={w} height={h}>
        {[0, 1, 2, 3, 4].map((g) => (
          <Line key={g} x1={0} x2={w} y1={top + (g * priceH) / 4} y2={top + (g * priceH) / 4} stroke={C.line} strokeWidth={1} />
        ))}
        {/* history shade */}
        <Rect x={0} y={top} width={Math.max(0, Math.min(w - PAD_R, x(p0 - 1) + slot / 2))} height={priceH} fill="rgba(255,255,255,0.025)" />
        {/* peak so far */}
        <Line x1={0} x2={w - PAD_R + 2} y1={y(hi)} y2={y(hi)} stroke={C.dim} strokeDasharray="3 3" strokeWidth={1} />
        {label(y(hi), 'PEAK', C.dim)}
        {entryPrice != null && (
          <G>
            <Line x1={Math.max(0, x(p0 + entry!))} x2={w - PAD_R + 2} y1={y(entryPrice)} y2={y(entryPrice)} stroke={C.acc} strokeWidth={1} />
            {label(y(entryPrice), 'IN', C.acc)}
          </G>
        )}
        {idx.map((i) => {
          const k = all[i], up = k.c >= k.o, col = up ? C.up : C.dn, xx = x(i)
          if (xx < -slot) return null
          const yt = y(Math.max(k.o, k.c)), bh = Math.max(1.2, Math.abs(y(k.o) - y(k.c)))
          const vh = (k.v / vmax) * (h - volTop - 2)
          return (
            <G key={i}>
              <Line x1={xx} x2={xx} y1={y(k.h)} y2={y(k.l)} stroke={col} strokeWidth={1} />
              {up ? (
                <Rect x={xx - bw / 2} y={yt} width={bw} height={bh} fill={col} />
              ) : (
                <Rect x={xx - bw / 2 + 0.5} y={yt + 0.5} width={Math.max(0.5, bw - 1)} height={Math.max(0.5, bh - 1)} fill={C.bg} stroke={col} strokeWidth={1} />
              )}
              <Rect x={xx - bw / 2} y={h - vh} width={bw} height={vh} fill={col} opacity={0.45} />
              {spike[i] && <Circle cx={xx} cy={h - vh - 5} r={2.6} fill={C.acc} />}
            </G>
          )
        })}
        {/* moving average */}
        {maPts.includes(' ') && <Polyline points={maPts} fill="none" stroke={C.fg} strokeOpacity={0.5} strokeWidth={1.3} />}
        {lastMa != null && !best && label(y(lastMa) + (Math.abs(y(lastMa) - y(last.c)) < 14 ? 14 : 0), `MA${MA_N}`, C.dim)}
        {/* live price tag */}
        {!best && (
          <G>
            <Rect x={w - PAD_R + 2} y={y(last.c) - 8} width={PAD_R - 4} height={16} fill={C.acc} />
            <SvgText x={w - PAD_R + 6} y={y(last.c) + 3.5} fill={C.bg} fontSize={9} fontFamily={F.b}>NOW</SvgText>
          </G>
        )}
        {/* reveal markers: best (outline), worst exit (red x), mine (accent, solid) */}
        {best && (
          <G>
            <Marker x={x(p0 + best.buy)} y={y(at(best.buy).l) + 14} dir="up" col={C.fg} hollow />
            <Marker x={x(p0 + best.sell)} y={y(at(best.sell).h) - 14} dir="down" col={C.fg} hollow />
            {worst != null && <Cross x={x(p0 + worst)} y={y(at(worst).l) + 14} />}
            {entry !== null && <Marker x={x(p0 + entry)} y={y(at(entry).l) + 14} dir="up" col={C.acc} />}
            {entry !== null && exit !== null && <Marker x={x(p0 + exit)} y={y(at(exit).h) - 14} dir="down" col={C.acc} />}
          </G>
        )}
      </Svg>
    )
  }
  return <View style={{ flex: 1 }} onLayout={onLayout}>{body}</View>
}

function Marker({ x, y, dir, col, hollow }: { x: number; y: number; dir: 'up' | 'down'; col: string; hollow?: boolean }) {
  const s = 7
  const d = dir === 'up' ? `M${x} ${y - s} L${x + s} ${y + s * 0.6} L${x - s} ${y + s * 0.6} Z` : `M${x} ${y + s} L${x + s} ${y - s * 0.6} L${x - s} ${y - s * 0.6} Z`
  return hollow ? <Path d={d} fill="none" stroke={col} strokeWidth={1.5} /> : <Path d={d} fill={col} />
}

function Cross({ x, y }: { x: number; y: number }) {
  const s = 5
  return <Path d={`M${x - s} ${y - s} L${x + s} ${y + s} M${x + s} ${y - s} L${x - s} ${y + s}`} stroke={C.dn} strokeWidth={2} />
}
