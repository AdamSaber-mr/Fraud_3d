import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { GammaCorrectionShader } from 'three/examples/jsm/shaders/GammaCorrectionShader.js'
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js'
import { Reflector } from 'three/examples/jsm/objects/Reflector.js'

/**
 * "De stad van transacties" — scroll-driven 3D story engine.
 *
 * A cinematic indigo night-city of detailed glass skyscrapers. Two hero towers
 * — one red (the anomaly), one blue (the examined transaction) — stand among
 * the city, distinguished by colour and detail rather than artificial glow.
 * Rendered with ACES tone-mapping, an environment map for glass reflections,
 * and a gentle Unreal bloom. Ported from the Claude Design component
 * (Stad van Transacties.dc.html); the CDN `window.THREE` global is replaced by
 * the npm `three` module so a React component can mount/unmount it via refs.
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
    this.planes = []; this.tags = []; this.flows = []; this.risers = []
    this.roofTops = []; this.beaconPts = []; this.heroMats = []; this.signSpots = []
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

  capMat() {
    if (this._cap) return this._cap
    this._cap = new this.T.MeshStandardMaterial({ color: 0x14182e, roughness: 0.5, metalness: 0.7, emissive: 0x070a18, emissiveIntensity: 0.18, envMapIntensity: 0.7 })
    return this._cap
  }

  /** Dark metallic for rooftop mechanical structures and antennas. */
  mechMat() {
    if (this._mech) return this._mech
    this._mech = new this.T.MeshStandardMaterial({ color: 0x1c2238, roughness: 0.62, metalness: 0.55, emissive: 0x0a0f24, emissiveIntensity: 0.16, envMapIntensity: 0.6 })
    return this._mech
  }

  /** Dark-wood look for the iconic New York rooftop water tanks. */
  tankMat() {
    if (this._tank) return this._tank
    this._tank = new this.T.MeshStandardMaterial({ color: 0x35302c, roughness: 0.85, metalness: 0.1, emissive: 0x0a0806, emissiveIntensity: 0.12, envMapIntensity: 0.4 })
    return this._tank
  }

  randomTx() {
    const id = Math.random().toString(16).slice(2, 8).toUpperCase()
    const amt = Math.random() * 2400 + 12
    const hh = String((Math.random() * 24) | 0).padStart(2, '0')
    const mm = String((Math.random() * 60) | 0).padStart(2, '0')
    const r = Math.random()
    let score, label, col
    if (r < 0.86) { score = (Math.random() * 32) | 0; label = 'NORMAAL'; col = '#7c8cff' }
    else if (r < 0.97) { score = 55 + ((Math.random() * 25) | 0); label = 'VERDACHT'; col = '#f0b454' }
    else { score = 85 + ((Math.random() * 15) | 0); label = 'FRAUDE'; col = this.props.fraudColor || '#ff4d5e' }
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
    // Evenly spaced section centres so they line up exactly with the scroll-snap
    // anchors in the React overlay (7 sections → i/6).
    const S = 1 / 6
    this.centers = [0, S, 2 * S, 3 * S, 4 * S, 5 * S, 1]
    this.halfW   = [0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.08]
    this.dotP    = [S, 2 * S, 3 * S, 4 * S, 5 * S]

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
    // Fog colour matches the sky horizon so the distant city dissolves cleanly.
    scene.fog = new T.Fog(0x0c1232, 460, 1750)

    // near=4 (not 0.1) keeps the depth buffer precise enough across the huge
    // scene to avoid z-fighting flicker; the camera never gets within 4 units
    // of any geometry. far stays large so the sky dome (r=2400) never clips.
    const camera = new T.PerspectiveCamera(52, w / h, 4, 5000)

    scene.add(new T.AmbientLight(0x141a38, 0.34))
    const key = new T.DirectionalLight(0xbcc6ff, 0.42); key.position.set(180, 340, 140); scene.add(key)
    const fill = new T.DirectionalLight(0x2a3a6e, 0.22); fill.position.set(-220, 110, -180); scene.add(fill)

    this.renderer = renderer; this.scene = scene; this.camera = camera

    // Wet, rain-slick street: a real planar reflection, darkly tinted so it
    // reads as glossy asphalt rather than a mirror.
    // A round wet plaza just larger than the city — no ground extends out onto
    // the empty plain, so the city dissolves into the horizon instead of a
    // flat map edge.
    const reflector = new Reflector(new T.CircleGeometry(720, 80), {
      clipBias: 0.003,
      textureWidth: Math.max(2, Math.floor(w * 0.5)),
      textureHeight: Math.max(2, Math.floor(h * 0.5)),
      color: 0x0a0e1c,
    })
    reflector.rotation.x = -Math.PI / 2
    scene.add(reflector); this.reflector = reflector

    // Post: scene → depth-of-field → bloom → gamma → screen.
    const composer = new EffectComposer(renderer)
    composer.addPass(new RenderPass(scene, camera))
    const bokeh = new BokehPass(scene, camera, { focus: 320, aperture: 0.0003, maxblur: 0.0045, width: w, height: h })
    composer.addPass(bokeh); this.bokeh = bokeh
    const bloom = new UnrealBloomPass(new T.Vector2(w, h), 0.26, 0.5, 0.9)
    composer.addPass(bloom)
    composer.addPass(new ShaderPass(GammaCorrectionShader))
    this.composer = composer; this.bloom = bloom

    // Hero tower positions (anomaly = red, examined = blue).
    this.ANOM = new T.Vector3(300, 0, -80); this.ANOM_H = 138
    this.EXAM = new T.Vector3(-280, 0, -120); this.EXAM_H = 130

    this.buildEnv()
    this.buildSky()
    this.buildClouds()
    this.buildLights()
    this.buildDataFloor()
    this.buildCity()
    this.buildRising()
    this.buildFlows()
    this.buildBeacons()
    this.buildNetwork()
    this.buildPlanes()
    this.buildHolos()
    this.buildMotes()
    this.buildMist()
    this.buildBillboards()
    this.buildStars()
    this.buildKeyframes()
    this.applyTheme()
    this.animate()
  }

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
    const W = 2048, H = 1024
    const c = document.createElement('canvas'); c.width = W; c.height = H
    const g = c.getContext('2d')

    // 1. Atmospheric gradient: deep zenith → blue horizon → dark nadir (v≈0.5 = horizon).
    const grd = g.createLinearGradient(0, 0, 0, H)
    grd.addColorStop(0.00, '#04060f')
    grd.addColorStop(0.30, '#070b1e')
    grd.addColorStop(0.44, '#0d1430')
    grd.addColorStop(0.50, '#182347')
    grd.addColorStop(0.55, '#1e2748')
    grd.addColorStop(0.63, '#11172f')
    grd.addColorStop(0.80, '#0a0f24')
    grd.addColorStop(1.00, '#0a0e22')
    g.fillStyle = grd; g.fillRect(0, 0, W, H)

    // 2. Light-pollution glow rising from the horizon (warm + cool city light).
    g.globalCompositeOperation = 'lighter'
    const hglow = (cx, col, r) => {
      const rg = g.createRadialGradient(cx, H * 0.52, 0, cx, H * 0.52, r)
      rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = rg; g.fillRect(0, 0, W, H)
    }
    hglow(W * 0.30, 'rgba(120,90,185,0.26)', W * 0.20)
    hglow(W * 0.55, 'rgba(185,120,85,0.18)', W * 0.16)
    hglow(W * 0.80, 'rgba(64,108,190,0.22)', W * 0.20)

    // star painter: weighted white/blue/warm tints, optional soft halo
    const tint = () => { const r = Math.random(); return r < 0.72 ? '255,255,255' : r < 0.88 ? '198,214,255' : '255,224,198' }
    const star = (x, y, s, a, glow) => {
      const col = tint()
      if (glow) {
        const rg = g.createRadialGradient(x, y, 0, x, y, s * 5)
        rg.addColorStop(0, 'rgba(' + col + ',' + (a * 0.7).toFixed(2) + ')'); rg.addColorStop(1, 'rgba(0,0,0,0)')
        g.fillStyle = rg; g.beginPath(); g.arc(x, y, s * 5, 0, 6.28); g.fill()
      }
      g.fillStyle = 'rgba(' + col + ',' + a.toFixed(2) + ')'
      g.beginPath(); g.arc(x, y, s, 0, 6.28); g.fill()
    }

    // 3. Milky Way: a soft nebulous band of dense stars across the upper sky.
    g.save()
    g.translate(W * 0.5, H * 0.24); g.rotate(-0.34)
    for (let i = 0; i < 70; i++) {
      const bx = (Math.random() - 0.5) * W * 1.2, by = (Math.random() - 0.5) * H * 0.18
      const rr = 40 + Math.random() * 130
      const h = Math.random()
      const col = h < 0.5 ? 'rgba(96,86,150,' : h < 0.82 ? 'rgba(120,92,150,' : 'rgba(150,120,108,'
      const rg = g.createRadialGradient(bx, by, 0, bx, by, rr)
      rg.addColorStop(0, col + (0.02 + Math.random() * 0.045).toFixed(3) + ')'); rg.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = rg; g.beginPath(); g.ellipse(bx, by, rr * 1.7, rr, 0, 0, 6.28); g.fill()
    }
    for (let i = 0; i < 1500; i++) {
      const bx = (Math.random() - 0.5) * W * 1.25
      const by = (Math.random() - 0.5) * (Math.random()) * H * 0.16
      star(bx, by, 0.4 + Math.random() * 0.9, 0.25 + Math.random() * 0.65, Math.random() < 0.04)
    }
    g.restore()

    // 4. General field stars above the horizon (few large, many tiny).
    for (let i = 0; i < 1200; i++) {
      const sx = Math.random() * W
      const sy = Math.random() * H * 0.49
      const s = 0.4 + Math.pow(Math.random(), 3) * 2.4
      star(sx, sy, s, 0.22 + Math.random() * 0.6, Math.random() < 0.12)
    }
    g.globalCompositeOperation = 'source-over'

    const tex = new T.CanvasTexture(c)
    const dome = new T.Mesh(
      new T.SphereGeometry(2400, 64, 32),
      new T.MeshBasicMaterial({ map: tex, side: T.BackSide, fog: false, depthWrite: false })
    )
    dome.renderOrder = -1
    this.scene.add(dome); this.sky = dome

    // A soft moon high in the sky for a clean focal point.
    const mc = document.createElement('canvas'); mc.width = mc.height = 128
    const mg = mc.getContext('2d')
    const mrad = mg.createRadialGradient(64, 64, 0, 64, 64, 64)
    mrad.addColorStop(0, 'rgba(226,234,255,0.95)')
    mrad.addColorStop(0.32, 'rgba(196,210,245,0.55)')
    mrad.addColorStop(0.55, 'rgba(150,170,220,0.18)')
    mrad.addColorStop(1, 'rgba(150,170,220,0)')
    mg.fillStyle = mrad; mg.fillRect(0, 0, 128, 128)
    const moonTex = new T.CanvasTexture(mc)
    const moon = new T.Sprite(new T.SpriteMaterial({ map: moonTex, transparent: true, depthWrite: false, fog: false, blending: T.AdditiveBlending }))
    moon.scale.set(170, 170, 1); moon.position.set(620, 720, -1650)
    this.scene.add(moon); this.moon = moon
  }

  /** Slowly drifting wispy cloud layers + an occasional shooting star. */
  buildClouds() {
    const T = this.T
    // A handful of separate wispy clouds (each a small cluster of soft puffs),
    // with big gaps between them so the starry sky shows through.
    const makeTex = (clusters, alpha, rgb) => {
      const W = 2048, H = 1024
      const c = document.createElement('canvas'); c.width = W; c.height = H
      const g = c.getContext('2d')
      for (let k = 0; k < clusters; k++) {
        const cx = Math.random() * W
        const cy = H * (0.35 + Math.random() * 0.16)          // scattered at varied heights above the skyline
        const puffs = 3 + ((Math.random() * 3) | 0)
        for (let i = 0; i < puffs; i++) {
          const x = cx + (Math.random() - 0.5) * 160          // tighter → compact, distinct clouds
          const y = cy + (Math.random() - 0.5) * 46
          const rx = 32 + Math.random() * 78
          const flat = 0.32 + Math.random() * 0.22
          const a = alpha * (0.5 + Math.random() * 0.5)
          g.save(); g.translate(x, y); g.scale(1, flat)
          const rg = g.createRadialGradient(0, 0, 0, 0, 0, rx)
          rg.addColorStop(0, 'rgba(' + rgb + ',' + a.toFixed(3) + ')')
          rg.addColorStop(0.5, 'rgba(' + rgb + ',' + (a * 0.4).toFixed(3) + ')')
          rg.addColorStop(1, 'rgba(0,0,0,0)')
          g.fillStyle = rg; g.beginPath(); g.arc(0, 0, rx, 0, 6.28); g.fill(); g.restore()
        }
      }
      const tex = new T.CanvasTexture(c); this._disposables.push(tex); return tex
    }
    this.clouds = []
    const dome = (radius, tex, spd) => {
      const m = new T.Mesh(new T.SphereGeometry(radius, 48, 24),
        new T.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.92, side: T.BackSide, depthWrite: false, fog: false }))
      m.renderOrder = 0
      this.scene.add(m); this.clouds.push({ m, spd })
    }
    dome(2330, makeTex(11, 0.4, '198,210,236'), 0.0006)
    dome(2290, makeTex(8, 0.28, '170,150,205'), -0.0004)

    // Shooting star: a short bright streak that crosses the upper sky now and then.
    const g2 = new T.BufferGeometry()
    g2.setAttribute('position', new T.BufferAttribute(new Float32Array(6), 3))
    this.shootMat = new T.LineBasicMaterial({ color: 0xdfe8ff, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending })
    this.shootLine = new T.Line(g2, this.shootMat); this.shootLine.frustumCulled = false; this.scene.add(this.shootLine)
    this.shoot = { active: false, next: 2 + Math.random() * 4, t: 0 }
  }

  buildLights() {
    const T = this.T, scene = this.scene
    const defs = [
      [-240, 44, 120, 0x6c5cff, 460, 0.8],
      [210, 40, -60, 0x3f7bff, 460, 0.8],
      [70, 38, 260, 0x8b7dff, 420, 0.55],
      [320, 50, -280, 0x5b6cff, 460, 0.65],
      [-140, 38, -220, 0x4f7bff, 440, 0.65],
      [140, 44, 140, 0x7a6cff, 420, 0.55],
    ]
    this.cityLights = []
    defs.forEach((d) => {
      const pl = new T.PointLight(d[3], d[5], d[4], 1.8)
      pl.position.set(d[0], d[1], d[2]); scene.add(pl); this.cityLights.push(pl)
    })
  }

  buildDataFloor() {
    const T = this.T, scene = this.scene
    const c = document.createElement('canvas'); c.width = c.height = 512
    const g = c.getContext('2d')
    const grd = g.createRadialGradient(256, 256, 0, 256, 256, 256)
    grd.addColorStop(0, 'rgba(78,80,200,0.14)')
    grd.addColorStop(0.45, 'rgba(50,56,140,0.06)')
    grd.addColorStop(1, 'rgba(8,10,28,0)')
    g.fillStyle = grd; g.fillRect(0, 0, 512, 512)
    const tex = new T.CanvasTexture(c)
    const glow = new T.Mesh(
      new T.PlaneGeometry(1600, 1600),
      new T.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.4, depthWrite: false, fog: false })
    )
    glow.rotation.x = -Math.PI / 2; glow.position.y = 0.08; scene.add(glow); this.floorGlow = glow

    // Keep the street grid only under the city so no "map" lines show on the
    // empty ground beyond it.
    const grid = new T.GridHelper(1040, 65, 0x222a55, 0x0e1230)
    grid.material.transparent = true; grid.material.opacity = 0.22; grid.position.y = 0.05; scene.add(grid)
  }

  /** The window-facade shader injection, shared by the city and the hero towers. */
  facadeShader(mat, dimsAttr) {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = { value: 0 }
      const dimsDecl = dimsAttr
        ? 'attribute vec3 aDims;\nattribute float aSeed;\nvarying vec3 vDims;\nvarying float vSeed;\n'
        : 'uniform vec3 uDims;\nuniform vec3 uTint;\n'
      const dimsAssign = dimsAttr ? '  vDims = aDims; vSeed = aSeed;\n' : ''
      shader.vertexShader = dimsDecl + 'varying vec2 vFUv;\nvarying vec3 vLN;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + dimsAssign + '  vFUv = uv; vLN = normal;')

      const fragDecl = dimsAttr
        ? 'uniform float uTime;\nvarying vec3 vDims;\nvarying float vSeed;\n'
        : 'uniform float uTime;\nuniform vec3 uDims;\nuniform vec3 uTint;\n'
      const DIMS = dimsAttr ? 'vDims' : 'uDims'
      const SEED = dimsAttr ? 'vSeed' : '3.0'
      // window colour: city = icy blue with rare violet; hero = tinted toward uTint
      const WCOL = dimsAttr
        ? 'vec3 wcol = mix(mix(vec3(0.55,0.64,1.0), vec3(0.74,0.80,1.0), wc), vec3(0.60,0.48,1.0), step(0.86, wc));'
        : 'vec3 wcol = mix(vec3(0.82,0.86,1.0), uTint, 0.62);'
      const DARKTINT = dimsAttr ? 'vec3(0.55,0.62,1.0)' : 'uTint'
      const FRES = dimsAttr ? 'vec3(0.16,0.18,0.46)' : 'uTint'

      shader.fragmentShader = fragDecl + 'varying vec2 vFUv;\nvarying vec3 vLN;\nfloat wh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n' +
        shader.fragmentShader.replace('#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n' +
          '  {\n' +
          '    float sideF = step(abs(vLN.y), 0.5);\n' +
          '    float faceW = (abs(vLN.x) > 0.5) ? ' + DIMS + '.z : ' + DIMS + '.x;\n' +
          '    float rows = max(4.0, floor(' + DIMS + '.y / 2.0));\n' +
          '    float cols = max(2.0, floor(faceW / 2.2));\n' +
          '    float sd = ' + SEED + ';\n' +
          '    vec2 gg = vec2(vFUv.x * cols, vFUv.y * rows);\n' +
          '    vec2 cell = floor(gg); vec2 ff = fract(gg);\n' +
          '    float pane = step(0.16, ff.x) * step(ff.x, 0.84) * step(0.16, ff.y) * step(ff.y, 0.86) * sideF;\n' +
          '    float floorLit = step(0.80, wh(vec2(cell.y, sd * 3.0)));\n' +
          '    float spotLit = step(0.93, wh(cell + sd * 11.0));\n' +
          '    float lit = max(floorLit * step(0.45, wh(cell + sd * 4.0)), spotLit);\n' +
          '    float flick = 0.95 + 0.05 * sin(uTime * 0.5 + wh(cell + sd * 7.0) * 26.0);\n' +
          '    float wc = wh(cell.yx + sd * 5.0);\n' +
          '    ' + WCOL + '\n' +
          '    totalEmissiveRadiance += wcol * pane * lit * flick * 1.0;\n' +
          '    totalEmissiveRadiance += ' + DARKTINT + ' * pane * (1.0 - lit) * 0.02;\n' +
          // warm lobby light on the bottom two floors (street-level life)
          '    float lobby = step(cell.y, 1.0) * pane;\n' +
          '    totalEmissiveRadiance += vec3(1.0, 0.80, 0.5) * lobby * 0.35;\n' +
          // a thin cornice highlight just below each tier top
          '    float corn = (smoothstep(0.965, 0.985, vFUv.y) - smoothstep(0.985, 1.0, vFUv.y)) * sideF;\n' +
          '    totalEmissiveRadiance += vec3(0.5, 0.55, 0.85) * corn * 0.18;\n' +
          '    float fres = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.6);\n' +
          '    totalEmissiveRadiance += ' + FRES + ' * fres * 0.28;\n' +
          '  }\n')
      mat.userData.shader = shader
    }
  }

  /** A solid, detailed glass facade material for a single hero-tower volume. */
  makeWindowMat(baseHex, w, h, d, tintHex) {
    const T = this.T
    const mat = new T.MeshStandardMaterial({ color: baseHex, roughness: 0.2, metalness: 0.6, emissive: 0x05060f, emissiveIntensity: 0.18, envMapIntensity: 0.9 })
    const tint = new T.Color(tintHex)
    const w0 = w, h0 = h, d0 = d
    const baseCompile = (shader) => {
      shader.uniforms.uDims = { value: new T.Vector3(w0, h0, d0) }
      shader.uniforms.uTint = { value: tint }
    }
    this.facadeShader(mat, false)
    const userCompile = mat.onBeforeCompile
    mat.onBeforeCompile = (shader) => { baseCompile(shader); userCompile(shader) }
    this.heroMats.push(mat)
    return mat
  }

  /**
   * A detailed solid hero tower with a distinct silhouette per style:
   * 'spire'   — slender, aggressive, a dramatic needle (the anomaly);
   * 'artdeco' — broad, stepped Empire-State-style crown (the examined tower).
   */
  buildHeroTower(x, z, height, baseHex, tintHex, style) {
    const T = this.T
    const OV = 2.5
    const spire = style === 'spire'
    const profile = spire
      ? [[0.58, 1.0], [0.27, 0.8], [0.15, 0.6]]
      : [[0.4, 1.0], [0.22, 0.82], [0.16, 0.64], [0.12, 0.48], [0.1, 0.34]]
    const W = spire ? 17 : 24, D = spire ? 17 : 24
    let baseY = 0
    profile.forEach(([hf, wf]) => {
      const hh = height * hf, w = W * wf, d = D * wf, boxH = hh + OV
      const mat = this.makeWindowMat(baseHex, w, boxH, d, tintHex)
      const m = new T.Mesh(new T.BoxGeometry(w, boxH, d), mat)
      m.position.set(x, baseY + (hh - OV) / 2, z); this.scene.add(m)
      const cap = new T.Mesh(new T.BoxGeometry(w + 1.6, 1.6, d + 1.6), this.capMat())
      cap.position.set(x, baseY + hh, z); this.scene.add(cap)
      baseY += hh
    })

    // distinct crown
    const tipMat = new T.MeshStandardMaterial({ color: tintHex, emissive: tintHex, emissiveIntensity: 1.1, roughness: 0.3, metalness: 0.45 })
    if (spire) {
      const needleH = height * 0.26
      const needle = new T.Mesh(new T.ConeGeometry(1.6, needleH, 12), this.capMat())
      needle.position.set(x, baseY + needleH / 2, z); this.scene.add(needle)
      const tip = new T.Mesh(new T.SphereGeometry(1.4, 14, 14), tipMat)
      tip.position.set(x, baseY + needleH, z); this.scene.add(tip)
      baseY += needleH
    } else {
      let cw = W * 0.36, ch = 4, cy = baseY
      for (let s = 0; s < 4; s++) {
        const box = new T.Mesh(new T.BoxGeometry(cw, ch, cw), this.capMat())
        box.position.set(x, cy + ch / 2, z); this.scene.add(box)
        cy += ch; cw *= 0.72; ch *= 0.92
      }
      const mast = new T.Mesh(new T.CylinderGeometry(0.3, 0.5, height * 0.1, 8), this.capMat())
      mast.position.set(x, cy + height * 0.05, z); this.scene.add(mast)
      const tip = new T.Mesh(new T.SphereGeometry(1.1, 14, 14), tipMat)
      tip.position.set(x, cy + height * 0.1, z); this.scene.add(tip)
      baseY = cy + height * 0.1
    }
    this.roofTops.push(x, baseY, z)
    this.beaconPts.push(x, baseY + 1, z)
  }

  buildCity() {
    const T = this.T, scene = this.scene
    const RED = this.ANOM, BLUE = this.EXAM
    const nx = 58, nz = 58, sp = 16
    const foot = []
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = (i - (nx - 1) / 2) * sp + (Math.random() - 0.5) * 4
      const z = (j - (nz - 1) / 2) * sp + (Math.random() - 0.5) * 4
      if (Math.hypot(x - RED.x, z - RED.z) < 50) continue
      if (Math.hypot(x - BLUE.x, z - BLUE.z) < 50) continue
      if (Math.random() > 0.66) continue
      foot.push([x, z])
    }

    const tiers = []        // { x, y, z, w, h, d, seed, hex }
    const penthouses = []   // { x, y, z, w, h, d }   rooftop mechanical boxes
    const tanks = []        // { x, y, z, r, h }       New York rooftop water tanks
    const antennas = []     // { x, y, z, h }
    const redLights = []    // x, y, z   aviation lights on the tall masts
    const base = [0x1b2350, 0x232a5e, 0x1a2148, 0x2a2f66, 0x161d44, 0x202866]
    foot.forEach(([x, z]) => {
      // Mixed building types for a real, varied skyline.
      const t = Math.random()
      let totalH, W, D
      if (t < 0.12) { totalH = 88 + Math.random() * 44; W = 6 + Math.random() * 4; D = W * (0.8 + Math.random() * 0.4) }   // slender supertall
      else if (t < 0.30) { totalH = 48 + Math.random() * 55; W = 15 + Math.random() * 9; D = 15 + Math.random() * 9 }       // wide tower
      else if (t < 0.58) { totalH = 28 + Math.random() * 48; W = 10 + Math.random() * 8; D = 10 + Math.random() * 8 }       // setback tower
      else { totalH = 14 + Math.random() * 26; W = 11 + Math.random() * 12; D = 11 + Math.random() * 12 }                   // low block
      const seed = Math.random() * 10
      const hex = base[(Math.random() * base.length) | 0]
      const nT = totalH > 95 ? 4 : totalH > 62 ? 3 : totalH > 34 ? 2 : 1
      const fr = nT === 1 ? [1] : nT === 2 ? [0.7, 0.3] : nT === 3 ? [0.58, 0.27, 0.15] : [0.5, 0.24, 0.16, 0.1]
      let w = W, d = D, baseY = 0, lastW = W, lastD = D
      // Embed each tier OV units into the one below (and the ground) so the
      // setback boundaries never share a plane → no z-fighting / screen flicker.
      const OV = 2.5
      for (let k = 0; k < nT; k++) {
        const hh = totalH * fr[k]
        tiers.push({ x, y: baseY + (hh - OV) / 2, z, w, h: hh + OV, d, seed, hex })
        lastW = w; lastD = d
        baseY += hh
        w *= 0.74; d *= 0.74
      }
      const roofY = baseY
      this.roofTops.push(x, roofY, z)
      if (totalH > 52) this.beaconPts.push(x, roofY + 1, z)
      if (totalH > 30 && totalH < 78 && Math.random() < 0.14) this.signSpots.push({ x, z, w: W, d: D, h: totalH })

      // Chunky, embedded rooftop structures (never thin → never shimmer).
      if (totalH > 70) {
        penthouses.push({ x, y: roofY, z, w: lastW * 0.6, h: 4 + Math.random() * 5, d: lastD * 0.6 })
        if (Math.random() < 0.65) {
          const ah = 12 + Math.random() * 24
          antennas.push({ x, y: roofY, z, h: ah })
          if (Math.random() < 0.7) redLights.push(x, roofY + ah, z)
        }
      } else if (totalH > 34) {
        if (Math.random() < 0.6) penthouses.push({ x, y: roofY, z, w: lastW * 0.55, h: 3 + Math.random() * 4, d: lastD * 0.55 })
        if (Math.random() < 0.4) tanks.push({ x: x + (Math.random() - 0.5) * lastW * 0.4, y: roofY, z: z + (Math.random() - 0.5) * lastD * 0.4, r: 1.6 + Math.random() * 1.2, h: 4 + Math.random() * 3 })
      } else {
        if (Math.random() < 0.55) tanks.push({ x: x + (Math.random() - 0.5) * lastW * 0.4, y: roofY, z: z + (Math.random() - 0.5) * lastD * 0.4, r: 1.5 + Math.random(), h: 3.5 + Math.random() * 2.5 })
        if (Math.random() < 0.3) penthouses.push({ x, y: roofY, z, w: lastW * 0.5, h: 2.5 + Math.random() * 2, d: lastD * 0.5 })
      }
    })

    // Instanced city facades.
    const count = tiers.length
    const geo = new T.BoxGeometry(1, 1, 1)
    const aDims = new Float32Array(count * 3)
    const aSeed = new Float32Array(count)
    geo.setAttribute('aDims', new T.InstancedBufferAttribute(aDims, 3))
    geo.setAttribute('aSeed', new T.InstancedBufferAttribute(aSeed, 1))
    const mat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2, metalness: 0.66, emissive: 0x080a22, emissiveIntensity: 0.16, envMapIntensity: 0.8 })
    this.facadeShader(mat, true)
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
    // InstancedMesh frustum culling uses a bounding sphere around the origin,
    // not the spread-out instances, so it can wrongly cull the whole mesh as the
    // camera pans. Disable culling on every city-wide instanced mesh.
    inst.frustumCulled = false
    scene.add(inst); this.cityMesh = inst

    // Rooftop structures — chunky and embedded slightly into the roof so they
    // never go sub-pixel-thin (no shimmer) and never z-fight the roof face.
    const O = new T.Object3D()
    if (penthouses.length) {
      const pm = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), this.mechMat(), penthouses.length)
      penthouses.forEach((p, i) => {
        O.rotation.set(0, 0, 0)
        O.position.set(p.x, p.y + p.h / 2 - 0.5, p.z); O.scale.set(p.w, p.h, p.d); O.updateMatrix()
        pm.setMatrixAt(i, O.matrix)
      })
      pm.instanceMatrix.needsUpdate = true; pm.frustumCulled = false; scene.add(pm)
    }
    if (tanks.length) {
      const tm = new T.InstancedMesh(new T.CylinderGeometry(1, 1, 1, 12), this.tankMat(), tanks.length)
      const cm = new T.InstancedMesh(new T.ConeGeometry(1, 1, 12), this.tankMat(), tanks.length)
      tanks.forEach((tk, i) => {
        O.rotation.set(0, 0, 0)
        O.position.set(tk.x, tk.y + tk.h / 2 - 0.3, tk.z); O.scale.set(tk.r, tk.h, tk.r); O.updateMatrix()
        tm.setMatrixAt(i, O.matrix)
        O.position.set(tk.x, tk.y + tk.h + tk.r * 0.6 - 0.3, tk.z); O.scale.set(tk.r * 1.15, tk.r * 1.2, tk.r * 1.15); O.updateMatrix()
        cm.setMatrixAt(i, O.matrix)
      })
      tm.instanceMatrix.needsUpdate = true; cm.instanceMatrix.needsUpdate = true
      tm.frustumCulled = false; cm.frustumCulled = false
      scene.add(tm); scene.add(cm)
    }
    if (antennas.length) {
      const am = new T.InstancedMesh(new T.CylinderGeometry(0.5, 0.9, 1, 6), this.mechMat(), antennas.length)
      antennas.forEach((a, i) => {
        O.rotation.set(0, 0, 0)
        O.position.set(a.x, a.y + a.h / 2 - 1, a.z); O.scale.set(1, a.h, 1); O.updateMatrix()
        am.setMatrixAt(i, O.matrix)
      })
      am.instanceMatrix.needsUpdate = true; am.frustumCulled = false; scene.add(am)
    }
    if (redLights.length) {
      const arr = new Float32Array(redLights)
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(arr, 3))
      const m = new T.PointsMaterial({ color: 0xff5a5a, size: 3, map: this.softTex(), transparent: true, opacity: 0.9, sizeAttenuation: true, blending: T.AdditiveBlending, depthWrite: false, fog: false })
      this.redLights = new T.Points(g, m); this.redLights.frustumCulled = false; scene.add(this.redLights)
    }

    // The two hero towers, each with its own silhouette.
    this.buildHeroTower(RED.x, RED.z, this.ANOM_H, 0x7e2230, 0xff4d5e, 'spire')
    this.buildHeroTower(BLUE.x, BLUE.z, this.EXAM_H, 0x1d3a72, 0x4f8bff, 'artdeco')
  }

  makeHoloSprite(x, y, z, sw, sh) {
    const T = this.T
    const canvas = document.createElement('canvas'); canvas.width = 384; canvas.height = 176
    const tex = new T.CanvasTexture(canvas)
    const mat = new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.95 })
    const sprite = new T.Sprite(mat)
    sprite.position.set(x, y, z); sprite.scale.set(sw, sh, 1)
    this.scene.add(sprite)
    return { sprite, canvas, ctx: canvas.getContext('2d'), tex, baseY: y, phase: Math.random() * 6.28, next: 0 }
  }

  /**
   * A pool of "transaction tags": each one lifts off a rooftop (glowing node +
   * connector line), fades and scales in, drifts up, holds, then fades out and
   * respawns on another building with a fresh transaction — a calm, continuous
   * stream of data rising out of the city.
   */
  buildHolos() {
    const T = this.T
    const acc = new T.Color(this.props.accentColor || '#3f7bff')
    const N = 12
    for (let i = 0; i < N; i++) {
      const card = this.makeHoloSprite(0, -9999, 0, 50, 23)
      card.sprite.material.opacity = 0
      const lg = new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3()])
      const lineMat = new T.LineBasicMaterial({ color: acc, transparent: true, opacity: 0, depthWrite: false })
      const line = new T.Line(lg, lineMat); line.frustumCulled = false; this.scene.add(line)
      const nodeMat = new T.SpriteMaterial({ map: this.softTex(), color: acc, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false })
      const node = new T.Sprite(nodeMat); node.scale.set(7, 7, 1); this.scene.add(node)
      const tag = { card, line, lineMat, node, nodeMat, sw: 50, sh: 23, life: 0, ttl: 1, rise: 0, ax: 0, ay: 0, az: 0 }
      this.spawnTag(tag)
      tag.life = Math.random() * tag.ttl   // stagger so they don't pulse in unison
      this.tags.push(tag)
    }
  }

  spawnTag(tag) {
    const rt = this.roofTops
    if (rt.length) {
      const k = ((Math.random() * (rt.length / 3)) | 0) * 3
      tag.ax = rt[k]; tag.ay = rt[k + 1]; tag.az = rt[k + 2]
    } else { tag.ax = 0; tag.ay = 40; tag.az = 0 }
    tag.life = 0
    tag.ttl = 4.5 + Math.random() * 3
    tag.rise = 26 + Math.random() * 22
    this.drawHolo(tag.card, this.randomTx())
  }

  /** A clean transaction card: accent bar, amount, score meter and verdict pill. */
  drawHolo(holo, tx) {
    const g = holo.ctx, W = 384, H = 176
    const MONO = "'IBM Plex Mono', monospace"
    g.clearRect(0, 0, W, H)
    // panel
    g.fillStyle = 'rgba(10,14,30,0.88)'
    this.roundRect(g, 4, 4, W - 8, H - 8, 18); g.fill()
    g.lineWidth = 1.5; g.strokeStyle = 'rgba(150,165,220,0.18)'
    this.roundRect(g, 4, 4, W - 8, H - 8, 18); g.stroke()
    // header: TX id (left), time (right)
    g.textBaseline = 'alphabetic'
    g.fillStyle = '#7a86c0'; g.font = '500 19px ' + MONO; g.textAlign = 'left'
    g.fillText('TX ' + tx.id, 26, 54)
    g.fillStyle = '#5a648f'; g.textAlign = 'right'
    g.fillText(tx.hh + ':' + tx.mm, W - 26, 54)
    // amount
    g.fillStyle = '#eef3fb'; g.font = '600 40px ' + MONO; g.textAlign = 'left'
    g.fillText('€ ' + tx.amt.toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), 26, 106)
    // score meter
    const bx = 26, by = 122, bw = W - 52, bh = 6
    g.fillStyle = 'rgba(255,255,255,0.08)'; this.roundRect(g, bx, by, bw, bh, 3); g.fill()
    g.fillStyle = tx.col; this.roundRect(g, bx, by, Math.max(6, bw * tx.score / 100), bh, 3); g.fill()
    // score number (verdict is conveyed by the accent bar colour, no badge)
    g.fillStyle = '#7a86c0'; g.font = '500 17px ' + MONO; g.textAlign = 'right'
    g.fillText('score ' + tx.score, W - 26, 166)
    g.textAlign = 'left'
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
    const m = new T.PointsMaterial({ color: 0x9fb4ff, size: 3.6, map: this.softTex(), transparent: true, opacity: 0.4, sizeAttenuation: true, blending: T.AdditiveBlending, depthWrite: false, fog: false })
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
    const m = new T.PointsMaterial({ size: 3, map: this.softTex(), vertexColors: true, transparent: true, opacity: 0.55, sizeAttenuation: true, blending: T.AdditiveBlending, depthWrite: false })
    this.flowPoints = new T.Points(g, m); this.flowPoints.frustumCulled = false; this.scene.add(this.flowPoints)
  }

  buildNetwork() {
    const T = this.T, scene = this.scene
    // The analysis network floats above the city.
    const nodes = []
    for (let i = 0; i < 150; i++) {
      nodes.push(new T.Vector3((Math.random() - 0.5) * 820, 64 + Math.random() * 90, (Math.random() - 0.5) * 820))
    }
    const seg = []
    this.links = []
    for (let i = 0; i < nodes.length && this.links.length < 100; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        if (nodes[i].distanceTo(nodes[j]) < 120 && Math.random() < 0.34) {
          seg.push(nodes[i].x, nodes[i].y, nodes[i].z, nodes[j].x, nodes[j].y, nodes[j].z)
          this.links.push([nodes[i], nodes[j]])
          if (this.links.length >= 100) break
        }
      }
    }
    // Uplinks: each transaction rises from a rooftop into the nearest node, so
    // the data visibly flows from the buildings up into the network.
    this.uplinkStart = this.links.length
    const rt = this.roofTops
    for (let i = 0; i < 60 && rt.length; i++) {
      const k = ((Math.random() * (rt.length / 3)) | 0) * 3
      const baseV = new T.Vector3(rt[k], rt[k + 1] + 2, rt[k + 2])
      let nn = nodes[0], best = Infinity
      for (let n = 0; n < nodes.length; n++) { const dd = nodes[n].distanceToSquared(baseV); if (dd < best) { best = dd; nn = nodes[n] } }
      seg.push(baseV.x, baseV.y, baseV.z, nn.x, nn.y, nn.z)
      this.links.push([baseV, nn])
    }
    const lg = new T.BufferGeometry()
    lg.setAttribute('position', new T.Float32BufferAttribute(seg, 3))
    this.netLines = new T.LineSegments(lg, new T.LineBasicMaterial({ color: 0x3f7bff, transparent: true, opacity: 0.07 }))
    this.netLines.frustumCulled = false; scene.add(this.netLines)
    const PN = Math.min(96, this.links.length)
    const parr = new Float32Array(PN * 3)
    this.pulses = []
    for (let i = 0; i < PN; i++) {
      const up = (i % 2 === 0) && this.links.length > this.uplinkStart
      const li = up ? this.uplinkStart + ((Math.random() * (this.links.length - this.uplinkStart)) | 0) : ((Math.random() * this.uplinkStart) | 0)
      this.pulses.push({ link: this.links[li], up, t: Math.random(), spd: 0.12 + Math.random() * 0.45 })
    }
    this.pulses._arr = parr
    this.pulseGeo = new T.BufferGeometry()
    this.pulseGeo.setAttribute('position', new T.BufferAttribute(parr, 3))
    this.netPulses = new T.Points(this.pulseGeo, new T.PointsMaterial({ color: 0x9fb4ff, size: 3, map: this.softTex(), transparent: true, opacity: 0.8, sizeAttenuation: true, blending: T.AdditiveBlending, depthWrite: false }))
    this.netPulses.frustumCulled = false; scene.add(this.netPulses)
  }

  buildPlanes() {
    const T = this.T, scene = this.scene
    // Soft glowing sheet: brightest through the middle, fading to the edges, so
    // each cut reads as a clean light-curtain rather than a flat block.
    const c = document.createElement('canvas'); c.width = 8; c.height = 256
    const g = c.getContext('2d')
    const grd = g.createLinearGradient(0, 0, 0, 256)
    grd.addColorStop(0, 'rgba(255,255,255,0)')
    grd.addColorStop(0.5, 'rgba(255,255,255,0.5)')
    grd.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grd; g.fillRect(0, 0, 8, 256)
    const tex = new T.CanvasTexture(c); this._disposables.push(tex)

    const group = new T.Group(); scene.add(group); this.planeGroup = group
    const N = 7
    for (let i = 0; i < N; i++) {
      const axis = i % 2 === 0 ? 'x' : 'z'
      const pg = new T.PlaneGeometry(1200, 300)
      const pm = new T.MeshBasicMaterial({ map: tex, color: 0x3f7bff, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending })
      const mesh = new T.Mesh(pg, pm)
      if (axis === 'x') mesh.rotation.y = Math.PI / 2
      mesh.position.set(0, 150, 0)
      const edges = new T.LineSegments(new T.EdgesGeometry(pg), new T.LineBasicMaterial({ color: 0x9fb4ff, transparent: true, opacity: 0 }))
      mesh.add(edges); group.add(mesh)
      this.planes.push({ mesh, pm, edges, axis, i })
    }
  }

  buildMotes() {
    const T = this.T
    const N = 300, arr = new Float32Array(N * 3)
    for (let i = 0; i < N; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 1100
      arr[i * 3 + 1] = 8 + Math.random() * 200
      arr[i * 3 + 2] = (Math.random() - 0.5) * 1100
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(arr, 3))
    this.motes = new T.Points(g, new T.PointsMaterial({ color: 0x6c7cff, size: 1.7, map: this.softTex(), transparent: true, opacity: 0.38, sizeAttenuation: true, blending: T.AdditiveBlending, depthWrite: false }))
    this.scene.add(this.motes)
  }

  billboardTex(hex) {
    const T = this.T
    const col = '#' + new T.Color(hex).getHexString()
    const c = document.createElement('canvas'); c.width = 256; c.height = 128
    const g = c.getContext('2d')
    g.fillStyle = 'rgba(8,11,24,0.92)'; this.roundRect(g, 6, 6, 244, 116, 12); g.fill()
    g.strokeStyle = col; g.lineWidth = 3; this.roundRect(g, 6, 6, 244, 116, 12); g.stroke()
    g.fillStyle = col
    this.roundRect(g, 24, 28, 150, 18, 5); g.fill()
    g.globalAlpha = 0.55
    this.roundRect(g, 24, 58, 120, 11, 4); g.fill()
    this.roundRect(g, 24, 78, 188, 11, 4); g.fill()
    g.globalAlpha = 1
    for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(36 + i * 18, 106, 4, 0, 6.28); g.fill() }
    const tex = new T.CanvasTexture(c); this._disposables.push(tex)
    return tex
  }

  /** A modest set of tasteful neon signs on building facades. */
  buildBillboards() {
    const T = this.T
    const cols = [0x8b7dff, 0x4f8bff, 0xffb454, 0xff6fae, 0x5fd2f0]
    const spots = this.signSpots.slice().sort(() => Math.random() - 0.5).slice(0, 12)
    this.billboards = []
    spots.forEach((sp) => {
      const hex = cols[(Math.random() * cols.length) | 0]
      const wq = Math.min(sp.w, sp.d) * 0.85 + 5, hq = wq * 0.5
      const mat = new T.MeshBasicMaterial({ map: this.billboardTex(hex), transparent: true, opacity: 0.92, side: T.DoubleSide, depthWrite: false })
      const m = new T.Mesh(new T.PlaneGeometry(wq, hq), mat)
      const y = sp.h * 0.55
      const face = (Math.random() * 4) | 0
      let px = sp.x, pz = sp.z
      if (face === 0) { px = sp.x + sp.w / 2 + 0.6; m.rotation.y = Math.PI / 2 }
      else if (face === 1) { px = sp.x - sp.w / 2 - 0.6; m.rotation.y = -Math.PI / 2 }
      else if (face === 2) { pz = sp.z + sp.d / 2 + 0.6 }
      else { pz = sp.z - sp.d / 2 - 0.6; m.rotation.y = Math.PI }
      m.position.set(px, y, pz); this.scene.add(m)
      this.billboards.push(m)
    })
  }

  /** Soft drifting haze pools low among the buildings for atmospheric depth. */
  buildMist() {
    const T = this.T
    this.mist = []
    for (let i = 0; i < 10; i++) {
      const mat = new T.SpriteMaterial({ map: this.softTex(), color: 0x2a3270, transparent: true, opacity: 0.05 + Math.random() * 0.05, blending: T.AdditiveBlending, depthWrite: false, fog: false })
      const s = new T.Sprite(mat)
      const x = (Math.random() - 0.5) * 900, z = (Math.random() - 0.5) * 900, y = 18 + Math.random() * 60
      const size = 180 + Math.random() * 180
      s.position.set(x, y, z); s.scale.set(size, size * 0.55, 1)
      this.scene.add(s)
      this.mist.push({ s, x, z, phase: Math.random() * 6.28 })
    }
  }

  buildStars() {
    const T = this.T
    // Distribute on an upper-hemisphere shell for clean, even sky coverage.
    const shell = (n) => {
      const arr = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) {
        let vx, vy, vz, r2
        do { vx = Math.random() * 2 - 1; vy = Math.random() * 1.1 - 0.05; vz = Math.random() * 2 - 1; r2 = vx * vx + vy * vy + vz * vz } while (r2 > 1 || r2 < 0.05)
        const r = 2250 / Math.sqrt(r2)
        arr[i * 3] = vx * r; arr[i * 3 + 1] = Math.abs(vy) * r + 60; arr[i * 3 + 2] = vz * r
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(arr, 3))
      return g
    }
    // The dome texture provides the dense field; a few bright 3D stars add
    // parallax and a subtle twinkle on top.
    this.stars = new T.Group()
    this.starsBright = new T.Points(shell(80), new T.PointsMaterial({ color: 0xdfe8ff, size: 2.6, map: this.softTex(), transparent: true, opacity: 0.85, sizeAttenuation: true, fog: false, blending: T.AdditiveBlending, depthWrite: false }))
    this.stars.add(this.starsBright)
    this.scene.add(this.stars)
  }

  buildKeyframes() {
    const T = this.T, A = this.ANOM, E = this.EXAM
    const V = (x, y, z) => new T.Vector3(x, y, z)
    const S = 1 / 6
    this.kfP = [0, S, 2 * S, 3 * S, 4 * S, 5 * S, 1]
    // Elevated 3/4 hero shots for ch4 (red) and ch5 (blue) so the towers read clearly.
    this.kfPos = [
      V(0, 320, 720), V(140, 170, 430), V(-120, 95, 240), V(40, 165, 170),
      V(A.x - 70, 125, A.z + 210), V(E.x + 90, 120, E.z + 205), V(0, 230, 520),
    ]
    this.kfLook = [
      V(0, 70, 0), V(0, 85, -110), V(50, 65, -160), V(-10, 80, -190),
      V(A.x, 82, A.z), V(E.x, 78, E.z), V(0, 80, -60),
    ]
    this.posCurve = new T.CatmullRomCurve3(this.kfPos, false, 'centripetal', 0.5)
    this.lookCurve = new T.CatmullRomCurve3(this.kfLook, false, 'centripetal', 0.5)
  }

  applyTheme() {
    const acc = this.props.accentColor || '#3f7bff'
    this.planes.forEach((pl) => { pl.pm.color.set(acc) })
    if (this.netLines) this.netLines.material.color.set(acc)
    if (this.cta) this.cta.style.background = acc
  }

  resize() {
    if (!this.renderer) return
    const w = window.innerWidth, h = window.innerHeight
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h)
    if (this.composer) this.composer.setSize(w, h)
    if (this.bloom) this.bloom.setSize(w, h)
    if (this.bokeh) this.bokeh.setSize(w, h)
    if (this.reflector?.getRenderTarget) this.reflector.getRenderTarget().setSize(Math.max(2, Math.floor(w * 0.5)), Math.max(2, Math.floor(h * 0.5)))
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
    const t = now * 0.001
    if (this.cityMat?.userData.shader) this.cityMat.userData.shader.uniforms.uTime.value = t
    this.heroMats.forEach((m) => { const s = m.userData.shader; if (s) s.uniforms.uTime.value = t })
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
      if (this.bokeh && this._lastLook) this.bokeh.uniforms.focus.value = this.camera.position.distanceTo(this._lastLook)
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
      const x = Math.abs(p - this.centers[i]) / this.halfW[i]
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
    const acc = this.props.accentColor || '#3f7bff'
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
    const clamp = (v) => Math.min(1, Math.max(0, v))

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

    if (this.beacons) this.beacons.material.opacity = 0.36 + 0.08 * Math.sin(now * 0.0015)
    if (this.redLights) this.redLights.material.opacity = 0.5 + 0.45 * (0.5 + 0.5 * Math.sin(now * 0.0042))

    if (this.tags) {
      const T = this.T
      for (let i = 0; i < this.tags.length; i++) {
        const tg = this.tags[i]
        tg.life += dt
        if (tg.life > tg.ttl) this.spawnTag(tg)
        const u = tg.life / tg.ttl
        // graceful envelope: ease in over the first 16%, hold, ease out over the last 20%
        const env = Math.min(clamp(u / 0.16), clamp((1 - u) / 0.2))
        const ease = env * env * (3 - 2 * env)
        const y = tg.ay + 16 + tg.rise * (0.15 + u * 0.85)
        const sc = 0.82 + ease * 0.18
        tg.card.sprite.position.set(tg.ax, y, tg.az)
        tg.card.sprite.material.opacity = ease * 0.97
        tg.card.sprite.scale.set(tg.sw * sc, tg.sh * sc, 1)
        tg.node.position.set(tg.ax, tg.ay + 2, tg.az)
        tg.nodeMat.opacity = ease * 0.7
        const bottom = y - (tg.sh * sc) / 2
        tg.line.geometry.setFromPoints([new T.Vector3(tg.ax, tg.ay + 2, tg.az), new T.Vector3(tg.ax, bottom, tg.az)])
        tg.lineMat.opacity = ease * 0.4
      }
    }

    // ch3 — Isolation Forest: clean light-curtains slicing through the city,
    // staggered and eased so the cuts glide in one after another.
    const l3 = clamp((p - (0.5 - 0.085)) / 0.17)
    const env3 = Math.sin(Math.PI * l3)
    this.planes.forEach((pl, i) => {
      const frac = clamp(l3 * 1.4 - i * 0.08)
      const ease = frac * frac * (3 - 2 * frac)
      const sweep = -580 + ease * 1160
      if (pl.axis === 'x') pl.mesh.position.x = sweep; else pl.mesh.position.z = sweep
      pl.pm.opacity = env3 * 0.16
      pl.edges.material.opacity = env3 * 0.7
      pl.mesh.visible = env3 > 0.01
    })

    if (this.pulses) {
      const arr = this.pulses._arr
      for (let i = 0; i < this.pulses.length; i++) {
        const pu = this.pulses[i]
        pu.t += pu.spd * 0.016
        if (pu.t > 1) {
          pu.t -= 1
          pu.link = pu.up
            ? this.links[this.uplinkStart + ((Math.random() * (this.links.length - this.uplinkStart)) | 0)]
            : this.links[(Math.random() * this.uplinkStart) | 0]
        }
        const a = pu.link[0], b = pu.link[1]
        arr[i * 3] = a.x + (b.x - a.x) * pu.t
        arr[i * 3 + 1] = a.y + (b.y - a.y) * pu.t
        arr[i * 3 + 2] = a.z + (b.z - a.z) * pu.t
      }
      this.pulseGeo.attributes.position.needsUpdate = true
    }
    if (this.stars) {
      this.stars.rotation.y += 0.0002
      if (this.starsBright) this.starsBright.material.opacity = 0.7 + 0.2 * Math.sin(now * 0.0012)
    }
    if (this.motes) this.motes.rotation.y += 0.00012

    // drifting clouds
    if (this.clouds) for (let i = 0; i < this.clouds.length; i++) this.clouds[i].m.rotation.y += this.clouds[i].spd

    // occasional shooting star
    if (this.shoot) {
      const sh = this.shoot
      if (!sh.active) {
        sh.next -= dt
        if (sh.next <= 0) {
          sh.active = true; sh.t = 0
          // start in the forward sky so it's in view, at moderate distance
          sh.x = (Math.random() - 0.5) * 1000
          sh.y = 520 + Math.random() * 380
          sh.z = -450 - Math.random() * 650
          const d = Math.random() * Math.PI * 2
          sh.dx = Math.cos(d) * 0.8; sh.dz = Math.sin(d) * 0.5; sh.dy = -0.5 - Math.random() * 0.4
          sh.len = 110; sh.speed = 1100
        }
      } else {
        sh.t += dt
        const u = sh.t / 0.9
        const tr = sh.speed * sh.t
        const hx = sh.x + sh.dx * tr, hy = sh.y + sh.dy * tr, hz = sh.z + sh.dz * tr
        const pos = this.shootLine.geometry.attributes.position
        pos.setXYZ(0, hx - sh.dx * sh.len, hy - sh.dy * sh.len, hz - sh.dz * sh.len)
        pos.setXYZ(1, hx, hy, hz); pos.needsUpdate = true
        this.shootMat.opacity = Math.sin(Math.min(1, u) * Math.PI) * 0.9
        if (u >= 1) { sh.active = false; sh.next = 4 + Math.random() * 7; this.shootMat.opacity = 0 }
      }
    }
    if (this.mist) for (let i = 0; i < this.mist.length; i++) {
      const mi = this.mist[i]
      mi.s.position.x = mi.x + Math.sin(now * 0.00006 + mi.phase) * 50
      mi.s.position.z = mi.z + Math.cos(now * 0.00005 + mi.phase) * 40
    }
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
