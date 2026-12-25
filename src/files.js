// Тяжёлые данные города и людей: качаются сразу, параллельно с кодом игры, и двигают полосу загрузки.
import mapUrl from './data/map.json?url'
import peopleUrl from './data/people.pack?url'
import addressUrl from './data/address.json?url'

const fill = document.querySelector('.load i'), got = {}, sizes = __SIZES__
export function progress(name, bytes) {
  got[name] = Math.min(bytes, sizes[name])
  const all = Object.values(sizes).reduce((a, b) => a + b, 0), sum = Object.values(got).reduce((a, b) => a + b, 0)
  if (fill) fill.style.transform = `scaleX(${Math.min(1, sum / all).toFixed(3)})`
}
async function load(name, url) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${name}: ${r.status}`)
  if (!r.body) { const b = await r.arrayBuffer(); progress(name, b.byteLength); return b }
  const parts = [], rd = r.body.getReader(); let n = 0
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; progress(name, n) }
  return new Blob(parts).arrayBuffer()
}
const unzip = b => new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
export const files = {
  map: load('map', mapUrl).then(b => new TextDecoder().decode(b)),
  // Если сервер сам распаковал архив, повторно не распаковываем.
  people: load('people', peopleUrl).then(b => { const h = new Uint8Array(b, 0, 2); return h[0] === 0x1f && h[1] === 0x8b ? unzip(b) : b })
}
// Адреса нужны только для поиска, поэтому качаются при первом открытии карты.
let book = null
export const addresses = () => book ||= fetch(addressUrl).then(r => { if (!r.ok) throw new Error(`адреса: ${r.status}`); return r.json() }).catch(e => { book = null; throw e })
for (const p of Object.values(files)) p.catch(() => {})
