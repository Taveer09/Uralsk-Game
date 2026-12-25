// Узнаваемые места: купола, колокольни, минареты, колонны, вывески, вечный огонь.
// Места и контуры — с карты, цвета и форма — на глаз по фото с Викисклада.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { surface } from '../render/surface.js'
import { KIND } from './map.js'
import { faded } from './city.js'
import { glowPoints, tint } from './props.js'
import { createMalls } from './malls.js'

export function createLandmarks(map) {
  const parts = [], shiny = [], signs = [], fire = []
  const put = (g, hex, gold) => (gold ? shiny : parts).push(tint(g, hex))
  const cyl = (x, z, r0, r1, y0, y1, hex, seg = 16) => {
    const g = new THREE.CylinderGeometry(r1, r0, y1 - y0, seg)
    g.translate(x, (y0 + y1) / 2, z)
    put(g, hex)
  }
  const box = (w, h, d, x, y, z, a, hex) => { const g = new THREE.BoxGeometry(w, h, d); g.rotateY(-a); g.translate(x, y, z); put(g, hex) }
  const lathe = (x, y, z, r, pts, hex, gold = true) => {
    const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(Math.max(.01, p[0] * r), p[1] * r)), 20)
    g.translate(x, y, z)
    put(g, hex, gold)
  }
  const ONION = [[.86, 0], [1.02, .18], [1.1, .45], [1.04, .75], [.82, 1.05], [.5, 1.32], [.24, 1.56], [.09, 1.85], [.03, 2.15]]
  const HALF = [[1, 0], [1.02, .1], [.98, .3], [.86, .56], [.64, .82], [.34, 1], [.12, 1.1], [.05, 1.25]]
  const cross = (x, y, z, h, a) => {
    const w = h * .09
    box(w, h, w, x, y + h / 2, z, a, GOLD)
    box(h * .5, w, w, x, y + h * .68, z, a, GOLD)
    box(h * .28, w, w, x, y + h * .86, z, a, GOLD)
  }
  const at = (b, u, v) => { const c = Math.cos(b.a), s = Math.sin(b.a); return [b.cx + u * c - v * s, b.cz + u * s + v * c] }

  const GOLD = '#d8a23c', WHITE = '#efece4', DARK = '#1c2024'
  // Барабан с узкими окнами, луковица и крест.
  function dome(x, z, y, r, drum, hex, wall, trim = WHITE) {
    cyl(x, z, r, r, y, y + drum, wall, 16)
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4 + .39
      box(r * .26, drum * .6, .1, x + Math.cos(a) * r * .97, y + drum * .5, z + Math.sin(a) * r * .97, a + Math.PI / 2, DARK)
      const q = a + Math.PI / 8
      box(r * .12, drum * .9, .14, x + Math.cos(q) * r * .98, y + drum * .45, z + Math.sin(q) * r * .98, q + Math.PI / 2, trim)
    }
    cyl(x, z, r * 1.12, r * 1.12, y + drum - r * .12, y + drum, trim, 16)
    lathe(x, y + drum, z, r, ONION, hex, hex === GOLD); cross(x, y + drum + r * 2.05, z, r * .9 + .5, 0)
    map.round(x, z, r, y + drum + r * 1.2, y - .5, 'dome')
  }
  const cone = (x, z, r, y, h, hex, seg = 8, turn = 0) => {
    const g = new THREE.ConeGeometry(r, h, seg)
    g.rotateY(turn)
    g.translate(x, y + h / 2, z)
    put(g, hex)
  }
  // «Золотая церковь» — храм Христа Спасителя: оранжевые стены, белая отделка, шатёр и золотые луковицы.
  function golden(b) {
    const H = b.eave, R = Math.min(b.w, b.d), [cx, cz] = at(b, 0, 0), O = '#cf8240', a0 = b.a
    box(R * .78, H * .55, R * .78, cx, H * 1.27, cz, a0, O); box(R * .82, .5, R * .82, cx, H * 1.55, cz, a0, WHITE)
    for (let q = 0; q < 4; q++) {
      const a = a0 + q * Math.PI / 2, ox = Math.cos(a), oz = Math.sin(a)
      for (const k of [-.24, 0, .24]) {
        const g = new THREE.CylinderGeometry(R * .13, R * .13, .5, 16, 1, false, -Math.PI / 2, Math.PI)
        g.rotateX(Math.PI / 2)
        g.rotateY(Math.atan2(ox, oz))
        g.translate(cx + ox * R * .4 - oz * k * R, H * 1.55, cz + oz * R * .4 + ox * k * R)
        put(g, k ? WHITE : O)
      }
      for (const k of [-.36, -.13, .13, .36]) box(.5, H * .55, .5, cx + ox * R * .39 - oz * k * R, H * 1.27, cz + oz * R * .39 + ox * k * R, a, WHITE)
    }
    cyl(cx, cz, R * .25, R * .23, H * 1.55, H * 2.1, WHITE, 8)
    for (let i = 0; i < 8; i++) {
      const a = a0 + i * Math.PI / 4 + Math.PI / 8
      box(R * .09, H * .36, .16, cx + Math.cos(a) * R * .225, H * 1.84, cz + Math.sin(a) * R * .225, a + Math.PI / 2, DARK)
      cone(cx + Math.cos(a) * R * .2, cz + Math.sin(a) * R * .2, R * .1, H * 2.1, H * .28, WHITE, 4, -a)
    }
    cone(cx, cz, R * .24, H * 2.1, H * 1.25, '#c9ccc9', 8, Math.PI / 8); cyl(cx, cz, R * .055, R * .055, H * 3.05, H * 3.4, WHITE, 10)
    lathe(cx, H * 3.4, cz, R * .085, ONION, GOLD); cross(cx, H * 3.4 + R * .17, cz, 2.6, a0)
    map.round(cx, cz, R * .24, H * 2.4, H - .5, 'tent'); map.round(cx, cz, R * .1, H * 3.6, H * 2.4, 'tent'); map.hook(cx, H * 3.3, cz, 'tower')
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const [x, z] = at(b, u * R * .36, v * R * .36)
      box(R * .22, H * .3, R * .22, x, H * 1.15, z, a0, O)
      dome(x, z, H * 1.3, R * .085, H * .5, GOLD, WHITE)
      map.hook(x, H * 2.05, z, 'tower')
    }
    // крыльцо с зелёной дверью
    const f = front(b, 4)
    if (f) {
      const a = Math.atan2(-f.nx, f.nz)
      box(6.4, .5, 4, f.x + f.nx * 2, .25, f.z + f.nz * 2, a, '#a8a49a')
      box(5, 5.6, 1, f.x + f.nx * .5, 2.8, f.z + f.nz * .5, a, WHITE)
      box(2.4, 3.8, .3, f.x + f.nx * 1.02, 2.1, f.z + f.nz * 1.02, a, '#2f7d4a')
      cone(f.x + f.nx * .5, f.z + f.nz * .5, 3, 5.6, 1.9, WHITE, 4, f.a + Math.PI / 4)
    }
  }
  function church(b) {
    if (/Құтқарушы/.test(b.name)) return golden(b)
    const mint = /Михаила/.test(b.name),
      red = /Иоанно/.test(b.name),
      wall = mint ? '#c4e0d8' : red ? '#b5563c' : /Покрова/.test(b.name) ? '#bfa98a' : '#e8e6e0',
      roof = mint || red || /Спасо/.test(b.name) ? GOLD : /Покрова/.test(b.name) ? '#4f8a6c' : '#3f7ea6'
    const w = Math.min(b.w, 46), d = Math.min(b.d, 26), H = b.eave, R = Math.min(mint ? 2.6 : 4.6, d * .2)
    const [cx, cz] = at(b, w * .1, 0)
    dome(cx, cz, H + b.rise * .5, R, R * 1.5, roof, wall)
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const [x, z] = at(b, w * .1 + u * R * 1.9, v * Math.min(d * .34, R * 1.75))
      if (map.inRing(b.ring, x, z)) dome(x, z, H, R * .45, R * 1.1, roof, wall)
    }
    // колокольня: четверик с проёмами звона, шатёр, маковка
    const e = Math.cos(b.a) > 0 ? -1 : 1, tr = Math.max(2.6, d * .2), [tx, tz] = at(b, e * (w / 2 - tr), 0)
    box(tr * 2, H * .85, tr * 2, tx, H * 1.4, tz, b.a, wall)
    box(tr * 2.2, .45, tr * 2.2, tx, H * 1.0, tz, b.a, WHITE)
    box(tr * 2.2, .45, tr * 2.2, tx, H * 1.83, tz, b.a, WHITE)
    // проём звона: арка в белой раме, колокол и перила
    for (let q = 0; q < 4; q++) {
      const a = b.a + q * Math.PI / 2,
        ox = -Math.sin(a),
        oz = Math.cos(a),
        W = tr * .42,
        y0 = H * 1.2,
        y1 = H * 1.72 - W,
        X = tx + ox * tr,
        Z = tz + oz * tr
      const arch = (w, y, dep, hex) => {
        box(w * 2, y1 - y, dep, X, (y1 + y) / 2, Z, a, hex)
        const g = new THREE.CylinderGeometry(w, w, dep, 18, 1, false, -Math.PI / 2, Math.PI)
        g.rotateX(Math.PI / 2)
        g.rotateZ(Math.PI)
        g.rotateY(-a)
        g.translate(X, y1, Z)
        put(g, hex)
      }
      arch(W * 1.32, y0 - .15, .2, WHITE); arch(W, y0, .3, DARK)
      const g = new THREE.LatheGeometry([[.02, 1], [.3, .97], [.42, .7], [.5, .35], [.72, .06], [.78, 0], [.7, 0]].map(p => new THREE.Vector2(p[0] * W * .8, p[1] * W * 1.05)), 14)
      g.translate(X, y1 - W * .75, Z)
      put(g, '#8a6a34')
      box(W * 1.9, .1, .1, X + ox * .12, y1 + W * .32, Z + oz * .12, a, '#4a3a2a')
      for (const h of [.35, .7]) box(W * 2, .07, .07, X + ox * .2, y0 + h, Z + oz * .2, a, WHITE)
    }
    cone(tx, tz, tr * 1.5, H * 1.85, tr * 2.1, mint ? '#7e979c' : '#6d7a7c', 4, -b.a + Math.PI / 4)
    lathe(tx, H * 1.85 + tr * 2.05, tz, tr * .3, ONION, GOLD); cross(tx, H * 1.85 + tr * 2.6, tz, 2, b.a)
    map.round(tx, tz, tr, H * 1.85 + tr * .9, H - .5, 'bell')
    for (const [x, z, y] of [[cx, cz, H + R * 4], [tx, tz, H * 1.85 + tr * 2.6]]) map.hook(x, y, z, 'tower')
  }
  function mosque(b) {
    const w = Math.min(b.w, 44), d = Math.min(b.d, 44), H = b.eave, tatar = b.cz > 1500, big = b.cz < -1000
    if (tatar) {
      // Красная мечеть: белый минарет с зелёным шатром.
      const [x, z] = at(b, -w * .32, 0)
      box(4.2, H + 3, 4.2, x, (H + 3) / 2, z, b.a, faded('#7c2c30'))
      cyl(x, z, 1.9, 1.7, H + 3, H + 11, WHITE, 8)
      cyl(x, z, 2.2, 2.2, H + 8.6, H + 9.1, '#3f6a5c', 8)
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4
        box(.7, 1.5, .1, x + Math.cos(a) * 1.68, H + 7.2, z + Math.sin(a) * 1.68, a + Math.PI / 2, DARK)
      }
      cone(x, z, 2.2, H + 11, 6.5, '#2f6655')
      cyl(x, z, .06, .03, H + 17.4, H + 19, GOLD, 5)
      map.round(x, z, 1.9, H + 13, 0, 'minaret')
      map.hook(x, H + 14, z, 'tower')
      return
    }
    const R = Math.min(big ? 9.5 : 4.6, Math.min(w, d) * .32)
    cyl(b.cx, b.cz, R * 1.04, R * 1.04, H, H + R * .4, '#e6e4dc', 28)
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8
      box(R * .16, R * .26, .1, b.cx + Math.cos(a) * R * 1.04, H + R * .22, b.cz + Math.sin(a) * R * 1.04, a + Math.PI / 2, DARK)
    }
    lathe(b.cx, H + R * .4, b.cz, R, HALF, '#3d8f95', false); cyl(b.cx, b.cz, .1, .04, H + R * 1.55, H + R * 1.55 + 2.4, GOLD, 6)
    const moon = new THREE.TorusGeometry(.6, .12, 6, 16, 4.6)
    moon.rotateZ(-.7)
    moon.translate(b.cx, H + R * 1.55 + 2.8, b.cz)
    put(moon, GOLD, true)
    map.round(b.cx, b.cz, R * .9, H + R * .9, H - .5, 'dome')
    for (const [u, v] of big ? [[-1, -1], [1, -1], [1, 1], [-1, 1]] : [[-1, 0], [1, 0]]) {
      const [x, z] = at(b, u * (w / 2 + 1), v * (d / 2 + 1)), h = big ? 33 : 17
      // стволы с поясами бирюзовой мозаики, как на фото
      for (let k = 0; k < 8; k++) cyl(x, z, 1.25 - k * .05, 1.2 - k * .05, h * k / 8, h * (k + 1) / 8, k % 2 && k > 2 ? '#9fc0bd' : '#e8e6df', 12)
      cyl(x, z, 1.2, 1.75, h * .74, h * .76, '#d6d2c6', 12)
      cyl(x, z, 1.75, 1.75, h * .76, h * .76 + .9, '#e8e6df', 12)
      cyl(x, z, 1.05, 1.05, h, h + .5, '#d6d2c6', 12)
      cone(x, z, 1.05, h + .5, 4.2, '#3d8f95', 12)
      cyl(x, z, .05, .03, h + 4.6, h + 6, GOLD, 5)
      map.round(x, z, 1.15, h + 2.4, 0, 'minaret')
      map.hook(x, h + 2.5, z, 'tower')
    }
  }
  // Стена, смотрящая на ближайшую улицу.
  function front(b, min = 6) {
    let best
    for (let i = 0, n = b.ring.length; i < n; i += 2) {
      const ax = b.ring[i], az = b.ring[i + 1], bx = b.ring[(i + 2) % n], bz = b.ring[(i + 3) % n], L = Math.hypot(bx - ax, bz - az)
      if (L < min) continue
      const nx = (bz - az) / L,
        nz = -(bx - ax) / L,
        x = (ax + bx) / 2,
        z = (az + bz) / 2,
        road = map.nearestRoad(x + nx * 8, z + nz * 8, 70, r => r.c < 3)
      const score = L - (road ? road.d : 80) * .8
      if (!best || score > best.score) best = { score, x, z, nx, nz, L, a: Math.atan2(nx, nz) }
    }
    return best
  }
  function portico(b, columns = 6, width = 16, hex = WHITE, from = .5) {
    const f = front(b)
    if (!f) return null
    const w = Math.min(width, f.L * .8), H = b.eave, tx = f.nz, tz = -f.nx, ang = Math.atan2(tz, tx), depth = 3
    for (let i = 0; i < columns; i++) {
      const k = (i / (columns - 1) - .5) * (w - 1.2), x = f.x + tx * k + f.nx * depth, z = f.z + tz * k + f.nz * depth
      cyl(x, z, .52, .43, from, H - .6, hex, 14)
      cyl(x, z, .68, .68, H - .95, H - .5, hex, 10)
      cyl(x, z, .7, .7, from - .02, from + .35, hex, 10)
    }
    box(w + 1, .5, depth + 1.6, f.x + f.nx * (depth / 2 + .4), from - .25, f.z + f.nz * (depth / 2 + .4), ang, '#b4b0a8')
    box(w + .8, .9, depth + 1, f.x + f.nx * (depth / 2 + .2), H - .1, f.z + f.nz * (depth / 2 + .2), ang, hex)
    const tri = new THREE.Shape([new THREE.Vector2(-w / 2 - .6, 0), new THREE.Vector2(w / 2 + .6, 0), new THREE.Vector2(0, w * .17)]),
      g = new THREE.ExtrudeGeometry(tri, { depth: depth + 1, bevelEnabled: false })
    g.rotateY(f.a); g.translate(f.x - f.nx * .3, H + .35, f.z - f.nz * .3); put(g, hex)
    return { ...f, depth, H, w }
  }
  const sign = (f, text, y, h, color, off) => f && signs.push({ text, x: f.x, z: f.z, a: f.a, y, w: Math.min(26, f.L * .9), h, color, off })
  // Буквы стоят над краем крыши на раме, а не поверх окон.
  function crown(f, text, y, h, color) {
    if (!f) return
    const L = Math.min(26, f.L * .9, text.length * h * .56),
      a = Math.atan2(-f.nx, f.nz),
      n = Math.max(2, Math.round(L / 3.5)),
      at = (k, d) => [f.x + f.nz * k + f.nx * d, f.z - f.nx * k + f.nz * d]
    for (const q of [.32, .72]) { const [x, z] = at(0, -.32); box(L, .07, .07, x, y + .35 + h * q, z, a, '#6a6f73') }
    for (let i = 0; i <= n; i++) {
      const k = (i / n - .5) * (L - .3)
      let [x, z] = at(k, -.38)
      box(.08, h * .85 + .35, .08, x, y + (h * .85 + .35) / 2, z, a, '#5b6063')
    }
    sign(f, text, y + .35 + h / 2, h, color, -.2)
  }
  function flag(x, z, h) {
    cyl(x, z, .09, .06, 0, h, '#d8d8d4', 6)
    const g = new THREE.PlaneGeometry(3.4, 1.8, 6, 1), p = g.attributes.position
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 1.7) * .22)
    g.translate(x + 1.75, h - 1.1, z)
    put(g, '#1ca3c4')
    const b = g.clone()
    b.index.array.reverse()
    put(b, '#1ca3c4')
  }

  for (const b of map.buildings.slice()) { if (b.kind === KIND.church) church(b); else if (b.kind === KIND.mosque) mosque(b) }
  const by = n => map.places.find(p => p.name === n),
    near = (x, z) => map.buildings.filter(b => b.kind >= 0 && Math.hypot(b.cx - x, b.cz - z) < 6).sort((a, b) => b.w * b.d - a.w * a.d)[0]
  // Ряд одинаковых вертикалей вдоль стены: пилоны, пилястры, рёбра.
  const fins = (f, H, step, w, d, hex, y0 = 0, L = f.L) => {
    const tx = f.nz, tz = -f.nx, a = Math.atan2(tz, tx), n = Math.floor(L / step)
    for (let i = 0; i <= n; i++) {
      const k = (i / n - .5) * (L - w)
      box(w, H - y0, d, f.x + tx * k + f.nx * d / 2, (H + y0) / 2, f.z + tz * k + f.nz * d / 2, a, hex)
    }
  }
  const slab = (f, y, h, out, hex, L = f.L) => box(L, h, out, f.x + f.nx * out / 2, y, f.z + f.nz * out / 2, Math.atan2(-f.nx, f.nz), hex)
  const walls = (b, min) => {
    const o = []
    for (let i = 0, n = b.ring.length; i < n; i += 2) {
      const ax = b.ring[i], az = b.ring[i + 1], bx = b.ring[(i + 2) % n], bz = b.ring[(i + 3) % n], L = Math.hypot(bx - ax, bz - az)
      if (L >= min) o.push({ x: (ax + bx) / 2, z: (az + bz) / 2, nx: (bz - az) / L, nz: -(bx - ax) / L, L, a: Math.atan2((bz - az) / L, -(bx - ax) / L) })
    }
    return o
  }
  const station = by('Железнодорожный вокзал')?.building, theatre = by('Драмтеатр имени Островского')?.building
  if (station) {
    // Вокзал: длинный серый фасад с частыми рёбрами, белая плита крыши, красные буквы.
    const H = station.eave
    for (const f of walls(station, 14)) {
      fins(f, H, 3.1, .42, 1.1, '#cfcec9', 4.2)
      slab(f, H + .6, 1.7, 1.9, '#e9e8e4', f.L + 3)
      slab(f, 4, .5, 1.5, '#d9d8d3')
    }
    const f = front(station, 14); if (f) sign(f, 'ОРАЛ   ВОКЗАЛЫ', H + 2.4, 2.1, '#c4262e', 1.5)
  }
  if (theatre) {
    // Театр Островского: белый портик во всю ширину, фронтон.
    const f = portico(theatre, 8, 30); sign(f, 'ДРАМАТИЧЕСКИЙ ТЕАТР им. А.Н.ОСТРОВСКОГО', theatre.eave - .05, .8, '#3a4048', 4.05)
  }
  const oblast = by('Акимат области')?.building, town = by('Акимат города')?.building
  if (oblast) {
    const H = oblast.eave, f = portico(oblast, 4, 13, '#f3efe4', 3.7)
    if (f) {
      flag(f.x - f.nx * 3, f.z - f.nz * 3, H + 9)
      for (const k of [-9, 9]) box(1.6, 2.2, 1.6, f.x + f.nz * k - f.nx * .8, H + 1.3, f.z - f.nx * k - f.nz * .8, f.a, '#f3efe4')
    }
  }
  if (town) {
    const H = town.eave
    for (const f of walls(town, 10)) { fins(f, H, 3.4, .8, .45, '#e2d3b0', 3.6); slab(f, H + .2, 1.1, 1, '#e8dcc0', f.L + 1) }
    const f = front(town, 14)
    if (f) { slab(f, H + 1.6, 2, 1, '#e2d3b0', f.L * .3); flag(f.x - f.nx * 4, f.z - f.nz * 4, H + 9) }
  }
  // Казахский драмтеатр: белые пилоны, золотистый барабан, тёмный короб сцены.
  const kaz = near(-510, 122)
  if (kaz) {
    const H = Math.max(kaz.eave, 11)
    for (const f of walls(kaz, 12)) { fins(f, H + 1.6, 4.6, 1.5, 1.3, '#efeeea'); slab(f, H + 1.2, 1.2, 1.5, '#efeeea', f.L + 2.4) }
    const f = front(kaz, 16)
    if (f) {
      const x = f.x + f.nx * 1.5, z = f.z + f.nz * 1.5
      cyl(x, z, 9, 9, 0, H - 1, '#c39a58', 32)
      for (let i = 1; i < 9; i++) cyl(x, z, 9.18, 9.18, (H - 1) * i / 9, (H - 1) * i / 9 + .22, '#8d6a38', 32)
      map.round(x, z, 9, H - 1, 0, 'drum')
      sign(f, 'ҚАЗАҚ ДРАМА ТЕАТРЫ', H + .9, 1, '#4a3a22', 1.7)
    }
    box(kaz.w * .34, 9, kaz.d * .4, kaz.cx, H + 3.6, kaz.cz, kaz.a, '#4a5056')
  }
  // «Сити Центр» в старом центре: жёлтые стены и красные башни.
  const siti = near(-568, 154)
  if (siti) {
    const H = siti.eave
    for (const f of walls(siti, 22)) {
      const a = Math.atan2(-f.nx, f.nz)
      for (const k of f.L > 40 ? [-.32, .32] : [0]) box(5, H + 4.5, 3, f.x + f.nz * k * f.L + f.nx, (H + 4.5) / 2, f.z - f.nx * k * f.L + f.nz, a, '#b32d2c')
    }
    crown(front(siti, 20), 'СИТИ ЦЕНТР', H + .5, 2.4, '#b32d2c')
  }
  const alem = map.buildings.find(b => /^Alem Plaza/.test(b.name))
  if (alem) {
    const f = front(alem, 20), H = alem.eave
    if (f) {
      box(f.L * .24, H + 1.5, 1.2, f.x + f.nx * .4, (H + 1.5) / 2, f.z + f.nz * .4, Math.atan2(-f.nx, f.nz), '#2e4a62')
      box(9, 6.5, .4, f.x + f.nx * 1.2, H * .56, f.z + f.nz * 1.2, Math.atan2(-f.nx, f.nz), '#e8e8e4')
      sign(f, 'Alem Plaza', H * .56, 1.7, '#22262a', 1.46)
      slab(f, H + .4, 1, 1, '#b9b7ac')
    }
  }
  // Музей: зелёные луковки на угловых башенках.
  const museum = by('Историко-краеведческий музей')?.building
  if (museum) {
    const f = front(museum, 8), H = museum.eave
    if (f) for (const k of [-.5, -.17, .17, .5]) {
      const x = f.x + f.nz * k * f.L, z = f.z - f.nx * k * f.L
      cyl(x, z, .85, .85, 0, H + 3.4, '#e6dfce', 8)
      lathe(x, H + 3.4, z, .95, ONION, '#2f7a55', false)
    }
    sign(f, 'МУЗЕЙ', H - 1, .9, '#2f6a50', .25)
  }
  // Дом Ванюшина: красный кирпич и островерхие башенки по углам главного фасада.
  const van = map.buildings.find(b => /Ванюшин/.test(b.name))
  if (van) {
    const f = front(van, 8), H = van.eave
    if (f) for (const k of [-.5, -.18, .18, .5]) {
      const x = f.x + f.nz * k * f.L, z = f.z - f.nx * k * f.L, w = Math.abs(k) > .4 ? 2.6 : 1.9
      box(w, H + 2.4, w, x, (H + 2.4) / 2, z, Math.atan2(-f.nx, f.nz), faded('#8b3d2e'))
      box(w + .5, .35, w + .5, x, H + 2.5, z, Math.atan2(-f.nx, f.nz), faded('#cdb49a'))
      cone(x, z, w * .74, H + 2.6, w * 1.9, faded('#3f5f52'))
      cyl(x, z, .05, .03, H + 2.6 + w * 1.85, H + 3.6 + w * 1.9, GOLD, 5)
    }
  }
  for (const [n, t, c] of [['City Center', 'CITY CENTER', '#c4262e'], ['Ледовый дворец', 'МҰЗ АЙДЫНЫ · ЛЕДОВЫЙ ДВОРЕЦ', '#1d4f91'],
    ['Дворец культуры молодёжи', 'ДВОРЕЦ КУЛЬТУРЫ МОЛОДЁЖИ', '#7a2c2c']]) {
    const b = by(n)?.building
    if (b) crown(front(b, 12), t, b.eave + .5, 2.2, c)
  }
  const flame = by('Вечный огонь')
  if (flame) {
    cyl(flame.x, flame.z, 4, 4, 0, .35, '#7c4a42', 5)
    cyl(flame.x, flame.z, 1.5, 1.2, .35, .8, '#b08a4a', 5)
    fire.push(flame.x, 1.5, flame.z)
  }

  const malls = createMalls(map)
  parts.push(...malls.parts); shiny.push(...malls.glass); signs.push(...malls.signs)

  const group = new THREE.Group()
  // Позолота: отражение неба, окрашенное в золото.
  const m = new THREE.Mesh(mergeGeometries(parts), surface({ vertexColors: true, grain: .22, scale: .4 }, { uplit: true })),
    g = new THREE.Mesh(mergeGeometries(shiny), surface({ vertexColors: true, grain: .12, shine: 1.6 },
      { uplit: true, glow: '{ vec3 vd=normalize(vW-cameraPosition), r=reflect(vd,normalize(vWN)); vec3 env=mix(uHor*.35,skyColor(vec3(r.x,abs(r.y),r.z)),smoothstep(-.15,.1,r.y)); outgoingLight=outgoingLight*.55+env*diffuseColor.rgb*1.5; }' }))
  for (const o of [m, g]) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; group.add(o) }
  if (fire.length) group.add(glowPoints(fire, '#ff8a2c', 7, 600))
  return { group, signs, front }
}
