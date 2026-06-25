/**
 * Shared colour tokens for "De stad van transacties" — Midnight Indigo + Violet.
 * Used by the 3D engine, the story overlay and the dashboard so the whole
 * experience stays on one palette.
 */
export const PALETTE = {
  bg: '#06081a',        // deep indigo background / sky
  accent: '#3f7bff',    // electric blue — examined tower, network, UI accents
  violet: '#6c5cff',    // secondary violet
  fraud: '#ff4d5e',     // anomaly / fraud red
  ice: '#9fb4ff',       // soft ice-blue (windows, particles)
  text: '#eef3fb',      // primary light text
  textDim: '#c4d3e7',   // body text
}

/** Engine theme props (passed into StoryEngine). */
export const THEME = {
  skyColor: PALETTE.bg,
  accentColor: PALETTE.accent,
  fraudColor: PALETTE.fraud,
}
