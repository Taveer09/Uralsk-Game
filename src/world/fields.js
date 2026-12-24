// Спортивные поля: место, размер и поворот из карты. Без Three.js.
// type: 0 стадион, 1 школьное или дворовое футбольное, 2 баскетбол, 3 волейбол, 4 теннис.
export function layFields(raw) {
  const fields = (raw.fields || []).map(([type, x, z, w, d, a]) => ({ type, x: x / 10, z: z / 10, w: w / 10, d: d / 10, a: a / 1000 }))
  const spot = (f, u, v) => { const c = Math.cos(f.a), s = Math.sin(f.a); return [f.x + u * c - v * s, f.z + u * s + v * c] }
  const cell = 60, grid = new Map(), key = (i, j) => i * 4096 + j
  for (const f of fields) { const R = Math.hypot(f.w, f.d) / 2 + 2; for (let i = Math.floor((f.x - R) / cell); i <= (f.x + R) / cell; i++) for (let j = Math.floor((f.z - R) / cell); j <= (f.z + R) / cell; j++) { const k = key(i, j); (grid.get(k) || grid.set(k, []).get(k)).push(f) } }
  // Поле, на котором (или ближе pad метров к которому) лежит точка.
  const fieldAt = (x, z, pad = 0) => (grid.get(key(Math.floor(x / cell), Math.floor(z / cell))) || []).find(f => { const c = Math.cos(f.a), s = Math.sin(f.a), dx = x - f.x, dz = z - f.z; return Math.abs(dx * c + dz * s) < f.w / 2 + pad && Math.abs(dz * c - dx * s) < f.d / 2 + pad }) || null
  // Ворота, кольца и стойки сеток: v — поперёк поля, side — у какого края.
  const gear = [], posts = [], nets = []
  for (const f of fields) {
    const m = margin(f), at = (u, v, r) => { const [x, z] = spot(f, u, v); posts.push({ x, z, r }) }
    if (f.type < 2) for (const side of [-1, 1]) { const w = f.type ? f.w > 40 ? 5 : 3 : 7.32, h = f.type ? 2 : 2.44, u = side * (f.w / 2 - m); gear.push({ kind: 'goal', f, side, u, w, h, deep: f.type ? 1 : 1.8 }); at(u, w / 2, .07); at(u, -w / 2, .07)
      const B = u + side * (f.type ? 1 : 1.8), net = (u0, v0, u1, v1, h) => { const [x0, z0] = spot(f, u0, v0), [x1, z1] = spot(f, u1, v1); nets.push({ x0, z0, x1, z1, h, net: true }) }; net(B, -w / 2, B, w / 2, h * .9); net(u, -w / 2, B, -w / 2, h * .9); net(u, w / 2, B, w / 2, h * .9) }
    else if (f.type === 2) for (const side of [-1, 1]) { gear.push({ kind: 'hoop', f, side, u: side * (f.w / 2 - m - 1.2) }); at(side * (f.w / 2 - m + .5), 0, .1) }
    else { const half = f.type === 3 ? 4.9 : 6.4; gear.push({ kind: 'net', f, half, h: f.type === 3 ? 2.43 : 1.05, drop: f.type === 3 ? 1 : 1 }); at(0, half, .06); at(0, -half, .06) }
  }
  return { fields, spot, fieldAt, gear, posts, nets }
}
// Отступ линии от края поля.
export const margin = f => f.type === 0 ? 2.5 : f.type === 1 ? 1.1 : 1.6
