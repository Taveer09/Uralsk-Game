// Камера от третьего лица: мышь крутит, стены не пролезают в кадр, на скорости угол шире.
export function createCamera(cam, map) {
  const R = { yaw: 0, pitch: -.12, dist: 5, x: 0, y: 0, z: 0, fov: 62, shake: 0, idle: 9, lift: 0, look: { x: 0, y: 0, z: 1 } }
  const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a))
  let fresh = true, room = 5
  R.snap = yaw => { fresh = true; R.yaw = yaw; R.pitch = -.12 }
  // t: { x, y, z, h, dist, speed, heading, follow 0..1, fast }
  R.update = (dt, t, dx, dy, sens) => {
    if (dx || dy) R.idle = 0; else R.idle += dt
    R.yaw = wrap(R.yaw - dx * sens); R.pitch = Math.max(-1.25, Math.min(1.15, R.pitch - dy * sens))
    if (t.follow && R.idle > 1.1) {
      R.yaw += wrap(t.heading - R.yaw) * (1 - Math.exp(-t.follow * dt))
      if (t.level !== undefined) R.pitch = damp(R.pitch, t.level, t.follow * .7, dt)
    }
    const k = fresh ? 1e9 : 1; fresh = false
    // Часть скорости учитываем сразу, иначе в быстром полёте камера отстаёт.
    if (k === 1) { R.x += (t.vx || 0) * dt * .7; R.y += (t.vy || 0) * dt * .7; R.z += (t.vz || 0) * dt * .7 }
    R.x = damp(R.x, t.x, 24 * k, dt || 1); R.z = damp(R.z, t.z, 24 * k, dt || 1); R.y = damp(R.y, t.y + t.h, 16 * k, dt || 1)
    R.dist = damp(R.dist, t.dist, 4 * k, dt || 1)
    const cp = Math.cos(R.pitch), lx = Math.sin(R.yaw) * cp, ly = Math.sin(R.pitch), lz = Math.cos(R.yaw) * cp
    Object.assign(R.look, { x: lx, y: ly, z: lz })
    // Стена за спиной: подъезжаем быстро, отъезжаем плавно.
    const free = Math.max(.7, Math.min(R.dist, map.cast(R.x, R.y, R.z, -lx, -ly, -lz, R.dist + .5, true) - .35))
    room = free < room ? damp(room, free, 30 * k, dt || 1) : damp(room, free, 5 * k, dt || 1); room = Math.min(room, free + .25)
    R.shake = Math.max(0, R.shake - dt * 2.4); const s = R.shake * R.shake * .35, n = performance.now() * .02
    const side = t.side || 0
    let px = R.x - lx * room - Math.cos(R.yaw) * side * Math.min(1, room / 3), pz = R.z - lz * room + Math.sin(R.yaw) * side * Math.min(1, room / 3)
    // Совсем тесно: поднимаемся и смотрим через голову, иначе спина героя закрывает весь кадр.
    const tight = Math.max(0, Math.min(1, (2.1 - room) / 1.3)), tilt = tight * .3
    let py = R.y - ly * room + tight * .75
    // Сдвиг вбок мог завести камеру в стену, а сзади может стоять машина: тогда смотрим поверх неё.
    const c = map.collide(px, pz, py - .15, py + .15, .34, 0); if (c) { px = c.x; pz = c.z }
    R.lift = damp(R.lift, t.top || 0, (t.top || 0) > R.lift ? 9 : 3, dt || 1); py = Math.max(py, R.lift)
    const f = map.floorAt(px, pz, py + 1, {}); py = Math.max(py, (f.water ? map.WATER : f.y) + .28)
    cam.position.set(px + Math.sin(n * 1.7) * s, py + Math.sin(n * 2.3) * s, pz + Math.cos(n * 1.9) * s)
    cam.lookAt(px + lx * 30, py + (ly - tilt) * 30 + s, pz + lz * 30)
    R.fov = damp(R.fov, 62 + 18 * (t.fast || 0), 4 * k, dt || 1)
    if (Math.abs(cam.fov - R.fov) > .02) { cam.fov = R.fov; cam.updateProjectionMatrix() }
    return room
  }
  return R
}
