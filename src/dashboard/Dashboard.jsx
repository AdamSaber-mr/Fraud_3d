import { useMemo, useState } from 'react'
import {
  generateTransactions, summarize, scoreHistogram, euro, VERDICTS,
} from './transactions.js'

const MONO = "'IBM Plex Mono', monospace"
const SANS = "'Space Grotesk', sans-serif"

const kicker = {
  fontFamily: MONO, fontSize: 12, letterSpacing: '0.32em',
  textTransform: 'uppercase', color: '#5fceec',
}

function StatCard({ label, value, sub, accent }) {
  return (
    <div style={{
      flex: '1 1 180px', background: '#0e1626', border: '1px solid #1b2742',
      borderRadius: 6, padding: '20px 22px',
    }}>
      <div style={{ ...kicker, fontSize: 11, letterSpacing: '0.22em', marginBottom: 12 }}>{label}</div>
      <div style={{
        fontFamily: SANS, fontWeight: 600, fontSize: 34, lineHeight: 1,
        color: accent || '#eef3fb',
      }}>{value}</div>
      {sub && <div style={{ marginTop: 8, fontFamily: MONO, fontSize: 12, color: '#6a7d96' }}>{sub}</div>}
    </div>
  )
}

function ScoreHistogram({ transactions }) {
  const bins = useMemo(() => scoreHistogram(transactions), [transactions])
  const max = Math.max(1, ...bins)
  return (
    <div style={{
      background: '#0e1626', border: '1px solid #1b2742', borderRadius: 6, padding: '22px 24px',
    }}>
      <div style={{ ...kicker, fontSize: 11, letterSpacing: '0.22em', marginBottom: 18 }}>
        Verdeling risicoscores
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 150 }}>
        {bins.map((count, i) => {
          const lo = i * 10
          const color = lo >= 85 ? '#ef4444' : lo >= 55 ? '#f0b454' : '#38bdf8'
          return (
            <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
              <div style={{ fontFamily: MONO, fontSize: 11, color: '#6a7d96' }}>{count || ''}</div>
              <div style={{
                width: '100%', height: `${(count / max) * 110}px`, minHeight: count ? 3 : 0,
                background: color, borderRadius: '2px 2px 0 0', transition: 'height .4s ease',
              }} />
              <div style={{ fontFamily: MONO, fontSize: 10, color: '#46586f' }}>{lo}</div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function VerdictPill({ verdict }) {
  const v = VERDICTS[verdict]
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 7, fontFamily: MONO, fontSize: 11,
      letterSpacing: '0.12em', color: v.color,
    }}>
      <span style={{ width: 7, height: 7, borderRadius: '50%', background: v.color }} />
      {v.label}
    </span>
  )
}

function ScoreBar({ score, verdict }) {
  const color = VERDICTS[verdict].color
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 120 }}>
      <div style={{ flex: 1, height: 5, background: '#16223a', borderRadius: 3, overflow: 'hidden' }}>
        <div style={{ width: `${score}%`, height: '100%', background: color }} />
      </div>
      <span style={{ fontFamily: MONO, fontSize: 12, color: '#cdd9ec', width: 22, textAlign: 'right' }}>{score}</span>
    </div>
  )
}

export default function Dashboard({ onBack }) {
  const [transactions, setTransactions] = useState(() => generateTransactions(40))
  const [filter, setFilter] = useState('ALL')

  const stats = useMemo(() => summarize(transactions), [transactions])
  const rows = useMemo(
    () => (filter === 'ALL' ? transactions : transactions.filter((t) => t.verdict === filter)),
    [transactions, filter],
  )

  const filters = [
    { key: 'ALL', label: 'Alles' },
    { key: 'VERDACHT', label: 'Verdacht' },
    { key: 'FRAUDE', label: 'Fraude' },
  ]

  return (
    <div style={{ minHeight: '100vh', background: '#0a0e1a', color: '#eef3fb', fontFamily: SANS }}>
      <div style={{ maxWidth: 1120, margin: '0 auto', padding: '48px 28px 80px' }}>
        {/* header */}
        <div style={{
          display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start',
          justifyContent: 'space-between', marginBottom: 36,
        }}>
          <div>
            <div style={{ ...kicker, marginBottom: 14 }}>Dashboard · Fraudedetectie</div>
            <h1 style={{
              margin: 0, fontFamily: SANS, fontWeight: 600, fontSize: 'clamp(30px,4vw,48px)',
              letterSpacing: '-0.02em', lineHeight: 1.04,
            }}>De transacties van vannacht</h1>
            <p style={{ margin: '14px 0 0', maxWidth: '52ch', color: '#9db0cb', fontSize: 16, lineHeight: 1.6 }}>
              Het Isolation Forest scoorde elke betaling op afwijkend gedrag. De verdachte
              gevallen staan bovenaan en lichten op.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 12, flexShrink: 0 }}>
            <button
              data-hover-soft
              onClick={() => setTransactions(generateTransactions(40))}
              style={{
                padding: '12px 20px', background: '#38bdf8', color: '#06121f', border: 'none',
                borderRadius: 2, fontFamily: SANS, fontWeight: 600, fontSize: 14, cursor: 'pointer',
              }}
            >↻ Scoor demodata</button>
            <button
              data-hover-soft
              onClick={onBack}
              style={{
                padding: '12px 20px', background: '#141e34', color: '#cdd9ec', border: 'none',
                borderRadius: 2, fontFamily: SANS, fontWeight: 500, fontSize: 14, cursor: 'pointer',
              }}
            >← Terug naar het verhaal</button>
          </div>
        </div>

        {/* stat cards */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginBottom: 16 }}>
          <StatCard label="Transacties" value={stats.total} sub="gescoord vannacht" />
          <StatCard label="Verdacht" value={stats.verdacht} sub="score 55–84" accent="#f0b454" />
          <StatCard label="Fraude" value={stats.fraude} sub="score 85+" accent="#ef4444" />
          <StatCard label="Gem. score" value={stats.avgScore} sub="0 = normaal" />
          <StatCard label="Gemarkeerd volume" value={euro(stats.flaggedVolume)} sub="bedrag onder review" />
        </div>

        {/* chart */}
        <div style={{ marginBottom: 28 }}>
          <ScoreHistogram transactions={transactions} />
        </div>

        {/* filter tabs */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 18 }}>
          {filters.map((f) => {
            const active = filter === f.key
            return (
              <button
                key={f.key}
                onClick={() => setFilter(f.key)}
                style={{
                  padding: '8px 16px', borderRadius: 2, cursor: 'pointer', fontFamily: MONO,
                  fontSize: 12, letterSpacing: '0.1em',
                  background: active ? '#16223a' : 'transparent',
                  color: active ? '#eaf1fb' : '#6a7d96',
                  border: '1px solid ' + (active ? '#27406a' : '#1b2742'),
                }}
              >{f.label}</button>
            )
          })}
        </div>

        {/* table */}
        <div style={{
          background: '#0c1322', border: '1px solid #1b2742', borderRadius: 6, overflow: 'hidden',
        }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #1b2742' }}>
                {['Transactie', 'Bedrag', 'Tijd', 'Locatie', 'Kanaal', 'Risico', 'Oordeel'].map((h) => (
                  <th key={h} style={{
                    textAlign: 'left', fontFamily: MONO, fontSize: 11, letterSpacing: '0.16em',
                    textTransform: 'uppercase', color: '#5f7da3',
                    padding: '16px 18px', fontWeight: 500,
                  }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => {
                const flagged = t.verdict !== 'NORMAAL'
                return (
                  <tr key={t.id} style={{
                    borderBottom: '1px solid #131d31',
                    background: t.verdict === 'FRAUDE' ? 'rgba(239,68,68,0.06)' : 'transparent',
                  }}>
                    <td style={{ padding: '14px 18px', fontFamily: MONO, fontSize: 13, color: flagged ? '#cdd9ec' : '#8ea0bb' }}>{t.id}</td>
                    <td style={{ padding: '14px 18px', fontFamily: MONO, fontSize: 13, color: '#cdd9ec' }}>{euro(t.amount)}</td>
                    <td style={{ padding: '14px 18px', fontFamily: MONO, fontSize: 13, color: '#8ea0bb' }}>{t.time}</td>
                    <td style={{ padding: '14px 18px', fontSize: 14, color: '#8ea0bb' }}>{t.city}</td>
                    <td style={{ padding: '14px 18px', fontSize: 14, color: '#8ea0bb' }}>{t.channel}</td>
                    <td style={{ padding: '14px 18px' }}><ScoreBar score={t.score} verdict={t.verdict} /></td>
                    <td style={{ padding: '14px 18px' }}><VerdictPill verdict={t.verdict} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <p style={{ marginTop: 24, fontFamily: MONO, fontSize: 12, color: '#46586f', letterSpacing: '0.04em' }}>
          Demodata — gegenereerd in de browser. Sluit straks aan op een echt Isolation-Forest-model of je eigen CSV.
        </p>
      </div>
    </div>
  )
}
