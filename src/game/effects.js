// Нить паутины, пыль, брызги и дым.
import * as THREE from 'three'
import { shared } from '../render/surface.js'

export function createEffects() {
  const group = new THREE.Group(), N = 18, sp = new Float32Array(N * 6), g = new THREE.BufferGeometry(), idx = []
  for (let i = 0; i + 1 < N; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3) }
  g.setAttribute('position', new THREE.BufferAttribute(sp, 3)); g.setIndex(idx)
  const web = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#f4f6f8', side: THREE.DoubleSide, transparent: true, opacity: .92, fog: false }))
  web.frustumCulled = false
  web.visible = false
  group.add(web)
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Vector3(); let life = 0
  function strand(hand, anchor, cam, dt, t) {
    if (anchor) {
      a.copy(hand)
      b.set(anchor.x, anchor.y, anchor.z)
      life = 1
      const grow = Math.min(1, (anchor.age ?? 1) / .07)
      b.lerpVectors(a, b, grow)
    } else life = Math.max(0, life - dt * 5)
    web.visible = life > 0; if (!web.visible) return
    if (!anchor) { a.y -= dt * 9 } // отпущенная нить падает
    web.material.opacity = life * .92; web.material.color.setScalar(.95 - .55 * shared.uNight.value)
    d.subVectors(b, a); const len = d.length(), sag = anchor ? len * .012 : len * .12 * (1 - life)
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1); c.copy(a).addScaledVector(d, u); c.y -= Math.sin(u * Math.PI) * sag; c.x += Math.sin(u * 31 + t * 30) * .012 * (1 - u)
      const w = .011 + .0011 * c.distanceTo(cam.position); s.subVectors(cam.position, c).cross(d).normalize().multiplyScalar(w)
      sp.set([c.x + s.x, c.y + s.y, c.z + s.z, c.x - s.x, c.y - s.y, c.z - s.z], i * 6)
    }
    g.attributes.position.needsUpdate = true
  }

  const P = 260,
    pos = new Float32Array(P * 3),
    dat = new Float32Array(P * 4),
    colr = new Float32Array(P * 3),
    pg = new THREE.BufferGeometry(),
    list = Array.from({ length: P }, () => ({ t: 9, l: 1 }))
  pg.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  pg.setAttribute('aD', new THREE.BufferAttribute(dat, 4))
  pg.setAttribute('color', new THREE.BufferAttribute(colr, 3))
  const dust = new THREE.Points(pg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
    uniforms: { uH: shared.uHeight, uNight: shared.uNight, uNoise: shared.uNoise }, vertexShader: 'uniform float uH; attribute vec4 aD; attribute vec3 color; varying vec4 v; varying vec3 c; void main(){ v=aD; c=color; vec4 p=modelViewMatrix*vec4(position,1.); gl_PointSize=min(400.,uH*aD.x/max(.3,-p.z)); gl_Position=projectionMatrix*p; }', fragmentShader: 'uniform float uNight; uniform sampler2D uNoise; varying vec4 v; varying vec3 c; void main(){ vec2 q=gl_PointCoord-.5; float n=texture2D(uNoise,q*.35+v.z).g; float a=smoothstep(.5,.1,length(q)+(.5-n)*.35)*v.y; if(a<.004) discard; gl_FragColor=vec4(c*(1.-.82*uNight),a); }' }))
  dust.frustumCulled = false; dust.renderOrder = 5; group.add(dust); let at = 0
  function puff(x, y, z, n, o = {}) {
    for (let i = 0; i < n; i++) {
      const q = list[at], k = at; at = (at + 1) % P; const w = Math.random() * 6.283, v = (o.v || 3) * (.4 + Math.random() * .8)
      Object.assign(q, { t: 0, l: (o.life || .9) * (.6 + Math.random() * .7), vx: Math.cos(w) * v, vz: Math.sin(w) * v,
        vy: (o.up || .6) * (.3 + Math.random()), s: (o.size || .8) * (.6 + Math.random() * .7), grow: o.grow ?? 1.8, a: o.a || .35, g: o.g || 0 })
      pos.set([x + Math.cos(w) * (o.r || .2), y + .1, z + Math.sin(w) * (o.r || .2)], k * 3)
      const cc = o.color || [.52, .48, .42]
      colr.set(cc, k * 3)
      dat[k * 4 + 2] = Math.random()
    }
  }
  function update(dt) {
    for (let i = 0; i < P; i++) {
      const q = list[i]; if (q.t >= q.l) { dat[i * 4 + 1] = 0; continue }
      q.t += dt; const u = q.t / q.l, f = Math.exp(-2.6 * dt); if (!q.g) { q.vx *= f; q.vz *= f } q.vy -= q.g * dt
      pos[i * 3] += q.vx * dt
      pos[i * 3 + 1] += q.vy * dt
      pos[i * 3 + 2] += q.vz * dt
      dat[i * 4] = q.s * (1 + q.grow * u)
      dat[i * 4 + 1] = q.a * (1 - u) * Math.min(1, u * 9)
    }
    pg.attributes.position.needsUpdate = pg.attributes.aD.needsUpdate = pg.attributes.color.needsUpdate = true
  }
  return { group, strand, puff, update }
}
