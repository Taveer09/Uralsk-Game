// Кольца гонок, столбы света над стартами, пассажирами и целью.
import * as THREE from 'three'

export function createMarkers() {
  const group = new THREE.Group(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), D = new THREE.Vector3(), C = new THREE.Color(), N = 24
  const inst = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.setColorAt(0, C.set(1, 1, 1)); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; group.add(m); return m }
  const rings = inst(new THREE.TorusGeometry(1, .042, 10, 56), new THREE.MeshBasicMaterial({ fog: false }), N)
  // Свет гаснет кверху: при сложении цветов чёрный верх просто не виден.
  const tube = new THREE.CylinderGeometry(1, 1, 1, 28, 1, true); tube.translate(0, .5, 0)
  const c = new Float32Array(tube.attributes.position.count * 3); for (let i = 0; i < c.length / 3; i++) c.fill(tube.attributes.position.getY(i) > .5 ? 0 : 1, i * 3, i * 3 + 3); tube.setAttribute('color', new THREE.BufferAttribute(c, 3))
  const beams = inst(tube, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }), N)
  const arrows = inst(new THREE.ConeGeometry(.42, .7, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ fog: false }), N)
  let pop = null
  const put = (m, r, g, b) => { if (m.count >= N) return; m.setMatrixAt(m.count, M); m.setColorAt(m.count, C.setRGB(r, g, b)); m.count++ }
  const beam = (x, y, z, r, h, col, k = 1) => { M.compose(P.set(x, y, z), Q.identity(), S.set(r, h, r)); put(beams, col[0] * k, col[1] * k, col[2] * k) }
  const COL = { fly: [.25, .75, 1.3], web: [.95, .95, 1.05], car: [1.3, .62, .16], fare: [.3, 1.2, .45], goal: [1.3, 1.0, .22] }
  return {
    group,
    pop(ring) { pop = { ...ring, t: 0 } },
    update(dt, tasks, eye, t, night) {
      rings.count = beams.count = arrows.count = 0; const dim = 1 - night * .45, near = (x, z, r) => Math.hypot(x - eye.x, z - eye.z) < r
      const ring = (g, r, col, k) => { M.compose(P.set(g.x, g.y, g.z), Q.setFromUnitVectors(Z, D.set(g.dx, 0, g.dz)), S.set(r, r, r)); put(rings, col[0] * k, col[1] * k, col[2] * k) }
      const run = tasks.run
      if (run) {
        const R = run.c.rings
        for (let i = Math.min(R.length - 1, run.i + 3); i >= run.i; i--) { const first = i === run.i; ring(R[i], R[i].r * (first ? 1 + .025 * Math.sin(t * 6) : 1), i === R.length - 1 ? COL.fare : COL.goal, (first ? 1.9 : i === run.i + 1 ? .7 : .35) * dim) }
        if (run.c.type === 'car') beam(R[run.i].x, 0, R[run.i].z, R[run.i].r, 9, COL.goal, .4 * dim)
      } else if (!tasks.ride) for (const c of tasks.courses) if (near(c.start.x, c.start.z, 900)) {
        // Вблизи столб почти прозрачный, чтобы не слепил; издалека заметен.
        const d = Math.hypot(c.start.x - eye.x, c.start.z - eye.z), k = Math.max(.12, Math.min(1, (d - 8) / 70)); beam(c.start.x, 0, c.start.z, 1.7, 26, COL[c.type], .42 * k * dim); beam(c.start.x, .05, c.start.z, 1.7 + .2 * Math.sin(t * 2.4), .7, COL[c.type], .6 * dim)
      }
      for (const h of tasks.fares) { beam(h.x, 0, h.z, .75, 9, COL.fare, .55 * dim); M.compose(P.set(h.x, 2.75 + .12 * Math.sin(t * 4), h.z), Q.setFromAxisAngle(D.set(0, 1, 0), t * 2), S.set(1, 1, 1)); put(arrows, .35 * dim, 1.5 * dim, .5 * dim) }
      const goal = tasks.ride ? tasks.ride.to : tasks.mark; if (goal) { const k = Math.max(.16, Math.min(1, (Math.hypot(goal.x - eye.x, goal.z - eye.z) - 15) / 160)); beam(goal.x, 0, goal.z, tasks.ride ? 5 : 3, 60, COL.goal, .5 * k * dim); beam(goal.x, .05, goal.z, tasks.ride ? 5 : 3, .8, COL.goal, .6 * dim) }
      if (pop) { pop.t += dt * 2.6; if (pop.t >= 1) pop = null; else ring(pop, pop.r * (1 + pop.t * .7), COL.goal, 2 * (1 - pop.t)) }
      for (const m of [rings, beams, arrows]) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true }
    }
  }
}
