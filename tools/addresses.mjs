// Книга адресов для поиска: дома с номерами собираются по улицам, у улицы остаются все её имена.
import { writeFileSync } from 'node:fs'
import { alike, keyOf, numKey, parseName } from '../src/game/address.js'

const KZ = /[әғқңөұүһі]|көшесі|даңғылы|тұйығы/i
const tidy = s => s.trim().replace(/\s+/g, ' ').replace(/^(Улица|Проспект|Микрорайон|Переулок|Тупик|Проезд|Площадь)(?= )/, w => w.toLowerCase())
const split = s => (s || '').split(';').map(tidy).filter(Boolean)

export function writeAddresses({ detail, ptsOf, X, Z, inArea, dm, origin, scale, roadNames }) {
  // ---------- улицы ----------
  const streets = [], byKey = new Map(), CELL = 60, near = new Map()
  const make = () => { const s = { now: new Map(), old: new Set(), roads: new Set(), houses: [], raw: new Map() }; streets.push(s); return s }
  for (const e of detail) {
    const t = e.tags || {}
    if (!t.highway || !t.name || !roadNames.has(t.name)) continue
    const now = [t.name, t['name:ru'], t['name:kk']].flatMap(split)
    const s = now.map(n => byKey.get(keyOf(n))).find(Boolean) || make()
    for (const n of now) { s.now.set(n, (s.now.get(n) || 0) + 1); if (!byKey.has(keyOf(n))) byKey.set(keyOf(n), s) }
    for (const n of [t['short_name:ru'], t.short_name, t.alt_name].flatMap(split)) if (!s.now.has(n)) s.now.set(n, 0)
    for (const n of [t.old_name, t['old_name:ru']].flatMap(split)) if (parseName(n).words.some(w => w.length > 1)) s.old.add(n)
    s.ru ||= split(t['name:ru'])[0]; s.roads.add(t.name)
    const p = ptsOf(e.geometry)
    for (let i = 1; i < p.length; i++) {
      const [ax, az] = p[i - 1], [bx, bz] = p[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 15))
      for (let k = 0; k <= n; k++) {
        const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n, c = `${Math.floor(x / CELL)}:${Math.floor(z / CELL)}`
        ;(near.get(c) || near.set(c, []).get(c)).push([x, z, s])
      }
    }
  }
  const closest = (x, z) => {
    let best = null, d0 = 70, i = Math.floor(x / CELL), j = Math.floor(z / CELL)
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const p of near.get(`${a}:${b}`) || []) { const d = Math.hypot(p[0] - x, p[1] - z); if (d < d0) { d0 = d; best = p[2] } }
    return best
  }

  // ---------- дома ----------
  const groups = new Map(); let outside = 0
  for (const e of detail) {
    const t = e.tags || {}, st = t['addr:street'] || t['addr:place'] || t['addr:quarter'], n = t['addr:housenumber']
    if (!st || !n || !/\d/.test(n) || !/[a-zа-яәғқңөұүһі]/i.test(st)) continue
    const pts = e.type === 'node' ? [[X(e.lon), Z(e.lat)]] : ptsOf(e.geometry || e.members?.find(m => m.role === 'outer')?.geometry)
    if (!pts.length) continue
    const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs)
    const h = { n: n.trim().replace(/\s+/g, ' '), k: numKey(n), x: (x0 + x1) / 2, z: (z0 + z1) / 2, A: (x1 - x0) * (z1 - z0) }
    if (!inArea(h.x, h.z)) { outside++; continue }
    const g = groups.get(keyOf(st)) || groups.set(keyOf(st), { raw: new Map(), houses: [] }).get(keyOf(st))
    g.raw.set(tidy(st), (g.raw.get(tidy(st)) || 0) + 1); g.houses.push(h)
  }
  // Имя в адресе часто короче или с опечаткой: сверяем с улицей, у которой дома на самом деле стоят.
  let joined = 0, alone = 0
  for (const [key, g] of groups) {
    let s = byKey.get(key)
    if (!s) {
      const votes = new Map(), mine = [...g.raw.keys()].flatMap(n => parseName(n).words).filter(w => w.length > 3)
      for (const h of g.houses) { const c = closest(h.x, h.z); if (c) votes.set(c, (votes.get(c) || 0) + 1) }
      for (const [c, n] of [...votes].sort((a, b) => b[1] - a[1]).slice(0, 4)) {
        const words = [...c.now.keys(), ...c.old].flatMap(n => parseName(n).words).filter(w => w.length > 3)
        if (n / g.houses.length > .2 && mine.some(a => words.some(b => alike(a, b) >= .68))) { s = c; joined++; break }
      }
    }
    if (!s) { s = make(); alone++; byKey.set(key, s) }
    for (const [n, c] of g.raw) s.raw.set(n, (s.raw.get(n) || 0) + c)
    s.houses.push(...g.houses)
  }

  // ---------- запись ----------
  const top = m => [...m].sort((a, b) => b[1] - a[1])[0]?.[0]
  const uniq = (list, skip) => { const seen = new Set(skip.map(keyOf)); return list.filter(n => !seen.has(keyOf(n)) && seen.add(keyOf(n))) }
  const rows = streets.map(s => {
    const rus = m => new Map([...m].filter(([n, c]) => c && !KZ.test(n))), title = s.ru || top(rus(s.now)) || top(rus(s.raw)) || top(s.now) || top(s.raw)
    const now = uniq([...s.now.keys(), ...s.raw.keys()], [title]), old = uniq([...s.old], [title, ...now]), houses = []
    // Один номер на соседних постройках — это один двор: берём самую большую.
    for (const h of s.houses.sort((a, b) => b.A - a.A)) if (!houses.some(o => o.k === h.k && Math.hypot(o.x - h.x, o.z - h.z) < 80)) houses.push(h)
    houses.sort((a, b) => parseInt(a.k) - parseInt(b.k) || (a.k < b.k ? -1 : 1))
    let px = 0, pz = 0
    return [title, now, old, [...s.roads], houses.map(h => h.n), houses.flatMap(h => { const x = dm(h.x), z = dm(h.z), o = [x - px, z - pz]; px = x; pz = z; return o })]
  }).filter(r => r[0] && (r[3].length || r[4].length)).sort((a, b) => a[0] < b[0] ? -1 : 1)

  const spots = []
  for (const e of detail) {
    const t = e.tags || {}; if (!t.name || t.highway || !(t.amenity || t.shop || t.leisure || t.tourism || t.office || t.historic || t.building || t.place)) continue
    const p = e.type === 'node' ? [[X(e.lon), Z(e.lat)]] : ptsOf(e.geometry || e.members?.find(m => m.role === 'outer')?.geometry); if (!p.length) continue
    const xs = p.map(q => q[0]), zs = p.map(q => q[1]), x = (Math.min(...xs) + Math.max(...xs)) / 2, z = (Math.min(...zs) + Math.max(...zs)) / 2
    if (!inArea(x, z) || !fine(t.name)) continue
    const title = split(t['name:ru'])[0] || tidy(t.name)
    if (spots.some(s => s[0] === title && Math.hypot(s[2] - dm(x), s[3] - dm(z)) < 600)) continue
    // Так школу называют все, а в карте только полное имя.
    const nis = /Назарбаев Зияткерлік|Назарбаев Интеллектуальн/i.test(t.name) ? ['НИШ', 'Назарбаев интеллектуальная школа', 'NIS'] : []
    spots.push([title, uniq([...nis, t.name, t['name:kk'], t.alt_name, t.short_name, t.old_name, t['official_name']].flatMap(split), [title]), dm(x), dm(z)])
  }
  const json = JSON.stringify({ about: 'Адреса © участники OpenStreetMap, лицензия ODbL', origin, scale, streets: rows, spots })
  writeFileSync(new URL('../src/data/address.json', import.meta.url), json)
  console.log(`адреса: улиц ${rows.length}, домов ${rows.reduce((n, r) => n + r[4].length, 0)}, мест ${spots.length}, за краем карты ${outside}; по соседству опознано улиц ${joined}, без дороги ${alone}; файл ${(json.length / 1e6).toFixed(2)} МБ`)
}
const fine = n => /[a-zа-яәғқңөұүһі]{2}/i.test(n) && !/^\d+$/.test(n)
