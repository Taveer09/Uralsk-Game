// Физика машины: аркадная, с заносом, столкновениями и мостами. Без Three.js.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

const BASE = { length: 3.9, width: 1.75, engine: 13, brake: 24, top: 44, reverse: 11, grip: 7.5, slide: 1.9, steer: 2.35 }

// Чем машины героя отличаются от седана.
export const SPECS = { sedan: {}, suv: { engine: 12, top: 40, grip: 6.4, steer: 2.15 }, sport: { engine: 19, top: 60, grip: 8.8, steer: 2.5, brake: 30 } }

export function createCarBody(map) {
  let CAR = BASE
  const C = { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, vy: 0, steer: 0, spin: 0, slip: 0, pitch: 0, roll: 0, speed: 0, wet: 0, events: [], throttle: 0 }
  const floor = {}, axle = {}
  const place = (x, z, yaw) => { Object.assign(C, { x, z, yaw, y: 0, vx: 0, vz: 0, vy: 0, steer: 0, speed: 0, wet: 0, pitch: 0, roll: 0 }) }
  // inp: gas −1..1, turn −1..1 (вправо +), hand — ручник
  function step(dt, inp) {
    const n = Math.max(1, Math.ceil(Math.hypot(C.vx, C.vz) * dt / .5)), h = dt / n
    let fx = Math.sin(C.yaw), fz = Math.cos(C.yaw)
    let along = C.vx * fx + C.vz * fz, side = C.vx * fz - C.vz * fx
    const gas = clamp(inp.gas, -1, 1)
    C.throttle = gas
    if (gas > 0) along += (along < 0 ? CAR.brake : CAR.engine * (1 - along / CAR.top)) * gas * dt
    else if (gas < 0) along += along > .5 ? CAR.brake * gas * dt : along > -CAR.reverse ? CAR.engine * .7 * gas * dt : 0
    along *= Math.exp(-(inp.hand ? 1.1 : gas ? .02 : .5) * dt)
    if (!gas && Math.abs(along) < .25) along = 0
    const lock = inp.turn / (1 + Math.abs(along) * .035)
    C.steer += (lock - C.steer) * (1 - Math.exp(-8 * dt))
    const bite = clamp(Math.abs(along) / 7, 0, 1) * Math.sign(along || 1)
    C.yaw -= C.steer * CAR.steer * bite * (inp.hand ? 1.35 : 1) * dt
    side *= Math.exp(-(inp.hand ? CAR.slide : CAR.grip) * dt)
    C.slip = Math.abs(side)
    // Боковая скорость появляется сама: вектор остался, а нос повернулся.
    const ox = Math.sin(C.yaw), oz = Math.cos(C.yaw)
    C.vx = fx * along + fz * side; C.vz = fz * along - fx * side
    const nx = ox - fx, nz = oz - fz, carry = inp.hand ? .25 : .82
    C.vx += nx * along * carry; C.vz += nz * along * carry
    fx = ox; fz = oz
    for (let i = 0; i < n; i++) {
      C.x += C.vx * h; C.z += C.vz * h
      // Корпус — три круга вдоль машины.
      // Сначала столбы, потом стены: зажатую между ними машину стена не пропустит внутрь.
      for (const o of [1.25, 0, -1.25]) for (const wall of [false, true]) {
        const cx = C.x + fx * o,
          cz = C.z + fz * o,
          c = wall ? map.collide(cx, cz, C.y + .3, C.y + 1.5, .95, .1) : C.y < 1 ? map.postAt(cx, cz, .86) : null
        if (!c) continue
        C.x += c.x - cx; C.z += c.z - cz
        const into = C.vx * c.nx + C.vz * c.nz
        if (into < 0) {
          C.vx -= c.nx * into * 1.25; C.vz -= c.nz * into * 1.25
          C.yaw += clamp((fx * c.nz - fz * c.nx) * o * into * .02, -.2, .2)
          if (into < -4) C.events.push({ type: 'crash', power: -into, x: cx, y: C.y + .6, z: cz })
        }
      }
    }
    map.floorAt(C.x, C.z, C.y + .6, floor)
    // На рампе высоту берём под обеими осями: машина наклоняется по склону.
    let tilt = 0; const ramp = map.sport.ramps.some(r => Math.abs(r.x - C.x) < r.R + 2 && Math.abs(r.z - C.z) < r.R + 2)
    if (ramp) {
      const f = map.floorAt(C.x + fx * 1.35, C.z + fz * 1.35, C.y + 1.1, axle).y,
        b = map.floorAt(C.x - fx * 1.35, C.z - fz * 1.35, C.y + 1.1, axle).y
      floor.y = (f + b) / 2
      tilt = C.y > floor.y + .15 ? clamp(C.vy * .04, -.25, .25) : Math.atan2(f - b, 2.7)
    }
    const was = C.y; C.vy -= 24 * dt; C.y += C.vy * dt
    if (C.y <= floor.y) { C.y = floor.y; C.vy = ramp ? clamp((floor.y - was) / dt, 0, 6) : 0 } // с горки машина подпрыгивает
    C.wet = floor.water && C.y < -1.2 ? C.wet + dt : 0
    if (C.wet) { C.vx *= Math.exp(-2.5 * dt); C.vz *= Math.exp(-2.5 * dt) }
    const b = map.bounds
    // На краю карты машина встаёт, а не буксует на полной скорости.
    const ex = clamp(C.x, b.x0 + 8, b.x1 - 8), ez = clamp(C.z, b.z0 + 8, b.z1 - 8); C.edge = ex !== C.x || ez !== C.z
    if (ex !== C.x) { C.x = ex; C.vx = 0 } if (ez !== C.z) { C.z = ez; C.vz = 0 }
    C.speed = C.vx * fx + C.vz * fz
    C.spin += C.speed * dt / .34
    C.pitch += (clamp(-gas * .035 * (Math.abs(C.speed) < 30 ? 1 : .4), -.05, .05) - tilt - C.pitch) * (1 - Math.exp(-(ramp ? 16 : 6) * dt))
    C.roll += (clamp(-C.steer * Math.abs(C.speed) * .006, -.09, .09) - C.roll) * (1 - Math.exp(-6 * dt))
  }
  const tune = kind => { CAR = { ...BASE, ...SPECS[kind] }; C.kind = kind }
  tune('sedan')
  return Object.assign(C, { place, step, tune })
}
