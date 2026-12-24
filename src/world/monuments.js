// Памятники: сколько места занимают и куда смотрят. Места и названия из карты, без Three.js.
// [ширина, глубина, высота препятствия]
export const SIZE = {
  man: [1.7, 1.7, 5.4], bust: [.95, .95, 2.6], obelisk: [1.8, 1.8, 6], stone: [3, .9, 2.6], rock: [2.2, 1.5, 1.9], pair: [3.6, 2, 5],
    duo: [5.4, 3.4, 13], rider: [3, 5, 11], wall: [16, 1, 3.2],
  fish: [1.6, 1.2, 3.4], emblem: [2.6, .9, 3], clock: [.5, .5, 4.4], spring: [1.8, 1.8, 4], dragon: [3.2, 3, 3.6], gnome: [.8, .8, 1.7], oak: [1, 1, 4], ball: [1.5, 1.4, 1.6], turtle: [1.7, 2.6, 1.3],
  bmp: [3, 6.6, 2.1], gun: [1.9, 5.2, 1.3], katyusha: [2.4, 6.6, 3], torpedo: [2.3, 6.2, 2.6]
}
export const WALL = 2.6 // высота мемориальной стены с именами, м
export const spin = (m, x, z) => [m.x + x * Math.cos(m.a) + z * Math.sin(m.a), m.z - x * Math.sin(m.a) + z * Math.cos(m.a)]

// Точка ближе pad метров к памятнику?
export function clearOf(m, x, z, pad) {
  if (m.kind === 'stele') return Math.hypot(m.x - x, m.z - z) < 9 + pad
  if (m.kind === 'names') return m.rings.some(r => {
    let inside = false
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [ax, az] = r[j],
        [bx, bz] = r[i],
        dx = bx - ax,
        dz = bz - az,
        t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
      if (Math.hypot(ax + dx * t - x, az + dz * t - z) < pad) return true
      if ((az > z) !== (bz > z) && x < ax + (z - az) / dz * dx) inside = !inside
    }
    return inside
  })
  const c = Math.cos(m.a), s = Math.sin(m.a), dx = x - m.x, dz = z - m.z, [w, d] = SIZE[m.kind]
  return Math.abs(dx * c - dz * s) < w / 2 + pad && Math.abs(dx * s + dz * c) < d / 2 + pad
}

// raw → { kind, name, x, z, a, h, rings }. Лицом к ближайшей улице или дорожке; с дорожки отодвигаем.
export function placeMonuments(raw, nearestRoad) {
  const list = (raw || []).map(r => {
    const m = { kind: r.k, name: r.n, x: r.x / 10, z: r.z / 10, a: 0, h: r.h / 10, rings: (r.r || []).map(q => q.map(p => [p[0] / 10, p[1] / 10])) }
    if (m.kind === 'names') {
      m.h = WALL
      m.rings = m.rings.map(q => q.reduce((s, p, i) => {
        const o = q[(i + 1) % q.length]
        return s + p[0] * o[1] - o[0] * p[1]
      }, 0) > 0 ? q : [...q].reverse())
    }
    if (m.rings.length) return m
    const [w, d] = SIZE[m.kind], R = Math.hypot(w, d) / 2 + .5
    for (let k = 0; k < 4; k++) {
      const n = nearestRoad(m.x, m.z, 30); if (!n || n.d >= n.road.w / 2 + R) break
      const l = n.d || 1, ux = n.d > .05 ? (m.x - n.x) / l : -n.dz, uz = n.d > .05 ? (m.z - n.z) / l : n.dx, move = n.road.w / 2 + R + .05 - n.d
      m.x += ux * move; m.z += uz * move
    }
    const to = nearestRoad(m.x, m.z, 70, q => q.c < 3) || nearestRoad(m.x, m.z, 60)
    if (to) m.a = Math.atan2(to.x - m.x, to.z - m.z)
    return m
  })
  // Военная техника стоит рядами: каждый экспонат поперёк ряда, лицом внутрь площадки.
  const show = list.filter(m => /^(bmp|gun|katyusha|torpedo)$/.test(m.kind)),
    cx = show.reduce((s, m) => s + m.x, 0) / show.length,
    cz = show.reduce((s, m) => s + m.z, 0) / show.length
  for (const m of show) {
    const o = show.filter(q => q !== m).sort((p, q) => Math.hypot(p.x - m.x, p.z - m.z) - Math.hypot(q.x - m.x, q.z - m.z))[0],
      dx = o.x - m.x,
      dz = o.z - m.z,
      k = Math.sign(-dz * (cx - m.x) + dx * (cz - m.z)) || 1
    m.a = Math.atan2(-dz * k, dx * k)
  }
  return list
}
