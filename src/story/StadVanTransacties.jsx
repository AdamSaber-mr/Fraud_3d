import { useEffect, useRef } from 'react'
import StoryEngine from './StoryEngine.js'

/* Shared type tokens, lifted verbatim from the Claude Design component. */
const MONO = "'IBM Plex Mono', monospace"
const SANS = "'Space Grotesk', sans-serif"
const TEXT_SHADOW_HEAD = '0 1px 2px rgba(0,0,0,0.6),0 2px 24px rgba(3,7,16,0.85)'
const TEXT_SHADOW_HEAD_BIG = '0 1px 2px rgba(0,0,0,0.5),0 2px 36px rgba(3,7,16,0.88)'
const TEXT_SHADOW_BODY = '0 1px 2px rgba(0,0,0,0.65),0 2px 16px rgba(3,7,16,0.82)'

const kicker = (color = '#8b93ff', spacing = '0.28em', mb = 22) => ({
  fontFamily: MONO, fontSize: 13, letterSpacing: spacing,
  textTransform: 'uppercase', color, marginBottom: mb,
})
const body = {
  margin: '24px 0 0', fontFamily: SANS, fontWeight: 400,
  fontSize: 'clamp(15px,1.25vw,19px)', lineHeight: 1.62,
  color: '#c4d3e7', textShadow: TEXT_SHADOW_BODY,
}
const h2 = {
  margin: 0, fontFamily: SANS, fontWeight: 600,
  fontSize: 'clamp(32px,5vw,66px)', lineHeight: 1.04, letterSpacing: '-0.015em',
  color: '#eaf1fb', textShadow: TEXT_SHADOW_HEAD,
}

/* A side-anchored chapter block (CH1–CH5). */
const sideBlock = {
  position: 'fixed', left: 'clamp(28px,7vw,110px)', top: 0, bottom: 0, zIndex: 2,
  display: 'flex', flexDirection: 'column', justifyContent: 'center',
  alignItems: 'flex-start', maxWidth: 560, opacity: 0, willChange: 'opacity,transform',
}
/* A centered, full-bleed block (intro / finale). */
const centerBlock = {
  position: 'fixed', inset: 0, zIndex: 2, display: 'flex', flexDirection: 'column',
  justifyContent: 'center', alignItems: 'center', textAlign: 'center',
  padding: '0 24px', willChange: 'opacity,transform',
}

const CHAPTERS = [
  {
    label: '01 · Wat het is', labelColor: '#8b93ff',
    title: <>Fraude opsporen met <span style={{ color: '#8ea2ff' }}>machine learning</span></>,
    text: 'Elke transactie is een gebouw in deze stad. Eén model bekijkt ze allemaal en markeert automatisch de betalingen die niet kloppen — op grote schaal.',
    maxW: '44ch',
  },
  {
    label: '02 · Leren zonder labels', labelColor: '#8b93ff',
    title: <>Het leert hoe <span style={{ color: '#8ea2ff' }}>‘gewoon’</span> eruitziet</>,
    text: <>Het model heeft geen voorbeelden van fraude nodig. Het leert simpelweg hoe een normale betaling eruitziet. Alles wat daar sterk van afwijkt, valt vanzelf op. Dat heet <span style={{ color: '#cdd9ec' }}>unsupervised learning</span>.</>,
    maxW: '46ch',
  },
  {
    label: '03 · Willekeurige sneden', labelColor: '#8b93ff',
    title: <>Het <span style={{ color: '#8ea2ff' }}>Isolation Forest</span></>,
    text: 'Het model trekt duizenden willekeurige sneden door de data om de punten van elkaar te scheiden. Tweehonderd ‘bomen’ werken samen aan één oordeel.',
    maxW: '46ch',
  },
  {
    label: '04 · Normaal vs. afwijkend', labelColor: '#ff8a93',
    title: <>De <span style={{ color: '#ff6b7a' }}>eenling</span> aan de rand</>,
    text: 'Een gewone betaling zit verstopt tussen duizenden soortgelijke — die kost veel sneden om te isoleren. Een afwijkende betaling staat alleen, en is al na een paar sneden gevonden. Hoe sneller geïsoleerd, hoe hoger de risicoscore.',
    maxW: '46ch',
  },
  {
    label: '05 · Waar het naar kijkt', labelColor: '#8b93ff',
    title: <><span style={{ color: '#8ea2ff' }}>Gedrag</span>, geen namen</>,
    text: 'Niet wíe er betaalt, maar hóe. Een groot bedrag, midden in de nacht, op een onbekende plek, eenmalig — dat valt op.',
    maxW: '46ch',
    features: ['— BEDRAG', '— TIJDSTIP', '— LOCATIE', '— FREQUENTIE'],
  },
]

export default function StadVanTransacties({ onEnter }) {
  const rootRef = useRef(null)
  const engineRef = useRef(null)

  useEffect(() => {
    const engine = new StoryEngine({
      root: rootRef.current,
      props: { skyColor: '#06081a', accentColor: '#3f7bff', fraudColor: '#ff4d5e' },
      onEnter,
    })
    engineRef.current = engine
    engine.mount()
    return () => engine.unmount()
  }, [onEnter])

  return (
    <div ref={rootRef} style={{ position: 'relative', width: '100%', background: '#0a0e1a' }}>
      {/* WebGL stage */}
      <div data-stage style={{ position: 'fixed', inset: 0, zIndex: 0 }} />

      {/* vignette */}
      <div style={{
        position: 'fixed', inset: 0, zIndex: 1, pointerEvents: 'none',
        background: 'radial-gradient(125% 95% at 50% 42%, rgba(10,14,26,0) 52%, rgba(4,7,15,0.6) 100%)',
      }} />

      {/* readability scrims, driven by the engine */}
      <div data-leftscrim style={{
        position: 'fixed', left: 0, top: 0, bottom: 0, width: '60vw', zIndex: 1,
        pointerEvents: 'none', opacity: 0,
        background: 'linear-gradient(90deg,rgba(5,9,16,0.95) 0%,rgba(5,9,16,0.86) 26%,rgba(5,9,16,0.55) 46%,rgba(5,9,16,0) 72%)',
      }} />
      <div data-centerscrim style={{
        position: 'fixed', inset: 0, zIndex: 1, pointerEvents: 'none', opacity: 0,
        background: 'radial-gradient(62% 52% at 50% 50%,rgba(5,9,16,0.66) 0%,rgba(5,9,16,0.38) 48%,rgba(5,9,16,0) 78%)',
      }} />

      {/* progress rail */}
      <div style={{
        position: 'fixed', right: 26, top: '50%', transform: 'translateY(-50%)', zIndex: 3,
        pointerEvents: 'none', display: 'flex', flexDirection: 'column', gap: 14,
      }}>
        {Array.from({ length: 5 }).map((_, i) => (
          <span key={i} data-dot style={{
            width: 7, height: 7, borderRadius: '50%', background: '#2b3850',
            transition: 'background .3s ease,transform .3s ease',
          }} />
        ))}
      </div>

      {/* INTRO */}
      <div data-block style={{ ...centerBlock, opacity: 1 }}>
        <div style={kicker('#8b93ff', '0.32em', 26)}>Machine Learning · Fraudedetectie</div>
        <h1 style={{
          margin: 0, fontFamily: SANS, fontWeight: 600, fontSize: 'clamp(44px,8vw,104px)',
          lineHeight: 1.0, letterSpacing: '-0.02em', color: '#eef3fb', textShadow: TEXT_SHADOW_HEAD_BIG,
        }}>De stad van<br /><span style={{ color: '#8ea2ff' }}>transacties</span></h1>
        <p style={{ ...body, margin: '30px auto 0', maxWidth: '50ch', fontSize: 'clamp(15px,1.3vw,19px)' }}>
          Elke nacht stroomt er een wereld aan betalingen door één systeem. Scroll mee en ontdek hoe een model de afwijkingen vindt — zonder ooit te weten wat fraude ís.
        </p>
      </div>

      {/* CH1–CH5 */}
      {CHAPTERS.map((ch, i) => (
        <div key={i} data-block style={{ ...sideBlock, opacity: 0 }}>
          <div style={kicker(ch.labelColor)}>{ch.label}</div>
          <h2 style={h2}>{ch.title}</h2>
          <p style={{ ...body, maxWidth: ch.maxW }}>{ch.text}</p>
          {ch.features && (
            <div style={{
              marginTop: 26, display: 'flex', flexWrap: 'wrap', gap: '20px 26px',
              fontFamily: MONO, fontSize: 12, letterSpacing: '0.18em', color: '#8b93ff',
            }}>
              {ch.features.map((f) => <span key={f}>{f}</span>)}
            </div>
          )}
        </div>
      ))}

      {/* FINALE */}
      <div data-block style={{ ...centerBlock, opacity: 0 }}>
        <div style={kicker('#8b93ff', '0.32em', 24)}>Klaar?</div>
        <h2 style={{
          ...h2, fontSize: 'clamp(40px,6.5vw,86px)', lineHeight: 1.02,
          letterSpacing: '-0.02em', color: '#eef3fb', textShadow: TEXT_SHADOW_HEAD_BIG,
        }}>Stap in het <span style={{ color: '#8ea2ff' }}>dashboard</span></h2>
        <p style={{ ...body, margin: '28px auto 0', maxWidth: '48ch', fontSize: 'clamp(15px,1.3vw,19px)' }}>
          Je hebt gezien hoe het denkt. Verken nu de echte transacties, scoor demodata of je eigen CSV, en zie de verdachte gevallen oplichten.
        </p>
        <button
          data-cta
          data-hover-lift
          onClick={() => engineRef.current?.onOpen()}
          style={{
            marginTop: 38, pointerEvents: 'none', padding: '16px 30px', background: '#38bdf8',
            color: '#06121f', border: 'none', borderRadius: 2, fontFamily: SANS, fontWeight: 600,
            fontSize: 16, letterSpacing: '0.01em', cursor: 'pointer',
          }}
        >Open het dashboard →</button>
      </div>

      {/* cinematic fade into the dashboard */}
      <div data-fade style={{
        position: 'fixed', inset: 0, zIndex: 5, pointerEvents: 'none', background: '#0a0e1a', opacity: 0,
      }} />

      {/* scroll-snap scaffold: one full-height anchor per section, so a small
          scroll pulls you cleanly into the next section (centres line up with
          the engine's section centres at i/6) */}
      <div style={{ position: 'relative', zIndex: 0 }}>
        {Array.from({ length: 7 }).map((_, i) => (
          <section key={i} style={{ height: '100vh', scrollSnapAlign: 'center' }} />
        ))}
      </div>
    </div>
  )
}
