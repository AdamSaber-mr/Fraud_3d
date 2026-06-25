import * as THREE from 'three'

/**
 * "De stad van transacties" — scroll-driven 3D story engine.
 *
 * Ported from the Claude Design component (Stad van Transacties.dc.html).
 * The original ran inside the DC runtime against a CDN `window.THREE`; here the
 * same logic is framework-agnostic and consumes the npm `three` module, so a
 * React component can mount/unmount it through refs without a build-time global.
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
  }

  mount() {
    this._onScroll = () => {
      const b = document.body, d = document.documentElement
      const bMax = b.scrollHeight - b.clientHeight
      const dMax = d.scrollHeight - d.clientHeight
      let top, max
      if (bMax > dMax) { top = b.scrollTop; max = bMax }
      else { top = window.scrollY || d.scrollTop || 0; max = dMax }
      this.targetP = Math.min(1, Math.max(0, top / (max || 1)))
    }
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
    if (this.renderer) {
      this.renderer.dispose()
      const canvas = this.renderer.domElement
      if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas)
    }
  }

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
    const renderer = new T.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(w, h)
    renderer.domElement.style.display = 'block'
    this.host.appendChild(renderer.domElement)

    const scene = new T.Scene()
    scene.background = new T.Color(0x0a0e1a)
    scene.fog = new T.Fog(0x111d33, 120, 880)

    const camera = new T.PerspectiveCamera(55, w / h, 0.1, 3000)

    scene.add(new T.AmbientLight(0x1e2b44, 0.5))
    const key = new T.DirectionalLight(0xbcd2ff, 0.6); key.position.set(120, 240, 90); scene.add(key)
    const fill = new T.DirectionalLight(0x3b4f78, 0.28); fill.position.set(-150, 70, -130); scene.add(fill)

    const ground = new T.Mesh(new T.PlaneGeometry(2600, 2600),
      new T.MeshStandardMaterial({ color: 0x080c16, roughness: 1, metalness: 0 }))
    ground.rotation.x = -Math.PI / 2; scene.add(ground)
    const grid = new T.GridHelper(1700, 130, 0x1b2742, 0x111a2b)
    grid.material.transparent = true; grid.material.opacity = 0.42; grid.position.y = 0.05; scene.add(grid)

    this.renderer = renderer; this.scene = scene; this.camera = camera

    this.ANOM = new T.Vector3(300, 0, -120); this.ANOM_H = 48
    this.EXAM = new T.Vector3(-70, 0, -150); this.EXAM_H = 34

    this.buildSky()
    this.buildLights()
    this.buildCity()
    this.buildNetwork()
    this.buildPlanes()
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
    grd.addColorStop(0.00, '#05070e')
    grd.addColorStop(0.38, '#0a1018')
    grd.addColorStop(0.48, '#15243c')
    grd.addColorStop(0.52, '#1d3251')
    grd.addColorStop(1.00, '#24405f')
    g.fillStyle = grd; g.fillRect(0, 0, 4, 256)
    const tex = new T.CanvasTexture(c)
    const dome = new T.Mesh(
      new T.SphereGeometry(1600, 32, 16),
      new T.MeshBasicMaterial({ map: tex, side: T.BackSide, fog: false, depthWrite: false })
    )
    dome.renderOrder = -1
    this.scene.add(dome); this.sky = dome
  }

  buildLights() {
    const T = this.T, scene = this.scene
    const defs = [
      [-140, 32, 70, 0xff9a4d, 260, 1.7],
      [120, 30, -30, 0x3fd0e6, 260, 1.5],
      [40, 28, 150, 0xff6f73, 240, 1.3],
      [185, 36, -175, 0x9a7bff, 260, 1.4],
      [-70, 28, -130, 0x57a6ff, 250, 1.4],
      [-205, 32, -50, 0xffc169, 240, 1.2]
    ]
    this.cityLights = []
    defs.forEach(d => {
      const pl = new T.PointLight(d[3], d[5], d[4], 1.8)
      pl.position.set(d[0], d[1], d[2]); scene.add(pl); this.cityLights.push(pl)
    })
  }

  buildCity() {
    const T = this.T, scene = this.scene
    const ANOM = this.ANOM, EXAM = this.EXAM
    const nx = 44, nz = 44, sp = 13
    const cells = []
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = (i - (nx - 1) / 2) * sp + (Math.random() - 0.5) * 3
      const z = (j - (nz - 1) / 2) * sp + (Math.random() - 0.5) * 3
      if (Math.hypot(x - EXAM.x, z - EXAM.z) < 30) continue
      if (Math.hypot(x - ANOM.x, z - ANOM.z) < 85) continue
      if (Math.random() > 0.62) continue
      cells.push([x, z])
    }
    const count = cells.length
    const geo = new T.BoxGeometry(1, 1, 1)
    const aDims = new Float32Array(count * 3)
    const aSeed = new Float32Array(count)
    geo.setAttribute('aDims', new T.InstancedBufferAttribute(aDims, 3))
    geo.setAttribute('aSeed', new T.InstancedBufferAttribute(aSeed, 1))
    const mat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.66, metalness: 0.1, emissive: 0x0a1426, emissiveIntensity: 0.2 })
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = 'attribute vec3 aDims;\nattribute float aSeed;\nvarying vec3 vDims;\nvarying float vSeed;\nvarying vec2 vFUv;\nvarying vec3 vLN;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vDims = aDims; vSeed = aSeed; vFUv = uv; vLN = normal;')
      shader.fragmentShader = 'varying vec3 vDims;\nvarying float vSeed;\nvarying vec2 vFUv;\nvarying vec3 vLN;\nfloat wh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n' +
        shader.fragmentShader.replace('#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n' +
          '  {\n' +
          '    float sideF = step(abs(vLN.y), 0.5);\n' +
          '    float faceW = (abs(vLN.x) > 0.5) ? vDims.z : vDims.x;\n' +
          '    float rows = max(2.0, floor(vDims.y / 3.3));\n' +
          '    float cols = max(1.0, floor(faceW / 3.0));\n' +
          '    vec2 gg = vec2(vFUv.x * cols, vFUv.y * rows);\n' +
          '    vec2 cell = floor(gg); vec2 ff = fract(gg);\n' +
          '    float winM = step(0.16, ff.x) * step(ff.x, 0.84) * step(0.20, ff.y) * step(ff.y, 0.82) * sideF;\n' +
          '    float lit = step(0.42, wh(cell + vSeed * 11.0));\n' +
          '    float wc = step(0.5, wh(cell.yx + vSeed * 5.0));\n' +
          '    vec3 wcol = mix(vec3(0.55, 0.82, 1.0), vec3(1.0, 0.74, 0.40), wc);\n' +
          '    totalEmissiveRadiance += wcol * winM * lit * 0.9;\n' +
          '  }\n')
    }
    const inst = new T.InstancedMesh(geo, mat, count)
    const dummy = new T.Object3D()
    const col = new T.Color()
    const base = [0x9fb0cb, 0xaab9d2, 0x8f9fbd, 0xb7a890, 0x7f95b8, 0xc7d3e6, 0x97b1ac]
    for (let k = 0; k < count; k++) {
      const x = cells[k][0], z = cells[k][1]
      const r = Math.random()
      const hgt = 6 + Math.pow(r, 2.2) * 46
      const wdt = 4 + Math.random() * 5, dpt = 4 + Math.random() * 5
      dummy.position.set(x, hgt / 2, z); dummy.scale.set(wdt, hgt, dpt); dummy.updateMatrix()
      inst.setMatrixAt(k, dummy.matrix)
      aDims[k * 3] = wdt; aDims[k * 3 + 1] = hgt; aDims[k * 3 + 2] = dpt
      aSeed[k] = Math.random() * 10
      col.setHex(base[(Math.random() * base.length) | 0]).multiplyScalar(0.66 + Math.random() * 0.4)
      inst.setColorAt(k, col)
    }
    inst.instanceMatrix.needsUpdate = true
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true
    geo.getAttribute('aDims').needsUpdate = true
    geo.getAttribute('aSeed').needsUpdate = true
    scene.add(inst)

    const aMat = new T.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5, metalness: 0.1, emissive: 0x180404, emissiveIntensity: 0.5 })
    const aMesh = new T.Mesh(new T.BoxGeometry(6, this.ANOM_H, 6), aMat)
    aMesh.position.set(ANOM.x, this.ANOM_H / 2, ANOM.z); scene.add(aMesh); this.anomMesh = aMesh

    const ring = new T.Mesh(new T.RingGeometry(13, 15, 72),
      new T.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.26, side: T.DoubleSide }))
    ring.rotation.x = -Math.PI / 2; ring.position.set(ANOM.x, 0.12, ANOM.z); scene.add(ring); this.anomRing = ring

    this.sonar = []
    for (let si = 0; si < 3; si++) {
      const sr = new T.Mesh(new T.RingGeometry(1, 1.5, 96),
        new T.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false }))
      sr.rotation.x = -Math.PI / 2; sr.position.set(ANOM.x, 0.16, ANOM.z); scene.add(sr); this.sonar.push(sr)
    }

    const eMesh = new T.Mesh(new T.BoxGeometry(7, this.EXAM_H, 7),
      new T.MeshStandardMaterial({ color: 0xdfe8f6, roughness: 0.5, metalness: 0.15, emissive: 0x0e1b30, emissiveIntensity: 0.5 }))
    eMesh.position.set(EXAM.x, this.EXAM_H / 2, EXAM.z); scene.add(eMesh); this.examMesh = eMesh

    const mk = (dx, dz, hy) => {
      const m = new T.Mesh(new T.OctahedronGeometry(2.1),
        new T.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.4, metalness: 0.2, emissive: 0x06121c, emissiveIntensity: 0.6, transparent: true, opacity: 0 }))
      m.position.set(EXAM.x + dx, hy, EXAM.z + dz); m.userData.h = hy; scene.add(m); this.markers.push(m)
      const g = new T.BufferGeometry().setFromPoints([new T.Vector3(EXAM.x, hy, EXAM.z), m.position.clone()])
      const l = new T.Line(g, new T.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0 }))
      l.frustumCulled = false; scene.add(l); this.markerLines.push(l)
    }
    mk(15, 0, 27); mk(-15, 0, 18); mk(0, 15, 31); mk(0, -15, 12)
  }

  buildPlanes() {
    const T = this.T, scene = this.scene
    const group = new T.Group(); scene.add(group); this.planeGroup = group
    const N = 7
    for (let i = 0; i < N; i++) {
      const axis = i % 2 === 0 ? 'x' : 'z'
      const pg = new T.PlaneGeometry(560, 150)
      const pm = new T.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false })
      const mesh = new T.Mesh(pg, pm)
      if (axis === 'x') mesh.rotation.y = Math.PI / 2
      mesh.position.set(0, 72, 0)
      const edges = new T.LineSegments(new T.EdgesGeometry(pg), new T.LineBasicMaterial({ color: 0xa9e6ff, transparent: true, opacity: 0 }))
      mesh.add(edges); group.add(mesh)
      this.planes.push({ mesh, pm, edges, axis, i })
    }
  }

  buildNetwork() {
    const T = this.T, scene = this.scene
    const nodes = []
    for (let i = 0; i < 130; i++) {
      nodes.push(new T.Vector3((Math.random() - 0.5) * 470, 9 + Math.random() * 38, (Math.random() - 0.5) * 470))
    }
    const seg = []
    this.links = []
    for (let i = 0; i < nodes.length && this.links.length < 95; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        if (nodes[i].distanceTo(nodes[j]) < 72 && Math.random() < 0.45) {
          seg.push(nodes[i].x, nodes[i].y, nodes[i].z, nodes[j].x, nodes[j].y, nodes[j].z)
          this.links.push([nodes[i], nodes[j]])
          if (this.links.length >= 95) break
        }
      }
    }
    const lg = new T.BufferGeometry()
    lg.setAttribute('position', new T.Float32BufferAttribute(seg, 3))
    this.netLines = new T.LineSegments(lg, new T.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.15 }))
    this.netLines.frustumCulled = false; scene.add(this.netLines)
    const PN = Math.min(70, this.links.length)
    const parr = new Float32Array(PN * 3)
    this.pulses = []
    for (let i = 0; i < PN; i++) {
      this.pulses.push({ link: this.links[(Math.random() * this.links.length) | 0], t: Math.random(), spd: 0.12 + Math.random() * 0.5 })
    }
    this.pulses._arr = parr
    this.pulseGeo = new T.BufferGeometry()
    this.pulseGeo.setAttribute('position', new T.BufferAttribute(parr, 3))
    this.netPulses = new T.Points(this.pulseGeo, new T.PointsMaterial({ color: 0x9fe8ff, size: 2.7, transparent: true, opacity: 0.9, sizeAttenuation: true }))
    this.netPulses.frustumCulled = false; scene.add(this.netPulses)
    this.scan = new T.Mesh(new T.RingGeometry(1, 1.35, 120),
      new T.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false }))
    this.scan.rotation.x = -Math.PI / 2; this.scan.position.y = 0.1; scene.add(this.scan)
  }

  buildStars() {
    const T = this.T
    const N = 520, arr = new Float32Array(N * 3)
    for (let i = 0; i < N; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 1900
      arr[i * 3 + 1] = 130 + Math.random() * 520
      arr[i * 3 + 2] = (Math.random() - 0.5) * 1900
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(arr, 3))
    this.stars = new T.Points(g, new T.PointsMaterial({ color: 0x8aa0c0, size: 1.4, transparent: true, opacity: 0.5, sizeAttenuation: true, fog: false }))
    this.scene.add(this.stars)
  }

  buildKeyframes() {
    const T = this.T, A = this.ANOM, E = this.EXAM
    const V = (x, y, z) => new T.Vector3(x, y, z)
    this.kfP = [0, 0.17, 0.34, 0.50, 0.67, 0.84, 1.0]
    this.kfPos = [
      V(0, 150, 380), V(40, 60, 180), V(-30, 34, 90), V(20, 44, 20),
      V(395, 46, -150), V(E.x + 38, 26, E.z + 58), V(0, 72, 200)
    ]
    this.kfLook = [
      V(0, 30, 0), V(0, 40, -40), V(30, 34, -60), V(-20, 40, -90),
      V(A.x, 26, A.z), V(E.x, 20, E.z), V(0, 30, -30)
    ]
    this.posCurve = new T.CatmullRomCurve3(this.kfPos, false, 'centripetal', 0.5)
    this.lookCurve = new T.CatmullRomCurve3(this.kfLook, false, 'centripetal', 0.5)
  }

  applyTheme() {
    const sky = this.props.skyColor || '#0e1a2e'
    const acc = this.props.accentColor || '#38bdf8'
    const fr = this.props.fraudColor || '#ef4444'
    this.scene.background.set(sky); this.scene.fog.color.set(sky)
    if (this.anomMesh) this.anomMesh.material.color.set(fr)
    if (this.anomRing) this.anomRing.material.color.set(fr)
    if (this.sonar) this.sonar.forEach(s => s.material.color.set(fr))
    this.markers.forEach(m => m.material.color.set(acc))
    this.markerLines.forEach(l => l.material.color.set(acc))
    this.planes.forEach(pl => { pl.pm.color.set(acc); pl.edges.material.color.set(acc) })
    if (this.netLines) this.netLines.material.color.set(acc)
    if (this.scan) this.scan.material.color.set(acc)
    if (this.cta) this.cta.style.background = acc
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
    if (this.ending) {
      this.updateEnding(now)
    } else if (!this.endDone) {
      this.targetP = this.readScroll()
      const k = 1 - Math.pow(0.02, dt)
      this.p += (this.targetP - this.p) * k
      const mk = Math.min(1, dt * 6)
      this.mouse.x += (this.mouseT.x - this.mouse.x) * mk
      this.mouse.y += (this.mouseT.y - this.mouse.y) * mk
      this.updateCamera(this.p)
      this.updateOverlays(this.p)
      this.updateScene(this.p, now)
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
    pos.x += this.mouse.x * 8; pos.y += -this.mouse.y * 5
    this.camera.position.copy(pos)
    this.camera.lookAt(look)
    this._lastLook = look
  }

  updateOverlays(p) {
    for (let i = 0; i < this.blocks.length; i++) {
      let x = Math.abs(p - this.centers[i]) / this.halfW[i]
      let o = x >= 1 ? 0 : (1 - x * x)
      o = o * o * (3 - 2 * o)
      this.blocks[i].style.opacity = o
      const ty = (p - this.centers[i]) * -64
      const sc = 0.984 + o * 0.016
      this.blocks[i].style.transform = 'translateY(' + ty + 'px) scale(' + sc + ')'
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

  updateScene(p, now) {
    const T = this.T
    const clamp = (v) => Math.min(1, Math.max(0, v))
    const bump = (c, w) => { const x = Math.abs(p - c) / w; return x >= 1 ? 0 : (1 - x * x) }

    // ch3 — Isolation Forest: sweeping cuts through the city
    const l3 = clamp((p - 0.42) / 0.16)
    const env3 = Math.sin(Math.PI * l3)
    this.planes.forEach((pl, i) => {
      const frac = clamp(l3 * 1.5 - i * 0.10)
      const sweep = -340 + frac * 680
      if (pl.axis === 'x') pl.mesh.position.x = sweep; else pl.mesh.position.z = sweep
      pl.pm.opacity = Math.max(0, env3 * (0.05 + 0.025 * Math.sin(now * 0.003 + i)))
      pl.edges.material.opacity = env3 * 0.75
      pl.mesh.visible = env3 > 0.01
    })

    // ch4 — the lone anomaly: expanding sonar pings
    this.anomRing.rotation.z += 0.0015
    const env4 = bump(0.67, 0.13)
    this.anomRing.material.opacity = 0.15 + env4 * 0.34
    if (this.sonar) this.sonar.forEach((sr, i) => {
      const ph = ((now * 0.00024) + i / 3) % 1
      const rad = 7 + ph * 130
      sr.scale.set(rad, rad, 1)
      sr.material.opacity = env4 * (1 - ph) * 0.55
      sr.visible = env4 > 0.01
    })

    // ch5 — the four features orbiting the examined tower
    const eE = clamp((p - 0.74) / 0.09)
    const E = this.EXAM
    this.markers.forEach((m, i) => {
      const ang = now * 0.0006 + i * (Math.PI / 2)
      const hy = m.userData.h
      m.position.set(E.x + Math.cos(ang) * 16, hy, E.z + Math.sin(ang) * 16)
      m.material.opacity = eE; m.rotation.y += 0.02
      m.scale.setScalar(1 + Math.sin(now * 0.002 + i) * 0.14)
      const l = this.markerLines[i]
      l.geometry.setFromPoints([new T.Vector3(E.x, hy, E.z), m.position.clone()])
      l.material.opacity = eE * 0.5
    })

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
      const sp = (now * 0.00009) % 1
      const rad = 20 + sp * 520
      this.scan.scale.set(rad, rad, 1)
      this.scan.material.opacity = 0.16 * (1 - sp)
    }
    if (this.stars) this.stars.rotation.y += 0.0002
  }

  onOpen() {
    if (this.ending || this.endDone) return
    const T = this.T
    this.ending = true; this.endStart = performance.now()
    if (this.fade) this.fade.style.transition = 'none'
    this.endFrom = this.camera.position.clone()
    const dir = new T.Vector3(); this.camera.getWorldDirection(dir)
    this.endTo = this.camera.position.clone().add(dir.multiplyScalar(270))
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
