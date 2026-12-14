import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { reveal, submit, type DayResult, type DaySet, type RevealResult } from './api'
import { PlayScreen } from './PlayScreen'
import { Result } from './Result'
import { Reveal } from './Reveal'
import { deviceId } from './store'
import { C, F } from './theme'

type Trade = { buy: number | null; sell: number | null }
type Round = { trade: Trade; result: RevealResult; bagBefore: number; bagAfter: number }
type Phase = { k: 'play' } | { k: 'scoring' } | { k: 'reveal' } | { k: 'result' }

// A run: exactly 6 charts (play, then reveal card). Daily ends on the result screen; practice just ends.
export function Day({ set, mode, onExit }: { set: DaySet; mode: 'daily' | 'practice'; onExit: () => void }) {
  const [err, setErr] = useState<string | null>(null)
  const [i, setI] = useState(0)
  const [phase, setPhase] = useState<Phase>({ k: 'play' })
  const [rounds, setRounds] = useState<Round[]>([])
  const [dayRes, setDayRes] = useState<DayResult | null>(null)
  const [subFailed, setSubFailed] = useState(false)
  const [reopen, setReopen] = useState<number | null>(null)

  const bag = rounds.length ? rounds[rounds.length - 1].bagAfter : 1000
  const N = Math.min(6, set.charts.length)
  const label = (k: number) => (mode === 'daily' ? `CHART ${k + 1}/${N}` : `PRACTICE ${k + 1}/${N}`)

  const done = async (trade: Trade) => {
    setPhase({ k: 'scoring' })
    try {
      const result = await reveal({ date: set.date, mode, i: set.charts[i].i, ...trade })
      setRounds((r) => [...r, { trade, result, bagBefore: bag, bagAfter: bag * (1 + (result.r ?? 0)) }])
      setPhase({ k: 'reveal' })
    } catch (e) { setErr(String(e)) }
  }

  const sendDay = (rs: Round[]) => {
    setSubFailed(false)
    submit({ date: set.date, device: deviceId(), trades: rs.map((r) => r.trade) }).then(setDayRes, () => setSubFailed(true))
  }

  const next = () => {
    if (i + 1 >= N) {
      if (mode === 'practice') return onExit()
      setPhase({ k: 'result' }); sendDay(rounds); return
    }
    setI(i + 1); setPhase({ k: 'play' })
  }

  if (err) return (
    <Center><Pressable onPress={() => { setErr(null); setPhase({ k: 'play' }) }}><Text style={{ fontFamily: F.b, color: C.acc, fontSize: 18 }}>RETRY</Text></Pressable></Center>
  )

  if (phase.k === 'result') {
    const r = reopen !== null ? rounds[reopen] : null
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
        <View style={{ flex: 1 }}>
          <Result date={set.date} day={set.day ?? 1} rounds={rounds.map((x) => x.result)} bag={bag} res={dayRes} failed={subFailed}
            onRetry={() => sendDay(rounds)} onOpen={setReopen} onHome={onExit} />
          {r && reopen !== null && (
            <Reveal key={`o${reopen}`} chart={set.charts[reopen]} trade={r.trade} result={r.result} bagBefore={r.bagBefore} bagAfter={r.bagAfter}
              label={label(reopen)} nextLabel="BACK" onNext={() => setReopen(null)} />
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
        <PlayScreen key={i} chart={chart} index={i} label={label(i)} scores={shownRounds.map((r) => r.result.points)}
          bag={shownRounds.length ? shownRounds[shownRounds.length - 1].bagAfter : 1000} firstEver={i === 0 && mode === 'daily'} onDone={done} />
        {inReveal && cur && (
          <Reveal key={`r${i}`} chart={chart} trade={cur.trade} result={cur.result} bagBefore={cur.bagBefore} bagAfter={cur.bagAfter}
            label={label(i)} nextLabel={i + 1 >= N ? (mode === 'daily' ? 'RESULT' : 'DONE') : 'NEXT'} onNext={next} />
        )}
      </View>
    </SafeAreaView>
  )
}

function Center({ children }: { children: React.ReactNode }) {
  return <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}>{children}</View>
}
