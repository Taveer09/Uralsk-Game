// Деревья, фонари, вывески, вышки и краны.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { surface, shared, nearFade } from '../render/surface.js'

const hash = n => { const s = Math.sin(n * 91.7 + 47.3) * 43758.5453; return s - Math.floor(s) }
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), T = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0)
export function tint(g, hex) {
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(a, 3))
  g.deleteAttribute('uv')
  return g.index ? g.toNonIndexed() : g
}

// Листва: одна картинка с веткой и одна с целой кроной, нарисованы кодом.
function leafTexture() {
  const W = 512, c = document.createElement('canvas'); c.width = W * 4; c.height = W * 2
  const g = c.getContext('2d'); g.scale(2, 2); let s = 5
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  const leaf = (x, y, r, a, l) => {
    const v = Math.round(l * 255)
    g.fillStyle = `rgb(${v},${v},${Math.round(v * .82)})`
    g.save()
    g.translate(x, y)
    g.rotate(a)
    g.beginPath()
    g.ellipse(0, 0, r, r * .52, 0, 0, 7)
    g.fill()
    g.restore()
  }
  // ветка: прутики расходятся от середины, на них острые листья с прожилкой
  const blade = (x, y, r, a, l) => {
    const v = k => { const q = Math.round(Math.min(1, l * k) * 255); return `rgb(${q},${q},${Math.round(q * .8)})` }
    g.save()
    g.translate(x, y)
    g.rotate(a)
    g.fillStyle = v(1)
    g.beginPath()
    g.moveTo(-r, 0)
    g.quadraticCurveTo(-r * .2, -r * .78, r * 1.15, 0)
    g.quadraticCurveTo(-r * .2, r * .78, -r, 0)
    g.fill()
    g.fillStyle = v(.8)
    g.beginPath()
    g.moveTo(-r, 0)
    g.quadraticCurveTo(-r * .2, r * .78, r * 1.15, 0)
    g.fill()
    g.strokeStyle = v(1.25)
    g.lineWidth = .7
    g.beginPath()
    g.moveTo(-r, 0)
    g.lineTo(r, 0)
    g.stroke()
    g.restore()
  }
  const twigs = []
  for (let i = 0; i < 48; i++) {
    const a = i * 2.39996 + rnd() * .5, len = 120 + rnd() * 105
    let x = 256 + Math.cos(a) * 14, y = 256 + Math.sin(a) * 14, b = a
    g.strokeStyle = '#5a5348'
    g.lineWidth = 2
    g.beginPath()
    g.moveTo(x, y)
    for (let d = 0; d < len; d += 8.5) {
      b += (rnd() - .5) * .28
      x += Math.cos(b) * 8.5
      y += Math.sin(b) * 8.5 * .92
      g.lineTo(x, y)
      twigs.push([x, y, b, d / len])
    }
    g.stroke()
  }
  twigs.sort((p, q) => q[3] - p[3])
  for (const [x, y, b, t] of twigs) for (const k of [-1, 1]) {
    const a = b + k * (.55 + rnd() * .7), r = 6.4 + rnd() * 4.2
    blade(x + Math.cos(a) * r + (rnd() - .5) * 7, y + Math.sin(a) * r + (rnd() - .5) * 7, r, a, (.46 + rnd() * .42) * (.8 + .3 * t))
  }
  // середина ветки: без этих листьев в кроне светились бы круглые дырки
  for (let i = 0; i < 34; i++) {
    const a = i * 2.39996, d = 25 * Math.sqrt(1 - i / 34)
    blade(256 + Math.cos(a) * d, 256 + Math.sin(a) * d, 7.5 + rnd() * 3, a + (rnd() - .5) * 1.4, .42 + rnd() * .3)
  }
  // крона целиком: гроздья, сверху светлее
  for (let i = 0; i < 74; i++) {
    const a = rnd() * 6.283,
      d = Math.sqrt(rnd()),
      cx = W + 256 + Math.cos(a) * d * 170,
      cy = 250 + Math.sin(a) * d * 185,
      sh = .36 + .42 * (1 - (cy - 60) / 390)
    for (let k = 0; k < 46; k++) {
      const b = rnd() * 6.283, q = Math.sqrt(rnd()) * 56
      leaf(cx + Math.cos(b) * q, cy + Math.sin(b) * q, 6 + rnd() * 5, rnd() * 6.3, sh * (.72 + rnd() * .5) * (1 - q / 190))
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  return t
}
function treeGeo(level) {
  const parts = [], U = new THREE.Vector3()
  const mark = (g, v) => {
    const n = g.attributes.position.count
    g.setAttribute('aLeaf', new THREE.BufferAttribute(new Float32Array(n).fill(v), 1))
    return g.index ? g.toNonIndexed() : g
  }
  const card = (x, y, z, w, h, ry, rx, whole) => {
    const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv
    for (let i = 0; i < 4; i++) uv.setX(i, uv.getX(i) * .5 + (whole ? .5 : 0))
    g.rotateX(rx); g.rotateY(ry); g.translate(x, y, z)
    // Нормали от середины кроны: дерево освещается как объём, а не как картонки.
    const p = g.attributes.position, nn = g.attributes.normal
    for (let i = 0; i < p.count; i++) { U.set(p.getX(i), (p.getY(i) - 4.6) * .8 + .7, p.getZ(i)).normalize(); nn.setXYZ(i, U.x, U.y, U.z) }
    parts.push(mark(g, 1))
  }
  const wood = (r0, r1, a, b, seg) => {
    const d = new THREE.Vector3().subVectors(b, a), g = new THREE.CylinderGeometry(r1, r0, d.length(), seg, 1, true)
    g.translate(0, d.length() / 2, 0)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()))
    g.translate(a.x, a.y, a.z)
    parts.push(mark(g, 0))
  }
  const V = (x, y, z) => new THREE.Vector3(x, y, z)
  if (level === 0) {
    wood(.23, .15, V(0, 0, 0), V(.05, 2.6, 0), 7)
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7 + .4
      wood(.1, .04, V(.05, 2.3 + i * .22, 0), V(Math.cos(a) * 1.25, 4.3 + i * .35, Math.sin(a) * 1.25), 4)
    }
    for (let i = 0; i < 30; i++) {
      const f = (i + .5) / 30,
        y = 1 - 2 * f,
        r = Math.sqrt(1 - y * y),
        a = i * 2.39996,
        q = .55 + .55 * hash(i * 1.7),
        lump = 1 + .28 * Math.sin(a * 2 + y * 3)
      card(Math.cos(a) * r * 2.25 * q * lump, 4.45 + y * 2.35 * q, Math.sin(a) * r * 2.25 * q * lump, 2.5 + hash(i) * .7, 2.2 + hash(i * 5) * .6,
        hash(i * 3) * 6.28, (hash(i * 7) - .5) * 1.5, false)
    }
  } else {
    wood(.2, .14, V(0, 0, 0), V(0, 2.8, 0), 3)
    for (let i = 0; i < (level === 1 ? 3 : 2); i++) card(0, 4.5, 0, 6.1, 5.9, i * Math.PI / (level === 1 ? 3 : 2) + .3, 0, true)
  }
  return mergeGeometries(parts)
}

// Материал листвы: lo и hi — высоты, между которыми крона светлеет; mid и rad — середина и радиус кроны.
function leafMaterial(lo, hi, mid, rad, far = null) {
  const mat = surface({ map: leaves ??= leafTexture(), alphaTest: .42, side: THREE.DoubleSide, grain: .3, scale: .12 }, {
    uniforms: far ? { uEye: far.eye, uReach: far.reach } : {},
    vertexPars: (far ? 'attribute vec3 aCell; uniform vec3 uEye; uniform float uReach;' : '') + 'attribute float aLeaf; varying float vLeaf; varying float vLY; varying float vLR;', vertex: `vLeaf=aLeaf; vLY=position.y; vLR=length(vec3(position.x,(position.y-${mid.toFixed(2)})*.9,position.z));`,
    begin: `float sw=aLeaf*${(rad * .026).toFixed(3)}; transformed.x+=sin(uTime*1.3+instanceMatrix[3].x*.7+position.y*1.7)*sw; transformed.z+=cos(uTime*1.1+instanceMatrix[3].z*.6+position.x)*sw;` + (far ? ' if(distance(aCell,uEye)<uReach) transformed*=0.;' : ''),
    fragmentPars: 'varying float vLeaf; varying float vLY; varying float vLR;',
    // побелённые стволы, как по всему Уральску
    color: `if(vLeaf<.5){ diffuseColor=vec4(mix(vec3(.62,.61,.57),vec3(.085,.068,.052)*(.6+.9*nA.r),smoothstep(1.02,1.10,vLY+nA.g*.1)),1.); } else diffuseColor.rgb*=(.66+.46*smoothstep(${lo.toFixed(2)},${hi.toFixed(2)},vLY))*(.62+.45*smoothstep(${(rad * .22).toFixed(2)},${rad.toFixed(2)},vLR));`,
    // листья просвечивают против солнца
    glow: `if(vLeaf>.5||vLY>2.4) ${nearFade(1.6, 4.5)} else ${nearFade(1.1, 3)} ` + 'if(vLeaf>.5){ vec3 vd=normalize(vW-cameraPosition); outgoingLight+=diffuseColor.rgb*(uZen*.22+uSunCol*vec3(.075,.095,.03)); outgoingLight+=diffuseColor.rgb*uSunCol*vec3(.55,.62,.18)*pow(max(dot(vd,uSun),0.),3.)*.55; }'
  })
  mat.alphaToCoverage = true
  // Нормаль у обратной стороны карточки не переворачиваем.
  const base = mat.onBeforeCompile
  mat.onBeforeCompile = sh => {
    base(sh)
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;')
  }
  mat.customProgramCacheKey = () => `leaf${lo}:${hi}:${rad}:${!!far}`
  return mat
}
let leaves = null

// Куст: десяток веток с листьями от земли. Высота около метра, размер задаёт экземпляр.
export function bushParts() {
  const parts = [], U = new THREE.Vector3()
  for (let i = 0; i < 11; i++) {
    const a = i * 2.39996,
      r = .12 + .3 * hash(i * 3.3),
      y = .36 + .3 * hash(i * 1.9),
      g = new THREE.PlaneGeometry(.95 + hash(i) * .3, .85 + hash(i * 5) * .25),
      uv = g.attributes.uv
    for (let k = 0; k < 4; k++) uv.setX(k, uv.getX(k) * .5)
    g.rotateX((hash(i * 7) - .5) * 1.1); g.rotateY(a); g.translate(Math.cos(a) * r, y, Math.sin(a) * r)
    const p = g.attributes.position, nn = g.attributes.normal
    for (let k = 0; k < p.count; k++) {
      p.setY(k, Math.max(.02, p.getY(k)))
      U.set(p.getX(k), p.getY(k) + .15, p.getZ(k)).normalize()
      nn.setXYZ(k, U.x, U.y, U.z)
    }
    g.setAttribute('aLeaf', new THREE.BufferAttribute(new Float32Array(p.count).fill(1), 1)); parts.push(g)
  }
  return { geo: mergeGeometries(parts), mat: leafMaterial(.1, .95, .4, .6) }
}

export function createTrees(map) {
  const group = new THREE.Group(), geos = [0, 1, 2].map(treeGeo), CH = 200, cells = new Map()
  for (const t of map.trees) {
    const k = `${Math.floor(t.x / CH)}:${Math.floor(t.z / CH)}`
    let a = cells.get(k)
    if (!a) cells.set(k, a = [])
    a.push(t)
  }
  // Рядом и на среднем плане деревья рисуются квадратами по 200 м, дальше — крупными по 1 км:
  // деревья ближних квадратов видеокарта сама убирает из дальнего плана.
  const eye = { value: new THREE.Vector3() },
    reach = { value: 700 },
    mat = leafMaterial(2.4, 6.6, 4.5, 2.7),
    matFar = leafMaterial(2.4, 6.6, 4.5, 2.7, { eye, reach }),
    FAR = 1000,
    wide = new Map()
  const col = new THREE.Color(), tones = ['#6d7c46', '#79854e', '#5f7040', '#858a54', '#5a6b42', '#8b8e5c', '#687848', '#737f4a'], lods = []
  const place = t => {
    const h = hash(t.x * .37 + t.z), s = t.s * (.95 + h * .25), poplar = hash(t.z * .73 + t.x * 1.9) > .84
    M.compose(T.set(t.x, 0, t.z), Q.setFromAxisAngle(UP, h * 6.28), S.set(s * (poplar ? .55 : 1.12), s * (poplar ? 1.45 : .95 + hash(t.z) * .25), s * (poplar ? .55 : 1.12)))
    col.set(tones[Math.floor(hash(t.x + t.z * 3.1) * tones.length)])
  }
  for (const list of cells.values()) {
    const ms = [0, 1].map(k => new THREE.InstancedMesh(geos[k], mat, list.length))
    list.forEach((t, i) => { place(t); for (const m of ms) { m.setMatrixAt(i, M); m.setColorAt(i, col) } })
    for (const m of ms) { m.computeBoundingSphere(); m.castShadow = m.receiveShadow = true; m.visible = false; group.add(m) }
    const c = ms[0].boundingSphere.center; lods.push({ ms, c })
    const k = `${Math.floor(c.x / FAR)}:${Math.floor(c.z / FAR)}`, w = wide.get(k) || wide.set(k, []).get(k); for (const t of list) w.push([t, c])
  }
  const farther = []
  for (const list of wide.values()) {
    list.sort((a, b) => hash(a[0].x + a[0].z * 1.7) - hash(b[0].x + b[0].z * 1.7)) // вразброс: издалека рисуется только часть
    const g = new THREE.BufferGeometry(); g.index = geos[2].index; for (const k in geos[2].attributes) g.setAttribute(k, geos[2].attributes[k])
    const m = new THREE.InstancedMesh(g, matFar, list.length), at = new Float32Array(list.length * 3)
    list.forEach(([t, c], i) => { place(t); m.setMatrixAt(i, M); m.setColorAt(i, col); at.set([c.x, c.y, c.z], i * 3) })
    g.setAttribute('aCell', new THREE.InstancedBufferAttribute(at, 3)); m.computeBoundingSphere(); m.receiveShadow = true; group.add(m)
    farther.push({ m, n: list.length, c: m.boundingSphere.center, r: m.boundingSphere.radius })
  }
  const update = (cam, near = 210, mid = 700) => {
    eye.value.copy(cam)
    reach.value = mid
    for (const l of lods) { const d = l.c.distanceTo(cam); l.ms[0].visible = d < near; l.ms[1].visible = d >= near && d < mid }
    for (const l of farther) { const d = l.c.distanceTo(cam) - l.r; l.m.count = Math.ceil(l.n * Math.max(.2, Math.min(1, 1.6 - d / 1800))) }
  }
  return { group, update }
}

export function createLamps(map) {
  const group = new THREE.Group(), box = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g }
  const pole = new THREE.CylinderGeometry(.06, .11, 8.2, 6); pole.translate(0, 4.1, 0)
  const geo = mergeGeometries([tint(pole, '#4a4e50'), tint(box(.09, .09, 2, 0, 8.15, .9), '#4a4e50'), tint(box(.3, .12, .7, 0, 8.12, 1.9), '#7c8082')])
  const mesh = new THREE.InstancedMesh(geo, surface({ vertexColors: true, alphaToCoverage: true, grain: .2 }, { color: nearFade(1.3, 3.4) }), map.lamps.length),
    pos = []
  map.lamps.forEach((l, i) => {
    M.compose(T.set(l.x, 0, l.z), Q.setFromAxisAngle(UP, l.a), S.set(1, 1, 1)); mesh.setMatrixAt(i, M)
    pos.push(l.x + Math.sin(l.a) * 1.9, 8, l.z + Math.cos(l.a) * 1.9)
  })
  mesh.castShadow = true; mesh.frustumCulled = false
  group.add(mesh, glowPoints(pos, '#ffb870', 2.2, 520, true))
  return group
}
// night: светится только в темноте.
export function glowPoints(pos, color, size, range = 700, night = false) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uC: { value: new THREE.Color(color) }, uS: { value: size }, uH: shared.uHeight, uNight: shared.uNight, uR: { value: range } },
    vertexShader: 'uniform float uS,uH,uR,uNight; varying float vF; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); float d=-p.z; vF=smoothstep(uR*4.,uR,d)*' + (night ? 'uNight' : '(.35+.65*uNight)') + '; gl_PointSize=max(1.5,uS*uH/d); gl_Position=projectionMatrix*p; }',
    fragmentShader: 'uniform vec3 uC; varying float vF; void main(){ float r=length(gl_PointCoord-.5)*2.; float a=pow(max(0.,1.-r),2.4); gl_FragColor=vec4(uC*(a*.9+smoothstep(.16,.06,r)*2.2)*vF,1.); }'
  })
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 5
  return p
}

// ---------- вывески ----------
// Только названия с карты простым шрифтом, без логотипов.
export function createSigns(map, extra = []) {
  const list = [...map.signs, ...extra].sort((a, b) => !!b.big - !!a.big), W = 512, cv = document.createElement('canvas')
  cv.width = 2048; cv.height = 6144
  const g = cv.getContext('2d'), pos = [], nor = [], uv = [], idx = [], lit = []
  const styles = [['#f4f3ee', '#b8262c'], ['#1d4f91', '#ffffff'], ['#c4262e', '#ffffff'], ['#f3f2ec', '#1f5b3a'], ['#2a2c30', '#f0eee6'],
    ['#f2c230', '#22242a'], ['#256b45', '#ffffff'], ['#f5f4f0', '#1c3f78'], ['#6b2a3a', '#f7ead2'], ['#e9702a', '#ffffff']]
  const cellOf = new Map(), pen = { x: 0, y: 0, h: 0 }; let next = 0
  list.forEach(s => {
    // Одинаковые вывески делят одно место на картинке.
    const key = s.text + (s.color || '') + (s.bg || ''), had = cellOf.get(key), i = had ? had.i : next, k0 = s.big ? 3 : 1, H = 64 * k0
    const [bg, ink] = s.bg ? s.bg : s.color ? [null, s.color] : styles[Math.floor(hash(i + s.text.length) * styles.length)],
      font = v => `700 ${v}px "Golos Text", Arial, sans-serif`
    let size = 42 * k0
    g.font = font(size)
    let w = g.measureText(s.text).width
    if (w > W * k0 - 36) { size *= (W * k0 - 36) / w; w = W * k0 - 36; g.font = font(size) }
    const tw = Math.ceil(w + 36)
    if (!had) {
      if (pen.x + tw + 2 > cv.width || pen.h !== H) { pen.y += pen.h && pen.h + 4; pen.x = 0; pen.h = H }
      if (pen.y + H > cv.height) return
      cellOf.set(key, { i, x: pen.x, y: pen.y }); next++
      pen.x += tw + 2
    }
    const { x: cx, y: cy } = cellOf.get(key)
    if (!had && bg) { g.fillStyle = bg; g.fillRect(cx, cy, tw, H); g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(cx, cy + H - 4, tw, 4) }
    if (!had) { g.fillStyle = ink; g.textBaseline = 'middle'; g.fillText(s.text, cx + 18, cy + H / 2 + 2) }
    const ratio = tw / H,
      h = Math.min(s.h || 1.05, s.w / ratio),
      hw = h * ratio / 2,
      nx = Math.sin(s.a),
      nz = Math.cos(s.a),
      ox = nz,
      oz = -nx,
      k = pos.length / 3,
      off = s.off ?? .16
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(s.x + nx * off + ox * u * hw, s.y + v * h / 2, s.z + nz * off + oz * u * hw); nor.push(nx, 0, nz); lit.push(bg ? .55 : 1.1)
      uv.push((cx + (u + 1) / 2 * tw) / cv.width, 1 - (cy + 2 + (1 - v) / 2 * (H - 4)) / cv.height)
    }
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3)
  })
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setAttribute('aLit', new THREE.Float32BufferAttribute(lit, 1))
  geo.setIndex(idx)
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  const m = new THREE.Mesh(geo, surface({ map: t, alphaTest: .4, grain: .08, side: THREE.DoubleSide },
    { vertexPars: 'attribute float aLit; varying float vLit;', vertex: 'vLit=aLit;', fragmentPars: 'varying float vLit;',
      color: 'if(!gl_FrontFacing&&vLit<1.) discard; glowAdd+=diffuseColor.rgb*uNight*vLit;' }))
  m.frustumCulled = false; m.receiveShadow = true
  return m
}

// ---------- вышки, трубы, краны ----------
export function createTowers(map) {
  const parts = [], lights = [], floods = []
  const bar = (a, b, w, hex) => {
    const d = new THREE.Vector3().subVectors(b, a), g = new THREE.BoxGeometry(w, d.length(), w)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize()))
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
    parts.push(tint(g, hex))
  }
  const V = (x, y, z) => new THREE.Vector3(x, y, z)
  const cyl = (x, z, r0, r1, y0, y1, hex, seg = 12) => {
    const g = new THREE.CylinderGeometry(r1, r0, y1 - y0, seg)
    g.translate(x, (y0 + y1) / 2, z)
    parts.push(tint(g, hex))
  }
  // Решётчатая мачта на четырёх ногах, красно-белые пояса.
  function lattice(x, z, y0, y1, r0, r1, step, w) {
    const at = y => r0 + (r1 - r0) * (y - y0) / (y1 - y0),
      leg = (i, y) => { const a = i * Math.PI / 2 + Math.PI / 4, r = at(y); return V(x + Math.cos(a) * r, y, z + Math.sin(a) * r) }
    let n = 0
    for (let y = y0; y < y1 - .1; y += step, n++) {
      const t = Math.min(y1, y + step), hex = n % 2 ? '#e4e2dc' : '#b8382c'
      for (let i = 0; i < 4; i++) {
        bar(leg(i, y), leg(i, t), w, hex)
        bar(leg(i, y), leg(i + 1, t), w * .6, hex)
        bar(leg(i + 1, y), leg(i, t), w * .6, hex)
        bar(leg(i, t), leg(i + 1, t), w * .6, hex)
      }
    }
  }
  for (const t of map.towers) {
    if (t.kind === 'crane') {
      const c = Math.cos(t.a), s = Math.sin(t.a), H = t.h, y = '#e2a52c'
      const col = (q, h) => { const a = q * Math.PI / 2 + Math.PI / 4; return V(t.x + Math.cos(a) * 1.1, h, t.z + Math.sin(a) * 1.1) }
      for (let h = 0; h < H; h += 3) for (let q = 0; q < 4; q++) {
        bar(col(q, h), col(q, Math.min(H, h + 3)), .18, y)
        bar(col(q, h), col(q + 1, Math.min(H, h + 3)), .1, y)
      }
      const J = (k, dy, o = 0) => V(t.x + c * k - s * o, H + dy, t.z + s * k + c * o)
      bar(J(-12, 0, .6), J(36, 0, .6), .2, y); bar(J(-12, 0, -.6), J(36, 0, -.6), .2, y); bar(J(-10, 1.5), J(34, 1.3), .18, y)
      for (let k = -10; k < 34; k += 2) {
        bar(J(k, 0, .6), J(k + 1, 1.4), .09, y)
        bar(J(k, 0, -.6), J(k + 1, 1.4), .09, y)
        bar(J(k + 1, 1.4), J(k + 2, 0, .6), .09, y)
      }
      bar(J(0, 0), J(0, 7), .3, y); bar(J(0, 7), J(26, 1.4), .07, '#55585a'); bar(J(0, 7), J(-11, .5), .07, '#55585a')
      const w = new THREE.BoxGeometry(3, 2.4, 1.6)
      w.rotateY(-t.a)
      const wp = J(-10.5, -1)
      w.translate(wp.x, wp.y, wp.z)
      parts.push(tint(w, '#8a8a86'))
      bar(J(24, 0), J(24, -14), .05, '#3c3e40'); lights.push(...J(0, 7.4).toArray(), ...J(36, .4).toArray())
    } else if (t.kind === 'light') {
      // Мачта освещения в парке: круглый столб и четыре прожектора.
      cyl(t.x, t.z, .19, .1, 0, t.h, '#8f9598', 8); cyl(t.x, t.z, .55, .55, t.h - .25, t.h - .1, '#6f7578', 10)
      for (let q = 0; q < 4; q++) {
        const a = q * Math.PI / 2 + .6, g = new THREE.BoxGeometry(.55, .4, .18)
        g.rotateX(.5)
        g.rotateY(a)
        g.translate(t.x + Math.sin(a) * .6, t.h, t.z + Math.cos(a) * .6)
        parts.push(tint(g, '#d9dcd6'))
        floods.push(t.x + Math.sin(a) * .72, t.h - .06, t.z + Math.cos(a) * .72)
      }
    } else if (t.kind === 'storage_tank') {
      cyl(t.x, t.z, Math.max(3, t.r), Math.max(3, t.r), 0, t.h, '#cfcfc9', 20)
      cyl(t.x, t.z, Math.max(3, t.r) + .1, .4, t.h, t.h + 1.1, '#a9aaa8', 20)
    }
    else if (t.kind === 'water_tower') {
      const { x, z, r, h } = t
      if (r > 3) { // Старая кирпичная башня у вокзала: ствол, пояс, бак под шатром.
        cyl(x, z, r, r * .92, 0, h * .6, '#8c5b47', 24)
        cyl(x, z, r * 1.03, r * 1.03, 0, .7, '#77716a', 24)
        cyl(x, z, r * .98, r * 1.1, h * .6, h * .64, '#b9a894', 24)
        cyl(x, z, r * 1.08, r * 1.08, h * .64, h * .85, '#7a4e3d', 24)
        cyl(x, z, r * 1.2, .3, h * .85, h, '#566066', 24)
        for (let q = 0; q < 12; q++) for (const [y, o] of q % 3 ? [[h * .745, r * 1.09]] : [[h * .745, r * 1.09], [h * .2, r * .985], [h * .42, r * .95]]) {
          const a = q * Math.PI / 6, g = new THREE.BoxGeometry(.8, 1.5, .12)
          g.rotateY(a)
          g.translate(x + Math.sin(a) * o, y, z + Math.cos(a) * o)
          parts.push(tint(g, '#22272b'))
        }
      } else {
        cyl(x, z, .95, .95, 0, h * .6, '#97a2a6', 14)
        cyl(x, z, .95, 1.6, h * .6, h * .67, '#97a2a6', 14)
        cyl(x, z, 1.6, 1.6, h * .67, h * .92, '#a3adb0', 14)
        cyl(x, z, 1.6, .2, h * .92, h, '#7f8a8e', 14)
      }
    }
    else if (t.h > 150) {
      lattice(t.x, t.z, 0, 126, 9, 3, 9, .55); cyl(t.x, t.z, 3.6, 3.6, 0, 7, '#b3aea4'); cyl(t.x, t.z, 1.1, 1.1, 7, 126, '#8b8f92', 8)
      cyl(t.x, t.z, 5, 9, 125.5, 128.5, '#55595c', 16)
      cyl(t.x, t.z, 9, 9, 128.5, 134.6, '#d8d8d2', 16)
      cyl(t.x, t.z, 9.05, 9.05, 130.2, 132.8, '#1d2832', 16)
      cyl(t.x, t.z, 9.4, 9.4, 134.6, 135, '#b8382c', 16)
      lattice(t.x, t.z, 135, 171, 1.3, .5, 4, .16); cyl(t.x, t.z, .12, .05, 171, 180, '#e4e2dc', 6)
      for (let i = 0; i < 8; i++) lights.push(t.x + Math.cos(i * .785) * 9.2, 129.4, t.z + Math.sin(i * .785) * 9.2)
      lights.push(t.x, 180, t.z, t.x + 5, 80, t.z + 5, t.x - 5, 80, t.z - 5)
    } else if (t.kind === 'chimney') {
      for (let y = 0, n = 0; y < t.h; y += 5, n++) cyl(t.x, t.z, 1.7 - y / t.h * .5, 1.7 - Math.min(t.h, y + 5) / t.h * .5, y, Math.min(t.h, y + 5),
        n % 2 && y > t.h * .5 ? '#b8382c' : '#a87860')
      lights.push(t.x, t.h + .4, t.z)
    }
    else { lattice(t.x, t.z, 0, t.h, 1.5, .5, 4, .14); lights.push(t.x, t.h + .5, t.z) }
  }
  const m = new THREE.Mesh(mergeGeometries(parts), surface({ vertexColors: true, grain: .25 }))
  m.castShadow = m.receiveShadow = true; m.frustumCulled = false
  const g = new THREE.Group()
  g.add(m, glowPoints(lights, '#ff4a3c', 3.4, 1500))
  if (floods.length) g.add(glowPoints(floods, '#ffe9c4', 2.6, 700, true))
  return g
}
