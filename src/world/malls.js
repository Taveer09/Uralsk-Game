// Два торговых центра на проспекте Абулхаир хана, где начинается игра: «Орал» и Asia Mall напротив.
// Контуры с карты, форма фасадов — на глаз по уличным снимкам. Вывески — обычный текст, без логотипов.
import * as THREE from 'three'
import { tint } from './props.js'

const UP = new THREE.Vector3(0, 1, 0)

export function createMalls(map) {
  const parts = [], glass = [], signs = []
  const solid = (g, hex) => parts.push(tint(g, hex)), pane = (g, hex) => glass.push(tint(g, hex))

  // Тело между нижним и верхним контуром: стены могут быть наклонными. Контур — точки [x, z].
  function loft(low, top, y0, y1) {
    const n = low.length, pos = []
    let s = 0
    for (let i = 0; i < n; i++) { const a = low[i], b = low[(i + 1) % n]; s += a[0] * b[1] - b[0] * a[1] }
    const order = [...Array(n).keys()]
    if (s < 0) order.reverse()
    const A = i => { const p = low[order[i % n]]; return [p[0], y0, p[1]] }, T = i => { const p = top[order[i % n]]; return [p[0], y1, p[1]] }
    for (let i = 0; i < n; i++) pos.push(...A(i), ...T(i + 1), ...A(i + 1), ...A(i), ...T(i), ...T(i + 1))
    for (let i = 1; i + 1 < n; i++) pos.push(...T(0), ...T(i + 1), ...T(i))
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals()
    return g
  }
  function bar(a, b, w, hex) {
    const p = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(p), l = d.length(), g = new THREE.BoxGeometry(w, l, w)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.clone().divideScalar(l)))
    g.translate(p.x + d.x / 2, p.y + d.y / 2, p.z + d.z / 2)
    solid(g, hex)
  }
  // Сетка рам по наклонной стене между точками a-b внизу и c-d вверху.
  function lattice(a, b, c, d, y0, y1, cols, rows, w, hex) {
    const at = (u, v) => [0, 1].map(k => (a[k] + (b[k] - a[k]) * u) * (1 - v) + (c[k] + (d[k] - c[k]) * u) * v), P = (u, v) => { const p = at(u, v); return [p[0], y0 + (y1 - y0) * v, p[1]] }
    for (let i = 0; i <= cols; i++) bar(P(i / cols, 0), P(i / cols, 1), w, hex)
    for (let i = 0; i <= rows; i++) bar(P(0, i / rows), P(1, i / rows), w, hex)
  }
  // Стена как система координат: u — вдоль стены в метрах, v — наружу.
  // flat: плоскость выносится вперёд до самой дальней точки контура между концами.
  function wall(b, x0, z0, x1, z1, flat) {
    const near = (x, z) => { let q = 0, m = 1e9; for (let i = 0; i < b.ring.length; i += 2) { const d = Math.hypot(b.ring[i] - x, b.ring[i + 1] - z); if (d < m) { m = d; q = i } } return [b.ring[q], b.ring[q + 1]] }
    const [ax, az] = near(x0, z0), [bx, bz] = near(x1, z1), L = Math.hypot(bx - ax, bz - az) || 1, tx = (bx - ax) / L, tz = (bz - az) / L
    const nx = tz, nz = -tx
    let lift = 0
    if (flat) for (let i = 0; i < b.ring.length; i += 2) { const x = b.ring[i] - ax, z = b.ring[i + 1] - az, u = x * tx + z * tz, v = x * nx + z * nz; if (u > 0 && u < L && v < 6) lift = Math.max(lift, v) }
    const p = (u, v) => [ax + tx * u + nx * (v + lift), az + tz * u + nz * (v + lift)]
    const rect = (u0, u1, v0, v1) => [p(u0, v0), p(u1, v0), p(u1, v1), p(u0, v1)]
    return {
      L, p, a: Math.atan2(nx, nz),
      slab: (u0, u1, y0, y1, out, hex, into = parts, back = -.3) => into.push(tint(loft(rect(u0, u1, back, out), rect(u0, u1, back, out), y0, y1), hex)),
      tower(u0, u1, y1, low, top, spread, cols, rows) {
        const A = rect(u0, u1, -2, low), T = rect(u0 - spread, u1 + spread, -2, top)
        pane(loft(A, T, 0, y1), GLASS)
        lattice(A[3], A[2], T[3], T[2], 0, y1, cols, rows, .11, FRAME)
        lattice(A[0], A[3], T[0], T[3], 0, y1, 3, rows, .11, FRAME)
        lattice(A[1], A[2], T[1], T[2], 0, y1, 3, rows, .11, FRAME)
        const [x, z] = p((u0 + u1) / 2, .5)
        map.round(x, z, (u1 - u0) / 2, y1, 0, 'mall')
      },
      sign(text, u, y, h, color, w = 30, off = .3, big = false) { const [x, z] = p(u, 0); signs.push({ text, x, z, a: Math.atan2(nx, nz), y, w, h, color, off, big }) }
    }
  }
  const GLASS = '#51615f', FRAME = '#7b878a', DARK = '#2f393d'
  const find = re => map.buildings.filter(b => b.kind >= 0 && re.test(b.name)).sort((a, b) => b.w * b.d - a.w * a.d)[0]

  const oral = find(/^Орал$/)
  if (oral) {
    const H = oral.eave
    // Средняя часть: светлая плитка, синие буквы, витрины внизу, три трубы поперёк фасада.
    const mid = wall(oral, 4050, -4829, 4009, -4806, true), L = mid.L
    mid.slab(-.5, L + .5, 0, H, .06, '#c4beb2', parts, -4)
    for (let y = 5.9; y < H - .3; y += 1.2) mid.slab(0, L, y - .02, y + .02, .075, '#9c968b')
    for (let u = 1.2; u < L; u += 1.8) mid.slab(u - .015, u + .015, 5, H - .1, .075, '#9c968b')
    mid.slab(0, L, 0, 4.4, .12, DARK, glass)
    for (let u = .4; u < L; u += 2.4) mid.slab(u - .06, u + .06, 0, 4.4, .2, FRAME)
    mid.slab(-1, L + 1, 4.4, 5, 1.7, '#5a5f62')
    mid.slab(L * .42, L * .62, 0, 5.2, 3.4, DARK, glass)
    mid.slab(L * .42 - .3, L * .62 + .3, 5.2, 5.8, 3.8, '#e4e1da')
    mid.slab(-.5, L + .5, H - .1, H + .9, .35, '#aca69b')
    mid.slab(L * .1, L * .1 + 1.3, 6, 11, .1, '#51615f', glass); mid.slab(L * .9 - 1.3, L * .9, 6, 11, .1, '#51615f', glass)
    for (let i = 0; i < 3; i++) { const a = mid.p(0, 1), b = mid.p(L, 1); bar([a[0], H * .72 - i * .75, a[1]], [b[0], H * .66 - i * .55, b[1]], .16, '#e9e8e3') }
    mid.sign('ОРАЛ', L * .5, H - 2, 4.6, '#2f4c97', 12, .32, true)
    mid.sign('САУДА ОЙЫН-САУЫҚ', L * .8, H - 1.6, 1.6, '#2f4c97', 12); mid.sign('КЕШЕНІ', L * .8, H - 2.7, 1.25, '#2f4c97', 9)
    mid.sign('ТОРГОВО-РАЗВЛЕКАТЕЛЬНЫЙ', L * .2, H - 1.6, 1.6, '#2f4c97', 15); mid.sign('КОМПЛЕКС', L * .2, H - 2.7, 1.25, '#2f4c97', 9)
    mid.sign('YESSEN', L * .74, 7, 1.7, '#24282b', 7); mid.sign('MyKids', L * .16, 7.1, 1.9, '#c2263b', 7)
    // Наклонные стеклянные башни по краям средней части.
    mid.tower(-10, -.8, H + 1.7, 3, 6, .7, 7, 10)
    mid.tower(L - 7, L + 2, H + 1.7, 3, 6, .7, 7, 10)
    // Полукруглый стеклянный угол.
    const C = [4000, -4824], from = 1.05, to = 4.08, N = 16,
      arc = r => [C, ...Array.from({ length: N + 1 }, (_, i) => { const a = from + (to - from) * i / N; return [C[0] + Math.cos(a) * r, C[1] + Math.sin(a) * r] })],
      low = arc(13.4), top = arc(15.2), y1 = H + 1.2
    pane(loft(low, top, 0, y1), GLASS)
    for (let i = 1; i <= N; i++) lattice(low[i], low[i + 1], top[i], top[i + 1], 0, y1, 1, 10, .11, FRAME)
    map.round(C[0], C[1], 14, y1, 0, 'mall')
    // Правая часть: тёмный красно-серый гранит, магазины и кофейня.
    for (const q of [[4091, -4850, 4075, -4840], [4072, -4843, 4058, -4834]]) {
      const w = wall(oral, ...q)
      w.slab(0, w.L, 4.6, H + .6, .22, '#83706c'); w.slab(0, w.L, 0, 4.2, .15, DARK, glass); w.slab(-.2, w.L + .2, 4.2, 4.7, 1.3, '#5a5f62')
      for (let u = .3; u < w.L; u += 2.6) w.slab(u - .06, u + .06, 0, 4.2, .22, FRAME)
      if (q[0] === 4072) { w.sign('KNOPLEX', w.L * .45, H - 4, 1.9, '#d8433f', 9); w.sign('RBC coffee', w.L * .5, 5.7, 1.6, '#f2f0ea', 8) }
    }
    // Боковые и задние стены: светлый карниз.
    edges(oral, 15, (w, nx, nz) => { if (nx * .47 + nz * .88 < .7) { w.slab(0, w.L, H - .1, H + .7, .25, '#aca69b'); w.slab(0, w.L, 0, .9, .12, '#7c7872') } })
  }

  const asia = find(/^Asia Mall$/)
  if (asia) {
    const H = asia.eave, WHITE = '#e9ebe8', GREEN = '#7db56e'
    edges(asia, 3, (w, nx, nz) => {
      const street = nx * -.45 + nz * -.89, L = w.L
      if (street > .8) {
        if (L > 16) { w.slab(-.1, L + .1, H - 2.6, H + 2.2, .4, WHITE, parts, -3); w.sign('ASIA MALL', L / 2, H - .2, 3.7, '#3c9a3d', 13, .5, true) }
        else if (L > 8) w.slab(0, L, H - 1.2, H + 1, .35, WHITE, parts, -2)
        else { w.slab(0, L, 4.6, H + .4, .3, GREEN); w.slab(0, L, H + .4, H + 1, .35, WHITE) }
        w.slab(0, L, 4.2, 4.7, 1.5, '#3f4a4d')
      } else if (L < 6) { w.slab(0, L, 4.6, H + .3, .25, GREEN); w.slab(0, L, 0, 4.6, .2, '#37413f') }
      else { w.slab(0, L, H - 1.2, H + 1, .35, WHITE); for (let u = 8; u < L - 5; u += 16) w.slab(u, u + 4.5, 0, H, .25, u % 32 > 16 ? GREEN : '#d5d9d6') }
    })
  }
  function edges(b, min, f) {
    const r = b.ring, n = r.length
    for (let i = 0; i < n; i += 2) {
      const x0 = r[i], z0 = r[i + 1], x1 = r[(i + 2) % n], z1 = r[(i + 3) % n], L = Math.hypot(x1 - x0, z1 - z0)
      if (L >= min) f(wall(b, x0, z0, x1, z1), (z1 - z0) / L, -(x1 - x0) / L)
    }
  }
  return { parts, glass, signs }
}
