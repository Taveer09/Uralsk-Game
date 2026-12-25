// Собирает людей для игры: тело и анимации Quaternius (CC0) + своя одежда поверх тела.
// Исходники лежат в raw/ (не в Git), где их взять, написано в ASSETS.md.
// Запуск: npm run people → src/data/people.pack (gzip)
import { gzipSync } from 'node:zlib'
import fs from 'node:fs'
import { MeshoptSimplifier } from 'meshoptimizer'

const RAW = new URL('../raw/', import.meta.url).pathname
await MeshoptSimplifier.ready

// ---------- чтение glTF ----------
function load(path) {
  const b = fs.readFileSync(RAW + path)
  if (path.endsWith('.glb')) { const n = b.readUInt32LE(12); return { g: JSON.parse(b.subarray(20, 20 + n)), bin: b.subarray(20 + n + 8) } }
  return { g: JSON.parse(b), bin: fs.readFileSync(RAW + path.replace('.gltf', '.bin')) }
}
function accessor({ g, bin }, i) {
  const a = g.accessors[i], v = g.bufferViews[a.bufferView], n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type]
  const T = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType],
    size = T.BYTES_PER_ELEMENT,
    at = (v.byteOffset || 0) + (a.byteOffset || 0),
    step = v.byteStride || n * size
  const o = new Float64Array(a.count * n),
    d = new DataView(bin.buffer, bin.byteOffset),
    get = { 1: T === Int8Array ? 'getInt8' : 'getUint8', 2: T === Int16Array ? 'getInt16' : 'getUint16', 4: T === Float32Array ? 'getFloat32' : 'getUint32' }[size]
  const k = a.normalized ? 1 / (2 ** (size * 8 - (T.name[0] === 'I' ? 1 : 0)) - 1) : 1
  for (let j = 0; j < a.count; j++) for (let c = 0; c < n; c++) o[j * n + c] = d[get](at + j * step + c * size, true) * k
  return o
}

// ---------- математика ----------
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]
const qinv = q => [-q[0], -q[1], -q[2], q[3]]
const rot = (q, v) => {
  const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0])
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]
}
const slerp = (a, b, t) => {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]
  const s = d < 0 ? -1 : 1
  d *= s
  let u, v
  if (d > .9995) { u = 1 - t; v = t } else { const o = Math.acos(d), n = Math.sin(o); u = Math.sin((1 - t) * o) / n; v = Math.sin(t * o) / n }
  const r = [0, 1, 2, 3].map(i => a[i] * u + b[i] * v * s), l = Math.hypot(...r)
  return r.map(x => x / l)
}
const lerp = (a, b, t) => a + (b - a) * t,
  clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)),
  smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }

// ---------- скелет ----------
const clips1 = load('anim1/UAL1_Standard.glb'), clips2 = load('anim2/UAL2_Standard.glb')
const NAMES = (() => { const g = clips1.g; return g.skins[0].joints.map(j => g.nodes[j].name).filter(n => !/leaf/.test(n)) })()
const IDX = Object.fromEntries(NAMES.map((n, i) => [n, i]))
function skeleton(src) {
  const { g } = src, by = Object.fromEntries(g.nodes.map((n, i) => [n.name, i])), par = {}
  g.nodes.forEach((n, i) => n.children?.forEach(c => { par[c] = i }))
  const parent = NAMES.map(n => {
    let p = par[by[n]]
    while (p !== undefined && !(g.nodes[p].name in IDX)) p = par[p]
    return p === undefined ? -1 : IDX[g.nodes[p].name]
  })
  const q = NAMES.map(n => g.nodes[by[n]].rotation || [0, 0, 0, 1]), t = NAMES.map(n => g.nodes[by[n]].translation || [0, 0, 0]), G = [], P = []
  NAMES.forEach((_, i) => {
    const p = parent[i]
    G[i] = p < 0 ? q[i] : qmul(G[p], q[i])
    P[i] = p < 0 ? t[i] : rot(G[p], t[i]).map((v, k) => v + P[p][k])
  })
  return { parent, q, t, G, P }
}

// ---------- сетка: точки с весами ----------
// mesh: { p:[[x,y,z]], uv:[[u,v]], w:[Map joint→вес], tri:[[a,b,c]], part }
function meshOf(src, k, part, headOnly) {
  const pr = src.g.meshes[k].primitives[0],
    P = accessor(src, pr.attributes.POSITION),
    U = accessor(src, pr.attributes.TEXCOORD_0),
    I = accessor(src, pr.indices),
    m = { p: [], uv: [], w: [], tri: [], part }
  const node = src.g.nodes.find(n => n.mesh === k),
    J = !headOnly && accessor(src, pr.attributes.JOINTS_0),
    W = !headOnly && accessor(src, pr.attributes.WEIGHTS_0),
    names = !headOnly && src.g.skins[0].joints.map(j => src.g.nodes[j].name)
  for (let i = 0; i < P.length / 3; i++) {
    let p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]
    if (headOnly) {
      if (node.scale) p = p.map((v, c) => v * node.scale[c])
      if (node.rotation) p = rot(node.rotation, p)
      if (node.translation) p = p.map((v, c) => v + node.translation[c])
    }
    const w = new Map()
    if (headOnly) w.set(IDX.Head, 1)
    else for (let c = 0; c < 4; c++) {
      const v = W[i * 4 + c]
      if (v > 0) {
        const n = names[J[i * 4 + c]].replace(/_04_leaf|_leaf/, s => s === '_leaf' ? '' : '_03'), j = IDX[n]
        w.set(j, (w.get(j) || 0) + v)
      }
    }
    m.p.push(p); m.uv.push([U[i * 2], U[i * 2 + 1]]); m.w.push(w)
  }
  for (let i = 0; i < I.length; i += 3) m.tri.push([I[i], I[i + 1], I[i + 2]])
  return m
}
const clone = m => ({ p: m.p.map(v => [...v]), uv: m.uv.map(v => [...v]), w: m.w.map(v => new Map(v)), tri: m.tri.map(t => [...t]), part: m.part })
function weld(m, eps = 1e-4) {
  const key = new Map(), to = [], o = { p: [], uv: [], w: [], tri: [], part: m.part }
  m.p.forEach((v, i) => {
    const k = v.map(x => Math.round(x / eps)).join()
    let j = key.get(k)
    if (j === undefined) { key.set(k, j = o.p.length); o.p.push([...v]); o.uv.push(m.uv[i]); o.w.push(m.w[i]) }
    to[i] = j
  })
  for (const t of m.tri) { const [a, b, c] = t.map(i => to[i]); if (a !== b && b !== c && a !== c) o.tri.push([a, b, c]) }
  return o
}
const mixW = (a, b, t) => {
  const o = new Map()
  for (const [j, v] of a) o.set(j, v * (1 - t))
  for (const [j, v] of b) o.set(j, (o.get(j) || 0) + v * t)
  return o
}
// Оставляет часть сетки, где f(p) ≥ 0, край режется ровно.
function clip(m, f) {
  const o = { p: [], uv: [], w: [], tri: [], part: m.part }, d = m.p.map(f), to = new Map(), cut = new Map()
  const keep = i => {
    let j = to.get(i)
    if (j === undefined) { to.set(i, j = o.p.length); o.p.push([...m.p[i]]); o.uv.push([...m.uv[i]]); o.w.push(m.w[i]) }
    return j
  }
  const edge = (a, b) => {
    const k = a < b ? a + ':' + b : b + ':' + a
    let j = cut.get(k)
    if (j === undefined) {
      const t = clamp(d[a] / (d[a] - d[b]))
      cut.set(k, j = o.p.length)
      o.p.push(m.p[a].map((v, c) => lerp(v, m.p[b][c], t)))
      o.uv.push(m.uv[a].map((v, c) => lerp(v, m.uv[b][c], t)))
      o.w.push(mixW(m.w[a], m.w[b], t))
    }
    return j
  }
  for (const t of m.tri) {
    const poly = []
    for (let i = 0; i < 3; i++) {
      const a = t[i], b = t[(i + 1) % 3]
      if (d[a] >= 0) poly.push(keep(a))
      if (d[a] >= 0 !== d[b] >= 0) poly.push(edge(a, b))
    }
    for (let i = 1; i + 1 < poly.length; i++) if (poly[0] !== poly[i] && poly[i] !== poly[i + 1] && poly[0] !== poly[i + 1]) o.tri.push([poly[0], poly[i], poly[i + 1]])
  }
  return o
}
function normals(m) {
  const n = m.p.map(() => [0, 0, 0])
  for (const [a, b, c] of m.tri) {
    const A = m.p[a],
      B = m.p[b],
      C = m.p[c],
      u = [0, 1, 2].map(i => B[i] - A[i]),
      v = [0, 1, 2].map(i => C[i] - A[i]),
      k = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    for (const i of [a, b, c]) for (let q = 0; q < 3; q++) n[i][q] += k[q]
  }
  return n.map(v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l) })
}
// Сглаживание убирает рельеф мышц, край ткани скользит только вдоль края.
function relax(m, times, keepW = 0) {
  const nb = m.p.map(() => new Set()), count = new Map()
  for (const t of m.tri) for (let i = 0; i < 3; i++) {
    const a = t[i], b = t[(i + 1) % 3]
    nb[a].add(b)
    nb[b].add(a)
    const k = a < b ? a * 1e6 + b : b * 1e6 + a
    count.set(k, (count.get(k) || 0) + 1)
  }
  const rim = new Map()
  for (const [k, c] of count) if (c === 1) {
    const a = Math.floor(k / 1e6), b = k % 1e6
    for (const [x, y] of [[a, b], [b, a]]) (rim.get(x) || rim.set(x, []).get(x)).push(y)
  }
  for (let r = 0; r < times; r++) {
    const q = m.p.map((v, i) => {
      const l = rim.get(i) || [...nb[i]]
      if (!l.length) return v
      const s = [0, 0, 0]
      for (const j of l) for (let c = 0; c < 3; c++) s[c] += m.p[j][c] / l.length
      return v.map((x, c) => lerp(x, s[c], .5))
    })
    m.p = q
    if (r < keepW) m.w = m.w.map((w, i) => {
      let o = new Map()
      const l = [...nb[i]]
      for (const j of l) for (const [k, v] of m.w[j]) o.set(k, (o.get(k) || 0) + v / l.length * .5)
      for (const [k, v] of w) o.set(k, (o.get(k) || 0) + v * .5)
      return o
    })
  }
  return m
}
const inflate = (m, f) => {
  const n = normals(m)
  m.p = m.p.map((p, i) => { const o = f(p, n[i]); return p.map((v, c) => v + n[i][c] * o) })
  return m
}
// Сетка-лента: rows × cols, точка и веса задаются функцией.
function sheet(rows, cols, part, fn, closed = true) {
  const m = { p: [], uv: [], w: [], tri: [], part }
  for (let i = 0; i <= rows; i++) for (let j = 0; j < cols + (closed ? 0 : 1); j++) {
    const { p, w, uv } = fn(i / rows, j / cols)
    m.p.push(p)
    m.w.push(new Map(w))
    m.uv.push(uv || [j / cols, i / rows])
  }
  const n = cols + (closed ? 0 : 1)
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const a = i * n + j, b = i * n + (j + 1) % n, c = a + n, d = b + n
    m.tri.push([a, c, b], [b, c, d])
  }
  return m
}

// ---------- пропорции ----------
function reshape(sk, cfg) {
  const P = []
  NAMES.forEach((n, i) => {
    const p = sk.parent[i], s = cfg.bone(n)
    P[i] = p < 0 ? [...sk.P[i]] : sk.P[i].map((v, c) => P[p][c] + (v - sk.P[p][c]) * s[c])
  })
  const t = P.map((v, i) => { const p = sk.parent[i]; return p < 0 ? v : rot(qinv(sk.G[p]), v.map((x, c) => x - P[p][c])) }), S = NAMES.map(cfg.flesh)
  const warp = m => {
    m.p = m.p.map((p, i) => {
      const o = [0, 0, 0]
      let q = p
      if ((m.w[i].get(IDX.Head) || 0) > .3) q = cfg.head(p)
      for (const [j, w] of m.w[i]) for (let c = 0; c < 3; c++) o[c] += w * (P[j][c] + S[j][c] * (q[c] - sk.P[j][c]))
      return o
    })
    return m
  }
  return { sk: { ...sk, P, t }, warp }
}
const isArm = n => /clavicle|upperarm|lowerarm/.test(n), isLeg = n => /thigh|calf/.test(n)
const MALE = {
  bone: n => /^upperarm/.test(n) ? [.86, 1, 1] : /^thigh/.test(n) ? [.88, 1, 1] : /^neck/.test(n) ? [1, .96, 1] : [1, 1, 1],
  flesh: n => /upperarm/.test(n) ? [1, .76, .78] : /lowerarm/.test(n) ? [1, .84, .86] : /clavicle/.test(n) ? [.86, .92, .84] : isLeg(n) ? [.86, 1, .88] : /spine_03/.test(n) ? [.84, 1, .86] : /spine|pelvis/.test(n) ? [.9, 1, .92] : /neck/.test(n) ? [.84, 1, .86] : /Head/.test(n) ? [1.02, 1.03, 1.03] : /hand|index|middle|ring|pinky|thumb/.test(n) ? [.96, .9, .92] : [1, 1, 1],
  // Челюсть мягче и уже: обычное молодое лицо.
  head: ([x, y, z]) => { const j = smooth(1.70, 1.60, y); return [x * (1 - .11 * j), y + .006 * j, z - .004 * j] }
}
const FEMALE = {
  bone: n => /^thigh/.test(n) ? [.94, 1, 1] : [1, 1, 1],
  flesh: n => isLeg(n) ? [.88, 1, .88] : /pelvis/.test(n) ? [.93, 1, .9] : /upperarm|lowerarm/.test(n) ? [1, .92, .92] : [1, 1, 1],
  head: p => p
}

// ---------- одежда ----------
// Части: 0 кожа, 1 верх, 2 низ, 3 обувь, 4 подошва, 5 волосы, 6 глаза, 7 манжеты и резинка, 8 брови
const side = x => x < 0 ? 'r' : 'l'
function top(body, sk, o) {
  const sx = sk.P[IDX.upperarm_l][0], ay = sk.P[IDX.upperarm_l][1], az = sk.P[IDX.lowerarm_l][2], ny = sk.P[IDX.neck_01][1]
  let m = weld(body)
  m = clip(m, p => p[1] - o.hem); m = clip(m, p => o.sleeve - Math.abs(p[0]))
  m = clip(m, p => p[1] < ny - .16 ? 1 : Math.hypot(p[0] / o.neck[0], (p[2] - o.neck[2]) / o.neck[1]) - 1)
  m = clip(m, p => ny + .01 + Math.max(0, Math.abs(p[0]) - .075) * 1.6 - p[1])
  m = weld(m); m.part = 1; relax(m, o.relax, 6)
  inflate(m, p => o.loose)
  m.p = m.p.map(p => {
    let [x, y, z] = p; const a = Math.abs(x)
    // рукав: не уже заданного радиуса
    if (a > sx + .02) {
      const t = (a - sx) / (o.sleeve - sx),
        r = lerp(o.arm[0], o.arm[1], t),
        k = smooth(sx + .02, sx + .09, a),
        l = Math.hypot(y - ay, z - az) || 1e-3,
        w = Math.max(l, r)
      y = ay + (y - ay) * lerp(1, w / l, k)
      z = az + (z - az) * lerp(1, w / l, k)
    }
    else if (y < ay - .1) { // туловище: прямой свободный крой
      const cz = -.005, l = Math.hypot(x / o.box[0], (z - cz) / o.box[1]), k = smooth(ay - .1, ay - .22, y)
      if (l < 1) { x *= lerp(1, 1 / l, k); z = cz + (z - cz) * lerp(1, 1 / l, k) }
    }
    return [x, y, z]
  })
  relax(m, 3)
  return m
}
function bottom(body, sk, o) {
  let m = weld(body); m = clip(m, p => o.waist - p[1]); m = clip(m, p => p[1] - o.end); m = weld(m); m.part = 2; relax(m, o.relax, 6)
  inflate(m, () => o.loose)
  const hip = sk.P[IDX.thigh_l], knee = sk.P[IDX.calf_l], foot = sk.P[IDX.foot_l]
  m.p = m.p.map(([x, y, z]) => {
    if (y > hip[1] - .13) return [x, y, z]
    const s = Math.sign(x) || 1,
      t = y > knee[1] ? 0 : (knee[1] - y) / (knee[1] - foot[1]),
      cx = s * lerp(hip[0], foot[0], .5),
      cz = y > knee[1] ? knee[2] : lerp(knee[2], foot[2] + .012, t),
      top = hip[1] - .13,
      k = clamp((top - y) / (top - o.end))
    const r = lerp(o.leg[0], o.leg[1], k), l = Math.hypot(x - cx, z - cz) || 1e-3, w = lerp(l, Math.max(l, r), smooth(0, .25, k))
    // штанины не проходят одна сквозь другую
    let nx = cx + (x - cx) * w / l; if (nx * s < .006) nx = s * .006
    return [nx, y, cz + (z - cz) * w / l]
  })
  relax(m, 2)
  return m
}
function shoes(sk, kind) {
  const out = [], f = sk.P[IDX.foot_l], b = sk.P[IDX.ball_l]
  // z, полуширина, верх, низ носка
  const S = kind === 'flat' ? [[-.155, .004, .03], [-.148, .024, .05], [-.12, .032, .062], [-.08, .034, .064], [-.03, .034, .05], [.02, .039, .04],
    [.06, .043, .034], [.1, .038, .028], [.128, .02, .022], [.136, .004, .016]]
    : [[-.166, .006, .05], [-.158, .03, .088], [-.13, .041, .108], [-.09, .044, .112], [-.05, .043, .104], [-.01, .044, .088], [.03, .048, .074],
      [.07, .051, .062], [.105, .047, .053], [.135, .032, .043], [.148, .008, .03]]
  for (const s of [1, -1]) {
    const L = s > 0 ? 'l' : 'r',
      sole = kind === 'flat' ? .008 : .027,
      at = v => {
        const q = v * (S.length - 1), i = Math.min(S.length - 2, q | 0), t = q - i
        return S[i].map((x, c) => lerp(x, S[i + 1][c], t * t * (3 - 2 * t) * .5 + t * .5))
      }
    const w = z => { const k = smooth(b[2] - .035, b[2] + .03, z); return [[IDX['foot_' + L], 1 - k], [IDX['ball_' + L], k]] },
      ox = z => s * (f[0] + .006 * smooth(-.05, .1, z))
    out.push(sheet(16, 14, 3, (v, u) => {
      const [z, hw, h] = at(v),
        a = u * Math.PI * 2,
        c = Math.cos(a),
        q = Math.sin(a),
        y = sole * .7 + (h - sole * .7) * Math.pow(Math.max(0, q), .75)
      return { p: [ox(z) + c * Math.pow(Math.abs(c), -.25) * hw * (1 - .32 * Math.max(0, q)), y, z], w: w(z) }
    }))
    out.push(sheet(16, 14, 4, (v, u) => {
      const [z, hw] = at(v), a = u * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), k = hw + (kind === 'flat' ? .002 : .006)
      return { p: [ox(z) + Math.sign(c) * Math.pow(Math.abs(c), .55) * k, (q > 0 ? 1 : 0) * sole + (q > 0 ? 0 : 0) + smooth(.1, .15, z) * .006,
        z * (kind === 'flat' ? 1.01 : 1.03)], w: w(z) }
    }))
  }
  return out
}
function hood(sk, o) {
  const c = [0, sk.P[IDX.neck_01][1] - .022, sk.P[IDX.neck_01][2] + .008]
  // Капюшон лежит на спине: тонкий спереди, толстый и низкий сзади.
  return [sheet(26, 12, 1, (v, u) => {
    const a = v * Math.PI * 2,
      back = .5 - .5 * Math.cos(a),
      b = u * Math.PI * 2,
      r = lerp(.016, .045, back * back),
      R = lerp(.074, .096, back),
      dx = Math.sin(a),
      dz = Math.cos(a),
      drop = back * back * .04 + (1 - back) * .03
    const flat = 1 + back * .75, ro = Math.cos(b) * r, y = Math.sin(b) * r * flat
    return { p: [c[0] + dx * (R * 1.05 + ro), c[1] - drop + y + .026, c[2] + dz * (R + ro) - back * .02],
      w: [[IDX.spine_03, 1 - .35 * (1 - back)], [IDX.neck_01, .35 * (1 - back)]] }
  })]
}
function skirt(sk, hem) {
  const P = sk.P, y0 = P[IDX.spine_01][1] + .03
  return sheet(12, 30, 2, (v, u) => {
    const a = u * Math.PI * 2,
      y = lerp(y0, hem, v),
      k = v,
      rx = lerp(.142, .19, smooth(0, .35, k)) + k * .075,
      rz = lerp(.112, .148, smooth(0, .35, k)) + k * .085,
      wave = 1 + Math.sin(a * 9) * .035 * k,
      x = Math.sin(a) * rx * wave,
      z = Math.cos(a) * rz * wave - .02
    const t = smooth(.12, .85, k) * .78, l = clamp(.5 + x / .16)
    return { p: [x, y, z], w: [[IDX.pelvis, 1 - t], [IDX.thigh_l, t * l], [IDX.thigh_r, t * (1 - l)]] }
  })
}
const band = (sk, y, rx, rz, h, w, cz = -.005) => sheet(3, 28, 7, (v, u) => {
  const a = u * Math.PI * 2, b = Math.sin(v * Math.PI) * .006
  return { p: [Math.sin(a) * (rx + b), y - v * h, cz + Math.cos(a) * (rz + b)], w }
})
const cuff = (x, y, z, r, len, w, part = 7) => sheet(3, 14, part, (v, u) => {
  const a = u * Math.PI * 2 * Math.sign(x), b = Math.sin(v * Math.PI) * .003
  return { p: [x + Math.sign(x) * v * len, y + Math.sin(a) * (r + b), z + Math.cos(a) * (r + b)], w }
})

// ---------- люди ----------
function person(file, cfg) {
  const src = load(`people/${file}.gltf`), sk0 = skeleton(src), { sk, warp } = reshape(sk0, cfg), body = warp(meshOf(src, 2, 0)), n = src.g.meshes
  const brows = warp(meshOf(src, 0, 8)), eyes = warp(meshOf(src, 1, 6)), hair = f => warp(meshOf(load(`people/${f}.gltf`), 0, 5, true))
  // Кожа под одеждой не нужна.
  const skin = f => { let m = clone(body); for (const g of f) m = clip(m, g); return m }
  return { sk, body, brows, eyes, hair, skin }
}
const M = person('Superhero_Male_FullBody', MALE), F = person('Superhero_Female_FullBody', FEMALE)
const wrist = M.sk.P[IDX.hand_l][0], armY = M.sk.P[IDX.upperarm_l][1], armZ = M.sk.P[IDX.lowerarm_l][2]
// Поверхность кожи: снаружи области одежды (max — «хотя бы одно условие»).
const aboveNeck = (sk, p) => p[1] - sk.P[IDX.neck_01][1] - Math.max(0, Math.abs(p[0]) - .062) * 4
const outTop = (sk, sleeve, neck) => p => Math.max(Math.abs(p[0]) - sleeve,
  p[1] < sk.P[IDX.neck_01][1] - .16 ? -1 : .9 - Math.hypot(p[0] / neck[0], (p[2] - neck[2]) / neck[1]), sk.P[IDX.pelvis][1] - p[1], aboveNeck(sk, p))
const jeansM = () => bottom(M.body, M.sk, { waist: 1.02, end: .04, relax: 14, loose: .012, leg: [.082, .074] })
const PARTS = {
  hoodie() {
    const { sk } = M, e = wrist - .022, neck = [.058, .064, -.03], hem = .925
    const t = top(M.body, sk, { hem, sleeve: e, neck, relax: 22, loose: .02, arm: [.072, .052], box: [.182, .13] }),
      w = [[IDX.pelvis, .62], [IDX.spine_01, .38]]
    return { sk, list: [M.skin([p => Math.max(Math.abs(p[0]) - (e - .02),
      .88 - Math.hypot(p[0] / neck[0], (p[2] - neck[2]) / neck[1]) - (p[1] < 1.36 ? 9 : 0), aboveNeck(sk, p))]), t, ...hood(sk), jeansM(), ...shoes(sk), band(sk, hem + .012, .176, .125, .055, w), ...[1, -1].map(s => cuff(s * (e - .012), armY, armZ, .041, .05, [[IDX['lowerarm_' + side(s)], .8], [IDX['hand_' + side(s)], .2]])), M.brows, M.eyes, M.hair('Hair_SimpleParted')] }
  },
  tee() {
    const { sk } = M, e = .335, neck = [.066, .07, -.03]
    return { sk, list: [M.skin([outTop(sk, e - .03, neck), p => p[1] - .97]),
      top(M.body, sk, { hem: .90, sleeve: e, neck, relax: 18, loose: .013, arm: [.074, .072], box: [.176, .122] }), jeansM(), ...shoes(sk), M.brows, M.eyes, M.hair('Hair_SimpleParted')] }
  },
  shorts() {
    const { sk } = M, e = .345, neck = [.066, .07, -.03], torso = outTop(sk, e - .03, neck)
    return { sk, list: [M.skin([p => p[1] > .97 ? torso(p) : .56 - p[1], p => p[1] - .055]),
      top(M.body, sk, { hem: .89, sleeve: e, neck, relax: 18, loose: .015, arm: [.076, .078], box: [.18, .126] }), bottom(M.body, sk, { waist: 1.02, end: .50, relax: 14, loose: .014, leg: [.09, .1] }), ...shoes(sk), M.brows, M.eyes, M.hair('Hair_Buzzed')] }
  },
  girl() {
    const { sk } = F, e = .27, neck = [.075, .085, -.015]
    return { sk, list: [F.skin([outTop(sk, e - .03, neck), p => p[1] - .95]),
      top(F.body, sk, { hem: .92, sleeve: e, neck, relax: 7, loose: .009, arm: [.055, .056], box: [.13, .095] }), bottom(F.body, sk, { waist: 1.0, end: .055, relax: 9, loose: .008, leg: [.07, .062] }), ...shoes(sk), F.brows, F.eyes, F.hair('Hair_Long')] }
  },
  dress() {
    const { sk } = F, e = .24, neck = [.082, .095, -.01], torso = outTop(sk, e - .03, neck)
    return { sk, list: [F.skin([p => p[1] > .95 ? torso(p) : .62 - p[1], p => p[1] - .03]),
      top(F.body, sk, { hem: 1.05, sleeve: e, neck, relax: 5, loose: .008, arm: [.053, .058], box: [.12, .088] }), skirt(sk, .5), ...shoes(sk, 'flat'), F.brows, F.eyes, F.hair('Hair_Buns')] }
  }
}

// ---------- упаковка ----------
const chunks = []; let at = 0
const push = a => {
  const pad = (4 - at % 4) % 4
  if (pad) { chunks.push(Buffer.alloc(pad)); at += pad }
  const o = at, b = Buffer.from(a.buffer, a.byteOffset, a.byteLength)
  chunks.push(b)
  at += b.length
  return o
}
const head = { joints: NAMES, parent: null, chars: {}, meshes: {}, clips: {} }

function pack(name, { sk, list }, lods) {
  const V = [], tri = []
  for (const m of list) {
    // Нормали считаем по склеенным точкам, иначе на швах развёртки видны полосы.
    const key = new Map(), n = m.p.map(() => null), W = weld(m, 2e-5), wn = normals(W)
    W.p.forEach((p, i) => key.set(p.map(x => Math.round(x / 2e-5)).join(), wn[i]))
    m.p.forEach((p, i) => { n[i] = key.get(p.map(x => Math.round(x / 2e-5)).join()) || [0, 1, 0] })
    const base = V.length
    m.p.forEach((p, i) => V.push({ p, n: n[i], uv: m.uv[i], w: m.w[i], part: m.part }))
    for (const t of m.tri) tri.push(t.map(i => i + base))
  }
  const used = new Map(), order = []
  const idx = new Uint32Array(tri.length * 3)
  tri.flat().forEach((v, i) => { let k = used.get(v); if (k === undefined) { used.set(v, k = order.length); order.push(v) } idx[i] = k })
  const full = order.length, fp = new Float32Array(full * 3), fa = new Float32Array(full * 4)
  order.forEach((v, i) => { const q = V[v]; fp.set(q.p, i * 3); fa.set([...q.n, q.part], i * 4) })
  let L = lods.map(k => k ? MeshoptSimplifier.simplifyWithAttributes(idx, fp, 3, fa, 4, [.02, .02, .02, 1], null, k * 3, 1, [])[0] : idx)
  // Точки, которые не нужны ни одному варианту, выбрасываем.
  const keep = new Map(), left_ = []
  L = L.map(a => a.map(v => { let k = keep.get(v); if (k === undefined) { keep.set(v, k = left_.length); left_.push(order[v]) } return k }))
  const n = left_.length,
    P = new Int16Array(n * 4),
    N = new Int8Array(n * 4),
    U = new Uint16Array(n * 2),
    J = new Uint8Array(n * 4),
    W = new Uint8Array(n * 4)
  left_.forEach((v, i) => {
    const q = V[v], w = [...q.w].filter(x => x[1] > .004).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = w.reduce((a, b) => a + b[1], 0) || 1
    let left = 255
    P.set([...q.p.map(x => Math.round(x * 16000)), q.part], i * 4)
    N.set(q.n.map(x => Math.round(x * 127)), i * 4)
    U.set(q.uv.map(x => Math.round(clamp(x - Math.floor(x === 1 ? 0 : x)) * 65535)), i * 2)
    w.forEach(([j, x], c) => {
      const b = c === w.length - 1 ? left : Math.min(left, Math.round(x / sum * 255))
      J[i * 4 + c] = j
      W[i * 4 + c] = b
      left -= b
    })
    if (!w.length) W[i * 4] = 255
  })
  head.meshes[name] = { char: sk === F.sk ? 'f' : 'm', n, p: push(P), nor: push(N), uv: push(U), j: push(J), w: push(W), lods: L.map(a => [push(Uint16Array.from(a)), a.length]) }
  console.log(name.padEnd(8), n, 'точек, треугольники:', L.map(a => a.length / 3).join(' / '))
}
pack('hoodie', PARTS.hoodie(), [0, 4200, 900]); for (const k of ['tee', 'shorts', 'girl', 'dress']) pack(k, PARTS[k](), [5200, 900])

for (const [k, c] of [['m', M], ['f', F]]) {
  head.parent = c.sk.parent
  head.chars[k] = { t: c.sk.t.flat().map(v => +v.toFixed(5)), q: c.sk.q.flat().map(v => +v.toFixed(5)) }
}

// ---------- анимации ----------
const FPS = 20, manH = skeleton(clips1).P[IDX.pelvis][1]
const USE = [[clips1, ['Idle_Loop', 'Idle_Talking_Loop', 'Walk_Loop', 'Walk_Formal_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Jump_Start', 'Jump_Loop',
  'Jump_Land', 'Swim_Fwd_Loop', 'Swim_Idle_Loop', 'Driving_Loop', 'Sitting_Idle_Loop', 'Sitting_Talking_Loop', 'Roll', 'Interact', 'Dance_Loop', 'Spell_Simple_Shoot']], [clips2, ['Idle_FoldArms_Loop', 'Idle_TalkingPhone_Loop', 'NinjaJump_Start', 'NinjaJump_Idle_Loop', 'NinjaJump_Land', 'ClimbUp_1m', 'OverhandThrow', 'Yes']]]
for (const [src, names] of USE) {
  const { g } = src, rest = skeleton(src)
  for (const name of names) {
    const a = g.animations.find(x => x.name === name), tr = {}
    for (const c of a.channels) {
      const s = a.samplers[c.sampler]
      tr[g.nodes[c.target.node].name + '.' + c.target.path] = { t: accessor(src, s.input), v: accessor(src, s.output), step: s.interpolation === 'STEP' }
    }
    const dur = Math.max(...Object.values(tr).map(x => x.t[x.t.length - 1])),
      loop = /Loop/.test(name),
      n = Math.max(2, Math.round(dur * FPS) + (loop ? 0 : 1))
    const Q = new Int16Array(n * NAMES.length * 3), T = new Int16Array(n * 3)
    const at = (x, time, k) => {
      let i = 0
      while (i + 2 < x.t.length && x.t[i + 1] <= time) i++
      const f = x.t.length < 2 ? 0 : clamp((time - x.t[i]) / (x.t[i + 1] - x.t[i])),
        A = [...x.v.subarray(i * k, i * k + k)],
        B = x.t.length < 2 ? A : [...x.v.subarray(i * k + k, i * k + 2 * k)]
      return k === 4 ? slerp(A, B, f) : A.map((v, c) => lerp(v, B[c], f))
    }
    for (let f = 0; f < n; f++) {
      const time = loop ? f / n * dur : f / (n - 1) * dur
      NAMES.forEach((j, i) => {
        let q = tr[j + '.rotation'] ? at(tr[j + '.rotation'], time, 4) : rest.q[i]
        if (q[3] < 0) q = q.map(v => -v)
        Q.set(q.slice(0, 3).map(v => Math.round(v * 32767)), (f * NAMES.length + i) * 3)
      })
      const p = tr['pelvis.translation'] ? at(tr['pelvis.translation'], time, 3) : rest.t[IDX.pelvis]
      T.set(p.map(v => Math.round(v / manH * 16000)), f * 3)
    }
    head.clips[name] = { n, dur: +dur.toFixed(3), loop, q: push(Q), t: push(T) }
  }
}
const js = Buffer.from(JSON.stringify(head)), pre = Buffer.alloc(4); pre.writeUInt32LE(js.length)
const pad = Buffer.alloc((4 - js.length % 4) % 4, 32); pre.writeUInt32LE(js.length + pad.length)
fs.writeFileSync(new URL('../src/data/people.pack', import.meta.url), gzipSync(Buffer.concat([pre, js, pad, ...chunks]), { level: 9 }))
console.log('клипов', Object.keys(head.clips).length, ', people.pack', (at / 1024).toFixed(0), 'КБ')
