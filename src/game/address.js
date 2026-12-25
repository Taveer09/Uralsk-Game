// Поиск по адресу: понимает русские, казахские и старые названия, опечатки, перекрёстки и координаты.
// Здесь нет ни Three.js, ни страницы, поэтому модуль работает и в сборщике карты, и в тестах.
const KZ = { 'ә': 'а', 'ғ': 'г', 'қ': 'к', 'ң': 'н', 'ө': 'о', 'ұ': 'у', 'ү': 'у', 'һ': 'х', 'і': 'и', 'ё': 'е', 'й': 'и' }
const LATIN = { a: 'а', b: 'в', c: 'с', e: 'е', h: 'н', k: 'к', m: 'м', o: 'о', p: 'р', t: 'т', x: 'х' }
export const fold = s => s.toLowerCase().replace(/[әғқңөұүһіёй]/g, c => KZ[c]).replace(/([a-zа-я])(\d)/g, '$1 $2').replace(/[^a-zа-я0-9]+/g, ' ').trim()
// Слова «улица», «проспект» не участвуют в сравнении, но помогают отличить проспект от переулка. Записаны уже после fold.
const TYPE = { 'улица': 'u', 'ул': 'u', 'кошеси': 'u', 'коше': 'u', 'проспект': 'p', 'просп': 'p', 'пр': 'p', 'дангылы': 'p', 'дангыл': 'p', 'микрораион': 'm', 'мкр': 'm', 'мкрн': 'm',
  'мик': 'm', 'шагынауданы': 'm', 'шагын': 'm', 'ауданы': 'm', 'переулок': 'l', 'пер': 'l', 'тупик': 'l', 'туиыгы': 'l', 'проезд': 'l', 'шоссе': 'u', 'тас': 'u', 'жолы': 'u' }
const NOISE = new Set(['г', 'город', 'уральск', 'казахстан', 'дом', 'д', 'орал каласы'])
export function parseName(s) {
  const all = fold(s).replace(/(^| )пр к?т( |$)/, '$1пр$2').split(' ').filter(Boolean).map(w => SAME[w] || w), type = all.map(w => TYPE[w]).find(Boolean) || ''
  let words = all.filter(w => !TYPE[w] && !(w.length === 1 && /[a-zа-я]/.test(w)))
  if (!words.length) words = all
  return { words, type }
}
// Одно и то же люди пишут по-разному: приводим к одному слову.
const SAME = { 'мектеп': 'школа', 'мектеби': 'школа', 'школы': 'школа', 'сш': 'школа', 'жоббм': 'школа', 'дюсш': 'спортшкола', 'аурухана': 'больница', 'аурухасы': 'больница',
  'мешити': 'мечеть', 'мешит': 'мечеть', 'базары': 'базар', 'рынок': 'базар', 'университети': 'университет', 'колледжи': 'колледж' }
const SHOP = new Set(['трц', 'тц', 'трк', 'тд', 'магазин', 'кафе', 'ресторан', 'аптека'])
const SOUND = { sh: 'ш', ch: 'ч', zh: 'ж', kh: 'х', ts: 'ц', ya: 'я', yu: 'ю', ph: 'ф', ck: 'к', a: 'а', b: 'б', c: 'к', d: 'д', e: 'е', f: 'ф', g: 'г', h: 'х', i: 'и', j: 'ж', k: 'к', l: 'л', m: 'м', n: 'н',
  o: 'о', p: 'п', q: 'к', r: 'р', s: 'с', t: 'т', u: 'у', v: 'в', w: 'в', x: 'кс', y: 'и', z: 'з' }
const speak = s => s.toLowerCase().replace(/sh|ch|zh|kh|ts|ya|yu|ph|ck|[a-z]/g, c => SOUND[c])
const LANE = { l: 'l', m: 'm' }
export const keyOf = s => { const n = parseName(s); return `${LANE[n.type] || ''}:${n.words.join(' ')}` }
export const numKey = s => s.toLowerCase().replace(/[abcehkmoptx]/g, c => LATIN[c]).replace(/корпус|корп\.?/g, 'к').replace(/[\s.№"]/g, '').replace(/[|\\-]/g, '/')

// Сколько букв надо исправить, чтобы из a получить b (перестановка соседних — одна ошибка).
function typos(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let p2, p = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const c = [i]; let low = i
    for (let j = 1; j <= b.length; j++) {
      c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], p2[j - 2] + 1)
      if (c[j] < low) low = c[j]
    }
    if (low > max) return max + 1
    p2 = p; p = c
  }
  return p[b.length]
}
// Похожесть слов от 0 до 1. Недописанное слово тоже подходит: подсказки появляются на ходу.
export function alike(a, b) {
  if (a === b) return 1
  if (/^\d/.test(a) || /^\d/.test(b)) return 0
  if (a.length > 1 && b.startsWith(a)) return .9
  if (b.length > 4 && a.startsWith(b) && a.length - b.length < 3) return .88
  const max = a.length > 7 ? 2 : a.length > 3 ? 1 : 0
  if (!max) return 0
  const n = Math.min(typos(a, b, max), b.length > a.length ? typos(a, b.slice(0, a.length), max) + .3 : 9)
  return n > max ? 0 : .8 - n * .1
}
function match(q, names) {
  let best = 0, by = 0
  for (let i = 0; i < names.length; i++) {
    const n = names[i], used = new Set(); let sum = 0
    for (const w of q.words) {
      let top = 0, at = -1
      for (let j = 0; j < n.words.length; j++) if (!used.has(j)) { const s = alike(w, n.words[j]); if (s > top) { top = s; at = j } }
      if (!top) { sum = -1; break }
      used.add(at); sum += top
    }
    if (sum < 0) continue
    const s = sum / q.words.length + (sum === q.words.length && q.words.length === n.words.length ? .05 : 0) - Math.min(.16, (n.words.length - q.words.length) * .04) - (n.old ? .06 : 0) + (!q.type ? 0 : q.type === n.type ? .1 : LANE[q.type] !== LANE[n.type] ? -.2 : -.03)
    if (s > best) { best = s; by = i }
  }
  return best ? { s: best, by } : null
}

export function createAddressBook(raw, map, places = map.places) {
  const roadsBy = new Map()
  for (const r of map.roads) if (r.name) (roadsBy.get(r.name) || roadsBy.set(r.name, []).get(r.name)).push(r)
  const streets = raw.streets.map(([title, now, old, roads, nums, at]) => {
    const names = [title, ...now].map(s => ({ ...parseName(s), text: s })).concat(old.map(s => ({ ...parseName(s), text: s, old: true })))
    let x = 0, z = 0
    const houses = nums.map((n, i) => ({ n, k: numKey(n), x: (x += at[i * 2]) / 10, z: (z += at[i * 2 + 1]) / 10 }))
    return { title, names, houses, roads: roads.flatMap(n => roadsBy.get(n) || []), weight: Math.log(houses.length + 1) * .008 }
  })
  // Места: вывески, школы, памятники. Латинские названия можно писать и русскими буквами.
  const naming = list => list.flatMap(s => /[a-z]{2}/i.test(s) ? [s, speak(s)] : [s]).map(s => ({ ...parseName(s), text: s }))
  const main = places.map(p => ({ title: p.name, names: naming([p.name]), x: p.x, z: p.z, weight: .1 }))
  const spots = [...main, ...raw.spots.map(([title, other, x, z]) => ({ title, names: naming([title, ...other]), x: x / 10, z: z / 10 }))
    .filter(s => !main.some(m => Math.hypot(m.x - s.x, m.z - s.z) < 40 && (match(m.names[0], s.names) || match(s.names[0], m.names))))]
  const q0 = {}

  function middle(s) {
    if (s.at) return s.at
    const r = s.roads.reduce((a, b) => !a || b.length > a.length ? b : a, null)
    if (r) { map.pointOn(r, r.length / 2, q0); return s.at = { x: q0.x, z: q0.z } }
    const h = s.houses[s.houses.length >> 1]; return s.at = { x: h.x, z: h.z }
  }
  const find = (q, list, max) => list.map(o => ({ o, m: match(q, o.names) })).filter(r => r.m).map(r => ({ ...r, s: r.m.s + (r.o.weight || 0) })).sort((a, b) => b.s - a.s).slice(0, max)
  const was = (o, m) => o.names[m.by].old ? `раньше ${o.names[m.by].text}` : ''
  const ask = text => {
    const n = parseName(text), w = n.words.filter(w => !NOISE.has(w))
    return { type: n.type, words: w.length ? w : n.words }
  }

  function crossing(a, b) {
    let best = null, d0 = 22 * 22
    for (const r of a.roads) for (let i = 0; i < r.n; i++) for (const o of b.roads) for (let j = 0; j < o.n; j++) {
      const d = (r.p[i * 2] - o.p[j * 2]) ** 2 + (r.p[i * 2 + 1] - o.p[j * 2 + 1]) ** 2
      if (d < d0) { d0 = d; best = { x: r.p[i * 2], z: r.p[i * 2 + 1] } }
    }
    return best
  }

  function search(text, from = { x: 0, z: 0 }, max = 8) {
    text = text.trim().replace(/,?\s*кв(артира)?\.?\s*\d+\s*$/i, '')
    const out = [], add = (s, o) => out.push({ s, ...o }), far = o => Math.hypot(o.x - from.x, o.z - from.z)
    if (text.length < 2) return out
    const geo = text.match(/^(\d\d\.\d{2,})[,;\s]+(\d\d\.\d{2,})$/)
    if (geo) {
      const x = (geo[2] - raw.origin[1]) * raw.scale[0], z = -(geo[1] - raw.origin[0]) * raw.scale[1], b = map.bounds
      return x > b.x0 + 20 && x < b.x1 - 20 && z > b.z0 + 20 && z < b.z1 - 20 ? [{ kind: 'point', title: 'Точка на карте', note: text, x, z }] : []
    }
    const full = ask(text)
    for (const { o, m, s } of find(full, streets, 6)) add(s, { kind: 'street', title: o.title, note: was(o, m), street: o, ...middle(o) })
    const numbered = full.words.length > 1 && full.words.some(w => /^\d/.test(w)) // «школа 36» — это школа, а не дом 36 на Школьной
    const school = /^(школ[аы]|лицей|гимназия|мектеп|мектебі|детский сад|садик|поликлиника|колледж)(?![а-я])/i.test(text) // целое слово «школа», а не «Школьная»
    const plain = { ...full, words: full.words.filter(w => !SHOP.has(w)) }
    for (const { o, s } of find(plain.words.length ? plain : full, spots, 6)) add(s - .01 + (numbered ? school ? 1 : .6 : 0), { kind: 'spot', title: o.title, note: '', x: o.x, z: o.z })

    const num = text.match(/^(.*[^\s,])[\s,]+(?:д(?:ом)?\.?\s*)?№?(\d+[^\s,]*(?:\s+(?:[a-zа-я]|к(?:орп(?:ус)?)?\.?\s*\d+|стр\.?\s*\d*))?)$/i)
    if (num && /[a-zа-яәғқңөұүһі]/i.test(num[1])) {
      const k = numKey(num[2]), n = parseInt(k), q = ask(num[1])
      for (const { o, m, s } of find(q, streets, 6)) {
        if (!o.houses.length) continue
        const put = (h, w, note = '') => add(s + w, { kind: 'house', title: `${o.title}, ${h.n}`, note: note || was(o, m), street: o, x: h.x, z: h.z }), same = o.houses.filter(h => h.k === k)
        for (const h of same.sort((a, b) => far(a) - far(b)).slice(0, 3)) put(h, .5)
        const more = o.houses.filter(h => h.k !== k && h.k.startsWith(k)).sort((a, b) => parseInt(a.k) - parseInt(b.k) || a.k.length - b.k.length)
        for (const h of more.slice(0, same.length ? 3 : 4)) put(h, same.length ? -.25 : parseInt(h.k) === n ? .3 : -.12)
        if (!same.length && !more.some(h => parseInt(h.k) === n)) {
          const h = o.houses.reduce((a, b) => Math.abs(parseInt(b.k) - n) < Math.abs(parseInt(a.k) - n) ? b : a)
          put(h, Math.abs(parseInt(h.k) - n) > 30 ? -.12 : .2, `дома ${num[2]} на карте нет, это ближайший номер`)
        }
      }
    }
    const pair = text.split(/\s+(?:и|угол|x|х|және|мен)\s+|\s*[/&+]\s*/i)
    if (pair.length === 2 && pair.every(p => /[a-zа-яәғқңөұүһі]{2}/i.test(p))) {
      const [A, B] = pair.map(p => find(ask(p), streets.filter(s => s.roads.length), 4))
      for (const a of A) for (const b of B) if (a.o !== b.o) { const c = crossing(a.o, b.o); if (c) add((a.s + b.s) / 2 + .5, { kind: 'cross', title: `${a.o.title} / ${b.o.title}`, note: ['перекрёсток', was(a.o, a.m), was(b.o, b.m)].filter(Boolean).join(', '), ...c }) }
    }
    out.sort((a, b) => b.s - a.s || far(a) - far(b))
    const seen = new Set()
    return out.filter(o => { const k = `${o.title}:${Math.round(o.x / 60)}:${Math.round(o.z / 60)}`; return !seen.has(k) && seen.add(k) }).slice(0, max)
  }
  return { search, streets, spots, houses: streets.reduce((n, s) => n + s.houses.length, 0) }
}

// Где встать, чтобы нужный дом был перед глазами: у края ближайшей улицы, а если дом во дворе — у его стены.
export function standBy(map, to) {
  const own = to.street && new Set(to.street.roads), b = map.query(to.x, to.z, to.x, to.z).find(b => b.kind >= 0 && b.base < 1 && map.inRing(b.ring, to.x, to.z))
  const free = (x, z) => !map.isWater(x, z) && !map.inPool(x, z) && !map.collide(x, z, .2, 1.7, .5, .1) && x > map.bounds.x0 + 8 && x < map.bounds.x1 - 8 && z > map.bounds.z0 + 8 && z < map.bounds.z1 - 8
  const face = (x, z) => ({ x, z, yaw: Math.atan2(to.x - x, to.z - z) })
  if (to.kind === 'street' || to.kind === 'cross') {
    const r = map.nearestRoad(to.x, to.z, 30, r => !own || own.has(r))
    if (r) for (const s of [1, -1]) for (const back of [0, 10, 20, -10, -20]) {
      const o = r.road.w / 2 + 1.4, x = r.x - r.dz * o * s - r.dx * back, z = r.z + r.dx * o * s - r.dz * back
      if (free(x, z)) return to.kind === 'cross' ? face(x, z) : { x, z, yaw: Math.atan2(r.dx, r.dz) }
    }
  }
  // Ближайшая к точке стена дома.
  const wall = (x, z) => {
    if (!b) return { x: to.x, z: to.z, d: Math.hypot(to.x - x, to.z - z) }
    let out = null
    for (let i = 0, g = b.ring, n = g.length; i < n; i += 2) {
      const ax = g[i], az = g[i + 1], dx = g[(i + 2) % n] - ax, dz = g[(i + 3) % n] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))),
        px = ax + dx * t, pz = az + dz * t, d = Math.hypot(px - x, pz - z)
      if (!out || d < out.d) out = { x: px, z: pz, d }
    }
    return out
  }
  const r = (own?.size && map.nearestRoad(to.x, to.z, 60, r => own.has(r))) || map.nearestRoad(to.x, to.z, 110, r => r.c <= 4)
  if (r) {
    const w = wall(r.x, r.z), l = w.d || 1, ux = (r.x - w.x) / l, uz = (r.z - w.z) / l, edge = l - r.road.w / 2 - 1.2
    for (const d of edge > 34 ? [8, 6, 10, 13, 4] : [edge, edge - 1.5, edge + 2, l, l + r.road.w / 2 + 1.2]) {
      const x = w.x + ux * d, z = w.z + uz * d
      if (d > .8 && free(x, z)) return face(x, z)
    }
  }
  // Улицы рядом нет или место занято: ищем свободный пятачок вокруг.
  for (let d = b ? 6 : 1.5; d < 90; d += 3) for (let a = 0; a < 6.28; a += .4) { const x = to.x + Math.sin(a) * d, z = to.z + Math.cos(a) * d; if (free(x, z)) return face(x, z) }
  return face(to.x, to.z)
}
