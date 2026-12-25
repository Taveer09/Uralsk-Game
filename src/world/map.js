// Карта города: распаковка данных и быстрые запросы для физики.
import { unpack } from './pack.js'
import { SIZE, clearOf, placeMonuments, spin } from './monuments.js'
import { TAG, layOpen } from './open.js'
import { layFields, rampAt, rampH, rampStop } from './fields.js'
// Здесь нет Three.js, поэтому модуль проверяется обычными тестами в Node.

const CELL = 24

export const KIND = { house: 0, flats: 1, civic: 2, shed: 3, plant: 4, merchant: 5, church: 6, mosque: 7, site: 8 }

export function createMap(file) {
  const raw = unpack(file)
  const u = n => n / 10
  const pts = (a, from) => { const o = new Float32Array(a.length - from); for (let i = from; i < a.length; i++) o[i - from] = a[i] / 10; return o }
  const [x0, z0, x1, z1] = raw.bounds.map(u)
  const cols = Math.ceil((x1 - x0) / CELL) + 1, rows = Math.ceil((z1 - z0) / CELL) + 1
  const cellOf = (x, z) => {
    const i = Math.floor((x - x0) / CELL), j = Math.floor((z - z0) / CELL)
    return i < 0 || j < 0 || i >= cols || j >= rows ? -1 : j * cols + i
  }

  // ---------- здания ----------
  const grid = new Map()
  const put = (id, ax, az, bx, bz) => {
    for (let j = Math.max(0, Math.floor((az - z0) / CELL)); j <= Math.min(rows - 1, Math.floor((bz - z0) / CELL)); j++)
      for (let i = Math.max(0, Math.floor((ax - x0) / CELL)); i <= Math.min(cols - 1, Math.floor((bx - x0) / CELL)); i++) {
        const k = j * cols + i
        let a = grid.get(k)
        if (!a) grid.set(k, a = [])
        a.push(id)
      }
  }
  const buildings = []
  // Этажность, которой нет в OSM: дома Карева и Ванюшина — по newtimes.kz, музей — по памяти автора. [имя, этажи, высота карниза]
  const FACTS = [[/^Карев/, 3, 12.6], [/Ванюшин/, 3, 11.9], [/тарихи-өлкетану мұражайы/, 2, 9.4]]
  // Дома без магазинов на первом этаже.
  const PLAIN = /Әкімдігі|Театры$|мұражайы|^Карев|Ванюшин|^ЗКГУ|Дворец культуры/
  const bounds = r => {
    let a = 1e9, b = 1e9, c = -1e9, d = -1e9
    for (let i = 0; i < r.length; i += 2) { a = Math.min(a, r[i]); c = Math.max(c, r[i]); b = Math.min(b, r[i + 1]); d = Math.max(d, r[i + 1]) }
    return [a, b, c, d]
  }
  function add(b) {
    b.id = buildings.length
    b.box = bounds(b.ring)
    buildings.push(b)
    put(b.id, b.box[0], b.box[1], b.box[2], b.box[3])
    return b
  }
  for (const b of raw.buildings) {
    const kind = b[0], pitched = b[4] >> 1 & 1, d = u(b[8])
    const name = b[3] < 0 ? '' : raw.names[b[3]], fact = name && FACTS.find(f => f[0].test(name))
    if (fact) { b[1] = fact[1]; b[2] = Math.round(fact[2] * 10) }
    if (TAG[kind]) { // Трибуна — первая ступень, навес — плита на столбах, башня — глухая.
      const eave = u(b[2]), soft = kind === 10, rise = soft && eave < 4 ? 1.1 : 0
      add({ kind: -1, tag: TAG[kind], shown: true, soft, floors: 0, eave, rise, h: eave + rise, name, known: 1, cx: u(b[5]), cz: u(b[6]), w: u(b[7]),
        d, a: b[9] / 1000, base: soft ? eave - (rise ? .18 : .6) : 0, ring: pts(b, 10) })
      continue
    }
    const eave = u(b[2]), rise = pitched ? Math.min(3.2, d * (kind === 0 ? .3 : .24)) : 0
    add({ kind, floors: b[1], eave, rise, h: eave + rise, name, plain: PLAIN.test(name), known: b[4] & 1, garage: b[4] >> 2 & 1, cx: u(b[5]),
      cz: u(b[6]), w: u(b[7]), d, a: b[9] / 1000, base: 0, ring: pts(b, 10) })
  }
  // Пристройка красится как здание, к которому пристроена.
  for (let i = 0; i < raw.annex.length; i += 2) buildings[raw.annex[i]].host = buildings[raw.annex[i + 1]]
  const soft = buildings.filter(b => b.soft)
  // Ступени трибун вложены одна в другую: каждая следующая выше и дальше от поля.
  for (const s of raw.stands) s.s.forEach((level, k) => {
    if (k) for (const q of level) {
      const o = buildings[s.b], h = s.r / 100 * (k + 1)
      add({ ...o, shown: false, eave: h, h, ring: Float32Array.from(q, v => v / 100) })
    }
  })
  // Круглые вышки и резервуары — тоже твёрдые: шестиугольная призма.
  const round = (x, z, r, h, base = 0, tag = 'tower') => {
    const ring = new Float32Array(12)
    for (let i = 0; i < 6; i++) { ring[i * 2] = x + Math.cos(i * Math.PI / 3) * r; ring[i * 2 + 1] = z + Math.sin(i * Math.PI / 3) * r }
    return add({ kind: -1, tag, floors: 0, eave: h, rise: 0, h, name: '', known: 1, cx: x, cz: z, w: r * 2, d: r * 2, a: 0, base, ring })
  }

  // ---------- точки, за которые цепляется паутина в воздухе ----------
  const hooks = []
  const hookGrid = new Map()
  function hook(x, y, z, kind) {
    const k = cellOf(x, z)
    if (k < 0) return
    let a = hookGrid.get(k)
    if (!a) hookGrid.set(k, a = [])
    a.push(hooks.length)
    hooks.push({ x, y, z, kind })
  }

  // ---------- вода ----------
  const shores = raw.shores.map(r => { const ring = pts(r, 0); return { ring, box: bounds(ring) } })
  const inRing = (r, x, z) => {
    let c = false
    for (let i = 0, n = r.length, j = n - 2; i < n; j = i, i += 2) {
      const zi = r[i + 1], zj = r[j + 1]
      if ((zi > z) !== (zj > z) && x < (r[j] - r[i]) * (z - zi) / (zj - zi) + r[i]) c = !c
    }
    return c
  }
  // Острова лежат внутри внешнего контура отдельными кольцами: чётность считает их сушей.
  // Контур реки длинный, поэтому ответ хранится по клеткам: в клетке без берега он один для всех точек.
  const wetKey = (i, j) => (i + 4000) * 16384 + j + 4000, edge = new Map(), wet = new Map()
  for (const s of shores) for (let i = 0, n = s.ring.length, j = n - 2; i < n; j = i, i += 2) {
    const ax = s.ring[j], az = s.ring[j + 1], bx = s.ring[i], bz = s.ring[i + 1], l = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / CELL))
    for (let k = 0; k < l; k++) { // длинный отрезок режем, чтобы не помечать лишние клетки
      const x0 = ax + (bx - ax) * k / l, z0 = az + (bz - az) * k / l, x1 = ax + (bx - ax) * (k + 1) / l, z1 = az + (bz - az) * (k + 1) / l
      for (let q = Math.floor(Math.min(x0, x1) / CELL - .001); q <= Math.floor(Math.max(x0, x1) / CELL + .001); q++) for (let w = Math.floor(Math.min(z0, z1) / CELL - .001); w <= Math.floor(Math.max(z0, z1) / CELL + .001); w++) edge.set(wetKey(q, w), true)
    }
  }
  const soaked = (x, z) => {
    let c = false
    for (const s of shores) if (x > s.box[0] && x < s.box[2] && z > s.box[1] && z < s.box[3] && inRing(s.ring, x, z)) c = !c
    return c
  }
  const isWater = (x, z) => {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL), k = wetKey(i, j); let c = wet.get(k); if (c !== undefined) return c
    if (edge.has(k)) return soaked(x, z)
    c = wet.get(k - 1) ?? wet.get(k + 1) ?? wet.get(k - 16384) ?? wet.get(k + 16384) ?? soaked(x, z)
    wet.set(k, c); return c
  }

  // ---------- дороги ----------
  const roads = raw.roads.map((r, id) => {
    const p = pts(r, 4), n = p.length / 2, len = new Float32Array(n)
    for (let i = 1; i < n; i++) len[i] = len[i - 1] + Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1])
    return { id, c: r[0], w: u(r[1]), name: r[2] < 0 ? '' : raw.names[r[2]], bridge: r[3] & 1, one: r[3] >> 1, p, n, len, length: len[n - 1] }
  })
  const roadGrid = new Map()
  for (const r of roads) {
    const cells = new Set()
    for (let i = 0; i + 1 < r.n; i++) {
      const ax = r.p[i * 2], az = r.p[i * 2 + 1], bx = r.p[i * 2 + 2], bz = r.p[i * 2 + 3], l = Math.hypot(bx - ax, bz - az)
      for (let s = 0; s <= l + 11; s += 12) { const t = Math.min(1, s / (l || 1)); cells.add(cellOf(ax + (bx - ax) * t, az + (bz - az) * t)) }
    }
    for (const k of cells) if (k >= 0) { let a = roadGrid.get(k); if (!a) roadGrid.set(k, a = []); a.push(r.id) }
  }
  // Перекрёсток — общая точка улиц, хоть на конце, хоть посередине. Из него можно уехать в стороны { road, s, dir }.
  const nodes = new Map(), nodeKey = (r, i) => `${Math.round(r.p[i * 2] * 10)}:${Math.round(r.p[i * 2 + 1] * 10)}`
  for (const r of roads) for (let i = 0; i < r.n; i++) {
    const k = nodeKey(r, i)
    let a = nodes.get(k)
    if (!a) nodes.set(k, a = [])
    if (i < r.n - 1) a.push({ road: r, s: r.len[i], dir: 1 })
    if (i > 0) a.push({ road: r, s: r.len[i], dir: -1 })
  }
  const joins = (r, end) => nodes.get(nodeKey(r, end ? r.n - 1 : 0))
  for (const r of roads) {
    r.turns = []
    for (let i = 1; i < r.n - 1; i++) { const ways = nodes.get(nodeKey(r, i)); if (ways.some(j => j.road !== r)) r.turns.push({ s: r.len[i], ways }) }
  }

  function pointOn(r, s, out = {}) {
    s = Math.max(0, Math.min(r.length, s))
    let i = 1
    while (i < r.n - 1 && r.len[i] < s) i++
    const l = r.len[i] - r.len[i - 1] || 1, t = (s - r.len[i - 1]) / l
    const ax = r.p[i * 2 - 2], az = r.p[i * 2 - 1], bx = r.p[i * 2], bz = r.p[i * 2 + 1]
    out.x = ax + (bx - ax) * t; out.z = az + (bz - az) * t
    out.dx = (bx - ax) / l; out.dz = (bz - az) / l
    return out
  }
  // Ближайшая дорога: test отбирает подходящие.
  function nearestRoad(x, z, reach = 40, test) {
    let best = null
    const n = Math.ceil(reach / CELL), ci = Math.floor((x - x0) / CELL), cj = Math.floor((z - z0) / CELL), seen = new Set()
    for (let j = cj - n; j <= cj + n; j++) for (let i = ci - n; i <= ci + n; i++) {
      if (i < 0 || j < 0 || i >= cols || j >= rows) continue
      for (const id of roadGrid.get(j * cols + i) || []) {
        if (seen.has(id)) continue
        seen.add(id)
        const r = roads[id]
        if (test && !test(r)) continue
        for (let k = 0; k + 1 < r.n; k++) {
          const ax = r.p[k * 2], az = r.p[k * 2 + 1], dx = r.p[k * 2 + 2] - ax, dz = r.p[k * 2 + 3] - az, l2 = dx * dx + dz * dz || 1
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(px - x, pz - z)
          if (d < reach && (!best || d < best.d)) {
            const l = Math.sqrt(l2)
            best = { road: r, d, x: px, z: pz, s: r.len[k] + l * t, dx: dx / l, dz: dz / l }
          }
        }
      }
    }
    return best
  }
  // Плитка, асфальт площадок и песок: трава там не растёт.
  const hard = new Map()
  for (const a of raw.areas || []) if (a.k === 3 || a.k === 5 || a.k === 6) for (let i = 0; i < a.i.length; i += 3) {
    const t = [0, 1, 2].flatMap(k => [a.v[a.i[i + k] * 2] / 10, a.v[a.i[i + k] * 2 + 1] / 10]), xs = [t[0], t[2], t[4]], zs = [t[1], t[3], t[5]]
    for (let z = Math.floor(Math.min(...zs) / CELL); z <= Math.max(...zs) / CELL; z++) for (let x = Math.floor(Math.min(...xs) / CELL); x <= Math.max(...xs) / CELL; x++) {
      const k = x + ':' + z
      let l = hard.get(k)
      if (!l) hard.set(k, l = [])
      l.push(t)
    }
  }
  // Стоит ли точка на проезжей части или дорожке (pad — запас от края).
  function onRoad(x, z, pad = 0) {
    const ci = Math.floor((x - x0) / CELL), cj = Math.floor((z - z0) / CELL)
    for (let j = Math.max(0, cj - 1); j <= Math.min(rows - 1, cj + 1); j++) for (let i = Math.max(0, ci - 1); i <= Math.min(cols - 1, ci + 1); i++) for (const id of roadGrid.get(j * cols + i) || []) {
      const r = roads[id], R = r.w / 2 + pad, R2 = R * R; if (R <= 0) continue
      for (let k = 0; k + 1 < r.n; k++) {
        const ax = r.p[k * 2], az = r.p[k * 2 + 1], bx = r.p[k * 2 + 2], bz = r.p[k * 2 + 3]
        if (Math.min(ax, bx) - R > x || Math.max(ax, bx) + R < x || Math.min(az, bz) - R > z || Math.max(az, bz) + R < z) continue
        const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
        if ((ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2 < R2) return true
      }
    }
    return false
  }
  // Фонтаны и бассейны: неглубокие, по ним можно пройти, но трава и точки появления — не там.
  const pools = (raw.pools || []).map(f => ({ ring: pts(f, 0), box: bounds(pts(f, 0)) })), inPool = (x, z) => pools.some(p => x > p.box[0] && x < p.box[2] && z > p.box[1] && z < p.box[3] && inRing(p.ring, x, z))
  function paved(x, z) {
    if (inPool(x, z)) return true
    for (const t of hard.get(Math.floor(x / CELL) + ':' + Math.floor(z / CELL)) || []) {
      const s = (i, j) => (t[j] - t[i]) * (z - t[i + 1]) - (t[j + 1] - t[i + 1]) * (x - t[i]), a = s(0, 2), b = s(2, 4), c = s(4, 0)
      if ((a >= 0 && b >= 0 && c >= 0) || (a <= 0 && b <= 0 && c <= 0)) return true
    }
    return false
  }
  const bridges = roads.filter(r => r.bridge && r.c < 5)
  function onBridge(x, z, pad = 0) {
    for (const r of bridges) for (let k = 0; k + 1 < r.n; k++) {
      const ax = r.p[k * 2], az = r.p[k * 2 + 1], dx = r.p[k * 2 + 2] - ax, dz = r.p[k * 2 + 3] - az, l2 = dx * dx + dz * dz || 1
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2))
      if (Math.hypot(ax + dx * t - x, az + dz * t - z) < r.w / 2 + pad) return true
    }
    return false
  }

  // ---------- запросы для физики ----------
  const stamp = []
  let tick = 0
  function query(ax, az, bx, bz, out = []) {
    out.length = 0
    tick++
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - x0) / CELL)), i1 = Math.min(cols - 1, Math.floor((Math.max(ax, bx) - x0) / CELL))
    const j0 = Math.max(0, Math.floor((Math.min(az, bz) - z0) / CELL)), j1 = Math.min(rows - 1, Math.floor((Math.max(az, bz) - z0) / CELL))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (const id of grid.get(j * cols + i) || []) if (stamp[id] !== tick) {
      stamp[id] = tick
      out.push(buildings[id])
    }
    return out
  }
  // Высота крыши над точкой: у скатных крыш она растёт к коньку.
  function roofAt(b, x, z) {
    if (!b.rise) return b.eave
    const c = Math.cos(b.a), s = Math.sin(b.a), lx = x - b.cx, lz = z - b.cz
    const uu = Math.abs(lx * c + lz * s), v = Math.abs(-lx * s + lz * c)
    return b.eave + b.rise * Math.max(0, Math.min(1, Math.min(1 - v / (b.d / 2), (b.w / 2 - uu) / (b.d / 2))))
  }
  const WATER = -2.6
  const near = []
  // Самая высокая опора не выше y: крыша, мост, земля или вода.
  function floorAt(x, z, y, out = {}) {
    out.y = isWater(x, z) && !onBridge(x, z) ? WATER : 0
    out.water = out.y < 0
    out.roof = null
    for (const b of query(x, z, x, z, near)) {
      if (b.base > y) continue
      if (x < b.box[0] || x > b.box[2] || z < b.box[1] || z > b.box[3]) continue
      const h = roofAt(b, x, z)
      if (h <= y && h > out.y && inRing(b.ring, x, z)) { out.y = h; out.water = false; out.roof = b }
    }
    out.ramp = null
    for (const r of sport.ramps) { const h = rampAt(r, x, z); if (h !== null && h <= y && h > out.y) { out.y = h; out.ramp = r } }
    return out
  }
  // Низ навеса между высотами y0 и y1: под ним можно пройти, а подпрыгнуть сквозь него нельзя.
  function ceilingAt(x, z, y0, y1) {
    for (const b of soft) if (b.base >= y0 - .02 && b.base < y1 && x > b.box[0] && x < b.box[2] && z > b.box[1] && z < b.box[3] && inRing(b.ring, x, z)) return b.base
    return null
  }
  // Вытолкнуть круг из стен. Возвращает нормаль стены или null.
  const push = { x: 0, z: 0, nx: 0, nz: 0, b: null }
  const around = []
  // Заборы: тонкие отрезки высотой с человека, через них можно перемахнуть.
  const fences = [], fenceGrid = new Map()
  function addFences(list) {
    for (const f of list) {
      f.eave = f.h; f.base = 0; f.kind = 9
      const id = fences.push(f) - 1, l = Math.hypot(f.x1 - f.x0, f.z1 - f.z0), seen = new Set()
      for (let s = 0; s <= l + 4; s += 4) {
        const t = Math.min(1, s / l), k = cellOf(f.x0 + (f.x1 - f.x0) * t, f.z0 + (f.z1 - f.z0) * t)
        if (k < 0 || seen.has(k)) continue
        seen.add(k)
        let a = fenceGrid.get(k)
        if (!a) fenceGrid.set(k, a = [])
        a.push(id)
      }
    }
  }
  function collide(x, z, y0, y1, r, step = .45) {
    push.b = null
    for (let pass = 0; pass < 3; pass++) {
      let moved = false
      for (const b of query(x - r, z - r, x + r, z + r, around)) {
        if (b.soft || b.base >= y1 || x < b.box[0] - r || x > b.box[2] + r || z < b.box[1] - r || z > b.box[3] + r) continue
        if (roofAt(b, x, z) <= y0 + step) continue
        const g = b.ring, n = g.length
        let best = 1e9, bx = 0, bz = 0, ex = 0, ez = 0
        for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
          const dx = g[i] - g[j], dz = g[i + 1] - g[j + 1], l2 = dx * dx + dz * dz || 1
          const t = Math.max(0, Math.min(1, ((x - g[j]) * dx + (z - g[j + 1]) * dz) / l2)), px = g[j] + dx * t, pz = g[j + 1] + dz * t
          const d = (px - x) ** 2 + (pz - z) ** 2
          if (d < best) { best = d; bx = px; bz = pz; const l = Math.sqrt(l2); ex = dz / l; ez = -dx / l }
        }
        const isIn = inRing(g, x, z), d = Math.sqrt(best)
        if (!isIn && d >= r) continue
        let nx = isIn || d < 1e-4 ? ex : (x - bx) / d, nz = isIn || d < 1e-4 ? ez : (z - bz) / d
        x = bx + nx * (r + .002); z = bz + nz * (r + .002)
        push.nx = nx; push.nz = nz; push.b = b
        moved = true
      }
      if (fences.length) {
        const i0 = Math.max(0, Math.floor((x - r - x0) / CELL)),
          i1 = Math.min(cols - 1, Math.floor((x + r - x0) / CELL)),
          j0 = Math.max(0, Math.floor((z - r - z0) / CELL)),
          j1 = Math.min(rows - 1, Math.floor((z + r - z0) / CELL))
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (const id of fenceGrid.get(j * cols + i) || []) {
          const f = fences[id]; if (f.h <= y0 + step) continue
          const dx = f.x1 - f.x0,
            dz = f.z1 - f.z0,
            t = Math.max(0, Math.min(1, ((x - f.x0) * dx + (z - f.z0) * dz) / (dx * dx + dz * dz))),
            px = f.x0 + dx * t,
            pz = f.z0 + dz * t,
            d = Math.hypot(x - px, z - pz)
          if (d >= r) continue
          const l = Math.hypot(dx, dz), nx = d > 1e-4 ? (x - px) / d : -dz / l, nz = d > 1e-4 ? (z - pz) / d : dx / l
          x = px + nx * (r + .002); z = pz + nz * (r + .002); push.nx = nx; push.nz = nz; push.b = f; moved = true
        }
      }
      // Рампы скейт-парка: пологую часть проезжаем, в высокий бок и заднюю стенку упираемся.
      for (const q of sport.ramps) {
        const dx = x - q.x, dz = z - q.z; if (Math.abs(dx) > q.R + r || Math.abs(dz) > q.R + r || y0 >= q.h) continue
        const c = Math.cos(q.a),
          s = Math.sin(q.a),
          u = dx * c + dz * s,
          v = dz * c - dx * s,
          W = q.w / 2,
          D = q.d / 2,
          cu = Math.max(-W, Math.min(W, u)),
          cv = Math.max(-D, Math.min(D, v)),
          du = u - cu,
          dv = v - cv,
          d = Math.hypot(du, dv)
        if (d >= r || rampH(q, cu) <= y0 + step) continue
        let nu = du / d, nv = dv / d, pu = cu, pv = cv
        const stop = d < 1e-4 ? rampStop(q, u, Math.max(0, y0 + step)) : null
        // Заехал с пологой стороны слишком высоко: возвращаем вниз по склону, а не сквозь заднюю стенку.
        if (stop !== null) { nu = q.kind === 'hill' ? Math.sign(u || 1) : -1; nv = 0; pu = stop - nu * (r + .002) }
        else if (d < 1e-4) { if (W - u < D - Math.abs(v)) { nu = 1; nv = 0; pu = W } else { nu = 0; nv = v < 0 ? -1 : 1; pv = nv * D } }
        const lu = pu + nu * (r + .002), lv = pv + nv * (r + .002); x = q.x + lu * c - lv * s; z = q.z + lu * s + lv * c
        push.nx = nu * c - nv * s; push.nz = nu * s + nv * c; push.b = q; moved = true
      }
      if (!moved) break
    }
    push.x = x; push.z = z
    return push.b ? push : null
  }
  // Стволы и столбы: круглые и твёрдые только у земли, чтобы не цеплять героя на паутине и в полёте.
  const PG = 6, postGrid = new Map(), pk = (i, j) => i * 8192 + j, bump = { x: 0, z: 0, nx: 0, nz: 0 }
  function addPosts(list) {
    for (const p of list) { const k = pk(Math.floor(p.x / PG), Math.floor(p.z / PG)); (postGrid.get(k) || postGrid.set(k, []).get(k)).push(p) }
  }
  function postAt(x, z, r) {
    const i0 = Math.floor((x - r - .5) / PG),
      i1 = Math.floor((x + r + .5) / PG),
      j0 = Math.floor((z - r - .5) / PG),
      j1 = Math.floor((z + r + .5) / PG)
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const a = postGrid.get(pk(i, j)); if (a) for (const p of a) {
      const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), R = r + p.r; if (d >= R) continue
      bump.nx = d > 1e-4 ? dx / d : 1
      bump.nz = d > 1e-4 ? dz / d : 0
      bump.x = p.x + bump.nx * (R + .002)
      bump.z = p.z + bump.nz * (R + .002)
      return bump
    } }
    return null
  }
  // Луч против зданий и земли. Возвращает расстояние (или max) и заполняет hit.
  const hit = { t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, b: null }
  function cast(ox, oy, oz, dx, dy, dz, max, ground = true) {
    let best = max
    hit.b = null; hit.nx = hit.ny = hit.nz = 0
    if (ground && dy < 0) { const t = -oy / dy; if (t >= 0 && t < best) { best = t; hit.ny = 1 } }
    const seg = Math.max(CELL, 1)
    tick++
    const flat = Math.hypot(dx, dz), step = flat > 1e-5 ? seg / flat : max
    for (let s = 0; s < best; s += step) {
      const e = Math.min(best, s + step), ax = ox + dx * s, az = oz + dz * s, bx = ox + dx * e, bz = oz + dz * e
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - x0) / CELL)), i1 = Math.min(cols - 1, Math.floor((Math.max(ax, bx) - x0) / CELL))
      const j0 = Math.max(0, Math.floor((Math.min(az, bz) - z0) / CELL)), j1 = Math.min(rows - 1, Math.floor((Math.max(az, bz) - z0) / CELL))
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (const id of grid.get(j * cols + i) || []) {
        if (stamp[id] === tick) continue
        stamp[id] = tick
        const b = buildings[id]
        if (Math.min(oy, oy + dy * best) > b.h) continue
        const g = b.ring
        for (let q = 0, n = g.length, p = n - 2; q < n; p = q, q += 2) {
          const ex = g[q] - g[p], ez = g[q + 1] - g[p + 1], den = dx * ez - dz * ex
          if (Math.abs(den) < 1e-9) continue
          const wx = g[p] - ox, wz = g[p + 1] - oz, t = (wx * ez - wz * ex) / den, k = (wx * dz - wz * dx) / den
          if (t < 0 || t >= best || k < 0 || k > 1) continue
          const y = oy + dy * t
          if (y < b.base || y > b.eave) continue
          const l = Math.hypot(ex, ez)
          best = t; hit.nx = ez / l; hit.ny = 0; hit.nz = -ex / l; hit.b = b
        }
        // сверху на крышу
        if (dy < 0 && oy > b.eave) {
          const t = (b.eave + b.rise * .5 - oy) / dy
          if (t >= 0 && t < best && inRing(g, ox + dx * t, oz + dz * t)) { best = t; hit.nx = hit.nz = 0; hit.ny = 1; hit.b = b }
        }
      }
    }
    hit.t = best; hit.x = ox + dx * best; hit.y = oy + dy * best; hit.z = oz + dz * best
    return best
  }
  function hooksNear(x, z, r, out = []) {
    out.length = 0
    const n = Math.ceil(r / CELL), ci = Math.floor((x - x0) / CELL), cj = Math.floor((z - z0) / CELL)
    for (let j = Math.max(0, cj - n); j <= Math.min(rows - 1, cj + n); j++) for (let i = Math.max(0, ci - n); i <= Math.min(cols - 1, ci + n); i++) for (const id of hookGrid.get(j * cols + i) || []) out.push(hooks[id])
    return out
  }

  const triples = a => { const o = []; for (let i = 0; i < a.length; i += 3) o.push([a[i], a[i + 1], a[i + 2]]); return o }
  const lamps = triples(raw.lamps).map(t => ({ x: t[0] / 10, z: t[1] / 10, a: t[2] / 1000 })).filter(l => !onRoad(l.x, l.z, .15))
  const towers = raw.towers.map(t => ({ kind: t.t, x: u(t.x), z: u(t.z), h: u(t.h), r: u(t.r), known: t.k }))
  const signs = raw.signs.map(s => ({ text: s.n, x: u(s.x), z: u(s.z), a: s.a / 1000, w: u(s.w), y: u(s.y) }))
  // Магазины на первом этаже — только у домов вдоль улиц и там, где на карте есть вывеска.
  const shop = new Set()
  // Дом, на чьей стене висит вывеска: ближайшая стена, которая смотрит в ту же сторону.
  const wallOf = v => {
    let best = null, far = 1.5; const sx = Math.sin(v.a), sz = Math.cos(v.a)
    for (const b of query(v.x - 1, v.z - 1, v.x + 1, v.z + 1)) if (b.kind >= 0) for (let i = 0, r = b.ring, n = r.length; i < n; i += 2) {
      const ax = r[i], az = r[i + 1], dx = r[(i + 2) % n] - ax, dz = r[(i + 3) % n] - az, l = Math.hypot(dx, dz)
      if (l < 1 || (dz * sx - dx * sz) / l < .97) continue
      const t = Math.max(0, Math.min(1, ((v.x - ax) * dx + (v.z - az) * dz) / l / l)), d = Math.hypot(ax + dx * t - v.x, az + dz * t - v.z)
      if (d < far) { far = d; best = b }
    }
    return best
  }
  for (const s of signs) {
    const b = wallOf(s); if (!b) continue
    shop.add(b); b.sign = true; if (b.base >= 1 || b.kind > KIND.merchant) continue
    // Вывеска висит в простенке над окнами первого этажа, а не поверх стёкол.
    const fh = b.eave / b.floors
    if (b.floors > 1) s.y = Math.min(fh * (b.kind === KIND.civic ? 1.04 : 1.065), b.eave - .6)
    else if (!b.rise) { s.h = Math.min(1.05, fh * .17 + .3); s.y = fh * .83 + s.h / 2 }
    else {
      // У дома под скатной крышей вывеска стоит на краю свеса, иначе её закрывает крыша.
      const c = Math.cos(b.a),
        q = Math.sin(b.a),
        x = s.x - b.cx,
        z = s.z - b.cz,
        nu = Math.abs(Math.sin(s.a) * c + Math.cos(s.a) * q),
        out = nu > .7 ? b.w / 2 - Math.abs(x * c + z * q) : b.d / 2 - Math.abs(z * c - x * q)
      s.h = .66
      if (out < 1.5 && Math.max(nu, Math.sqrt(1 - nu * nu)) > .97) { s.off = out + .56; s.y = b.eave + .06 } else { s.h = .5; s.y = b.eave - .55 }
    }
  }
  for (const b of buildings) if ((b.kind === KIND.civic || b.kind === KIND.flats) && !b.plain && !shop.has(b)) {
    // Большой безымянный корпус — это цех, школа или больница.
    let near = false, big = b.kind === KIND.civic && !b.name && b.w * b.d > 1700
    for (let i = big ? 1e9 : 0; i < b.ring.length && !near; i += 2) near = !!nearestRoad(b.ring[i], b.ring[i + 1], 34, r => r.c < 3)
    b.plain = !near
  }
  const places = raw.places.map(p => ({ name: p.n, x: u(p.x), z: u(p.z), building: p.b >= 0 ? buildings[p.b] : null }))

  // Памятники твёрдые: постамент — невидимая коробка по размеру модели, стела — по своему контуру.
  const monuments = placeMonuments(raw.monuments, nearestRoad),
    solidRing = (ring, x, z, w, d, h) => add({ kind: -1, tag: 'statue', floors: 0, eave: h, rise: 0, h, name: '', known: 1, cx: x, cz: z, w, d, a: 0, base: 0, ring })
  for (const m of monuments) {
    if (m.rings.length) {
      for (const r of m.rings) {
        let s = 0
        for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; s += p[0] * q[1] - q[0] * p[1] }
        const k = s > 0 ? r : [...r].reverse(),
          xs = r.map(p => p[0]),
          zs = r.map(p => p[1]),
          W = Math.max(...xs) - Math.min(...xs),
          D = Math.max(...zs) - Math.min(...zs)
        solidRing(new Float32Array(k.flat()), Math.min(...xs) + W / 2, Math.min(...zs) + D / 2, Math.hypot(W, D), Math.hypot(W, D), m.kind === 'stele' ? m.h * .8 : m.h)
      }
      if (m.kind !== 'stele') continue
      for (const y of [12, 22, 32]) hook(m.x, y, m.z, 'tower')
      continue
    }
    const [w, d, h] = SIZE[m.kind]
    solidRing(new Float32Array([[1, -1], [1, 1], [-1, 1], [-1, -1]].flatMap(([u, v]) => spin(m, u * w / 2, v * d / 2))), m.x, m.z, Math.hypot(w, d), Math.hypot(w, d), h)
    if (h > 5) hook(m.x, h, m.z, 'tower')
  }

  // Деревья из карты расставлены приблизительно: вплотную к памятнику их не ставим.
  const sport = layFields(raw) // на полях и у самой их кромки деревья не растут
  const trees = triples(raw.trees).map(t => ({ x: t[0] / 10, z: t[1] / 10, s: t[2] / 10 })).filter(t => !monuments.some(m => Math.abs(m.x - t.x) < 45 && Math.abs(m.z - t.z) < 45 && clearOf(m, t.x, t.z, 3.4)) && !sport.fieldAt(t.x, t.z, 1) && !onRoad(t.x, t.z, .25))

  // Крепления: макушки деревьев, фонари, вышки, краны.
  for (const t of trees) if (t.s > .85) hook(t.x, 7.2 * t.s, t.z, 'tree')
  for (const l of lamps) hook(l.x, 8.2, l.z, 'lamp')
  for (const t of towers) {
    if (t.kind === 'crane') {
      round(t.x, t.z, 1, t.h, 0, 'crane')
      const a = t.x * 7.3 % 6.28
      t.a = a
      for (let k = -10; k <= 34; k += 5.5) hook(t.x + Math.cos(a) * k, t.h - 1.5, t.z + Math.sin(a) * k, 'crane')
    } else if (t.kind === 'light') {
      round(t.x, t.z, .3, t.h)
      hook(t.x, t.h, t.z, 'lamp')
    } else if (t.kind === 'storage_tank') round(t.x, t.z, Math.max(3, t.r), t.h)
    else if (t.kind === 'water_tower') { if (t.r < 3) round(t.x, t.z, 1.4, t.h - 2); hook(t.x, t.h, t.z, 'tower') }
    else if (t.h > 150) {
      // Телебашня: ствол, площадка на 132 м и шпиль.
      round(t.x, t.z, 4.2, 128); round(t.x, t.z, 9, 135, 126, 'deck'); round(t.x, t.z, 1.6, 172, 135)
      for (const y of [30, 55, 80, 105]) for (let i = 0; i < 6; i++) hook(t.x + Math.cos(i * 1.047) * 5, y, t.z + Math.sin(i * 1.047) * 5, 'tower')
    } else { round(t.x, t.z, t.kind === 'chimney' ? 1.7 : 1.1, t.h); for (let y = 10; y < t.h; y += 8) hook(t.x, y, t.z, 'tower') }
  }

  const out = {
    raw, bounds: { x0, z0, x1, z1 }, world: raw.world.map(u), buildings, roads, bridges, towers, monuments, trees, lamps, signs, places, shores, hooks,
    WATER, isWater, inPool, onRoad, paved, onBridge, query, roofAt, floorAt, ceilingAt, sport, collide, cast, hit, hooksNear, pointOn, nearestRoad, joins, inRing, hook, round, fences, addFences, addPosts, postAt
  }
  out.open = layOpen(raw, buildings, out)
  addPosts([...out.open.canopies.flatMap(c => [...c.posts, ...c.pumps]), ...sport.posts])
  addFences(sport.nets)
  return out
}
