import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio'
import * as Haptics from 'expo-haptics'

import { kvGet, kvSet } from './store'

// One place for vibration and sound, so the mute switch in the About sheet turns it all off.
export const fx = { on: kvGet('muted') !== '1' }
export const setMuted = (m: boolean) => { fx.on = !m; kvSet('muted', m ? '1' : '0') }
const run = (f: () => Promise<void>) => { if (fx.on) f().catch(() => {}) }
const I = Haptics.ImpactFeedbackStyle
const later = (ms: number, f: () => void) => setTimeout(f, ms)

// Original synthesized sounds (scripts/make-sfx.py). Players are made once and rewound on each play.
const SRC = {
  tick: require('../../assets/sfx/tick.wav'), go: require('../../assets/sfx/go.wav'),
  buy: require('../../assets/sfx/buy.wav'), sell: require('../../assets/sfx/sell.wav'),
  r0: require('../../assets/sfx/r0.wav'), r25: require('../../assets/sfx/r25.wav'), r50: require('../../assets/sfx/r50.wav'),
  r75: require('../../assets/sfx/r75.wav'), r100: require('../../assets/sfx/r100.wav'),
}
type Snd = keyof typeof SRC
const players: Partial<Record<Snd, AudioPlayer>> = {}
let modeSet = false
function play(k: Snd) {
  if (!fx.on) return
  try {
    if (!modeSet) { modeSet = true; setAudioModeAsync({ interruptionMode: 'mixWithOthers', playsInSilentMode: false }).catch(() => {}) }
    const p = (players[k] ??= createAudioPlayer(SRC[k]))
    p.volume = 0.7
    p.seekTo(0).catch(() => {})
    p.play()
  } catch {}
}
/** Load all sounds up front so the first one isn't late. */
export const preloadSounds = () => { (Object.keys(SRC) as Snd[]).forEach((k) => { players[k] ??= createAudioPlayer(SRC[k]) }) }

export const buzz = {
  tick: () => run(() => Haptics.impactAsync(I.Light)),
  count: () => { play('tick'); run(() => Haptics.impactAsync(I.Light)) },
  go: () => { play('go'); run(() => Haptics.impactAsync(I.Heavy)) },
  buy: () => { play('buy'); run(() => Haptics.impactAsync(I.Heavy)) },
  sell: () => { play('sell'); run(() => Haptics.impactAsync(I.Medium)) },
  /** Stronger and longer the higher the points. */
  reveal: (points: number) => {
    play(points >= 100 ? 'r100' : points >= 75 ? 'r75' : points >= 50 ? 'r50' : points >= 25 ? 'r25' : 'r0')
    if (points >= 100) { [0, 110, 220, 380].forEach((t) => later(t, () => run(() => Haptics.impactAsync(I.Heavy)))) }
    else if (points >= 75) { [0, 120].forEach((t) => later(t, () => run(() => Haptics.impactAsync(I.Heavy)))) }
    else if (points >= 50) run(() => Haptics.impactAsync(I.Heavy))
    else if (points >= 25) run(() => Haptics.impactAsync(I.Medium))
    else run(() => Haptics.impactAsync(I.Light))
  },
}
