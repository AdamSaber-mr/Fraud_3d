import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { GammaCorrectionShader } from 'three/examples/jsm/shaders/GammaCorrectionShader.js'

/**
 * "De stad van transacties" — scroll-driven 3D story engine.
 *
 * A cinematic night-city of glass skyscrapers where every tower is a stream of
 * transactions. Rendered with ACES tone-mapping, an environment map for glass
 * reflections, and Unreal bloom so lit windows and the red anomaly actually glow.
 * Ported from the Claude Design component (Stad van Transacties.dc.html); the
 * CDN `window.THREE` global is replaced by the npm `three` module so a React
 * component can mount/unmount it through refs.
 *
 * Lifecycle: `new StoryEngine({ root, props, onEnter })` → `mount()` → `unmount()`.
 */
export default class StoryEngine {
  constructor({ root, props = {}, onEnter } = {}) {
    this.root = root
    this.props = props
    this.onEnter = onEnter
    this.T = THREE

    this.p = 0; this.targetP = 0
    this.mouse = { x: 0, y: 0 }; this.mouseT = { x: 0, y: 0 }; this._lastT = 0
    this.ending = false; this.endDone = false; this._inited = false
    this.markers = []; this.markerLines = []; this.planes = []
    this.holos = []; this.flows = []; this.risers = []
    this.roofTops = []; this.beaconPts = []
    this._disposables = []
  }

  mount() {
    this._onScroll = () => { this.targetP = this.readScroll() }
    this._onResize = () => this.resize()
    this._onMouse = (e) => {
      this.mouseT.x = (e.clientX / window.innerWidth) * 2 - 1
      this.mouseT.y = (e.clientY / window.innerHeight) * 2 - 1
    }
    window.addEventListener('scroll', this._onScroll, { passive: true, capture: true })
    window.addEventListener('resize', this._onResize)
    window.addEventListener('mousemove', this._onMouse, { passive: true })

    if (this.root) this.initThree()
  }

  unmount() {
    cancelAnimationFrame(this.raf)
    window.removeEventListener('scroll', this._onScroll, { capture: true })
    window.removeEventListener('resize', this._onResize)
    window.removeEventListener('mousemove', this._onMouse)
    this._disposables.forEach((d) => { try { d.dispose() } catch { /* noop */ } })
    if (this.composer) this.composer.dispose?.()
    if (this.renderer) {
      this.renderer.dispose()
      const canvas = this.renderer.domElement
      if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas)
    }
  }

  // ---- shared assets ------------------------------------------------------

  softTex() {
    if (this._soft) return this._soft
    const c = document.createElement('canvas'); c.width = c.height = 64
    const g = c.getContext('2d')
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    grd.addColorStop(0, 'rgba(255,255,255,1)')
    grd.addColorStop(0.35, 'rgba(255,255,255,0.55)')
    grd.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64)
    this._soft = new this.T.CanvasTexture(c)
    this._disposables.push(this._soft)
    return this._soft
  }

  randomTx() {
    const id = Math.random().toString(16).slice(2, 8).toUpperCase()
    const amt = Math.random() * 2400 + 12
    const hh = String((Math.random() * 24) | 0).padStart(2, '0')
    const mm = String((Math.random() * 60) | 0).padStart(2, '0')
    const r = Math.random()
    let score, label, col
    if (r < 0.86) { score = (Math.random() * 32) | 0; label = 'NORMAAL'; col = '#5fb6dc' }
    else if (r < 0.97) { score = 55 + ((Math.random() * 25) | 0); label = 'VERDACHT'; col = '#f0b454' }
    else { score = 85 + ((Math.random() * 15) | 0); label = 'FRAUDE'; col = this.props.fraudColor || '#ef4444' }
    return { id, amt, hh, mm, score, label, col }
  }

  fraudTx() {
    const t = this.randomTx()
    t.score = 90 + ((Math.random() * 10) | 0)
    t.label = 'FRAUDE'; t.col = this.props.fraudColor || '#ef4444'
    return t
  }

  // ---- init ---------------------------------------------------------------

  initThree() {
    if (this._inited) return; this._inited = true
    const T = this.T
    this.host = this.root.querySelector('[data-stage]')
    this.fade = this.root.querySelector('[data-fade]')
    this.cta = this.root.querySelector('[data-cta]')
    this.blocks = Array.from(this.root.querySelectorAll('[data-block]'))
    this.dots = Array.from(this.root.querySelectorAll('[data-dot]'))
    this.leftScrim = this.root.querySelector('[data-leftscrim]')
    this.centerScrim = this.root.querySelector('[data-centerscrim]')
    this.centers = [0.03, 0.17, 0.34, 0.50, 0.67, 0.84, 0.97]
    this.halfW   = [0.075, 0.085, 0.085, 0.085, 0.085, 0.085, 0.075]
    this.dotP    = [0.17, 0.34, 0.50, 0.67, 0.84]

    const w = window.innerWidth, h = window.innerHeight
    const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(w, h)
    renderer.toneMapping = T.ACESFilmicToneMapping
    renderer.toneMappingExposure = 0.82
    renderer.domElement.style.display = 'block'
    this.host.appendChild(renderer.domElement)

    const scene = new T.Scene()
    scene.background = new T.Color(0x06081a)
    scene.fog = new T.Fog(0x080a1e, 300, 1700)

    const camera = new T.PerspectiveCamera(52, w / h, 0.1, 5000)

    scene.add(new T.AmbientLight(0x141a38, 0.32))
    const key = new T.DirectionalLight(0xbcc6ff, 0.4); key.position.set(180, 340, 140); scene.add(key)
    const fill = new T.DirectionalLight(0x2a3a6e, 0.2); fill.position.set(-220, 110, -180); scene.add(fill)

    const ground = new T.Mesh(new T.PlaneGeometry(5000, 5000),
      new T.MeshStandardMaterial({ color: 0x05060f, roughness: 0.82, metalness: 0.3 }))
    ground.rotation.x = -Math.PI / 2; scene.add(ground)

    this.renderer = renderer; this.scene = scene; this.camera = camera

    // Post-processing: scene → bloom → gamma correction → screen.
    const composer = new EffectComposer(renderer)
    composer.addPass(new RenderPass(scene, camera))
    const bloom = new UnrealBloomPass(new T.Vector2(w, h), 0.26, 0.5, 0.9)
    composer.addPass(bloom)
    composer.addPass(new ShaderPass(GammaCorrectionShader))
    this.composer = composer; this.bloom = bloom

    // World scale.
    this.ANOM = new T.Vector3(440, 0, -160); this.ANOM_H = 86
    this.EXAM = new T.Vector3(-120, 0, -220); this.EXAM_H = 64

    this.buildEnv()
    this.buildSky()
    this.buildLights()
    this.buildDataFloor()
    this.buildCity()
    this.buildLandmarkDetails()
    this.buildRising()
    this.buildFlows()
    this.buildBeacons()
    this.buildNetwork()
    this.buildPlanes()
    this.buildHolos()
    this.buildMotes()
    this.buildStars()
    this.buildKeyframes()
    this.applyTheme()
    this.animate()
  }

  /** Environment map so the glass towers pick up real reflections. */
  buildEnv() {
    const T = this.T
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
    // a couple of soft horizon glows for nicer reflections
    const glow = (x, col) => {
      const rg = g.createRadialGradient(x, 196, 0, x, 196, 90)
      rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = rg; g.fillRect(x - 90, 110, 180, 120)
    }
    glow(120, 'rgba(124,108,255,0.32)')
    glow(360, 'rgba(63,123,255,0.32)')
    const tex = new T.CanvasTexture(c); tex.mapping = T.EquirectangularReflectionMapping
    const pmrem = new T.PMREMGenerator(this.renderer)
    pmrem.compileEquirectangularShader()
    const rt = pmrem.fromEquirectangular(tex)
    this.scene.environment = rt.texture
    tex.dispose(); pmrem.dispose()
    this._disposables.push(rt)
  }

  buildSky() {
    const T = this.T
    const c = document.createElement('canvas'); c.width = 4; c.height = 256
    const g = c.getContext('2d')
    const grd = g.createLinearGradient(0, 0, 0, 256)
    grd.addColorStop(0.00, '#03040c')
    grd.addColorStop(0.40, '#06081a')
    grd.addColorStop(0.50, '#0d1230')
    grd.addColorStop(0.54, '#141a40')
    grd.addColorStop(0.72, '#0e1230')
    grd.addColorStop(1.00, '#06081a')
    g.fillStyle = grd; g.fillRect(0, 0, 4, 256)
    const tex = new T.CanvasTexture(c)
    const dome = new T.Mesh(
      new T.SphereGeometry(2400, 32, 16),
      new T.MeshBasicMaterial({ map: tex, side: T.BackSide, fog: false, depthWrite: false })
    )
    dome.renderOrder = -1
    this.scene.add(dome); this.sky = dome
  }

  buildLights() {
    const T = this.T, scene = this.scene
    const defs = [
      [-240, 44, 120, 0x6c5cff, 460, 0.85],
      [210, 40, -60, 0x3f7bff, 460, 0.85],
      [70, 38, 260, 0x8b7dff, 420, 0.6],
      [320, 50, -280, 0x5b6cff, 460, 0.7],
      [-140, 38, -220, 0x4f7bff, 440, 0.7],
      [140, 44, 140, 0x7a6cff, 420, 0.6],
    ]
    this.cityLights = []
    defs.forEach((d) => {
      const pl = new T.PointLight(d[3], d[5], d[4], 1.8)
      pl.position.set(d[0], d[1], d[2]); scene.add(pl); this.cityLights.push(pl)
    })
  }

  /** A steady, calm pool of light and a faint neon street grid under the city. */
  buildDataFloor() {
    const T = this.T, scene = this.scene
    const c = document.createElement('canvas'); c.width = c.height = 512
    const g = c.getContext('2d')
    const grd = g.createRadialGradient(256, 256, 0, 256, 256, 256)
    grd.addColorStop(0, 'rgba(78,80,200,0.16)')
    grd.addColorStop(0.45, 'rgba(50,56,140,0.07)')
    grd.addColorStop(1, 'rgba(8,10,28,0)')
    g.fillStyle = grd; g.fillRect(0, 0, 512, 512)
    const tex = new T.CanvasTexture(c)
    const glow = new T.Mesh(
      new T.PlaneGeometry(2100, 2100),
      new T.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.45, depthWrite: false, fog: false })
    )
    glow.rotation.x = -Math.PI / 2; glow.position.y = 0.08; scene.add(glow); this.floorGlow = glow

    const grid = new T.GridHelper(3200, 200, 0x222a55, 0x0e1230)
    grid.material.transparent = true; grid.material.opacity = 0.22; grid.position.y = 0.05; scene.add(grid)
  }

  buildCity() {
    const T = this.T, scene = this.scene
    const ANOM = this.ANOM, EXAM = this.EXAM
    const nx = 50, nz = 50, sp = 18
    const foot = []
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = (i - (nx - 1) / 2) * sp + (Math.random() - 0.5) * 4
      const z = (j - (nz - 1) / 2) * sp + (Math.random() - 0.5) * 4
      if (Math.hypot(x - EXAM.x, z - EXAM.z) < 60) continue
      if (Math.hypot(x - ANOM.x, z - ANOM.z) < 110) continue
      if (Math.random() > 0.62) continue
      foot.push([x, z])
    }

    // Build tiered (setback) skyscrapers: each footprint becomes 1–3 stacked
    // volumes of decreasing width, so the skyline has real silhouette.
    const tiers = []      // { x, y, z, w, h, d, seed, hex }
    const antennas = []   // { x, z, baseY, height }
    const base = [0x1b2350, 0x232a5e, 0x1a2148, 0x2a2f66, 0x161d44, 0x202866]
    foot.forEach(([x, z]) => {
      const r = Math.random()
      const totalH = 16 + Math.pow(r, 2.4) * 128
      let w = 8 + Math.random() * 13, d = 8 + Math.random() * 13
      const seed = Math.random() * 10
      const hex = base[(Math.random() * base.length) | 0]
      const nT = totalH > 78 ? 3 : totalH > 40 ? 2 : 1
      const fr = nT === 1 ? [1] : nT === 2 ? [0.68, 0.32] : [0.6, 0.27, 0.13]
      let baseY = 0
      for (let t = 0; t < nT; t++) {
        const hh = totalH * fr[t]
        tiers.push({ x, y: baseY + hh / 2, z, w, h: hh, d, seed, hex })
        baseY += hh
        w *= 0.72; d *= 0.72
      }
      this.roofTops.push(x, baseY, z)
      if (totalH > 64) this.beaconPts.push(x, baseY + 1.5, z)
      if (totalH > 92 && Math.random() < 0.7) antennas.push({ x, z, baseY, height: 10 + Math.random() * 26 })
    })

    // Glass-facade material with a refined window shader.
    const count = tiers.length
    const geo = new T.BoxGeometry(1, 1, 1)
    const aDims = new Float32Array(count * 3)
    const aSeed = new Float32Array(count)
    geo.setAttribute('aDims', new T.InstancedBufferAttribute(aDims, 3))
    geo.setAttribute('aSeed', new T.InstancedBufferAttribute(aSeed, 1))
    const mat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2, metalness: 0.66, emissive: 0x080a22, emissiveIntensity: 0.16, envMapIntensity: 0.8 })
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = { value: 0 }
      shader.vertexShader = 'attribute vec3 aDims;\nattribute float aSeed;\nvarying vec3 vDims;\nvarying float vSeed;\nvarying vec2 vFUv;\nvarying vec3 vLN;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vDims = aDims; vSeed = aSeed; vFUv = uv; vLN = normal;')
      shader.fragmentShader = 'uniform float uTime;\nvarying vec3 vDims;\nvarying float vSeed;\nvarying vec2 vFUv;\nvarying vec3 vLN;\nfloat wh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n' +
        shader.fragmentShader.replace('#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n' +
          '  {\n' +
          '    float sideF = step(abs(vLN.y), 0.5);\n' +
          '    float faceW = (abs(vLN.x) > 0.5) ? vDims.z : vDims.x;\n' +
          '    float rows = max(4.0, floor(vDims.y / 2.0));\n' +
          '    float cols = max(2.0, floor(faceW / 2.2));\n' +
          '    vec2 gg = vec2(vFUv.x * cols, vFUv.y * rows);\n' +
          '    vec2 cell = floor(gg); vec2 ff = fract(gg);\n' +
          // crisp window panes with thin mullion frames
          '    float pane = step(0.16, ff.x) * step(ff.x, 0.84) * step(0.16, ff.y) * step(ff.y, 0.86) * sideF;\n' +
          // clustered lighting: a few whole floors glow, plus sparse single windows
          '    float floorLit = step(0.80, wh(vec2(cell.y, vSeed * 3.0)));\n' +
          '    float spotLit = step(0.93, wh(cell + vSeed * 11.0));\n' +
          '    float lit = max(floorLit * step(0.45, wh(cell + vSeed * 4.0)), spotLit);\n' +
          '    float flick = 0.95 + 0.05 * sin(uTime * 0.5 + wh(cell + vSeed * 7.0) * 26.0);\n' +
          '    float wc = wh(cell.yx + vSeed * 5.0);\n' +
          '    vec3 ice = mix(vec3(0.55, 0.64, 1.0), vec3(0.74, 0.80, 1.0), wc);\n' +
          '    vec3 viol = vec3(0.60, 0.48, 1.0);\n' +
          '    vec3 wcol = mix(ice, viol, step(0.86, wc));\n' +
          '    totalEmissiveRadiance += wcol * pane * lit * flick * 1.0;\n' +
          '    totalEmissiveRadiance += ice * pane * (1.0 - lit) * 0.02;\n' +     // faint glass tint on dark panes
          '    float fres = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.6);\n' +
          '    totalEmissiveRadiance += vec3(0.16, 0.18, 0.46) * fres * 0.28;\n' +
          '  }\n')
      this.cityShader = shader
    }
    this.cityMat = mat
    const inst = new T.InstancedMesh(geo, mat, count)
    const dummy = new T.Object3D()
    const col = new T.Color()
    for (let k = 0; k < count; k++) {
      const tr = tiers[k]
      dummy.position.set(tr.x, tr.y, tr.z); dummy.scale.set(tr.w, tr.h, tr.d); dummy.updateMatrix()
      inst.setMatrixAt(k, dummy.matrix)
      aDims[k * 3] = tr.w; aDims[k * 3 + 1] = tr.h; aDims[k * 3 + 2] = tr.d
      aSeed[k] = tr.seed
      col.setHex(tr.hex).multiplyScalar(0.85 + Math.random() * 0.3)
      inst.setColorAt(k, col)
    }
    inst.instanceMatrix.needsUpdate = true
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true
    geo.getAttribute('aDims').needsUpdate = true
    geo.getAttribute('aSeed').needsUpdate = true
    scene.add(inst); this.cityMesh = inst

    // Rooftop antennas/spires for the tallest towers.
    if (antennas.length) {
      const ag = new T.CylinderGeometry(0.25, 0.55, 1, 6)
      const am = new T.MeshStandardMaterial({ color: 0x2a3852, roughness: 0.5, metalness: 0.7, emissive: 0x0a1830, emissiveIntensity: 0.3 })
      const ai = new T.InstancedMesh(ag, am, antennas.length)
      const dm = new T.Object3D()
      antennas.forEach((a, i) => {
        dm.position.set(a.x, a.baseY + a.height / 2, a.z); dm.scale.set(1, a.height, 1); dm.updateMatrix()
        ai.setMatrixAt(i, dm.matrix)
        this.beaconPts.push(a.x, a.baseY + a.height, a.z)
      })
      ai.instanceMatrix.needsUpdate = true; scene.add(ai)
    }

    // --- Landmark: the lone anomaly tower at the edge of the city ---
    const aMat = new T.MeshStandardMaterial({ color: 0xff4d5e, roughness: 0.28, metalness: 0.55, emissive: 0xff3344, emissiveIntensity: 0.4, envMapIntensity: 0.9 })
    const aMesh = new T.Mesh(new T.BoxGeometry(11, this.ANOM_H, 11), aMat)
    aMesh.position.set(ANOM.x, this.ANOM_H / 2, ANOM.z); scene.add(aMesh); this.anomMesh = aMesh
    this.anomGlow = this.addGlowSprite(ANOM.x, this.ANOM_H * 0.62, ANOM.z, 0xff4d5e, 120)

    const ring = new T.Mesh(new T.RingGeometry(18, 21, 80),
      new T.MeshBasicMaterial({ color: 0xff4d5e, transparent: true, opacity: 0.26, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false }))
    ring.rotation.x = -Math.PI / 2; ring.position.set(ANOM.x, 0.14, ANOM.z); scene.add(ring); this.anomRing = ring

    this.sonar = []
    for (let si = 0; si < 3; si++) {
      const sr = new T.Mesh(new T.RingGeometry(1, 1.8, 96),
        new T.MeshBasicMaterial({ color: 0xff4d5e, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending }))
      sr.rotation.x = -Math.PI / 2; sr.position.set(ANOM.x, 0.18, ANOM.z); scene.add(sr); this.sonar.push(sr)
    }

    // --- Landmark: the examined tower ---
    const eMesh = new T.Mesh(new T.BoxGeometry(12, this.EXAM_H, 12),
      new T.MeshStandardMaterial({ color: 0xdfe8f6, roughness: 0.18, metalness: 0.55, emissive: 0x14233f, emissiveIntensity: 0.4, envMapIntensity: 1.2 }))
    eMesh.position.set(EXAM.x, this.EXAM_H / 2, EXAM.z); scene.add(eMesh); this.examMesh = eMesh
    this.examGlow = this.addGlowSprite(EXAM.x, this.EXAM_H * 0.62, EXAM.z, 0x3f7bff, 90)

    const mk = (dx, dz, hy) => {
      const m = new T.Mesh(new T.OctahedronGeometry(3),
        new T.MeshStandardMaterial({ color: 0x3f7bff, roughness: 0.3, metalness: 0.4, emissive: 0x3f7bff, emissiveIntensity: 0.5, transparent: true, opacity: 0 }))
      m.position.set(EXAM.x + dx, hy, EXAM.z + dz); m.userData.h = hy; scene.add(m); this.markers.push(m)
      const g = new T.BufferGeometry().setFromPoints([new T.Vector3(EXAM.x, hy, EXAM.z), m.position.clone()])
      const l = new T.Line(g, new T.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0 }))
      l.frustumCulled = false; scene.add(l); this.markerLines.push(l)
    }
    mk(30, 0, 40); mk(-30, 0, 32); mk(0, 30, 54); mk(0, -30, 22)
  }

  addGlowSprite(x, y, z, hex, size) {
    const T = this.T
    const m = new T.SpriteMaterial({ map: this.softTex(), color: hex, transparent: true, opacity: 0.5, blending: T.AdditiveBlending, depthWrite: false, fog: false })
    const s = new T.Sprite(m)
    s.position.set(x, y, z); s.scale.set(size, size, 1)
    this.scene.add(s)
    return s
  }

  makeHoloSprite(x, y, z, sw, sh) {
    const T = this.T
    const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 150
    const tex = new T.CanvasTexture(canvas)
    const mat = new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.92 })
    const sprite = new T.Sprite(mat)
    sprite.position.set(x, y, z); sprite.scale.set(sw, sh, 1)
    this.scene.add(sprite)
    return { sprite, canvas, ctx: canvas.getContext('2d'), tex, baseY: y, phase: Math.random() * 6.28, next: 0 }
  }

  buildHolos() {
    const spots = [
      [150, 96, 60], [-180, 110, 140], [60, 84, -140], [300, 116, 80],
      [-260, 92, -80], [-50, 124, 230], [240, 104, -200], [-340, 108, 60],
    ]
    spots.forEach(([x, y, z]) => {
      const holo = this.makeHoloSprite(x, y, z, 54, 25.3)
      this.drawHolo(holo, this.randomTx())
      this.holos.push(holo)
    })
  }

  drawHolo(holo, tx) {
    const g = holo.ctx
    g.clearRect(0, 0, 320, 150)
    g.fillStyle = 'rgba(7,13,24,0.82)'
    this.roundRect(g, 6, 6, 308, 138, 12); g.fill()
    g.strokeStyle = tx.col; g.lineWidth = 2
    this.roundRect(g, 6, 6, 308, 138, 12); g.stroke()
    g.fillStyle = '#5f7da3'; g.font = '500 18px monospace'
    g.fillText('TX ' + tx.id, 22, 38)
    g.fillStyle = '#46586f'; g.font = '500 15px monospace'
    g.fillText('score ' + tx.score, 210, 38)
    g.fillStyle = '#eef3fb'; g.font = '600 34px monospace'
    g.fillText('€ ' + tx.amt.toFixed(2), 22, 86)
    g.fillStyle = '#8ea0bb'; g.font = '500 17px monospace'
    g.fillText(tx.hh + ':' + tx.mm, 22, 122)
    g.fillStyle = tx.col
    g.beginPath(); g.arc(150, 116, 6, 0, 6.28); g.fill()
    g.font = '600 18px monospace'; g.fillText(tx.label, 166, 122)
    holo.tex.needsUpdate = true
  }

  roundRect(g, x, y, w, h, r) {
    g.beginPath()
    g.moveTo(x + r, y)
    g.arcTo(x + w, y, x + w, y + h, r)
    g.arcTo(x + w, y + h, x, y + h, r)
    g.arcTo(x, y + h, x, y, r)
    g.arcTo(x, y, x + w, y, r)
    g.closePath()
  }

  makeLabel(text, color, w = 220, h = 64) {
    const T = this.T
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h
    const tex = new T.CanvasTexture(canvas)
    const mat = new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 })
    const s = new T.Sprite(mat)
    s.userData = { canvas, ctx: canvas.getContext('2d'), tex, color }
    this.drawLabel(s, text)
    return s
  }

  drawLabel(s, text) {
    const { ctx: g, canvas, color } = s.userData
    const w = canvas.width, h = canvas.height
    g.clearRect(0, 0, w, h)
    g.fillStyle = 'rgba(7,13,24,0.78)'
    this.roundRect(g, 2, 2, w - 4, h - 4, 12); g.fill()
    g.strokeStyle = color; g.lineWidth = 2
    this.roundRect(g, 2, 2, w - 4, h - 4, 12); g.stroke()
    g.fillStyle = color; g.beginPath(); g.arc(22, h / 2, 5, 0, 6.28); g.fill()
    g.fillStyle = '#eaf1fb'; g.font = '600 22px monospace'; g.textBaseline = 'middle'
    g.fillText(text, 40, h / 2 + 1)
    s.userData.tex.needsUpdate = true
  }

  /**
   * A premium light column: a bright thin core + a soft wide halo + a ground
   * ring, with a flowing-energy gradient that scrolls upward. Returned as an
   * object whose opacities are driven together via setBeam().
   */
  makeBeam(x, z, color, height, radius) {
    const T = this.T
    const c = document.createElement('canvas'); c.width = 8; c.height = 256
    const g = c.getContext('2d')
    const grd = g.createLinearGradient(0, 256, 0, 0)
    grd.addColorStop(0, 'rgba(255,255,255,0.9)')
    grd.addColorStop(0.4, 'rgba(255,255,255,0.32)')
    grd.addColorStop(0.78, 'rgba(255,255,255,0.08)')
    grd.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grd; g.fillRect(0, 0, 8, 256)
    // bright energy dashes that travel up the column
    g.fillStyle = 'rgba(255,255,255,0.95)'
    for (let i = 0; i < 7; i++) { const yy = (i / 7) * 256 + 6; g.fillRect(0, yy, 8, 2) }
    const tex = new T.CanvasTexture(c); tex.wrapT = T.RepeatWrapping; tex.repeat.y = 3
    this._disposables.push(tex)

    const innerMat = new T.MeshBasicMaterial({ map: tex, color, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false })
    const inner = new T.Mesh(new T.CylinderGeometry(radius * 0.32, radius * 0.42, height, 20, 1, true), innerMat)
    inner.position.set(x, height / 2, z); this.scene.add(inner)

    const outerMat = new T.MeshBasicMaterial({ map: tex, color, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false })
    const outer = new T.Mesh(new T.CylinderGeometry(radius * 0.75, radius * 1.15, height, 24, 1, true), outerMat)
    outer.position.set(x, height / 2, z); this.scene.add(outer)

    const ringMat = new T.MeshBasicMaterial({ color, transparent: true, opacity: 0, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false })
    const ring = new T.Mesh(new T.RingGeometry(radius * 1.1, radius * 1.6, 56), ringMat)
    ring.rotation.x = -Math.PI / 2; ring.position.set(x, 0.22, z); this.scene.add(ring)

    return { inner, outer, ring, tex, innerMat, outerMat, ringMat }
  }

  setBeam(b, op) {
    b.innerMat.opacity = Math.min(1, op)
    b.outerMat.opacity = op * 0.5
    b.ringMat.opacity = op * 0.7
    b.tex.offset.y -= 0.006
  }

  buildLandmarkDetails() {
    const T = this.T, A = this.ANOM, E = this.EXAM

    this.anomBeam = this.makeBeam(A.x, A.z, 0xff4d5e, 380, 16)
    this.anomGem = new T.Mesh(new T.OctahedronGeometry(8),
      new T.MeshStandardMaterial({ color: 0xff4d5e, emissive: 0xff3344, emissiveIntensity: 1.1, roughness: 0.22, metalness: 0.5, transparent: true, opacity: 0 }))
    this.anomGem.position.set(A.x, this.ANOM_H + 30, A.z); this.scene.add(this.anomGem)
    this.anomGemRing = new T.Mesh(new T.TorusGeometry(13, 0.6, 8, 56),
      new T.MeshBasicMaterial({ color: 0xff6b78, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false }))
    this.anomGemRing.position.copy(this.anomGem.position); this.scene.add(this.anomGemRing)
    this.anomAlert = this.makeHoloSprite(A.x - 54, this.ANOM_H + 14, A.z + 40, 64, 30)
    this.drawHolo(this.anomAlert, this.fraudTx())

    this.examBeam = this.makeBeam(E.x, E.z, 0x3f7bff, 300, 13)
    this.examScan = new T.Mesh(new T.RingGeometry(1, 1.6, 96),
      new T.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending }))
    this.examScan.rotation.x = -Math.PI / 2; this.examScan.position.set(E.x, 0.2, E.z); this.scene.add(this.examScan)
    const feats = ['BEDRAG', 'TIJDSTIP', 'LOCATIE', 'FREQUENTIE']
    this.markerLabels = this.markers.map((_, i) => {
      const s = this.makeLabel(feats[i], '#9fb4ff', 220, 64)
      s.scale.set(32, 9.3, 1); this.scene.add(s); return s
    })
  }

  /** Transaction packets that lift off the rooftops and fade into the sky. */
  buildRising() {
    const T = this.T
    this.riserPalette = [new T.Color(0x7c8cff), new T.Color(0x9fb4ff), new T.Color(0x6c5cff)]
    const N = 260
    const pos = new Float32Array(N * 3)
    const colArr = new Float32Array(N * 3)
    for (let i = 0; i < N; i++) {
      const r = this.spawnRiser(); r.life = Math.random() * r.ttl
      this.risers.push(r)
      pos[i * 3] = r.x; pos[i * 3 + 1] = r.baseY; pos[i * 3 + 2] = r.z
    }
    this.riserArr = pos
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.BufferAttribute(pos, 3))
    g.setAttribute('color', new T.BufferAttribute(colArr, 3))
    this.riserCol = g.getAttribute('color')
    const m = new T.PointsMaterial({ size: 5, map: this.softTex(), vertexColors: true, transparent: true, opacity: 0.95, sizeAttenuation: true, blending: T.AdditiveBlending, depthWrite: false })
    this.riserPoints = new T.Points(g, m); this.riserPoints.frustumCulled = false; this.scene.add(this.riserPoints)
  }

  spawnRiser() {
    let x, z, baseY
    const rt = this.roofTops
    if (rt.length) {
      const k = ((Math.random() * (rt.length / 3)) | 0) * 3
      x = rt[k]; baseY = rt[k + 1]; z = rt[k + 2]
    } else { x = (Math.random() - 0.5) * 700; z = (Math.random() - 0.5) * 700; baseY = 24 }
    const fraud = Math.random() < 0.05
    return {
      x, z, baseY, vy: 16 + Math.random() * 26, life: 0, ttl: 2.4 + Math.random() * 2.4, fraud,
      baseCol: fraud ? new this.T.Color(0xff4d5e) : this.riserPalette[(Math.random() * this.riserPalette.length) | 0],
    }
  }

  buildBeacons() {
    const T = this.T
    if (!this.beaconPts.length) return
    const arr = new Float32Array(this.beaconPts)
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.BufferAttribute(arr, 3))
    const m = new T.PointsMaterial({ color: 0x9fb4ff, size: 4, map: this.softTex(), transparent: true, opacity: 0.45, sizeAttenuation: true, blending: T.AdditiveBlending, depthWrite: false, fog: false })
    this.beacons = new T.Points(g, m); this.beacons.frustumCulled = false; this.scene.add(this.beacons)
  }

  buildFlows() {
    const T = this.T
    const L = 460, step = 36
    const lanes = []
    for (let c = -L; c <= L; c += step) {
      lanes.push({ axis: 'x', off: c, L })
      lanes.push({ axis: 'z', off: c, L })
    }
    const per = 5
    const N = lanes.length * per
    const arr = new Float32Array(N * 3)
    const colArr = new Float32Array(N * 3)
    const cA = new T.Color(0x5b8cff), cB = new T.Color(0x6c5cff), cF = new T.Color(0xff4d5e)
    let idx = 0
    lanes.forEach((lane) => {
      for (let j = 0; j < per; j++) {
        const dir = Math.random() < 0.5 ? 1 : -1
        const fraud = Math.random() < 0.04
        const c = fraud ? cF : (Math.random() < 0.5 ? cA : cB)
        colArr[idx * 3] = c.r; colArr[idx * 3 + 1] = c.g; colArr[idx * 3 + 2] = c.b
        this.flows.push({ lane, t: Math.random(), spd: (0.05 + Math.random() * 0.12) * dir, fraud })
        idx++
      }
    })
    this.flowArr = arr
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.BufferAttribute(arr, 3))
    g.setAttribute('color', new T.BufferAttribute(colArr, 3))
    const m = new T.PointsMaterial({ size: 3, map: this.softTex(), vertexColors: true, transparent: true, opacity: 0.6, sizeAttenuation: true, blending: T.AdditiveBlending, depthWrite: false })
    this.flowPoints = new T.Points(g, m); this.flowPoints.frustumCulled = false; this.scene.add(this.flowPoints)
  }

  buildNetwork() {
    const T = this.T, scene = this.scene
    const nodes = []
    for (let i = 0; i < 150; i++) {
      nodes.push(new T.Vector3((Math.random() - 0.5) * 820, 18 + Math.random() * 90, (Math.random() - 0.5) * 820))
    }
    const seg = []
    this.links = []
    for (let i = 0; i < nodes.length && this.links.length < 120; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        if (nodes[i].distanceTo(nodes[j]) < 120 && Math.random() < 0.38) {
          seg.push(nodes[i].x, nodes[i].y, nodes[i].z, nodes[j].x, nodes[j].y, nodes[j].z)
          this.links.push([nodes[i], nodes[j]])
          if (this.links.length >= 120) break
        }
      }
    }
    const lg = new T.BufferGeometry()
    lg.setAttribute('position', new T.Float32BufferAttribute(seg, 3))
    this.netLines = new T.LineSegments(lg, new T.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.1 }))
    this.netLines.frustumCulled = false; scene.add(this.netLines)
    const PN = Math.min(80, this.links.length)
    const parr = new Float32Array(PN * 3)
    this.pulses = []
    for (let i = 0; i < PN; i++) {
      this.pulses.push({ link: this.links[(Math.random() * this.links.length) | 0], t: Math.random(), spd: 0.12 + Math.random() * 0.5 })
    }
    this.pulses._arr = parr
    this.pulseGeo = new T.BufferGeometry()
    this.pulseGeo.setAttribute('position', new T.BufferAttribute(parr, 3))
    this.netPulses = new T.Points(this.pulseGeo, new T.PointsMaterial({ color: 0x9fb4ff, size: 3, map: this.softTex(), transparent: true, opacity: 0.8, sizeAttenuation: true, blending: T.AdditiveBlending, depthWrite: false }))
    this.netPulses.frustumCulled = false; scene.add(this.netPulses)
    this.scan = new T.Mesh(new T.RingGeometry(1, 1.5, 120),
      new T.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending }))
    this.scan.rotation.x = -Math.PI / 2; this.scan.position.y = 0.1; scene.add(this.scan)
  }

  buildPlanes() {
    const T = this.T, scene = this.scene
    const group = new T.Group(); scene.add(group); this.planeGroup = group
    const N = 8
    for (let i = 0; i < N; i++) {
      const axis = i % 2 === 0 ? 'x' : 'z'
      const pg = new T.PlaneGeometry(1100, 280)
      const pm = new T.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending })
      const mesh = new T.Mesh(pg, pm)
      if (axis === 'x') mesh.rotation.y = Math.PI / 2
      mesh.position.set(0, 130, 0)
      const edges = new T.LineSegments(new T.EdgesGeometry(pg), new T.LineBasicMaterial({ color: 0xa9e6ff, transparent: true, opacity: 0 }))
      mesh.add(edges); group.add(mesh)
      this.planes.push({ mesh, pm, edges, axis, i })
    }
  }

  buildMotes() {
    const T = this.T
    const N = 320, arr = new Float32Array(N * 3)
    for (let i = 0; i < N; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 1100
      arr[i * 3 + 1] = 8 + Math.random() * 200
      arr[i * 3 + 2] = (Math.random() - 0.5) * 1100
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(arr, 3))
    this.motes = new T.Points(g, new T.PointsMaterial({ color: 0x6c7cff, size: 1.8, map: this.softTex(), transparent: true, opacity: 0.4, sizeAttenuation: true, blending: T.AdditiveBlending, depthWrite: false }))
    this.scene.add(this.motes)
  }

  buildStars() {
    const T = this.T
    const N = 700, arr = new Float32Array(N * 3)
    for (let i = 0; i < N; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 2800
      arr[i * 3 + 1] = 220 + Math.random() * 800
      arr[i * 3 + 2] = (Math.random() - 0.5) * 2800
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(arr, 3))
    this.stars = new T.Points(g, new T.PointsMaterial({ color: 0x8aa0c0, size: 1.6, transparent: true, opacity: 0.5, sizeAttenuation: true, fog: false }))
    this.scene.add(this.stars)
  }

  buildKeyframes() {
    const T = this.T, A = this.ANOM, E = this.EXAM
    const V = (x, y, z) => new T.Vector3(x, y, z)
    this.kfP = [0, 0.17, 0.34, 0.50, 0.67, 0.84, 1.0]
    this.kfPos = [
      V(0, 300, 700), V(120, 150, 400), V(-110, 80, 220), V(60, 150, 150),
      V(A.x - 175, 120, A.z + 230), V(E.x + 140, 110, E.z + 200), V(0, 200, 460),
    ]
    this.kfLook = [
      V(0, 60, 0), V(0, 75, -90), V(50, 60, -150), V(-20, 75, -180),
      V(A.x, 55, A.z), V(E.x, 45, E.z), V(0, 70, -50),
    ]
    this.posCurve = new T.CatmullRomCurve3(this.kfPos, false, 'centripetal', 0.5)
    this.lookCurve = new T.CatmullRomCurve3(this.kfLook, false, 'centripetal', 0.5)
  }

  applyTheme() {
    const acc = this.props.accentColor || '#38bdf8'
    const fr = this.props.fraudColor || '#ef4444'
    if (this.anomMesh) this.anomMesh.material.color.set(fr)
    if (this.anomRing) this.anomRing.material.color.set(fr)
    if (this.anomGlow) this.anomGlow.material.color.set(fr)
    if (this.sonar) this.sonar.forEach((s) => s.material.color.set(fr))
    if (this.examGlow) this.examGlow.material.color.set(acc)
    this.markers.forEach((m) => m.material.color.set(acc))
    this.markerLines.forEach((l) => l.material.color.set(acc))
    this.planes.forEach((pl) => { pl.pm.color.set(acc); pl.edges.material.color.set(acc) })
    if (this.netLines) this.netLines.material.color.set(acc)
    if (this.scan) this.scan.material.color.set(acc)
    if (this.cta) this.cta.style.background = acc
  }

  resize() {
    if (!this.renderer) return
    const w = window.innerWidth, h = window.innerHeight
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h)
    if (this.composer) this.composer.setSize(w, h)
    if (this.bloom) this.bloom.setSize(w, h)
  }

  readScroll() {
    const b = document.body, d = document.documentElement
    const bMax = b.scrollHeight - b.clientHeight
    const dMax = d.scrollHeight - d.clientHeight
    let top, max
    if (bMax > dMax) { top = b.scrollTop; max = bMax }
    else { top = window.scrollY || d.scrollTop || 0; max = dMax }
    return Math.min(1, Math.max(0, top / (max || 1)))
  }

  animate() {
    this.raf = requestAnimationFrame(() => this.animate())
    const now = performance.now()
    const dt = this._lastT ? Math.min(0.05, (now - this._lastT) / 1000) : 0.016
    this._lastT = now
    if (this.cityShader) this.cityShader.uniforms.uTime.value = now * 0.001
    if (this.ending) {
      this.updateEnding(now)
    } else if (!this.endDone) {
      this.targetP = this.readScroll()
      const k = 1 - Math.pow(0.12, dt)
      this.p += (this.targetP - this.p) * k
      const mk = Math.min(1, dt * 4.5)
      this.mouse.x += (this.mouseT.x - this.mouse.x) * mk
      this.mouse.y += (this.mouseT.y - this.mouse.y) * mk
      this.updateCamera(this.p)
      this.updateOverlays(this.p)
      this.updateScene(this.p, now, dt)
    }
    this.composer.render()
  }

  updateCamera(p) {
    const kfP = this.kfP
    let s = 0; while (s < kfP.length - 2 && p > kfP[s + 1]) s++
    let lt = (p - kfP[s]) / ((kfP[s + 1] - kfP[s]) || 1)
    lt = Math.min(1, Math.max(0, lt))
    const u = Math.min(1, Math.max(0, (s + lt) / (kfP.length - 1)))
    const pos = this.posCurve.getPoint(u)
    const look = this.lookCurve.getPoint(u)
    pos.x += this.mouse.x * 12; pos.y += -this.mouse.y * 7
    this.camera.position.copy(pos)
    this.camera.lookAt(look)
    this._lastLook = look
  }

  updateOverlays(p) {
    for (let i = 0; i < this.blocks.length; i++) {
      const isSide = i >= 1 && i <= 5
      let x = Math.abs(p - this.centers[i]) / this.halfW[i]
      let o = x >= 1 ? 0 : (1 - x * x)
      o = o * o * (3 - 2 * o)
      const dir = Math.sign(p - this.centers[i]) || 1
      const blur = (1 - o) * 7
      const sc = 0.965 + o * 0.035
      this.blocks[i].style.opacity = o
      this.blocks[i].style.filter = o > 0.999 ? 'none' : `blur(${blur.toFixed(2)}px)`
      if (isSide) {
        const tx = dir * (1 - o) * -46
        this.blocks[i].style.transform = `translateX(${tx.toFixed(1)}px) scale(${sc.toFixed(4)})`
      } else {
        const ty = (p - this.centers[i]) * -78
        this.blocks[i].style.transform = `translateY(${ty.toFixed(1)}px) scale(${sc.toFixed(4)})`
      }
    }
    const last = this.blocks.length - 1
    const finO = (Math.abs(p - this.centers[last]) / this.halfW[last]) >= 1 ? 0 : 1
    if (this.cta) this.cta.style.pointerEvents = finO ? 'auto' : 'none'
    let best = 0, bd = 9; for (let i = 0; i < this.dotP.length; i++) { const d = Math.abs(p - this.dotP[i]); if (d < bd) { bd = d; best = i } }
    const acc = this.props.accentColor || '#38bdf8'
    for (let i = 0; i < this.dots.length; i++) {
      this.dots[i].style.background = i === best ? acc : '#2b3850'
      this.dots[i].style.transform = i === best ? 'scale(1.5)' : 'scale(1)'
    }
    let chMax = 0
    for (let i = 1; i <= 5; i++) { const o = parseFloat(this.blocks[i].style.opacity) || 0; if (o > chMax) chMax = o }
    const introO = parseFloat(this.blocks[0].style.opacity) || 0
    const endO = parseFloat(this.blocks[6].style.opacity) || 0
    if (this.leftScrim) this.leftScrim.style.opacity = chMax
    if (this.centerScrim) this.centerScrim.style.opacity = Math.max(introO, endO) * 0.92
  }

  updateScene(p, now, dt) {
    const T = this.T
    const clamp = (v) => Math.min(1, Math.max(0, v))
    const bump = (c, w) => { const x = Math.abs(p - c) / w; return x >= 1 ? 0 : (1 - x * x) }

    // transaction packets rising out of the rooftops, fading as they climb
    if (this.risers) {
      const arr = this.riserArr, colA = this.riserCol
      for (let i = 0; i < this.risers.length; i++) {
        const r = this.risers[i]
        r.life += dt
        if (r.life > r.ttl) { Object.assign(r, this.spawnRiser()) }
        const y = r.baseY + r.life * r.vy
        arr[i * 3] = r.x + Math.sin(r.life * 1.4 + i) * 1.6
        arr[i * 3 + 1] = y
        arr[i * 3 + 2] = r.z + Math.cos(r.life * 1.1 + i) * 1.6
        const env = Math.min(1, r.life / 0.35) * Math.max(0, 1 - (r.life / r.ttl))
        colA.setXYZ(i, r.baseCol.r * env, r.baseCol.g * env, r.baseCol.b * env)
      }
      this.riserPoints.geometry.attributes.position.needsUpdate = true
      colA.needsUpdate = true
    }

    // street-level packets
    if (this.flows) {
      const arr = this.flowArr
      for (let i = 0; i < this.flows.length; i++) {
        const f = this.flows[i]
        f.t = (f.t + f.spd * dt + 1) % 1
        const lane = f.lane
        const along = -lane.L + f.t * lane.L * 2
        if (lane.axis === 'x') { arr[i * 3] = along; arr[i * 3 + 2] = lane.off }
        else { arr[i * 3] = lane.off; arr[i * 3 + 2] = along }
        arr[i * 3 + 1] = 3
      }
      this.flowPoints.geometry.attributes.position.needsUpdate = true
    }

    if (this.beacons) this.beacons.material.opacity = 0.45 + 0.1 * Math.sin(now * 0.0015)
    if (this.anomGlow) this.anomGlow.material.opacity = 0.32 + 0.12 * Math.sin(now * 0.0022)
    if (this.examGlow) this.examGlow.material.opacity = 0.28 + 0.1 * Math.sin(now * 0.0018 + 1.5)

    if (this.holos) {
      for (let i = 0; i < this.holos.length; i++) {
        const ho = this.holos[i]
        ho.sprite.position.y = ho.baseY + Math.sin(now * 0.0011 + ho.phase) * 4
        if (now > ho.next) { this.drawHolo(ho, this.randomTx()); ho.next = now + 2200 + Math.random() * 2600 }
      }
    }

    // ch3 — Isolation Forest: sweeping cuts through the city
    const l3 = clamp((p - 0.42) / 0.16)
    const env3 = Math.sin(Math.PI * l3)
    this.planes.forEach((pl, i) => {
      const frac = clamp(l3 * 1.5 - i * 0.09)
      const sweep = -540 + frac * 1080
      if (pl.axis === 'x') pl.mesh.position.x = sweep; else pl.mesh.position.z = sweep
      pl.pm.opacity = Math.max(0, env3 * (0.04 + 0.02 * Math.sin(now * 0.003 + i)))
      pl.edges.material.opacity = env3 * 0.6
      pl.mesh.visible = env3 > 0.01
    })

    // ch4 — the lone anomaly
    this.anomRing.rotation.z += 0.0015
    const env4 = bump(0.67, 0.13)
    this.anomRing.material.opacity = 0.15 + env4 * 0.34
    if (this.sonar) this.sonar.forEach((sr, i) => {
      const ph = ((now * 0.00024) + i / 3) % 1
      const rad = 11 + ph * 210
      sr.scale.set(rad, rad, 1)
      sr.material.opacity = env4 * (1 - ph) * 0.5
      sr.visible = env4 > 0.01
    })
    if (this.anomBeam) this.setBeam(this.anomBeam, 0.12 + env4 * 0.7)
    if (this.anomGem) {
      const fade = 0.18 + env4 * 0.82
      this.anomGem.rotation.y += 0.012; this.anomGem.rotation.x += 0.006
      this.anomGem.position.y = this.ANOM_H + 30 + Math.sin(now * 0.0016) * 3
      this.anomGem.material.opacity = fade
      this.anomGemRing.position.copy(this.anomGem.position)
      this.anomGemRing.rotation.x += 0.02; this.anomGemRing.rotation.z += 0.012
      this.anomGemRing.material.opacity = fade * 0.8
    }
    if (this.anomAlert) {
      this.anomAlert.sprite.material.opacity = env4 * 0.95
      this.anomAlert.sprite.position.y = this.anomAlert.baseY + Math.sin(now * 0.0013) * 3
      if (env4 > 0.05 && now > this.anomAlert.next) {
        this.drawHolo(this.anomAlert, this.fraudTx()); this.anomAlert.next = now + 2400 + Math.random() * 2000
      }
    }

    // ch5 — the four behaviour features orbiting the examined tower
    const eE = clamp((p - 0.74) / 0.09)
    const E = this.EXAM
    this.markers.forEach((m, i) => {
      const ang = now * 0.0006 + i * (Math.PI / 2)
      const hy = m.userData.h
      m.position.set(E.x + Math.cos(ang) * 32, hy, E.z + Math.sin(ang) * 32)
      m.material.opacity = eE; m.rotation.y += 0.02
      m.scale.setScalar(1 + Math.sin(now * 0.002 + i) * 0.16)
      const l = this.markerLines[i]
      l.geometry.setFromPoints([new T.Vector3(E.x, hy, E.z), m.position.clone()])
      l.material.opacity = eE * 0.45
      if (this.markerLabels && this.markerLabels[i]) {
        const lab = this.markerLabels[i]
        lab.position.set(m.position.x, m.position.y + 8, m.position.z)
        lab.material.opacity = eE
      }
    })
    if (this.examBeam) this.setBeam(this.examBeam, 0.08 + eE * 0.6)
    if (this.examScan) {
      const sp = (now * 0.0002) % 1
      const rad = 14 + sp * 80
      this.examScan.scale.set(rad, rad, 1)
      this.examScan.material.opacity = eE * (1 - sp) * 0.5
      this.examScan.visible = eE > 0.01
    }

    if (this.pulses) {
      const arr = this.pulses._arr
      for (let i = 0; i < this.pulses.length; i++) {
        const pu = this.pulses[i]
        pu.t += pu.spd * 0.016
        if (pu.t > 1) { pu.t -= 1; pu.link = this.links[(Math.random() * this.links.length) | 0] }
        const a = pu.link[0], b = pu.link[1]
        arr[i * 3] = a.x + (b.x - a.x) * pu.t
        arr[i * 3 + 1] = a.y + (b.y - a.y) * pu.t
        arr[i * 3 + 2] = a.z + (b.z - a.z) * pu.t
      }
      this.pulseGeo.attributes.position.needsUpdate = true
    }
    if (this.scan) {
      const sp = (now * 0.00007) % 1
      const rad = 30 + sp * 860
      this.scan.scale.set(rad, rad, 1)
      this.scan.material.opacity = 0.07 * (1 - sp)
    }
    if (this.stars) this.stars.rotation.y += 0.0002
    if (this.motes) this.motes.rotation.y += 0.00012
  }

  onOpen() {
    if (this.ending || this.endDone) return
    const T = this.T
    this.ending = true; this.endStart = performance.now()
    if (this.fade) this.fade.style.transition = 'none'
    this.endFrom = this.camera.position.clone()
    const dir = new T.Vector3(); this.camera.getWorldDirection(dir)
    this.endTo = this.camera.position.clone().add(dir.multiplyScalar(380))
    this.endTo.y *= 0.4
  }

  updateEnding(now) {
    let u = (now - this.endStart) / 1900; u = Math.min(1, u)
    const e = u * u
    this.camera.position.copy(this.endFrom.clone().lerp(this.endTo, e))
    this.camera.lookAt(this.endTo)
    if (this.fade) this.fade.style.opacity = Math.min(1, Math.max(0, (u - 0.5) / 0.5))
    if (u >= 1 && !this.endDone) {
      this.ending = false; this.endDone = true
      if (this.fade) this.fade.style.opacity = 1
      if (this.onEnter) this.onEnter()
    }
  }
}
