// Спортивные поля: место, размер и поворот из карты. Без Three.js.
// type: 0 стадион, 1 школьное или дворовое футбольное, 2 баскетбол, 3 волейбол, 4 теннис, 6 скейт-парк, 7 тренажёры.
// Мачты с прожекторами: у стадиона светят на поле, в парке — вокруг себя.
export function floodSpots(map) {
  const out = [], rgb = '236,240,255'
  for (const t of map.towers) if (t.kind === 'light') {
    const f = map.sport.fields.find(f => Math.hypot(f.x - t.x, f.z - t.z) < 105)
    if (f) {
      f.lit = true
      out.push({ x: f.x + (t.x - f.x) * .5, z: f.z + (t.z - f.z) * .5, r: 66, rgb, a: .5 }, { x: t.x, z: t.z, r: 26, rgb, a: .3 })
    } else out.push({ x: t.x, z: t.z, r: 24, rgb, a: .6 })
  }
  return out
}

export function layFields(raw) {
  const fields = (raw.fields || []).map(([type, x, z, w, d, a]) => ({ type, x: x / 10, z: z / 10, w: w / 10, d: d / 10, a: a / 1000 }))
  const spot = (f, u, v) => { const c = Math.cos(f.a), s = Math.sin(f.a); return [f.x + u * c - v * s, f.z + u * s + v * c] }
  const cell = 60, grid = new Map(), key = (i, j) => i * 4096 + j
  for (const f of fields) {
    const R = Math.hypot(f.w, f.d) / 2 + 2
    for (let i = Math.floor((f.x - R) / cell); i <= (f.x + R) / cell; i++) for (let j = Math.floor((f.z - R) / cell); j <= (f.z + R) / cell; j++) {
      const k = key(i, j);
      (grid.get(k) || grid.set(k, []).get(k)).push(f)
    }
  }
  // Поле, на котором (или ближе pad метров к которому) лежит точка.
  const fieldAt = (x, z, pad = 0) => (grid.get(key(Math.floor(x / cell), Math.floor(z / cell))) || []).find(f => {
    const c = Math.cos(f.a), s = Math.sin(f.a), dx = x - f.x, dz = z - f.z
    return Math.abs(dx * c + dz * s) < f.w / 2 + pad && Math.abs(dz * c - dx * s) < f.d / 2 + pad
  }) || null
  // Ворота, кольца и стойки сеток: v — поперёк поля, side — у какого края.
  const gear = [], posts = [], nets = [], ramps = []
  for (const f of fields) {
    const m = margin(f), at = (u, v, r) => { const [x, z] = spot(f, u, v); posts.push({ x, z, r }) }
    if (f.type < 2) for (const side of [-1, 1]) { const w = f.type ? f.w > 40 ? 5 : 3 : 7.32, h = f.type ? 2 : 2.44, u = side * (f.w / 2 - m)
      gear.push({ kind: 'goal', f, side, u, w, h, deep: f.type ? 1 : 1.8 })
      at(u, w / 2, .07)
      at(u, -w / 2, .07)
      const B = u + side * (f.type ? 1 : 1.8),
        net = (u0, v0, u1, v1, h) => { const [x0, z0] = spot(f, u0, v0), [x1, z1] = spot(f, u1, v1); nets.push({ x0, z0, x1, z1, h, net: true }) }
      net(B, -w / 2, B, w / 2, h * .9)
      net(u, -w / 2, B, -w / 2, h * .9)
      net(u, w / 2, B, w / 2, h * .9) }
    else if (f.type === 2) for (const side of [-1, 1]) {
      gear.push({ kind: 'hoop', f, side, u: side * (f.w / 2 - m - 1.2) })
      at(side * (f.w / 2 - m + .5), 0, .1)
    }
    else if (f.type === 6) {
      // Два радиуса лицом друг к другу, горка между ними, бокс и перила по бокам. Всё твёрдое: можно забежать и заехать.
      const put = (kind, u, v, w, d, h, run, turn = 0) => {
        const [x, z] = spot(f, u, v), r = { kind, f, x, z, a: f.a + turn, w, d, h, run, R: Math.hypot(w, d) / 2 }
        ramps.push(r)
        gear.push({ kind: 'ramp', f, r })
      }
      const U = f.w / 2 - 2.6, V = f.d * .33; put('quarter', U, 0, 3.4, f.d * .5, 1.5, 2.1); put('quarter', -U, 0, 3.4, f.d * .5, 1.5, 2.1, Math.PI)
      put('hill', 0, 0, 7.6, 3.6, .75, 2.8); put('box', 0, V, 4, .7, .4, 0); gear.push({ kind: 'rail', f, v: -V, l: 4.6 })
    } else if (f.type === 7) { gear.push({ kind: 'gym', f }); for (const [u, v] of gymPosts(f)) at(u, v, .05) }
    else {
      const half = f.type === 3 ? 4.9 : 6.4
      gear.push({ kind: 'net', f, half, h: f.type === 3 ? 2.43 : 1.05, drop: 1 })
      at(0, half, .06)
      at(0, -half, .06)
    }
  }
  return { fields, spot, fieldAt, gear, posts, nets, ramps }
}
// Стойки: ряд турников, рукоход и брусья.
export const gymPosts = f => {
  const V = f.d * .26
  return [[-4.6, -V], [-3.1, -V], [-1.6, -V], [-.1, -V], [-4.6, V - .55], [-4.6, V + .55], [-.6, V - .55], [-.6, V + .55], [2.2, V - .3],
    [2.2, V + .3], [4.2, V - .3], [4.2, V + .3], [2.4, -V], [3.4, -V]]
}
// Где стоят люди у рамп и турников: место, куда смотрят (u, v) и чем заняты.
export const hangouts = f => { const D = f.d / 2, V = f.d * .26; return f.type === 6
  ? [[-4.9, D - 1.5, -3.9, D - 1.5, 'TalkL'], [-3.85, D - 1.5, -4.9, D - 1.5, 'TalkR'], [5.4, D - 2.2, 0, 0, 'Phone'], [4.6, 1.6 - D, 0, 0, 'Fold'], [-5.6, 2.2 - D, 0, 0, 'Stand']]
  : [[-2.3, 1.1 - V, -2.3, -V, 'Fold'], [.5, 0, 1.55, 0, 'TalkL'], [1.55, 0, .5, 0, 'TalkR'], [5.6, .4, 3, V, 'Phone']] }
// Высота рампы над точкой или null, если точка не на ней.
export function rampAt(r, x, z) {
  const dx = x - r.x, dz = z - r.z; if (Math.abs(dx) > r.R || Math.abs(dz) > r.R) return null
  const c = Math.cos(r.a), s = Math.sin(r.a), u = dx * c + dz * s, v = dz * c - dx * s
  return Math.abs(u) > r.w / 2 || Math.abs(v) > r.d / 2 ? null : rampH(r, u)
}
// До какого места (u) можно въехать, если колесо берёт высоту h. Для бокса такого места нет.
export function rampStop(r, u, h) {
  if (r.kind === 'box') return null
  if (r.kind === 'hill') return Math.sign(u || 1) * (r.w / 2 - r.run * h / r.h)
  const R = (r.run * r.run + r.h * r.h) / 2 / r.h; return Math.sqrt(Math.max(0, R * R - (R - h) ** 2)) - r.w / 2
}
// Радиус поднимается дугой к задней стенке, горка — ровно с двух сторон, бокс плоский.
export function rampH(r, u) {
  if (r.kind === 'box') return r.h
  if (r.kind === 'hill') return r.h * Math.min(1, (r.w / 2 - Math.abs(u)) / r.run)
  const q = Math.min(r.run, u + r.w / 2), R = (r.run * r.run + r.h * r.h) / 2 / r.h; return R - Math.sqrt(Math.max(0, R * R - q * q))
}
// Отступ линии от края поля.
export const margin = f => f.type === 0 ? 2.5 : f.type === 1 ? 1.1 : 1.6
