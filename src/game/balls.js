// Мячи на полях: катятся, отскакивают, залетают в ворота и в кольцо. Чистая физика без Three.js.
const G = 11, clamp = (v, a, b) => Math.max(a, Math.min(b, v))

export function createBalls(map) {
  const { fields, gear, spot, fieldAt } = map.sport, events = [], fl = {}
  const list = fields.filter(f => f.type < 3).map(f => {
    const hoop = f.type === 2, [x, z] = spot(f, 0, hoop ? 1.2 : 0)
    return { f, hoop, r: hoop ? .12 : .11, hx: x, hz: z, x, y: 0, z, vx: 0, vy: 0, vz: 0, gear: gear.filter(g => g.f === f), still: 9, back: 0,
      shot: false, moved: false, turn: 0, tx: 1, tz: 0 }
  })
  const home = b => { b.x = b.hx; b.z = b.hz; b.y = 0; b.vx = b.vy = b.vz = b.back = 0; b.still = 9; b.shot = b.moved = false }
  const wake = b => { b.still = 0; b.moved = true }
  // Отскок от плоскости с нормалью (nx, ny, nz), e — упругость.
  const bounce = (b, nx, ny, nz, e) => {
    const n = b.vx * nx + b.vy * ny + b.vz * nz
    if (n < 0) { b.vx -= nx * n * (1 + e); b.vy -= ny * n * (1 + e); b.vz -= nz * n * (1 + e) }
    return -n
  }

  function sub(b, dt) {
    const c = Math.cos(b.f.a),
      s = Math.sin(b.f.a),
      r = b.r,
      local = () => { const dx = b.x - b.f.x, dz = b.z - b.f.z; return [dx * c + dz * s, dz * c - dx * s] }
    const [u0] = local(), y0 = b.y + r, sp = Math.hypot(b.vx, b.vy, b.vz), drag = b.shot ? 0 : .010 * sp * dt
    b.vy -= G * dt; b.vx -= b.vx * drag; b.vy -= b.vy * drag; b.vz -= b.vz * drag
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt
    map.floorAt(b.x, b.z, Math.max(b.y, y0 - r) + .06, fl)
    if (b.y <= fl.y) {
      b.y = fl.y; b.shot = false
      if (fl.water) { if (!b.back) { b.back = 3; events.push({ type: 'splash', b }) } b.vx *= .96; b.vz *= .96; b.vy = 0 }
      else if (b.vy < -1.1) {
        if (b.vy < -2.5) events.push({ type: 'bounce', b, power: -b.vy })
        b.vy *= b.hoop ? -.74 : -.56
        b.vx *= .93
        b.vz *= .93
      }
      else {
        b.vy = 0
        const v = Math.hypot(b.vx, b.vz), k = v ? Math.max(0, v - (fieldAt(b.x, b.z) && b.hoop ? .9 : 1.7) * dt) / v : 0
        b.vx *= k
        b.vz *= k
      }
    }
    const w = map.collide(b.x, b.z, b.y, b.y + r * 2, r, 0)
    if (w) {
      b.x = w.x
      b.z = w.z
      const p = bounce(b, w.nx, 0, w.nz, w.b.net ? 0 : .5)
      if (w.b.net) { b.vx *= .5; b.vz *= .5 }
      if (p > 2) events.push({ type: w.b.net ? 'net' : 'bounce', b, power: p })
    }
    const q = map.postAt(b.x, b.z, r)
    if (q) { b.x = q.x; b.z = q.z; const p = bounce(b, q.nx, 0, q.nz, .6); if (p > 2) events.push({ type: 'post', b, power: p }) }

    const [u, v] = local(), y = b.y + r
    for (const g of b.gear) {
      const e = g.side, du = (u - g.u) * e, d0 = (u0 - g.u) * e
      if (g.kind === 'goal') {
        if (Math.abs(v) < g.w / 2 && Math.abs(du) < .4) { // перекладина
          const dy = y - g.h, d = Math.hypot(du, dy)
          if (d < r + .055 && d > 1e-4) {
            const nu = du / d * e
            if (bounce(b, nu * c, dy / d, nu * s, .55) > 2) events.push({ type: 'post', b, power: 6 })
            const k = r + .056 - d
            b.x += nu * c * k
            b.z += nu * s * k
            b.y += dy / d * k
          }
        }
        if (!b.back && du > r && du < g.deep && Math.abs(v) < g.w / 2 && y < g.h) { b.back = 2.6; events.push({ type: 'goal', b, g }) }
      } else if (g.kind === 'hoop') {
        const board = -.03 - r // щит: плоскость поперёк поля
        if (Math.abs(v) < .9 + r && y > 2.9 - r && y < 3.95 + r && (d0 <= board + .001) !== (du <= board + .001) && Math.abs(d0) < .5) {
          const n = d0 <= board + .001 ? -e : e
          if (n === -e) {
            const k = du - board
            b.x -= e * c * k
            b.z -= e * s * k
            if (bounce(b, n * c, 0, n * s, .55) > 1.5) events.push({ type: 'post', b, power: 4 })
          }
        }
        const cu = du + .27, h = Math.hypot(cu, v), dy = y - 3.05
        if (y0 >= 3.05 && y < 3.05 && h < .17) { events.push({ type: 'basket', b, g }); b.vx *= .25; b.vz *= .25; b.vy *= .6; b.shot = false }
        else if (h > .165 && h < .4 && Math.abs(dy) < r) {
          const k = .225 / h, pu = cu - cu * k, pv = v - v * k, d = Math.hypot(pu, dy, pv)
          if (d < r && d > 1e-4) {
            const nu = pu / d * e, nv = pv / d, nx = nu * c - nv * s, nz = nu * s + nv * c
            if (bounce(b, nx, dy / d, nz, .45) > 1) events.push({ type: 'post', b, power: 3 })
            const m = r - d
            b.x += nx * m
            b.y += dy / d * m
            b.z += nz * m
            b.shot = false
          }
        }
      }
    }
  }

  // who — кто может задеть мяч: { x, y, z, r, h, vx, vz, up }
  function step(dt, eye, who) {
    for (const b of list) {
      const far = Math.hypot(b.x - eye.x, b.z - eye.z)
      if (far > 160) { if (b.moved) home(b); continue }
      for (const o of who) {
        const dx = b.x - o.x, dz = b.z - o.z, d = Math.hypot(dx, dz), R = o.r + b.r; if (d >= R || b.y > o.y + o.h || b.y + b.r * 2 < o.y) continue
        const nx = d > 1e-3 ? dx / d : 1, nz = d > 1e-3 ? dz / d : 0, into = o.vx * nx + o.vz * nz, now = b.vx * nx + b.vz * nz
        b.x = o.x + nx * (R + .002); b.z = o.z + nz * (R + .002)
        if (into > .3 && now < into * 1.2) {
          const t = Math.min(26, into * 1.2 + .5) - now
          b.vx += nx * t
          b.vz += nz * t
          if (into > 5) { b.vy = Math.max(b.vy, Math.min(4, into * o.up)); events.push({ type: 'touch', b, power: into }) }
        } else if (now < 0) { b.vx -= nx * now * 1.3; b.vz -= nz * now * 1.3 }
        wake(b); b.by = o.me ? 'me' : 'npc'
      }
      if (b.back && (b.back -= dt) <= 0) { home(b); continue }
      if (b.still > .5) { if (b.moved && far > 30 && (b.still += dt) > 12) home(b); continue }
      const v = Math.hypot(b.vx, b.vy, b.vz), n = Math.max(1, Math.ceil(v * dt / .08)); for (let i = 0; i < n; i++) sub(b, dt / n)
      const f = Math.hypot(b.vx, b.vz); if (f > .05) { b.turn += f * dt / b.r; b.tx = b.vz / f; b.tz = -b.vx / f }
      if (f < .05 && Math.abs(b.vy) < .3 && b.y - fl.y < .02) b.still += dt; else b.still = 0
    }
  }
  const near = (P, reach = 1.5) => {
    let best = null, D = reach
    for (const b of list) { const d = Math.hypot(b.x - P.x, b.z - P.z); if (d < D && Math.abs(b.y - P.y) < 1.4 && !b.back) { D = d; best = b } }
    return best
  }
  // Удар ногой туда, куда смотрит камера: чем выше взгляд, тем выше мяч. С разбега сильнее.
  function kick(b, P, lx, lz, pitch, speed) {
    wake(b); b.by = 'me'
    if (!b.hoop) {
      const v = 15 + Math.min(11, speed * .8)
      b.vx = lx * v
      b.vz = lz * v
      b.vy = clamp(3.7 + pitch * 16, .4, 11)
      b.y += .02
      return v
    }
    // Бросок: если смотришь на кольцо, мяч летит в него; издалека, на бегу и мимо прицела точность хуже.
    b.x = P.x + lx * .3; b.z = P.z + lz * .3; b.y = P.y + 2; let aim = null, off = .32
    for (const g of b.gear) if (g.kind === 'hoop') {
      const [x, z] = spot(b.f, g.u - g.side * .27, 0),
        dx = x - b.x,
        dz = z - b.z,
        d = Math.hypot(dx, dz),
        a = Math.atan2(dx * -lz + dz * lx, dx * lx + dz * lz)
      if (d > .4 && d < 17 && Math.abs(a) < Math.abs(off)) { off = a; aim = { dx, dz, d } }
    }
    if (!aim) { b.vx = lx * 7; b.vz = lz * 7; b.vy = clamp(5 + pitch * 9, 1, 10); return 7 }
    const { d } = aim,
      T = .75 + d * .06,
      wild = d * (.010 + Math.min(.05, speed * .008)),
      side = Math.sin(off) * d * -.22 + (Math.random() - .5) * wild,
      long = (Math.random() - .5) * wild,
      ux = aim.dx / d,
      uz = aim.dz / d
    b.vx = (ux * (d + long) + uz * side) / T; b.vz = (uz * (d + long) - ux * side) / T; b.vy = (3.05 - b.r - b.y + .5 * G * T * T) / T; b.shot = true
    return 7
  }
  const shoot = (b, x, z, v, up) => {
    wake(b)
    b.by = 'npc'
    b.vx = x * v
    b.vz = z * v
    b.vy = up
    b.y += .02
    events.push({ type: 'touch', b, power: v * .6 })
  }
  return { list, events, step, near, kick, shoot, home }
}
