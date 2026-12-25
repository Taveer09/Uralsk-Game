// Собирает игровую карту из выгрузки OpenStreetMap.
// Вход:  data/raw/centre.json.gz (подробный центр), city.json.gz (весь город), around.json.gz (подробности вокруг «Орала» и Самала)
// Выход: src/data/map.json — координаты в дециметрах, x = восток, z = юг; src/data/address.json — книга адресов для поиска.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { pack } from '../src/world/pack.js'
import { inSamal as samal } from '../src/data/facades.js'
import { gunzipSync } from 'node:zlib'
import earcut, { flatten } from 'earcut'
import pc from 'polygon-clipping'
import { writeAddresses } from './addresses.mjs'
import { zvezdochka } from './zvezdochka.mjs'

const load = f => JSON.parse(gunzipSync(readFileSync(new URL(`../data/raw/${f}`, import.meta.url)))).elements
const centre = load('centre.json.gz'), around = load('around.json.gz'), city = load('city.json.gz')
// Центр выгружен подробно (тропинки, магазины, деревья), остальной город — дома, улицы, рельсы и вода; around — дворы, магазины и зелень вокруг «Орала» и Самала.
// Центр идёт первым: от порядка домов зависит их вид.
const known1 = new Set(centre.map(e => e.type + e.id)), detail = [...centre, ...city.filter(e => !known1.has(e.type + e.id)), ...around]

// ---------- координаты ----------
const LAT0 = 51.206, LON0 = 51.3765
const CORE = { s: 51.178, w: 51.345, n: 51.234, e: 51.408 }      // центр с полной выгрузкой
const BOX = { s: 51.178, w: 51.345, n: 51.274, e: 51.478 }       // вся подробная карта: центр, ТРЦ «Орал», Самал
const KX = Math.cos(LAT0 * Math.PI / 180) * 111320, KZ = 111250
const X = lon => (lon - LON0) * KX, Z = lat => -(lat - LAT0) * KZ
detail.push(...zvezdochka(z => LAT0 - z / KZ, x => LON0 + x / KX))
const B = { x0: X(BOX.w), x1: X(BOX.e), z0: Z(BOX.n), z1: Z(BOX.s) }
const inCore = b => b.x > X(CORE.w) && b.x < X(CORE.e) && b.z > Z(CORE.n) && b.z < Z(CORE.s)
const W = { x0: B.x0 - 2600, x1: B.x1 + 3600, z0: B.z0 - 3200, z1: B.z1 + 900 } // земля и вода
const dm = n => Math.round(n * 10)
const flat = pts => pts.flatMap(p => [dm(p[0]), dm(p[1])])

let seed = 7
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296

const ptsOf = g => (g || []).filter(Boolean).map(p => [X(p.lon), Z(p.lat)])
const same = (a, b) => Math.abs(a[0] - b[0]) < .05 && Math.abs(a[1] - b[1]) < .05
const area2 = r => {
  let s = 0
  for (let i = 0, n = r.length; i < n; i++) { const a = r[i], b = r[(i + 1) % n]; s += a[0] * b[1] - b[0] * a[1] }
  return s / 2
}

// Кольцо без повтора последней точки, без почти совпадающих точек, обход с area2 > 0.
function clean(r, eps = .25) {
  const o = []
  for (const p of r) if (!o.length || Math.hypot(p[0] - o.at(-1)[0], p[1] - o.at(-1)[1]) > eps) o.push(p)
  while (o.length > 1 && Math.hypot(o[0][0] - o.at(-1)[0], o[0][1] - o.at(-1)[1]) <= eps) o.pop()
  // убрать точки на прямой
  for (let i = o.length - 1; i >= 0 && o.length > 3; i--) {
    const a = o[(i + o.length - 1) % o.length], b = o[i], c = o[(i + 1) % o.length]
    const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1
    if (Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / l < .12) o.splice(i, 1)
  }
  return area2(o) < 0 ? o.reverse() : o
}

// Дом с внутренним двором: двор соединяем с наружным контуром разрезом нулевой ширины, и дальше это обычное кольцо.
function withYards(r, inner) {
  for (const h of inner.map(q => clean(q)).filter(q => q.length > 2 && area2(q) > 40 && inside(r, q[0][0], q[0][1])).sort((a, b) => Math.min(...a.map(p => p[0])) - Math.min(...b.map(p => p[0])))) {
    const crosses = (a, b) => [r, h].some(o => o.some((p, i) => {
      const q = o[(i + 1) % o.length], s = (u, v, w) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0])
      if ([p, q].some(c => same(c, a) || same(c, b))) return false
      return s(a, b, p) * s(a, b, q) < 0 && s(p, q, a) * s(p, q, b) < 0
    }))
    let best = null, d0 = 1e9
    r.forEach((a, i) => h.forEach((b, j) => { const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d < d0 && !crosses(a, b)) { d0 = d; best = [i, j] } }))
    if (!best) continue
    const [i, j] = best, turn = [...h.slice(j), ...h.slice(0, j)], back = [turn[0], ...turn.slice(1).reverse()] // двор обходим в обратную сторону
    r = [...r.slice(0, i + 1), ...back, turn[0], ...r.slice(i)]
  }
  return r
}

// Склеить куски мультиполигона в кольца.
function rings(members, role) {
  const parts = members.filter(m => m.type === 'way' && (m.role || 'outer') === role).map(m => ptsOf(m.geometry)).filter(p => p.length > 1)
  const out = []
  while (parts.length) {
    const r = parts.shift()
    for (let grew = true; grew && !same(r[0], r.at(-1));) {
      grew = false
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i]
        if (same(r.at(-1), p[0])) r.push(...p.slice(1))
        else if (same(r.at(-1), p.at(-1))) r.push(...p.reverse().slice(1))
        else if (same(r[0], p.at(-1))) r.unshift(...p.slice(0, -1))
        else if (same(r[0], p[0])) r.unshift(...p.reverse().slice(0, -1))
        else continue
        parts.splice(i, 1); grew = true; break
      }
    }
    if (r.length > 3) out.push(r)
  }
  return out
}
const polyOf = e => e.type === 'relation'
  ? { outer: rings(e.members, 'outer'), inner: rings(e.members, 'inner') }
  : { outer: [ptsOf(e.geometry)], inner: [] }

// Минимальный описанный прямоугольник: центр, длинная и короткая стороны, угол.
function obb(r) {
  let best
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], l = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (l < .6) continue
    const c = (b[0] - a[0]) / l, s = (b[1] - a[1]) / l
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9
    for (const p of r) {
      const u = p[0] * c + p[1] * s, v = -p[0] * s + p[1] * c
      u0 = Math.min(u0, u)
      u1 = Math.max(u1, u)
      v0 = Math.min(v0, v)
      v1 = Math.max(v1, v)
    }
    const A = (u1 - u0) * (v1 - v0)
    if (!best || A < best.A) {
      const u = (u0 + u1) / 2, v = (v0 + v1) / 2
      best = { A, x: u * c - v * s, z: u * s + v * c, w: u1 - u0, d: v1 - v0, a: Math.atan2(s, c) }
    }
  }
  if (best && best.w < best.d) { [best.w, best.d] = [best.d, best.w]; best.a += Math.PI / 2 }
  return best
}
function inside(r, x, z) {
  let c = false
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < (r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c
  return c
}

// ---------- здания ----------
// 0 частный дом, 1 жилая многоэтажка, 2 общественное, 3 гараж/сарай, 4 промышленное, 5 старый купеческий дом, 6 храм, 7 мечеть, 8 стройка
const KIND = { house: 0, detached: 0, apartments: 1, dormitory: 1, residential: 1, garages: 3, garage: 3, shed: 3, roof: 3, service: 3, kiosk: 3,
  industrial: 4, warehouse: 4, hangar: 4, church: 6, cathedral: 6, mosque: 7, construction: 8 }
// Постройки без стен: 9 трибуна, 10 навес, беседка или заправка, 11 круглая башня у путей (по виду контура — водонапорная).
const OPEN = t => t.building === 'grandstand' ? 9 : t.building === 'roof' || t.building === 'carport' || t.amenity === 'shelter' || t.amenity === 'fuel' ? 10 : t.man_made === 'tower' || t.man_made === 'water_tower' ? 11 : 0
function guess(t, A, box, lat) {
  const b = t.building, w = box.d, l = box.w
  let kind = KIND[b]
  const n = t.name || ''
  if (/церк|собор|храм/i.test(n) || (t.amenity === 'place_of_worship' && t.religion === 'christian')) kind = 6
  if (/мечет|меші/i.test(n) || (t.amenity === 'place_of_worship' && t.religion === 'muslim')) kind = 7
  const slab = w > 8.5 && w < 19 && l > 30 && A > 330
  if (kind === undefined) {
    if (b !== 'yes') kind = 2
    else if (A < 32) kind = 3
    else if (A < 210) kind = 0
    else if (slab && !n && !t.shop && !t.amenity) kind = 1
    else if (lat < 51.2125 && A < 750 && inCore(box)) kind = 5
    else kind = A < 330 ? 0 : 2
  }
  if (kind === 1 && !slab && A < 230) kind = 0
  const floors = kind === 0 ? 1 : kind === 1 ? (l > 42 ? 5 : l > 34 ? 3 : 2) : kind === 2 ? (A > 900 ? 3 : 2) : kind === 5 ? 2 : kind === 8 ? 6 : 1
  return { kind, floors }
}
const FLOOR = [2.9, 2.9, 3.6, 2.7, 4.6, 3.7, 6, 6, 3.1]

const names = [], nameId = new Map()
const nameOf = s => { if (!s) return -1; if (!nameId.has(s)) { nameId.set(s, names.length); names.push(s) } return nameId.get(s) }

const buildings = [], solid = []
let known = 0, check = [0, 0, 0]
const taken = new Set()
for (const e of detail) {
  const t = e.tags || {}
  if (!t.building || t.building === 'no' || e.type === 'node') continue
  const { outer, inner } = polyOf(e)
  for (const raw of outer) {
    const r = withYards(clean(raw), inner)
    if (r.length < 3) continue
    const A = area2(r), box = obb(r)
    if (A < 9 || !box || box.x < B.x0 || box.x > B.x1 || box.z < B.z0 || box.z > B.z1) continue
    const g = guess(t, A, box, LAT0 - box.z / KZ)
    const lv = parseFloat(String(t['building:levels'] || '').replace(',', '.'))
    const hTag = parseFloat(t.height)
    if (lv) {
      known++
      if (g.kind < 3 || g.kind === 5) { const d = Math.abs(lv - g.floors); check[0]++; if (d < .6) check[1]++; if (d < 1.6) check[2]++ }
    }
    let { kind } = g
    if (lv >= 4 && kind === 0) kind = 1
    // Угловые и длинные безымянные дома от пяти этажей — жильё, а не конторы.
    if (lv >= 5 && kind === 2 && t.building === 'yes' && !t.name && !t.amenity && !t.office && !inCore(box)) kind = 1
    const floors = lv || g.floors
    const mall = t.shop === 'mall' && A > 3000
    let h = hTag || floors * (mall ? 5 : FLOOR[kind]) + (kind === 0 ? .4 : kind === 3 ? 0 : 1)
    if (kind === 6 && !hTag) h = Math.max(7, Math.min(13, Math.sqrt(A) * .42))
    if (kind === 7 && !hTag) h = Math.max(6, Math.min(11, Math.sqrt(A) * .3))
    const rect = A / box.A
    const pitched = (kind === 0 || (kind === 5 && A < 420)) && rect > .8 && box.d > 3.5 && box.d < 17 ? 1 : 0
    const rec = { kind, floors: Math.max(1, Math.round(floors)), h, name: t.name || '', r, box, pitched, known: lv || hTag ? 1 : 0, A, mall, addr: t['addr:street'] || '',
      plain: !t.name && !t['addr:housenumber'] && !t.shop && t.building === 'yes', garage: kind === 3 && (/^(garages?|shed)$/.test(t.building) || (t.building === 'yes' && !t.name && !t.shop && !t.amenity)) ? 1 : 0 }
    // Памятник отмечен на карте как здание: место занимает, но домом не становится.
    // Узкая длинная «достопримечательность» — это мемориальная стена, а не дом.
    const thin = t.tourism === 'attraction' && A / r.reduce((s, p, i) => s + Math.hypot(p[0] - r.at(i - 1)[0], p[1] - r.at(i - 1)[1]), 0) < 1.5
    if (thin || /^(monument|memorial)$/.test(t.historic)) { rec.statue = 1; solid.push(rec); taken.add(e.id); continue }
    if (OPEN(t)) Object.assign(rec, { kind: OPEN(t), open: t, pitched: 0, garage: 0 })
    buildings.push(rec)
    solid.push(rec)
    taken.add(e.id)
  }
}

// Большой безымянный дом среди частных — коттедж, а не контора. В Самале много двухэтажных: у подписанных домов там почти везде два этажа.
const inSamal = b => samal(b.box.x, b.box.z)
let cottages = 0
for (const b of buildings) {
  if (inCore(b.box)) continue
  if (b.kind === 2 && !b.name && b.plain | inSamal(b) && !b.known && b.A < 620 && b.box.w < 34) {
    let house = 0, big = 0
    for (const o of buildings) if (o !== b && Math.abs(o.box.x - b.box.x) < 60 && Math.abs(o.box.z - b.box.z) < 60) { if (o.kind === 0) house++; else if (o.kind === 1) big++ }
    if (house > 3 && house > big * 4) { b.kind = 0; b.floors = 2; b.h = 2 * FLOOR[0] + .4; b.pitched = b.A / b.box.A > .7 && b.box.d < 19 ? 1 : 0; cottages++ }
  }
  if (b.kind === 0 && !b.known && b.floors === 1 && inSamal(b) && b.A > 130) {
    const r = Math.abs(Math.sin(b.box.x * 12.9898 + b.box.z * 78.233) * 43758.5453) % 1
    if (r < (b.A > 210 ? .75 : .4)) { b.floors = 2; b.h = 2 * FLOOR[0] + .4; cottages++ }
  }
}
console.log(`коттеджей ${cottages}`)

// Этажи неизвестных домов берём у самых похожих по форме соседей с известной этажностью.
const refs = buildings.filter(b => b.known && b.kind !== 6 && b.kind !== 7)
function similar(b) {
  const near = refs.filter(o => o !== b && Math.abs(o.box.x - b.box.x) < 1800 && Math.abs(o.box.z - b.box.z) < 1800).map(o => [Math.hypot(o.box.x - b.box.x, o.box.z - b.box.z) / 300 + 3 * Math.abs(Math.log(o.box.w / b.box.w)) + 3 * Math.abs(Math.log(o.box.d / b.box.d)), o.floors]).sort((p, q) => p[0] - q[0]).slice(0, 5)
  const vote = {}
  for (const [d, f] of near) vote[f] = (vote[f] || 0) + 1 / (.15 + d)
  return +Object.entries(vote).sort((p, q) => q[1] - p[1])[0][0]
}
check = [0, 0, 0]
for (const b of buildings) {
  if (b.kind !== 1 && b.kind !== 2 && b.kind !== 5) {
    if (b.known && b.kind === 0) { check[0]++; if (b.floors === 1) check[1]++; if (b.floors < 3) check[2]++ }
    continue
  }
  const f = Math.min(similar(b), b.kind === 5 ? 3 : 12)
  if (b.known) { check[0]++; const d = Math.abs(f - b.floors); if (!d) check[1]++; if (d < 2) check[2]++; continue }
  // Название подсказывает предел: школа не бывает девятиэтажной, купеческий дом тоже.
  const cap = /үйі|купц|дом-музей|музей|ДЮСШ|баня|детск|ясли|балабақша/i.test(b.name) ? 2 : /школ|мектеп|гимнази|поликлиник|больниц|госпиталь|колледж|дворец|театр/i.test(b.name) ? 3 : 99
  b.floors = Math.min(cap, Math.max(b.kind === 1 ? 2 : 1, f))
  b.h = b.floors * FLOOR[b.kind] + 1
}

// Пристройки: безымянный домик, который касается стеной здания гораздо больше себя, — часть этого здания, а не деревянный дом или гараж.
const annex = [],
  wall = (p, r) => {
    let m = 9
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [ax, az] = r[j],
        dx = r[i][0] - ax,
        dz = r[i][1] - az,
        t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / (dx * dx + dz * dz || 1)))
      m = Math.min(m, Math.hypot(p[0] - ax - dx * t, p[1] - az - dz * t))
    }
    return m
  }
const touches = (a, b) => a.r.filter(p => wall(p, b.r) < .35 || inside(b.r, ...p)).length + b.r.filter(p => wall(p, a.r) < .35).length > 2
buildings.forEach((b, i) => {
  if (!b.plain || b.statue || ![0, 3, 5].includes(b.kind) || b.A < 32) return
  let host = -1
  buildings.forEach((o, j) => {
    if ((o.kind === 1 || o.kind === 2) && o.A > Math.max(450, b.A * 1.6) && Math.hypot(o.box.x - b.box.x, o.box.z - b.box.z) < (o.box.w + b.box.w) * .75 && (host < 0 || o.A > buildings[host].A) && touches(b, o)) host = j
  })
  if (host < 0) return
  b.kind = 2
  b.pitched = b.garage = 0
  if (!b.known) { b.floors = b.A < 260 ? 1 : Math.min(2, buildings[host].floors); b.h = b.floors * FLOOR[2] + 1 }
  annex.push(i, host)
})
console.log(`пристроек ${annex.length / 2}`)

// Дальние дома за пределами центра — простые коробки для горизонта.
const far = []
for (const e of city) {
  const t = e.tags || {}
  if (!t.building || taken.has(e.id) || e.type !== 'way') continue
  const r = clean(ptsOf(e.geometry))
  if (r.length < 3) continue
  const A = area2(r), box = obb(r)
  if (!box || A < 60) continue
  if (box.x > B.x0 && box.x < B.x1 && box.z > B.z0 && box.z < B.z1) continue
  if (box.x < W.x0 || box.x > W.x1 || box.z < W.z0 || box.z > W.z1) continue
  const lv = parseFloat(t['building:levels']) || guess(t, A, box, 52).floors
  far.push(dm(box.x), dm(box.z), dm(box.w), dm(box.d), Math.round(box.a * 1000), dm(lv * 3 + 1))
}

// ---------- вода и земля ----------
const box4 = b => [[[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1], [b.x0, b.z0]]]
const close = r => same(r[0], r.at(-1)) ? r : [...r, r[0]]
// Фонтаны и бассейны — не водоёмы: это неглубокие чаши с бортиком, земля под ними остаётся.
const seen = new Set(), waterPolys = [], pools = []
const isPool = t => t.amenity === 'fountain' || t.natural === 'water' && /fountain|pool|basin/.test(t.water || '')
for (const e of detail) if (e.type === 'way' && isPool(e.tags || {}) && !e.tags.building) {
  const p = ptsOf(e.geometry); if (p.length < 4 || !same(p[0], p.at(-1))) continue
  const c = clean(p, .3); if (c.length > 2 && area2(c) > 4 && area2(c) < 6000) pools.push(c)
}
for (const e of detail) {
  if (e.tags?.natural !== 'water' || seen.has(e.type + e.id) || isPool(e.tags) && e.type === 'way') continue
  seen.add(e.type + e.id)
  const { outer, inner } = polyOf(e)
  for (const o of outer) {
    if (o.length < 4) continue
    const c = clean(o, .8)
    if (c.length < 3 || area2(c) < 120) continue
    const holes = inner.map(h => clean(h, .8)).filter(h => h.length > 2 && inside(c, h[0][0], h[0][1])).map(close)
    waterPolys.push([close(c), ...holes])
  }
}
// Реки, у которых в карте есть только осевая линия, получают ширину.
const riverWidth = { 'Шаған': 34, 'Деркөл': 16, 'Жайық': 90 }
const bufferLine = (pts, w) => {
  const quads = []
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b] = [pts[i], pts[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (l < .5) continue
    const nx = -(b[1] - a[1]) / l * w / 2, nz = (b[0] - a[0]) / l * w / 2, ex = (b[0] - a[0]) / l * w * .25, ez = (b[1] - a[1]) / l * w * .25
    quads.push([[[a[0] + nx - ex, a[1] + nz - ez], [b[0] + nx + ex, b[1] + nz + ez], [b[0] - nx + ex, b[1] - nz + ez],
      [a[0] - nx - ex, a[1] - nz - ez], [a[0] + nx - ex, a[1] + nz - ez]]])
  }
  return quads
}
const areaHit = (x, z) => waterPolys.some(p => inside(p[0], x, z) && !p.slice(1).some(h => inside(h, x, z)))
const seenLine = new Set()
let buffered = 0
for (const e of detail) {
  if (e.tags?.waterway !== 'river' || seenLine.has(e.id)) continue
  seenLine.add(e.id)
  const p = ptsOf(e.geometry), w = riverWidth[e.tags.name] || 14
  for (let i = 0; i + 1 < p.length; i++) {
    const mx = (p[i][0] + p[i + 1][0]) / 2, mz = (p[i][1] + p[i + 1][1]) / 2
    if (!areaHit(mx, mz) || !areaHit(p[i][0], p[i][1])) { waterPolys.push(...bufferLine([p[i], p[i + 1]], w)); buffered++ }
  }
}
const round = poly => poly.map(r => r.map(p => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]))
let water = pc.union(...waterPolys.map(round).map(p => [p]))
water = pc.intersection(water, [box4(W)])
const land = pc.difference([box4(W)], water)

function tri(multi, minArea = 0) {
  const v = [], idx = []
  for (const poly of multi) {
    if (Math.abs(area2(poly[0])) < minArea) continue
    const f = flatten(poly.map(r => r.slice(0, -1))), base = v.length / 2
    for (const i of earcut(f.vertices, f.holes, 2)) idx.push(i + base)
    for (const c of f.vertices) v.push(dm(c))
  }
  return { v, i: idx }
}
const waterRings = water.flatMap(p => p.map(r => clean(r, .8))).filter(r => r.length > 2)

// ---------- дороги ----------
const ROAD = { motorway: [15, 0], trunk: [15, 0], primary: [14, 0], secondary: [11, 0], tertiary: [8.5, 1], primary_link: [6.5, 1],
  secondary_link: [6, 1], tertiary_link: [6, 1], unclassified: [6.5, 2], residential: [6, 2], living_street: [5, 2], service: [3.6, 3], pedestrian: [5, 4], footway: [2.2, 4], path: [1.4, 5], steps: [2.2, 4], track: [2.6, 5] }
const roads = []
for (const e of detail) {
  const t = e.tags || {}, spec = ROAD[t.highway]
  if (!spec || e.type !== 'way') continue
  const p = ptsOf(e.geometry)
  if (p.length < 2 || t.area === 'yes') continue
  let w = spec[0]
  const lanes = parseInt(t.lanes)
  if (lanes && spec[1] < 3) w = Math.max(5, lanes * 3.4 + 1)
  if (t.oneway === 'yes' && !lanes && spec[1] === 0) w = 8
  const back = t.oneway === '-1', one = back || t.oneway === 'yes' || t.oneway === '1' || t.junction === 'roundabout' || t.junction === 'circular'
  if (back) p.reverse()
  roads.push({ c: spec[1], w, name: t.name || '', bridge: t.bridge && t.bridge !== 'no' ? 1 : 0, one: one && spec[1] < 4 ? 1 : 0, p })
}
const farRoads = []
for (const e of city) {
  const t = e.tags || {}
  if (!['primary', 'secondary', 'trunk', 'motorway', 'tertiary'].includes(t.highway)) continue
  const p = ptsOf(e.geometry)
  if (p.every(q => q[0] > B.x0 && q[0] < B.x1 && q[1] > B.z0 && q[1] < B.z1)) continue
  if (p.every(q => q[0] < W.x0 || q[0] > W.x1 || q[1] < W.z0 || q[1] > W.z1)) continue
  farRoads.push({ w: ROAD[t.highway][0], p: p.filter((q, i) => !i || i === p.length - 1 || Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) > 4) })
}
const rails = detail.filter(e => e.tags?.railway === 'rail' && e.type === 'way').map(e => ptsOf(e.geometry)).filter(p => p.length > 1)

// ---------- зелень и площадки ----------
// 0 трава, 1 парк, 2 лес, 3 песок, 4 спортплощадка, 5 парковка, 6 промзона, 7 степь
function areaKind(t) {
  if (t.leisure === 'park' || t.leisure === 'garden') return 1
  if (t.natural === 'wood' || t.natural === 'scrub' || t.landuse === 'forest' || t.landuse === 'orchard') return 2
  if (t.natural === 'beach' || t.natural === 'sand') return 3
  if (t.leisure === 'pitch' || t.leisure === 'track' || t.leisure === 'playground') return 4
  if (t.amenity === 'parking') return /underground|multi-storey|rooftop/.test(t.parking || '') ? -1 : 5
  if (t.landuse === 'industrial' || t.landuse === 'garages' || t.landuse === 'construction') return 6
  if (t.landuse === 'grass' || t.landuse === 'flowerbed' || t.landuse === 'meadow') return 0
  if (['grassland', 'heath', 'wetland'].includes(t.natural)) return 7
  return -1
}
const greens = [], ponds = water.filter(p => Math.abs(area2(p[0])) < 60000).map(p => ({ p, x0: Math.min(...p[0].map(q => q[0])), x1: Math.max(...p[0].map(q => q[0])), z0: Math.min(...p[0].map(q => q[1])), z1: Math.max(...p[0].map(q => q[1])) }))
for (const e of detail) {
  const k = areaKind(e.tags || {})
  if (k < 0 || e.type === 'node') continue
  const { outer, inner } = polyOf(e)
  for (const o of outer) {
    if (o.length < 4 || !same(o[0], o.at(-1))) continue
    const c = clean(o, .4)
    if (c.length < 3 || area2(c) < 12) continue
    const wet = k === 5 || k === 4 ? [] : ponds.filter(w => w.x0 < Math.max(...c.map(p => p[0])) && w.x1 > Math.min(...c.map(p => p[0])) && w.z0 < Math.max(...c.map(p => p[1])) && w.z1 > Math.min(...c.map(p => p[1])))
    // Пруд внутри парка: вырезаем его из газона, иначе трава закроет воду.
    if (wet.length) {
      for (const poly of pc.difference([close(c), ...inner.map(h => clean(h, .4)).filter(h => h.length > 2 && inside(c, h[0][0], h[0][1])).map(close)], ...wet.map(w => w.p))) {
        const [o, ...h] = poly.map(q => clean(q, .4)); if (o.length > 2 && area2(o) >= 12) greens.push({ k, r: o, holes: h.filter(q => q.length > 2), A: area2(o) })
      }
      continue
    }
    greens.push({ k, r: c, holes: inner.map(h => clean(h, .4)).filter(h => h.length > 2 && inside(c, h[0][0], h[0][1])), A: area2(c) })
  }
}
// Две большие стоянки, перед «Оралом» и Asia Mall, видны на снимках с проспекта. Если их нет на карте, кладём полосы вдоль фасадов.
const strip = (x, z, x2, z2, u0, u1, v0, v1) => {
  const l = Math.hypot(x2 - x, z2 - z), c = (x2 - x) / l, d = (z2 - z) / l, nx = -d, nz = c, p = (u, v) => [x + c * u + nx * v, z + d * u + nz * v]
  const r = clean([p(u0, v0), p(u1, v0), p(u1, v1), p(u0, v1)])
  const hit = g => g.k === 5 && ([...r, p((u0 + u1) / 2, (v0 + v1) / 2)].some(q => inside(g.r, ...q)) || g.r.some(q => inside(r, ...q)))
  console.log('стоянка у ТРЦ:', greens.some(hit) ? 'есть на карте' : 'ставим по снимкам')
  if (!greens.some(hit)) greens.push({ k: 5, r, holes: [], A: area2(r) })
}
strip(4009, -4806, 4091, -4850, 2, 84, 6, 23)
strip(4119, -4763, 4056, -4732, 2, 70, 6, 33.5)
const areas = []
for (let k = 0; k < 8; k++) {
  const m = greens.filter(g => g.k === k).map(g => [close(g.r), ...g.holes.map(close)])
  if (m.length) areas.push({ k, ...tri(m) })
}

// ---------- растр занятости: 1 м на клетку ----------
const GW = Math.ceil(B.x1 - B.x0), GH = Math.ceil(B.z1 - B.z0), grid = new Uint8Array(GW * GH)
const mark = (x, z, v) => {
  const i = Math.floor(x - B.x0), j = Math.floor(z - B.z0)
  if (i >= 0 && j >= 0 && i < GW && j < GH) grid[j * GW + i] |= v
}
const at = (x, z) => {
  const i = Math.floor(x - B.x0), j = Math.floor(z - B.z0)
  return i >= 0 && j >= 0 && i < GW && j < GH ? grid[j * GW + i] : 255
}
function fill(rs, v) {
  let z0 = 1e9, z1 = -1e9
  for (const r of rs) for (const p of r) { z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]) }
  for (let z = Math.max(B.z0 + .5, Math.floor(z0 - B.z0) + B.z0 + .5); z <= Math.min(z1, B.z1); z++) {
    const xs = []
    for (const r of rs) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z)) xs.push((r[j][0] - r[i][0]) * (z - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0])
    xs.sort((a, b) => a - b)
    for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.max(xs[i], B.x0); x <= Math.min(xs[i + 1], B.x1); x++) mark(x, z, v)
  }
}
for (const b of solid) {
  fill([b.r], 1)
  for (let i = 0; i < b.r.length; i++) {
    const p = b.r[i], q = b.r[(i + 1) % b.r.length], l = Math.hypot(q[0] - p[0], q[1] - p[1])
    for (let s = 0; s <= l; s += .7) for (const [a, c] of [[0, 0], [1.4, 0], [-1.4, 0], [0, 1.4], [0, -1.4]]) mark(p[0] + (q[0] - p[0]) * s / l + a, p[1] + (q[1] - p[1]) * s / l + c, 1)
  }
}
for (const p of water) fill(p, 2)
for (const p of pools) fill([p], 2)
const along = (p, step, f) => {
  let left = step / 2
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[i], b = p[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (l < .01) continue
    const dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l
    let s = left
    for (; s < l; s += step) f(a[0] + dx * s, a[1] + dz * s, dx, dz)
    left = s - l
  }
}
for (const r of roads) if (r.c < 5) along(r.p, .8, (x, z, dx, dz) => {
  for (let o = -r.w / 2 - .3; o <= r.w / 2 + .3; o += .8) mark(x - dz * o, z + dx * o, 4)
})
for (const g of greens) if (g.k === 4 || g.k === 5) fill([g.r], 8)

// ---------- деревья и фонари ----------
const trees = [], treeCell = new Set()
function tree(x, z, size) {
  if (at(x, z) || at(x + 1, z) & 1 || at(x - 1, z) & 1 || at(x, z + 1) & 1 || at(x, z - 1) & 1) return false
  const key = `${Math.round(x / 3)}:${Math.round(z / 3)}`
  if (treeCell.has(key)) return false
  treeCell.add(key); trees.push(dm(x), dm(z), Math.round(size * 10)); return true
}
for (const e of detail) if (e.tags?.natural === 'tree') tree(X(e.lon), Z(e.lat), 1 + rnd() * .3)
for (const e of detail) if (e.tags?.natural === 'tree_row') along(ptsOf(e.geometry), 7, (x, z) => tree(x + rnd() - .5, z + rnd() - .5, .9 + rnd() * .4))
for (const r of roads) {
  if (r.c > 2) continue
  along(r.p, r.c === 2 ? 17 : 11, (x, z, dx, dz) => {
    for (const s of [-1, 1]) if (rnd() < (r.c === 2 ? .45 : .72)) {
      const o = s * (r.w / 2 + 3.6 + rnd() * 1.4)
      tree(x - dz * o, z + dx * o, .7 + rnd() * .55)
    }
  })
}
for (const g of greens) {
  const per = g.k === 2 ? 130 : g.k === 1 ? 190 : 0
  if (!per) continue
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9
  for (const p of g.r) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]) }
  x0 = Math.max(x0, B.x0); x1 = Math.min(x1, B.x1); z0 = Math.max(z0, B.z0); z1 = Math.min(z1, B.z1)
  const n = Math.min(1500, Math.max(0, (x1 - x0) * (z1 - z0) / per))
  for (let i = 0; i < n; i++) {
    const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0)
    if (inside(g.r, x, z) && !g.holes.some(h => inside(h, x, z))) tree(x, z, .8 + rnd() * .7)
  }
}
const lamps = []
for (const r of roads) {
  if (r.c > 1 || r.bridge) continue
  let side = 1
  along(r.p, r.c ? 38 : 32, (x, z, dx, dz) => {
    side = -side
    const o = side * (r.w / 2 + 1.1), lx = x - dz * o, lz = z + dx * o
    if (at(lx, lz) & 3) return
    const onRoad = at(lx + -dz * side, lz + dx * side) & 4
    if (!onRoad) lamps.push(dm(lx), dm(lz), Math.round(Math.atan2(dz * side, -dx * side) * 1000))
  })
}

// ---------- памятники и скульптуры: место и название настоящие, вид собирает src/world/statues.js ----------
const STATUES = {
  2354972648: ['man', 'Жұбан Молдағалиев'], 2372256031: ['man', 'Мұстақым Ықсанов'], 2383317210: ['man', 'А. С. Пушкин'], 2396146533: ['man', 'Абай'],
    10297250088: ['man', 'В. И. Ленин'],
  2581018890: ['bust', 'А. С. Пушкин'], 2868430556: ['bust', 'Г. Тукай'], 4092464205: ['bust', 'Дина Нурпеисова'], 4537595527: ['bust', 'М. А. Шолохов'], 10297250085: ['bust', 'Д. А. Фурманов'],
  10297250086: ['bust', 'В. И. Чапаев'], 10297250087: ['bust', 'С. М. Киров'], 10942583802: ['bust', 'А. М. Дружинин'], 11219272348: ['bust', 'Никита Савичев'],
  2372255960: ['obelisk', ''], 2383317167: ['obelisk', ''], 2398313299: ['obelisk', ''], 3525539625: ['obelisk', ''], 4533469076: ['obelisk', ''], 3989575912: ['obelisk', 'Братская могила'],
  3371927731: ['stone', 'Воинам-интернационалистам'], 10133278965: ['stone', 'Журналистам ВОВ'], 10605874868: ['rock', 'Жертвам политических репрессий'],
  11224357083: ['pair', 'Құрманғазы мен Дина'], 10605874870: ['pair', 'Казах и казашка'], 1117599484: ['duo', 'Исатай мен Махамбет'], 1238644648: ['rider', 'В. И. Чапаев'],
  1295978942: ['wall', 'Этих дней не смолкнет слава'], 17462872: ['stele', ''],
  1388796977: ['names', 'Отан қорғаушыларға мәңгілік даңқ монументі'], 1388796992: ['names', 'Барлығы Жеңіске'],
  10263261448: ['fish', 'Стерлядь'], 10263261461: ['emblem', 'ОРАЛ'], 10864884540: ['clock', ''], 10864907219: ['spring', 'Бастау'],
  10126553165: ['dragon', 'Змей Горыныч'], 10126553166: ['gnome', 'Старичок-лесовичок'], 10605874869: ['oak', 'Родительское дерево'], 10605874872: ['ball', 'Колобок'], 10606393706: ['turtle', 'Черепаха Тортилла'],
  12855658388: ['bmp', 'БМП-1'], 12855658389: ['bmp', 'БМП-1'], 12855658390: ['bmp', 'БМП-1'], 12855658391: ['gun', 'ЗИС-3'], 12855658392: ['gun', 'ЗИС-3'], 12855658393: ['katyusha', 'Катюша'], 12855658394: ['torpedo', 'Торпеда ЭТ-80']
}
const monuments = []
for (const e of detail) {
  const s = STATUES[e.id]; if (!s || monuments.some(m => m.id === e.id)) continue
  const rings = e.type === 'node' ? [] : polyOf(e).outer.map(r => clean(r)),
    pts = e.type === 'node' ? [[X(e.lon), Z(e.lat)]] : rings.flat(),
    x = pts.reduce((a, p) => a + p[0], 0) / pts.length,
    z = pts.reduce((a, p) => a + p[1], 0) / pts.length
  if (x < B.x0 + 6 || x > B.x1 - 6 || z < B.z0 + 6 || z > B.z1 - 6) continue
  monuments.push({ id: e.id, k: s[0], n: s[1], x: dm(x), z: dm(z), h: dm(parseFloat(e.tags.height) || 0),
    ...(s[0] === 'stele' || s[0] === 'names' ? { r: rings.map(r => r.map(p => [dm(p[0]), dm(p[1])])) } : {}) })
}

// ---------- вышки, краны, трубы ----------
const towers = []
for (const e of detail) {
  const t = e.tags || {}, m = t.man_made
  if (!['tower', 'mast', 'chimney', 'crane', 'storage_tank', 'water_tower'].includes(m)) continue
  const g = e.type === 'node' ? [[X(e.lon), Z(e.lat)]] : ptsOf(e.geometry)
  if (!g.length) continue
  const x = g.reduce((s, p) => s + p[0], 0) / g.length, z = g.reduce((s, p) => s + p[1], 0) / g.length, light = t['tower:type'] === 'lighting'
  const rad = e.type === 'node' ? 0 : Math.max(...g.map(p => Math.hypot(p[0] - x, p[1] - z)))
  const h = parseFloat(t.height) || { tower: 34, mast: 24, chimney: 38, crane: 30, storage_tank: 9, water_tower: 22 }[m]
  const tank = m === 'tower' && t.building && rad > 3
  towers.push({ t: light ? 'light' : tank ? 'water_tower' : m, x: dm(x), z: dm(z), h: dm(tank ? 21 : h), r: dm(rad), k: t.height ? 1 : 0 })
}
// Башенный кран на каждой стройке, отмеченной на карте.
for (const b of buildings) if (b.kind === 8) {
  const p = b.r[0], dx = p[0] - b.box.x, dz = p[1] - b.box.z, l = Math.hypot(dx, dz) || 1
  towers.push({ t: 'crane', x: dm(p[0] + dx / l * 5), z: dm(p[1] + dz / l * 5), h: 420, r: 0, k: 0 })
}

// ---------- вывески ----------
const near = (x, z, max) => {
  let best
  for (const b of solid) {
    if (b.statue) continue
    if (Math.abs(b.box.x - x) > b.box.w + max || Math.abs(b.box.z - z) > b.box.w + max || b.kind === 3 || b.kind > 8) continue
    for (let i = 0; i < b.r.length; i++) {
      const p = b.r[i], q = b.r[(i + 1) % b.r.length], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz)
      if (l < 3.2) continue
      const s = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / l / l)), d = Math.hypot(p[0] + dx * s - x, p[1] + dz * s - z)
      // лучше та стена, что смотрит на улицу
      const mx = p[0] + dx * .5, mz = p[1] + dz * .5, nx = dz / l, nz = -dx / l
      let street = 0
      for (let k = 3; k < 22; k += 2) if (at(mx + nx * k, mz + nz * k) & 4) { street = 1; break }
      const cost = d + (street ? 0 : 12)
      if (d < max && (!best || cost < best.cost)) best = { cost, b, l, x: p[0] + dx * Math.max(2 / l, Math.min(1 - 2 / l, s)),
        z: p[1] + dz * Math.max(2 / l, Math.min(1 - 2 / l, s)), nx, nz }
    }
  }
  return best
}
const signs = [], signSpots = []
const wanted = detail.filter(e => {
  const t = e.tags || {}
  return t.name && t.name !== 'Asia Mall' && t.name.length < 22 && (t.shop || ['cafe', 'restaurant', 'fast_food', 'bank', 'pharmacy', 'cinema', 'bar'].includes(t.amenity) || t.tourism === 'hotel')
})
for (const e of wanted) {
  const g = e.type === 'node' ? [[X(e.lon), Z(e.lat)]] : ptsOf(e.geometry || e.members?.[0]?.geometry)
  if (!g.length) continue
  const x = g.reduce((s, p) => s + p[0], 0) / g.length, z = g.reduce((s, p) => s + p[1], 0) / g.length
  const n = near(x, z, 26)
  if (!n || signSpots.some(s => Math.hypot(s[0] - n.x, s[1] - n.z) < 6.5)) continue
  signSpots.push([n.x, n.z])
  signs.push({ n: e.tags.name, x: dm(n.x), z: dm(n.z), a: Math.round(Math.atan2(n.nx, n.nz) * 1000), w: dm(Math.min(9, n.l - .6)),
    y: dm(Math.min(n.b.h - .7, n.b.floors > 1 ? 4.1 : 2.9)) })
  if (signs.length >= 700) break
}

// ---------- известные места ----------
const PLACES = [
  [/^Собор Михаила Архангела$/, 'Собор Михаила Архангела'], [/^Иоанно-Предтеченская церковь$/, 'Иоанно-Предтеченская церковь'],
  [/^Храм во имя Покрова/, 'Храм Покрова Пресвятой Богородицы'], [/^Храм святителя Николая/, 'Храм Николая Чудотворца'],
  [/^Уральская городская мечеть$/, 'Уральская городская мечеть'], [/^Орал Теміржол Бекеті$/, 'Железнодорожный вокзал'],
  [/Островский атындағы/, 'Драмтеатр имени Островского'], [/^Батыс Қазақстан Облысының Әкімдігі$/, 'Акимат области'],
  [/^Орал қаласының Әкімдігі$/, 'Акимат города'], [/^Облыстық тарихи-өлкетану/, 'Историко-краеведческий музей'],
  [/^Орал$/, 'ТРЦ «Орал»'], [/^Asia Mall$/, 'Asia Mall'], [/^City Center/, 'City Center'], [/^Ледовый дворец$/, 'Ледовый дворец'], [/^Дворец культуры молодежи$/, 'Дворец культуры молодёжи']
]
const places = []
for (const b of buildings) for (const [re, title] of PLACES) if (re.test(b.name) && (b.mall || !/«Орал»|Asia/.test(title)) && !places.some(p => p.n === title)) places.push({ n: title, x: dm(b.box.x), z: dm(b.box.z), b: buildings.indexOf(b) })
const tv = towers.find(t => t.k && t.h > 1500)
if (tv) places.push({ n: 'Телебашня', x: tv.x, z: tv.z, b: -1 })
const node = (re, n) => {
  const e = detail.find(q => q.type === 'node' && re.test(q.tags?.name || ''))
  if (e) places.push({ n, x: dm(X(e.lon)), z: dm(Z(e.lat)), b: -1 })
}
const spot = (k, n, title) => { const m = monuments.find(q => q.k === k && q.n === n); if (m) places.push({ n: title, x: m.x, z: m.z, b: -1 }) }
node(/^Мәңгі алау$/, 'Вечный огонь'); node(/^Е\. И\. Пугачёв үй-мұражайы$/, 'Дом-музей Пугачёва')
spot('rider', 'В. И. Чапаев', 'Памятник Чапаеву')
spot('man', 'Абай', 'Памятник Абаю')
spot('pair', 'Құрманғазы мен Дина', 'Курмангазы и Дина')
spot('duo', 'Исатай мен Махамбет', 'Исатай и Махамбет')
spot('katyusha', 'Катюша', 'Военная техника')
spot('dragon', 'Змей Горыныч', 'Уголок сказок')

// Микрорайоны Самал: точка в середине застройки по адресам домов. Они в 4–5 км к западу от ТРЦ «Орал».
places.push({ n: 'Район Самал-1', x: dm(-435), z: dm(-4801), b: -1 }, { n: 'Район Самал-3', x: dm(-1144), z: dm(-5592), b: -1 })

// ---------- остановки и светофоры ----------
const inArea = (x, z) => x > B.x0 + 8 && x < B.x1 - 8 && z > B.z0 + 8 && z < B.z1 - 8
const stops = [], signals = []
for (const e of detail) {
  if (e.type !== 'node' || !e.tags) continue
  const x = X(e.lon), z = Z(e.lat); if (!inArea(x, z)) continue
  if (e.tags.highway === 'bus_stop') stops.push([e.tags.name && e.tags.name.length < 26 ? e.tags.name : '', dm(x), dm(z)])
  if (e.tags.highway === 'traffic_signals') signals.push(dm(x), dm(z))
}

// Остановка у ТРЦ «Орал»: в выгрузке города остановок нет, место по снимкам с проспекта.
if (!stops.some(s => Math.hypot(s[1] / 10 - 4057, s[2] / 10 + 4802) < 60)) stops.push(['ТРЦ «Орал»', dm(4056), dm(-4802)])

// ---------- трибуны, навесы, заправки ----------
const pitches = detail.filter(e => e.type === 'way' && e.tags?.leisure === 'pitch' && e.geometry?.length > 4).map(e => clean(ptsOf(e.geometry)))
const turn = r => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1] }, 0) > 0 ? r : [...r].reverse()
const gapTo = (r, x, z) => inside(r, x, z) ? 0 : Math.min(...r.map((p, i) => {
  const q = r[(i + 1) % r.length],
    dx = q[0] - p[0],
    dz = q[1] - p[1],
    t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(p[0] + dx * t - x, p[1] + dz * t - z)
}))
// Полоса шириной d вокруг отрезка, концы круглые.
const pill = ([p, q], d) => {
  const w = Math.atan2(q[1] - p[1], q[0] - p[0]), o = []
  for (let k = 0; k <= 8; k++) o.push([q[0] + Math.cos(w - Math.PI / 2 + k * Math.PI / 8) * d, q[1] + Math.sin(w - Math.PI / 2 + k * Math.PI / 8) * d])
  for (let k = 0; k <= 8; k++) o.push([p[0] + Math.cos(w + Math.PI / 2 + k * Math.PI / 8) * d, p[1] + Math.sin(w + Math.PI / 2 + k * Math.PI / 8) * d])
  return [close(o)]
}
const stands = [],
  fuel = [],
  pumps = detail.filter(e => e.type === 'node' && e.tags?.amenity === 'fuel').map(e => ({ x: X(e.lon), z: Z(e.lat), n: e.tags.name || '' }))
// Заправка отмечена только точкой: ставим навес на ближайшее свободное место вдоль улицы.
const toLine = (l, x, z) => {
  let m = 1e9
  for (let i = 1; i < l.length; i++) {
    const [ax, az] = l[i - 1],
      dx = l[i][0] - ax,
      dz = l[i][1] - az,
      t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
    m = Math.min(m, Math.hypot(ax + dx * t - x, az + dz * t - z))
  }
  return m
}
for (const q of pumps) {
  if (!q.n || !inArea(q.x, q.z) || buildings.some(b => b.kind === 10 && b.A > 110 && gapTo(b.r, q.x, q.z) < 25)) continue
  const near = roads.filter(r => r.c <= 4).map(r => ({ r, d: toLine(r.p, q.x, q.z) })).filter(o => o.d < 90).sort((a, b) => a.d - b.d)
  let a = 0, D = 1e9
  for (const { r } of near) if (r.c <= 3) for (let i = 1; i < r.p.length; i++) {
    const d = toLine([r.p[i - 1], r.p[i]], q.x, q.z)
    if (d < D) { D = d; a = Math.atan2(r.p[i][1] - r.p[i - 1][1], r.p[i][0] - r.p[i - 1][0]) }
  }
  const c = Math.cos(a),
    s = Math.sin(a),
    rect = (x, z, w, d) => [[-w, -d], [w, -d], [w, d], [-w, d]].map(([u, v]) => [x + (u * c - v * s) / 2, z + (u * s + v * c) / 2])
  const clear = (x, z) => { const r = rect(x, z, 17, 11), pts = []
    for (let i = 0; i < 4; i++) for (let t = 0; t < 1; t += .1) pts.push([r[i][0] + (r[(i + 1) % 4][0] - r[i][0]) * t, r[i][1] + (r[(i + 1) % 4][1] - r[i][1]) * t])
    pts.push([x, z])
    return pts.every(p => !solid.some(o => Math.hypot(o.box.x - p[0], o.box.z - p[1]) < o.box.w + 2 && inside(o.r, ...p)) && !near.some(({ r }) => toLine(r.p, ...p) < r.w / 2 + .6)) && !solid.some(o => inside(r, o.box.x, o.box.z)) }
  let best = null
  for (let R = 0; R < 36 && !best; R += 2) for (let k = 0; k < (R ? 16 : 1) && !best; k++) {
    const x = q.x + Math.cos(k / 16 * 6.283) * R, z = q.z + Math.sin(k / 16 * 6.283) * R
    if (clear(x, z)) best = [x, z, R]
  }
  console.log(`  заправка-точка ${q.n}: ${best ? `навес в ${best[2]} м` : 'места нет'}`); if (!best) continue
  const r = turn(rect(best[0], best[1], 15, 9)),
    rec = { kind: 10, floors: 1, h: 4.7, name: '', r, box: obb(r), pitched: 0, known: 1, A: 135, garage: 0, open: { amenity: 'fuel' }, made: q.n }
  buildings.push(rec)
  solid.push(rec)
}
buildings.forEach((b, id) => {
  if (b.kind === 11) b.h = 18
  if (b.kind === 10) {
    b.h = b.A > 110 ? 4.7 : 2.7
    const own = b.open.amenity === 'fuel',
      p = b.A > 110 && pumps.filter(q => gapTo(b.r, q.x, q.z) < 25).sort((q, w) => gapTo(b.r, q.x, q.z) - gapTo(b.r, w.x, w.z))[0]
    if (own || p) fuel.push([id, b.made || b.name || p?.n || ''])
  }
  if (b.kind !== 9) return
  const r = turn(b.r),
    c = Math.cos(b.box.a),
    s = Math.sin(b.box.a),
    at = (u, v) => [b.box.x + u * c - v * s, b.box.z + u * s + v * c],
    near = p => Math.min(...r.map(q => gapTo(p, ...q)))
  let field = pitches.filter(p => near(p) < 45).sort((p, q) => area2(q) - area2(p))[0]
  if (!field) {
    // Поля на карте нет: трибуна смотрит туда, где меньше домов.
    const busy = side => solid.filter(o => o !== b && inside([at(-60, side * 8), at(60, side * 8), at(60, side * 110), at(-60, side * 110)], o.box.x, o.box.z)).length,
      k = busy(1) <= busy(-1) ? 1 : -1,
      e = k * (b.box.d / 2 + 1)
    field = [at(-b.box.w, e), at(b.box.w, e), at(b.box.w, e + k * 60), at(-b.box.w, e + k * 60)]
  }
  // Ступени идут от переднего края трибуны — от сторон контура, обращённых к полю.
  const mid = [0, 1].map(k => field.reduce((q, p) => q + p[k], 0) / field.length),
    front = r.map((p, i) => [p, r[(i + 1) % r.length]]).filter(([p, q]) => {
      const x = (p[0] + q[0]) / 2,
        z = (p[1] + q[1]) / 2,
        l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1,
        fx = mid[0] - x,
        fz = mid[1] - z,
        f = Math.hypot(fx, fz)
      return ((q[1] - p[1]) * fx - (q[0] - p[0]) * fz) / l / f > .5 && !inside(r, x + fx / f * 4, z + fz / f * 4)
    })
  const deep = Math.max(...r.map(q => Math.min(...front.map(f => gapTo(f, ...q))))),
    n = Math.min(22, Math.floor(deep / .85)),
    riser = Math.max(.24, Math.min(.38, 7 / n)),
    levels = [[r]]
  for (let k = 1; k < n; k++) {
    const left = pc.difference([close(r)], ...front.map(f => pill(f, k * .85))).map(p => clean(p[0], .12)).filter(q => q.length > 2 && area2(q) > 2).map(turn)
    if (!left.length) break
    levels.push(left)
  }
  b.h = riser
  stands.push({ b: id, r: Math.round(riser * 100), f: mid.map(dm), s: levels.map(l => l.map(q => q.flatMap(p => [Math.round(p[0] * 100), Math.round(p[1] * 100)]))) })
})
console.log(`трибун ${stands.length} (рядов ${stands.map(s => s.s.length).join(', ')}), навесов ${buildings.filter(b => b.kind === 10).length}, из них заправок ${fuel.length}: ${fuel.map(f => f[1]).join(', ')}`)

// ---------- спортивные поля и беговые дорожки ----------
// Вид спорта из карты; где его нет, большие прямоугольники считаем футбольными, маленькие — баскетбольными.
const fields = [], tracks = [], laid = []
const lay = (type, b) => {
  const spots = o => { const c = Math.cos(o.a), n = Math.sin(o.a), r = []; for (let u = -.5; u < .6; u += .25) for (let v = -.5; v < .6; v += .25) r.push([o.x + c * u * o.w - n * v * o.d, o.z + n * u * o.w + c * v * o.d]); return r }
  const within = (o, [x, z]) => { const c = Math.cos(o.a), n = Math.sin(o.a), dx = x - o.x, dz = z - o.z; return Math.abs(dx * c + dz * n) < o.w / 2 && Math.abs(dz * c - dx * n) < o.d / 2 }
  if (laid.some(o => spots(b).some(p => within(o, p)) || spots(o).some(p => within(b, p)))) return // две площадки на одном месте
  laid.push(b); fields.push([type, dm(b.x), dm(b.z), dm(b.w), dm(b.d), Math.round(b.a * 1000)]) }
for (const e of detail) {
  const t = e.tags || {}; if (t.leisure !== 'pitch' || e.type !== 'way' || !(e.geometry?.length > 4)) continue
  if (/skate|chess|fitness|equestrian|shooting/.test(t.sport || '')) continue
  const r = clean(ptsOf(e.geometry)), b = obb(r)
  if (!b || !inArea(b.x, b.z) || area2(r) / b.A < .85 || b.d < 12 || b.w / b.d > 2.8 || solid.some(o => inside(o.r, b.x, b.z))) continue // внутри здания — это зал
  // Через настоящее поле дорога не идёт: значит, это не поле, а участок (например, пейнтбол).
  let road = 0, cells = 0
  for (let u = -.48; u < .5; u += .06) for (let v = -.48; v < .5; v += .06) { const c = Math.cos(b.a), n = Math.sin(b.a), U = u * b.w, V = v * b.d; cells++; if (at(b.x + c * U - n * V, b.z + n * U + c * V) & 4) road++ }
  if (road / cells > .04) continue
  const s = t.sport || ''
  lay(/tennis/.test(s) ? 4 : /volley|beach/.test(s) ? 3 : /basket/.test(s) ? 2 : b.w >= 75 ? 0 : /soccer|football/.test(s) || b.w >= 30 ? 1 : 2, b)
}
// 6 скейт-парк, 7 площадка с тренажёрами: большую отметку на карте ужимаем до обычного размера.
for (const e of detail) {
  const t = e.tags || {}, skate = /skate/.test(t.sport || ''), gym = t.leisure === 'fitness_station' || /fitness/.test(t.sport || '')
  if (e.type !== 'way' || t.building || !(skate || gym) || !['pitch', 'fitness_station'].includes(t.leisure) || !(e.geometry?.length > 3)) continue
  const b = obb(clean(ptsOf(e.geometry))); if (!b || !inArea(b.x, b.z) || solid.some(o => inside(o.r, b.x, b.z))) continue
  lay(skate ? 6 : 7, { ...b, w: Math.min(b.w, skate ? 30 : 18), d: Math.min(b.d, skate ? 24 : 14) })
}
for (const e of detail) {
  if (e.tags?.leisure !== 'track' || e.type !== 'way') continue
  const p = ptsOf(e.geometry), shut = p.length > 4 && same(p[0], p.at(-1)), b = shut && obb(clean(p)); if (!inArea(...p[0])) continue
  tracks.push([dm(b && b.w > 120 ? 7.3 : 2.44), shut ? 1 : 0, ...flat(shut ? p.slice(0, -1) : p)])
}
console.log(`спортивных полей ${fields.length}: футбол ${fields.filter(f => f[0] < 2).length}, баскетбол ${fields.filter(f => f[0] === 2).length}, волейбол ${fields.filter(f => f[0] === 3).length}, теннис ${fields.filter(f => f[0] === 4).length}, скейт-парк ${fields.filter(f => f[0] === 6).length}, тренажёры ${fields.filter(f => f[0] === 7).length}; беговых дорожек ${tracks.length}`)

// ---------- запись ----------
const out = {
  about: 'Данные карты © участники OpenStreetMap, лицензия ODbL', origin: [LAT0, LON0],
  bounds: [B.x0, B.z0, B.x1, B.z1].map(dm), world: [W.x0, W.z0, W.x1, W.z1].map(dm), names,
  buildings: buildings.map(b => [b.kind, b.floors, dm(b.h), nameOf(b.name), b.known | b.pitched << 1 | b.garage << 2, dm(b.box.x), dm(b.box.z),
    dm(b.box.w), dm(b.box.d), Math.round(b.box.a * 1000), ...flat(b.r)]),
  roads: roads.map(r => [r.c, dm(r.w), nameOf(r.name), r.bridge + r.one * 2, ...flat(r.p)]),
  farRoads: farRoads.map(r => [dm(r.w), ...flat(r.p)]), rails: rails.map(flat),
  land: tri(land, 4), water: tri(water, 4), shores: waterRings.map(flat), pools: pools.filter(p => inside([[B.x0, B.z0], [B.x1, B.z0], [B.x1, B.z1], [B.x0, B.z1]], ...p[0])).map(flat), areas, trees, lamps, towers, monuments: monuments.map(({ id, ...m }) => m), signs, places, far, stops, signals, stands, fuel, fields, tracks, annex
}
mkdirSync(new URL('../src/data/', import.meta.url), { recursive: true })
const json = JSON.stringify(pack(out))
writeFileSync(new URL('../src/data/map.json', import.meta.url), json)
writeAddresses({ detail, ptsOf, X, Z, inArea, dm, origin: [LAT0, LON0], scale: [KX, KZ], roadNames: new Set(roads.map(r => r.name)) })
const kinds = {}
for (const b of buildings) kinds[b.kind] = (kinds[b.kind] || 0) + 1
console.log(`размер карты: ${((B.x1 - B.x0) / 1000).toFixed(1)} × ${((B.z1 - B.z0) / 1000).toFixed(1)} км, файл ${(json.length / 1e6).toFixed(2)} МБ`)
console.log(`зданий ${buildings.length} (этажность из карты: ${known}), дальних ${far.length / 6}, по типам`, kinds)
console.log(`проверка догадки об этажах на ${check[0]} домах с известной этажностью: точно ${(check[1] / check[0] * 100).toFixed(0)}%, ошибка не больше 1 этажа ${(check[2] / check[0] * 100).toFixed(0)}%`)
console.log(`дорог ${roads.length}, мостов ${roads.filter(r => r.bridge).length}, односторонних ${roads.filter(r => r.one).length}, деревьев ${trees.length / 3}, фонарей ${lamps.length / 3}, вывесок ${signs.length}, вышек ${towers.length}, берегов ${waterRings.length}, рек по оси ${buffered}`)
console.log('места:', places.map(p => `${p.n} (${p.x / 10 | 0}, ${p.z / 10 | 0})`).join('; '))
