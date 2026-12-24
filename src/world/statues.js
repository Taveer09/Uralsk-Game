// Памятники города: бронзовые фигуры на постаментах, бюсты, стелы, военная техника, сказочные фигуры.
// Места и названия из карты OSM. Фигуры типовые, портретного сходства нет: лица людей мы не лепили.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { JOINT, bodyGeometry, jointCount, newPose, solve, charOf } from '../game/body.js'
import { createPoser } from '../game/hero.js'
import { surface } from '../render/surface.js'
import { SIZE, spin } from './monuments.js'

const BRONZE = '#574b37',
  GOLD = '#b08a45',
  GRANITE = '#8b8782',
  DARK = '#3a3735',
  RED = '#6a4a43',
  WHITE = '#dcd8cf',
  KHAKI = '#575a45',
  TYRE = '#1d1e1f'
const col = new THREE.Color()
function paint(g, hex) {
  const n = g.index ? g.toNonIndexed() : g, c = n.attributes.position.count, a = new Float32Array(c * 3); col.set(hex)
  for (let i = 0; i < c; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b }
  const o = new THREE.BufferGeometry()
  o.setAttribute('position', n.attributes.position)
  o.setAttribute('normal', n.attributes.normal)
  o.setAttribute('color', new THREE.BufferAttribute(a, 3))
  return o
}
const box = (w, h, d, x, y, z, hex, rx = 0, ry = 0) => {
  const g = new THREE.BoxGeometry(w, h, d)
  if (rx) g.rotateX(rx)
  if (ry) g.rotateY(ry)
  return paint(g.translate(x, y, z), hex)
}
const cyl = (r0, r1, h, x, y, z, hex, seg = 14, axis = 'y') => {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg)
  if (axis === 'x') g.rotateZ(Math.PI / 2)
  if (axis === 'z') g.rotateX(Math.PI / 2)
  return paint(g.translate(x, y, z), hex)
}
const ball = (rx, ry, rz, x, y, z, hex, seg = 14) => {
  const g = new THREE.SphereGeometry(1, seg, Math.ceil(seg * .7))
  g.scale(rx, ry, rz)
  g.computeVertexNormals()
  return paint(g.translate(x, y, z), hex)
}
// Профиль (z, y) вытянут по ширине: корпуса машин и плиты.
function slab(profile, w, hex, x = 0) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(profile.map(p => new THREE.Vector2(p[0], p[1]))), { depth: w, bevelEnabled: false })
  g.translate(0, 0, -w / 2)
  g.rotateY(-Math.PI / 2)
  return paint(g.translate(x, 0, 0), hex)
}
// Мягкая трубка по точкам [x, y, z, r, r2]: ноги, шеи, хвосты.
function tube(pts, hex, seg = 9) {
  const pos = [],
    idx = [],
    n = pts.length,
    V = pts.map(p => new THREE.Vector3(p[0], p[1], p[2])),
    t = new THREE.Vector3(),
    s = new THREE.Vector3(),
    u = new THREE.Vector3()
  for (let i = 0; i < n; i++) {
    t.subVectors(V[Math.min(n - 1, i + 1)], V[Math.max(0, i - 1)]).normalize()
    s.set(1, 0, 0).addScaledVector(t, -t.x)
    if (s.lengthSq() < .05) s.set(0, 0, 1).addScaledVector(t, -t.z)
    s.normalize()
    u.crossVectors(t, s)
    const r = pts[i][3], q = pts[i][4] ?? r
    for (let k = 0; k < seg; k++) {
      const a = k / seg * Math.PI * 2, c = Math.cos(a) * r, d = Math.sin(a) * q
      pos.push(V[i].x + s.x * c + u.x * d, V[i].y + s.y * c + u.y * d, V[i].z + s.z * c + u.z * d)
    }
  }
  for (let i = 0; i + 1 < n; i++) for (let k = 0; k < seg; k++) {
    const a = i * seg + k, b = i * seg + (k + 1) % seg
    idx.push(a, b, a + seg, b, b + seg, a + seg)
  }
  for (const [i, flip] of [[0, 1], [n - 1, 0]]) {
    const c = pos.length / 3
    pos.push(V[i].x, V[i].y, V[i].z)
    for (let k = 0; k < seg; k++) { const a = i * seg + k, b = i * seg + (k + 1) % seg; flip ? idx.push(c, b, a) : idx.push(c, a, b) }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return paint(g, hex)
}
const move = (g, { s = 1, a = 0, x = 0, y = 0, z = 0 }) => { if (s !== 1) g.scale(s, s, s); if (a) g.rotateY(a); return g.translate(x, y, z) }

// ---------- фигура человека: модель прохожего замирает в позе и отливается из бронзы ----------
const posers = {}, G = []
const STAND = { armL: [3, 0, 8], armR: [1, 0, -8], foreL: [-13], foreR: [-17], legL: [-8, 7, 4], legR: [5, -9, -4], shinL: [6], shinR: [2] }
const POSE = {
  stand: STAND, book: { ...STAND, armR: [-14, 0, -9], foreR: [-86, 24, 0], head: [6] }, chest: { ...STAND, armR: [-22, 0, -14], foreR: [-98, 52, 0], head: [-6] },
  point: { ...STAND, armR: [-82, 0, -14], foreR: [-8], head: [-5] }, play: { ...STAND, armL: [-26, 0, 26], foreL: [-72, -28, 0], armR: [-6, 0, -20],
    foreR: [-78, 52, 0], head: [10] },
  ride: { hips: [2], chest: [-4], head: [-4], armL: [-30, 0, 10], foreL: [-52], armR: [-158, 0, -22], foreR: [-14], legL: [-48, 8, 30],
    legR: [-48, -8, -30], shinL: [52], shinR: [52] }
}
function figure(kind, poseName, { hex = BRONZE, cut = null, high = 1 } = {}) {
  const g = bodyGeometry(kind, kind === 'hoodie' ? 1 : 0), c = g.userData.char, pose = newPose(), N = jointCount()
  posers[c] ??= createPoser(c)
  posers[c](POSE[poseName], pose, 0)
  pose.y = high
  while (G.length < N) G.push(new THREE.Matrix4())
  solve(c, pose, G)
  const hand = {}
  for (const h of ['hand_l', 'hand_r']) hand[h.slice(-1)] = new THREE.Vector3().setFromMatrixPosition(G[JOINT[h]])
  const M = G.slice(0, N).map((m, j) => m.clone().multiply(charOf(c).inv[j]).elements),
    P = g.attributes.position,
    Nn = g.attributes.normal,
    J = g.attributes.skinIndex,
    W = g.attributes.skinWeight,
    n = P.count,
    pos = new Float32Array(n * 3),
    nor = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), a = Nn.getX(i), b = Nn.getY(i), d = Nn.getZ(i); let sum = 0
    for (let k = 0; k < 4; k++) {
      const w = W.getComponent(i, k)
      if (w < .003) continue
      const e = M[J.getComponent(i, k)]
      sum += w
      for (let r = 0; r < 3; r++) {
        pos[i * 3 + r] += w * (e[r] * x + e[4 + r] * y + e[8 + r] * z + e[12 + r])
        nor[i * 3 + r] += w * (e[r] * a + e[4 + r] * b + e[8 + r] * d)
      }
    }
    if (sum) for (let r = 0; r < 3; r++) pos[i * 3 + r] /= sum
  }
  const o = new THREE.BufferGeometry()
  o.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  o.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  // Бюст: всё ниже среза прижимаем к нему, руки к бокам, поэтому край ровный.
  let ix = Array.from(g.index.array)
  if (cut) {
    const low = i => pos[i * 3 + 1] < cut || Math.abs(pos[i * 3]) > .25, k = []
    for (let i = 0; i < ix.length; i += 3) if (!(low(ix[i]) && low(ix[i + 1]) && low(ix[i + 2]))) k.push(ix[i], ix[i + 1], ix[i + 2])
    ix = k
    for (let i = 0; i < n; i++) { pos[i * 3 + 1] = Math.max(cut, pos[i * 3 + 1]); pos[i * 3] = Math.max(-.25, Math.min(.25, pos[i * 3])) }
  }
  o.setIndex(ix); return { g: paint(o, hex), hand }
}
// Чапан или пальто: полы ниже пояса.
const robe = (hex, y1 = 1.02, y0 = .32) => tube([[0, y1, 0, .185, .13], [0, y1 - .16, 0, .215, .165], [0, (y0 + y1) / 2 - .1, .01, .25, .2], [0, y0, .01, .285, .24]], hex, 16)
const book = h => box(.17, .23, .05, h.x, h.y + .04, h.z + .05, GOLD, -.5)
const dombra = hex => tube([[-.2, 1.02, .2, .02, .02], [-.16, 1.03, .22, .1, .05], [-.06, 1.06, .23, .115, .06], [.06, 1.1, .23, .07, .045],
  [.12, 1.12, .23, .022, .02], [.62, 1.3, .24, .016, .014], [.72, 1.335, .24, .03, .012]], hex, 10)

function pedestal(w, d, h, hex, step = GRANITE) {
  return [box(w + 1.5, .16, d + 1.5, 0, .08, 0, step), box(w + .5, .34, d + .5, 0, .33, 0, hex), box(w, h - .7, d, 0, .5 + (h - .7) / 2, 0, hex),
    box(w + .16, .2, d + .16, 0, h - .1, 0, hex)]
}

// ---------- конь ----------
function horse(hex) {
  const leg = s => [[s * .18, 1.22, -.5, .2, .24], [s * .19, .86, -.56, .11, .14], [s * .19, .6, -.72, .062], [s * .19, .16, -.67, .044],
    [s * .19, .07, -.62, .058], [s * .19, 0, -.6, .07]]
  return [
    tube([[0, 1.2, -.84, .08], [0, 1.27, -.72, .24, .26], [0, 1.28, -.45, .31, .34], [0, 1.22, -.05, .3, .33], [0, 1.24, .35, .3, .35],
      [0, 1.31, .6, .25, .29], [0, 1.36, .76, .12]], hex, 14),
    tube([[0, 1.3, .44, .2, .3], [0, 1.56, .66, .15, .22], [0, 1.84, .82, .11, .17], [0, 2.04, .92, .095, .14]], hex, 12),
    tube([[0, 2.12, .86, .05], [0, 2.09, .97, .1, .13], [0, 1.95, 1.14, .085, .11], [0, 1.79, 1.3, .06, .075], [0, 1.73, 1.36, .055, .06], [0, 1.7, 1.39, .02]], hex, 12),
    ...[-1, 1].map(s => tube([[s * .06, 2.12, .9, .03], [s * .075, 2.25, .92, .004]], hex, 6)), tube([[0, 2.17, .86, .03, .05],
      [0, 2, .74, .035, .08], [0, 1.72, .54, .035, .09], [0, 1.55, .38, .02, .05]], hex, 8),
    tube(leg(1), hex), tube(leg(-1), hex),
    tube([[.17, 1.2, .5, .15, .2], [.17, .84, .5, .08], [.17, .52, .5, .056], [.17, .15, .49, .042], [.17, .07, .52, .056], [.17, 0, .54, .07]], hex),
    tube([[-.17, 1.2, .52, .15, .2], [-.17, 1, .82, .085], [-.17, .94, 1, .062], [-.17, .62, .93, .042], [-.17, .53, .87, .055], [-.17, .47, .82, .06]], hex),
    tube([[0, 1.34, -.8, .045], [0, 1.24, -1.02, .085], [0, .9, -1.14, .09], [0, .52, -1.08, .02]], hex, 8)
  ]
}
// ---------- колёса, гусеницы ----------
const wheel = (x, y, z, r, w) => [cyl(r, r, w, x, y, z, TYRE, 16, 'x'), cyl(r * .55, r * .55, w + .03, x, y, z, KHAKI, 12, 'x')]
function bmp() {
  const o = [slab([[-3.1, .55], [-3.1, 1.52], [1.1, 1.62], [3.35, 1.02], [3.3, .85], [2.5, .42], [-2.7, .42]], 1.9, KHAKI),
    slab([[-3.15, 1.12], [-3.15, 1.5], [1.2, 1.58], [3.2, 1.05], [3.2, .98]], 2.94, KHAKI), cyl(1.12, .72, .46, 0, 1.82, .1, KHAKI, 18), cyl(.3, .3, .08, 0, 2.08, -.1, KHAKI, 12), cyl(.075, .06, 2.5, 0, 1.9, 1.7, KHAKI, 10, 'z'), box(1.9, .5, .08, 0, 1, -3.16, '#4c4f3d')]
  for (const s of [-1, 1]) {
    o.push(slab([[-2.9, .3], [-2.55, 0], [2.3, 0], [3.05, .45], [3.05, .75], [2.7, .95], [-2.8, .95], [-3.05, .65]], .32, TYRE, s * 1.27))
    for (let i = 0; i < 6; i++) o.push(cyl(.33, .33, .36, s * 1.27, .36, -2.25 + i * .86, '#4a4d3b', 14, 'x'))
  }
  return o
}
const gun = () => [
  ...wheel(-.72, .52, 0, .52, .16), ...wheel(.72, .52, 0, .52, .16), box(1.1, .1, .1, 0, .52, 0, KHAKI), box(1.7, .85, .04, 0, .95, .18, KHAKI, -.22),
    cyl(.085, .06, 3, 0, 1.02, 1.5, KHAKI, 12, 'z'), cyl(.1, .1, .3, 0, 1.02, 3.05, KHAKI, 12, 'z'), cyl(.07, .07, 1.1, 0, .88, .5, KHAKI, 10, 'z'), box(.24, .3, .7, 0, 1, -.25, KHAKI),
  tube([[-.2, .55, -.1, .06], [-.62, .12, -2.4, .05]], KHAKI, 7), tube([[.2, .55, -.1, .06], [.62, .12, -2.4, .05]], KHAKI, 7)
]
function truck(hex) {
  const o = [box(.95, .5, 1.5, 0, 1.02, 2.1, hex), box(.8, .62, .06, 0, 1, 2.88, '#30352a'), box(1.7, .78, 1.15, 0, 1.05, .8, hex),
    box(1.62, .62, 1.05, 0, 1.75, .78, '#20272a'), box(1.76, .08, 1.25, 0, 2.08, .78, hex), box(.9, .14, 5.9, 0, .66, -.1, '#2c2f2a'), box(1.9, .1, .3, 0, .62, 3.02, '#2c2f2a')]
  for (const x of [-.8, 0, .8]) o.push(box(.06, .66, .07, x, 1.75, 1.32, hex))
  for (const s of [-1, 1]) {
    o.push(...wheel(s * .82, .43, 2.15, .43, .2), slab([[1.45, .7], [1.6, .98], [2.6, .98], [2.95, .6], [2.95, .54], [2.5, .9], [1.7, .9],
      [1.5, .66]], .34, hex, s * .84), ball(.13, .13, .1, s * .5, 1.12, 2.92, '#d8d6c8', 10))
    for (const z of [-1.4, -2.45]) o.push(...wheel(s * .8, .43, z, .43, .34))
  }
  return o
}
function katyusha() {
  const o = truck(KHAKI), t = -.42
  o.push(box(1.5, .5, .9, 0, 1.1, -1.7, KHAKI))
  for (let i = 0; i < 8; i++) {
    const g = new THREE.BoxGeometry(.06, .13, 4.8)
    g.rotateX(t)
    g.translate(-.88 + i * .25, 2.35, -1)
    o.push(paint(g, KHAKI))
  }
  for (const k of [-1.7, 0, 1.7]) {
    const g = new THREE.BoxGeometry(1.95, .07, .07)
    g.translate(0, 0, k)
    g.rotateX(t)
    g.translate(0, 2.27, -1)
    o.push(paint(g, KHAKI))
  }
  for (const s of [-1, 1]) o.push(tube([[s * .5, 1.2, -1.9, .05], [s * .5, 2.05, -1.3, .05]], KHAKI, 6), tube([[s * .5, 1.2, -1.4, .05], [s * .5, 2.5, -.3, .05]], KHAKI, 6))
  return o
}
const torpedo = () => [...truck('#5d5f4c'), box(1.9, .1, 3.5, 0, 1, -1.7, '#6b5638'),
  ...[-1, 1].map(s => box(.05, .4, 3.5, s * .95, 1.22, -1.7, '#6b5638')), tube([[-.35, 1.42, .1, .03], [-.35, 1.42, .02, .2], [-.35, 1.42, -.3, .27],
    [-.35, 1.42, -3.2, .27], [-.35, 1.42, -3.9, .12], [-.35, 1.42, -4.1, .05]], '#7d858a', 14), box(.7, .03, .3, -.35, 1.42, -3.8, '#7d858a'), box(.03, .7, .3, -.35, 1.42, -3.8, '#7d858a'), ball(.42, .42, .42, .45, 1.5, -2.2, '#2b2d2f', 14), ...[[0, 1], [.7, .7], [-.7, .7], [0, -.2]].map(([x, y]) => cyl(.035, .035, .16, .45 + x * .46, 1.5 + y * .46, -2.2 + .1, '#8d8f90', 6))]

// ---------- сказочные фигуры ----------
const eyes = (x, y, z, r) => [-1, 1].flatMap(s => [ball(r, r, r * .6, s * x, y, z, '#f4f2ea', 10), ball(r * .5, r * .5, r * .4, s * x, y, z + r * .45, '#1b1b1c', 8)])
function dragon() {
  const g = '#4d7a3a',
    o = [ball(.95, .85, 1.15, 0, .95, -.2, g, 16), ball(.62, .62, .5, 0, .82, .62, '#c6b45a', 14),
      tube([[0, .8, -1.1, .4], [.5, .4, -1.6, .26], [1.1, .22, -1.6, .15], [1.5, .3, -1.25, .03]], g, 10)]
  for (const s of [-1, 0, 1]) {
    const x = s * .95, y = s ? 2.75 : 3.15
    o.push(tube([[s * .3, 1.4, .1, .32], [s * .6, 2, .05, .22], [x * .95, y - .35, .15, .17], [x, y, .3, .19]], g, 10),
      ball(.24, .2, .3, x, y + .05, .45, g, 12), ball(.17, .1, .26, x, y - .04, .72, g, 10), ...[-1, 1].flatMap(e => [ball(.055, .055, .04, x + e * .11, y + .17, .64, '#f4f2ea', 8), tube([[x + e * .1, y + .2, .32, .04], [x + e * .16, y + .42, .2, .004]], '#d9c27a', 6)]))
  }
  for (const s of [-1, 1]) o.push(ball(.3, .22, .45, s * .6, .2, .5, g, 10),
    tube([[s * .75, 1.2, .3, .15], [s * 1, .85, .75, .1], [s * .8, .8, .95, .07]], g, 8), slab([[-.2, 0], [.1, 1.1], [-.5, .75], [-1.1, .95], [-.9, .1]], .06, '#8a3b2c').rotateY(s * .9).translate(s * .75, 1.35, -.5))
  return o
}
const turtle = () => [ball(.8, .62, 1, 0, .55, 0, '#6b5a2e', 16), ball(.86, .16, 1.06, 0, .4, 0, '#8f7f45', 16),
  tube([[0, .5, .85, .17], [0, .75, 1.12, .14], [0, .95, 1.2, .16]], '#7d8a4a', 9), ball(.2, .19, .25, 0, 1.02, 1.28, '#7d8a4a', 12), ...eyes(.1, 1.1, 1.45, .055), ...[[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([x, z]) => ball(.26, .16, .32, x * .66, .17, z * .66, '#7d8a4a', 10))]
const kolobok = () => [cyl(.75, .7, .3, 0, .15, 0, '#7a5a38', 16), ball(.62, .6, .6, 0, .88, 0, '#d9a441', 20), ...eyes(.2, 1.02, .52, .1),
  ball(.09, .08, .1, 0, .87, .61, '#c98a35', 8), tube([[-.24, .72, .53, .03], [-.12, .64, .58, .035], [0, .615, .6, .038], [.12, .64, .58, .035],
    [.24, .72, .53, .03]], '#8d2f24', 7)]
function gnome() {
  const f = figure('hoodie', 'stand', { hex: '#6b5335' }).g
  f.scale(.72, .6, .72)
  return [f, tube([[0, .98, .09, .13, .1], [0, .8, .15, .12, .07], [0, .55, .17, .03]], '#dcd8cc', 10),
    tube([[0, 1.02, -.01, .19], [0, 1.08, -.01, .16], [0, 1.4, -.05, .05], [0, 1.5, -.12, .01]], '#8c3a2a', 12), tube([[-.3, 1.05, .2, .02], [-.3, 0, .22, .025]], '#5a4329', 6)]
}
function oak() {
  const h = '#6a5138', o = [tube([[0, 0, 0, .55], [0, .4, 0, .34], [.05, 1.2, 0, .26], [0, 2, 0, .24], [0, 2.4, 0, .2]], h, 12)]
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, r = .9 + i % 3 * .3, y = 2 + i % 4 * .3
    o.push(tube([[0, y - .3, 0, .14], [Math.cos(a) * r * .5, y + .25, Math.sin(a) * r * .5, .09], [Math.cos(a) * r, y + .9, Math.sin(a) * r, .03]], h,
      7), ball(.3, .22, .3, Math.cos(a) * r, y + .95, Math.sin(a) * r, '#57793a', 8))
  }
  return o
}

// ---------- сборка одного памятника; метки — таблички с названием ----------
const STYLE = {
  'Абай': { pose: 'book', robe: 1, s: 2, h: 2.6 }, 'Жұбан Молдағалиев': { pose: 'book', robe: 1, s: 1.9, h: 1.8 },
    'Мұстақым Ықсанов': { pose: 'stand', s: 1.8, h: 2 }, 'А. С. Пушкин': { pose: 'chest', robe: 1, s: 1.9, h: 2.2 }, 'В. И. Ленин': { pose: 'point', robe: 1, s: 1.7, h: 2 }
}
const BUILD = {
  man(m, tag) {
    const q = STYLE[m.name] || { pose: 'stand', s: 1.9, h: 2.2 },
      f = figure('hoodie', q.pose),
      o = pedestal(1.45, 1.45, q.h, m.name === 'А. С. Пушкин' ? RED : GRANITE),
      P = [f.g]
    if (q.robe) P.push(robe(BRONZE)); if (q.pose === 'book') P.push(book(f.hand.r)); tag(m.name, q.h * .62, .735, 1.4, .24)
    return [...o, ...P.map(g => move(g, { s: q.s, y: q.h }))]
  },
  bust(m, tag) {
    const w = /Дина/.test(m.name), g = figure(w ? 'girl' : 'hoodie', 'stand', { cut: w ? 1.16 : 1.24 }).g
    move(g, { y: w ? -1.16 : -1.24 })
    move(g, { s: 1.75, y: 1.62 })
    tag(m.name, 1.12, .33, .62, .13)
    return [box(1.7, .12, 1.7, 0, .06, 0, GRANITE), box(.85, .2, .85, 0, .2, 0, DARK), box(.62, 1.24, .62, 0, .9, 0, DARK), box(.74, .12, .6, 0, 1.55, 0, DARK), g]
  },
  obelisk(m, tag) {
    const g = new THREE.CylinderGeometry(.36, .62, 5, 4)
    g.rotateY(Math.PI / 4)
    g.computeVertexNormals()
    const t = new THREE.ConeGeometry(.36, .5, 4)
    t.rotateY(Math.PI / 4)
    if (m.name) tag(m.name, .85, .82, 1.5, .24)
    return [box(3, .16, 3, 0, .08, 0, GRANITE), box(1.6, 1.1, 1.6, 0, .7, 0, RED), paint(g.translate(0, 3.75, 0).toNonIndexed(), WHITE), paint(t.translate(0, 6.5, 0), GOLD)]
  },
  stone(m, tag) {
    tag(m.name, 1.35, .29, 2.3, .24)
    return [box(4, .16, 2, 0, .08, 0, GRANITE), box(3.2, .3, 1, 0, .3, 0, DARK),
      slab([[-.28, .4], [-.28, 2.5], [.02, 2.75], [.28, 2.3], [.28, .4]], 2.8, DARK), cyl(.3, .3, .06, 0, 2.02, .29, GOLD, 5, 'z')]
  },
  rock(m, tag) {
    const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + Math.sin(x * 3.1 + z * 2.3) * .09 + Math.sin(y * 4.7 + x * 1.9) * .07
      p.setXYZ(i, x * k * 1.05, Math.max(-.6, y * k) * 1.05, z * k * .7)
    }
    g.computeVertexNormals()
    tag(m.name, 1, .76, 1.5, .16)
    return [box(3, .14, 2.3, 0, .07, 0, GRANITE), paint(g.translate(0, .74, 0), '#77706a')]
  },
  pair(m, tag) {
    const music = /ғазы/.test(m.name),
      a = figure('hoodie', music ? 'play' : 'stand'),
      b = figure('dress', music ? 'play' : 'stand'),
      h = music ? 2.1 : .5,
      s = music ? 2.05 : 1.15,
      A = [a.g, robe(BRONZE)],
      B = [b.g, robe(BRONZE, .98, .2)]
    if (music) { A.push(dombra(BRONZE)); B.push(dombra(BRONZE)) }
    tag(m.name, music ? 1.2 : .36, music ? .96 : .86, music ? 2.4 : 1.2, music ? .3 : .16)
    return [...(music ? pedestal(3.3, 1.9, h, RED) : [box(2.6, .5, 1.7, 0, .25, 0, GRANITE)]),
      ...A.map(g => move(g, { s, x: -.42 * s, y: h, a: .16 })), ...B.map(g => move(g, { s, x: .42 * s, y: h, a: -.16 }))]
  },
  duo(m, tag) {
    const o = pedestal(5, 3, 2.4, GRANITE), a = figure('hoodie', 'point'), b = figure('hoodie', 'book'); tag(m.name, 1.4, 1.52, 3.4, .42)
    o.push(slab([[-1.2, 2.3], [-1.2, 12.4], [-.9, 13], [-.5, 12.2], [-.3, 2.3]], 1.5, WHITE), cyl(.75, .75, .14, 0, 10.6, -.44, GOLD, 24, 'z'),
      box(3.6, 6.4, .5, 0, 5.4, -.95, WHITE))
    for (const [f, x, r] of [[a, -1.15, .12], [b, 1.15, -.12]]) for (const g of [f.g, robe(BRONZE),
      tube([[0, 1.74, 0, .12], [0, 1.8, 0, .125], [0, 1.93, -.02, .02]], BRONZE, 10)]) o.push(move(g, { s: 2.2, x, y: 2.4, z: .55, a: r }))
    return o
  },
  rider(m, tag) {
    const o = [box(6, .16, 8, 0, .08, 0, GRANITE), box(3.4, .4, 5.4, 0, .36, 0, RED), slab([[-2.3, .5], [-1.9, 6.3], [2.1, 6.6], [2.4, .5]], 2.6, RED)],
      f = figure('hoodie', 'ride', { high: 1.6 }),
      h = f.hand.r,
      P = [...horse(BRONZE), f.g, tube([[h.x, h.y - .1, h.z - .06, .02], [h.x, h.y + .3, h.z + .16, .03, .012], [h.x, h.y + .75, h.z + .3, .028, .01],
        [h.x, h.y + 1.15, h.z + .28, .006]], GOLD, 8)]
    const head = tube([[0, 2.36, -.05, .125], [0, 2.44, -.05, .14], [0, 2.56, -.07, .1], [0, 2.6, -.07, .02]], BRONZE, 12)
    P.push(head)
    tag(m.name, 2.6, 2.42, 2.2, .42)
    return [...o, ...P.map(g => move(g, { s: 1.75, y: 6.4 }))]
  },
  wall(m, tag) {
    tag(m.name, 2.45, .33, 10, .72)
    const o = [box(18, .16, 4, 0, .08, .8, GRANITE), box(15.6, 2.9, .6, 0, 1.6, 0, RED), box(15.9, .2, .8, 0, 3.12, 0, GRANITE)]
    for (let i = 0; i < 9; i++) o.push(ball(.32, .4, .16, -6.4 + i * 1.6, 1.35, .32, BRONZE, 12), box(1, .1, .1, -6.4 + i * 1.6, .85, .34, GOLD))
    return o
  },
  fish(m, tag) {
    tag(m.name, .72, .56, 1, .2)
    return [box(2.6, .14, 2.2, 0, .07, 0, GRANITE), box(1.1, 1.1, 1.1, 0, .65, 0, GRANITE), tube([[0, 1.1, 0, .3], [0, 1.5, 0, .14]], '#58799a', 12),
      tube([[0, 1.55, -.95, .02], [0, 1.62, -.8, .1, .12], [0, 1.95, -.4, .25, .27], [0, 2.3, .05, .27, .28], [0, 2.75, .35, .2, .2],
        [0, 3.1, .42, .1, .1], [0, 3.35, .4, .03]], '#8a9299', 12), slab([[-.95, 1.5], [-1.5, 1.95], [-1.2, 1.5], [-1.45, 1.05]], .07, '#747c83'), slab([[-.35, 2.2], [-.75, 2.65], [-.2, 2.45]], .06, '#747c83'), ...[-1, 1].map(s => slab([[0, 0], [-.5, -.18], [-.15, .15]], .05, '#747c83').rotateY(s * 1).translate(s * .22, 2.35, .15))]
  },
  emblem(m, tag) {
    tag(m.name, .75, .47, 1.7, .5)
    return [box(3.4, .14, 2, 0, .07, 0, GRANITE), box(2.4, 1.1, .9, 0, .62, 0, GRANITE), cyl(1.05, 1.05, .22, 0, 2.15, 0, GOLD, 32, 'z'),
      cyl(.92, .92, .28, 0, 2.15, 0, '#1f5f8c', 32, 'z'), tube([[-.7, 1.85, .16, .03], [-.35, 1.98, .16, .045], [0, 1.85, .16, .045],
        [.35, 1.98, .16, .045], [.7, 1.85, .16, .03]], WHITE, 7), cyl(.26, .26, .3, 0, 2.45, .02, GOLD, 20, 'z')]
  },
  clock() {
    const o = [cyl(.34, .3, .3, 0, .15, 0, DARK, 14), cyl(.12, .09, 3.3, 0, 1.9, 0, DARK, 12), cyl(.2, .2, .1, 0, 3.4, 0, GOLD, 14), cyl(.62, .62, .34, 0, 4, 0, DARK, 28, 'z')]
    for (const s of [-1, 1]) {
      o.push(cyl(.54, .54, .02, 0, 4, s * .175, '#f1eee4', 28, 'z'))
      for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6
        o.push(box(.035, .035, .02, Math.sin(a) * .46, 4 + Math.cos(a) * .46, s * .19, DARK))
      }
      for (const [a, l] of [[-1.05 * s, .27], [1.05 * s, .4]]) o.push(tube([[0, 4, s * .195, .02], [Math.sin(a) * l, 4 + Math.cos(a) * l, s * .195, .012]], DARK, 5))
    }
    return o
  },
  spring(m, tag) {
    tag(m.name, .36, 1.06, 1.1, .22)
    const o = [cyl(1.5, 1.4, .3, 0, .15, 0, GRANITE, 28), cyl(1.05, 1, .5, 0, .4, 0, DARK, 28)]
    for (let k = 0; k < 3; k++) {
      const p = []
      for (let i = 0; i <= 14; i++) {
        const t = i / 14, a = k * 2.094 + t * 3.4, r = .15 + Math.sin(t * Math.PI) * .55
        p.push([Math.cos(a) * r, .6 + t * 3.2, Math.sin(a) * r, .13 * (1 - t * .75)])
      }
      o.push(tube(p, '#b9bfc3', 8))
    }
    return o
  },
  dragon: (m, tag) => {
    tag(m.name, .16, 1.42, 1.2, .2)
    return [cyl(1.9, 1.85, .1, 0, .05, 0, GRANITE, 20), ...dragon()]
  }, gnome: () => gnome(), oak: () => oak(), ball: () => kolobok(), turtle: () => turtle(),
  bmp: (m, tag) => [box(3.6, .1, 7.2, 0, .05, 0, GRANITE), ...bmp().map(g => g.translate(0, .1, 0)),
    ...stand(m, tag, 2.2, 3.5)], gun: (m, tag) => [box(2.4, .1, 6, 0, .05, .3, GRANITE), ...gun().map(g => g.translate(0, .1, 0)), ...stand(m, tag, 1.5, 3)],
  katyusha: (m, tag) => [box(2.9, .1, 7, 0, .05, -.1, GRANITE), ...katyusha().map(g => g.translate(0, .1, 0)),
    ...stand(m, tag, 1.8, 3.4)], torpedo: (m, tag) => [box(2.9, .1, 7.2, 0, .05, -.3, GRANITE), ...torpedo().map(g => g.translate(0, .1, 0)), ...stand(m, tag, 1.8, 3.4)]
}
// Низкая табличка рядом с экспонатом.
function stand(m, tag, x, z) {
  tag(m.name, .72, z + .07, 1, .2, x)
  return [box(.06, .7, .06, x, .35, z, DARK), box(1.05, .32, .06, x, .72, z, DARK)]
}

export function createMonuments(map, lots) {
  const group = new THREE.Group(), signs = [], cells = new Map()
  const mat = surface({ vertexColors: true, grain: .22, scale: .9, side: THREE.DoubleSide },
    { color: 'vec3 q=diffuseColor.rgb; float metal=smoothstep(1.4,1.7,q.g/max(.004,q.b))*step(1.1,q.r/max(.004,q.g)); shineV=mix(.06,.55,metal); diffuseColor.rgb*=mix(1.,.72+.5*nA.g,metal);' })
  for (const m of map.monuments) {
    let parts
    if (m.kind === 'stele') parts = stele(m)
    else if (m.kind === 'names') parts = names(m, signs, lots)
    else {
      const tag = (text, y, off, w, h, x = 0) => {
        const [px, pz] = spin(m, x, 0)
        signs.push({ text, x: px, z: pz, a: m.a, y, w, h, off: off + .02, bg: ['#25211d', '#dfc48a'] })
      }
      parts = BUILD[m.kind](m, tag).map(g => { g.rotateY(m.a); return g.translate(m.x, 0, m.z) })
      const [w, d] = SIZE[m.kind]
      for (let u = -w / 2 - .8; u <= w / 2 + .8; u += .5) for (let v = -d / 2 - .8; v <= d / 2 + .8; v += .5) lots?.block(...spin(m, u, v))
    }
    const k = Math.round(m.x / 80) + ':' + Math.round(m.z / 80); let c = cells.get(k); if (!c) cells.set(k, c = []); c.push(...parts)
  }
  const meshes = [...cells.values()].map(p => {
    const g = mergeGeometries(p), q = new THREE.Mesh(g, mat)
    g.computeBoundingSphere()
    q.castShadow = q.receiveShadow = true
    group.add(q)
    return { q, c: g.boundingSphere.center, r: g.boundingSphere.radius }
  })
  return { group, signs, update(p) { for (const { q, c, r } of meshes) q.visible = Math.hypot(c.x - p.x, c.z - p.z) < 380 + r * 45 } }
}
// Стена с именами погибших: гранит по контуру из карты, тёмные плиты со строками. Сами строки условные: списка имён в карте нет.
function names(m, signs, lots) {
  const at = {}, quad = (hex, ...p) => { const [a, b, c, d] = p; (at[hex] ||= []).push(...a, ...b, ...c, ...a, ...c, ...d) }
  const sides = []
  for (const r of m.rings) {
    const n = r.length
    for (let i = 0; i < n; i++) {
      const a = r[i], b = r[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < .05) continue
      const dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, nx = dz, nz = -dx
      const strip = (hex, s, e, y, h, o) => {
        const p = (t, v) => [a[0] + dx * t + nx * o, v, a[1] + dz * t + nz * o]
        quad(hex, p(s, y), p(s, y + h), p(e, y + h), p(e, y))
      }
      strip(RED, 0, l, 0, m.h, 0); strip(DARK, 0, l, 0, .28, .02); strip(GRANITE, 0, l, m.h - .16, .16, .02)
      for (let t = -.6; t <= l + .6; t += .5) for (const o of [-.6, .1, .8]) lots?.block(a[0] + dx * t + nx * o, a[1] + dz * t + nz * o)
      if (l < 3) continue
      sides.push({ l, x: a[0] + dx * l / 2, z: a[1] + dz * l / 2, nx, nz })
      const k = Math.floor((l - .4) / 1.5), from = (l - k * 1.5) / 2
      for (let j = 0; j < k; j++) {
        const s = from + j * 1.5 + .09, e = s + 1.32; strip(DARK, s, e, .5, 1.42, .03)
        for (let q = 0; q < 26; q++) {
          const c = q % 2 * .62, y = .58 + (q >> 1) * .1, w = .2 + .1 * Math.abs(Math.sin(i * 7.1 + j * 3.7 + q * 2.3))
          strip(GOLD, s + .09 + c, s + .09 + c + w, y, .028, .04)
          strip(GOLD, s + .13 + c + w, s + .13 + c + Math.min(.5, w + .16), y, .028, .04)
        }
      }
    }
    const top = []
    for (const t of THREE.ShapeUtils.triangulateShape(r.map(p => new THREE.Vector2(p[0], p[1])), [])) for (const i of t) top.push(r[i][0], m.h, r[i][1])
    ;(at[GRANITE] ||= []).push(...top)
  }
  // Название — с обеих сторон самой длинной части.
  sides.sort((p, q) => q.l - p.l); const back = sides.find(p => p.nx * sides[0].nx + p.nz * sides[0].nz < -.7)
  for (const board of [sides[0], back]) if (board && m.name) signs.push({ text: m.name, x: board.x, z: board.z, a: Math.atan2(board.nx, board.nz),
    y: 2.17, w: Math.min(board.l - 1, m.name.length * .27), h: .34, off: .05, bg: ['#25211d', '#dfc48a'] })
  return Object.entries(at).map(([hex, pos]) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.computeVertexNormals()
    return paint(g, hex)
  })
}
// Стела у мемориала: два белых крыла по контуру из карты, верх срезан наискось.
function stele(m) {
  const c = m.rings.flat().reduce((a, p) => [a[0] + p[0], a[1] + p[1]], [0, 0]).map(v => v / m.rings.flat().length),
    far = Math.max(...m.rings.flat().map(p => Math.hypot(p[0] - c[0], p[1] - c[1])))
  return m.rings.map(r => {
    const top = p => m.h * (1 - .42 * Math.hypot(p[0] - c[0], p[1] - c[1]) / far), pos = [], n = r.length
    for (let i = 0; i < n; i++) {
      const a = r[i], b = r[(i + 1) % n], A = top(a), B = top(b)
      pos.push(a[0], 0, a[1], b[0], 0, b[1], b[0], B, b[1], a[0], 0, a[1], b[0], B, b[1], a[0], A, a[1])
    }
    for (const t of THREE.ShapeUtils.triangulateShape(r.map(p => new THREE.Vector2(p[0], p[1])), [])) for (const i of t) pos.push(r[i][0], top(r[i]), r[i][1])
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.computeVertexNormals()
    return paint(g, WHITE)
  })
}
