import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createMap } from '../src/world/map.js'
import { createAddressBook, standBy } from '../src/game/address.js'

const map = createMap(JSON.parse(readFileSync(new URL('../src/data/map.json', import.meta.url))))
const book = createAddressBook(JSON.parse(readFileSync(new URL('../src/data/address.json', import.meta.url))), map)

test('адрес: находит по-русски, по-казахски, по старому имени и с опечаткой', () => {
  const top = q => book.search(q)[0]?.title || '', any = (q, re) => assert.ok(book.search(q).some(h => re.test(h.title)), `${q} → ${book.search(q).map(h => h.title).join('; ')}`)
  for (const q of ['Курмангазы 12', 'улица Курмангазы, 12', 'ул. курмонгазы д. 12', 'Құрманғазы көшесі 12', 'Уральск, Курмангазы 12, кв 5']) assert.equal(top(q), 'улица Курмангазы, 12', q)
  assert.equal(top('8 марта 15'), 'улица 8 Марта, 15')
  assert.equal(top('Әбілқайыр хан 5'), 'проспект Абулхаир хана, 5')
  any('орджоникидзе 200', /Тайманова, 200$/); any('самал-3 24', /Самал-3, 24$/)
  assert.equal(top('ТРЦ Орал'), 'ТРЦ «Орал»'); assert.equal(top('вокзал'), 'Железнодорожный вокзал'); assert.equal(top('азиа молл'), 'Asia Mall'); assert.match(top('НИШ'), /^Назарбаев интеллектуальная школа/); assert.match(top('школа 41'), /№ 41/); assert.ok(map.query(3781, -5173, 3782, -5172).length, 'нет здания НИШ'); for (const n of ['7', '29А', '13/1', '53']) assert.match(top('Звёздочка ' + n), new RegExp(`Звёздочка, ${n}$`, 'i')); assert.match(top('Школьная 41'), /^Школьная улица, 41/)
  assert.equal(book.search('Абая и Курмангазы')[0].kind, 'cross')
  assert.match(book.search('самал-1 12')[0].note, /дома 12 на карте нет/)
  assert.equal(book.search('ывапролдж').length, 0); assert.equal(book.search('').length, 0); assert.equal(book.search('((((').length, 0)
})

test('адрес: у каждого дома герой встаёт рядом, не в стене, не в воде и лицом к дому', () => {
  assert.ok(book.houses > 20000, `домов ${book.houses}`)
  let far = 0, n = 0
  for (const s of book.streets) for (const h of s.houses) {
    const p = standBy(map, { kind: 'house', street: s, x: h.x, z: h.z }), name = `${s.title}, ${h.n}`; n++
    assert.ok(!map.collide(p.x, p.z, .2, 1.7, .4, .1), `в стене: ${name}`); assert.ok(!map.isWater(p.x, p.z), `в воде: ${name}`)
    const d = Math.hypot(p.x - h.x, p.z - h.z); if (d > 60) far++
    assert.ok(d < 120, `${name}: ${d | 0} м`); assert.ok(Math.sin(p.yaw) * (h.x - p.x) + Math.cos(p.yaw) * (h.z - p.z) > d * .99, `спиной к дому: ${name}`)
  }
  assert.ok(far / n < .005, `далеко от дома: ${far} из ${n}`)
  for (const s of book.streets) if (s.roads.length) { const to = book.search(s.title).find(h => h.kind === 'street'); if (to) { const p = standBy(map, to); assert.ok(!map.collide(p.x, p.z, .2, 1.7, .4, .1) && !map.isWater(p.x, p.z), s.title) } }
})
