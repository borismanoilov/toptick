import { Circle, DashPathEffect, Group, LinearGradient, Line, Path, Rect, Skia, Text, drawAsImage, useFont, vec, type SkFont } from '@shopify/react-native-skia'
import { File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'

import { ATTRIBUTION } from './Attribution'
import { CALLOUT_COL, article } from './trader'
import { C } from './theme'

const FONT_M = require('@expo-google-fonts/martian-mono/600SemiBold/MartianMono_600SemiBold.ttf')
const FONT_B = require('@expo-google-fonts/martian-mono/800ExtraBold/MartianMono_800ExtraBold.ttf')

const W = 1080, H = 1350, PAD = 72

export type ShareData = {
  day: number
  total: number
  points: number[]
  callouts: string[]
  type: string
  curve: number[] | null
  better: number | null
  source: 'players' | 'random' | null
}

/** Fonts for the share card. Load once on the result screen. */
export function useShareFonts() {
  const score = useFont(FONT_B, 230), big = useFont(FONT_B, 72), mid = useFont(FONT_B, 34), sm = useFont(FONT_M, 26), xs = useFont(FONT_M, 22)
  return score && big && mid && sm && xs ? { score, big, mid, sm, xs } : null
}
type Fonts = NonNullable<ReturnType<typeof useShareFonts>>

/** Draws the card offscreen, saves a PNG and opens the share sheet. No token names or images. */
export async function shareCard(d: ShareData, f: Fonts) {
  const img = await drawAsImage(<Card d={d} f={f} />, { width: W, height: H })
  if (!img) throw new Error('draw')
  const file = new File(Paths.cache, `toptick-${d.day}.png`)
  if (file.exists) file.delete()
  file.create()
  file.write(img.encodeToBytes())
  await Sharing.shareAsync(file.uri, { mimeType: 'image/png', dialogTitle: 'TOP TICK' })
}

function Card({ d, f }: { d: ShareData; f: Fonts }) {
  const right = (font: SkFont, t: string) => W - PAD - font.getTextWidth(t)
  const scoreW = f.score.getTextWidth(String(d.total))

  // distribution curve
  const cTop = 540, cBase = 760, cL = PAD, cR = W - PAD
  const X = (v: number) => cL + (v / 600) * (cR - cL)
  let line = null, area = null
  if (d.curve) {
    const pts = d.curve.map((v, i) => ({ x: X(i * 10), y: cBase - v * (cBase - cTop) }))
    const b = Skia.PathBuilder.Make().moveTo(pts[0].x, pts[0].y)
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)]
      b.cubicTo(p1.x + (p2.x - p0.x) / 6, p1.y + (p2.y - p0.y) / 6, p2.x - (p3.x - p1.x) / 6, p2.y - (p3.y - p1.y) / 6, p2.x, p2.y)
    }
    line = b.build()
    area = Skia.PathBuilder.MakeFromPath(line).lineTo(cR, cBase).lineTo(cL, cBase).close().build()
  }
  const youX = X(Math.min(600, Math.max(0, d.total)))

  // six candles
  const lTop = 880, lBase = 1100
  const LY = (p: number) => lBase - (p / 100) * (lBase - lTop)
  const colX = (i: number) => PAD + ((W - 2 * PAD) / 6) * (i + 0.5)
  const typeLine = `I TRADE LIKE ${article(d.type).toUpperCase()}`

  return (
    <Group>
      <Rect x={0} y={0} width={W} height={H} color={C.bg} />
      <Rect x={0} y={0} width={W} height={10} color={C.acc} />
      <Text x={PAD} y={130} text="TOP TICK" font={f.mid} color={C.acc} />
      <Text x={right(f.mid, `#${d.day}`)} y={130} text={`#${d.day}`} font={f.mid} color={C.dim} />

      <Text x={PAD - 10} y={360} text={String(d.total)} font={f.score} color={C.fg} />
      <Text x={PAD + scoreW + 10} y={360} text="/600" font={f.big} color={C.dim} />
      {d.better !== null && (
        <Text x={PAD} y={430} text={`BETTER THAN ${d.better}% OF ${d.source === 'players' ? "TODAY'S PLAYERS" : 'RANDOM TRADERS'}`} font={f.xs} color={C.fg} />
      )}

      <Line p1={vec(cL, cBase)} p2={vec(cR, cBase)} color={C.line} strokeWidth={2} />
      {area && (
        <Path path={area}>
          <LinearGradient start={vec(0, cTop)} end={vec(0, cBase)} colors={['rgba(228,255,60,0.35)', 'rgba(228,255,60,0.02)']} />
        </Path>
      )}
      {line && <Path path={line} style="stroke" strokeWidth={4} color={C.acc} />}
      <Line p1={vec(youX, cTop - 20)} p2={vec(youX, cBase)} color={C.fg} strokeWidth={3} />
      <Text x={youX - f.xs.getTextWidth('YOU') / 2} y={cTop - 30} text="YOU" font={f.xs} color={C.fg} />

      {[25, 50, 75].map((v) => (
        <Line key={v} p1={vec(PAD, LY(v))} p2={vec(W - PAD, LY(v))} color={C.line} strokeWidth={2}><DashPathEffect intervals={[8, 8]} /></Line>
      ))}
      <Line p1={vec(PAD, lBase)} p2={vec(W - PAD, lBase)} color={C.dim} strokeWidth={2} />
      {d.points.map((p, i) => {
        const c = CALLOUT_COL[d.callouts[i]] ?? C.fg, x = colX(i), y = LY(p), good = p >= 50
        const t = String(p)
        return (
          <Group key={i}>
            <Line p1={vec(x, y)} p2={vec(x, lBase)} color={c} strokeWidth={3} opacity={0.6} />
            <Circle cx={x} cy={y} r={40} color={c} opacity={0.1} />
            <Rect x={x - 12} y={y - 26} width={24} height={52} color={good ? c : C.bg} />
            <Rect x={x - 12} y={y - 26} width={24} height={52} color={c} style="stroke" strokeWidth={4} />
            <Text x={x - f.xs.getTextWidth(t) / 2} y={y - 40} text={t} font={f.xs} color={c} />
            <Text x={x - f.xs.getTextWidth(String(i + 1)) / 2} y={lBase + 66} text={String(i + 1)} font={f.xs} color={C.dim} />
          </Group>
        )
      })}

      <Text x={PAD} y={1222} text={typeLine} font={f.xs} color={C.dim} />
      <Text x={PAD} y={1300} text={d.type} font={f.big} color={C.acc} />
      <Text x={right(f.xs, ATTRIBUTION)} y={1222} text={ATTRIBUTION} font={f.xs} color={C.dim} />
    </Group>
  )
}
