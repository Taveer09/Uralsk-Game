// Движение героя: бег, прыжок, лазание, паутина, полёт, вода.
// Чистая физика без Three.js. Идея кандидатов для паутины и «рывка» при отпускании
// подсмотрена в Swingverse (MIT, © Jake Fitzgerald), код написан заново под низкий город.

export const TUNE = {
  gravity: 23, run: 7.5, sprint: 16, jump: 9.5, airAccel: 13, airMax: 60,
  climb: 7, climbFast: 13,
  fly: 27, flyBoost: 92, flyAccel: 2.6, flyBoostAccel: 1.9,
  reach: 85, past: 1, low: 9, lift: 2.5, pivot: 14, zipSpeed: 40, swingPump: 12, radius: .42, height: 1.8
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt))

export function createMotor(map) {
  const p = { x: 0, y: 0, z: 0 }, v = { x: 0, y: 0, z: 0 }
  const S = {
    p, v, mode: 'ground', yaw: 0, heading: 0, web: null, floor: 0, water: false, onRoof: null, wall: null,
    airTime: 0, modeTime: 0, speed: 0, events: [], coyote: 0, edge: false, hand: 1
  }
  const floor = {}, hooks = [], houses = []
  let push = 0, webCooldown = 0, wallLock = 0
  const emit = (type, power = 0) => S.events.push({ type, power, x: p.x, y: p.y, z: p.z })
  const mode = m => { if (S.mode !== m) { S.mode = m; S.modeTime = 0 } }

  function place(x, y, z, yaw = 0) {
    p.x = x; p.y = y; p.z = z; v.x = v.y = v.z = 0
    S.yaw = S.heading = yaw; S.web = null; S.wall = null; mode('air')
    map.floorAt(x, z, y + .5, floor); S.floor = floor.y
    if (y - floor.y < .3) { p.y = floor.y; mode('ground') }
  }

  // ---------- выбор точки для паутины ----------
  // fx, fz — куда смотрит камера, pitch — наклон взгляда вверх.
  function findAnchor(fx, fz, pitch) {
    const oy = p.y + 1.4, ground = S.floor
    let best = null
    const offer = (x, y, z, kind, bias = 0) => {
      const dx = x - p.x, dy = y - oy, dz = z - p.z, flat = Math.hypot(dx, dz), d = Math.hypot(flat, dy)
      if (d > TUNE.reach || d < 7) return
      const ahead = dx * fx + dz * fz, side = dx * -fz + dz * fx
      if (ahead < 4 || Math.abs(side) > ahead * 1.5 + 5) return
      // Город невысокий: фонарь или дерево чуть выше героя тоже годится, тогда точка вращения поднята над ним.
      // Точка немного ниже героя, пока он не летит вверх, — это нырок: провалился под неё и вынырнул дальше.
      const high = y - ground > 15 && dy > 7, dive = dy <= .8 && dy > -TUNE.low && y - ground > 4.5 && v.y < 6, swing = high || dy > .8 || dive
      // Для качания хороша точка впереди, чуть сбоку и выше; для рогатки — просто впереди.
      const want = swing ? 24 : 34
      let cost = ((ahead - want) / 15) ** 2 + (side / 13) ** 2 + bias
      if (high) cost += ((dy - 24) / 22) ** 2 - 1.6
      else if (dive) cost += .35 - dy * .05
      else if (swing) cost += .1 - dy * .03
      else cost += Math.max(0, -dy - 6) / 14 + 1.1
      const aim = Math.atan2(dy, flat) - pitch
      cost += aim * aim * .8
      if (!best || cost < best.cost) {
        const l = d - .6, t = map.cast(p.x, oy, p.z, dx / d, dy / d, dz / d, l, false)
        if (t < l - 1.2) return
        best = { cost, x, y, z, kind, swing, dive, py: high ? y : dive ? Math.max(y + TUNE.lift, ground + TUNE.pivot) : Math.max(y, ground + 19, oy + 9) }
      }
    }
    for (const h of map.hooksNear(p.x + fx * 30, p.z + fz * 30, 52, hooks)) offer(h.x, h.y, h.z, h.kind, h.kind === 'tree' ? .35 : 0)
    const cx = p.x + fx * 32, cz = p.z + fz * 32
    for (const b of map.query(cx - 46, cz - 46, cx + 46, cz + 46, houses)) {
      if (b.eave < 4 || b.kind === 3) continue
      for (let i = 0; i < b.ring.length; i += 2) offer(b.ring[i], b.eave - .15, b.ring[i + 1], 'roof', b.eave > 12 ? -.3 : .1)
    }
    // Длинная гладкая стена: углы далеко, поэтому пробуем лучами.
    for (const da of [-.7, -.4, .4, .7]) for (const up of [.35, .7]) {
      const c = Math.cos(da), s = Math.sin(da), dx = (fx * c - fz * s) * Math.cos(up), dz = (fx * s + fz * c) * Math.cos(up), dy = Math.sin(up)
      const t = map.cast(p.x, oy, p.z, dx, dy, dz, 60, false)
      if (map.hit.b && t > 8) offer(p.x + dx * (t - .3), oy + dy * (t - .3), p.z + dz * (t - .3), 'wall', .2)
    }
    return best
  }

  function attach(inp) {
    const a = findAnchor(inp.fx, inp.fz, inp.pitch)
    if (!a) return false
    const d = Math.hypot(a.x - p.x, a.y - p.y - 1.4, a.z - p.z)
    S.hand = -S.hand
    S.web = { x: a.x, y: a.y, z: a.z, py: a.py, kind: a.kind, swing: a.swing, dive: a.dive,
      len: a.swing ? Math.hypot(a.x - p.x, a.py - p.y - 1.4, a.z - p.z) : d, age: 0, start: d }
    mode(a.swing ? 'swing' : 'zip')
    if (v.y < 0 && !a.swing) v.y *= .4
    emit('web')
    return true
  }
  function detach(launch, soft) {
    const w = S.web
    S.web = null
    webCooldown = .16
    if (soft) v.y += 2 // нить соскользнула сама: без броска и сальто
    else if (launch && w) {
      const flat = Math.hypot(v.x, v.z)
      if (w.swing) {
        // Чем лучше момент (на подъёме), тем сильнее бросок.
        const up = clamp(v.y / (flat + 1), 0, 1)
        v.y += 3.5 + 5 * up
        const k = flat < TUNE.airMax ? 1.06 : 1
        v.x *= k; v.z *= k
      } else v.y = Math.max(v.y, 6) + 6
      emit('release', flat)
    }
    mode('air')
  }

  // ---------- перемещение со столкновениями ----------
  const move = dt => { const hit = slide(dt); hold(); return hit }
  // Граница города одинакова для всех режимов: пешком, в полёте и на паутине.
  function hold() {
    const b = map.bounds, m = 6, ex = clamp(p.x, b.x0 + m, b.x1 - m), ez = clamp(p.z, b.z0 + m, b.z1 - m)
    S.edge = ex !== p.x || ez !== p.z
    if (ex !== p.x) { p.x = ex; v.x = 0 } if (ez !== p.z) { p.z = ez; v.z = 0 }
    if (p.y > 900) { p.y = 900; v.y = Math.min(0, v.y) }
  }
  function slide(dt) {
    const dist = Math.hypot(v.x, v.y, v.z) * dt, n = Math.max(1, Math.ceil(dist / .4)), h = dt / n
    S.wall = null
    for (let i = 0; i < n; i++) {
      p.x += v.x * h; p.z += v.z * h
      const c = map.collide(p.x, p.z, p.y, p.y + TUNE.height, TUNE.radius)
      if (c) {
        p.x = c.x; p.z = c.z
        const into = v.x * c.nx + v.z * c.nz
        if (into < 0) { v.x -= c.nx * into; v.z -= c.nz * into; S.wall = { nx: c.nx, nz: c.nz, b: c.b, hit: -into } }
        else S.wall ??= { nx: c.nx, nz: c.nz, b: c.b, hit: 0 }
      }
      // Ствол или столб: просто обходим, лезть по нему нельзя.
      const o = p.y < 2 && (S.mode === 'ground' || S.mode === 'air') ? map.postAt(p.x, p.z, .3) : null
      if (o) { p.x = o.x; p.z = o.z; const into = v.x * o.nx + v.z * o.nz; if (into < 0) { v.x -= o.nx * into; v.z -= o.nz * into } }
      const was = p.y
      p.y += v.y * h
      if (v.y > 0) {
        const top = map.ceilingAt(p.x, p.z, was + TUNE.height, p.y + TUNE.height)
        if (top !== null) { p.y = top - TUNE.height - .01; v.y = 0 }
      }
      map.floorAt(p.x, p.z, Math.max(was, p.y) + .45, floor)
      if (p.y < floor.y) { p.y = floor.y; S.floor = floor.y; S.water = floor.water; S.onRoof = floor.roof; return true }
    }
    S.floor = floor.y; S.water = floor.water; S.onRoof = floor.roof
    return false
  }

  function land(speed) {
    emit(speed > 34 ? 'slam' : speed > 9 ? 'land' : 'step', speed)
    v.y = 0
    mode(S.water ? 'swim' : 'ground')
  }

  // ---------- один шаг ----------
  // inp: fx,fz направление камеры, pitch, mx (вправо), mz (вперёд), run, jump, jumpHeld, web, webPressed, fly, down
  function step(dt, inp) {
    S.modeTime += dt
    webCooldown -= dt; wallLock -= dt
    const wx = inp.fx * inp.mz - inp.fz * inp.mx, wz = inp.fz * inp.mz + inp.fx * inp.mx, wl = Math.hypot(wx, wz)
    const ux = wl > .01 ? wx / wl : 0, uz = wl > .01 ? wz / wl : 0, amount = Math.min(1, wl)
    const airborne = S.mode === 'air' || S.mode === 'swing' || S.mode === 'zip'

    if (inp.fly) {
      if (S.mode === 'fly') { mode('air'); emit('flyoff') }
      else { if (S.web) detach(false); if (S.mode === 'ground' || S.mode === 'swim') v.y = 15; mode('fly'); emit('flyon') }
    }
    if (inp.webPressed && S.mode === 'fly') mode('air')
    if (inp.web && !S.web && webCooldown <= 0 && S.mode !== 'fly') {
      if (S.mode === 'ground' || S.mode === 'swim') { if (inp.webPressed) { v.y = 11; p.y += .05; mode('air'); emit('jump') } }
      else if (S.mode !== 'climb' && (S.modeTime > .08 || inp.webPressed)) attach(inp)
    }
    if (!inp.web && S.web) detach(true)

    if (S.mode === 'ground' || S.mode === 'swim') {
      const top = S.mode === 'swim' ? (inp.run ? 7 : 4) : inp.run ? TUNE.sprint : TUNE.run, k = amount > 0 ? (inp.run ? 5 : 9) : 11
      v.x = damp(v.x, ux * top * amount, k, dt); v.z = damp(v.z, uz * top * amount, k, dt)
      v.y = S.mode === 'swim' ? 0 : -3
      if (inp.jump) { v.y = TUNE.jump + (inp.run ? 2.5 : 0); mode('air'); S.airTime = 0; emit('jump') }
      const y = p.y, hit = move(dt)
      if (S.mode !== 'air') {
        if (!hit) {
          // Ступенька вниз — остаёмся на земле, край крыши — падаем.
          if (y - S.floor < .8) p.y = S.floor
          else { mode('air'); v.y = 0; S.airTime = 0 }
        } else {
          v.y = 0
          if (S.water && S.mode === 'ground') { mode('swim'); emit('splash') } else if (!S.water && S.mode === 'swim') mode('ground')
        }
      }
      const facing = S.wall ? -(S.wall.nx * ux + S.wall.nz * uz) : 0
      push = facing > .6 && amount > .3 && S.wall.b.h - p.y > 1.4 ? push + dt : 0
      if (push > (inp.run ? .05 : .28)) { push = 0; mode('climb'); emit('grab') }
    } else if (S.mode === 'climb') {
      const w = S.wall, sp = inp.run ? TUNE.climbFast : TUNE.climb
      if (inp.jump && w) { v.x = w.nx * 9; v.z = w.nz * 9; v.y = 12; wallLock = .35; mode('air'); emit('jump'); move(dt) }
      else if (!w || (amount < .1 && inp.down)) { mode('air'); move(dt) }
      else {
        const facing = -(w.nx * ux + w.nz * uz), tx = -w.nz, tz = w.nx, side = ux * tx + uz * tz
        const nx = w.nx, nz = w.nz
        v.y = facing > .15 || amount < .1 ? (amount < .1 ? 0 : sp * Math.max(.35, facing)) : facing < -.4 ? -sp : 0
        v.x = tx * side * sp * .7 - nx * 2.5; v.z = tz * side * sp * .7 - nz * 2.5
        const hit = move(dt)
        if (hit && v.y <= 0) land(0)
        else if (!S.wall) { v.x = -nx * 5; v.z = -nz * 5; v.y = Math.max(5.5, v.y * .6); mode('air'); wallLock = .1; emit('vault') }
        else { S.wall.nx = S.wall.nx; S.heading = Math.atan2(-S.wall.nx, -S.wall.nz) }
      }
    } else if (S.mode === 'fly') {
      const boost = inp.run && amount > .1, top = boost ? TUNE.flyBoost : TUNE.fly
      const cp = Math.cos(inp.pitch), along = inp.mz
      let tx = inp.fx * cp * along - inp.fz * inp.mx * .7, tz = inp.fz * cp * along + inp.fx * inp.mx * .7, ty = Math.sin(inp.pitch) * along
      const tl = Math.hypot(tx, ty, tz)
      if (tl > 1) { tx /= tl; ty /= tl; tz /= tl }
      ty = ty * top + (inp.jumpHeld ? 20 : 0) - (inp.down ? 20 : 0)
      const k = boost ? TUNE.flyBoostAccel : tl > .05 ? TUNE.flyAccel : 3.2
      v.x = damp(v.x, tx * top, k, dt); v.z = damp(v.z, tz * top, k, dt); v.y = damp(v.y, ty, tl > .05 || inp.jumpHeld || inp.down ? k + .8 : 4, dt)
      const vy = v.y, sp = Math.hypot(v.x, v.z), hit = move(dt)
      if (hit) {
        if (S.water) {
          p.y = map.WATER + .6
          v.y = Math.max(0, v.y)
          emit('skim')
        } else if (sp < 14 || vy < -22) land(-vy); else { v.y = Math.max(0, v.y); p.y += .02 }
      }
      if (S.wall && S.wall.hit > 30) emit('bump', S.wall.hit)
    } else {
      // воздух, качание, рогатка
      S.airTime = airborne ? S.airTime + dt : 0
      v.y -= TUNE.gravity * dt * (S.mode === 'zip' ? .25 : inp.down ? 1.7 : 1)
      const flat = Math.hypot(v.x, v.z)
      if (amount > 0) {
        const a = TUNE.airAccel * amount * dt
        // Разворот скорости к направлению ввода без потери темпа.
        const nx = v.x + ux * a, nz = v.z + uz * a, nl = Math.hypot(nx, nz), lim = Math.max(flat, inp.run ? 17 : 12)
        const k = nl > lim ? lim / nl : 1
        v.x = nx * k; v.z = nz * k
      }
      if (S.web) {
        const w = S.web
        w.age += dt
        let dx = w.x - p.x, dy = (w.swing ? w.py : w.y) - (p.y + 1.4), dz = w.z - p.z, d = Math.hypot(dx, dy, dz) || 1
        dx /= d; dy /= d; dz /= d
        if (w.swing) {
          // Верёвка не длиннее, чем позволяет земля под точкой.
          const safe = Math.max(6, w.py - S.floor - 3.2)
          w.len = Math.min(w.len, d)
          if (w.len > safe) w.len = Math.max(safe, w.len - 26 * dt)
          else w.len = Math.max(5, w.len - 1.6 * dt)
          const fl = Math.hypot(v.x, v.z)
          if (dy > .1 && fl < TUNE.airMax) { const f = TUNE.swingPump * dt; v.x += inp.fx * f; v.z += inp.fz * f }
          if (d > w.len) {
            const out = -(v.x * dx + v.y * dy + v.z * dz)
            const pull = Math.max(0, out) + Math.min(24, (d - w.len) * 7)
            if (out > -(d - w.len) * 7) { v.x += dx * pull; v.y += dy * pull; v.z += dz * pull }
          }
          // Нырок: сначала падаем мимо точки, и только потом верёвка работает как качели.
          if (w.dive && (dy > .1 || w.age > 1.1)) w.dive = false
          const over = (dy < -.15 && !w.dive) || (w.age > .5 && dx * inp.fx + dz * inp.fz < -.72 && v.y > 0)
          // Настоящая точка осталась сзади и внизу: нить больше не держит, иначе герой висит «вверх ногами» на фонаре.
          const past = w.y < p.y + 1.4 - TUNE.past && (w.x - p.x) * v.x + (w.z - p.z) * v.z < 0
          if (past) detach(true, true)
          else if (over || w.age > 4.5) detach(true)
        } else {
          const t = TUNE.zipSpeed, k = 5.5
          v.x = damp(v.x, dx * t, k, dt); v.z = damp(v.z, dz * t, k, dt); v.y = damp(v.y, dy * t + 5, k, dt)
          if (d < 5.5 || w.age > 2.2) detach(true)
        }
      }
      const sp = Math.hypot(v.x, v.y, v.z)
      if (sp > 75) { const k = 1 - (1 - 75 / sp) * Math.min(1, dt * 3); v.x *= k; v.y *= k; v.z *= k }
      const vy = v.y, hit = move(dt)
      if (hit && vy <= 0) { S.web = null; land(-vy) }
      else if (S.wall && wallLock <= 0 && S.wall.b.h - p.y > 1.2 && amount > .2 && -(S.wall.nx * ux + S.wall.nz * uz) > .35) {
        // Влетел в стену — побежал вверх по ней на той же скорости.
        if (S.web) S.web = null
        mode('climb'); emit('grab')
      } else if (S.web && S.wall && S.web.age > .3 && S.wall.hit > 6) detach(true)
    }

    S.speed = Math.hypot(v.x, v.y, v.z)
    if (S.mode !== 'climb') {
      const flat = Math.hypot(v.x, v.z)
      if (flat > .6) {
        const want = Math.atan2(v.x, v.z), d = Math.atan2(Math.sin(want - S.heading), Math.cos(want - S.heading))
        S.heading += d * (1 - Math.exp(-(S.mode === 'ground' ? 12 : 7) * dt))
      }
      else if (S.mode === 'fly') {
        const want = Math.atan2(inp.fx, inp.fz), d = Math.atan2(Math.sin(want - S.heading), Math.cos(want - S.heading))
        S.heading += d * (1 - Math.exp(-4 * dt))
      }
    }
  }
  return Object.assign(S, { place, step, findAnchor })
}
