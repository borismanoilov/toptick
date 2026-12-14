import { useState } from 'react'
import { View, type LayoutChangeEvent } from 'react-native'
import Svg, { G, Line, Path, Rect, Text as SvgText } from 'react-native-svg'

import type { Candle } from './api'
import { C, F, HIST } from './theme'

type Props = {
  candles: Candle[]       // all 80 (history + play)
  shown: number           // how many are visible (history included)
  entry: number | null    // play index of my buy
  exit: number | null     // play index of my sell
  best?: { buy: number; sell: number } // reveal only
}

const VOL_H = 0.16 // share of height for volume bars
const PAD_R = 44   // right gutter for labels

/**
 * Candles + volume. The price scale only ever uses candles already shown,
 * so the axis never hints at what comes next.
 */
export function Chart({ candles, shown, entry, exit, best }: Props) {
  const [size, setSize] = useState({ w: 0, h: 0 })
  const onLayout = (e: LayoutChangeEvent) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })
  const { w, h } = size
  const vis = candles.slice(0, shown)

  let body = null
  if (w > 0 && vis.length) {
    const top = 14, priceH = h * (1 - VOL_H) - top - 10, volTop = h * (1 - VOL_H)
    const hi = Math.max(...vis.map((k) => k.h)), lo = Math.min(...vis.map((k) => k.l))
    const span = hi - lo || hi * 0.01 || 1
    const y = (v: number) => top + ((hi - v) / span) * priceH
    const slot = (w - PAD_R - 6) / candles.length, bw = Math.max(1.5, slot * 0.7)
    const x = (i: number) => 4 + i * slot + slot / 2
    const vmax = Math.max(...vis.map((k) => k.v), 1)
    const last = vis[vis.length - 1]
    const peak = hi
    const label = (yy: number, txt: string, col: string) => (
      <SvgText x={w - PAD_R + 6} y={yy + 3.5} fill={col} fontSize={9} fontFamily={F.m}>{txt}</SvgText>
    )
    const entryPrice = entry !== null ? candles[HIST + entry]?.c : null

    body = (
      <Svg width={w} height={h}>
        {[0, 1, 2, 3, 4].map((g) => (
          <Line key={g} x1={0} x2={w} y1={top + (g * priceH) / 4} y2={top + (g * priceH) / 4} stroke={C.line} strokeWidth={1} />
        ))}
        {/* history shade */}
        <Rect x={0} y={top} width={x(HIST - 1) + slot / 2} height={priceH} fill="rgba(255,255,255,0.025)" />
        {/* peak so far */}
        <Line x1={0} x2={w - PAD_R + 2} y1={y(peak)} y2={y(peak)} stroke={C.dim} strokeDasharray="3 3" strokeWidth={1} />
        {label(y(peak), 'PEAK', C.dim)}
        {entryPrice != null && (
          <G>
            <Line x1={x(HIST + entry!)} x2={w - PAD_R + 2} y1={y(entryPrice)} y2={y(entryPrice)} stroke={C.acc} strokeWidth={1} />
            {label(y(entryPrice), 'IN', C.acc)}
          </G>
        )}
        {vis.map((k, i) => {
          const up = k.c >= k.o, col = up ? C.up : C.dn
          const yt = y(Math.max(k.o, k.c)), bh = Math.max(1.2, Math.abs(y(k.o) - y(k.c)))
          const vh = (k.v / vmax) * (h - volTop - 2)
          return (
            <G key={i}>
              <Line x1={x(i)} x2={x(i)} y1={y(k.h)} y2={y(k.l)} stroke={col} strokeWidth={1} />
              {up ? (
                <Rect x={x(i) - bw / 2} y={yt} width={bw} height={bh} fill={col} />
              ) : (
                <Rect x={x(i) - bw / 2 + 0.5} y={yt + 0.5} width={Math.max(0.5, bw - 1)} height={Math.max(0.5, bh - 1)} fill={C.bg} stroke={col} strokeWidth={1} />
              )}
              <Rect x={x(i) - bw / 2} y={h - vh} width={bw} height={vh} fill={col} opacity={0.45} />
            </G>
          )
        })}
        {/* live price tag */}
        {!best && (
          <G>
            <Rect x={w - PAD_R + 2} y={y(last.c) - 8} width={PAD_R - 4} height={16} fill={C.acc} />
            <SvgText x={w - PAD_R + 6} y={y(last.c) + 3.5} fill={C.bg} fontSize={9} fontFamily={F.b}>NOW</SvgText>
          </G>
        )}
        {/* reveal markers: mine (accent, solid) and best (outline) */}
        {best && (
          <G>
            <Marker x={x(HIST + best.buy)} y={y(candles[HIST + best.buy].l) + 14} dir="up" col={C.fg} hollow />
            <Marker x={x(HIST + best.sell)} y={y(candles[HIST + best.sell].h) - 14} dir="down" col={C.fg} hollow />
            {entry !== null && <Marker x={x(HIST + entry)} y={y(candles[HIST + entry].l) + 14} dir="up" col={C.acc} />}
            {entry !== null && exit !== null && <Marker x={x(HIST + exit)} y={y(candles[HIST + exit].h) - 14} dir="down" col={C.acc} />}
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
