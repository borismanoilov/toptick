import { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { getToday, reveal, type DaySet, type RevealResult } from '@/game/api'
import { PlayScreen } from '@/game/PlayScreen'
import { Reveal } from '@/game/Reveal'
import { C, F } from '@/game/theme'

type Trade = { buy: number | null; sell: number | null }
type Phase = { k: 'play' } | { k: 'scoring'; trade: Trade } | { k: 'reveal'; trade: Trade; result: RevealResult; bagBefore: number }

// Step 2 of the build: today's charts, play + reveal, one after another. Start screen and result card come next.
export default function Game() {
  const [set, setSet] = useState<DaySet | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [i, setI] = useState(0)
  const [phase, setPhase] = useState<Phase>({ k: 'play' })
  const [scores, setScores] = useState<number[]>([])
  const [bag, setBag] = useState(1000)

  const load = () => { setErr(null); getToday().then(setSet, (e) => setErr(String(e))) }
  useEffect(load, [])

  const done = async (trade: Trade) => {
    if (!set) return
    setPhase({ k: 'scoring', trade })
    try {
      const result = await reveal({ date: set.date, mode: 'daily', i, ...trade })
      const bagBefore = bag
      setBag(bag * (1 + (result.r ?? 0)))
      setScores((s) => [...s, result.points])
      setPhase({ k: 'reveal', trade, result, bagBefore })
    } catch (e) { setErr(String(e)) }
  }

  if (err) return (
    <Center><Pressable onPress={load}><Text style={{ fontFamily: F.b, color: C.acc, fontSize: 18 }}>RETRY</Text></Pressable></Center>
  )
  if (!set || phase.k === 'scoring') return <Center><ActivityIndicator color={C.acc} /></Center>
  const chart = set.charts[i]

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      {phase.k === 'play' ? (
        <PlayScreen key={i} chart={chart} index={i} scores={scores} bag={bag} firstEver={i === 0} onDone={done} />
      ) : (
        <Reveal chart={chart} trade={phase.trade} result={phase.result} bagBefore={phase.bagBefore} bagAfter={bag}
          onNext={() => { setI((i + 1) % set.charts.length); setPhase({ k: 'play' }) }} />
      )}
    </SafeAreaView>
  )
}

function Center({ children }: { children: React.ReactNode }) {
  return <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}>{children}</View>
}
