// Живая трава вокруг игрока: кустики стоят на постоянных местах и появляются только рядом.
import * as THREE from 'three'
import { surface } from '../render/surface.js'

const hash = (i, j, k = 0) => { const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s) }
const CELL = 3, R = 34, PER = 24

export function createGrass(map, open) {
  const pos = [], nor = [], uv = [], idx = []
  // Кустик из изогнутых травинок.
  for (let b = 0; b < 9; b++) {
    const a = b * 2.399 + .3,
      r = .03 + .15 * hash(b, 1),
      h = .16 + .2 * hash(b, 2),
      lean = .05 + .15 * hash(b, 3),
      w = .011 + .006 * hash(b, 4),
      cx = Math.cos(a) * r,
      cz = Math.sin(a) * r,
      tx = -Math.sin(a),
      tz = Math.cos(a),
      n0 = pos.length / 3
    for (let s = 0; s < 3; s++) {
      const t = s / 2, o = lean * t * t, y = h * t, ww = w * (1 - t * .85)
      for (const q of [-1, 1]) {
        pos.push(cx + Math.cos(a) * o + tx * ww * q, y, cz + Math.sin(a) * o + tz * ww * q)
        nor.push(Math.cos(a) * .35, 1, Math.sin(a) * .35)
        uv.push(t, hash(b, 5))
      }
    }
    for (let s = 0; s < 2; s++) { const k = n0 + s * 2; idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3) }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  const side = Math.ceil(R / CELL) * 2 + 1, max = side * side * PER
  const mat = surface({ side: THREE.DoubleSide, grain: .1 }, {
    vertexPars: 'varying vec2 vG;', vertex: 'vG=uv;',
    begin: `vec2 ip=instanceMatrix[3].xz; float fd=distance(ip,cameraPosition.xz); transformed.y*=1.-smoothstep(${(R * .6).toFixed(1)},${(R - 2).toFixed(1)},fd); float bend=uv.x*uv.x; transformed.x+=sin(uTime*1.7+ip.x*.6+ip.y*.3)*.045*bend; transformed.z+=cos(uTime*1.3+ip.y*.7)*.035*bend;`,
    fragmentPars: 'varying vec2 vG;', color: 'diffuseColor.rgb*=.5+.75*vG.x+.2*vG.y;'
  })
  const onBefore = mat.onBeforeCompile
  mat.onBeforeCompile = s => {
    onBefore(s)
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;')
  }
  const mesh = new THREE.InstancedMesh(geo, mat, max); mesh.count = 0; mesh.frustumCulled = false; mesh.receiveShadow = true
  mesh.setColorAt(0, new THREE.Color(1, 1, 1))
  const cache = new Map(),
    M = new THREE.Matrix4(),
    Q = new THREE.Quaternion(),
    T = new THREE.Vector3(),
    S = new THREE.Vector3(),
    UP = new THREE.Vector3(0, 1, 0),
    dry = new THREE.Color('#a49a5a'),
    lush = new THREE.Color('#5f7a34'),
    c = new THREE.Color()
  const roomy = (x, z) => open(x, z) && !map.isWater(x, z) && !map.paved(x, z)
  function tufts(i, j) {
    const key = i * 100003 + j; let a = cache.get(key); if (a) return a
    const m = [], col = []
    for (let k = 0; k < PER; k++) {
      const x = (i + hash(i, j, k)) * CELL, z = (j + hash(j, i, k + 40)) * CELL; if (!roomy(x, z)) continue
      const h = hash(i, j, k + 80), wet = .5 + .5 * Math.sin(x * .045 + 1.3) * Math.cos(z * .052), s = .42 + h * .62
      M.compose(T.set(x, 0, z), Q.setFromAxisAngle(UP, h * 40), S.set(s * 1.15, s * (.7 + wet * .5), s * 1.15))
      m.push(...M.elements)
      c.copy(dry).lerp(lush, Math.min(1, wet * .8 + hash(k, i, j) * .35))
      col.push(c.r, c.g, c.b)
    }
    a = { m, col, n: col.length / 3 }; cache.set(key, a); if (cache.size > 4000) cache.delete(cache.keys().next().value)
    return a
  }
  let li = 1e9, lj = 1e9
  function update(p) {
    mesh.visible = p.y < 26; if (!mesh.visible) return
    const ci = Math.floor(p.x / CELL), cj = Math.floor(p.z / CELL); if (ci === li && cj === lj) return
    li = ci; lj = cj; let n = 0; const A = mesh.instanceMatrix.array, C = mesh.instanceColor.array, h = (side - 1) / 2
    for (let j = -h; j <= h; j++) for (let i = -h; i <= h; i++) {
      if (Math.hypot(i, j) * CELL > R + CELL) continue
      const a = tufts(ci + i, cj + j)
      A.set(a.m, n * 16)
      C.set(a.col, n * 3)
      n += a.n
    }
    mesh.count = n; mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true
  }
  return { mesh, update }
}
