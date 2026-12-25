import * as THREE from 'three'
import { files, addresses } from './files.js'
import { createMap } from './world/map.js'
import { createSky, createDay } from './world/sky.js'
import { createGround, roadEnds } from './world/ground.js'
import { createCity, shopLights } from './world/city.js'
import { createTrees, createLamps, createSigns, createTowers, glowPoints } from './world/props.js'
import { layLots } from './world/lots.js'
import { layStreets, layPoles, layPosts } from './world/streets.js'
import { createYards } from './world/yards.js'
import { layCourts, slabs } from './world/courts.js'
import { createCourts } from './world/play.js'
import { layParking } from './world/parking.js'
import { createMonuments } from './world/statues.js'
import { createOpen } from './world/stands.js'
import { createBallView, createSport } from './world/sport.js'
import { createBalls } from './game/balls.js'
import { createMatch } from './game/match.js'
import { createGrass } from './world/grass.js'
import { createLandmarks } from './world/landmarks.js'
import { makeNoise, makeLampMap, setUplights, shared } from './render/surface.js'
import { floodSpots } from './world/fields.js'
import { createPost } from './render/post.js'
import { loadBodies } from './game/body.js'
import { createHero } from './game/hero.js'
import { createCrowd, randomLook } from './game/crowd.js'
import { createVehicles } from './game/vehicles.js'
import { createTraffic } from './game/traffic.js'
import { createPeople } from './game/people.js'
import { createMotor } from './game/motor.js'
import { createCarBody } from './game/drive.js'
import { createInput } from './game/input.js'
import { createCamera } from './game/camera.js'
import { createEffects } from './game/effects.js'
import { createBirds } from './game/birds.js'
import { createTasks, clock } from './game/tasks.js'
import { createAddressBook, standBy } from './game/address.js'
import { createMarkers } from './render/markers.js'
import { createSound } from './audio/sound.js'
import { createUI, TIMES, CARS } from './ui/hud.js'
import { createTouch } from './ui/touch.js'

const canvas = document.getElementById('view'), uiRoot = document.getElementById('ui'), pause = () => new Promise(r => setTimeout(r, 0))
// Сохранение могли испортить: берём только значения того же вида, что и по умолчанию.
const store = { get(k, d) {
  try {
    const v = { ...d, ...JSON.parse(localStorage.getItem(k) || '{}') }
    for (const i in d) if (v[i] === null || typeof v[i] !== typeof d[i] || Number.isNaN(v[i])) v[i] = d[i]
    return v
  } catch { return d }
}, set(k, v) {
  try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* без сохранения */ }
} }
const settings = store.get('uralsk.settings', { time: 'auto', quality: 'auto', volume: .7, mouse: 1, car: 'sedan' }),
  opened = store.get('uralsk.places', {})
if (!TIMES.some(t => t[0] === settings.time)) settings.time = 'auto'
if (!['auto', 'high', 'low'].includes(settings.quality)) settings.quality = 'auto'
if (!CARS.some(c => c[0] === settings.car)) settings.car = 'sedan'
settings.volume = Math.max(0, Math.min(1, settings.volume)); settings.mouse = Math.max(.2, Math.min(3, settings.mouse))

// ---------- мир ----------
await Promise.all([loadBodies(), ...['500 20px "Golos Text"', '700 42px "Golos Text"', '700 20px "Unbounded"'].map(f => document.fonts.load(f, 'AБҚ').catch(() => {}))])
const mobile = matchMedia('(pointer: coarse)').matches
const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' })
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.info.autoReset = false
await pause()
const map = createMap(JSON.parse(await files.map)), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, .3, 9000)
scene.fog = new THREE.FogExp2('#999', .00026)
makeNoise(); await pause()
const sky = createSky(), marks = createLandmarks(map), city = createCity(map); await pause()
const lots = layLots(map); map.addFences(lots.fences); map.trees.push(...lots.trees)
const streets = layStreets(map), grid = layPoles(map)
const temples = map.buildings.filter(b => b.kind === 6 || b.kind === 7), PROUD = /ТРЦ|Asia Mall|вокзал|Акимат|музей$|театр|Дворец|City Center/
const proud = map.places.filter(p => PROUD.test(p.name)).map(p => map.query(p.x, p.z, p.x, p.z).find(b => b.kind > 0 && b.base < 1 && map.inRing(b.ring, p.x, p.z))).filter(b => b && !temples.includes(b)),
  uplit = [...temples, ...new Set(proud)]
// В шейдере 18 подсвеченных зданий: берём ближайшие к камере.
const lightNear = (x, z) => setUplights(uplit.slice().sort((a, b) => Math.hypot(a.cx - x, a.cz - z) - Math.hypot(b.cx - x, b.cz - z)))
lightNear(4030, -4780)
const plinths = map.places.filter(p => !/Телебашня|Район/.test(p.name) && !map.query(p.x, p.z, p.x, p.z).some(b => b.kind >= 0 && map.inRing(b.ring, p.x, p.z)))
// Лампочки над подъездами: горит примерно четыре из пяти.
const porch = city.doors.filter(d => Math.abs(Math.sin(d.x * 12.9 + d.z * 78.2) * 43758.5) % 1 < .8)
scene.add(glowPoints(porch.flatMap(d => [d.x + Math.sin(d.a) * .3, 2.42, d.z + Math.cos(d.a) * .3]), '#ffd9a0', .8, 160, true))
makeLampMap(map, [...uplit.map(b => ({ x: b.cx, z: b.cz, r: Math.hypot(b.w, b.d) / 2 + 14, rgb: '255,214,160', a: temples.includes(b) ? .4 : .22 })),
  ...plinths.map(p => ({ x: p.x, z: p.z, r: 13, rgb: '255,226,186', a: .6 })), ...porch.map(d => ({ x: d.x + Math.sin(d.a) * 2, z: d.z + Math.cos(d.a) * 2, r: 9, rgb: '255,205,150', a: .5 })), ...shopLights(map), ...floodSpots(map), ...grid.poles.filter(p => p.lit).map(p => ({ x: p.x + Math.sin(p.a) * p.side * -1.3, z: p.z + Math.cos(p.a) * p.side * -1.3, r: 17, rgb: '255,190,120', a: .6 }))])
const court = layCourts(map, lots, city.doors); map.trees.push(...court.trees); map.addFences(court.solid)
const hard = layPosts(map, streets, grid); map.addPosts(hard.posts); map.addFences(hard.walls)
const parking = layParking(map, city.doors), slab = slabs(streets.stops, city.doors)
const statues = createMonuments(map, lots),
  open = createOpen(map),
  yards = createYards(map, { ...lots, fences: [...lots.fences, ...court.beds] }, streets, grid, city.doors),
  courts = createCourts(court),
  trees = createTrees(map),
  ends = roadEnds(map),
  grass = createGrass(map, (x, z) => lots.open(x, z) && !map.sport.fieldAt(x, z, .3) && !slab(x, z) && !ends(x, z))
await pause()
scene.add(grass.mesh, statues.group, open.group, createSport(map).group, yards.group, courts.group, sky, createGround(map, parking.stalls),
  city.group, marks.group, trees.group, createLamps(map), createTowers(map), createSigns(map, [...marks.signs, ...statues.signs, ...open.signs, ...yards.names]))
const day = createDay(scene, sky),
  post = createPost(renderer),
  hero = createHero(),
  crowd = createCrowd(),
  cars = createVehicles(),
  fx = createEffects(),
  marks3d = createMarkers()
const birds = createBirds(map)
scene.add(marks3d.group, hero.root, crowd.group, cars.group, fx.group, birds.mesh)

// ---------- игра ----------
const motor = createMotor(map),
  P = motor.p,
  car = createCarBody(map),
  input = createInput(canvas),
  view = createCamera(camera, map),
  sound = createSound()
const FIRST = /«Орал»|Район/ // открыты сразу и стоят первыми в списке: до Самала от старта 4–5 км
const MENU = [4040, -4800] // вокруг чего летит камера в меню
const places = [...map.places.map(p => ({ name: p.name, x: p.x, z: p.z })),
  ...[['Золотая церковь', -560, -561], ['Казахский драмтеатр', -510, 122], ['Красная мечеть', -454, 1649], ['Новая мечеть', 516, -1268],
    ['Спасо-Преображенский храм', -1466, -1662], ['Alem Plaza', 226, -1303]].map(([name, x, z]) => ({ name, x, z }))]
for (const p of places) p.open = !!opened[p.name] || FIRST.test(p.name)
places.sort((a, b) => FIRST.test(b.name) - FIRST.test(a.name))
let state = 'menu', driving = false, time = 0, touch = null, takeoff = false, stepT = 0, tipT = 0, edgeT = 0, litT = 0
const CAR_COLOR = { sedan: '#c9cccf', suv: '#26332d', sport: '#b3221d' },
  HOME = (() => {
    // Старт у ТРЦ «Орал»: тротуар проспекта Абулхаир хана, герой смотрит на фасад.
    const r = map.nearestRoad(4030, -4781, 90, r => r.c === 0) || map.nearestRoad(4030, -4781, 900, r => r.c < 4), s = r.road.w / 2 + 2.4, x = r.x - r.dz * s, z = r.z + r.dx * s
    return { x, z, yaw: Math.atan2(r.dx, r.dz), look: Math.atan2(4029 - x, -4818 - z), cx: r.x - r.dz * (r.road.w / 2 - 1.3) + r.dx * 7, cz: r.z + r.dx * (r.road.w / 2 - 1.3) + r.dz * 7 }
  })()

const people = createPeople(map, crowd, (h, t, s) => state === 'play' && ui.say(h, t, s)),
  traffic = createTraffic(map, cars, crowd, streets.signals, { stalls: parking.stalls, doors: city.doors })
const tasks = createTasks(map, places, streets.stops, people, store.get('uralsk.tasks', { best: {}, rides: 0, stars: 0 }),
  { say: (h, t, s) => state === 'play' && ui.say(h, t, s), event: taskEvent })
const balls = createBalls(map), ballView = createBallView(), score = store.get('uralsk.balls', { goals: 0, hoops: 0 })
scene.add(ballView.mesh)
let onField = null
const TEAM = [['#b8322c', '#e9e7e1'], ['#e9e7e1', '#2b4a86']],
  match = createMatch(map, balls, (h, t, s) => state === 'play' && ui.say(h, t, s),
    team => Object.assign(randomLook('shorts', { 0: TEAM[team][0], 1: TEAM[team][1] }), { style: 5 }))
const saveTasks = () => store.set('uralsk.tasks', tasks.save),
  myCar = () => car.tune((CARS.find(c => c[0] === settings.car && tasks.save.rides >= c[2]) || CARS[0])[0])
myCar()
const ui = createUI(uiRoot, map, places, settings, {
  quit() { tasks.cancel() }, act() { input.hit.add('KeyE') }, course: startCourse, mark(x, z) { tasks.setMark(x, z) },
  play() { sound.start(); sound.pause(false); go('play'); if (!touch) input.lock() },
  restart() { home(); go('play'); input.lock() }, photo,
  map(on) { go(on ? 'map' : 'play'); if (!on && !touch) input.lock() },
  travel(p) {
    const r = map.nearestRoad(p.x, p.z, 160, r => r.c <= 4)
    appear(r ? r.x : p.x, r ? r.z : p.z, Math.atan2(p.x - (r?.x ?? 0), p.z - (r?.z ?? 0)))
  },
  search() { go('map'); ui.search() },
  where: () => ({ x: P.x, z: P.z, a: driving ? car.yaw : motor.heading }),
  book: () => addresses().then(raw => createAddressBook(raw, map, places)),
  jump(to) { const s = standBy(map, to); appear(s.x, s.z, s.yaw); ui.toast(to.title, to.note) },
  setting(k) {
    store.set('uralsk.settings', settings)
    if (k === 'volume') sound.setVolume(settings.volume)
    if (k === 'quality') quality(settings.quality)
    if (k === 'car') myCar()
    if (k === 'time' && settings.time !== 'auto') day.set(+settings.time)
  }
}, tasks)
touch = createTouch(input, canvas, ui.touchRoot, () => go('pause'), () => go('map'))
function go(s) {
  state = s
  input.active = s === 'play'
  ui.state(s)
  if (s !== 'play') { input.unlock(); input.down.clear(); input.web = false; touch?.reset() }
  sound.pause(s === 'pause' || s === 'map' || s === 'menu')
}
input.onLock = on => { if (!on && state === 'play' && !touch) go('pause') }

// ---------- задания ----------
function startCourse(c) {
  const s = c.start
  leave(true)
  tasks.begin(c)
  motor.place(s.x, 0, s.z, s.yaw)
  clearSpot()
  view.snap(s.yaw)
  hero.reset()
  people.refresh()
  traffic.refresh()
  if (c.type === 'car') { car.place(s.x, s.z, s.yaw); driving = true; hero.root.visible = false }
  if (state !== 'play') { go('play'); if (!touch) input.lock() }
}
function taskEvent(type, d) {
  if (type === 'begin') {
    sound.play('start')
    ui.toast(d.name, { fly: touch ? 'Лети через кольца. Нажми «Полёт»' : 'Лети через кольца. F включает полёт', web: 'Только паутина, без полёта',
      car: 'Проезжай через ворота по порядку' }[d.type])
  }
  else if (type === 'ring') { sound.play('ring', d); marks3d.pop(tasks.run.c.rings[tasks.run.i - 1]) }
  else if (type === 'skip') ui.toast('Кольцо пропущено', 'Плюс 3 секунды')
  else if (type === 'finish') {
    sound.play('win')
    marks3d.pop(d.c.rings[d.c.rings.length - 1])
    saveTasks()
    ui.toast(`${clock(d.t)}${d.medal ? ', ' + d.medal.toLowerCase() : ''}`,
      d.best ? d.old ? `Новый рекорд! Было ${clock(d.old)}` : 'Первый рекорд на этой трассе' : `Рекорд пока ${clock(d.old)}`)
  }
  else if (type === 'paid') {
    sound.play('win')
    saveTasks()
    const open = CARS.find(c => c[2] === d.n), next = CARS.find(c => c[2] > d.n)
    ui.toast('★'.repeat(d.stars) + '☆'.repeat(3 - d.stars), open ? `Открыта новая машина: ${open[1].toLowerCase()}. Выбери её в меню` : next ? `Поездка ${d.n}. До новой машины осталось ${next[2] - d.n}` : `Поездка ${d.n}`)
  }
  else if (type === 'cancel') {
    sound.play('lose')
    ui.toast('Задание закончено')
  } else if (type === 'arrived') { sound.play('found'); ui.toast('Ты на месте') }
}

// Мгновенный перенос: по списку мест и по адресу.
function appear(x, z, yaw) {
  tasks.cancel(true)
  leave(true)
  motor.place(x, 0, z, yaw)
  clearSpot()
  view.snap(motor.heading)
  hero.reset()
  people.refresh()
  traffic.refresh()
  input.hit.clear() // буквы, набранные в поиске, не должны сработать как кнопки игры
  sound.start()
  go('play')
  if (!touch) input.lock()
}
// Ставит героя туда, где он не внутри дома.
function clearSpot() { const c = map.collide(P.x, P.z, .2, 1.7, .5, .1); if (c) { P.x = c.x; P.z = c.z } }
function home() {
  tasks.cancel(true)
  driving = false
  hero.root.visible = true
  car.place(HOME.cx, HOME.cz, HOME.yaw)
  motor.place(HOME.x, 0, HOME.z, HOME.look)
  view.snap(HOME.look)
  hero.reset()
  people.refresh()
  traffic.refresh()
}
function leave(silent) {
  if (!driving) return
  driving = false; hero.root.visible = true
  const lx = Math.cos(car.yaw), lz = -Math.sin(car.yaw)
  for (const k of [1.7, -1.7]) {
    const x = car.x + lx * k, z = car.z + lz * k
    if (!map.collide(x, z, car.y + .2, car.y + 1.6, .4, .1) || k < 0) { motor.place(x, car.y + .1, z, car.yaw); break }
  }
  if (car.wet > .2 || Math.abs(car.speed) > 12) { motor.v.y = 6; motor.v.x = car.vx * .4; motor.v.z = car.vz * .4 }
  if (!silent) sound.play('door')
}
function callCar() {
  const r = map.nearestRoad(P.x - view.look.x * 6, P.z - view.look.z * 6, 90, r => r.c <= 3)
  if (!r) { ui.toast('Рядом нет дороги', 'Подойди ближе к улице'); return }
  const s = r.road.c <= 2 ? Math.max(0, r.road.w / 2 - 1.4) : 0
  car.place(r.x - r.dz * s, r.z + r.dx * s, Math.atan2(r.dx, r.dz))
  fx.puff(car.x, 0, car.z, 14, { r: 2, v: 3, a: .25 })
  sound.play('horn', .8)
  ui.toast('Машина рядом', `${Math.round(Math.hypot(car.x - P.x, car.z - P.z))} м отсюда`)
}

// ---------- качество ----------
const Q = { scale: 1, auto: true, level: 0 }
const LEVELS = mobile ? [[1.15, 0, 2], [.9, 0, 0], [.7, 0, 0]] : [[1.25, 1, 4], [1, 1, 4], [1, 1, 2], [.85, 1, 2], [.7, 0, 0], [.55, 0, 0]]
function quality(q) { Q.auto = q === 'auto'; level(q === 'low' ? LEVELS.length - 2 : q === 'high' ? 0 : mobile ? 0 : 1) }
function level(i) {
  Q.level = Math.max(0, Math.min(LEVELS.length - 1, i))
  const [s, ao, ms] = LEVELS[Q.level]
  Q.scale = s
  post.ao(!!ao)
  post.samples(ms)
  shared.uAA.value = ms ? 1 : 0
  resize()
}
function resize() {
  const r = Math.min(devicePixelRatio, 2) > 1 ? Q.scale : Math.min(1, Q.scale),
    w = Math.max(320, Math.round(innerWidth * r)),
    h = Math.max(200, Math.round(innerHeight * r))
  renderer.setPixelRatio(1)
  renderer.setSize(w, h, false)
  post.size(w, h)
  camera.aspect = innerWidth / innerHeight
  wide = Math.max(.05, Math.cos(Math.atan(Math.tan(camera.fov * Math.PI / 360 + .12) * Math.hypot(1, camera.aspect))) - .06)
  camera.updateProjectionMatrix()
  shared.uHeight.value = h / 2 / Math.tan(camera.fov * Math.PI / 360)
}
// Снимок без интерфейса: один кадр покрупнее, подпись источника карты и готовый файл.
function photo() {
  const k = Math.max(Q.scale, touch ? 1 : Math.min(2, 1920 / innerWidth)), w = Math.round(innerWidth * k), h = Math.round(innerHeight * k)
  renderer.setSize(w, h, false)
  post.size(w, h)
  shared.uHeight.value = h / 2 / Math.tan(camera.fov * Math.PI / 360)
  marks3d.group.visible = false
  draw()
  marks3d.group.visible = true
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  g.drawImage(canvas, 0, 0, w, h)
  resize()
  draw()
  const s = Math.max(13, w / 95)
  g.font = `700 ${s}px "Golos Text", sans-serif`
  g.textAlign = 'right'
  g.shadowColor = 'rgba(0,0,0,.6)'
  g.shadowBlur = s * .5
  g.fillStyle = 'rgba(255,255,255,.9)'
  g.fillText('Uralsk Game, карта © участники OpenStreetMap', w - s, h - s)
  c.toBlob(b => {
    if (!b) return ui.toast('Снимок не получился')
    const d = new Date(),
      p = v => String(v).padStart(2, '0'),
      name = `uralsk-${p(d.getDate())}-${p(d.getMonth() + 1)}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.jpg`,
      f = new File([b], name, { type: 'image/jpeg' })
    if (touch && navigator.canShare?.({ files: [f] })) return navigator.share({ files: [f] }).catch(() => {})
    const a = document.createElement('a')
    a.href = URL.createObjectURL(b)
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 9000)
    sound.play('found'); ui.toast('Снимок сохранён', name); ui.saved()
  }, 'image/jpeg', .93)
}
addEventListener('resize', resize)
addEventListener('orientationchange', () => setTimeout(resize, 350))
// Качество под компьютер. Заминку при старте не считаем; после снижения пробуем вернуться,
// а если не потянуло — ждём следующей попытки втрое дольше.
let slow = 0, quick = 0, avg = 16, beat = 16, warm = 4000, wait = 9000, tried = 1e9
function watch(ms) {
  if (document.hidden || ms > 400) { warm = Math.max(warm, 1500); return }
  avg += (Math.min(100, ms) - avg) * .05; if (warm > 0) { warm -= ms; return }
  beat = Math.max(4, Math.min(beat, avg)); tried += ms; if (!Q.auto) return
  slow = avg > 24 ? slow + ms : 0; quick = avg < Math.max(12.5, beat * 1.12) ? quick + ms : 0
  if (slow > 2500 && Q.level < LEVELS.length - 1) { slow = quick = 0; if (tried < 9000) wait = Math.min(3e5, wait * 3); level(Q.level + 1) }
  if (quick > wait && Q.level > (mobile ? 0 : 1)) { quick = tried = 0; level(Q.level - 1) }
}

// ---------- шаг игры ----------
let flipT = -9
const inp = { fx: 0, fz: 1, pitch: 0, mx: 0, mz: 0, run: false, jump: false, jumpHeld: false, web: false, webPressed: false, fly: false, down: false },
  target = {},
  tmp = new THREE.Vector3(),
  hand = new THREE.Vector3(),
  focus = new THREE.Vector3()
function control(dt) {
  const K = input.key,
    fwd = (K('KeyW', 'ArrowUp') ? 1 : 0) - (K('KeyS', 'ArrowDown') ? 1 : 0) + (touch?.mz || 0),
    str = (K('KeyD', 'ArrowRight') ? 1 : 0) - (K('KeyA', 'ArrowLeft') ? 1 : 0) + (touch?.mx || 0)
  if (input.pressed('KeyM')) return go('map')
  if (input.pressed('KeyP')) { go('map'); return ui.search() }
  if (input.pressed('Escape')) return go('pause')
  if (input.pressed('KeyR')) home()
  if (input.pressed('KeyP')) photo()
  if (input.pressed('KeyG') && (tasks.run || tasks.ride)) tasks.cancel()
  if (input.pressed('KeyN')) {
    const i = (TIMES.findIndex(t => t[0] === String(settings.time)) + 1) % TIMES.length
    settings.time = TIMES[i][0]
    store.set('uralsk.settings', settings)
    if (i) day.set(+settings.time)
    ui.toast(TIMES[i][1])
  }
  if (input.pressed('KeyH')) tipT = tipT > 0 ? 0 : 14
  const near = driving ? 0 : Math.hypot(car.x - P.x, car.z - P.z, car.y - P.y),
    h = driving ? null : motor.mode === 'ground' && P.y < 3 ? people.nearest(P) : null
  const start = driving ? null : tasks.near(P)
  const canCar = !driving && near < 3.4 && (motor.mode === 'ground' || motor.mode === 'air')
  if (!driving && input.pressed('KeyT')) callCar()
  const ball = !driving && motor.mode === 'ground' && !start ? balls.near(P) : null
  if (driving) {
    const fare = tasks.fareNear(car), race = tasks.near(P, 6), go1 = input.pressed('KeyE')
    if (go1 && fare) { sound.play('door'); tasks.pickup(fare, car) } else if (go1 && race?.type === 'car') startCourse(race)
    else if (go1) leave()
    else if (input.pressed('KeyF')) { leave(true); motor.v.y = 9; takeoff = true }
    ui.action('E', !driving ? '' : fare ? 'Подвезти' : race?.type === 'car' ? `Начать гонку «${race.name}»` : Math.abs(car.speed) < 3 && !tasks.run ? 'Выйти' : '')
  } else if (start && !(canCar && near < 2.4)) { ui.action('E', `Начать «${start.name}»`); if (input.pressed('KeyE')) startCourse(start) }
  else if (ball) {
    ui.action('E', ball.hoop ? 'Бросить мяч' : 'Ударить по мячу')
    if (input.pressed('KeyE')) {
      const l = Math.hypot(view.look.x, view.look.z) || 1, x = view.look.x / l, z = view.look.z / l
      motor.heading = Math.atan2(x, z)
      motor.kick = .42
      motor.throwing = ball.hoop
      hero.play(null)
      sound.play('kick', balls.kick(ball, P, x, z, view.pitch, motor.speed) / 30)
    }
  }
  else if (canCar && (!h || near < 2.6)) {
    ui.action('E', 'Сесть в машину')
    if (input.pressed('KeyE')) { driving = true; hero.root.visible = false; motor.web = null; sound.play('door'); ui.action() }
  }
  else if (h) {
    ui.action('E', h.met ? 'Поговорить' : 'Поздороваться')
    if (input.pressed('KeyE')) {
      people.greet(h, day.hour)
      if (h.met < 2) { motor.wave = 1.5; hero.play(null) } else hero.play('Idle_Talking_Loop')
      motor.heading = Math.atan2(h.x - P.x, h.z - P.z)
    }
  }
  else ui.action()

  const L = Math.hypot(view.look.x, view.look.z) || 1, fx1 = view.look.x / L, fz1 = view.look.z / L
  if (driving) {
    car.step(dt, { gas: Math.max(-1, Math.min(1, fwd)), turn: Math.max(-1, Math.min(1, str)), hand: K('Space') })
    for (const e of car.events.splice(0)) if (e.type === 'crash') {
      tasks.hit(e.power)
      sound.play('crash', Math.min(1, e.power / 22))
      view.shake = Math.min(1, e.power / 20)
      fx.puff(e.x, e.y, e.z, 7, { a: .3, size: .5 })
    }
    for (const o of [1.25, 0, -1.25]) {
      const s = Math.sin(car.yaw), c = Math.cos(car.yaw), q = traffic.push(car.x + s * o, car.z + c * o, .9, car.y)
      if (q) {
        car.x += q.x
        car.z += q.z
        const l = Math.hypot(q.x, q.z) || 1, into = (car.vx * q.x + car.vz * q.z) / l
        if (into < 0) {
          car.vx -= q.x / l * into * 1.2
          car.vz -= q.z / l * into * 1.2
          if (into < -3) { tasks.hit(-into); sound.play('crash', Math.min(1, -into / 22)); view.shake = Math.min(1, -into / 20) }
        }
      }
    }
    if (car.slip > 5 && car.y < .2) {
      const s = Math.sin(car.yaw), c = Math.cos(car.yaw)
      fx.puff(car.x - s * 1.4, 0, car.z - c * 1.4, 1, { r: .8, v: .7, a: .22, size: .9, color: [.62, .62, .62] })
    }
    if (car.wet > 1.1) { sound.play('splash'); leave(true); callCar(); ui.toast('Машина утонула', 'Новая ждёт у дороги') }
    P.x = car.x
    P.y = car.y
    P.z = car.z
    motor.v.x = car.vx
    motor.v.z = car.vz
    motor.v.y = 0
    motor.heading = car.yaw
    motor.speed = Math.abs(car.speed)
    motor.mode = driving ? 'drive' : motor.mode
  } else {
    const l = Math.max(1, Math.hypot(fwd, str)), web = tasks.run?.c.type === 'web'
    if (web && input.pressed('KeyF')) ui.toast('Здесь только паутина', touch ? 'Держи и отпускай кнопку' : 'Клик или Q, держи и отпускай')
    Object.assign(inp, { fx: fx1, fz: fz1, pitch: view.pitch, mx: str / l, mz: fwd / l, run: K('ShiftLeft', 'ShiftRight'),
      jump: input.pressed('Space'), jumpHeld: K('Space'), web: input.web || K('KeyQ'), webPressed: input.pressed('Web', 'KeyQ'), fly: !web && (takeoff || input.pressed('KeyF')), down: K('KeyC') })
    motor.step(dt, inp); takeoff = false
    if (motor.mode === 'ground' || motor.mode === 'air') {
      const q = traffic.push(P.x, P.z, .32, P.y)
      if (q) { P.x += q.x; P.z += q.z }
      const c = traffic.pushOne(car, P)
      if (c) { P.x += c.x; P.z += c.z }
    }
    motor.dive = motor.mode === 'air' && motor.v.y < -26 && P.y - motor.floor > 22
    for (const e of motor.events.splice(0)) {
      const p = e.power || 0
      if (e.type === 'land') {
        sound.play('land', Math.min(1, p / 25))
        hero.landed(p)
        if (p > 9) fx.puff(e.x, e.y, e.z, Math.min(16, p | 0), { v: 3.4, a: .24 })
      }
      else if (e.type === 'slam') {
        sound.play('slam')
        hero.landed(26)
        view.shake = 1
        fx.puff(e.x, e.y, e.z, 34, { v: 8, a: .4, size: 1.5, life: 1.5 })
        if (P.y < 2) people.slam(P)
      }
      else if (e.type === 'splash') {
        sound.play('splash')
        fx.puff(e.x, map.WATER, e.z, 22, { v: 3, up: 6, g: 14, grow: .4, size: .5, a: .6, color: [.75, .84, .88] })
      }
      else if (e.type === 'skim') fx.puff(e.x, map.WATER, e.z, 4, { v: 2, up: 3, g: 9, size: .5, a: .45, color: [.78, .86, .9] })
      else if (e.type === 'web') {
        sound.play('web')
      } else if (e.type === 'release') {
        sound.play('release')
        if (motor.speed > 27 && motor.v.y > 7 && P.y > 7 && time - flipT > 4.5) { flipT = time; hero.flip() }
      } // сальто только на хорошем взлёте и не подряд
      else if (e.type === 'jump') sound.play('jump'); else if (e.type === 'flyon') sound.play('fly'); else if (e.type === 'step') sound.play('step', .5)
    }
  }
}
// Мячи: кто их задевает, звуки, голы.
const who = [0, 1, 2, 3].map(() => ({ me: true, x: 0, y: 0, z: 0, r: 1, h: 1.5, vx: 0, vz: 0, up: .2 }))
function play(dt) {
  if (driving) {
    Object.assign(who[0], { r: 0, h: -1 })
  } else Object.assign(who[0], { x: P.x, y: P.y, z: P.z, r: .34, h: 1.7, vx: motor.v.x, vz: motor.v.z, up: .12 })
  for (const i of [1, 2, 3]) {
    const o = (i - 2) * 1.25
    Object.assign(who[i], { x: car.x + Math.sin(car.yaw) * o, y: car.y, z: car.z + Math.cos(car.yaw) * o, r: 1, vx: car.vx, vz: car.vz })
  }
  match.step(dt, P, car, driving, day.hour); balls.step(dt, P, match.S.ball ? [...who, ...match.S.bodies] : who)
  for (const e of balls.events.splice(0)) {
    const d = Math.hypot(e.b.x - P.x, e.b.z - P.z), k = Math.max(0, 1 - d / 70) * Math.min(1, (e.power || 5) / 9)
    if (k <= 0 && e.type !== 'goal' && e.type !== 'basket') continue
    if (e.type === 'goal') match.scored(e.b, e.g)
    if (e.type === 'goal' && e.b.by !== 'me') { if (d < 90) sound.play('net') }
    else if (e.type === 'goal') {
      score.goals++
      store.set('uralsk.balls', score)
      sound.play('net')
      sound.play('found')
      ui.toast('Гол!', `Всего забито: ${score.goals}`)
    }
    else if (e.type === 'basket') {
      score.hoops++
      store.set('uralsk.balls', score)
      sound.play('net')
      sound.play('found')
      ui.toast('Попал в кольцо!', `Всего попаданий: ${score.hoops}`)
    }
    else if (e.type === 'splash') sound.play('splash'); else sound.play(e.type === 'post' ? 'post' : e.type === 'net' ? 'net' : e.type === 'touch' ? 'kick' : 'ball', k)
  }
  // Первый раз на поле подсказываем, где мяч.
  const f = !driving && motor.mode === 'ground' ? map.sport.fieldAt(P.x, P.z) : null
  if (f && f.type < 3 && !onField && !tasks.run) {
    onField = f
    ui.toast(match.S.ball?.f === f ? 'Здесь играют в футбол' : 'Мяч в центре поля',
      match.S.ball?.f === f ? touch ? 'Присоединяйся: кнопка действия у мяча — удар' : 'Присоединяйся: E у мяча — удар' : touch ? 'Подойди и нажми кнопку действия' : 'Подойди и нажми E, целься взглядом')
  }
}
const nightNow = () => shared.uNight.value
function tick(dt) {
  time += dt; shared.uTime.value = time
  if (settings.time === 'auto') day.tick(dt)
  const playing = state === 'play'
  if (playing) { control(dt); play(dt); tasks.step(dt, P, car, driving) }
  motor.wave = Math.max(0, (motor.wave || 0) - dt); motor.kick = Math.max(0, (motor.kick || 0) - dt)
  if (state === 'menu') {
    const a = time * .035, r = 210
    focus.set(MENU[0] + Math.sin(a) * r, 62, MENU[1] + Math.cos(a) * r)
    camera.position.copy(focus)
    camera.lookAt(MENU[0] - Math.sin(a + .5) * 60, 14, MENU[1] - Math.cos(a + .5) * 60)
    view.look.x = -Math.sin(a)
    view.look.z = -Math.cos(a)
  } else if (state !== 'map' && state !== 'pause') {
    const sp = motor.speed, m = motor.mode, fast = Math.max(0, Math.min(1, (sp - 12) / 70))
    Object.assign(target, driving ? { x: car.x, y: car.y, z: car.z, h: 1.5, dist: 6.4 + Math.min(2, sp * .04), heading: car.yaw,
      follow: Math.abs(car.speed) > 2 ? 2.6 : 0, level: -.13, fast: Math.max(0, (sp - 14) / 45), side: 0 }
      : { x: P.x, y: P.y, z: P.z, h: m === 'fly' ? 1.3 + fast * .7 : 1.5,
        dist: m === 'fly' ? 4.1 + fast * .3 : m === 'swing' || m === 'zip' || m === 'air' ? 5 + fast * 1.4 : 3.7 + Math.min(1.2, sp * .08), heading: motor.heading, follow: m === 'ground' && sp > 2 ? .7 : m === 'fly' && sp > 10 ? .5 : 0, level: undefined, fast, side: m === 'ground' ? .45 : 0 })
    target.vx = driving ? car.vx : motor.v.x; target.vy = driving ? 0 : motor.v.y; target.vz = driving ? car.vz : motor.v.z
    {
      const c = camera.position
      target.top = !driving && P.y < 1 && c.y < 2.6 && (traffic.push(c.x, c.z, .7, 0) || traffic.pushOne(car, { x: c.x, y: car.y, z: c.z })) ? 2.05 : 0
    }
    view.update(dt, target, playing ? input.dx : 0, playing ? input.dy : 0, .0023 * settings.mouse)
    // Камеру прижало к самому герою: на миг смотрим его глазами, а не сквозь голову.
    if (!driving) hero.root.visible = camera.position.distanceTo(tmp.set(P.x, P.y + 1.4, P.z)) > .7
  }
  const live = state === 'play' || state === 'menu', eye = state === 'menu' ? focus : P
  if (live) {
    const ctx = { P: state === 'menu' ? { x: MENU[0], y: 0, z: MENU[1] } : P, look: view.look, mine: car, driving, people: people.list, night: nightNow(),
      t: time, onHorn: h => sound.play('horn', .5) }
    people.update(dt, ctx.P, motor, car, driving, time, nightNow()); traffic.update(dt, ctx)
    const pace = driving ? Math.abs(car.speed) : motor.speed
    if (birds.step(dt, ctx.P, pace, car, people.list, nightNow()) && state === 'play') sound.play('wings')
    birds.draw(ctx.P)
  }
  if (!driving) hero.pose(motor, live ? dt : 0, time)
  crowd.begin()
  cars.begin(camera.position)
  camera.getWorldDirection(ahead)
  people.draw(eye, seen)
  people.draw(eye, seen, match)
  traffic.draw(eye, seen)
  M.compose(tmp.set(car.x, car.y, car.z), Qt.setFromEuler(Eu.set(car.pitch, car.yaw, car.roll)), One)
  cars.put(car.kind, M, CAR_COLOR[car.kind], { steer: car.steer, spin: car.spin, brake: driving && car.throttle < 0 ? 1 : 0, lights: driving ? 1 : 0 })
  cars.end()
  crowd.end()
  const feet = motor.mode === 'ground' && motor.speed > 1
  if (playing && feet && !driving) {
    stepT -= dt * (1.2 + motor.speed * .28)
    if (stepT <= 0) { stepT = .62; sound.play('step', Math.min(1.4, .5 + motor.speed * .08)) }
  }
  ballView.draw(balls.list, eye)
  hero.root.updateMatrixWorld(true)
  fx.strand(hero.hand(motor.hand, hand), motor.web && !driving ? motor.web : null, camera, dt, time)
  fx.update(live ? dt : 0)
  marks3d.group.visible = state !== 'menu'; marks3d.update(live ? dt : 0, tasks, camera.position, time, nightNow())
  if (playing) {
    for (const p of places) if (!p.open && Math.hypot(p.x - P.x, p.z - P.z) < 48 && P.y < 75) {
      p.open = true
      opened[p.name] = 1
      store.set('uralsk.places', opened)
      sound.play('found')
      ui.toast(p.name, `Открыто ${places.filter(q => q.open).length} из ${places.length}`)
    }
    edgeT -= dt; if ((driving ? car.edge : motor.edge) && edgeT <= 0) { edgeT = 12; ui.toast('Край карты', 'Дальше города в игре пока нет') }
    hints(dt)
    const run = tasks.run, ride = tasks.ride
    if (run) ui.job(run.c.name, run.i ? `${run.c.type === 'car' ? 'Ворота' : 'Кольцо'} ${run.i + 1} из ${run.c.rings.length}, ${clock(run.t)}` : 'Время пойдёт с первого кольца'); else if (ride) ui.job(`Пассажир: ${ride.to.name}`, `${clock(ride.t)}, три звезды до ${clock(ride.par)}`); else ui.job()
    ui.update(dt, { x: P.x, z: P.z, heading: driving ? car.yaw : motor.heading, look: view.yaw, speed: motor.speed, high: P.y, hour: day.hour,
      open: places.filter(p => p.open).length, car: driving ? null : car, goal: tasks.goal(), project, balls: balls.list })
  }
  sound.update(dt, { air: driving ? motor.speed * .5 : motor.speed, drive: driving ? { speed: car.speed, gas: car.throttle, slip: car.slip } : null,
    street: P.y < 40 ? 1 - P.y / 40 : 0, high: Math.min(1, P.y / 60), night: nightNow(), water: motor.mode === 'swim' })
  post.final.uniforms.speed.value = THREE.MathUtils.clamp((motor.speed - 30) / 75, 0, 1) * (playing ? 1 : 0)
  input.end()
}
const M = new THREE.Matrix4(),
  Qt = new THREE.Quaternion(),
  Eu = new THREE.Euler(0, 0, 0, 'YXZ'),
  One = new THREE.Vector3(1, 1, 1),
  pr = { x: 0, y: 0, z: 0, d: 0 }
// Рисуем только то, что перед камерой; рядом — всегда, чтобы не пропадали тени.
const ahead = new THREE.Vector3()
function seen(x, y, z) {
  const c = camera.position, dx = x - c.x, dy = y - c.y, dz = z - c.z, d = Math.hypot(dx, dy, dz)
  return d < 14 || dx * ahead.x + dy * ahead.y + dz * ahead.z > d * wide
}
let wide = .4
function project(x, y, z) {
  tmp.set(x, y, z)
  pr.d = tmp.distanceTo(camera.position)
  tmp.project(camera)
  pr.x = (tmp.x + 1) / 2 * innerWidth
  pr.y = (1 - tmp.y) / 2 * innerHeight
  pr.z = tmp.z
  return pr
}
// Подсказки меняются вместе с тем, чем занят игрок.
let shownTips = ''
function hints(dt) {
  tipT = Math.max(0, tipT - dt); const m = motor.mode, k = tipT <= 0 ? '' : driving ? 'car' : m === 'fly' ? 'fly' : m === 'swing' ? 'swing' : 'walk'
  if (k === shownTips) return; shownTips = k
  ui.tips({ '': [], car: [['W S', 'газ и тормоз'], ['Пробел', 'ручник'], ['E', 'выйти'], ['F', 'взлететь']],
    fly: [['W', 'вперёд, куда смотришь'], ['Shift', 'ускорение'], ['Пробел', 'вверх'], ['C', 'вниз'],
      ['F', 'перестать лететь']], swing: [['Пробел', 'рывок вверх'], ['W', 'раскачаться']], walk: [['F', 'полёт'],
        ['Клик', 'паутина, держи и отпускай'], ['Shift', 'бег'], ['T', 'позвать машину'], ['P', 'найти адрес'], ['M', 'карта'], ['H', 'показать подсказки']] }[k])
}

function draw() {
  renderer.info.reset(); focus.set(0, 0, 0)
  const high = Math.max(0, camera.position.y), size = high < 40 ? 95 : high < 120 ? 190 : 330
  day.follow(tmp.copy(camera.position).add(focus.set(view.look.x, 0, view.look.z).multiplyScalar(size * .55)), size)
  trees.update(camera.position)
  yards.update(camera.position)
  courts.update(camera.position)
  statues.update(camera.position)
  grass.update(camera.position)
  city.update(camera.position)
  if (time - litT > 3 || time < litT) { litT = time; lightNear(camera.position.x, camera.position.z) }
  post.render(scene, camera, day.exposure)
}
let last = performance.now(), manual = false
function frame(now) {
  requestAnimationFrame(frame)
  if (manual) return
  const ms = now - last
  last = now
  if (state === 'pause' && !input.dx) { if (now % 200 > 20) return }
  watch(ms)
  tick(Math.min(.05, ms / 1000))
  draw()
}

home(); day.set(settings.time === 'auto' ? 9 : +settings.time); quality(settings.quality); go('menu'); tipT = 25
tick(.016); draw(); ui.ready(); requestAnimationFrame(t => { last = t; frame(t) })
addEventListener('keydown', e => {
  if (state === 'map' && (e.code === 'Escape' || e.code === 'KeyM' && e.target.tagName !== 'INPUT')) { input.hit.clear(); go('play'); if (!touch) input.lock() }
})
// Телефон может забрать видеокарту у свёрнутой вкладки: ставим паузу, а если не вернул — предлагаем обновить.
let lostT = 0
canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault()
  if (state === 'play') go('pause')
  lostT = setTimeout(() => location.reload(), 6000)
})
canvas.addEventListener('webglcontextrestored', () => { clearTimeout(lostT); setTimeout(() => { resize(); tick(.016); draw() }, 60) })
addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') go('pause') })

// Для проверок: шагать вручную и смотреть с любой точки.
window.__game = { photo, balls, match, parking, tasks, startCourse, THREE, map, marks, statues, streets, lots, grid, city, court, scene, camera, day,
  renderer, shared, post, hero, motor, car, people, traffic, birds, places, input, view, ui, go, home, tick, draw, level, Q, get state() {
  return state
}, get driving() {
  return driving
}, get avg() {
  return avg
}, manual(v) {
  manual = v
}, run(sec, dt = 1 / 60) {
  for (let t = 0; t < sec; t += dt) tick(dt)
  draw()
}, look(x, y, z, a, b, c, hour) {
  camera.position.set(x, y, z)
  camera.lookAt(a, b, c)
  view.look.x = a - x
  view.look.z = c - z
  if (hour !== undefined) day.set(hour)
  draw()
  return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles }
} }
