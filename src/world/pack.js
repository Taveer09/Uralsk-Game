// Карта в файле хранится разностями соседних координат: так она сжимается почти на треть лучше.
// step — через сколько чисел повторяется та же координата (x, z → 2; x, z, размер → 3).
const STEP = { buildings: 2, roads: 2, farRoads: 2, land: 2, water: 2, shores: 2, pools: 2, areas: 2, trees: 3, far: 6 }
const flat = a => a.length >= 6 && a.every(Number.isInteger)
const walk = (v, fn) => Array.isArray(v) ? flat(v) ? fn(v) : v.map(x => walk(x, fn)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, fn)])) : v
const each = (raw, make) => { const out = { ...raw }; for (const k in STEP) if (raw[k]) out[k] = walk(raw[k], make(STEP[k])); return out }

// Соседние деревья и дома рядом и в файле: порядок по клеткам.
function near(a, n, size = 2500) {
  const rows = []; for (let i = 0; i < a.length; i += n) rows.push(a.slice(i, i + n))
  const key = r => { const j = Math.floor(r[1] / size), i = Math.floor(r[0] / size); return [j, j % 2 ? -i : i] }
  return rows.map(r => [key(r), r]).sort(([a, p], [b, q]) => a[0] - b[0] || a[1] - b[1] || p[0] - q[0]).flatMap(([, r]) => r)
}
export const pack = raw => ({ ...each({ ...raw, trees: near(raw.trees, 3, 600), far: near(raw.far, 6, 900) }, st => a => a.map((x, i) => i < st ? x : x - a[i - st])), packed: 1 })
// Распаковка на месте, без копий: на миллион чисел уходят миллисекунды.
function undo(v, st) {
  if (!Array.isArray(v)) { if (v && typeof v === 'object') for (const k in v) undo(v[k], st); return }
  if (typeof v[0] !== 'number') { for (let i = 0; i < v.length; i++) if (typeof v[i] === 'object') undo(v[i], st); return }
  if (!flat(v)) { for (const x of v) if (typeof x === 'object') undo(x, st); return }
  for (let i = st; i < v.length; i++) v[i] += v[i - st]
}
export function unpack(raw) { if (raw.packed) { for (const k in STEP) if (raw[k]) undo(raw[k], STEP[k]); raw.packed = 0 } return raw }
