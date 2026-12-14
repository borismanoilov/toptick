import * as Haptics from 'expo-haptics'

import { kvGet, kvSet } from './store'

// One place for vibration and sound, so the mute switch in the About sheet turns it all off.
export const fx = { on: kvGet('muted') !== '1' }
export const setMuted = (m: boolean) => { fx.on = !m; kvSet('muted', m ? '1' : '0') }
const run = (f: () => Promise<void>) => { if (fx.on) f().catch(() => {}) }
const I = Haptics.ImpactFeedbackStyle
const later = (ms: number, f: () => void) => setTimeout(f, ms)

export const buzz = {
  tick: () => run(() => Haptics.impactAsync(I.Light)),
  go: () => run(() => Haptics.impactAsync(I.Heavy)),
  buy: () => run(() => Haptics.impactAsync(I.Heavy)),
  sell: () => run(() => Haptics.impactAsync(I.Medium)),
  /** Stronger and longer the higher the points. */
  reveal: (points: number) => {
    if (points >= 100) { [0, 110, 220, 380].forEach((t) => later(t, () => run(() => Haptics.impactAsync(I.Heavy)))) }
    else if (points >= 75) { [0, 120].forEach((t) => later(t, () => run(() => Haptics.impactAsync(I.Heavy)))) }
    else if (points >= 50) run(() => Haptics.impactAsync(I.Heavy))
    else if (points >= 25) run(() => Haptics.impactAsync(I.Medium))
    else run(() => Haptics.impactAsync(I.Light))
  },
}
