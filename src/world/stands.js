// Трибуны, навесы, беседки и заправки: вид. Где что стоит, решает open.js.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { surface } from '../render/surface.js'

const col = new THREE.Color(),
  CONCRETE = '#b3b0a8',
  EDGE = '#8f8c85',
  STEEL = '#8b9195',
  WHITE = '#e4e3de',
  SEATS = ['#3f86b5', '#c9ccca'],
  BRAND = ['#b8322c', '#2c7a4b', '#2d5d9b', '#d07a26']
function paint(g, hex) {
  const n = g.index ? g.toNonIndexed() : g, c = n.attributes.position.count, a = new Float32Array(c * 3); col.set(hex)
  for (let i = 0; i < c; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b }
  const o = new THREE.BufferGeometry()
  o.setAttribute('position', n.attributes.position)
  o.setAttribute('normal', n.attributes.normal)
  o.setAttribute('color', new THREE.BufferAttribute(a, 3))
  return o
}
const cyl = (r, x, z, y0, y1, hex, seg = 10) => paint(new THREE.CylinderGeometry(r, r, y1 - y0, seg).translate(x, (y0 + y1) / 2, z), hex)
const box = (w, h, d, x, y, z, a, hex) => paint(new THREE.BoxGeometry(w, h, d).rotateY(a).translate(x, y, z), hex)

// Набор треугольников по цветам: стены вдоль контура и крышки.
function sheet() {
  const at = {}, push = (hex, ...v) => (at[hex] ||= []).push(...v)
  return {
    wall(hex, r, y0, y1, out = 0) {
      for (let i = 0, n = r.length; i < n; i += 2) {
        const ax = r[i],
          az = r[i + 1],
          bx = r[(i + 2) % n],
          bz = r[(i + 3) % n],
          l = Math.hypot(bx - ax, bz - az) || 1,
          ox = (bz - az) / l * out,
          oz = -(bx - ax) / l * out
        this.strip(hex, ax + ox, az + oz, bx + ox, bz + oz, y0, y1)
      }
    },
    strip(hex, ax, az, bx, bz, y0, y1) { push(hex, ax, y0, az, bx, y1, bz, bx, y0, bz, ax, y0, az, ax, y1, az, bx, y1, bz) },
    lid(hex, r, y, down) {
      const p = []
      for (let i = 0; i < r.length; i += 2) p.push(new THREE.Vector2(r[i], r[i + 1]))
      for (const t of THREE.ShapeUtils.triangulateShape(p, [])) {
        const [a, b, c] = t.map(i => p[i]), up = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) < 0
        for (const q of up !== !!down ? [a, b, c] : [a, c, b]) push(hex, q.x, y, q.y)
      }
    },
    done: () => Object.entries(at).map(([hex, pos]) => {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      g.computeVertexNormals()
      return paint(g, hex)
    })
  }
}

function stand(s) {
  const out = sheet(), last = s.levels.length - 1
  s.levels.forEach((rings, k) => {
    const y = s.riser * (k + 1)
    for (const r of rings) {
      out.wall(CONCRETE, r, y - s.riser, y); out.lid(k ? CONCRETE : EDGE, r, y)
      if (!k || k === last) continue
      // Скамьи вдоль края ступени, обращённого к полю; через каждые 15 м — проход.
      for (let i = 0, n = r.length; i < n; i += 2) {
        const ax = r[i], az = r[i + 1], dx = r[(i + 2) % n] - ax, dz = r[(i + 3) % n] - az, l = Math.hypot(dx, dz); if (l < 1.2) continue
        const ux = dx / l, uz = dz / l, nx = uz, nz = -ux, fx = s.field[0] - ax - dx / 2, fz = s.field[1] - az - dz / 2
        if ((nx * fx + nz * fz) / Math.hypot(fx, fz) < .35) continue
        for (let t = .5; t < l - .8; t += 15) {
          const e = Math.min(l - .4, t + 13.6),
            q = (v, o) => [ax + ux * v - nx * o, az + uz * v - nz * o],
            [a, b, c, d] = [q(t, .34), q(e, .34), q(e, .68), q(t, .68)],
            hex = SEATS[Math.round((t - .5) / 15) % 2]
          out.strip(hex, ...a, ...b, y + .3, y + .42); out.strip(hex, ...c, ...d, y + .3, y + .42); out.lid(hex, [...a, ...b, ...c, ...d], y + .42)
        }
      }
    }
  })
  return out.done()
}

function canopy(c, i, signs) {
  const { b, posts, pumps } = c, out = sheet(), hex = c.fuel !== null ? BRAND[i % BRAND.length] : '#7f8a8e', parts = []
  if (c.big) {
    out.wall(WHITE, b.ring, b.base, b.eave + .25)
    out.lid(WHITE, b.ring, b.base, true)
    out.lid('#77797a', b.ring, b.eave)
    out.wall(hex, b.ring, b.base, b.base + .2, .02)
    // Внутренняя сторона бортика, чтобы сверху крыша не просвечивала.
    if (c.fuel !== null) {
      out.lid('#8d8c88', b.ring, .035)
      for (const p of pumps) {
        parts.push(box(3.4, .16, 1.15, p.x, .08, p.z, p.a, EDGE), box(1.05, 1.75, .55, p.x, 1.03, p.z, p.a, WHITE), box(1.1, .34, .6, p.x, 1.78, p.z, p.a, hex))
        for (const s of [1, -1]) parts.push(box(.62, .4, .03, p.x + Math.sin(p.a) * .29 * s, 1.3, p.z + Math.cos(p.a) * .29 * s, p.a, '#20262b'),
          box(.12, .5, .08, p.x + Math.cos(p.a) * .58 * s, .95, p.z - Math.sin(p.a) * .58 * s, p.a, '#1d1f21'))
      }
    }
  } else {
    // Беседка: шатёр, перила между столбами и вход с одной стороны.
    const r = b.ring, n = r.length; out.wall('#6f4e34', r, b.base, b.eave)
    for (let k = 0; k < n; k += 2) {
      const ax = r[k], az = r[k + 1], bx = r[(k + 2) % n], bz = r[(k + 3) % n], g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute([ax, b.eave, az, b.cx, b.h + .25, b.cz, bx, b.eave, bz], 3))
      g.computeVertexNormals()
      parts.push(paint(g, '#8a3b2e'))
      const q = (x, z) => [b.cx + (x - b.cx) * .93, b.cz + (z - b.cz) * .93]
      if (k) { out.strip('#a98a63', ...q(ax, az), ...q(bx, bz), .72, .84); out.strip('#a98a63', ...q(ax, az), ...q(bx, bz), .3, .4) }
    }
  }
  for (const p of posts) parts.push(cyl(p.r, p.x, p.z, 0, b.base, c.big ? STEEL : '#8a6b48', c.big ? 12 : 7))
  if (c.fuel) for (let k = 0, r = b.ring, n = r.length, seen = 0; k < n && seen < 4; k += 2) {
    const ax = r[k], az = r[k + 1], dx = r[(k + 2) % n] - ax, dz = r[(k + 3) % n] - az, l = Math.hypot(dx, dz); if (l < 7) continue
    signs.push({ text: c.fuel, x: ax + dx / 2, z: az + dz / 2, a: Math.atan2(dz, -dx), y: b.base + .43,
      w: Math.min(l - 1, Math.max(3, c.fuel.length * .42)), h: .4, off: .04, bg: [hex, '#ffffff'] })
    seen++
  }
  return [...out.done(), ...parts]
}

export function createOpen(map) {
  const group = new THREE.Group(), signs = [], mat = surface({ vertexColors: true, grain: .16, scale: .9, side: THREE.DoubleSide })
  const add = parts => { const m = new THREE.Mesh(mergeGeometries(parts), mat); m.castShadow = m.receiveShadow = true; group.add(m) }
  for (const s of map.open.stands) add(stand(s))
  map.open.canopies.forEach((c, i) => add(canopy(c, i, signs)))
  return { group, signs }
}
