import * as Haptics from 'expo-haptics'

// One place for vibration, so the mute switch (coming with the About sheet) can turn it all off.
export const fx = { on: true }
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
