import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { reveal, submit, type DayResult, type DaySet, type RevealResult } from './api'
import { PlayScreen } from './PlayScreen'
import { Result } from './Result'
import { Reveal } from './Reveal'
import { deviceId, getJSON, setJSON } from './store'
import { C, F } from './theme'

type Trade = { buy: number | null; sell: number | null }
type Round = { trade: Trade; result: RevealResult; bagBefore: number; bagAfter: number }
type Phase = { k: 'play' } | { k: 'scoring' } | { k: 'reveal' } | { k: 'result' } | { k: 'resume' }

/** The daily run on this phone. One play per day: saved after each chart, a quit resumes at the next chart. */
export type SavedRun = {
  rounds: Round[]
  started: number | null                                             // chart that was opened
  pending: { buy: number | null; sell: number | null; at: number } | null // its trade so far
  res: DayResult | null
}
const runKey = (date: string) => `run:${date}`
export const loadRun = (date: string) => getJSON<SavedRun>(runKey(date))
export const runDone = (set: DaySet) => (loadRun(set.date)?.rounds.length ?? 0) >= Math.min(6, set.charts.length)

// A run: exactly 6 charts (play, then reveal card). Daily ends on the result screen; practice just ends.
export function Day({ set, mode, onExit }: { set: DaySet; mode: 'daily' | 'practice'; onExit: () => void }) {
  const daily = mode === 'daily'
  const [saved] = useState(() => (daily ? loadRun(set.date) : null))
  const N = Math.min(6, set.charts.length)
  const [err, setErr] = useState<string | null>(null)
  const [rounds, setRounds] = useState<Round[]>(saved?.rounds ?? [])
  const [i, setI] = useState(Math.min(N - 1, saved?.rounds.length ?? 0))
  const [phase, setPhase] = useState<Phase>(() => {
    const n = saved?.rounds.length ?? 0
    if (n >= N) return { k: 'result' }
    if (saved && saved.started === n) return { k: 'resume' } // quit mid-chart: that chart is over
    return { k: 'play' }
  })
  const [dayRes, setDayRes] = useState<DayResult | null>(saved?.res ?? null)
  const [subFailed, setSubFailed] = useState(false)
  const [reopen, setReopen] = useState<number | null>(null)

  const bag = rounds.length ? rounds[rounds.length - 1].bagAfter : 1000
  const label = (k: number) => (mode === 'daily' ? `CHART ${k + 1}/${N}` : `PRACTICE ${k + 1}/${N}`)

  const store = (patch: Partial<SavedRun>) => {
    if (!daily) return
    const cur: SavedRun = loadRun(set.date) ?? { rounds: [], started: null, pending: null, res: null }
    setJSON(runKey(set.date), { ...cur, ...patch })
  }

  const scoreRound = async (trade: Trade, at: number, prev: Round[]) => {
    const before = prev.length ? prev[prev.length - 1].bagAfter : 1000
    const result = await reveal({ date: set.date, mode, i: set.charts[at].i, ...trade })
    const rs = [...prev, { trade, result, bagBefore: before, bagAfter: before * (1 + (result.r ?? 0)) }]
    store({ rounds: rs, started: null, pending: null })
    setRounds(rs)
    return rs
  }

  const retry = useRef<() => void>(() => {})
  const done = async (trade: Trade) => {
    setPhase({ k: 'scoring' })
    try { await scoreRound(trade, i, rounds); setPhase({ k: 'reveal' }) } catch (e) { retry.current = () => done(trade); setErr(String(e)) }
  }

  // resume after a quit mid-chart: score that chart with what was done before the quit, then go on
  const resume = async () => {
    const p = saved?.pending ?? null
    const trade: Trade = p ? { buy: p.buy, sell: p.buy === null ? null : p.sell ?? p.at } : { buy: null, sell: null }
    try {
      const rs = await scoreRound(trade, rounds.length, rounds)
      if (rs.length >= N) { setPhase({ k: 'result' }); sendDay(rs) } else { setI(rs.length); setPhase({ k: 'play' }) }
    } catch (e) { retry.current = resume; setErr(String(e)) }
  }
  useEffect(() => { if (phase.k === 'resume') resume() }, [])

  // a chart counts as played the moment it opens
  useEffect(() => { if (phase.k === 'play' && rounds.length === i) store({ started: i, pending: null }) }, [i, phase.k])

  const sendDay = (rs: Round[]) => {
    setSubFailed(false)
    submit({ date: set.date, device: deviceId(), trades: rs.map((r) => r.trade) }).then((r) => { setDayRes(r); store({ res: r }) }, () => setSubFailed(true))
  }
  useEffect(() => { if (phase.k === 'result' && !dayRes) sendDay(rounds) }, [])

  const next = () => {
    if (i + 1 >= N) {
      if (mode === 'practice') return onExit()
      setPhase({ k: 'result' }); sendDay(rounds); return
    }
    setI(i + 1); setPhase({ k: 'play' })
  }

  if (phase.k === 'resume' && err === null) return <Center><ActivityIndicator color={C.acc} /></Center>
  if (err) return (
    <Center><Pressable onPress={() => { setErr(null); retry.current() }}><Text style={{ fontFamily: F.b, color: C.acc, fontSize: 18 }}>RETRY</Text></Pressable></Center>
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
          bag={shownRounds.length ? shownRounds[shownRounds.length - 1].bagAfter : 1000} firstEver={i === 0 && daily} onDone={done}
          onProgress={daily ? (t) => store({ pending: t }) : undefined} />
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
