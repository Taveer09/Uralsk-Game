// Кратчайший путь по настоящим улицам: для навигатора, гонок и поездок. Без Three.js.
export function createRouter(map) {
  const ids = new Map(), adj = [], ends = new Map(), COST = [1, 1, 1.05, 1.35]
  const node = (x, z) => {
    const k = `${Math.round(x * 10)}:${Math.round(z * 10)}`
    let i = ids.get(k)
    if (i === undefined) { ids.set(k, i = adj.length); adj.push([]) }
    return i
  }
  const ok = r => r.c <= 3
  // Улица разрезана перекрёстками на участки. Против одностороннего движения можно, но втрое «дороже».
  for (const r of map.roads) {
    if (!ok(r)) continue
    const cut = [0, ...r.turns.map(t => t.s), r.length], q = {}, list = cut.map(s => { map.pointOn(r, s, q); return node(q.x, q.z) })
    ends.set(r, { cut, list })
    for (let i = 1; i < cut.length; i++) {
      const a = list[i - 1], b = list[i], w = (cut[i] - cut[i - 1]) * COST[r.c]
      adj[a].push({ to: b, w, r, s0: cut[i - 1], s1: cut[i] })
      adj[b].push({ to: a, w: w * (r.one ? 3 : 1), r, s0: cut[i], s1: cut[i - 1] })
    }
  }
  const part = n => {
    const { cut, list } = ends.get(n.road)
    let i = 1
    while (i < cut.length - 1 && cut[i] < n.s) i++
    return { s0: cut[i - 1], s1: cut[i], a: list[i - 1], b: list[i], k: COST[n.road.c], one: n.road.one ? 3 : 1 }
  }
  // Часть дороги от s0 до s1 точками.
  function piece(r, s0, s1, out) {
    const q = map.pointOn(r, s0, {}); out.push(q.x, q.z)
    if (s1 >= s0) { for (let i = 0; i < r.n; i++) if (r.len[i] > s0 + .5 && r.len[i] < s1 - .5) out.push(r.p[i * 2], r.p[i * 2 + 1]) }
    else for (let i = r.n - 1; i >= 0; i--) if (r.len[i] < s0 - .5 && r.len[i] > s1 + .5) out.push(r.p[i * 2], r.p[i * 2 + 1])
    map.pointOn(r, s1, q); out.push(q.x, q.z)
  }
  const measure = p => { let l = 0; for (let i = 2; i < p.length; i += 2) l += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return l }
  function route(ax, az, bx, bz, reach = 160) {
    const A = map.nearestRoad(ax, az, reach, ok), B = map.nearestRoad(bx, bz, reach, ok); if (!A || !B) return null
    const p = []
    const u = part(A), v = part(B)
    if (A.road === B.road && u.a === v.a && u.b === v.b) { piece(A.road, A.s, B.s, p); return { p, length: measure(p) } }
    const dist = new Float64Array(adj.length).fill(Infinity), from = new Array(adj.length), heap = []
    const push = (d, i) => {
      let k = heap.length
      heap.push([d, i])
      while (k) { const q = k - 1 >> 1; if (heap[q][0] <= heap[k][0]) break; [heap[q], heap[k]] = [heap[k], heap[q]]; k = q }
    }
    const pop = () => {
      const top = heap[0], last = heap.pop()
      if (heap.length) {
        heap[0] = last
        let k = 0
        for (;;) {
          let m = k
          for (const c of [k * 2 + 1, k * 2 + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c
          if (m === k) break;
          [heap[m], heap[k]] = [heap[k], heap[m]]
          k = m
        }
      }
      return top
    }
    dist[u.a] = (A.s - u.s0) * u.k * u.one; push(dist[u.a], u.a); const d1 = (u.s1 - A.s) * u.k; if (d1 < dist[u.b]) { dist[u.b] = d1; push(d1, u.b) }
    const da = dist[u.a], b0 = (B.s - v.s0) * v.k, b1 = (v.s1 - B.s) * v.k * v.one
    let best = Infinity, end = -1
    while (heap.length) {
      const [d, i] = pop(); if (d > dist[i]) continue; if (d >= best) break
      if (i === v.a && d + b0 < best) { best = d + b0; end = 0 }
      if (i === v.b && d + b1 < best) { best = d + b1; end = 1 }
      for (const e of adj[i]) { const n = d + e.w; if (n < dist[e.to]) { dist[e.to] = n; from[e.to] = { i, e }; push(n, e.to) } }
    }
    if (end < 0) return null
    const back = []; let i = end ? v.b : v.a; while (from[i]) { back.push(from[i].e); i = from[i].i }
    piece(A.road, A.s, i === u.a && !(u.a === u.b && da === d1) ? u.s0 : u.s1, p)
    for (const e of back.reverse()) piece(e.r, e.s0, e.s1, p)
    piece(B.road, end ? v.s1 : v.s0, B.s, p)
    const out = [p[0], p[1]]
    for (let k = 2; k < p.length; k += 2) if (Math.hypot(p[k] - out[out.length - 2], p[k + 1] - out[out.length - 1]) > .6) out.push(p[k], p[k + 1])
    return { p: out, length: measure(out) }
  }
  return { route }
}

// Точка на ломаной на расстоянии s от начала и направление в ней.
export function along(p, s, out = {}) {
  let i = 2; for (; i < p.length - 2; i += 2) { const l = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); if (s <= l) break; s -= l }
  const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], l = Math.hypot(dx, dz) || 1, t = Math.max(0, Math.min(1, s / l))
  return Object.assign(out, { x: p[i - 2] + dx * t, z: p[i - 1] + dz * t, dx: dx / l, dz: dz / l })
}
