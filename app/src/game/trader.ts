import { C } from './theme'
import { BEST } from './Chart'

export const CALLOUT_COL: Record<string, string> = {
  'TOP TICK': C.acc, SNIPER: C.up, 'CLEAN EXIT': '#8BE6B4', 'PAPER HANDS': C.fg,
  BAGHOLDER: '#FF9F43', 'EXIT LIQUIDITY': C.dn, DODGED: BEST, 'SAT OUT': '#9AA09B', 'MISSED IT': '#B07CFF',
}

/** "You trade like a ___", from the day's six callouts. */
export function traderType(callouts: string[], total: number): string {
  const n = (...k: string[]) => callouts.filter((c) => k.includes(c)).length
  if (n('TOP TICK', 'SNIPER') >= 3) return 'SNIPER'
  if (n('DODGED', 'SAT OUT', 'MISSED IT') >= 4) return 'GHOST'
  if (n('BAGHOLDER', 'EXIT LIQUIDITY') >= 3) return 'BAGHOLDER'
  if (n('PAPER HANDS') >= 3) return 'PAPER HANDS'
  if (n('DODGED') >= 2 && total >= 300) return 'SURVIVOR'
  if (total >= 400) return 'TRADER'
  return 'DEGEN'
}

export const article = (w: string) => (/^[AEIOU]/.test(w) ? 'an' : 'a')
