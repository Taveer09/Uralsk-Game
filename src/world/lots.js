// Участки частного сектора: каждому дому забор вдоль его улицы, ворота, боковые границы и сад.
// Модуль без Three.js: его проверяют тесты, а заборы становятся препятствиями в карте.
const hash = n => { const s = Math.sin(n * 91.345) * 47453.5453; return s - Math.floor(s) }
export const FENCE = { sheet: 0, wood: 1, stone: 2, gate: 3, mesh: 4 }
const SHEET = ['#3d5a45', '#5b2a2c', '#5a4334', '#2f4a66', '#74787a', '#3b5148', '#6a3a30', '#8a8478'],
  WOOD = ['#7b6a55', '#5f7d92', '#6f7f60', '#8b7a66', '#5a5046', '#7f9aa3'],
  STONE = ['#a08c76', '#b0a898', '#8d5e48', '#9a948a']

export function layLots(map) {
  const { x0, z0, x1, z1 } = map.bounds, C = 2, W = Math.ceil((x1 - x0) / C), H = Math.ceil((z1 - z0) / C), mask = new Uint8Array(W * H)
  const cell = (x, z) => {
    const i = Math.floor((x - x0) / C), j = Math.floor((z - z0) / C)
    return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i
  }
  const at = (x, z) => { const k = cell(x, z); return k < 0 ? 9 : mask[k] }, set = (x, z, v) => { const k = cell(x, z); if (k >= 0) mask[k] = v }
  // Маска: 1 дом, 2 дорога, 3 забор.
  for (const r of map.roads) {
    const hw = r.w / 2 + (r.c <= 1 ? 1.4 : r.c === 2 ? 1 : .5)
    for (let i = 0; i + 1 < r.n; i++) {
      const ax = r.p[i * 2],
        az = r.p[i * 2 + 1],
        dx = r.p[i * 2 + 2] - ax,
        dz = r.p[i * 2 + 3] - az,
        l = Math.hypot(dx, dz) || 1,
        ux = dx / l,
        uz = dz / l
      for (let s = 0; s <= l; s += 1.3) for (let o = -hw; o <= hw + .01; o += Math.max(.4, Math.min(1.3, hw))) set(ax + ux * s - uz * o, az + uz * s + ux * o, 2)
    }
  }
  for (const b of map.buildings) if (b.base < 2 || b.soft) for (let z = b.box[1]; z <= b.box[3] + C; z += C) for (let x = b.box[0]; x <= b.box[2] + C; x += C) if (map.inRing(b.ring, x, z)) set(x, z, 1)
  for (const b of map.buildings) if (b.base < 2) for (let i = 0; i < b.ring.length; i += 2) set(b.ring[i], b.ring[i + 1], 1)

  // Спортивные поля: ни заборов, ни высокой травы.
  for (const f of map.sport.fields) for (let u = -f.w / 2; u <= f.w / 2; u += C * .65) for (let v = -f.d / 2; v <= f.d / 2; v += C * .65) {
    const [x, z] = map.sport.spot(f, u, v)
    if (!at(x, z)) set(x, z, 2)
  }

  // Перед вывесками заборов нет: к магазину и кафе должен быть подход.
  for (const s of map.signs) {
    const ux = Math.sin(s.a), uz = Math.cos(s.a)
    for (let d = 1; d < 13; d += 1) {
      if (d > 2 && at(s.x + ux * d, s.z + uz * d) === 1) break
      for (let o = -3; o <= 3; o += 1) { const x = s.x + ux * d + uz * o, z = s.z + uz * d - ux * o; if (!at(x, z)) set(x, z, 2) }
    }
  }

  // Дома по улицам: к какой дороге и какой стороной стоит каждый.
  const streets = new Map(), q = {}
  for (const b of map.buildings) {
    if (b.kind !== 0 || b.base > 1 || b.sign) continue
    const n = map.nearestRoad(b.cx, b.cz, 32, r => r.c >= 1 && r.c <= 3 && !r.bridge && r.length > 12)
    if (!n) continue
    const side = (b.cx - n.x) * -n.dz + (b.cz - n.z) * n.dx < 0 ? -1 : 1
    let a0 = 1e9, a1 = -1e9, o0 = 1e9, o1 = -1e9
    for (let i = 0; i < b.ring.length; i += 2) {
      const px = b.ring[i] - n.x, pz = b.ring[i + 1] - n.z, a = px * n.dx + pz * n.dz, o = (px * -n.dz + pz * n.dx) * side
      a0 = Math.min(a0, a)
      a1 = Math.max(a1, a)
      o0 = Math.min(o0, o)
      o1 = Math.max(o1, o)
    }
    if (o0 < n.road.w / 2 - .5) continue
    const key = n.road.id * 2 + (side > 0 ? 1 : 0); let list = streets.get(key); if (!list) streets.set(key, list = [])
    list.push({ b, r: n.road, side, e0: n.s + a0, e1: n.s + a1, front: o0, back: o1 })
  }

  const fences = [], trees = [], lots = []
  // Забор от точки к точке: рвётся на домах и дорогах, до других заборов дотягивается.
  function run(ax, az, bx, bz, h, type, color, free = 0, stop = false) {
    const l = Math.hypot(bx - ax, bz - az); if (l < .9) return l
    const ux = (bx - ax) / l, uz = (bz - az) / l, put = (s0, s1) => {
      if (s1 - s0 < .9) return
      // Короткий обрывок вплотную к стене закрывает окна, его не ставим.
      const m = (s0 + s1) / 2, mx = ax + ux * m, mz = az + uz * m
      if (s1 - s0 < 5 && (at(mx + uz * 1.6, mz - ux * 1.6) === 1 || at(mx - uz * 1.6, mz + ux * 1.6) === 1)) return
      fences.push({ x0: ax + ux * s0, z0: az + uz * s0, x1: ax + ux * s1, z1: az + uz * s1, h, type, color })
    }
    let from = 0, end = l
    for (let s = 0; s <= l; s += .7) {
      const m = at(ax + ux * s, az + uz * s), wall = m === 1 || m === 2 || (m === 3 && s > free && s < l - 1.5) || m === 9
      if (!wall) continue
      put(from, m === 1 ? s + .4 : s - .5)
      if (stop) { end = s; from = l + 9; break }
      from = s + 1.1
    }
    if (from < l) put(from, l)
    return end
  }
  const claim = f => {
    const l = Math.hypot(f.x1 - f.x0, f.z1 - f.z0)
    for (let s = 0; s <= l; s += 1) { const x = f.x0 + (f.x1 - f.x0) * s / l, z = f.z0 + (f.z1 - f.z0) * s / l; if (!at(x, z)) set(x, z, 3) }
  }

  for (const list of streets.values()) {
    list.sort((a, b) => a.e0 - b.e0)
    // Дом во втором ряду свой забор на улицу не ставит.
    const row = []
    for (const h of list) {
      const p = row[row.length - 1]
      if (p && h.e0 < p.e1 - 1) { if (h.front < p.front) row[row.length - 1] = h } else row.push(h)
    }
    const L = row[0].r.length
    row.forEach((h, i) => {
      const p = row[i - 1], n = row[i + 1]
      h.a = p && h.e0 - p.e1 < 22 ? (h.e0 + p.e1) / 2 : h.e0 - 6
      h.z = n && n.e0 - h.e1 < 22 ? (h.e1 + n.e0) / 2 : h.e1 + 6
      h.a = Math.max(1, h.a)
      h.z = Math.min(L - 1, h.z)
      h.join = !!p && h.e0 - p.e1 < 22
    })
    for (const h of row) {
      const { r, side, b } = h; if (h.z - h.a < 5) continue
      const id = b.id + 1,
        k = hash(id),
        min = r.w / 2 + (r.c <= 2 ? 2.7 : 2),
        off = h.front < min ? Math.max(h.front + .35, r.w / 2 + .9) : Math.min(h.front + .3, min + 3.5)
      const type = k < .6 ? FENCE.sheet : k < .84 ? FENCE.wood : FENCE.stone,
        pal = [SHEET, WOOD, STONE][type],
        color = pal[Math.floor(hash(id * 3.3) * pal.length)],
        high = type === FENCE.wood ? 1.45 + hash(id * 1.7) * .3 : 1.75 + hash(id * 1.7) * .35
      const P = (s, o) => { map.pointOn(r, s, q); return [q.x - q.dz * o * side, q.z + q.dx * o * side] }
      const first = fences.length, left = h.e0 - h.a > h.z - h.e1, gw = 3.1
      let gate = left ? h.a + (h.e0 - h.a) / 2 : h.z - (h.z - h.e1) / 2; gate = Math.max(h.a + gw / 2 + .5, Math.min(h.z - gw / 2 - .5, gate))
      const A = P(h.a, off), G0 = P(gate - gw / 2, off), G1 = P(gate + gw / 2, off), B = P(h.z, off), M = P(gate, off)
      const open = !at(...M) && !at(...G0) && !at(...G1) && h.z - h.a > 8
      if (open) {
        run(...A, ...G0, high, type, color, 1.5)
        fences.push({ x0: G0[0], z0: G0[1], x1: G1[0], z1: G1[1], h: high + .22, type: FENCE.gate,
          color: type === FENCE.stone ? SHEET[Math.floor(hash(id * 5.1) * SHEET.length)] : color })
        run(...G1, ...B, high, type, color, 1.5)
      } else run(...A, ...B, high, type, color, 1.5)
      // Боковые границы уходят в глубину, пока не упрутся в чужой двор.
      const deep = Math.max(h.back + 7, off + 17) + hash(id * 2.3) * 5,
        sideType = hash(id * 7.7) < .5 ? FENCE.mesh : FENCE.wood,
        sc = sideType === FENCE.mesh ? '#7d8184' : WOOD[Math.floor(hash(id * 4.1) * WOOD.length)]
      const reach = s => { const [ax, az] = P(s, off), [bx, bz] = P(s, deep); return run(ax, az, bx, bz, 1.4, sideType, sc, 3, true) }
      const d1 = reach(h.z), d0 = h.join ? d1 : reach(h.a), d = Math.min(d0, d1)
      if (d > 8) run(...P(h.a, off + d), ...P(h.z, off + d), 1.4, sideType, sc, 2)
      // Если от забора остались одни ворота или обрывок, двора тут на самом деле нет.
      let total = 0; for (let i = first; i < fences.length; i++) total += Math.hypot(fences[i].x1 - fences[i].x0, fences[i].z1 - fences[i].z0)
      if (total < 16) { fences.length = first; continue }
      for (let i = first; i < fences.length; i++) claim(fences[i])
      // Сад за домом и у забора.
      const n = 1 + Math.floor(hash(id * 6.1) * 3.6)
      for (let i = 0; i < n; i++) {
        const [x, z] = P(h.a + 1.8 + hash(id * 8.3 + i) * (h.z - h.a - 3.6), off + 2.2 + hash(id * 9.7 + i * 3.1) * Math.max(2, d - 3.6))
        if (at(x, z) || at(x + 1.2, z) === 1 || at(x - 1.2, z) === 1 || at(x, z + 1.2) === 1 || at(x, z - 1.2) === 1) continue
        trees.push({ x, z, s: .4 + hash(id * 3.9 + i) * .34, yard: true })
      }
      lots.push({ x: b.cx, z: b.cz, id: b.id })
    }
  }
  // Маска нужна и траве: где земля свободна. Тротуары у больших улиц шире, чем нужно заборам.
  for (const r of map.roads) if (r.c <= 2) for (const side of [-1, 1]) for (let s = 0; s <= r.length; s += 1.5) {
    map.pointOn(r, s, q)
    for (let o = r.w / 2; o < r.w / 2 + (r.c <= 1 ? 3.6 : 1.6); o += 1.2) {
      const x = q.x - q.dz * o * side, z = q.z + q.dx * o * side
      if (!at(x, z)) set(x, z, 2)
    }
  }
  return { fences, trees, lots, open: (x, z) => at(x, z) === 0, block: (x, z) => { if (!at(x, z)) set(x, z, 3) } }
}
