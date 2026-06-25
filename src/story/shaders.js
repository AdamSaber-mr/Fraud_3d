/**
 * Window-facade shader for the city buildings.
 *
 * Injected into a MeshStandardMaterial via onBeforeCompile. The same logic
 * drives both the instanced city (per-instance dims via attributes) and the
 * solid hero towers (dims via uniforms), selected by `dimsAttr`.
 *
 * Adds: procedural lit windows (clustered "lit floors" + sparse windows), warm
 * ground-floor lobby light, a thin cornice highlight, and a fresnel rim. The
 * `uTime` uniform (set each frame) animates a subtle window flicker.
 */
export function applyFacadeShader(mat, dimsAttr) {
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
