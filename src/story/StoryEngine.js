import * as THREE from 'three'

/**
 * "De stad van transacties" — scroll-driven 3D story engine.
 *
 * A large, tech-styled cityscape where every tower is a stream of transactions.
 * Ported and heavily expanded from the Claude Design component
 * (Stad van Transacties.dc.html): the original CDN `window.THREE` global is
 * replaced by the npm `three` module so a React component can mount/unmount it
 * through refs.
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
    this.holos = []; this.flows = []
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
    if (this.renderer) {
      this.renderer.dispose()
      const canvas = this.renderer.domElement
      if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas)
    }
  }

  // ---- shared assets ------------------------------------------------------

  /** Soft radial sprite used for additive glow points (cached). */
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

  /** A synthetic transaction record for the floating holographic tickers. */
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
    if ('outputEncoding' in renderer) renderer.outputEncoding = T.sRGBEncoding
    renderer.domElement.style.display = 'block'
    this.host.appendChild(renderer.domElement)

    const scene = new T.Scene()
    scene.background = new T.Color(0x070b14)
    scene.fog = new T.Fog(0x0b1426, 260, 1500)

    const camera = new T.PerspectiveCamera(54, w / h, 0.1, 5000)

    scene.add(new T.AmbientLight(0x1a2740, 0.55))
    const key = new T.DirectionalLight(0xbcd2ff, 0.55); key.position.set(160, 320, 120); scene.add(key)
    const fill = new T.DirectionalLight(0x3b4f78, 0.3); fill.position.set(-200, 90, -180); scene.add(fill)

    const ground = new T.Mesh(new T.PlaneGeometry(5000, 5000),
      new T.MeshStandardMaterial({ color: 0x05080f, roughness: 1, metalness: 0 }))
    ground.rotation.x = -Math.PI / 2; scene.add(ground)

    this.renderer = renderer; this.scene = scene; this.camera = camera

    // World scale (~2.6× the original footprint).
    this.ANOM = new T.Vector3(420, 0, -170); this.ANOM_H = 70
    this.EXAM = new T.Vector3(-110, 0, -210); this.EXAM_H = 52

    this.buildSky()
    this.buildLights()
    this.buildDataFloor()
    this.buildCity()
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

  buildSky() {
    const T = this.T
    const c = document.createElement('canvas'); c.width = 4; c.height = 256
    const g = c.getContext('2d')
    const grd = g.createLinearGradient(0, 0, 0, 256)
    grd.addColorStop(0.00, '#03050b')
    grd.addColorStop(0.36, '#070d18')
    grd.addColorStop(0.47, '#11203a')
    grd.addColorStop(0.52, '#1b3358')
    grd.addColorStop(0.72, '#16314f')
    grd.addColorStop(1.00, '#0a1729')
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
      [-220, 40, 110, 0xff9a4d, 420, 1.7],
      [190, 36, -50, 0x3fd0e6, 420, 1.6],
      [60, 34, 240, 0xff6f73, 380, 1.3],
      [300, 46, -260, 0x9a7bff, 420, 1.4],
      [-120, 34, -200, 0x57a6ff, 400, 1.5],
      [-320, 40, -80, 0xffc169, 380, 1.2],
      [120, 40, 120, 0x4af0d0, 380, 1.3],
    ]
    this.cityLights = []
    defs.forEach((d) => {
      const pl = new T.PointLight(d[3], d[5], d[4], 1.8)
      pl.position.set(d[0], d[1], d[2]); scene.add(pl); this.cityLights.push(pl)
    })
  }

  /** A glowing radial "data floor" plus a neon street grid under the city. */
  buildDataFloor() {
    const T = this.T, scene = this.scene

    const c = document.createElement('canvas'); c.width = c.height = 512
    const g = c.getContext('2d')
    const grd = g.createRadialGradient(256, 256, 0, 256, 256, 256)
    grd.addColorStop(0, 'rgba(48,120,185,0.22)')
    grd.addColorStop(0.45, 'rgba(34,92,150,0.09)')
    grd.addColorStop(1, 'rgba(8,16,30,0)')
    g.fillStyle = grd; g.fillRect(0, 0, 512, 512)
    const tex = new T.CanvasTexture(c)
    const glow = new T.Mesh(
      new T.PlaneGeometry(1900, 1900),
      // normal blending + steady opacity: a calm pool of light, not a flickering additive layer
      new T.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.6, depthWrite: false, fog: false })
    )
    glow.rotation.x = -Math.PI / 2; glow.position.y = 0.08; scene.add(glow); this.floorGlow = glow

    const grid = new T.GridHelper(3000, 200, 0x223c5e, 0x101b30)
    grid.material.transparent = true; grid.material.opacity = 0.34; grid.position.y = 0.05; scene.add(grid)
    const grid2 = new T.GridHelper(3000, 40, 0x315f8a, 0x162a44)
    grid2.material.transparent = true; grid2.material.opacity = 0.36; grid2.position.y = 0.06; scene.add(grid2)
  }

  buildCity() {
    const T = this.T, scene = this.scene
    const ANOM = this.ANOM, EXAM = this.EXAM
    const nx = 58, nz = 58, sp = 15
    const cells = []
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = (i - (nx - 1) / 2) * sp + (Math.random() - 0.5) * 3.5
      const z = (j - (nz - 1) / 2) * sp + (Math.random() - 0.5) * 3.5
      if (Math.hypot(x - EXAM.x, z - EXAM.z) < 34) continue
      if (Math.hypot(x - ANOM.x, z - ANOM.z) < 95) continue
      if (Math.random() > 0.6) continue
      cells.push([x, z])
    }
    const count = cells.length
    const geo = new T.BoxGeometry(1, 1, 1)
    const aDims = new Float32Array(count * 3)
    const aSeed = new Float32Array(count)
    geo.setAttribute('aDims', new T.InstancedBufferAttribute(aDims, 3))
    geo.setAttribute('aSeed', new T.InstancedBufferAttribute(aSeed, 1))
    const mat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.35, emissive: 0x0a1426, emissiveIntensity: 0.25 })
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
          '    float rows = max(2.0, floor(vDims.y / 3.0));\n' +
          '    float cols = max(1.0, floor(faceW / 2.6));\n' +
          '    vec2 gg = vec2(vFUv.x * cols, vFUv.y * rows);\n' +
          '    vec2 cell = floor(gg); vec2 ff = fract(gg);\n' +
          '    float winM = step(0.14, ff.x) * step(ff.x, 0.86) * step(0.18, ff.y) * step(ff.y, 0.84) * sideF;\n' +
          '    float lit = step(0.46, wh(cell + vSeed * 11.0));\n' +
          // very subtle, slow brightness drift — no harsh twinkle
          '    float flick = 0.94 + 0.06 * sin(uTime * 0.5 + wh(cell + vSeed * 7.0) * 26.0);\n' +
          '    float wc = wh(cell.yx + vSeed * 5.0);\n' +
          '    vec3 wcol = mix(vec3(0.34, 0.72, 1.0), vec3(0.52, 0.64, 0.94), wc);\n' +
          '    wcol = mix(wcol, vec3(0.92, 0.56, 0.82), step(0.95, wc));\n' +
          '    totalEmissiveRadiance += wcol * winM * lit * flick * 0.55;\n' +
          // soft vertical corner edges (steady, dim)
          '    float edge = (smoothstep(0.04, 0.0, vFUv.x) + smoothstep(0.96, 1.0, vFUv.x)) * sideF;\n' +
          '    totalEmissiveRadiance += vec3(0.16, 0.46, 0.8) * edge * 0.26;\n' +
          // gentle fresnel rim sheen
          '    float fres = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 3.0);\n' +
          '    totalEmissiveRadiance += vec3(0.10, 0.30, 0.6) * fres * 0.32;\n' +
          '  }\n')
      this.cityShader = shader
    }
    this.cityMat = mat
    const inst = new T.InstancedMesh(geo, mat, count)
    const dummy = new T.Object3D()
    const col = new T.Color()
    const base = [0x1b2840, 0x223047, 0x172338, 0x283a55, 0x1e3350, 0x213a52, 0x182b46]
    this.beaconPts = []
    for (let k = 0; k < count; k++) {
      const x = cells[k][0], z = cells[k][1]
      const r = Math.random()
      const hgt = 8 + Math.pow(r, 2.6) * 90
      const wdt = 4 + Math.random() * 7, dpt = 4 + Math.random() * 7
      dummy.position.set(x, hgt / 2, z); dummy.scale.set(wdt, hgt, dpt); dummy.updateMatrix()
      inst.setMatrixAt(k, dummy.matrix)
      aDims[k * 3] = wdt; aDims[k * 3 + 1] = hgt; aDims[k * 3 + 2] = dpt
      aSeed[k] = Math.random() * 10
      col.setHex(base[(Math.random() * base.length) | 0]).multiplyScalar(0.7 + Math.random() * 0.4)
      inst.setColorAt(k, col)
      if (hgt > 52) this.beaconPts.push(x, hgt + 2, z)   // rooftop beacons for the tall towers
    }
    inst.instanceMatrix.needsUpdate = true
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true
    geo.getAttribute('aDims').needsUpdate = true
    geo.getAttribute('aSeed').needsUpdate = true
    scene.add(inst)

    // Landmark: the lone anomaly tower at the edge of the city.
    const aMat = new T.MeshStandardMaterial({ color: 0xef4444, roughness: 0.42, metalness: 0.25, emissive: 0x2a0606, emissiveIntensity: 0.7 })
    const aMesh = new T.Mesh(new T.BoxGeometry(8, this.ANOM_H, 8), aMat)
    aMesh.position.set(ANOM.x, this.ANOM_H / 2, ANOM.z); scene.add(aMesh); this.anomMesh = aMesh
    this.anomGlow = this.addGlowSprite(ANOM.x, this.ANOM_H * 0.62, ANOM.z, 0xef4444, 90)

    const ring = new T.Mesh(new T.RingGeometry(16, 18.5, 80),
      new T.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.26, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false }))
    ring.rotation.x = -Math.PI / 2; ring.position.set(ANOM.x, 0.14, ANOM.z); scene.add(ring); this.anomRing = ring

    this.sonar = []
    for (let si = 0; si < 3; si++) {
      const sr = new T.Mesh(new T.RingGeometry(1, 1.6, 96),
        new T.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending }))
      sr.rotation.x = -Math.PI / 2; sr.position.set(ANOM.x, 0.18, ANOM.z); scene.add(sr); this.sonar.push(sr)
    }

    // Landmark: the examined tower with orbiting feature markers.
    const eMesh = new T.Mesh(new T.BoxGeometry(9, this.EXAM_H, 9),
      new T.MeshStandardMaterial({ color: 0xdfe8f6, roughness: 0.42, metalness: 0.3, emissive: 0x0e1b30, emissiveIntensity: 0.6 }))
    eMesh.position.set(EXAM.x, this.EXAM_H / 2, EXAM.z); scene.add(eMesh); this.examMesh = eMesh
    this.examGlow = this.addGlowSprite(EXAM.x, this.EXAM_H * 0.62, EXAM.z, 0x38bdf8, 70)

    const mk = (dx, dz, hy) => {
      const m = new T.Mesh(new T.OctahedronGeometry(2.6),
        new T.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35, metalness: 0.3, emissive: 0x06121c, emissiveIntensity: 0.7, transparent: true, opacity: 0 }))
      m.position.set(EXAM.x + dx, hy, EXAM.z + dz); m.userData.h = hy; scene.add(m); this.markers.push(m)
      const g = new T.BufferGeometry().setFromPoints([new T.Vector3(EXAM.x, hy, EXAM.z), m.position.clone()])
      const l = new T.Line(g, new T.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0 }))
      l.frustumCulled = false; scene.add(l); this.markerLines.push(l)
    }
    mk(22, 0, 30); mk(-22, 0, 22); mk(0, 22, 44); mk(0, -22, 14)

    this.buildLandmarkDetails()
  }

  /** Additive glow halo around a landmark tower. */
  addGlowSprite(x, y, z, hex, size) {
    const T = this.T
    const m = new T.SpriteMaterial({ map: this.softTex(), color: hex, transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false, fog: false })
    const s = new T.Sprite(m)
    s.position.set(x, y, z); s.scale.set(size, size, 1)
    this.scene.add(s)
    return s
  }

  /** Transaction packets streaming along the city streets. */
  buildFlows() {
    const T = this.T
    const L = 440, step = 30
    const lanes = []
    for (let c = -L; c <= L; c += step) {
      lanes.push({ axis: 'x', off: c, L })
      lanes.push({ axis: 'z', off: c, L })
    }
    const per = 7
    const N = lanes.length * per
    const arr = new Float32Array(N * 3)
    const colArr = new Float32Array(N * 3)
    const cA = new T.Color(0x4fd4ff), cB = new T.Color(0xff74b6), cF = new T.Color(0xff5a5a)
    let idx = 0
    lanes.forEach((lane) => {
      for (let j = 0; j < per; j++) {
        const dir = Math.random() < 0.5 ? 1 : -1
        const fraud = Math.random() < 0.05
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
    const m = new T.PointsMaterial({ size: 3.4, map: this.softTex(), vertexColors: true, transparent: true, opacity: 0.72, sizeAttenuation: true, blending: T.AdditiveBlending, depthWrite: false })
    this.flowPoints = new T.Points(g, m); this.flowPoints.frustumCulled = false; this.scene.add(this.flowPoints)
  }

  /** Pulsing rooftop beacons on the tall towers. */
  buildBeacons() {
    const T = this.T
    if (!this.beaconPts || !this.beaconPts.length) return
    const arr = new Float32Array(this.beaconPts)
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.BufferAttribute(arr, 3))
    const m = new T.PointsMaterial({ color: 0x7fe3ff, size: 4, map: this.softTex(), transparent: true, opacity: 0.5, sizeAttenuation: true, blending: T.AdditiveBlending, depthWrite: false, fog: false })
    this.beacons = new T.Points(g, m); this.beacons.frustumCulled = false; this.scene.add(this.beacons)
  }

  buildNetwork() {
    const T = this.T, scene = this.scene
    const nodes = []
    for (let i = 0; i < 150; i++) {
      nodes.push(new T.Vector3((Math.random() - 0.5) * 760, 14 + Math.random() * 70, (Math.random() - 0.5) * 760))
    }
    const seg = []
    this.links = []
    for (let i = 0; i < nodes.length && this.links.length < 120; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        if (nodes[i].distanceTo(nodes[j]) < 110 && Math.random() < 0.4) {
          seg.push(nodes[i].x, nodes[i].y, nodes[i].z, nodes[j].x, nodes[j].y, nodes[j].z)
          this.links.push([nodes[i], nodes[j]])
          if (this.links.length >= 120) break
        }
      }
    }
    const lg = new T.BufferGeometry()
    lg.setAttribute('position', new T.Float32BufferAttribute(seg, 3))
    this.netLines = new T.LineSegments(lg, new T.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.12 }))
    this.netLines.frustumCulled = false; scene.add(this.netLines)
    const PN = Math.min(90, this.links.length)
    const parr = new Float32Array(PN * 3)
    this.pulses = []
    for (let i = 0; i < PN; i++) {
      this.pulses.push({ link: this.links[(Math.random() * this.links.length) | 0], t: Math.random(), spd: 0.12 + Math.random() * 0.5 })
    }
    this.pulses._arr = parr
    this.pulseGeo = new T.BufferGeometry()
    this.pulseGeo.setAttribute('position', new T.BufferAttribute(parr, 3))
    this.netPulses = new T.Points(this.pulseGeo, new T.PointsMaterial({ color: 0x9fe8ff, size: 3.4, map: this.softTex(), transparent: true, opacity: 0.9, sizeAttenuation: true, blending: T.AdditiveBlending, depthWrite: false }))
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
      const pg = new T.PlaneGeometry(1000, 240)
      const pm = new T.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending })
      const mesh = new T.Mesh(pg, pm)
      if (axis === 'x') mesh.rotation.y = Math.PI / 2
      mesh.position.set(0, 110, 0)
      const edges = new T.LineSegments(new T.EdgesGeometry(pg), new T.LineBasicMaterial({ color: 0xa9e6ff, transparent: true, opacity: 0 }))
      mesh.add(edges); group.add(mesh)
      this.planes.push({ mesh, pm, edges, axis, i })
    }
  }

  /** Build one floating holographic sprite (canvas-backed). */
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

  /** Floating holographic transaction tickers hovering above the city. */
  buildHolos() {
    const spots = [
      [120, 84, 40], [-160, 96, 120], [40, 70, -120], [260, 100, 60],
      [-220, 78, -60], [-40, 110, 200], [200, 88, -180], [-300, 92, 40],
    ]
    spots.forEach(([x, y, z]) => {
      const holo = this.makeHoloSprite(x, y, z, 52, 24.4)
      this.drawHolo(holo, this.randomTx())
      this.holos.push(holo)
    })
  }

  /** A transaction record forced to the FRAUDE verdict (for the anomaly alert). */
  fraudTx() {
    const t = this.randomTx()
    t.score = 90 + ((Math.random() * 10) | 0)
    t.label = 'FRAUDE'; t.col = this.props.fraudColor || '#ef4444'
    return t
  }

  /** A small labelled chip sprite (used for the orbiting feature markers). */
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
    g.fillStyle = 'rgba(7,13,24,0.72)'
    this.roundRect(g, 2, 2, w - 4, h - 4, 12); g.fill()
    g.strokeStyle = color; g.lineWidth = 2
    this.roundRect(g, 2, 2, w - 4, h - 4, 12); g.stroke()
    g.fillStyle = color; g.beginPath(); g.arc(22, h / 2, 5, 0, 6.28); g.fill()
    g.fillStyle = '#eaf1fb'; g.font = '600 22px monospace'; g.textBaseline = 'middle'
    g.fillText(text, 40, h / 2 + 1)
    s.userData.tex.needsUpdate = true
  }

  /** A soft vertical light shaft rising from a landmark tower. */
  makeBeam(x, z, color, height, radius) {
    const T = this.T
    const c = document.createElement('canvas'); c.width = 4; c.height = 128
    const g = c.getContext('2d')
    const grd = g.createLinearGradient(0, 128, 0, 0)
    grd.addColorStop(0, 'rgba(255,255,255,0.5)')
    grd.addColorStop(0.5, 'rgba(255,255,255,0.16)')
    grd.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grd; g.fillRect(0, 0, 4, 128)
    const tex = new T.CanvasTexture(c)
    const geo = new T.CylinderGeometry(radius * 0.5, radius, height, 24, 1, true)
    const mat = new T.MeshBasicMaterial({ map: tex, color, transparent: true, opacity: 0, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false, fog: false })
    const m = new T.Mesh(geo, mat); m.position.set(x, height / 2, z)
    this.scene.add(m); return m
  }

  /** Rich detailing for the two narrative landmarks. */
  buildLandmarkDetails() {
    const T = this.T, A = this.ANOM, E = this.EXAM

    // Anomaly: a warning light shaft, a slowly rotating "flagged" gem, and a
    // red alert hologram — so the lone fraud actually reads as something.
    this.anomBeam = this.makeBeam(A.x, A.z, 0xff4d4d, 320, 12)
    this.anomGem = new T.Mesh(new T.OctahedronGeometry(7),
      new T.MeshStandardMaterial({ color: 0xef4444, emissive: 0xff3030, emissiveIntensity: 0.9, roughness: 0.3, metalness: 0.45, transparent: true, opacity: 0 }))
    this.anomGem.position.set(A.x, this.ANOM_H + 26, A.z); this.scene.add(this.anomGem)
    this.anomGemRing = new T.Mesh(new T.TorusGeometry(11, 0.5, 8, 56),
      new T.MeshBasicMaterial({ color: 0xff5a5a, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false }))
    this.anomGemRing.position.copy(this.anomGem.position); this.scene.add(this.anomGemRing)
    this.anomAlert = this.makeHoloSprite(A.x - 46, this.ANOM_H + 10, A.z + 34, 60, 28)
    this.drawHolo(this.anomAlert, this.fraudTx())

    // Examined tower: a calm cyan shaft, a scanning ring, and the four behaviour
    // features as labelled holograms orbiting it.
    this.examBeam = this.makeBeam(E.x, E.z, 0x46c8ff, 230, 9)
    this.examScan = new T.Mesh(new T.RingGeometry(1, 1.4, 96),
      new T.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending }))
    this.examScan.rotation.x = -Math.PI / 2; this.examScan.position.set(E.x, 0.2, E.z); this.scene.add(this.examScan)
    const feats = ['BEDRAG', 'TIJDSTIP', 'LOCATIE', 'FREQUENTIE']
    this.markerLabels = this.markers.map((_, i) => {
      const s = this.makeLabel(feats[i], '#7fd6ff', 220, 64)
      s.scale.set(30, 8.7, 1); this.scene.add(s); return s
    })
  }

  drawHolo(holo, tx) {
    const g = holo.ctx
    g.clearRect(0, 0, 320, 150)
    // panel
    g.fillStyle = 'rgba(7,13,24,0.82)'
    this.roundRect(g, 6, 6, 308, 138, 12); g.fill()
    g.strokeStyle = tx.col; g.lineWidth = 2
    this.roundRect(g, 6, 6, 308, 138, 12); g.stroke()
    // header
    g.fillStyle = '#5f7da3'; g.font = '500 18px monospace'
    g.fillText('TX ' + tx.id, 22, 38)
    g.fillStyle = '#46586f'; g.font = '500 15px monospace'
    g.fillText('score ' + tx.score, 210, 38)
    // amount
    g.fillStyle = '#eef3fb'; g.font = '600 34px monospace'
    g.fillText('€ ' + tx.amt.toFixed(2), 22, 86)
    // time + verdict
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

  /** Slow drifting data motes for atmosphere. */
  buildMotes() {
    const T = this.T
    const N = 360, arr = new Float32Array(N * 3)
    for (let i = 0; i < N; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 1000
      arr[i * 3 + 1] = 6 + Math.random() * 180
      arr[i * 3 + 2] = (Math.random() - 0.5) * 1000
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(arr, 3))
    this.motes = new T.Points(g, new T.PointsMaterial({ color: 0x6fb6e6, size: 1.8, map: this.softTex(), transparent: true, opacity: 0.5, sizeAttenuation: true, blending: T.AdditiveBlending, depthWrite: false }))
    this.scene.add(this.motes)
  }

  buildStars() {
    const T = this.T
    const N = 700, arr = new Float32Array(N * 3)
    for (let i = 0; i < N; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 2800
      arr[i * 3 + 1] = 200 + Math.random() * 800
      arr[i * 3 + 2] = (Math.random() - 0.5) * 2800
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(arr, 3))
    this.stars = new T.Points(g, new T.PointsMaterial({ color: 0x8aa0c0, size: 1.6, transparent: true, opacity: 0.55, sizeAttenuation: true, fog: false }))
    this.scene.add(this.stars)
  }

  buildKeyframes() {
    const T = this.T, A = this.ANOM, E = this.EXAM
    const V = (x, y, z) => new T.Vector3(x, y, z)
    this.kfP = [0, 0.17, 0.34, 0.50, 0.67, 0.84, 1.0]
    this.kfPos = [
      V(0, 250, 600), V(90, 110, 330), V(-80, 60, 170), V(30, 84, 70),
      V(A.x - 130, 92, A.z + 150), V(E.x + 70, 50, E.z + 96), V(0, 140, 360),
    ]
    this.kfLook = [
      V(0, 50, 0), V(0, 60, -70), V(40, 50, -120), V(-20, 60, -150),
      V(A.x, 40, A.z), V(E.x, 28, E.z), V(0, 55, -40),
    ]
    this.posCurve = new T.CatmullRomCurve3(this.kfPos, false, 'centripetal', 0.5)
    this.lookCurve = new T.CatmullRomCurve3(this.kfLook, false, 'centripetal', 0.5)
  }

  applyTheme() {
    const sky = this.props.skyColor || '#0e1a2e'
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
    // sky/fog stay on the deep base palette for contrast; `sky` reserved for theming.
    void sky
  }

  resize() {
    if (!this.renderer) return
    const w = window.innerWidth, h = window.innerHeight
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h)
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
      // Smoother, more cinematic glide toward the scroll target.
      const k = 1 - Math.pow(0.12, dt)
      this.p += (this.targetP - this.p) * k
      const mk = Math.min(1, dt * 4.5)
      this.mouse.x += (this.mouseT.x - this.mouse.x) * mk
      this.mouse.y += (this.mouseT.y - this.mouse.y) * mk
      this.updateCamera(this.p)
      this.updateOverlays(this.p)
      this.updateScene(this.p, now, dt)
    }
    this.renderer.render(this.scene, this.camera)
  }

  updateCamera(p) {
    const kfP = this.kfP
    let s = 0; while (s < kfP.length - 2 && p > kfP[s + 1]) s++
    let lt = (p - kfP[s]) / ((kfP[s + 1] - kfP[s]) || 1)
    lt = Math.min(1, Math.max(0, lt))
    const u = Math.min(1, Math.max(0, (s + lt) / (kfP.length - 1)))
    const pos = this.posCurve.getPoint(u)
    const look = this.lookCurve.getPoint(u)
    pos.x += this.mouse.x * 10; pos.y += -this.mouse.y * 6
    this.camera.position.copy(pos)
    this.camera.lookAt(look)
    this._lastLook = look
  }

  updateOverlays(p) {
    // Eased opacity with a gentle slide + blur, slid sideways for the
    // anchored chapter blocks and vertically for the centred ones.
    for (let i = 0; i < this.blocks.length; i++) {
      const isSide = i >= 1 && i <= 5
      let x = Math.abs(p - this.centers[i]) / this.halfW[i]
      let o = x >= 1 ? 0 : (1 - x * x)
      o = o * o * (3 - 2 * o)              // smootherstep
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

    // transaction packets flowing along the streets
    if (this.flows) {
      const arr = this.flowArr
      for (let i = 0; i < this.flows.length; i++) {
        const f = this.flows[i]
        f.t = (f.t + f.spd * dt + 1) % 1
        const lane = f.lane
        const along = -lane.L + f.t * lane.L * 2
        if (lane.axis === 'x') { arr[i * 3] = along; arr[i * 3 + 2] = lane.off }
        else { arr[i * 3] = lane.off; arr[i * 3 + 2] = along }
        arr[i * 3 + 1] = 3 + (f.fraud ? 1.5 : 0)
      }
      this.flowPoints.geometry.attributes.position.needsUpdate = true
    }

    // rooftop beacons breathe very gently; the floor stays steady (no flicker)
    if (this.beacons) this.beacons.material.opacity = 0.42 + 0.1 * Math.sin(now * 0.0015)
    if (this.anomGlow) this.anomGlow.material.opacity = 0.3 + 0.12 * Math.sin(now * 0.0022)
    if (this.examGlow) this.examGlow.material.opacity = 0.26 + 0.1 * Math.sin(now * 0.0018 + 1.5)

    // floating holographic transaction tickers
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
      const sweep = -480 + frac * 960
      if (pl.axis === 'x') pl.mesh.position.x = sweep; else pl.mesh.position.z = sweep
      pl.pm.opacity = Math.max(0, env3 * (0.045 + 0.025 * Math.sin(now * 0.003 + i)))
      pl.edges.material.opacity = env3 * 0.7
      pl.mesh.visible = env3 > 0.01
    })

    // ch4 — the lone anomaly: light shaft, flagged gem, sonar pings, alert holo
    this.anomRing.rotation.z += 0.0015
    const env4 = bump(0.67, 0.13)
    this.anomRing.material.opacity = 0.15 + env4 * 0.34
    if (this.sonar) this.sonar.forEach((sr, i) => {
      const ph = ((now * 0.00024) + i / 3) % 1
      const rad = 9 + ph * 180
      sr.scale.set(rad, rad, 1)
      sr.material.opacity = env4 * (1 - ph) * 0.5
      sr.visible = env4 > 0.01
    })
    if (this.anomBeam) this.anomBeam.material.opacity = 0.05 + env4 * 0.4
    if (this.anomGem) {
      const fade = 0.18 + env4 * 0.82
      this.anomGem.rotation.y += 0.012; this.anomGem.rotation.x += 0.006
      this.anomGem.position.y = this.ANOM_H + 26 + Math.sin(now * 0.0016) * 2.5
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
      m.position.set(E.x + Math.cos(ang) * 24, hy, E.z + Math.sin(ang) * 24)
      m.material.opacity = eE; m.rotation.y += 0.02
      m.scale.setScalar(1 + Math.sin(now * 0.002 + i) * 0.16)
      const l = this.markerLines[i]
      l.geometry.setFromPoints([new T.Vector3(E.x, hy, E.z), m.position.clone()])
      l.material.opacity = eE * 0.45
      if (this.markerLabels && this.markerLabels[i]) {
        const lab = this.markerLabels[i]
        lab.position.set(m.position.x, m.position.y + 7, m.position.z)
        lab.material.opacity = eE
      }
    })
    if (this.examBeam) this.examBeam.material.opacity = 0.04 + eE * 0.32
    if (this.examScan) {
      const sp = (now * 0.0002) % 1
      const rad = 12 + sp * 64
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
      const rad = 30 + sp * 760
      this.scan.scale.set(rad, rad, 1)
      this.scan.material.opacity = 0.08 * (1 - sp)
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
    this.endTo = this.camera.position.clone().add(dir.multiplyScalar(320))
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
