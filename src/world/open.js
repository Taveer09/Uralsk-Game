// Постройки без стен: трибуны, навесы, беседки, заправки. Контуры настоящие, из карты; столбы и колонки расставлены по правилам. Без Three.js.
export const TAG = { 9: 'stand', 10: 'canopy', 11: 'silo' }

// raw.stands → ступени трибун; raw.fuel → [номер здания, название заправки].
export function layOpen(raw, buildings, map) {
  const canopies = buildings.filter(b => b.tag === 'canopy').map(b => {
    const r = b.ring,
      n = r.length / 2,
      big = b.w * b.d > 110,
      inset = big ? .75 : .3,
      posts = [],
      pumps = [],
      fuel = raw.fuel?.find(f => f[0] === b.id)
    const P = i => [r[(i + n) % n * 2], r[(i + n) % n * 2 + 1]]
    const put = (x, z) => {
      if (map.inRing(r, x, z) && !map.onRoad(x, z, .5) && !posts.some(p => Math.hypot(p.x - x, p.z - z) < (big ? 3.2 : 1.4))) posts.push({ x, z, r: big ? .22 : .09 })
    }
    const side = i => {
      const [ax, az] = P(i), [bx, bz] = P(i + 1), l = Math.hypot(bx - ax, bz - az) || 1
      return { ax, az, l, dx: (bx - ax) / l, dz: (bz - az) / l, nx: (bz - az) / l, nz: -(bx - ax) / l }
    }
    for (let i = 0; i < n; i++) {
      const p = side(i - 1), q = side(i), [x, z] = P(i), k = inset / Math.max(.5, 1 + p.nx * q.nx + p.nz * q.nz)
      if (big && Math.min(p.l, q.l) < 3) continue
      put(x - (p.nx + q.nx) * k, z - (p.nz + q.nz) * k)
    }
    if (big) for (let i = 0; i < n; i++) {
      const s = side(i), m = Math.ceil(s.l / 9.5)
      for (let k = 1; k < m; k++) put(s.ax + s.dx * s.l * k / m - s.nx * inset, s.az + s.dz * s.l * k / m - s.nz * inset)
    }
    if (fuel) for (const u of b.w > 22 ? [-.3, 0, .3] : [-.22, .22]) {
      const x = b.cx + Math.cos(b.a) * b.w * u, z = b.cz + Math.sin(b.a) * b.w * u
      if (map.inRing(r, x, z) && !map.onRoad(x, z, 1.2)) pumps.push({ x, z, a: -b.a, r: .75 })
    }
    // Угол навеса выходит на проезд: столб сдвигается к середине, пока не сойдёт с дороги.
    if (posts.length < 4) for (const t of [.12, .24, .36]) for (let i = 0; i < n; i++) { const [x, z] = P(i); put(x + (b.cx - x) * t, z + (b.cz - z) * t) }
    return { b, big, posts, pumps, fuel: fuel ? fuel[1] : null }
  })
  return { canopies, stands: (raw.stands || []).map(s => ({ b: buildings[s.b], riser: s.r / 100, field: [s.f[0] / 10, s.f[1] / 10],
    levels: s.s.map(l => l.map(q => Float32Array.from(q, v => v / 100))) })) }
}
