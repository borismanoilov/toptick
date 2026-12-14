import { View } from 'react-native'

import { C } from './theme'

/** Six slots. Each finished chart drops its score in as a candle: height = points, filled = 50+, hollow below. */
export function Slots({ scores, current, height = 34 }: { scores: number[]; current: number; height?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 6, height, alignItems: 'flex-end' }}>
      {Array.from({ length: 6 }, (_, i) => {
        const p = scores[i]
        const done = p !== undefined
        const good = done && p >= 50
        const col = good ? C.up : C.dn
        const hh = done ? Math.max(4, (p / 100) * height) : height
        return (
          <View key={i} style={{ flex: 1, height, justifyContent: 'flex-end', borderBottomWidth: 1, borderBottomColor: i === current ? C.acc : C.line }}>
            {done && (
              <View style={{ height: hh, marginHorizontal: '30%', backgroundColor: good ? col : 'transparent', borderWidth: good ? 0 : 1.5, borderColor: col }} />
            )}
          </View>
        )
      })}
    </View>
  )
}
