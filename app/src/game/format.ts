export function usd(v: number): string {
  if (!isFinite(v)) return '-'
  const a = Math.abs(v)
  if (a >= 1e9) return `$${(v / 1e9).toFixed(2)}B`
  if (a >= 1e6) return `$${(v / 1e6).toFixed(2)}M`
  if (a >= 1e3) return `$${(v / 1e3).toFixed(1)}K`
  if (a >= 1) return `$${v.toFixed(2)}`
  // small prices: 4 significant digits
  return `$${v.toPrecision(4)}`
}
export function money(v: number): string {
  return `$${Math.round(v).toLocaleString('en-US')}`
}
export function pct(r: number, digits = 1): string {
  const s = (Math.abs(r) * 100).toFixed(digits)
  return `${r >= 0 ? '▲ +' : '▼ -'}${s}%`
}
export function age(min: number): string {
  if (min < 60) return `${min}m`
  const h = Math.floor(min / 60)
  if (h < 48) return `${h}h ${min % 60}m`
  return `${Math.floor(h / 24)}d`
}
