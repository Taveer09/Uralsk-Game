// Земля, вода, берега, парки, дороги, мосты, рельсы.
// Плоские слои рисуются по порядку, без проверки глубины, поэтому никогда не мерцают.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { surface, shared, AIR } from '../render/surface.js'
import { fieldLayer } from './sport.js'

const flatGeo = (v, idx, y = 0) => {
  const n = v.length / 2, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { pos[i * 3] = v[i * 2] / 10; pos[i * 3 + 1] = y; pos[i * 3 + 2] = v[i * 2 + 1] / 10; nor[i * 3 + 1] = 1 }
  // Все треугольники лицом вверх.
  const o = new Uint32Array(idx.length)
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]]
    const cr = (v[b * 2] - v[a * 2]) * (v[c * 2 + 1] - v[a * 2 + 1]) - (v[b * 2 + 1] - v[a * 2 + 1]) * (v[c * 2] - v[a * 2])
    o[i] = a; o[i + 1] = cr > 0 ? c : b; o[i + 2] = cr > 0 ? b : c
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  g.setIndex(new THREE.BufferAttribute(o, 1))
  return g
}

// Лента вдоль ломаной. uv: x — поперёк в метрах от оси, y — вдоль; aRoad: половина ширины, длина, класс.
export function ribbon(out, p, n, w, cls, y = 0) {
  const base = out.pos.length / 3, h = w / 2
  let s = 0
  const total = (() => { let t = 0; for (let i = 1; i < n; i++) t += Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]); return t })()
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1)
    let d1x = p[i * 2] - p[a * 2], d1z = p[i * 2 + 1] - p[a * 2 + 1], d2x = p[b * 2] - p[i * 2], d2z = p[b * 2 + 1] - p[i * 2 + 1]
    if (i) s += Math.hypot(d1x, d1z)
    const l1 = Math.hypot(d1x, d1z) || 1, l2 = Math.hypot(d2x, d2z) || 1
    d1x /= l1; d1z /= l1; d2x /= l2; d2z /= l2
    if (!i) { d1x = d2x; d1z = d2z } if (i === n - 1) { d2x = d1x; d2z = d1z }
    let tx = d1x + d2x, tz = d1z + d2z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl
    const m = Math.min(1.8, 1 / Math.max(.35, tx * d1x + tz * d1z)), nx = -tz * h * m, nz = tx * h * m
    // Концы чуть длиннее, чтобы перекрёстки были без щелей.
    const e = i === 0 ? -h * .7 : i === n - 1 ? h * .7 : 0
    out.pos.push(p[i * 2] + nx + tx * e, y, p[i * 2 + 1] + nz + tz * e, p[i * 2] - nx + tx * e, y, p[i * 2 + 1] - nz + tz * e)
    out.uv.push(h, s, -h, s); out.road.push(h, total, cls, h, total, cls)
    if (i) { const k = base + i * 2; out.idx.push(k - 2, k, k - 1, k - 1, k, k + 1) }
  }
}
// Ширина улицы вместе с тротуарами.
const wide = r => r.w + (r.c <= 1 ? 5.4 : r.c === 2 ? 4.2 : 0)
// Попадает ли точка на удлинённый конец улицы: там уже плитка или асфальт, и трава не растёт.
export function roadEnds(map) {
  const grid = new Map(), CELL = 24
  for (const r of map.roads) for (const [i, j] of [[0, 1], [r.n - 1, r.n - 2]]) {
    const x = r.p[i * 2], z = r.p[i * 2 + 1], dx = x - r.p[j * 2], dz = z - r.p[j * 2 + 1], l = Math.hypot(dx, dz) || 1, h = wide(r) / 2
    const e = { x, z, dx: dx / l, dz: dz / l, h: h + .15, len: h * .7 + .2 }, R = h * 1.3 + 1
    for (let b = Math.floor((z - R) / CELL); b <= (z + R) / CELL; b++) for (let a = Math.floor((x - R) / CELL); a <= (x + R) / CELL; a++) {
      const k = a + ':' + b; (grid.get(k) || grid.set(k, []).get(k)).push(e)
    }
  }
  return (x, z) => (grid.get(Math.floor(x / CELL) + ':' + Math.floor(z / CELL)) || []).some(e => {
    const u = (x - e.x) * e.dx + (z - e.z) * e.dz, v = (x - e.x) * e.dz - (z - e.z) * e.dx
    return u > -.5 && u < e.len && Math.abs(v) < e.h
  })
}
const fresh = () => ({ pos: [], uv: [], road: [], idx: [] })
function ribbonGeo(o) {
  const g = new THREE.BufferGeometry(), nor = new Float32Array(o.pos.length)
  for (let i = 1; i < nor.length; i += 3) nor[i] = 1
  g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  g.setAttribute('uv2d', new THREE.Float32BufferAttribute(o.uv, 2))
  g.setAttribute('aRoad', new THREE.Float32BufferAttribute(o.road, 3))
  g.setIndex(o.idx)
  return g
}

export function createGround(map, stalls = []) {
  const group = new THREE.Group(), raw = map.raw
  const layer = (geo, mat, order) => {
    const m = new THREE.Mesh(geo, mat)
    m.renderOrder = order
    m.receiveShadow = true
    m.frustumCulled = false
    group.add(m)
    return m
  }
  const overlay = { alphaToCoverage: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide }

  // ---------- вода ----------
  const waterMat = new THREE.ShaderMaterial({
    uniforms: shared,
    vertexShader: `varying vec3 vW; void main(){ vW=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
    fragmentShader: `uniform float uTime; uniform sampler2D uNoise; varying vec3 vW; ${AIR}
      vec2 rip(vec2 p,float s){ float e=.7/s; float a=texture2D(uNoise,p).g; return vec2(texture2D(uNoise,p+vec2(.006,0.)).g-a,texture2D(uNoise,p+vec2(0.,.006)).g-a)*e; }
      void main(){
        vec3 v=vW-cameraPosition; float d=length(v); v/=d;
        float t=uTime*.012; vec2 g=rip(vW.xz*.021+vec2(t,-t*.6),.5)+rip(vW.zx*.063+vec2(-t*1.7,t),.8)+rip(vW.xz*.19+vec2(t*3.,t*2.),1.6);
        vec3 n=normalize(vec3(g.x*1.5,1.,g.y*1.5)*vec3(1.,1.+d*.0025,1.)), r=reflect(v,n); r.y=abs(r.y);
        float fr=.03+.97*pow(clamp(1.-dot(-v,n),0.,1.),5.);
        vec3 deep=(uHor*.30+uSunCol*.045)*vec3(.30,.36,.24)+vec3(.002,.003,.003);
        float silt=texture2D(uNoise,vW.xz*.0021).g; deep*=.75+.5*silt;
        vec3 c=mix(deep,skyColor(r),fr); c+=uSunCol*pow(max(dot(r,uSun),0.),420.)*7.; c+=uSunCol*pow(max(dot(r,uSun),0.),60.)*.10;
        float f=1.-exp(-pow(d*FOG,1.5)); c=mix(c,airColor(v),f*.92);
        gl_FragColor=vec4(c,1.);
      }`.replace('FOG', '.00026')
  })
  layer(flatGeo(raw.water.v, raw.water.i, map.WATER), waterMat, -12).receiveShadow = false

  // ---------- фонтаны и бассейны: каменный бортик и вода чуть выше земли ----------
  if (raw.pools?.length) {
    const stone = { pos: [], idx: [] }, wet = { pos: [], idx: [] }, RIM = .38, TOP = .42
    for (const f of raw.pools) {
      const ring = []; for (let i = 0; i < f.length; i += 2) ring.push(new THREE.Vector2(f[i] / 10, f[i + 1] / 10))
      if (THREE.ShapeUtils.area(ring) < 0) ring.reverse()
      const n = ring.length, w0 = wet.pos.length / 3
      for (const q of ring) wet.pos.push(q.x, TOP - .12, q.y)
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(ring, [])) wet.idx.push(w0 + a, w0 + c, w0 + b)
      const out = ring.map((q, i) => {
        const a = ring[(i + n - 1) % n], b = ring[(i + 1) % n], u = q.clone().sub(a).normalize(), v = b.clone().sub(q).normalize(), nx = u.y + v.y, ny = -u.x - v.x, l = Math.hypot(nx, ny) || 1
        const k = RIM * Math.min(2, 2 / l); return new THREE.Vector2(q.x + nx / l * k, q.y + ny / l * k)
      })
      // Наружная стенка, верх и внутренняя стенка бортика: у каждой грани свои вершины, чтобы рёбра были чёткими.
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, face = (...p) => { const b = stone.pos.length / 3; for (const q of p) stone.pos.push(...q); stone.idx.push(b, b + 1, b + 2, b, b + 2, b + 3) }
        const A = out[i], B = out[j], C = ring[j], D = ring[i]
        face([A.x, 0, A.y], [A.x, TOP, A.y], [B.x, TOP, B.y], [B.x, 0, B.y]); face([A.x, TOP, A.y], [D.x, TOP, D.y], [C.x, TOP, C.y], [B.x, TOP, B.y]); face([D.x, TOP, D.y], [D.x, 0, D.y], [C.x, 0, C.y], [C.x, TOP, C.y])
      }
    }
    for (const [o, mat] of [[stone, surface({ color: '#b3aea4', grain: .4, scale: .5, side: THREE.DoubleSide })], [wet, waterMat]]) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3)); g.setIndex(o.idx); g.computeVertexNormals()
      const m = new THREE.Mesh(g, mat); m.receiveShadow = mat !== waterMat; m.castShadow = false; group.add(m)
    }
  }

  // ---------- берега ----------
  {
    const pos = [], nor = [], idx = [], W = map.WATER - .1
    for (const s of map.shores) {
      const r = s.ring, n = r.length / 2
      // С какой стороны вода, решает проверка у середины самой длинной стороны.
      let li = 0, ll = 0
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, l = Math.hypot(r[j * 2] - r[i * 2], r[j * 2 + 1] - r[i * 2 + 1])
        if (l > ll) { ll = l; li = i }
      }
      const j = (li + 1) % n, ex = (r[j * 2] - r[li * 2]) / ll, ez = (r[j * 2 + 1] - r[li * 2 + 1]) / ll
      const mx = (r[j * 2] + r[li * 2]) / 2, mz = (r[j * 2 + 1] + r[li * 2 + 1]) / 2
      const side = map.isWater(mx - ez * 1.5, mz + ex * 1.5) ? 1 : -1, base = pos.length / 3
      for (let i = 0; i < n; i++) {
        const a = (i + n - 1) % n, b = (i + 1) % n
        let tx = r[b * 2] - r[a * 2], tz = r[b * 2 + 1] - r[a * 2 + 1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l
        const nx = -tz * side, nz = tx * side
        pos.push(r[i * 2] - nx * 1.2, .02, r[i * 2 + 1] - nz * 1.2, r[i * 2] + nx * 4.2, W, r[i * 2 + 1] + nz * 4.2)
        nor.push(nx * .5, .86, nz * .5, nx * .5, .86, nz * .5)
        const k = base + i * 2, q = base + b * 2
        idx.push(k, k + 1, q, q, k + 1, q + 1)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    g.setIndex(idx)
    layer(g, surface({ color: '#a08e6e', side: THREE.DoubleSide, grain: .8, scale: .12 },
      { color: 'diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.45,.42,.38),mix(diffuseColor.rgb,vec3(.13,.15,.05),smoothstep(-1.6,-.2,vW.y)*smoothstep(.35,.6,nB.g)),smoothstep(-2.6,-1.6,vW.y));' }), -11)
  }

  // ---------- суша ----------
  // Сухая летняя степь: трава, выгоревшие пятна, голая земля. Вблизи видны травинки.
  const GRASS = `float gd=length(vW-cameraPosition), bl=texture2D(uNoise,vW.xz*vec2(2.3,.9)).r, bl2=texture2D(uNoise,vW.zx*vec2(3.1,1.3)+.4).r, nr=smoothstep(45.,6.,gd);`
  // moist > 0 — трава гуще и зеленее (газоны, парки), но узор общий, поэтому границ участков не видно.
  const meadow = moist => `${GRASS} float lm=texture2D(uNoise,vW.xz*.0037).g+texture2D(uNoise,vW.zx*.0011).g-1., lo=texture2D(uNoise,vW.xz*.031).g;
      vec3 dry=vec3(.250,.205,.100), green=vec3(.098,.108,.046), soil=vec3(.235,.180,.120);
      vec3 q=mix(green,dry,smoothstep(-.22,.20,lm+(lo-.5)*.5-${moist.toFixed(2)})); q=mix(q,soil,smoothstep(.60,.78,lo+(nA.r-.5)*.5-${(moist * .3).toFixed(3)})*.8);
      diffuseColor.rgb=q*(1.+(bl*bl2-.25)*1.9*nr);`
  layer(flatGeo(raw.land.v, raw.land.i), surface({ color: '#7d7a4c', grain: .5, scale: .11 }, { color: meadow(0) }), -10)
  const kinds = ['#666a42', '#5e653c', '#4b5434', '#bfa97c', '#56713f', '#5f5e5c', '#8f887d', '#75714a']
  for (const a of raw.areas) layer(flatGeo(a.v, a.i), surface({ color: kinds[a.k], grain: a.k === 5 || a.k === 6 ? .35 : .6, scale: .13, ...overlay },
    a.k === 4 ? { color: `${GRASS} diffuseColor.rgb=mix(vec3(.090,.118,.046),vec3(.190,.170,.082),smoothstep(.38,.74,nB.g))*(1.+(bl*bl2-.25)*1.6*nr)*(.95+.1*step(.5,fract((vW.x*.8+vW.z*.6)/9.)));` } : a.k < 3 || a.k === 7 ? { color: meadow([.08, .11, .26, 0, 0, 0, 0, .04][a.k]) } : a.k === 6 ? { color: 'vec2 q=abs(fract(vW.xz/.6)-.5); diffuseColor.rgb*=1.-.25*smoothstep(.46,.5,max(q.x,q.y))*smoothstep(40.,10.,length(vW-cameraPosition));' } : {}), -9 + [0, .1, .2, .3, .6, .5, .05, .02].at(a.k))

  layer(...fieldLayer(map, overlay), -8)

  // ---------- дороги ----------
  const walk = fresh(), road = fresh(), path = fresh(), far = fresh()
  const list = [...map.roads].sort((a, b) => b.c - a.c)
  // Проезды и тропы не рисуем поверх асфальта стоянок: там и так ровное покрытие.
  const lots = new Map(), LOT = 16, five = raw.areas.find(a => a.k === 5)
  if (five) for (let i = 0; i < five.i.length; i += 3) {
    const t = [0, 1, 2].map(k => [five.v[five.i[i + k] * 2] / 10, five.v[five.i[i + k] * 2 + 1] / 10]), X = t.map(p => p[0]), Z = t.map(p => p[1])
    for (let a = Math.floor(Math.min(...X) / LOT); a <= Math.max(...X) / LOT; a++) for (let b = Math.floor(Math.min(...Z) / LOT); b <= Math.max(...Z) / LOT; b++) { const k = a * 4096 + b; (lots.get(k) || lots.set(k, []).get(k)).push(t) }
  }
  const inLot = (x, z) => (lots.get(Math.floor(x / LOT) * 4096 + Math.floor(z / LOT)) || []).some(([a, b, c]) => {
    const s = (p, q) => (q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0]), u = s(a, b), v = s(b, c), w = s(c, a); return u >= 0 && v >= 0 && w >= 0 || u <= 0 && v <= 0 && w <= 0
  })
  const outside = r => { // куски дороги вне стоянок
    const q = {}, runs = []; let run = null, hit = false
    const pts = []; for (let i = 0; i < r.n; i++) { const from = r.len[i], to = i + 1 < r.n ? r.len[i + 1] : from; pts.push([r.p[i * 2], r.p[i * 2 + 1]]); for (let s = from + 1.5; s < to - .7; s += 1.5) { map.pointOn(r, s, q); pts.push([q.x, q.z, 1]) } }
    pts.forEach(([x, z, mid], i) => {
      if (inLot(x, z)) { hit = true; if (run) { run.push(x, z); runs.push(run) } run = null; return }
      if (!run) run = i ? [pts[i - 1][0], pts[i - 1][1]] : []
      if (!mid || i + 1 < pts.length && inLot(pts[i + 1][0], pts[i + 1][1])) run.push(x, z)
    })
    if (run) runs.push(run)
    return hit ? runs.filter(p => p.length > 3).map(p => ({ ...r, p, n: p.length / 2 })) : [r]
  }
  for (const r of list.flatMap(r => r.c > 2 ? outside(r) : [r])) {
    if (r.c <= 1) ribbon(walk, r.p, r.n, wide(r), r.c)
    else if (r.c === 2) ribbon(walk, r.p, r.n, wide(r), 9)
    ribbon(r.c >= 4 ? path : road, r.p, r.n, r.w, r.c)
  }
  for (const f of raw.farRoads) {
    const p = new Float32Array(f.length - 1)
    for (let i = 1; i < f.length; i++) p[i - 1] = f[i] / 10
    ribbon(far, p, p.length / 2, f[0] / 10, 7)
  }
  // Рваный край грунта: трава и пыль заходят друг на друга пятнами, а не по линейке. Прозрачность идёт в сглаживание (alphaToCoverage), поэтому край без зубцов. a — ширина языков, b — зерно.
  const ragged = (a, b) => `{ diffuseColor.a=clamp((edgeE-.04-${a.toFixed(2)}*smoothstep(.2,.8,edgeS)-${b.toFixed(2)}*(edgeF-.5))/edgeP+.5,0.,1.); if(diffuseColor.a<.02) discard; }`
  const EDGE = 'float edgeS=texture2D(uNoise,vW.xz*.17).g, edgeF=texture2D(uNoise,vW.xz*.55).r, edgeE=vI.x-abs(vR.x), edgeP=fwidth(edgeE)+.6*(fwidth(edgeS)+fwidth(edgeF))+.002; '
  const roadVary = { vertexPars: 'attribute vec2 uv2d; attribute vec3 aRoad; varying vec2 vR; varying vec3 vI;', vertex: 'vR=uv2d; vI=aRoad;',
    fragmentPars: 'varying vec2 vR; varying vec3 vI;' }
  layer(ribbonGeo(walk), surface({ color: '#8f8a82', grain: .35, scale: .3, ...overlay }, {
    ...roadVary, color: `${EDGE} if(vI.z>8.){ ${ragged(1.5, .9)} diffuseColor.rgb=mix(vec3(.215,.170,.115),vec3(.125,.130,.050),smoothstep(.42,.66,nB.g)*.7); } else { float row=floor(vR.y/.2); vec2 q=vec2(fract(vR.x/.4+mod(row,2.)*.5),fract(vR.y/.2)); float ln=max(step(q.x,.05),step(q.y,.09)); float cl=smoothstep(32.,8.,length(vW-cameraPosition)); diffuseColor.rgb*=1.-ln*.35*cl; diffuseColor.rgb*=.90+.2*fract(sin(dot(vec2(floor(vR.x/.4+mod(row,2.)*.5),row),vec2(12.9,78.2)))*43758.5); }`
  }), -7)
  // Разметка стоянок: потёртые белые полосы между местами.
  if (stalls.length) {
    const pos = [], idx = [], seen = new Set()
    for (const s of stalls) for (const e of [-1.3, 1.3]) {
      const dx = Math.sin(s.yaw), dz = Math.cos(s.yaw), x = s.x + dz * e, z = s.z - dx * e, k = Math.round(x * 2) + ':' + Math.round(z * 2)
      if (seen.has(k)) continue
      seen.add(k)
      const n = pos.length / 3
      for (const [a, b] of [[-2.4, -.055], [2.4, -.055], [2.4, .055], [-2.4, .055]]) pos.push(x + dx * a + dz * b, 0, z + dz * a - dx * b)
      idx.push(n, n + 1, n + 2, n, n + 2, n + 3)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3))
    g.setIndex(idx)
    layer(g, surface({ color: '#c9c8c2', grain: .3, scale: .5, ...overlay },
      { color: 'float wr=nA.r*.6+nB.g*.4; diffuseColor.a=clamp((.66-wr)/(fwidth(wr)+.002)+.5,0.,1.); if(diffuseColor.a<.02) discard; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.115,.112,.108),smoothstep(35.,150.,distance(vW,cameraPosition)));' }), -5.3)
  }
  layer(ribbonGeo(path), surface({ color: '#908981', grain: .4, scale: .3, ...overlay },
    { ...roadVary, color: `${EDGE} if(vI.z>4.5){ ${ragged(.45, .5)} diffuseColor.rgb=vec3(.225,.180,.120); }` }), -6.5)
  const asphalt = {
    ...roadVary, color: `
      float ax=abs(vR.x), end=min(vR.y,vI.y-vR.y), px=fwidth(vR.x)+.001, gd=length(vW-cameraPosition), near=smoothstep(60.,10.,gd);
      ${EDGE} if(vI.z>2.5&&vI.z<3.5) ${ragged(.7, .6)} else if(vI.z>1.5&&vI.z<2.5) ${ragged(.28, .3)}
      // выгоревший асфальт: накатанные колеи, заплатки, трещины, пыль у обочины
      float big=texture2D(uNoise,vW.xz*.013).g; diffuseColor.rgb*=.86+.30*big;
      float lane=vI.x*.5; diffuseColor.rgb*=1.-.12*smoothstep(.5,.0,abs(abs(ax-lane)-.8));
      vec2 pt=floor(vec2(vR.x/2.6,vR.y/7.)); float ph=fract(sin(dot(pt+vI.y,vec2(41.3,17.7)))*4373.1); vec2 pf=fract(vec2(vR.x/2.6,vR.y/7.)); if(vI.z<3.5) diffuseColor.rgb*=1.-.24*step(.88,ph)*step(.08,pf.x)*step(pf.x,.92)*step(.1,pf.y);
      float cr=texture2D(uNoise,vW.xz*.09).b; diffuseColor.rgb*=1.-.34*(1.-smoothstep(.0,.055,cr))*near*smoothstep(.5,.62,big);
      if(vI.z>2.5&&vI.z<3.5) diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.20,.165,.12),.55*smoothstep(.35,.65,nB.g));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.205,.175,.135),smoothstep(vI.x-1.1,vI.x,ax)*.55);
      float clear=smoothstep(9.,11.,end), white=0.;
      if(vI.z<1.5){
        float dash=step(.55,fract(vR.y/9.)), mid=vI.x>5.5?smoothstep(.06+px,.06,abs(ax-.16)):smoothstep(.07+px,.07,ax)*dash, ln=vI.x>5.5?smoothstep(.06+px,.06,abs(ax-vI.x*.5))*dash:0., edge=smoothstep(.06+px,.06,abs(ax-(vI.x-.55)));
        white=max(max(edge*.7,mid),ln)*clear;
        white=max(white,step(5.,end)*step(end,8.6)*step(.5,fract(vR.x/1.0))*step(ax,vI.x-.5)*step(40.,vI.y));
        white*=smoothstep(.22,.5,nA.g+.25*nA.r)*.85;
        // бордюр
        float curb=smoothstep(vI.x-.16-px,vI.x-.16,ax)*clear; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.40,.39,.37)*(.85+.15*step(.03,fract(vR.y))),curb);
      }
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.61,.58),white);`
  }
  layer(ribbonGeo(road), surface({ color: '#6b6965', grain: .42, scale: .9, ...overlay }, asphalt), -6)
  layer(ribbonGeo(far), surface({ color: '#6b6965', grain: .4, scale: .12, ...overlay }, asphalt), -6.2)

  // ---------- рельсы ----------
  const sleepers = fresh(), rails = fresh()
  for (const r of raw.rails) {
    const p = Float32Array.from(r, n => n / 10), n = p.length / 2
    if (n < 2) continue
    ribbon(sleepers, p, n, 3.2, 0); ribbon(rails, p, n, 1.7, 0)
  }
  if (sleepers.pos.length) {
    layer(ribbonGeo(sleepers), surface({ color: '#6d655c', grain: .8, scale: .7, ...overlay },
      { ...roadVary, color: 'diffuseColor.rgb*=.75+.5*step(.5,fract(vR.y/.8))*step(abs(vR.x),1.25);' }), -5.5)
    layer(ribbonGeo(rails), surface({ color: '#8a7f78', grain: .2, gloss: .5, ...overlay },
      { ...roadVary, color: 'float rd=abs(abs(vR.x)-vI.x+.06), rp=fwidth(vR.x)+.001; diffuseColor.a=clamp((min(rd+.5*rp,.06)-max(rd-.5*rp,-.06))/rp,0.,1.); if(diffuseColor.a<.02) discard;' }), -5.4)
  }

  // ---------- мосты: борта, перила, опоры ----------
  const parts = [], box = (w, h, d, x, y, z, a) => { const g = new THREE.BoxGeometry(w, h, d); g.rotateY(a); g.translate(x, y, z); parts.push(g) }
  for (const r of map.bridges) for (let i = 0; i + 1 < r.n; i++) {
    const ax = r.p[i * 2], az = r.p[i * 2 + 1], bx = r.p[i * 2 + 2], bz = r.p[i * 2 + 3], l = Math.hypot(bx - ax, bz - az)
    if (l < 1) continue
    const dx = (bx - ax) / l, dz = (bz - az) / l, a = Math.atan2(dx, dz), mx = (ax + bx) / 2, mz = (az + bz) / 2, h = r.w / 2 + (r.c < 3 ? 1.4 : .2)
    for (const s of [-1, 1]) {
      const ox = -dz * h * s, oz = dx * h * s
      box(.3, 1, l, mx + ox, -.55, mz + oz, a); box(.12, .1, l, mx + ox, 1.05, mz + oz, a)
      for (let k = 1.5; k < l; k += 3) box(.1, 1.1, .1, ax + dx * k + ox, .5, az + dz * k + oz, a)
    }
    if (r.c < 3) for (let k = 12; k < l - 6; k += 24) if (map.isWater(ax + dx * k, az + dz * k)) box(r.w * .8, 3.4, 1.4, ax + dx * k, -2, az + dz * k, a)
  }
  if (parts.length) {
    const m = new THREE.Mesh(mergeGeometries(parts), surface({ color: '#a29d94', grain: .5, scale: .2 }))
    m.castShadow = m.receiveShadow = true
    group.add(m)
  }
  return group
}
