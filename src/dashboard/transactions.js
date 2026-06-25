/**
 * Demo transaction generator.
 *
 * Mirrors the scoring distribution used by the story's live ticker (`pushTx`):
 * ~86% normal, ~11% suspicious, ~3% fraud — each with an Isolation-Forest-style
 * risk score. Behaviour, not identity: amount, time, location, frequency.
 */

const CITIES = [
  'Amsterdam', 'Rotterdam', 'Den Haag', 'Utrecht', 'Eindhoven', 'Groningen',
  'Tilburg', 'Almere', 'Breda', 'Nijmegen', 'Lagos', 'Kiev', 'Manila', 'Bogotá',
]
const CHANNELS = ['iDEAL', 'Creditcard', 'SEPA', 'Apple Pay', 'PayPal']

export const VERDICTS = {
  NORMAAL: { label: 'NORMAAL', color: '#5fb6dc' },
  VERDACHT: { label: 'VERDACHT', color: '#f0b454' },
  FRAUDE: { label: 'FRAUDE', color: '#ef4444' },
}

function randomTransaction() {
  const id = Math.random().toString(16).slice(2, 8).toUpperCase()
  const amount = +(Math.random() * 2400 + 12).toFixed(2)
  const hh = String((Math.random() * 24) | 0).padStart(2, '0')
  const mm = String((Math.random() * 60) | 0).padStart(2, '0')

  const r = Math.random()
  let score, verdict
  if (r < 0.86) { score = (Math.random() * 32) | 0; verdict = 'NORMAAL' }
  else if (r < 0.97) { score = 55 + ((Math.random() * 25) | 0); verdict = 'VERDACHT' }
  else { score = 85 + ((Math.random() * 15) | 0); verdict = 'FRAUDE' }

  // Fraud cases skew toward off-hours and unfamiliar locations.
  const offHours = verdict !== 'NORMAAL' && Math.random() < 0.6
  const time = offHours
    ? `0${(Math.random() * 4) | 0}:${mm}`
    : `${hh}:${mm}`

  return {
    id: 'TX-' + id,
    amount,
    time,
    city: CITIES[(Math.random() * CITIES.length) | 0],
    channel: CHANNELS[(Math.random() * CHANNELS.length) | 0],
    score,
    verdict,
  }
}

export function generateTransactions(n = 40) {
  return Array.from({ length: n }, randomTransaction)
    .sort((a, b) => b.score - a.score)
}

export function summarize(transactions) {
  const total = transactions.length
  const verdacht = transactions.filter((t) => t.verdict === 'VERDACHT').length
  const fraude = transactions.filter((t) => t.verdict === 'FRAUDE').length
  const avgScore = total
    ? Math.round(transactions.reduce((s, t) => s + t.score, 0) / total)
    : 0
  const flaggedVolume = transactions
    .filter((t) => t.verdict !== 'NORMAAL')
    .reduce((s, t) => s + t.amount, 0)
  return { total, verdacht, fraude, avgScore, flaggedVolume }
}

/** Bucket scores into 10-point bins (0–9, 10–19, … 90–100) for the histogram. */
export function scoreHistogram(transactions) {
  const bins = Array.from({ length: 10 }, () => 0)
  transactions.forEach((t) => {
    const idx = Math.min(9, Math.floor(t.score / 10))
    bins[idx]++
  })
  return bins
}

export const euro = (n) =>
  '€ ' + n.toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
