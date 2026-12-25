import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createMap } from '../src/world/map.js'
import { createMotor } from '../src/game/motor.js'
import { createCarBody } from '../src/game/drive.js'
import { createBalls } from '../src/game/balls.js'
import { createMatch } from '../src/game/match.js'
import { createFlocks } from '../src/game/birds.js'
import { createAddressBook, standBy } from '../src/game/address.js'

const map = createMap(JSON.parse(readFileSync(new URL('../src/data/map.json', import.meta.url))))
const DT = 1 / 60
const idle = { fx: 0, fz: -1, pitch: 0, mx: 0, mz: 0, run: false, jump: false, jumpHeld: false, web: false, webPressed: false, fly: false, down: false }
const place = n => map.places.find(p => p.name === n)
const inWall = (x, y, z) => map.query(x, z, x, z).some(b => b.base < y + 1.5 && map.roofAt(b, x, z) > y + .6 && map.inRing(b.ring, x, z))
const street = (x, z) => map.nearestRoad(x, z, 200, r => r.c < 3 && !r.bridge && r.length > 60)

test('карта: известные места на месте, дороги не внутри домов', () => {
  assert.ok(map.buildings.length > 9000)
  for (const n of ['Железнодорожный вокзал', 'Телебашня', 'Собор Михаила Архангела', 'City Center']) assert.ok(place(n), n)
  assert.ok(place('Железнодорожный вокзал').z < place('Собор Михаила Архангела').z, 'вокзал севернее собора')
  let bad = 0, all = 0
  const q = {}
  for (const r of map.roads) if (r.c < 3) for (let s = 0; s < r.length; s += 15) { map.pointOn(r, s, q); all++; if (inWall(q.x, 0, q.z)) bad++ }
  assert.ok(bad / all < .01, `точек дорог внутри домов: ${bad} из ${all}`)
})

test('старт и новые районы: ТРЦ «Орал» у проспекта, Самал — отдельно, в нескольких километрах', () => {
  const oral = place('ТРЦ «Орал»'), b = map.bounds
  assert.ok(map.nearestRoad(4030, -4781, 20, r => r.c === 0), 'у ТРЦ нет проспекта')
  assert.ok(map.paved(4040, -4812) || map.paved(4030, -4808), 'нет стоянки у ТРЦ')
  for (const n of ['Район Самал-1', 'Район Самал-3']) {
    const p = place(n), d = Math.hypot(p.x - oral.x, p.z - oral.z)
    assert.ok(d > 4000 && d < 6000, `${n}: ${d | 0} м от ТРЦ`)
    assert.ok(p.x > b.x0 + 400 && p.x < b.x1 - 400 && p.z > b.z0 + 400 && p.z < b.z1 - 400, `${n} у края карты`)
    assert.ok(map.query(p.x - 250, p.z - 250, p.x + 250, p.z + 250).filter(h => h.kind === 0).length > 60, `${n}: мало домов`)
  }
})

test('вода: Урал и Чаган есть, центр сухой', () => {
  let wet = 0, n = 0
  for (let x = map.bounds.x0; x < map.bounds.x1; x += 60) for (let z = map.bounds.z0; z < map.bounds.z1; z += 60) {
    n++
    if (map.isWater(x, z)) wet++
  }
  assert.ok(wet / n > .02 && wet / n < .3, `воды ${(wet / n * 100).toFixed(1)}%`)
  assert.equal(map.isWater(place('Акимат города').x, place('Акимат города').z), false)
})

test('герой стоит на земле и бежит по улице', () => {
  const m = createMotor(map), s = street(-300, 200)
  m.place(s.x, 0, s.z)
  const inp = { ...idle, fx: s.dx, fz: s.dz, mz: 1, run: true }
  for (let i = 0; i < 120; i++) m.step(DT, inp)
  assert.ok(Math.hypot(m.p.x - s.x, m.p.z - s.z) > 15)
  assert.ok(Math.abs(m.p.y) < .5 || m.mode !== 'ground')
})

test('полёт: быстро летит, не проходит сквозь дома', () => {
  const m = createMotor(map)
  m.place(-1000, 6, 400)
  m.step(DT, { ...idle, fly: true })
  let through = 0
  for (let i = 0; i < 60 * 40; i++) {
    const a = Math.sin(i / 90) * 1.4 + i / 700
    m.step(DT, { ...idle, fx: Math.sin(a), fz: -Math.cos(a), mz: 1, run: true, pitch: Math.sin(i / 60) * .12 })
    if (inWall(m.p.x, m.p.y, m.p.z)) through++
    if (m.mode !== 'fly') m.step(DT, { ...idle, fly: true })
    assert.ok(Number.isFinite(m.p.x + m.p.y + m.p.z))
  }
  assert.ok(through < 5, `кадров внутри стен: ${through}`)
})

test('паутина: цепочка бросков проносит через центр', () => {
  const starts = [[-300, 200], [300, -900], [860, -1500], [-400, -2300], [100, 900]]
  for (const [x, z] of starts) for (const [fx, fz] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
    const m = createMotor(map), s = street(x, z)
    m.place(s.x, 0, s.z)
    let held = 0, webs = 0, top = 0, stuck = 0
    for (let i = 0; i < 60 * 12; i++) {
      // Простой игрок: держит кнопку, коротко отпускает после каждого броска.
      const web = held < 1.5
      const inp = { ...idle, fx, fz, mz: 1, run: true, pitch: .15, web, webPressed: web && held === 0 }
      held = web ? held + DT : (m.mode === 'air' && m.modeTime > .25) || m.mode === 'ground' ? 0 : held + DT
      if (!web && held > 2.4) held = 0
      m.step(DT, inp)
      for (const e of m.events.splice(0)) if (e.type === 'web') webs++
      top = Math.max(top, m.p.y)
      if (inWall(m.p.x, m.p.y, m.p.z)) stuck++
      assert.ok(Number.isFinite(m.p.x + m.p.y + m.p.z))
    }
    const far = Math.hypot(m.p.x - s.x, m.p.z - s.z)
    assert.ok(webs >= 3, `${x},${z} → ${fx},${fz}: зацепов ${webs}`)
    assert.ok(far > 120 || m.edge, `${x},${z} → ${fx},${fz}: пролетел всего ${far.toFixed(0)} м`)
    assert.ok(stuck < 5, `${x},${z}: застрял в стене на ${stuck} кадров`)
  }
})

test('лазание: забирается на крышу многоэтажки', () => {
  const b = map.buildings.find(q => q.kind === 1 && q.eave > 14 && q.ring.length === 8 && [0, 1].some(() => true) && !map.isWater(q.cx, q.cz))
  const m = createMotor(map), c = Math.cos(b.a), s = Math.sin(b.a), out = b.d / 2 + 1.5
  m.place(b.cx - s * out, 0, b.cz + c * out)
  const inp = { ...idle, fx: s, fz: -c, mz: 1, run: true }
  for (let i = 0; i < 60 * 6 && !(m.onRoof === b && m.mode === 'ground'); i++) m.step(DT, inp)
  assert.equal(m.onRoof, b)
  assert.ok(m.p.y > 13)
})

test('машина: разгоняется, поворачивает, не проезжает сквозь дома', () => {
  const car = createCarBody(map), s = street(-300, 200)
  car.place(s.x, s.z, Math.atan2(s.dx, s.dz))
  let top = 0, through = 0
  for (let i = 0; i < 60 * 40; i++) {
    car.step(DT, { gas: 1, turn: Math.sin(i / 80), hand: i % 400 > 370 })
    top = Math.max(top, car.speed)
    if (inWall(car.x, car.y, car.z)) through++
    assert.ok(Number.isFinite(car.x + car.z + car.yaw))
  }
  assert.ok(top > 12, `максимум ${top.toFixed(1)} м/с`)
  assert.equal(through, 0)
})

test('дворы и улицы: заборы не на дороге, светофоры переключаются', async () => {
  const { layLots } = await import('../src/world/lots.js'), { layStreets, lightOf, CYCLE } = await import('../src/world/streets.js')
  const city = createMap(JSON.parse(readFileSync(new URL('../src/data/map.json', import.meta.url)))), lots = layLots(city)
  city.addFences(lots.fences)
  assert.ok(lots.fences.length > 5000, `заборов ${lots.fences.length}`)
  let onRoad = 0
  for (const f of lots.fences) {
    const x = (f.x0 + f.x1) / 2, z = (f.z0 + f.z1) / 2, n = city.nearestRoad(x, z, 12, r => r.c <= 2 && !r.bridge)
    if (n && n.d < n.road.w / 2 - .3) onRoad++
  }
  assert.ok(onRoad < lots.fences.length * .002, `на дороге ${onRoad}`)
  const s = layStreets(city)
  assert.ok(s.stops.length > 80 && s.signals.length > 30 && s.benches.length > 200, `${s.stops.length} ${s.signals.length} ${s.benches.length}`)
  for (const k of s.stops) assert.equal(city.collide(k.x, k.z, .2, 2, .5, .05), null, `остановка ${k.name} внутри дома`)
  // Зелёный никогда не горит на обеих улицах сразу.
  for (let t = 0; t < CYCLE; t += .1) assert.ok(!(lightOf(t, 0) > 0 && lightOf(t, 1) > 0), `t=${t}`)
})

test('навигатор: путь по улицам есть и не прыгает', async () => {
  const { createRouter } = await import('../src/game/route.js'), router = createRouter(map)
  for (const [a, b] of [['Железнодорожный вокзал', 'Собор Михаила Архангела'], ['Телебашня', 'Ледовый дворец'], ['Дом-музей Пугачёва', 'City Center']]) {
    const A = place(a), B = place(b), r = router.route(A.x, A.z, B.x, B.z), straight = Math.hypot(A.x - B.x, A.z - B.z)
    assert.ok(r && r.length > straight * .9 && r.length < straight * 2, `${a} → ${b}: ${r?.length}`)
    for (let k = 2; k < r.p.length; k += 2) {
      const n = map.nearestRoad((r.p[k] + r.p[k - 2]) / 2, (r.p[k + 1] + r.p[k - 1]) / 2, 20, q => q.c <= 3)
      assert.ok(n && n.d < 1.5, 'путь ушёл с дороги')
    }
  }
})

test('задания: кольца не в домах, полёт по трассе засчитывается', async () => {
  const { createTasks } = await import('../src/game/tasks.js'), events = [], people = { hail: () => null, drop() {}, dismiss() {}, board() {} }
  const tasks = createTasks(map, map.places, [], people, {}, { say() {}, event: (t, d) => events.push([t, d]) })
  assert.equal(tasks.courses.length, 6)
  for (const c of tasks.courses) for (const g of c.rings) assert.ok(c.type === 'car' || !inWall(g.x, g.y - 1, g.z), `${c.name}: кольцо в доме`)
  const c = tasks.courses.find(c => c.id === 'river'), m = createMotor(map)
  tasks.begin(c)
  m.place(c.start.x, 0, c.start.z)
  m.step(DT, { ...idle, fly: true })
  for (let i = 0; i < 60 * 90 && tasks.run; i++) {
    const g = tasks.goal(), dx = g.x - m.p.x, dy = g.y - m.p.y - 1, dz = g.z - m.p.z, l = Math.hypot(dx, dz) || 1
    m.step(DT, { ...idle, fx: dx / l, fz: dz / l, pitch: Math.atan2(dy, l), mz: 1, run: true })
    tasks.step(DT, m.p, { x: 1e5, z: 1e5, speed: 0 }, false)
  }
  const end = events.find(e => e[0] === 'finish')
  assert.ok(end, 'финиша нет')
  assert.equal(end[1].best, true)
  assert.ok(tasks.save.best.river > 10)
})

test('столбы: стоят у дороги, а не на ней, провода не тянутся через полгорода', async () => {
  const { layPoles } = await import('../src/world/streets.js'), t = performance.now(), g = layPoles(map), ms = performance.now() - t
  assert.ok(g.poles.length > 1500 && g.wires.length > g.poles.length, `${g.poles.length} столбов, ${g.wires.length} проводов`)
  for (const p of g.poles) {
    const n = map.nearestRoad(p.x, p.z, 12, r => r.c <= 2)
    assert.ok(!n || n.d > n.road.w / 2, `столб на дороге ${p.x | 0},${p.z | 0}`)
    assert.equal(map.isWater(p.x, p.z), false)
  }
  for (const w of g.wires) assert.ok(Math.hypot(w.a.x - w.b.x, w.a.z - w.b.z) < 60)
  assert.ok(ms < 1500, `расчёт ${ms | 0} мс`)
})

test('дворы: площадки, баки и деревья стоят на свободной земле и не перегораживают проезд', async () => {
  const { layLots } = await import('../src/world/lots.js'), { layCourts } = await import('../src/world/courts.js')
  const fresh = createMap(JSON.parse(readFileSync(new URL('../src/data/map.json', import.meta.url)))),
    lots = layLots(fresh),
    c = layCourts(fresh, lots, [])
  assert.ok(c.plays.length > 150 && c.trees.length > 2500 && c.bins.length > 30, `${c.plays.length} ${c.trees.length} ${c.bins.length}`)
  for (const p of [...c.plays, ...c.bins, ...c.trees]) {
    const n = fresh.nearestRoad(p.x, p.z, 14); assert.ok(!n || n.d > n.road.w / 2 + .3, `на дороге ${p.x | 0},${p.z | 0}`)
    assert.equal(fresh.collide(p.x, p.z, .2, 2, .5, .05), null, `в стене ${p.x | 0},${p.z | 0}`); assert.equal(fresh.isWater(p.x, p.z), false)
  }
  assert.ok(c.bushes.length > 15000 && c.beds.length > 1000, `${c.bushes.length} ${c.beds.length}`)
  for (const p of [...c.bushes, ...c.beds.map(f => ({ x: (f.x0 + f.x1) / 2, z: (f.z0 + f.z1) / 2 }))]) {
    const n = fresh.nearestRoad(p.x, p.z, 10)
    assert.ok(!n || n.d > n.road.w / 2, `палисадник на дороге ${p.x | 0},${p.z | 0}`)
    assert.equal(fresh.isWater(p.x, p.z), false)
  }
})

test('памятники: стоят на свободной земле, не на дороге и не внутри дома', async () => {
  const { SIZE, clearOf } = await import('../src/world/monuments.js')
  assert.ok(map.monuments.length > 40, `${map.monuments.length}`)
  for (const m of map.monuments) {
    const at = `${m.kind} ${m.name} ${m.x | 0},${m.z | 0}`; assert.ok(m.rings.length || SIZE[m.kind], at)
    // У стены с именами проверяем весь контур, у остальных — место постамента.
    for (const [x, z] of m.kind === 'names' ? m.rings.flat() : [[m.x, m.z]]) {
      assert.equal(map.isWater(x, z), false, at)
      const n = map.nearestRoad(x, z, 20); assert.ok(m.kind === 'stele' || !n || n.d > n.road.w / 2, `на дороге: ${at}`)
      for (const b of map.query(x - 9, z - 9, x + 9, z + 9)) if (b.kind >= 0) assert.equal(map.inRing(b.ring, x, z), false, `в доме: ${at}`)
    }
    for (const o of map.monuments) if (o !== m && m.kind !== 'stele') assert.equal(clearOf(m, o.x, o.z, .3), false, `стоит в соседнем: ${at}`)
  }
})

test('край карты: пешком, прыжком и в полёте герой остаётся внутри города', () => {
  const b = map.bounds
  for (const fly of [false, true]) {
    const m = createMotor(map); m.place(700, fly ? 60 : 0, b.z0 + 14); if (fly) m.step(DT, { ...idle, fly: true })
    let edge = false
    for (let i = 0; i < 300; i++) {
      m.step(DT, { ...idle, fx: 0, fz: -1, mz: 1, run: true, jump: i % 50 === 9 })
      edge ||= m.edge
      assert.ok(m.p.z >= b.z0 + 5.9, `вышел за край: ${m.p.z}`)
    }
    assert.ok(edge, 'край не замечен')
  }
})

test('стоянки: места лежат на асфальте стоянок, не на дороге, не в стене и не друг на друге', async () => {
  const { layParking } = await import('../src/world/parking.js'), { stalls, lots } = layParking(map)
  assert.ok(lots.length > 40 && stalls.length > 1000, `${lots.length} ${stalls.length}`)
  for (const s of stalls) {
    const at = `${s.x | 0},${s.z | 0}`, n = map.nearestRoad(s.x, s.z, 12); assert.ok(map.paved(s.x, s.z), `не на стоянке ${at}`)
    assert.ok(!n || n.d > n.road.w / 2 + 2, `на дороге ${at}`); assert.equal(map.collide(s.x, s.z, .3, 1.5, 1.2, .1), null, `в стене ${at}`)
  }
  for (const l of lots) for (let i = 0; i < l.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(l[i].x - l[j].x, l[i].z - l[j].z) > 2.5,
    `места друг на друге ${l[i].x | 0},${l[i].z | 0}`)
})

test('стволы и столбы твёрдые и не стоят на дороге', async () => {
  const { layStreets, layPoles, layPosts } = await import('../src/world/streets.js')
  const city = createMap(JSON.parse(readFileSync(new URL('../src/data/map.json', import.meta.url)))),
    { posts, walls } = layPosts(city, layStreets(city), layPoles(city))
  assert.ok(posts.length > 20000 && walls.length > 80, `${posts.length} ${walls.length}`)
  assert.equal(posts.filter(p => p.r > .07 && city.onRoad(p.x, p.z, .1)).length, 0)
  city.addPosts(posts)
  // Машина на полном ходу упирается в дерево, пешеход его обходит и не лезет вверх.
  const t = posts.find(p => p.r > .2 && p.z > city.bounds.z0 + 60 && p.z < city.bounds.z1 - 60 && !city.collide(p.x, p.z, .2, 2, 12, .05) && !posts.some(k => k !== p && Math.hypot(k.x - p.x, k.z - p.z) < 9)),
    body = createCarBody(city)
  body.place(t.x, t.z - 10, 0); for (let i = 0; i < 240; i++) body.step(DT, { gas: 1, turn: 0, hand: false })
  assert.ok(body.z < t.z - 1, `машина проехала ствол: ${(body.z - t.z).toFixed(1)}`)
  const m = createMotor(city); m.place(t.x + .05, 0, t.z - 4); let near = 9
  for (let i = 0; i < 150; i++) {
    m.step(DT, { ...idle, fx: 0, fz: 1, mz: 1, run: true })
    near = Math.min(near, Math.hypot(m.p.x - t.x, m.p.z - t.z))
    assert.notEqual(m.mode, 'climb')
  }
  assert.ok(near >= t.r + .28 && m.p.z > t.z + 3, `ближе всего ${near.toFixed(2)}, прошёл ${(m.p.z - t.z).toFixed(1)}`)
})

test('трибуны: на них поднимаются пешком, ступени идут от поля вверх', () => {
  assert.equal(map.open.stands.length, 5)
  for (const s of map.open.stands) {
    const b = s.b, top = s.riser * s.levels.length, m = createMotor(map); let best = 0
    // Несколько подходов с поля к дальнему краю: хотя бы один должен дойти почти до верха.
    const last = s.levels.at(-1)[0], n = last.length / 2
    for (let i = 0; i < n && best < top - .9; i += Math.max(1, n >> 3)) {
      const gx = (last[i * 2] + last[(i * 2 + 2) % last.length]) / 2,
        gz = (last[i * 2 + 1] + last[(i * 2 + 3) % last.length]) / 2,
        dx = s.field[0] - gx,
        dz = s.field[1] - gz,
        l = Math.hypot(dx, dz)
      let d = 6
      while (d < l && map.roofAt && map.floorAt(gx + dx / l * d, gz + dz / l * d, 50).y > .1) d += 1
      m.place(gx + dx / l * (d + 2), 0, gz + dz / l * (d + 2)); m.v.x = m.v.y = m.v.z = 0
      for (let t = 0; t < 900; t++) {
        m.step(DT, { ...idle, fx: -dx / l, fz: -dz / l, mz: 1 })
        if (m.mode !== 'ground') break
        best = Math.max(best, m.p.y)
      }
    }
    assert.ok(best > top - 1.2, `трибуна ${b.cx | 0},${b.cz | 0}: поднялся на ${best.toFixed(1)} из ${top.toFixed(1)} м`)
  }
})

test('навесы: под ними ходят, сквозь крышу не прыгают, сверху на них приземляются', () => {
  assert.ok(map.open.canopies.length > 12); assert.equal(map.open.canopies.filter(c => c.fuel).length, 10)
  for (const { b, posts, pumps, fuel } of map.open.canopies) {
    const at = `${fuel ?? 'навес'} ${b.cx | 0},${b.cz | 0}`
    // Небольшой навес над проездом может стоять на двух столбах по краям.
    assert.ok(posts.length >= (b.w * b.d < 40 ? 2 : 3), `столбы: ${at} ${posts.length}`)
    if (fuel !== null) assert.ok(pumps.length, `колонки: ${at}`)
    let x = b.cx, z = b.cz
    for (let r = 0; r < 8 && (!map.inRing(b.ring, x, z) || map.postAt(x, z, .4)); r += .5) {
      x = b.cx + Math.cos(r * 2.4) * r
      z = b.cz + Math.sin(r * 2.4) * r
    }
    if (map.query(x - 1, z - 1, x + 1, z + 1).some(o => o !== b && o.kind >= 0 && map.inRing(o.ring, x, z))) continue
    const m = createMotor(map); m.place(x, 0, z)
    for (let i = 0; i < 240; i++) {
      m.step(DT, { ...idle, jump: i % 60 === 5 })
      assert.ok(m.p.y + 1.7 < b.base + .1, `прыгнул сквозь крышу: ${at} ${m.p.y}`)
      assert.ok(Math.hypot(m.p.x - x, m.p.z - z) < .6, `вытолкнуло: ${at}`)
    }
    m.place(x, b.h + 6, z); for (let i = 0; i < 240; i++) m.step(DT, idle)
    assert.ok(m.p.y >= b.eave - .05 && m.p.y <= b.h + .05, `провалился с крыши: ${at} ${m.p.y}`)
  }
})

test('спортивные поля: свободны от домов, воды, деревьев и дорог, ворота на месте', () => {
  const { fields, gear, spot, fieldAt } = map.sport; assert.ok(fields.length > 30, `${fields.length}`)
  for (const f of fields) {
    let n = 0, road = 0; const at = `${f.type} ${f.x | 0},${f.z | 0}`
    for (let u = -.48; u <= .49; u += .08) for (let v = -.48; v <= .49; v += .08) {
      const [x, z] = spot(f, u * f.w, v * f.d); n++; if (map.onRoad(x, z, 0)) road++; assert.equal(fieldAt(x, z), f, at)
      assert.equal(map.isWater(x, z), false, `вода: ${at}`)
      for (const b of map.query(x, z, x, z)) assert.ok(!map.inRing(b.ring, x, z), `дом на поле: ${at}`)
    }
    assert.ok(road / n < .05, `дорога на поле: ${at}`)
    assert.equal(gear.filter(g => g.f === f).length, f.type < 3 ? 2 : f.type === 6 ? 5 : 1, at)
  }
  for (const t of map.trees) assert.equal(fieldAt(t.x, t.z), null, `дерево на поле ${t.x},${t.z}`)
})

test('скейт-парк: на рампы можно забежать и заехать, заднюю стенку только перелезть', () => {
  const R = map.sport.ramps, dir = r => [Math.cos(r.a), Math.sin(r.a)], at = (r, u) => [r.x + dir(r)[0] * u, r.z + dir(r)[1] * u]
  assert.equal(R.length, 4)
  for (const r of R) for (const s of [-1, 1]) {
    const back = r.kind === 'quarter' && s < 0, [c, n] = dir(r), m = createMotor(map), [x, z] = at(r, -s * (r.w / 2 + 1.5))
    m.place(x, 0, z)
    let top = 0, u = 0
    for (let i = 0; i < 100; i++) {
      m.step(DT, { ...idle, fx: c * s, fz: n * s, mz: 1 })
      u = (m.p.x - r.x) * c + (m.p.z - r.z) * n
      top = Math.max(top, m.p.y)
      const h = map.floorAt(m.p.x, m.p.z, 9).y
      assert.ok(m.p.y > h - .06, `герой внутри рампы ${r.kind}: ${m.p.y} < ${h}`)
      if (u * s > r.w / 2 - .4) break
    }
    if (back) assert.ok(top > r.h - .1 || u > r.w / 2, `сквозь стенку: ${u} ${top}`); else assert.ok(top > r.h - .1, `не забежал на ${r.kind}: ${top}`)
  }
  // Машина разгоняется на горку: поднимается, отрывается от земли и садится обратно.
  const r = R.find(r => r.kind === 'hill'), car = createCarBody(map), [c, n] = dir(r), [x, z] = at(r, -7)
  car.place(x, z, Math.atan2(c, n))
  let top = 0
  for (let i = 0; i < 150; i++) {
    car.step(DT, { gas: 1, turn: 0, hand: false })
    top = Math.max(top, car.y)
    assert.ok(Number.isFinite(car.x + car.y + car.z))
  }
  assert.ok(top > r.h - .15 && top < 3, `машина на горке: ${top}`)
  // Радиус машина насквозь не проезжает ни с какой скоростью и ни с какой стороны.
  for (const q of R.filter(r => r.kind === 'quarter')) for (const s of [-1, 1]) for (const v of [4, 12, 25, 40]) {
    const [c, n] = dir(q), [x, z] = at(q, -s * (q.w / 2 + 3))
    car.place(x, z, Math.atan2(c * s, n * s))
    car.vx = c * s * v
    car.vz = n * s * v
    car.y = 0
    for (let i = 0; i < 90; i++) {
      car.step(DT, { gas: 1, turn: 0, hand: false })
      const u = ((car.x - q.x) * c + (car.z - q.z) * n) * s
      assert.ok(u < q.w / 2, `машина прошла радиус насквозь: ${s} ${v} м/с`)
      assert.ok(car.y < 2.5)
    }
  }
})

test('мячи: гол, штанга, сетка держит, бросок в кольцо, возвращаются на место', () => {
  const B = createBalls(map),
    run = (b, secs, who = []) => {
      const seen = new Set()
      for (let i = 0; i < secs * 60; i++) { B.step(DT, b, who); for (const e of B.events.splice(0)) if (e.b === b) seen.add(e.type) }
      return seen
    }
  let goals = 0, foot = 0, hits = 0, throws = 0
  for (const b of B.list) {
    const f = b.f, at = `${f.type} ${f.x | 0},${f.z | 0}`; run(b, 1); assert.ok(Math.hypot(b.x - b.hx, b.z - b.hz) < .05, `сам укатился: ${at}`)
    for (const g of b.gear) {
      const [gx, gz] = map.sport.spot(f, g.u - g.side * 9, 0), [tx, tz] = map.sport.spot(f, g.u, 0)
      B.home(b)
      b.x = gx
      b.z = gz
      const l = Math.hypot(tx - gx, tz - gz), P = { x: gx, y: 0, z: gz }
      if (b.hoop) {
        for (let i = 0; i < 5; i++) {
          B.home(b)
          b.x = gx
          b.z = gz
          B.kick(b, P, (tx - gx) / l, (tz - gz) / l, -.1, 0)
          throws++
          if (run(b, 4).has('basket')) hits++
        }
        continue
      }
      foot++; B.kick(b, P, (tx - gx) / l, (tz - gz) / l, -.18, 0); const seen = run(b, 1.6); if (seen.has('goal')) goals++
      if (seen.has('goal')) {
        const [bx, bz] = map.sport.spot(f, g.u + g.side * g.deep, 0)
        assert.ok(Math.hypot(b.x - bx, b.z - bz) < g.w, `мяч пробил сетку: ${at}`)
      }
      run(b, 2); if (seen.has('goal')) assert.ok(Math.hypot(b.x - b.hx, b.z - b.hz) < .05, `не вернулся: ${at}`)
    }
    // Удар изо всех сил в случайную сторону: мяч не проваливается и не застревает в домах.
    for (let i = 0; i < 4; i++) {
      B.home(b)
      const t = i * 1.7 + f.x
      B.kick(b, { x: b.x, y: 0, z: b.z }, Math.sin(t), Math.cos(t), .3, 16)
      run(b, 6)
      assert.ok(Number.isFinite(b.x + b.y + b.z) && b.y > -3, at)
      for (const o of map.query(b.x, b.z, b.x, b.z)) assert.ok(!map.inRing(o.ring, b.x, b.z) || o.soft || b.y >= map.roofAt(o, b.x, b.z) - .2, `мяч в доме: ${at}`)
    }
  }
  assert.equal(goals, foot, `голов ${goals} из ${foot}`); assert.ok(hits >= throws * .6, `попаданий ${hits} из ${throws}`)
  const b = B.list[0]
  B.home(b)
  const me = { x: b.x - 2, y: 0, z: b.z, r: .34, h: 1.7, vx: 6, vz: 0, up: .12 }
  for (let i = 0; i < 60; i++) { me.x += 6 * DT; B.step(DT, b, [me]) }
  assert.ok(b.x > me.x, 'мяч не катится перед ногами')
})

test('вечером играют только на стадионах с прожекторами, ночью нигде', async () => {
  const { floodSpots } = await import('../src/world/fields.js'), spots = floodSpots(map), lit = map.sport.fields.filter(f => f.lit)
  assert.equal(lit.length, 2)
  assert.ok(spots.length >= 14 && spots.every(s => Number.isFinite(s.x + s.z) && s.r > 0 && s.a <= 1))
  const balls = createBalls(map),
    M = createMatch(map, balls),
    far = { x: 1e5, y: 0, z: 1e5, vx: 0, vz: 0 },
    at = (f, h) => { M.stop(); M.step(DT, { x: f.x, y: 0, z: f.z }, far, false, h); return M.S.ball?.f === f }
  for (const b of balls.list.filter(M.busy)) { if (at(b.f, 14)) assert.equal(at(b.f, 22), !!b.f.lit); assert.ok(!at(b.f, 23.5) && !at(b.f, 3)) }
  assert.ok(balls.list.some(b => b.f.lit && M.busy(b) && at(b.f, 22)), 'на освещённом стадионе вечером пусто')
})

test('дворовый футбол: играют, забивают, не выбегают с поля и не заходят в дома', () => {
  const balls = createBalls(map), M = createMatch(map, balls), far = { x: 1e5, y: 0, z: 1e5, vx: 0, vz: 0 }; let goals = 0, kicks = 0, games = 0
  assert.ok(balls.list.filter(M.busy).length > 12, 'мало полей с игрой')
  for (const b of balls.list.filter(M.busy)) {
    const P = { x: b.x + 6, y: 40, z: b.z }; M.stop(); M.step(DT, P, far, false, 14); if (M.S.ball !== b) continue
    games++; const at = `${b.f.x | 0},${b.f.z | 0}`; let away = 0
    for (let i = 0; i < 60 * 60; i++) {
      M.step(DT, P, far, false, 14); balls.step(DT, P, M.S.bodies)
      for (const e of balls.events.splice(0)) { if (e.type === 'goal') { goals++; M.scored(e.b, e.g) } if (e.type === 'touch') kicks++ }
      if (i % 30) continue
      for (const h of M.S.list) {
        assert.ok(Number.isFinite(h.x + h.z + h.yaw), at)
        const c = Math.cos(b.f.a), s = Math.sin(b.f.a), dx = h.x - b.f.x, dz = h.z - b.f.z
        if (Math.abs(dx * c + dz * s) > b.f.w / 2 + 3 || Math.abs(dz * c - dx * s) > b.f.d / 2 + 3) away++
        for (const o of map.query(h.x, h.z, h.x, h.z)) assert.ok(o.soft || !map.inRing(o.ring, h.x, h.z), `игрок в доме: ${at}`)
      }
    }
    assert.ok(away / (120 * M.S.list.length) < .2, `игроки не на поле: ${at} ${away}`)
  }
  assert.ok(games > 10 && kicks > games * 15, `ударов ${kicks} за ${games} игр`)
  assert.ok(goals > games * .6 && goals < games * 14, `голов ${goals} за ${games} игр`)
  M.step(DT, { x: M.S.ball.x, y: 40, z: M.S.ball.z + 300 }, far, false, 2); assert.equal(M.S.ball, null, 'ночью не играют')
})

test('голуби взлетают от героя, не летят сквозь дома и садятся на открытом месте', () => {
  const roads = map.roads.filter(r => r.c <= 3 && r.length > 60); let seen = 0, up = 0, down = 0, inside = 0, frames = 0
  for (let q = 0; q < 24; q++) {
    const r = roads[(q * 7919) % roads.length], F = createFlocks(map)
    for (let i = 0; i < 180; i++) F.step(DT, { x: r.p[0], y: 0, z: r.p[1] }, 0, null)
    const f = F.flocks.find(f => f.live); if (!f) continue
    seen++; assert.ok(!map.isWater(f.x, f.z)); assert.equal(f.fly, null, 'без причины не взлетают')
    assert.ok(f.birds.every(b => !map.onRoad(b.x, b.z)), 'голуби не сидят на дороге')
    up += F.step(DT, { x: f.x + 3, y: 0, z: f.z }, 3, null)
    for (let i = 0; i < 3000 && f.fly; i++) {
      F.step(DT, { x: f.x + 60, y: 0, z: f.z }, 0, null)
      for (const b of f.birds) {
        assert.ok(Number.isFinite(b.x + b.y + b.z + b.yaw)); frames++
        for (const o of map.query(b.x, b.z, b.x, b.z)) if (o.kind >= 0 && b.y > .3 && b.y < o.eave && map.inRing(o.ring, b.x, b.z)) inside++
      }
    }
    if (f.live) { down++; assert.ok(f.birds.every(b => b.y === 0), 'все сели'); assert.ok(!map.query(f.x, f.z, f.x, f.z).some(o => o.kind >= 0 && map.inRing(o.ring, f.x, f.z))) }
  }
  assert.ok(seen > 12 && up >= seen, `стаек ${seen}, взлетело ${up}`); assert.ok(down > seen * .5, `сели ${down} из ${seen}`)
  assert.ok(inside < frames * .004, `в стенах ${inside} из ${frames}`)
  const F = createFlocks(map); for (let i = 0; i < 200; i++) F.step(DT, { x: -388, y: 0, z: 213 }, 0, null, [], 1)
  assert.ok(F.flocks.every(f => !f.live), 'ночью голуби спят')
})

const book = createAddressBook(JSON.parse(readFileSync(new URL('../src/data/address.json', import.meta.url))), map)

test('адрес: находит по-русски, по-казахски, по старому имени и с опечаткой', () => {
  const top = q => book.search(q)[0]?.title || '', any = (q, re) => assert.ok(book.search(q).some(h => re.test(h.title)), `${q} → ${book.search(q).map(h => h.title).join('; ')}`)
  for (const q of ['Курмангазы 12', 'улица Курмангазы, 12', 'ул. курмонгазы д. 12', 'Құрманғазы көшесі 12', 'Уральск, Курмангазы 12, кв 5']) assert.equal(top(q), 'улица Курмангазы, 12', q)
  assert.equal(top('8 марта 15'), 'улица 8 Марта, 15')
  assert.equal(top('Әбілқайыр хан 5'), 'проспект Абулхаир хана, 5')
  any('орджоникидзе 200', /Тайманова, 200$/); any('самал-3 24', /Самал-3, 24$/)
  assert.equal(top('ТРЦ Орал'), 'ТРЦ «Орал»'); assert.equal(top('вокзал'), 'Железнодорожный вокзал'); assert.equal(top('азиа молл'), 'Asia Mall')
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
