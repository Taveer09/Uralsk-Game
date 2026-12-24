// Дворы многоэтажек: деревья вдоль домов, детские площадки и мусорные контейнеры.
// Модуль без Three.js: раскладку проверяют тесты. Мест этих нет в OSM, они расставлены правдоподобно, а не по съёмке.
const hash = n => { const s = Math.sin(n * 91.345) * 47453.5453; return s - Math.floor(s) }
// Тот же счёт, что у фасадов в city.js: по нему видно, где на первом этаже витрины.
const facade = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s) }
export const PLAY = { w: 13, d: 9 }

// Бетонные плиты остановок и крылец: на них не растёт трава. Возвращает проверку точки.
export function slabs(stops, doors) {
  const G = 6,
    grid = new Map(),
    add = (o, w, d, oz) => {
      const s = Math.sin(o.a),
        c = Math.cos(o.a),
        r = { x: o.x + oz * s, z: o.z + oz * c, s, c, w: w / 2 + .12, d: d / 2 + .12 },
        k = Math.floor(r.x / G) + ':' + Math.floor(r.z / G);
      (grid.get(k) || grid.set(k, []).get(k)).push(r)
    }
  for (const o of stops) add(o, 4, 2, -.05)
  for (const o of doors) add(o, 2.2, 1.5, .75)
  return (x, z) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const r of grid.get((Math.floor(x / G) + i) + ':' + (Math.floor(z / G) + j)) || []) {
      const dx = x - r.x, dz = z - r.z
      if (Math.abs(dx * r.c - dz * r.s) < r.w && Math.abs(dx * r.s + dz * r.c) < r.d) return true
    }
    return false
  }
}

export function layCourts(map, lots, doors = []) {
  const plays = [], bins = [], trees = [], solid = [], grid = new Map(), G = 5, key = (x, z) => Math.floor(x / G) + ':' + Math.floor(z / G)
  const put = t => { const k = key(t.x, t.z); (grid.get(k) || grid.set(k, []).get(k)).push(t) }
  const crowded = (x, z, r) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const t of grid.get(key(x + i * G, z + j * G)) || []) if (Math.hypot(t.x - x, t.z - z) < r) return true
    return false
  }
  for (const t of map.trees) put(t)
  const byDoor = new Map(); for (const d of doors) { const k = key(d.x, d.z); (byDoor.get(k) || byDoor.set(k, []).get(k)).push(d) }
  const atDoor = (x, z) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const d of byDoor.get(key(x + i * G, z + j * G)) || []) if (Math.abs((x - d.x) * Math.cos(d.a) - (z - d.z) * Math.sin(d.a)) < 2.6) return true
    return false
  }
  const free = (x, z) => lots.open(x, z) && !map.paved(x, z) && !map.isWater(x, z)
  // Прямоугольник со сторонами вдоль дома: a — куда смотрит перед.
  const rect = (x, z, a, w, d) => {
    const c = Math.cos(a), s = Math.sin(a)
    for (let u = -w / 2; u <= w / 2 + .01; u += w / Math.ceil(w / 1.5)) for (let v = -d / 2; v <= d / 2 + .01; v += d / Math.ceil(d / 1.5)) if (!free(x + u * c + v * s, z - u * s + v * c)) return false
    return true
  }
  const wall = (x, z, a, x0, z0, x1, z1, h) => {
    const c = Math.cos(a), s = Math.sin(a)
    solid.push({ x0: x + x0 * c + z0 * s, z0: z - x0 * s + z0 * c, x1: x + x1 * c + z1 * s, z1: z - x1 * s + z1 * c, h })
  }

  const flats = map.buildings.filter(b => b.kind === 1 && b.base < 1 && b.floors > 2)
  const sides = b => {
    const o = []
    for (let i = 0, n = b.ring.length, j = n - 2; i < n; j = i, i += 2) {
      const ax = b.ring[j], az = b.ring[j + 1], dx = b.ring[i] - ax, dz = b.ring[i + 1] - az, l = Math.hypot(dx, dz)
      if (l > 9) o.push({ ax, az, ux: dx / l, uz: dz / l, nx: dz / l, nz: -dx / l, l })
    }
    return o
  }
  for (const b of flats) {
    // Площадка — с той стороны дома, где нет большой улицы.
    let done = false
    for (const e of sides(b).filter(e => e.l > 20)) {
      for (const o of [17, 21, 26, 13]) for (const t of [.5, .3, .7]) {
        if (done) break
        const x = e.ax + e.ux * e.l * t + e.nx * o, z = e.az + e.uz * e.l * t + e.nz * o, a = Math.atan2(-e.nx, -e.nz)
        if (plays.some(p => Math.hypot(p.x - x, p.z - z) < 60) || !rect(x, z, a, PLAY.w + 1.5, PLAY.d + 1.5)) continue
        const big = map.nearestRoad(x, z, 26, r => r.c <= 2); if (big && big.d - big.road.w / 2 < 14) continue
        const k = hash(b.id * 3.7 + 1); done = true
        plays.push({ x, z, a, v: k < .5 ? 0 : 1, id: b.id })
        if (k < .5) {
          wall(x, z, a, 3.6, -2.9, 3.6, -1.5, 1.6)
          wall(x, z, a, -5.6, -1.2, -5.6, .2, 2.1)
          wall(x, z, a, -2.2, -1.2, -2.2, .2, 2.1)
        } else {
          wall(x, z, a, -4.2, -2.9, -4.2, -1.5, 1.6)
          wall(x, z, a, 1.2, -2.4, 5.6, -2.4, 2)
        }
      }
      if (done) break
    }
    // Контейнеры — у дворового проезда, не под самыми окнами.
    const n = map.nearestRoad(b.cx, b.cz, 60, r => r.c >= 3)
    if (n) for (const f of [0, 14, -14, 28, -28]) {
      const s = n.s + f; if (s < 3 || s > n.road.length - 3) continue
      const q = map.pointOn(n.road, s, {}),
        side = hash(b.id * 1.9) < .5 ? -1 : 1,
        o = n.road.w / 2 + 1.9,
        x = q.x - q.dz * o * side,
        z = q.z + q.dx * o * side,
        a = Math.atan2(q.dz * side, -q.dx * side)
      if (bins.some(p => Math.hypot(p.x - x, p.z - z) < 110) || !rect(x, z, a, 4.4, 1.6) || map.collide(x, z, .2, 2, 6, .05)) continue
      bins.push({ x, z, a }); wall(x, z, a, -2.1, -.85, 2.1, -.85, 1.4); wall(x, z, a, -1.5, .1, 1.5, .1, 1.1); break
    }
  }
  const nearPlay = (x, z) => plays.some(p => {
    const dx = x - p.x, dz = z - p.z
    if (Math.abs(dx) > 14 || Math.abs(dz) > 14) return false
    const c = Math.cos(p.a), s = Math.sin(p.a)
    return Math.abs(dx * c - dz * s) < PLAY.w / 2 + 1.3 && Math.abs(dx * s + dz * c) < PLAY.d / 2 + 1.3
  })
  const tree = (x, z, s, gap) => {
    if (!free(x, z) || !free(x + 1.1, z) || !free(x - 1.1, z) || !free(x, z + 1.1) || !free(x, z - 1.1) || crowded(x, z, gap) || atDoor(x, z) || nearPlay(x, z) || bins.some(b => Math.hypot(b.x - x, b.z - z) < 4)) return
    const r = map.nearestRoad(x, z, 8)
    if (r && r.d < r.road.w / 2 + .7 || map.collide(x, z, .2, 2, 1.4, .05)) return
    const t = { x, z, s, yard: true }
    trees.push(t)
    put(t)
  }
  // Деревья под окнами и вокруг площадок.
  for (const b of flats) for (const e of sides(b)) for (let s = 3, i = 0; s < e.l - 2; s += 7.5, i++) {
    const h = hash(b.id * 5.3 + e.l + i * 1.7), g = hash(b.id * 2.9 + e.l * 3 + i * 4.1); if (h < .42) continue
    const o = 4.4 + g * 1.8, m = s + (h - .7) * 5; tree(e.ax + e.ux * m + e.nx * o, e.az + e.uz * m + e.nz * o, .42 + g * .5, 4.6)
  }
  for (const p of plays) for (let i = 0; i < 9; i++) {
    const h = hash(p.id * 7.1 + i), a = i / 9 * 6.283 + h, r = 9.4 + h * 4
    tree(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, .55 + hash(p.id + i * 2.3) * .4, 4.6)
  }
  // Глубина двора: рощицы между домами и ряды вдоль дворовых проездов, с просветами.
  const seen = new Set(), STEP = 9.5
  for (const b of flats) { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9
    for (let i = 0; i < b.ring.length; i += 2) {
      x0 = Math.min(x0, b.ring[i])
      x1 = Math.max(x1, b.ring[i])
      z0 = Math.min(z0, b.ring[i + 1])
      z1 = Math.max(z1, b.ring[i + 1])
    }
    for (let i = Math.floor((x0 - 34) / STEP); i <= (x1 + 34) / STEP; i++) for (let j = Math.floor((z0 - 34) / STEP); j <= (z1 + 34) / STEP; j++) {
      const k = i * 4096 + j; if (seen.has(k)) continue; seen.add(k)
      const h = hash(i * 12.7 + j * 31.3),
        g = hash(i * 7.9 - j * 17.1),
        grove = .5 + .5 * Math.sin(i * .83 + Math.sin(j * .61) * 1.7) * Math.cos(j * .74 + Math.sin(i * .47))
      if (h > .12 + grove * .62) continue
      tree((i + .15 + g * .7) * STEP, (j + .15 + hash(g * 91 + h) * .7) * STEP, .5 + hash(h * 57 + g) * .55, 5)
    } }
  for (const p of plays) for (let u = -PLAY.w / 2 - .4; u <= PLAY.w / 2 + .4; u += 1) for (let v = -PLAY.d / 2 - .4; v <= PLAY.d / 2 + .4; v += 1) lots.block(p.x + u * Math.cos(p.a) + v * Math.sin(p.a), p.z - u * Math.sin(p.a) + v * Math.cos(p.a))

  // Палисадники: кусты под окнами, у части домов низкий заборчик. Перед витринами, дверями и проездами их нет.
  const bushes = [], beds = []
  for (const b of map.buildings) {
    if (b.base > 1 || !(b.kind === 1 && b.floors > 1 || b.kind === 2 && b.floors > 1)) continue
    const seed = b.plain ? .12 : facade(b.id + 1),
      shop = b.kind === 2 ? seed >= .35 : seed >= .62,
      neat = b.kind === 1 && hash(b.id * 1.3 + 4) > .5,
      tone = Math.floor(hash(b.id * 6.1) * 4)
    for (const e of sides(b)) {
      if (shop && e.l >= 12 || hash(b.id * 8.3 + e.l) < .16) continue
      let from = -1
      const at = (s, o) => [e.ax + e.ux * s + e.nx * o, e.az + e.uz * s + e.nz * o]
      for (let s = 1.3; ; s += 1.45) {
        const [x, z] = at(s, 2.9), end = s > e.l - 1.2
        let ok = !end && free(x, z) && !atDoor(...at(s, .4))
        if (ok) { const r = map.nearestRoad(...at(s, 1.6), 7); ok = !r || r.d > r.road.w / 2 + 1.2 }
        if (ok) ok = !map.collide(...at(s, 1.9), .2, 1.5, .7, .05)
        if (ok) {
          if (from < 0) from = s
          const g = hash(b.id * 3.1 + s * 5.7 + e.l), k = hash(b.id + s * 1.9)
          if (g > .3) { const [px, pz] = at(s + (k - .5) * .8, 1.05 + k * .75); bushes.push({ x: px, z: pz, s: .62 + g * .62, h: k, tone }) }
          continue
        }
        const to = s - 1.45
        if (neat && from >= 0 && to - from > 4) {
          const A = at(from - .8, .12), B = at(from - .8, 2.35), C = at(to + .8, 2.35), D = at(to + .8, .12)
          for (const [p, q] of [[A, B], [B, C], [C, D]]) beds.push({ x0: p[0], z0: p[1], x1: q[0], z1: q[1], h: .62, type: 1,
            color: ['#dfe2dc', '#6f97ad', '#7f9a6b', '#c9b98a'][tone] })
        }
        from = -1; if (end) break
      }
    }
  }
  solid.push(...beds.map(f => ({ ...f })))
  return { plays, bins, trees, solid, bushes, beds }
}
