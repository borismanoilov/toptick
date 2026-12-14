import { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { getToday, reveal, submit, type DayResult, type DaySet, type RevealResult } from '@/game/api'
import { PlayScreen } from '@/game/PlayScreen'
import { Result } from '@/game/Result'
import { Reveal } from '@/game/Reveal'
import { deviceId } from '@/game/store'
import { C, F } from '@/game/theme'

type Trade = { buy: number | null; sell: number | null }
type Round = { trade: Trade; result: RevealResult; bagBefore: number; bagAfter: number }
type Phase = { k: 'play' } | { k: 'scoring' } | { k: 'reveal' } | { k: 'result' }

// A day: exactly 6 charts (play, then reveal card), then the result screen. Start screen comes in step 4.
export default function Game() {
  const [set, setSet] = useState<DaySet | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [i, setI] = useState(0)
  const [phase, setPhase] = useState<Phase>({ k: 'play' })
  const [rounds, setRounds] = useState<Round[]>([])
  const [dayRes, setDayRes] = useState<DayResult | null>(null)
  const [subFailed, setSubFailed] = useState(false)
  const [reopen, setReopen] = useState<number | null>(null)

  const load = () => { setErr(null); getToday().then(setSet, (e) => setErr(String(e))) }
  useEffect(load, [])

  const bag = rounds.length ? rounds[rounds.length - 1].bagAfter : 1000
  const N = set ? Math.min(6, set.charts.length) : 6

  const done = async (trade: Trade) => {
    if (!set) return
    setPhase({ k: 'scoring' })
    try {
      const result = await reveal({ date: set.date, mode: 'daily', i, ...trade })
      setRounds((r) => [...r, { trade, result, bagBefore: bag, bagAfter: bag * (1 + (result.r ?? 0)) }])
      setPhase({ k: 'reveal' })
    } catch (e) { setErr(String(e)) }
  }

  const sendDay = (rs: Round[]) => {
    if (!set) return
    setSubFailed(false)
    submit({ date: set.date, device: deviceId(), trades: rs.map((r) => r.trade) }).then(setDayRes, () => setSubFailed(true))
  }

  const next = () => {
    if (i + 1 >= N) { setPhase({ k: 'result' }); sendDay(rounds); return }
    setI(i + 1); setPhase({ k: 'play' })
  }

  if (err) return (
    <Center><Pressable onPress={load}><Text style={{ fontFamily: F.b, color: C.acc, fontSize: 18 }}>RETRY</Text></Pressable></Center>
  )
  if (!set) return <Center><ActivityIndicator color={C.acc} /></Center>

  if (phase.k === 'result') {
    const r = reopen !== null ? rounds[reopen] : null
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
        <View style={{ flex: 1 }}>
          <Result date={set.date} day={set.day ?? 1} rounds={rounds.map((x) => x.result)} bag={bag} res={dayRes} failed={subFailed}
            onRetry={() => sendDay(rounds)} onOpen={setReopen} />
          {r && reopen !== null && (
            <Reveal key={`o${reopen}`} chart={set.charts[reopen]} trade={r.trade} result={r.result} bagBefore={r.bagBefore} bagAfter={r.bagAfter}
              label={`CHART ${reopen + 1}/${N}`} nextLabel="BACK" onNext={() => setReopen(null)} />
          )}
        </View>
      </SafeAreaView>
    )
  }

  const chart = set.charts[i]
  const inReveal = phase.k === 'reveal'
  const shownRounds = inReveal ? rounds.slice(0, -1) : rounds
  const cur = rounds[rounds.length - 1]
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={{ flex: 1 }}>
        {/* the finished chart stays underneath; the reveal card slides up over it */}
        <PlayScreen key={i} chart={chart} index={i} label={`CHART ${i + 1}/${N}`} scores={shownRounds.map((r) => r.result.points)}
          bag={shownRounds.length ? shownRounds[shownRounds.length - 1].bagAfter : 1000} firstEver={i === 0} onDone={done} />
        {inReveal && cur && (
          <Reveal key={`r${i}`} chart={chart} trade={cur.trade} result={cur.result} bagBefore={cur.bagBefore} bagAfter={cur.bagAfter}
            label={`CHART ${i + 1}/${N}`} nextLabel={i + 1 >= N ? 'RESULT' : 'NEXT'} onNext={next} />
        )}
      </View>
    </SafeAreaView>
  )
}

function Center({ children }: { children: React.ReactNode }) {
  return <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}>{children}</View>
}
