// Дворовый футбол: ребята гоняют мяч на поле рядом с героем, к ним можно присоединиться. Только поведение, без Three.js.
export const SHOUT = { join: ['Давай к нам!', 'Ойнайсың ба?', 'Пошли играть!'], goal: ['Гооол!', 'Керемет гол!', 'Красавчик!', 'Вот это удар!'],
  own: ['Гол!', 'Гооол!', 'Бар ғой!'], pass: ['Пас! Пас!', 'Мында бер!', 'Бей!'] }
const pick = a => a[Math.random() * a.length | 0], clamp = (v, a, b) => Math.max(a, Math.min(b, v))

export function createMatch(map, balls, say = () => {}, look = () => ({ tall: 1 })) {
  const S = { ball: null, list: [], bodies: [], score: [0, 0] }, spot = map.sport.spot
  // Играют не на каждом поле, но всегда на одних и тех же.
  const busy = b => !b.hoop && Math.abs(Math.sin(b.f.x * 12.9 + b.f.z * 78.2) * 43758.5) % 1 < .75
  const local = (f, x, z) => { const c = Math.cos(f.a), s = Math.sin(f.a), dx = x - f.x, dz = z - f.z; return [dx * c + dz * s, dz * c - dx * s] }
  // Расстановка: первый в команде — вратарь, остальные по полю. team: 0 атакует вправо, 1 — влево.
  const FORM = [[-.46, 0], [-.22, .22], [-.10, -.2], [-.28, -.24], [-.06, .24]]
  function start(b) {
    const n = b.f.type ? 3 : 5; S.ball = b; S.score = [0, 0]; S.list = []; S.hello = false; S.idle = 0; balls.home(b)
    for (let team = 0; team < 2; team++) for (let i = 0; i < n; i++) {
      const d = team ? -1 : 1, bu = FORM[i][0] * d * b.f.w, bv = FORM[i][1] * b.f.d * d, [x, z] = spot(b.f, bu, bv)
      S.list.push({ team, d, bu, bv, keeper: !i, x, y: 0, z, vx: 0, vz: 0, yaw: Math.atan2(b.x - x, b.z - z), live: true, look: look(team),
        phase: Math.random(), still: Math.random(), moved: 0, clip: 'Stand', prev: null, mix: 0, cool: Math.random(), kick: 0, joy: 0, tall: 1 })
    }
    S.bodies = S.list.map(h => ({ x: 0, y: 0, z: 0, r: h.keeper ? .55 : .26, h: 1.7, vx: 0, vz: 0, up: .08 }))
  }
  const stop = () => { for (const h of S.list) h.live = false; S.ball = null; S.list = []; S.bodies = [] }
  const chaser = [null, null]

  function step(dt, P, car, driving, hour) {
    // Во дворах играют до сумерек, на стадионах с прожекторами — до 23.
    const light = hour > 7 && hour < 21.5, open = f => light || (f.lit && hour > 7 && hour < 23)
    if (S.ball && (Math.hypot(S.ball.f.x - P.x, S.ball.f.z - P.z) > 190 || (!open(S.ball.f) && Math.hypot(S.ball.f.x - P.x, S.ball.f.z - P.z) > 90))) stop()
    if (!S.ball && hour > 7 && hour < 23) {
      let best = null, D = 150
      for (const b of balls.list) { const d = Math.hypot(b.f.x - P.x, b.f.z - P.z); if (d < D && busy(b) && open(b.f)) { D = d; best = b } }
      if (best) start(best)
    }
    const b = S.ball; if (!b) return
    const f = b.f, U = b.gear[1].u * b.gear[1].side, [bu, bv] = local(f, b.x, b.z), out = Math.abs(bu) > f.w / 2 + .3 || Math.abs(bv) > f.d / 2 + .3
    // Мяч застрял или улетел далеко — начинаем с центра.
    const lost = f.type ? 8 : 16
    S.idle = b.still > .4 || out ? S.idle + dt : 0
    if (!b.back && (S.idle > 7 || Math.abs(bu) > f.w / 2 + lost || Math.abs(bv) > f.d / 2 + lost)) { balls.home(b); S.idle = 0 }
    if (!S.hello && !driving && P.y < 2 && Math.hypot(b.x - P.x, b.z - P.z) < 22) {
      S.hello = true
      say(S.list[Math.random() * S.list.length | 0], pick(SHOUT.join), 3)
    }
    for (const t of [0, 1]) {
      let best = null, D = 1e9
      for (const h of S.list) if (h.team === t) {
        const d = Math.hypot(b.x - h.x, b.z - h.z) + (h.keeper ? 5 : 0) - (chaser[t] === h ? 1.2 : 0)
        if (d < D) { D = d; best = h }
      }
      chaser[t] = best
    }
    S.list.forEach((h, i) => {
      const goalU = h.d * U; let tu, tv, top = 3.4
      if (b.back) { tu = h.joy ? null : h.bu; tv = h.bv } else if (h === chaser[h.team]) {
        // Забегаем за мяч так, чтобы бить в сторону чужих ворот; если мяч за полем — возвращаем его.
        const au = out ? 0 : goalU,
          av = out ? 0 : (h.aim ??= (Math.random() - .5) * b.gear[0].w * 1.1),
          l = Math.hypot(au - bu, av - bv) || 1,
          ex = (au - bu) / l,
          ez = (av - bv) / l,
          [hu, hv] = local(f, h.x, h.z),
          dx = hu - bu,
          dz = hv - bv,
          dist = Math.hypot(dx, dz),
          front = dx * ex + dz * ez
        top = 5.6
        if (front > -.15 && dist < 2.2) {
          const s = dx * -ez + dz * ex >= 0 ? 1 : -1
          tu = bu - ex * .7 - ez * s * .9
          tv = bv - ez * .7 + ex * s * .9
        } else {
          tu = bu - ex * .25
          tv = bv - ez * .25
        }
        h.cool -= dt
        if (dist < .72 && h.cool <= 0 && b.y < 1 && front < .25) {
          const near = l < Math.min(24, f.w * .5),
            mates = S.list.filter(o => o.team === h.team && o !== h && !o.keeper && (local(f, o.x, o.z)[0] - hu) * h.d > 1),
            mate = !near && !out && mates.length && Math.random() < .5 ? pick(mates) : null
          let kx = ex, kz = ez, v = near ? 11 + Math.random() * 5 : 6 + Math.random() * 2.5, up = near ? .8 + Math.random() * 2.6 : .3
          if (mate) {
            const [mu, mv] = local(f, mate.x, mate.z), m = Math.hypot(mu - bu, mv - bv) || 1
            kx = (mu - bu) / m
            kz = (mv - bv) / m
            v = Math.min(15, Math.sqrt(3.6 * m) + 2.5)
            if (Math.random() < .15) say(mate, pick(SHOUT.pass), 1.4)
          }
          const c = Math.cos(f.a), s = Math.sin(f.a)
          balls.shoot(b, kx * c - kz * s, kx * s + kz * c, v, up, h)
          h.cool = .7 + Math.random() * .5
          h.kick = .34
          h.aim = undefined
        }
      } else if (h.keeper) {
        tu = -h.d * (U - 1)
        tv = clamp(bv * .35, -b.gear[0].w * .42, b.gear[0].w * .42)
        top = 4
      } else {
        tu = clamp(h.bu + (bu - h.bu) * .55 + h.d * f.w * .06, -f.w / 2 + 1, f.w / 2 - 1)
        tv = clamp(h.bv + bv * .35, -f.d / 2 + 1, f.d / 2 - 1)
      }
      let wx = 0, wz = 0
      if (tu !== null && tu !== undefined) {
        const [x, z] = spot(f, tu, tv),
          dx = x - h.x,
          dz = z - h.z,
          d = Math.hypot(dx, dz),
          v = d < .3 && h !== chaser[h.team] ? 0 : Math.min(top, .6 + d * 1.4)
        if (d > .01) { wx = dx / d * v; wz = dz / d * v }
      }
      const k = 1 - Math.exp(-6 * dt); h.vx += (wx - h.vx) * k; h.vz += (wz - h.vz) * k
      // Не толкаются друг с другом и с героем, от машины отскакивают.
      const apart = (x, z, R, w) => {
        const dx = h.x - x, dz = h.z - z, d = Math.hypot(dx, dz)
        if (d < R && d > 1e-3) { h.x += dx / d * (R - d) * w; h.z += dz / d * (R - d) * w }
      }
      for (const o of S.list) if (o !== h) apart(o.x, o.z, .75, .4)
      if (!driving && P.y < 1.5) apart(P.x, P.z, .8, 1)
      const cs = Math.hypot(car.vx, car.vz); apart(car.x, car.z, 2.1 + Math.min(3, cs * .15), Math.min(1, dt * (6 + cs)))
      let nx = h.x + h.vx * dt, nz = h.z + h.vz * dt
      const c = map.collide(nx, nz, .2, 1.6, .28, .1)
      if (c) { nx = c.x; nz = c.z }
      const q = map.postAt(nx, nz, .28)
      if (q) { nx = q.x; nz = q.z }
      const m = Math.hypot(nx - h.x, nz - h.z) / Math.max(dt, .001); h.x = nx; h.z = nz; h.moved += (m - h.moved) * Math.min(1, dt * 8)
      h.kick = Math.max(0, h.kick - dt); h.joy = Math.max(0, h.joy - dt)
      const want = h.moved > .5 ? Math.atan2(h.vx, h.vz) : Math.atan2(b.x - h.x, b.z - h.z)
      h.yaw += Math.atan2(Math.sin(want - h.yaw), Math.cos(want - h.yaw)) * Math.min(1, dt * 8)
      const clip = h.kick > 0 ? 'Kick' : h.joy > 0 ? 'Wave' : h.moved > 2.4 ? 'Jog_Fwd_Loop' : h.moved > .4 ? 'Walk_Loop' : 'Stand'
      if (clip !== h.clip) { h.prev = h.clip; h.clip = clip; h.mix = 1 }
      h.mix = Math.max(0, h.mix - dt * 6)
      h.phase += dt * h.moved / (h.moved > 2.4 ? 3.4 : 1.75)
      h.still += dt * .37
      Object.assign(S.bodies[i], { x: h.x, z: h.z, vx: h.vx, vz: h.vz })
    })
  }
  // Забили: кто забил — радуется. Возвращает true, если гол забил герой.
  function scored(b, g) {
    if (b !== S.ball) return
    const mine = b.by === 'me', team = g.side > 0 ? 0 : 1; S.score[team]++
    const fans = S.list.filter(h => mine || h.team === team); for (const h of fans) h.joy = 1.2 + Math.random() * 1.2
    if (fans.length) say(pick(fans), pick(mine ? SHOUT.goal : SHOUT.own), 2.2)
  }
  return { S, step, scored, stop, busy, time: (h, c) => c === 'Kick' ? 1 - h.kick / .34 - 1e-3 : /Walk|Jog/.test(c) ? h.phase : h.still }
}
