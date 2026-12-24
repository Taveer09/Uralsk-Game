import * as THREE from 'three'
import { surface } from '../render/surface.js'

// Голуби: стайки клюют на открытых местах и взлетают, если подойти, подъехать или пролететь рядом.
const ease = t => t * t * (3 - 2 * t)
const COLORS = ['#7d8794', '#8d949c', '#5b626c', '#b9b4ab', '#6d5a50', '#7d8794']

// Логика отдельно от рисования, поэтому её проверяют тесты.
export function createFlocks(map, count = 3, size = 13) {
  const roof = (x, z, r) => map.query(x - r, z - r, x + r, z + r).reduce((h, b) => b.kind >= 0 ? Math.max(h, b.eave + (b.rise || 0)) : h, 0)
  // Место посадки: рядом нет домов, воды и проезжей части.
  function open(x, z) {
    if (map.isWater(x, z) || map.query(x - 6, z - 6, x + 6, z + 6).some(b => b.kind >= 0)) return false
    const street = map.nearestRoad(x, z, 12, r => r.c <= 4), any = map.nearestRoad(x, z, 40)
    if (!any || any.d < 3.2 || street && street.d < 7) return false
    return !map.collide(x, z, 0, 1, 3)
  }
  function find(x, z, r0, r1, away) {
    for (let k = 0; k < 60; k++) {
      const a = away == null ? Math.random() * 6.283 : away + (Math.random() - .5) * 2.4, d = r0 + Math.random() * (r1 - r0)
      const p = { x: x + Math.sin(a) * d, z: z + Math.cos(a) * d }
      if (open(p.x, p.z) && !flocks.some(f => f.live && Math.hypot(f.x - p.x, f.z - p.z) < 25)) return p
    }
    return null
  }
  const flocks = []
  for (let i = 0; i < count; i++) flocks.push({ live: false, x: 0, z: 0, wait: i * .4, fly: null, birds: Array.from({ length: size }, (_, k) => ({
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, ox: 0, oz: 0, t: 0, state: 'peck', pitch: 0, flap: 0, spread: 0,
    phase: Math.random() * 6.28, late: Math.random() * .5, color: COLORS[(i * 5 + k) % COLORS.length], scale: .92 + Math.random() * .16 })) })
  const seat = b => { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * 2.7; b.ox = Math.sin(a) * r; b.oz = Math.cos(a) * r }

  function settle(f, p) {
    Object.assign(f, { live: true, x: p.x, z: p.z, fly: null })
    for (const b of f.birds) { seat(b); Object.assign(b, { x: p.x + b.ox, y: 0, z: p.z + b.oz, vx: 0, vy: 0, vz: 0, yaw: Math.random() * 6.28, state: 'peck', t: Math.random() * 2, spread: 0 }) }
  }
  function flush(f, P) {
    const to = find(f.x, f.z, 45, 100, Math.atan2(f.x - P.x, f.z - P.z)) || find(f.x, f.z, 45, 110)
    // Сесть негде — улетают вдаль и пропадают из виду.
    const w = Math.atan2(f.x - P.x, f.z - P.z), end = to || { x: f.x + Math.sin(w) * 200, z: f.z + Math.cos(w) * 200 }
    let top = 12
    for (let k = 0; k <= 20; k++) top = Math.max(top, roof(f.x + (end.x - f.x) * k / 20, f.z + (end.z - f.z) * k / 20, 12) + 6)
    f.fly = { x0: f.x, z0: f.z, x1: end.x, z1: end.z, top, t: 0, T: 4 + Math.hypot(end.x - f.x, end.z - f.z) / 9 + top / 6, lost: !to }
    for (const b of f.birds) { seat(b); b.state = 'peck' }
  }

  // Возвращает число стаек, взлетевших в этом кадре.
  function step(dt, P, speed, car, people = [], night = 0) {
    let up = 0
    for (const f of flocks) {
      const far = Math.hypot(f.x - P.x, f.z - P.z)
      if (f.live && !f.fly && (far > 150 || night > .6 && far > 50)) f.live = false
      if (!f.live) {
        if ((f.wait -= dt) > 0 || night > .4) continue
        f.wait = 1.5; const p = find(P.x, P.z, f.seen ? 50 : 14, 115); if (p) { settle(f, p); f.seen = true }
        continue
      }
      if (!f.fly) {
        const near = P.y < 9 && far < 6 + Math.min(9, speed * .5), wheels = car && Math.abs(car.speed) > 1 && Math.hypot(f.x - car.x, f.z - car.z) < 9
        if (near || wheels || people.some(h => h.live && Math.hypot(h.x - f.x, h.z - f.z) < 2)) { flush(f, P); up++ }
      }
      const g = f.fly; let cx = f.x, cy = 0, cz = f.z, ring = 0
      if (g) {
        g.t += dt; const q = Math.min(1, g.t / g.T), way = ease(Math.min(1, Math.max(0, (q - .27) / .4)))
        cx = g.x0 + (g.x1 - g.x0) * way; cz = g.z0 + (g.z1 - g.z0) * way
        cy = g.top * ease(Math.min(1, q / .28)) * (g.lost ? 1 : ease(Math.min(1, (1 - q) / .3))); ring = 5 * cy / g.top
        f.x = cx; f.z = cz
      }
      if (g && g.lost && g.t > g.T) { f.live = false; f.fly = null; f.wait = 6; continue }
      let landed = 0
      for (const b of f.birds) {
        if (g && g.t > b.late * .8 && b.state !== 'land') {
          const a = g.t * 1.1 + b.phase, end = g.t >= g.T
          const tx = cx + b.ox * (1 + ring * .25) + Math.sin(a) * ring, tz = cz + b.oz * (1 + ring * .25) + Math.cos(a) * ring
          const ty = end ? 0 : cy + Math.sin(b.phase * 3 + g.t) * ring * .22, k = 1 - Math.exp(-dt * (end ? 5 : 2.6))
          const nx = b.x + (tx - b.x) * k, ny = Math.max(0, b.y + (ty - b.y) * k), nz = b.z + (tz - b.z) * k
          b.vx = (nx - b.x) / dt; b.vy = (ny - b.y) / dt; b.vz = (nz - b.z) / dt; b.x = nx; b.y = ny; b.z = nz; b.state = 'fly'
          if (Math.hypot(b.vx, b.vz) > .5) b.yaw = Math.atan2(b.vx, b.vz)
          b.spread += (1 - b.spread) * Math.min(1, dt * 14); b.phase += dt * .01
          b.flap = Math.sin(g.t * (b.vy > 1 ? 52 : 38) + b.phase * 7) * (b.vy < -1.5 ? .35 : .95) + .15
          b.pitch = Math.max(-.6, Math.min(.5, -b.vy * .09))
          if (end && b.y < .06) { b.y = 0; b.state = 'land'; b.t = .5 + Math.random() }
        } else if (!g || b.state === 'land') {
          b.spread += (0 - b.spread) * Math.min(1, dt * 10); b.flap *= .8; b.y = 0; b.t -= dt
          if (b.state === 'land') { landed++; if (!g) b.state = 'peck' }
          else if (b.state === 'walk') {
            const dx = f.x + b.ox - b.x, dz = f.z + b.oz - b.z, d = Math.hypot(dx, dz), w = Math.atan2(dx, dz)
            b.yaw += Math.atan2(Math.sin(w - b.yaw), Math.cos(w - b.yaw)) * Math.min(1, dt * 8)
            const v = Math.min(d, dt * .42); b.x += Math.sin(b.yaw) * v; b.z += Math.cos(b.yaw) * v; b.pitch = Math.sin(b.t * 16) * .08
            if (d < .1 || b.t < 0) { b.state = 'peck'; b.t = 1 + Math.random() * 3 }
          } else {
            b.pitch = Math.max(0, Math.sin(b.t * 7 + b.phase)) * .85 * (Math.sin(b.t * 1.3 + b.phase) > -.2 ? 1 : 0)
            if (b.t < 0) { b.state = 'walk'; b.t = 4; seat(b) }
          }
        }
      }
      if (g && landed === f.birds.length) f.fly = null
    }
    return up
  }
  return { flocks, step }
}

// Тело, голова, хвост и два крыла. Крылья сложены, раскрывает и машет ими шейдер.
function birdGeometry() {
  const pos = [], nor = [], col = [], wing = [], c = new THREE.Color()
  const add = (g, hex) => {
    const q = g.index ? g.toNonIndexed() : g; q.computeVertexNormals(); c.set(hex)
    for (let i = 0; i < q.attributes.position.count; i++) {
      pos.push(...['X', 'Y', 'Z'].map(k => q.attributes.position['get' + k](i))); nor.push(...['X', 'Y', 'Z'].map(k => q.attributes.normal['get' + k](i)))
      col.push(c.r, c.g, c.b); wing.push(0)
    }
  }
  const body = new THREE.SphereGeometry(1, 8, 6); body.scale(.062, .066, .13); body.rotateX(-.22); body.translate(0, .125, 0); add(body, '#ffffff')
  const head = new THREE.SphereGeometry(.036, 7, 5); head.translate(0, .215, .125); add(head, '#8f98a6')
  const neck = new THREE.CylinderGeometry(.028, .045, .09, 7); neck.rotateX(.5); neck.translate(0, .178, .1); add(neck, '#6f8f86')
  const beak = new THREE.ConeGeometry(.01, .035, 4); beak.rotateX(1.6); beak.translate(0, .21, .172); add(beak, '#3a3638')
  const tail = new THREE.BoxGeometry(.06, .012, .13); tail.rotateX(.2); tail.translate(0, .1, -.165); add(tail, '#6a7079')
  for (const s of [-1, 1]) { const leg = new THREE.BoxGeometry(.008, .07, .008); leg.translate(s * .025, .035, .01); add(leg, '#b0604e') }
  // Крыло: корень, середина и конец; третье число — доля размаха.
  c.set('#d9dde2'); const tip = new THREE.Color('#7f8690')
  for (const s of [-1, 1]) {
    const P = [[.055, .07, 0], [-.075, .07, 0], [.075, .035, .5], [-.07, .035, .5], [.02, -.09, 1], [-.055, -.1, 1]].map(([z, , w]) => ({ z, w: w * s, y: .15 }))
    for (const [a, b, d] of [[0, 1, 2], [1, 3, 2], [2, 3, 4], [3, 5, 4]]) for (const i of s > 0 ? [a, d, b] : [a, b, d]) {
      const p = P[i], k = Math.abs(p.w) > .9 ? tip : c
      pos.push(s * .055, p.y - Math.abs(p.w) * .03, p.z - Math.abs(p.w) * .05); nor.push(0, 1, 0); col.push(k.r, k.g, k.b); wing.push(p.w)
    }
  }
  const g = new THREE.BufferGeometry()
  for (const [n, a, k] of [['position', pos, 3], ['normal', nor, 3], ['color', col, 3], ['aWing', wing, 1]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, k))
  return g
}

export function createBirds(map) {
  const F = createFlocks(map), all = F.flocks.flatMap(f => f.birds.map(b => ({ f, b }))), geo = birdGeometry()
  const pose = new THREE.InstancedBufferAttribute(new Float32Array(all.length * 2), 2).setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aPose', pose)
  const mat = surface({ vertexColors: true, grain: .15, scale: 3, side: THREE.DoubleSide }, { vertexPars: 'attribute float aWing; attribute vec2 aPose;',
    begin: 'if(aWing!=0.){ float w=abs(aWing), s=sign(aWing), q=aPose.x*(.75+.5*w); transformed.x+=s*w*.31*aPose.y*cos(q); transformed.y+=w*.31*aPose.y*sin(q)+.03*w*aPose.y; transformed.z+=.05*w*aPose.y; }' })
  const mesh = new THREE.InstancedMesh(geo, mat, all.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), V = new THREE.Vector3(), S = new THREE.Vector3()
  mesh.castShadow = true; mesh.frustumCulled = false
  all.forEach(({ b }, i) => mesh.setColorAt(i, new THREE.Color(b.color)))
  function draw(eye) {
    let n = 0
    for (const { f, b } of all) {
      const on = f.live && Math.hypot(b.x - eye.x, b.z - eye.z) < 160
      Q.setFromEuler(E.set(b.pitch, b.yaw, 0)); S.setScalar(on ? b.scale : 0); mesh.setMatrixAt(n, M.compose(V.set(b.x, on ? b.y : -50, b.z), Q, S))
      pose.setXY(n++, b.flap, b.spread)
    }
    mesh.instanceMatrix.needsUpdate = pose.needsUpdate = true; mesh.visible = F.flocks.some(f => f.live)
  }
  return { ...F, mesh, draw }
}
