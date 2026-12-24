// Детские площадки и мусорные контейнеры: крашеные трубы, как в обычном уральском дворе.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { surface } from '../render/surface.js'
import { bushParts, tint } from './props.js'
import { scatter } from './yards.js'
import { PLAY } from './courts.js'

const RED = '#b23a2c', YEL = '#d9a62a', BLU = '#2d66a4', GRN = '#3a8350', STEEL = '#8a9094', WOOD = '#8a6440', SAND = '#b7a17a', CURB = '#96938c'
const UP = new THREE.Vector3(0, 1, 0), V = (x, y, z) => new THREE.Vector3(x, y, z)

function kit() {
  const parts = [], add = (g, c) => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); parts.push(tint(n, c)) }
  const K = {
    box(w, h, d, x, y, z, c, rx = 0, ry = 0) {
      const g = new THREE.BoxGeometry(w, h, d)
      if (rx) g.rotateX(rx)
      if (ry) g.rotateY(ry)
      g.translate(x, y, z)
      add(g, c)
    },
    tube(a, b, r, c, seg = 6) {
      const d = V(0, 0, 0).subVectors(b, a), g = new THREE.CylinderGeometry(r, r, d.length(), seg, 1, true)
      g.translate(0, d.length() / 2, 0)
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()))
      g.translate(a.x, a.y, a.z)
      add(g, c)
    },
    disc(r, h, x, y, z, c, seg = 18) { const g = new THREE.CylinderGeometry(r, r, h, seg); g.translate(x, y, z); add(g, c) },
    cone(r, h, x, y, z, c, seg = 14, turn = 0) { const g = new THREE.ConeGeometry(r, h, seg, 1); g.rotateY(turn); g.translate(x, y, z); add(g, c) },
    ground() {
      K.box(PLAY.w, .06, PLAY.d, 0, .02, 0, SAND)
      for (const s of [-1, 1]) { K.box(PLAY.w + .2, .14, .12, 0, .06, s * PLAY.d / 2, CURB); K.box(.12, .14, PLAY.d, s * PLAY.w / 2, .06, 0, CURB) }
    },
    swing(x, z, c) {
      for (const s of [-1, 1]) for (const q of [-1, 1]) K.tube(V(x + s * 1.7, 2.15, z), V(x + s * 1.7, 0, z + q * .85), .035, c)
      K.tube(V(x - 1.75, 2.15, z), V(x + 1.75, 2.15, z), .04, c)
      for (const s of [-1, 1]) {
        const o = s * .3
        for (const q of [-.22, .22]) K.tube(V(x + s * .78 + q, 2.13, z), V(x + s * .78 + q, .5, z + o), .011, STEEL, 3)
        K.box(.52, .05, .24, x + s * .78, .5, z + o, WOOD)
      }
    },
    slide(x, z, c, roof) {
      for (const s of [-1, 1]) for (const q of [-1, 1]) K.tube(V(x + s * .5, 0, z + q * .5), V(x + s * .5, 2.55, z + q * .5), .04, c)
      K.box(1.08, .06, 1.08, x, 1.4, z, WOOD); K.cone(1, .62, x, 2.84, z, roof, 4, Math.PI / 4)
      for (const s of [-1, 1]) {
        K.box(.04, .55, .96, x + s * .5, 1.75, z, YEL)
        K.box(.05, .2, 2.75, x + s * .31, .92, z + 1.7, c, Math.atan2(1.15, 2.4))
      }
      K.box(.58, .03, 2.72, x, .84, z + 1.7, '#b9bec1', Math.atan2(1.15, 2.4)); K.box(.58, .03, .55, x, .27, z + 3.15, '#b9bec1')
      for (const s of [-1, 1]) K.tube(V(x + s * .27, 0, z - 1.05), V(x + s * .27, 2.1, z - .45), .025, c)
      for (let i = 1; i < 6; i++) K.tube(V(x - .27, i * .25, z - 1.05 + i * .071), V(x + .27, i * .25, z - 1.05 + i * .071), .018, STEEL, 4)
    },
    sandbox(x, z) {
      for (const s of [-1, 1]) { K.box(2.4, .26, .1, x, .16, z + s * 1.2, YEL); K.box(.1, .26, 2.4, x + s * 1.2, .16, z, BLU) }
      K.box(2.3, .1, 2.3, x, .12, z, '#cdb687'); K.tube(V(x, 0, z), V(x, 2.05, z), .06, '#d8d4c8', 8); K.cone(1.45, .62, x, 2.3, z, RED, 16)
      for (let i = 0; i < 6; i++) { const a = i * 1.047 + .3; K.box(.2, .02, .2, x + Math.cos(a) * .8, 2.29, z + Math.sin(a) * .8, '#e8e4da', 0, -a) }
    },
    carousel(x, z) {
      K.disc(1.15, .07, x, .32, z, '#7d6a55'); K.tube(V(x, 0, z), V(x, .95, z), .06, STEEL, 8)
      for (let i = 0; i < 6; i++) {
        const a = i * 1.047, b = a + 1.047, c = [RED, YEL, BLU][i % 3]
        const p = (q, y, r = 1.05) => V(x + Math.cos(q) * r, y, z + Math.sin(q) * r)
        K.tube(p(a, .34), p(a, .92), .022, c, 5)
        K.tube(p(a, .92), p(b, .92), .022, c, 5)
        K.tube(V(x, .92, z), p(a, .92), .018, STEEL, 4)
      }
    },
    arc(x, z) {
      const p = (i, s) => { const a = i / 8 * Math.PI; return V(x - Math.cos(a) * 1.7, Math.sin(a) * 1.75, z + s * .42) }
      for (let i = 0; i < 8; i++) for (const s of [-1, 1]) K.tube(p(i, s), p(i + 1, s), .028, BLU, 5)
      for (let i = 1; i < 8; i++) K.tube(p(i, -1), p(i, 1), .02, i % 2 ? RED : YEL, 4)
    },
    bars(x, z) {
      const h = [2.35, 1.95, 1.5]; for (let i = 0; i < 4; i++) K.tube(V(x + i * 1.45, 0, z), V(x + i * 1.45, h[Math.max(0, i - 1)], z), .042, GRN)
      for (let i = 0; i < 3; i++) K.tube(V(x + i * 1.45, h[i] - .04, z), V(x + i * 1.45 + 1.45, h[i] - .04, z), .022, STEEL, 5)
    },
    seat(x, z, ry) {
      const c = Math.cos(ry), s = Math.sin(ry), at = (u, v) => [x + u * c + v * s, z - u * s + v * c]
      let [a, b] = at(0, 0)
      K.box(1.6, .05, .36, a, .45, b, WOOD, 0, ry);
      [a, b] = at(0, -.2)
      K.box(1.6, .28, .04, a, .75, b, GRN, 0, ry)
      for (const u of [-.62, .62]) { [a, b] = at(u, -.04); K.box(.05, .85, .3, a, .3, b, STEEL, 0, ry) }
    },
    done: () => mergeGeometries(parts)
  }
  return K
}

export function createCourts(courts) {
  const group = new THREE.Group(),
    all = [],
    add = s => { group.add(s.group); all.push(s) },
    mat = surface({ vertexColors: true, grain: .3, gloss: .12 })
  const T = (o, T, Q, S) => { T.set(o.x, 0, o.z); Q.setFromAxisAngle(UP, o.a); S.set(1, 1, 1) }
  const A = kit()
  A.ground()
  A.swing(-3.9, -.5, RED)
  A.slide(3.6, -2.2, BLU, RED)
  A.sandbox(.2, 2.3)
  A.seat(-4.4, 3.6, Math.PI)
  A.seat(0, -3.7, 0)
  const B = kit()
  B.ground()
  B.slide(-4.2, -2.2, GRN, YEL)
  B.bars(1.2, -2.4)
  B.carousel(.3, 1.4)
  B.arc(4.1, 2.2)
  B.seat(-1.4, -3.7, 0)
  B.seat(-2.4, 3.7, Math.PI)
  ;[A, B].forEach((k, v) => add(scatter(k.done(), mat, courts.plays.filter(p => p.v === v), { cell: 260, far: 330, shadow: 110, place: T })))
  // Площадка с тремя контейнерами и забором с трёх сторон.
  const C = kit(); C.box(4.6, .1, 2.2, 0, .04, 0, CURB); C.box(4.4, 1.35, .05, 0, .75, -.95, '#5f7466')
  for (const s of [-1, 1]) {
    C.box(.05, 1.35, 1.7, s * 2.2, .75, -.1, '#5f7466')
    for (const z of [-.95, .75]) C.tube(V(s * 2.2, 0, z), V(s * 2.2, 1.5, z), .035, STEEL)
  }
  ;
  ['#33553f', '#3a5f7e', '#33553f'].forEach((c, i) => {
    const x = (i - 1) * 1.36
    C.box(1.1, .82, .86, x, .62, .02, c)
    C.box(1.18, .07, .94, x, 1.04, .02, '#2b3a33')
    C.box(1.0, .02, .78, x, 1.075, .02, '#1c1f1d')
    for (const s of [-1, 1]) C.box(.06, .12, .7, x + s * .4, .15, .02, '#2a2c2d')
  })
  C.box(.42, .3, .36, .72, 1.18, .05, '#22262a', 0, .5); C.box(.36, .26, .3, -1.2, 1.15, -.05, '#c9c4b6', 0, -.3)
  add(scatter(C.done(), mat, courts.bins, { cell: 260, far: 300, shadow: 80, place: T }))
  // Кусты под окнами: у каждого дома свой оттенок.
  const B2 = bushParts(), greens = ['#74864a', '#61773f', '#87904f', '#6d7f52']
  add(scatter(B2.geo, B2.mat, courts.bushes.map(b => ({ ...b, color: greens[(b.tone + (b.h > .8 ? 1 : 0)) % 4] })), { cell: 130, far: 190, shadow: 45, place: (o, T, Q, S) => {
    T.set(o.x, 0, o.z)
    Q.setFromAxisAngle(UP, o.h * 6.28)
    S.set(o.s * 1.25, o.s * (.95 + o.h * .3), o.s * 1.25)
  } }))
  return { group, update: p => all.forEach(s => s.update(p)) }
}
