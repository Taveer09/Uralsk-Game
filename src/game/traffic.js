// Уличное движение: в основном седаны, редко внедорожник, спорткар, мотоцикл и велосипед на тротуаре.
// Машины едут по правой стороне настоящих улиц, тормозят перед людьми, героем и друг другом.
import * as THREE from 'three'
import { PAINTS } from './vehicles.js'
import { randomLook } from './crowd.js'
import { lightOf } from '../world/streets.js'
import { finder } from '../world/parking.js'

const pick = a => a[Math.random() * a.length | 0], clamp = (v, a, b) => Math.max(a, Math.min(b, v)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a))
const kindOf = () => { const r = Math.random(); return r < .85 ? 'sedan' : r < .93 ? 'suv' : r < .96 ? 'sport' : 'moto' }
const STEP = 4, SPEED = [14.5, 12, 9]
const hash = n => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s) }

export function createTraffic(map, cars, crowd, signals = [], { stalls = [], doors = [] } = {}) {
  const list = Array.from({ length: 34 }, (_, i) => ({ i, live: false, bike: i >= 31, x: 0, z: 0, y: 0, yaw: 0, v: 0, spin: 0, steer: 0, brake: 0,
    path: [], stuck: 0, ghost: 0, phase: 0 }))
  const okCar = r => r.c <= 2 && r.length > 14, okBike = r => (r.c <= 2 || r.c === 4) && r.length > 14 && !r.bridge
  const lane = (r, h) => h.bike ? (r.c === 4 ? 0 : (r.w / 2 + 1.5) * h.side) : r.one ? r.w * (r.w < 6 ? 0 : h.wide ? .24 : -.24) : r.w >= 13 ? r.w * (h.wide ? .375 : .135) : r.w * .25
  const q = {},
    M = new THREE.Matrix4(),
    T = new THREE.Vector3(),
    R = new THREE.Quaternion(),
    E = new THREE.Euler(0, 0, 0, 'YXZ'),
    S = new THREE.Vector3(1, 1, 1),
    floor = {}

  // Следующая точка пути; на перекрёстке выбирает улицу, прямо — чаще.
  function extend(h) {
    const s0 = h.s, ok = h.bike ? okBike : r => r.c <= 2; h.s += h.dir * STEP
    const out = h.s < 0 || h.s > h.road.length, mid = out ? null : h.road.turns.find(t => (t.s - s0) * h.dir > .01 && (t.s - h.s) * h.dir <= 0)
    if (out || mid) {
      const s1 = mid ? mid.s : h.dir > 0 ? h.road.length : 0, ways = mid ? mid.ways : map.joins(h.road, h.dir > 0 ? 1 : 0)
      map.pointOn(h.road, s1 - h.dir * .5, q); const dx = q.dx * h.dir, dz = q.dz * h.dir
      let best = null, bw = 0
      for (const j of ways) {
        if (!ok(j.road) || (j.road === h.road && j.dir !== h.dir) || (!h.bike && j.road.one && j.dir < 0)) continue
        map.pointOn(j.road, j.s + j.dir * .5, q); const dot = (dx * q.dx + dz * q.dz) * j.dir, side = mid && j.road.c > h.road.c ? .4 : 1
        const w = (dot > .8 ? 3.4 : dot > -.4 ? side : .02) * (3 - j.road.c * .7); bw += w; if (Math.random() * bw < w) best = j
      }
      if (best && (best.road !== h.road || out)) {
        h.road = best.road
        h.dir = best.dir
        h.s = best.s
      } else if (out) { h.dir *= -1; h.s = clamp(h.s, 0, h.road.length) }
    }
    map.pointOn(h.road, h.s, q)
    const o = lane(h.road, h), dx = q.dx * h.dir, dz = q.dz * h.dir
    h.path.push(h.bike ? { x: q.x - q.dz * o, z: q.z + q.dx * o } : { x: q.x - dz * o, z: q.z + dx * o })
  }
  const near = (x, z, r, me) => list.some(o => o !== me && o.live && Math.hypot(o.x - x, o.z - z) < r)
  function spawn(h, P, cam, r0, r1) {
    for (let k = 0; k < 10; k++) {
      const a = Math.random() * 6.283,
        d = r0 + Math.random() * (r1 - r0),
        n = map.nearestRoad(P.x + Math.cos(a) * d, P.z + Math.sin(a) * d, 60, h.bike ? okBike : okCar)
      if (!n || (n.road.c === 2 && Math.random() < .55 && !h.bike)) continue
      const dx = n.x - P.x, dz = n.z - P.z, l = Math.hypot(dx, dz)
      if (l < r0 * .8 || near(n.x, n.z, 16, h) || (l < 150 && r0 > 20 && (dx * cam.x + dz * cam.z) / l > .35)) continue
      Object.assign(h, { road: n.road, s: n.s, dir: Math.random() < .5 && (h.bike || !n.road.one) ? -1 : 1, side: Math.random() < .5 ? -1 : 1,
        wide: Math.random() < .6, path: [], kind: h.bike ? 'bike' : kindOf(), color: pick(PAINTS), pace: h.bike ? 3.6 + Math.random() * 1.6 : .8 + Math.random() * .35, stuck: 0, ghost: 0, brake: 0, steer: 0 })
      if (h.kind === 'sport') h.color = pick(['#b3221d', '#d9b21f', '#1b1d20', '#e9e9e6', '#1f4f9e'])
      if (h.bike) h.color = pick(['#3f7a4a', '#a33a2c', '#2f5f95', '#24272c'])
      h.look = h.kind === 'moto' || h.bike ? randomLook(pick(['tee', 'hoodie', 'shorts'])) : null
      extend(h); extend(h); extend(h)
      const [A, B] = h.path; h.x = A.x; h.z = A.z; h.y = 0; h.yaw = Math.atan2(B.x - A.x, B.z - A.z); h.v = h.bike ? 3 : 6; h.live = true
      return
    }
    h.live = false
  }

  // ---------- припаркованные ----------
  const cells = new Map(), CELL = 120, parked = [], atDoor = finder(doors), atStall = finder(stalls)
  const stand = c => { const f = Math.sin(c.yaw), g = Math.cos(c.yaw)
    for (const o of [1.4, 0, -1.4]) if (map.postAt(c.x + f * o, c.z + g * o, .85)) return // тут дерево или столб
    c.plate = 1 + parked.length * 7 % 31
    parked.push(c)
    const k = `${Math.floor(c.x / CELL)}:${Math.floor(c.z / CELL)}`;
    (cells.get(k) || cells.set(k, []).get(k)).push(c) }
  // Стоянки заняты примерно наполовину: большинство носом внутрь, некоторые задом.
  stalls.forEach((s, i) => {
    const h = hash(i * 1.37 + s.x), g = hash(i * 7.7 + s.z); if (h > .54) return
    stand({ x: s.x + Math.sin(s.yaw) * (g - .5) * .5, z: s.z + Math.cos(s.yaw) * (g - .5) * .5,
      yaw: s.yaw + (g < .72 ? Math.PI : 0) + (h - .27) * .09, kind: g < .86 ? 'sedan' : g < .98 ? 'suv' : 'sport', color: PAINTS[Math.floor(hash(i * 3.1 + 5) * PAINTS.length)] })
  })
  for (const r of map.roads) {
    if ((r.c !== 2 && r.c !== 3) || r.bridge || r.length < 24) continue
    for (let s = 9 + hash(r.id) * 9; s < r.length - 9; s += 7 + hash(r.id + s) * 34) {
      if (hash(r.id * 3.7 + s) > .46) continue
      map.pointOn(r, s, q); const side = hash(s * 9.1 + r.id) < .5 ? -1 : 1, o = r.w / 2 + .75, x = q.x - q.dz * o * side, z = q.z + q.dx * o * side
      if (atDoor(x, z, 4.6) || atStall(x, z, 6) || map.isWater(x, z) || map.collide(x, z, .3, 1.5, 1.35, .1) || map.query(x, z, x, z).some(b => map.inRing(b.ring, x, z))) continue
      const other = map.nearestRoad(x, z, 12, k => k !== r && k.c <= 3); if (other && other.d < other.road.w / 2 + 1.4) continue
      if (parked.some(c => Math.abs(c.x - x) < 5.5 && Math.abs(c.z - z) < 5.5)) continue
      const c = { x, z, yaw: Math.atan2(q.dx * side, q.dz * side) + (hash(s) - .5) * .06, kind: hash(s * 5.3) < .88 ? 'sedan' : 'suv',
        color: PAINTS[Math.floor(hash(s * 2.9 + r.id) * PAINTS.length)] }
      stand(c)
    }
  }
  const around = (x, z, r, fn) => {
    for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (const c of cells.get(i + ':' + j) || []) fn(c)
  }

  let first = true, honk = 0
  // ctx: { P, look:{x,z}, hero, mine (машина героя), driving, people, night, t, onHorn }
  function update(dt, ctx) {
    const { P, mine } = ctx, count = Math.round((ctx.night > .5 ? .5 : 1) * 31)
    honk -= dt
    for (const h of list) {
      const d = Math.hypot(h.x - P.x, h.z - P.z)
      if (h.live && d > 330) h.live = false
      if (!h.live) {
        if ((h.bike ? ctx.night < .5 : h.i < count) && Math.random() < (first ? 1 : .06)) spawn(h, P, ctx.look, first ? 14 : 110, 260)
        if (!h.live) continue
      }
      while (h.path.length < 9) extend(h)
      const fx = Math.sin(h.yaw), fz = Math.cos(h.yaw)
      // Не больше трёх точек за шаг: в тупике все точки позади, и цикл без предела не закончился бы.
      for (let k = 0; k < 3; k++) {
        const c = h.path[0], ax = c.x - h.x, az = c.z - h.z
        if (ax * fx + az * fz > 1.2 || ax * ax + az * az > 200) break
        h.path.shift()
        extend(h)
      }
      // Скорость: по улице, меньше перед поворотом.
      let want = h.bike ? h.pace : SPEED[h.road.c] * h.pace, bend = 0
      for (let i = 1; i < 5; i++) {
        const a = h.path[i - 1], b = h.path[i], c = h.path[i + 1]
        bend = Math.max(bend, Math.abs(wrap(Math.atan2(c.x - b.x, c.z - b.z) - Math.atan2(b.x - a.x, b.z - a.z))) / (1 + i * .25))
      }
      if (!h.bike) want = Math.min(want, Math.max(3.4, 15 - bend * 15))
      // Кто впереди?
      const gap = (h.bike ? 2.2 : 5.6) + h.v * (h.bike ? .5 : .95), look = (x, z, r, vx = 0, vz = 0) => {
        const dx = x - h.x, dz = z - h.z, a = dx * fx + dz * fz
        if (a < .5 || a > gap + 3) return
        const l = Math.abs(dx * -fz + dz * fx); if (l > r) return
        const going = vx * fx + vz * fz; want = Math.min(want, Math.max(0, going + (a - (h.bike ? 1.6 : 5)) * .9)); return a
      }
      if (h.ghost > 0) h.ghost -= dt
      else for (const o of list) if (o !== h && o.live) {
        const face = Math.sin(o.yaw) * fx + Math.cos(o.yaw) * fz
        if (h.bike && !o.bike) continue
        if (face > -.35) look(o.x, o.z, 1.9, Math.sin(o.yaw) * o.v, Math.cos(o.yaw) * o.v)
      }
      let me = look(mine.x, mine.z, 2.1, mine.vx, mine.vz)
      if (!ctx.driving && P.y < 2.5) me = look(P.x, P.z, 1.7) ?? me
      if (d < 160) for (const o of ctx.people) if (o.live) look(o.x, o.z, 1.5)
      if (me !== undefined && h.v < 1 && !h.bike && honk <= 0 && d < 40 && Math.random() < dt * .5) { honk = 5; ctx.onHorn?.(h) }
      h.stuck = h.v < .4 && !h.wait ? h.stuck + dt : 0
      if (h.stuck > 5 + h.i % 4) { h.stuck = 0; if (me === undefined) h.ghost = 2.5 }
      // Светофор: на красный и жёлтый — к стоп-линии, если ещё можно плавно остановиться.
      if (!h.bike) for (const J of signals) {
        const jx = J.x - h.x, jz = J.z - h.z, a = jx * fx + jz * fz; if (a < J.R - 2 || a > 60 || Math.abs(jx * -fz + jz * fx) > 11) continue
        const c = lightOf(ctx.t, Math.abs(fx * J.ax + fz * J.az) > .7 ? 0 : 1, J.shift), left = a - J.R - 3.2
        if (c === 2 || left < -1.5 || h.v * h.v / 2 / 7 > left + 1.5) continue
        want = Math.min(want, Math.max(0, left * .7)); if (left < 1) { want = 0; h.wait = true }
      }
      if (h.v > 1) h.wait = false
      const acc = want > h.v ? (h.kind === 'sport' ? 5 : 2.8) : 9
      h.brake = clamp(h.brake + (want < h.v - .4 || want < .3 ? 1 : -1) * dt * 7, 0, 1)
      h.v = Math.max(0, h.v + clamp(want - h.v, -acc * dt, acc * dt))
      const ld = h.bike ? 2.2 : 4 + h.v * .42; let g = h.path[h.path.length - 1]
      for (const c of h.path) if (Math.hypot(c.x - h.x, c.z - h.z) >= ld) { g = c; break }
      const err = wrap(Math.atan2(g.x - h.x, g.z - h.z) - h.yaw), turn = clamp(err * 2.3, -1.6, 1.6) * Math.min(1, h.v / 3)
      h.steer += (clamp(-err * 1.6, -1, 1) - h.steer) * Math.min(1, dt * 7)
      h.yaw += turn * dt
      h.lean = (h.lean || 0) + (clamp(turn * h.v * .055, -.5, .5) - (h.lean || 0)) * Math.min(1, dt * 5)
      h.x += Math.sin(h.yaw) * h.v * dt; h.z += Math.cos(h.yaw) * h.v * dt; h.spin += h.v * dt / .33; h.phase += dt * h.v * .27
      map.floorAt(h.x, h.z, h.y + 1.2, floor); if (!floor.water) h.y += (floor.y - h.y) * Math.min(1, dt * 12)
    }
    first = false
  }
  function draw(P, seen) {
    for (const h of list) {
      if (!h.live || !seen(h.x, h.y + .7, h.z)) continue
      const two = h.kind === 'moto' || h.bike, far = Math.hypot(h.x - P.x, h.z - P.z, P.y) > 48
      M.compose(T.set(h.x, h.y, h.z), R.setFromEuler(E.set(0, h.yaw, two ? -(h.lean || 0) : (h.lean || 0) * .06)), S)
      cars.put(h.kind, M, h.color, { steer: h.steer, spin: h.spin, brake: h.brake, far, plate: h.i % 31 + 1 })
      if (h.look) crowd.put(h.look, M, far, h.bike ? 'Bike' : 'Moto', h.phase)
    }
    around(P.x, P.z, 210, c => {
      const d = Math.hypot(c.x - P.x, c.z - P.z, P.y)
      if (d > 230 || !seen(c.x, .7, c.z)) return
      M.compose(T.set(c.x, 0, c.z), R.setFromEuler(E.set(0, c.yaw, 0)), S)
      cars.put(c.kind, M, c.color, { lights: 0, far: d > 42, plate: c.plate })
    })
  }
  // Выталкивает круг радиуса r из машин. Возвращает поправку или null.
  const out = {}
  let hit = null
  const test = (x, z, r, cx, cz, yaw, w) => {
    const dx = x - cx, dz = z - cz; if (dx * dx + dz * dz > 14) return
    const s = Math.sin(yaw), c = Math.cos(yaw), a = dx * s + dz * c, b = dx * c - dz * s, ha = 2.28 + r, hb = w + r
    if (Math.abs(a) >= ha || Math.abs(b) >= hb) return
    const pa = ha - Math.abs(a), pb = hb - Math.abs(b); let na = 0, nb = 0; if (pa < pb) na = Math.sign(a) * pa; else nb = (Math.sign(b) || 1) * pb
    out.x = na * s + nb * c; out.z = na * c - nb * s; hit = out
  }
  function push(x, z, r, y = 0) {
    hit = null
    if (y < 1.5) {
      for (const h of list) if (h.live && !h.bike && h.kind !== 'moto') test(x, z, r, h.x, h.z, h.yaw, .9)
      around(x, z, 6, c => test(x, z, r, c.x, c.z, c.yaw, .9))
    }
    return hit
  }
  const pushOne = (c, P) => { hit = null; if (Math.abs(P.y - c.y) < 1.4) test(P.x, P.z, .32, c.x, c.z, c.yaw, .9); return hit }
  return { list, parked, update, draw, push, pushOne, refresh() { first = true; for (const h of list) h.live = false } }
}
