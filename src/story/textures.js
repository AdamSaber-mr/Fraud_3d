/**
 * Pure canvas/texture helpers for the 3D scene. Each takes the THREE namespace
 * and returns a texture (the StoryEngine owns caching, disposal and mesh setup).
 */

/** Trace a rounded-rectangle path on a 2D canvas context. */
export function roundRect(g, x, y, w, h, r) {
  g.beginPath()
  g.moveTo(x + r, y)
  g.arcTo(x + w, y, x + w, y + h, r)
  g.arcTo(x + w, y + h, x, y + h, r)
  g.arcTo(x, y + h, x, y, r)
  g.arcTo(x, y, x + w, y, r)
  g.closePath()
}

/** Soft radial sprite used for additive glow points. */
export function softTexture(THREE) {
  const c = document.createElement('canvas'); c.width = c.height = 64
  const g = c.getContext('2d')
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  grd.addColorStop(0, 'rgba(255,255,255,1)')
  grd.addColorStop(0.35, 'rgba(255,255,255,0.55)')
  grd.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(c)
}

/** Equirectangular gradient texture used to derive the environment map. */
export function envCanvasTexture(THREE) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256
  const g = c.getContext('2d')
  const grd = g.createLinearGradient(0, 0, 0, 256)
  grd.addColorStop(0.00, '#080a22')
  grd.addColorStop(0.50, '#141a44')
  grd.addColorStop(0.66, '#2a2f6e')
  grd.addColorStop(0.74, '#3a3f86')
  grd.addColorStop(0.80, '#1e2456')
  grd.addColorStop(1.00, '#06081a')
  g.fillStyle = grd; g.fillRect(0, 0, 512, 256)
  const glow = (x, col) => {
    const rg = g.createRadialGradient(x, 196, 0, x, 196, 90)
    rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = rg; g.fillRect(x - 90, 110, 180, 120)
  }
  glow(120, 'rgba(124,108,255,0.32)')
  glow(360, 'rgba(63,123,255,0.32)')
  const tex = new THREE.CanvasTexture(c); tex.mapping = THREE.EquirectangularReflectionMapping
  return tex
}

/** A neon billboard panel texture in the given accent colour. */
export function billboardTexture(THREE, hex) {
  const col = '#' + new THREE.Color(hex).getHexString()
  const c = document.createElement('canvas'); c.width = 256; c.height = 128
  const g = c.getContext('2d')
  g.fillStyle = 'rgba(8,11,24,0.92)'; roundRect(g, 6, 6, 244, 116, 12); g.fill()
  g.strokeStyle = col; g.lineWidth = 3; roundRect(g, 6, 6, 244, 116, 12); g.stroke()
  g.fillStyle = col
  roundRect(g, 24, 28, 150, 18, 5); g.fill()
  g.globalAlpha = 0.55
  roundRect(g, 24, 58, 120, 11, 4); g.fill()
  roundRect(g, 24, 78, 188, 11, 4); g.fill()
  g.globalAlpha = 1
  for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(36 + i * 18, 106, 4, 0, 6.28); g.fill() }
  return new THREE.CanvasTexture(c)
}
