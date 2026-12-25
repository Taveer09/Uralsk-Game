// Стоянки: разметка мест на настоящих парковках из OSM. Сами контуры с карты, а расстановка мест расчётная.
// Модуль без Three.js: раскладку проверяют тесты.
const W = 2.6, D = 5, AISLE = 6.2

// Есть ли рядом с точкой что-то из списка: быстрый поиск по клеткам.
export function finder(list, cell = 8) {
  const grid = new Map()
  for (const d of list) { const k = Math.floor(d.x / cell) + ':' + Math.floor(d.z / cell); (grid.get(k) || grid.set(k, []).get(k)).push(d) }
  return (x, z, r) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const d of grid.get((Math.floor(x / cell) + i) + ':' + (Math.floor(z / cell) + j)) || []) if (Math.hypot(d.x - x, d.z - z) < r) return true
    return false
  }
}

export function layParking(map, doors = []) {
  const lots = [], area = (map.raw.areas || []).find(a => a.k === 5); if (!area) return { lots, stalls: [] }
  const { v, i: idx } = area, X = k => v[k * 2] / 10, Z = k => v[k * 2 + 1] / 10
  // Треугольники одной площадки собираем по общим вершинам.
  const id = new Map(), up = [], find = a => { while (up[a] !== a) a = up[a] = up[up[a]]; return a }
  const node = k => {
    const s = v[k * 2] + ':' + v[k * 2 + 1]
    let n = id.get(s)
    if (n === undefined) { id.set(s, n = up.length); up.push(n) }
    return n
  }
  for (let t = 0; t < idx.length; t += 3) {
    const a = node(idx[t]), b = node(idx[t + 1]), c = node(idx[t + 2])
    up[find(a)] = find(b)
    up[find(b)] = find(c)
  }
  const groups = new Map()
  for (let t = 0; t < idx.length; t += 3) {
    const g = find(node(idx[t])), T = [0, 1, 2].map(k => [X(idx[t + k]), Z(idx[t + k])]);
    (groups.get(g) || groups.set(g, []).get(g)).push(T)
  }
  const atDoor = finder(doors), atTree = finder(map.trees)

  for (const T of groups.values()) {
    const inside = (x, z) => T.some(([a, b, c]) => {
      const s = (p, q) => (q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0]), i = s(a, b), j = s(b, c), k = s(c, a)
      return (i >= 0 && j >= 0 && k >= 0) || (i <= 0 && j <= 0 && k <= 0)
    })
    // Главное направление — по самым длинным сторонам контура (внутренние рёбра встречаются дважды).
    const edges = new Map()
    for (const t of T) for (let k = 0; k < 3; k++) {
      const p = t[k], q = t[(k + 1) % 3], key = [p.join(), q.join()].sort().join('|')
      edges.has(key) ? edges.get(key).n++ : edges.set(key, { p, q, n: 1 })
    }
    const turn = new Float64Array(90)
    for (const { p, q, n } of edges.values()) if (n === 1) {
      const dx = q[0] - p[0], dz = q[1] - p[1], a = ((Math.round(Math.atan2(dz, dx) * 57.29578) % 90) + 90) % 90
      turn[a] += Math.hypot(dx, dz)
    }
    let top = 0
    for (let a = 1; a < 90; a++) if (turn[a] + turn[(a + 89) % 90] * .5 + turn[(a + 1) % 90] * .5 > turn[top] + turn[(top + 89) % 90] * .5 + turn[(top + 1) % 90] * .5) top = a
    let best = []
    for (const a of [top / 57.29578, top / 57.29578 + Math.PI / 2]) {
      const ux = Math.cos(a), uz = Math.sin(a), nx = -uz, nz = ux; let u0 = 1e9, u1 = -1e9, n0 = 1e9, n1 = -1e9
      for (const t of T) for (const [x, z] of t) {
        const u = x * ux + z * uz, n = x * nx + z * nz
        u0 = Math.min(u0, u)
        u1 = Math.max(u1, u)
        n0 = Math.min(n0, n)
        n1 = Math.max(n1, n)
      }
      // Ряд у края, проезд, два ряда спина к спине, проезд и так далее.
      const rows = []
      let s = n0 + .35
      rows.push([s, 1])
      s += D + AISLE
      while (s + D < n1) { rows.push([s, -1]); if (s + D * 2 < n1) rows.push([s + D, 1]); s += D * 2 + AISLE }
      const out = []
      for (const [r, face] of rows) for (let u = u0 + .5; u + W < u1; u += W) {
        const at = (du, dn) => [(u + du) * ux + (r + dn) * nx, (u + du) * uz + (r + dn) * nz]
        if (![[.1, .1], [W - .1, .1], [.1, D - .1], [W - .1, D - .1], [W / 2, D / 2]].every(p => inside(...at(...p)))) continue
        const [x, z] = at(W / 2, D / 2)
        if (atDoor(x, z, 5) || atTree(x, z, 2.7) || map.isWater(x, z) || map.collide(x, z, .3, 1.5, 1.7, .1) || map.query(x, z, x, z).some(b => map.inRing(b.ring, x, z))) continue
        const road = map.nearestRoad(x, z, 12); if (road && road.d < road.road.w / 2 + 2.7) continue
        // Нос к проезду или от него — решит тот, кто ставит машины. yaw смотрит к проезду.
        out.push({ x, z, yaw: Math.atan2(nx * face, nz * face), row: rows.findIndex(k => k[0] === r), u })
      }
      if (out.length > best.length) best = out
    }
    if (best.length >= 4) lots.push(best)
  }
  return { lots, stalls: lots.flat() }
}
