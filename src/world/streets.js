// Остановки, светофоры и скамейки: где стоят и как переключаются. Без Three.js.
const hash = n => { const s = Math.sin(n * 61.77) * 39187.33; return s - Math.floor(s) }
export const CYCLE = 26 // секунд: 11 зелёный, 2 жёлтый, потом поперечная улица

// Цвет для фазы 0 или 1: 0 красный, 1 жёлтый, 2 зелёный.
export const lightOf = (t, phase, shift = 0) => {
  const k = ((t + shift + phase * CYCLE / 2) % CYCLE + CYCLE) % CYCLE
  return k < CYCLE / 2 - 2.6 ? 2 : k < CYCLE / 2 - .6 ? 1 : 0
}

export function layStreets(map) {
  const raw = map.raw, stops = [], signals = [], benches = [], q = {}
  const blocked = (x, z, r = 1.2) => map.isWater(x, z) || map.collide(x, z, .2, 2, r, .05) !== null
  const onRoad = (x, z, pad = .4) => { const n = map.nearestRoad(x, z, 14, k => k.c <= 3); return !!n && n.d < n.road.w / 2 + pad }

  ;(raw.stops || []).forEach(([name, X, Z], i) => {
    const x = X / 10, z = Z / 10, n = map.nearestRoad(x, z, 30, r => r.c <= 2 && !r.bridge); if (!n) return
    // Сторона улицы — с какой стороны от оси стоит точка на карте.
    let side = (x - n.x) * -n.dz + (z - n.z) * n.dx < 0 ? -1 : 1; if (n.d < 1.5) side = i % 2 ? 1 : -1
    const o = n.road.w / 2 + 3.4
    // Сдвигаемся вдоль улицы, чтобы навес не стоял в дереве; если места без деревьев нет, ставим как есть.
    const near = map.trees.filter(t => Math.abs(t.x - x) < 45 && Math.abs(t.z - z) < 45),
      tries = [0, 5, -5, 10, -10].map(t => [side, t]).concat([[-side, 0], [-side, 6], [-side, -6]])
    let any = null, put = null
    for (const [s, t] of tries) {
      const px = n.x + n.dx * t - n.dz * o * s, pz = n.z + n.dz * t + n.dx * o * s
      if (blocked(px, pz, 1.6) || onRoad(px, pz, 1.2) || stops.some(k => Math.hypot(k.x - px, k.z - pz) < 14)) continue
      const spot = { name, x: px, z: pz, a: Math.atan2(n.dz * s, -n.dx * s) }; any ??= spot
      if (!near.some(k => Math.hypot(k.x - px, k.z - pz) < 3)) { put = spot; break }
    }
    if (put || any) stops.push(put || any)
  })

  // Светофоры одного перекрёстка на карте стоят несколькими точками: собираем их вместе.
  const groups = []
  for (let i = 0; i < (raw.signals || []).length; i += 2) {
    const x = raw.signals[i] / 10, z = raw.signals[i + 1] / 10, g = groups.find(g => Math.hypot(g.x - x, g.z - z) < 42)
    if (g) { g.x = (g.x * g.n + x) / (g.n + 1); g.z = (g.z * g.n + z) / (g.n + 1); g.n++ } else groups.push({ x, z, n: 1 })
  }
  for (const g of groups) {
    // Центр — ближайший общий конец двух улиц, если он есть.
    let best = 40, cx = g.x, cz = g.z
    for (const r of map.roads) {
      if (r.c > 2) continue
      for (const e of [0, r.n - 1]) {
        const x = r.p[e * 2], z = r.p[e * 2 + 1], d = Math.hypot(x - g.x, z - g.z)
        if (d < best && map.joins(r, e ? 1 : 0).filter(j => j.road !== r && j.road.c <= 2).length) { best = d; cx = x; cz = z }
      }
    }
    const arms = [], R = 15
    for (const r of map.roads) {
      if (r.c > 2) continue
      for (let k = 0; k + 1 < r.n; k++) {
        const ax = r.p[k * 2] - cx,
          az = r.p[k * 2 + 1] - cz,
          bx = r.p[k * 2 + 2] - cx,
          bz = r.p[k * 2 + 3] - cz,
          da = Math.hypot(ax, az),
          db = Math.hypot(bx, bz)
        if ((da < R) === (db < R)) continue
        const l = Math.hypot(bx - ax, bz - az),
          ux = (bx - ax) / l,
          uz = (bz - az) / l,
          m = ax * ux + az * uz,
          h = Math.sqrt(Math.max(0, m * m - da * da + R * R)),
          t = da < R ? -m + h : -m - h,
          x = ax + ux * t,
          z = az + uz * t
        const s = x * ux + z * uz > 0 ? -1 : 1, dx = ux * s, dz = uz * s
        if (!arms.some(a => a.dx * dx + a.dz * dz > .8 && Math.hypot(a.x - x - cx, a.z - z - cz) < 7)) arms.push({ x: x + cx, z: z + cz, dx, dz, w: r.w })
      }
    }
    if (arms.length < 3) continue
    const main = arms.reduce((a, b) => b.w > a.w ? b : a), J = { x: cx, z: cz, ax: main.dx, az: main.dz, shift: hash(cx + cz) * CYCLE, R, arms }
    for (const a of arms) {
      a.phase = Math.abs(a.dx * J.ax + a.dz * J.az) > .7 ? 0 : 1
      a.pole = false // место на обочине: если там идёт другая дорога, отступаем дальше
      // справа места нет — ставим слева, на разделительной полосе или углу
      for (const [more, along, left] of [[1, 0], [2, 0], [1, 3], [3, 0], [1, 6], [2, 6], [4.5, 0], [1, 10], [3, 10], [6, 0], [1, 14], [2, 14],
        [1, 0, 1], [2, 0, 1], [1, 3, 1], [1, 6, 1], [2, 6, 1], [3.5, 3, 1], [1, 10, 1], [2.5, 10, 1], [1, 14, 1]]) {
        const o = (a.w / 2 + more) * (left ? -1 : 1)
        a.px = a.x - a.dz * o + a.dx * along
        a.pz = a.z + a.dx * o + a.dz * along
        if (!map.onRoad(a.px, a.pz, .3) && !map.collide(a.px, a.pz, .2, 2, .4, .05)) { a.pole = true; break }
      }
    }
    signals.push(J)
  }

  for (const r of map.roads) {
    if (r.c > 1 || r.bridge || r.length < 60) continue
    for (let s = 20 + hash(r.id) * 30; s < r.length - 16; s += 46 + hash(r.id + s) * 40) {
      map.pointOn(r, s, q); const side = hash(s * 3.1 + r.id) < .5 ? -1 : 1, o = r.w / 2 + 3.7, x = q.x - q.dz * o * side, z = q.z + q.dx * o * side
      // На трассе за городом скамейкам делать нечего.
      if (!map.query(x - 40, z - 40, x + 40, z + 40).length || blocked(x, z, 1.4) || onRoad(x, z, 1) || stops.some(k => Math.hypot(k.x - x, k.z - z) < 8) || signals.some(k => Math.hypot(k.x - x, k.z - z) < 26)) continue
      benches.push({ x, z, a: Math.atan2(q.dz * side, -q.dx * side), bin: hash(s) < .6 })
    }
  }
  return { stops, signals, benches }
}

// Столбы вдоль улиц частного сектора: провода между ними, отводы к домам, на каждом втором фонарь.
export function layPoles(map) {
  const poles = [], wires = [], q = {}, fed = new Set(), H = 7.5
  // Соседние столбы ищем по клеткам 46 м, а не перебором всех.
  const CELL = 46, cells = new Map(), around = function* (x, z) {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL)
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) yield* cells.get(a * 4096 + b) || []
  }
  const keep = p => { const k = Math.floor(p.x / CELL) * 4096 + Math.floor(p.z / CELL); (cells.get(k) || cells.set(k, []).get(k)).push(p) }
  const crowded = p => { for (const k of around(p.x, p.z)) if (Math.abs(k.x - p.x) < 15 && Math.abs(k.z - p.z) < 15) return true; return false }
  const free = (x, z) => !map.isWater(x, z) && !map.collide(x, z, .2, 7, .35, .05) && !map.onRoad(x, z, .35)
  const houses = (x, z, r) => map.query(x - r, z - r, x + r, z + r).filter(b => b.kind === 0 && b.base < 1)
  for (const r of map.roads) {
    if (r.c < 1 || r.c > 2 || r.bridge || r.length < 45) continue
    const first = hash(r.id * 1.7) < .5 ? -1 : 1, off = r.w / 2 + 1.15, row = []
    // Сторона, где больше свободных мест.
    const line = side => {
      const a = []
      for (let s = 9; s < r.length - 7; s += 33) for (const d of [0, 4, -4, 8, -8]) {
        map.pointOn(r, s + d, q)
        const x = q.x - q.dz * off * side, z = q.z + q.dx * off * side
        if (free(x, z)) { a.push({ x, z, a: Math.atan2(-q.dz, q.dx), side, s: s + d }); break }
      }
      return a
    }
    const A = line(first), B = line(-first), best = B.length > A.length + 1 ? B : A
    for (const p of best) {
      if (crowded(p) || !houses(p.x, p.z, 34).length) continue
      p.lit = poles.length % 2 === 0; p.id = poles.length; poles.push(p); keep(p); row.push(p)
    }
    for (let i = 1; i < row.length; i++) if (Math.hypot(row[i].x - row[i - 1].x, row[i].z - row[i - 1].z) < 56) wires.push({ a: row[i - 1], b: row[i], n: 3, sag: .55 })
    if (row.length) { row[0].end = row[row.length - 1].end = r.id + 1 }
  }
  // Соседние улицы соединяются на перекрёстке.
  const ends = poles.filter(p => p.end), linked = new Set()
  for (const p of ends) {
    if (linked.has(p.id)) continue
    let best = null, d0 = 46
    for (const k of around(p.x, p.z)) { if (k === p || k.end === p.end) continue; const d = Math.hypot(k.x - p.x, k.z - p.z); if (d < d0) { d0 = d; best = k } }
    if (!best || map.collide((p.x + best.x) / 2, (p.z + best.z) / 2, 6, 8, .3, .05)) continue
    linked.add(p.id); linked.add(best.id); wires.push({ a: p, b: best, n: 1, sag: .6 })
  }
  // Отвод к дому: ближняя точка стены под крышей.
  for (const p of poles) {
    let k = 0
    for (const b of houses(p.x, p.z, 24).sort((a, b) => Math.hypot(a.cx - p.x, a.cz - p.z) - Math.hypot(b.cx - p.x, b.cz - p.z))) {
      if (k > 2 || fed.has(b)) continue
      let best = null, d0 = 23
      for (let i = 0, n = b.ring.length / 2; i < n; i++) {
        const j = (i + 1) % n,
          ax = b.ring[i * 2],
          az = b.ring[i * 2 + 1],
          dx = b.ring[j * 2] - ax,
          dz = b.ring[j * 2 + 1] - az,
          t = Math.max(.12, Math.min(.88, ((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz || 1))),
          x = ax + dx * t,
          z = az + dz * t,
          d = Math.hypot(x - p.x, z - p.z)
        if (d < d0) { d0 = d; best = { x, z } }
      }
      if (!best) continue
      fed.add(b); k++; wires.push({ a: p, b: { ...best, y: Math.max(2.4, Math.min(3.6, b.eave - .25)) }, n: 1, sag: .35 })
    }
  }
  return { poles, wires, H }
}

// Во всё, что видно у дороги, можно врезаться: стволы, фонари, столбы, светофоры, остановки.
export function layPosts(map, streets, grid) {
  const posts = [], walls = []
  for (const t of map.trees) if (t.s > .45) posts.push({ x: t.x, z: t.z, r: .25 * t.s })
  for (const l of map.lamps) posts.push({ x: l.x, z: l.z, r: .11 })
  for (const p of grid.poles) posts.push({ x: p.x, z: p.z, r: .13 })
  for (const J of streets.signals) for (const a of J.arms) if (a.pole) posts.push({ x: a.px, z: a.pz, r: .1 })
  for (const o of streets.stops) {
    const s = Math.sin(o.a),
      c = Math.cos(o.a),
      at = (u, v) => [o.x + u * c + v * s, o.z - u * s + v * c],
      [x0, z0] = at(-1.75, -.86),
      [x1, z1] = at(1.75, -.86)
    walls.push({ x0, z0, x1, z1, h: 2.2 }); for (const u of [-1.75, 1.75]) { const [x, z] = at(u, .6); posts.push({ x, z, r: .06 }) }
  }
  return { posts, walls }
}
