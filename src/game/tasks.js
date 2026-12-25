// Задания: гонки через кольца (полёт, паутина, машина) и пассажиры. Без Three.js, рисует markers.js.
import { createRouter, along } from './route.js'

export const TYPE = { fly: 'Полёт', web: 'Паутина', car: 'Машина' }
// way — опорные точки [x, z, высота над крышами или над землёй], street — вести по улицам.
const COURSES = [
  { id: 'avenue', type: 'fly', name: 'Над проспектом', street: true, way: [[-440, 260], [-120, 1080], [145, 2790]], gap: 125, y: i => 24 + 11 * Math.sin(i * 1.15), r: 8 },
  { id: 'domes', type: 'fly', name: 'Купола Уральска', way: [[-545, -520], [-361, -640], [106, 300], [-66, 1030], [-440, 1620], [158, 2480]],
    gap: 165, y: i => 34 + 13 * Math.sin(i * .8 + 1), r: 9 },
  { id: 'river', type: 'fly', name: 'Низко над Уралом', way: [[372, 2960], [400, 2740], [452, 2500], [530, 2250], [600, 2000], [700, 1750],
    [800, 1500], [905, 1250], [1100, 1010]], gap: 115, y: i => 5 + 3 * Math.sin(i * 1.7), r: 8 },
  { id: 'web', type: 'web', name: 'На паутине по центру', street: true, way: [[-446, 219], [-200, 850]], gap: 62, y: i => 13 + 4 * Math.sin(i * 1.3), r: 8 },
  { id: 'ring', type: 'car', name: 'Круг по центру', street: true, way: [[-396, 372], [-120, 1080], [104, 330], [-290, 190], [-396, 372]], gap: 150, y: () => 0, r: 7 },
  { id: 'cross', type: 'car', name: 'От вокзала до Куреней', street: true, way: [[-486, -2440], [158, 2490]], gap: 190, y: () => 0, r: 7 }
]
const PAR = { fly: [62, 46, 30], web: [22, 16, 11], car: [24, 18, 12] } // средняя скорость на золото, серебро и бронзу, м/с
export const MEDALS = ['Золото', 'Серебро', 'Бронза']
export const clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0').replace('.', ',')}`

const LINES = {
  ask: ['Сәлем! До «%» подбросишь?', 'Опаздываю! Мне бы до «%».', 'Салам! «%» — по пути?', '«%» апарып тастайсың ба?'],
  crash: ['Ой! Осторожней!', 'Ойбай, абайла!', 'Мы так не доедем!', 'Я же без шлема!'],
  fast: ['Вот это скорость!', 'Мықты айдайсың!', 'Как на ракете!'], chat: ['Летом у нас хорошо.', 'Музыку бы ещё.', 'Осы көше маған ұнайды.', 'Почти приехали?'],
  bye: ['Рахмет! Сау бол!', 'Спасибо, выручил!', 'Рахмет, бауырым!', 'Быстро ты! Спасибо!'], left: ['Ладно, пешком дойду.', 'Эй, а я?!']
}
const pick = a => a[Math.random() * a.length | 0]

function spline(p, step) {
  const at = i => p[Math.max(0, Math.min(p.length - 1, i))], out = []
  for (let i = 0; i + 1 < p.length; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], n = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step)
    for (let k = 0; k < n; k++) {
      const t = k / n
      for (const q of [0, 1]) out.push(.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t))
    }
  }
  out.push(...p[p.length - 1].slice(0, 2)); return out
}

export function layCourses(map, router = createRouter(map)) {
  const roof = (x, z, r) => {
    let h = 0
    for (const b of map.query(x - r, z - r, x + r, z + r)) if (b.kind >= 0 && b.box[0] < x + r && b.box[2] > x - r && b.box[1] < z + r && b.box[3] > z - r) h = Math.max(h, (b.base || 0) + b.h)
    return h
  }
  const done = []
  return COURSES.map(c => {
    let line = []
    if (c.street) for (let i = 1; i < c.way.length; i++) {
      const r = router.route(...c.way[i - 1], ...c.way[i], 200)
      if (!r) return null
      line.push(...(i > 1 ? r.p.slice(2) : r.p))
    }
    else line = spline(c.way, 12)
    let length = 0; for (let i = 2; i < line.length; i += 2) length += Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1])
    const n = Math.max(3, Math.round(length / c.gap)), rings = []
    for (let i = 0; i <= n; i++) {
      const q = along(line, Math.min(length - .5, 8 + (length - 8) * i / n)), base = c.id === 'river' ? map.WATER + 7 : 0
      let y = base + c.y(i)
      // Кольцо не должно задевать дома: над домами поднимается выше крыш.
      if (c.type !== 'car') { const h = roof(q.x, q.z, c.street ? c.r - 1.5 : c.r + 2); if (h > y - c.r - 1.5) y = h + c.r + 2.5 }
      const back = along(line, Math.max(0, 8 + (length - 8) * i / n - 14)),
        front = along(line, Math.min(length, 8 + (length - 8) * i / n + 14)),
        dx = front.x - back.x,
        dz = front.z - back.z,
        l = Math.hypot(dx, dz) || 1
      rings.push({ x: q.x, y, z: q.z, r: c.r, dx: dx / l, dz: dz / l })
    }
    // Место старта: на улице у первого кольца, чтобы до него можно было дойти.
    const f = rings[0],
      away = c.type === 'fly' ? 40 : 16,
      road = map.nearestRoad(f.x - f.dx * away, f.z - f.dz * away, 400, r => r.c <= 3 && !r.bridge)
    let sx = road ? road.x : f.x, sz = road ? road.z : f.z
    // Пеший старт — на обочине, причём там, где свободно и нет другого старта.
    if (road && c.type !== 'car') for (const [o, a] of [[1, 0], [-1, 0], [1, 9], [-1, 9], [1, -9], [-1, -9]]) {
      const k = (road.road.w / 2 + 2.6) * o, x = road.x - road.dz * k + road.dx * a, z = road.z + road.dx * k + road.dz * a
      if (!map.collide(x, z, .2, 2, 1.2, .1) && !map.isWater(x, z) && !done.some(d => Math.hypot(d.x - x, d.z - z) < 12)) { sx = x; sz = z; break }
    }
    done.push({ x: sx, z: sz })
    return { id: c.id, type: c.type, name: c.name, rings, line, length, start: { x: sx, z: sz, yaw: Math.atan2(f.x - sx, f.z - sz) }, par: PAR[c.type].map(v => length / v) }
  }).filter(Boolean)
}

// host: { say(h, text, secs), event(type, data), people, mark(x,z) }
export function createTasks(map, places, stops, people, save, host) {
  const router = createRouter(map), courses = layCourses(map, router), prev = { x: 0, y: 0, z: 0 }, voice = { x: 0, y: 0, z: 0, live: true }
  let run = null, ride = null, fares = [], wait = 1, route = null, mark = null, reroute = 0, chat = 0
  save.best ||= {}; save.rides ||= 0; save.stars ||= 0
  const names = [...places.map(p => ({ name: p.name, x: p.x, z: p.z })), ...stops.filter(s => s.name).map(s => ({ name: `остановка ${s.name}`, x: s.x, z: s.z }))]
  // Где известных мест мало (у «Орала», в Самале), пассажиры едут просто на улицы с настоящими названиями.
  const streets = [...new Map(map.roads.filter(r => r.c < 3 && r.name && r.length > 80 && !r.bridge).map(r => { const i = (r.p.length >> 2) * 2; return [r.name, { name: r.name, x: r.p[i], z: r.p[i + 1] }] })).values()]
  const medal = (c, t) => { const i = c.par.findIndex(p => t <= p); return i < 0 ? '' : MEDALS[i] }

  function begin(c) { cancel(true); run = { c, i: 0, t: 0, fine: 0 }; host.event('begin', c); return c }
  function cancel(quiet) {
    if (ride) { people.drop(ride.h, ride.x, ride.z, 0); if (!quiet) host.say(ride.h, pick(LINES.left), 3) ; ride = null }
    if ((run || route) && !quiet) host.event('cancel'); run = null; route = mark ? route : null; if (!mark) route = null
  }
  function pass(ring, P) { // расстояние от кольца до отрезка пути за кадр
    const dx = P.x - prev.x,
      dy = P.y + 1 - prev.y,
      dz = P.z - prev.z,
      l2 = dx * dx + dy * dy + dz * dz || 1,
      t = Math.max(0, Math.min(1, ((ring.x - prev.x) * dx + (ring.y - prev.y) * dy + (ring.z - prev.z) * dz) / l2))
    return Math.hypot(prev.x + dx * t - ring.x, prev.y + dy * t - ring.y, prev.z + dz * t - ring.z) < ring.r + (run.c.type === 'car' ? 1.5 : .6)
  }
  function guide(P, dt) { // дорога к цели на карте
    const goal = ride ? ride.to : mark; if (!goal) { route = null; return }
    if ((reroute -= dt) > 0) return; reroute = 1.2; const r = router.route(P.x, P.z, goal.x, goal.z, 260); route = r ? r.p : null
  }
  function step(dt, P, car, driving) {
    if (run) {
      const c = run.c, R = c.rings
      if (run.i > 0) run.t += dt
      const hop = pass(R[run.i], P) ? 1 : run.i > 0 && run.i + 1 < R.length && pass(R[run.i + 1], P) ? 2 : 0
      if (hop) {
        if (hop === 2) { run.t += 3; run.fine++; host.event('skip') }
        run.i += hop
        if (run.i >= R.length) {
          const t = run.t, old = save.best[c.id], best = !old || t < old; if (best) save.best[c.id] = Math.round(t * 10) / 10
          run = null; host.event('finish', { c, t, best, old, medal: medal(c, t) })
        } else host.event('ring', run.i / R.length)
      }
      if (run && c.type === 'car' && !driving && Math.hypot(P.x - car.x, P.z - car.z) > 45) cancel()
    }
    // Пассажиры машут с тротуара, когда игрок за рулём и свободен.
    fares = fares.filter(h => h.fare && h.live)
    if (driving && !ride && !run) {
      if ((wait -= dt) <= 0 && fares.length < 2) { wait = 3; const h = people.hail(P.x, P.z, 45, 190); if (h) fares.push(h) }
    }
    else if (fares.length && (ride || run || !driving && Math.hypot(P.x - car.x, P.z - car.z) > 90)) { fares.forEach(people.dismiss); fares = [] }
    if (ride) {
      ride.t += dt; voice.x = ride.x = car.x; voice.y = car.y - .2; voice.z = ride.z = car.z
      if ((chat -= dt) <= 0) { chat = 11 + Math.random() * 9; host.say(voice, pick(Math.abs(car.speed) > 24 ? LINES.fast : LINES.chat), 2.6) }
      const d = Math.hypot(ride.to.x - car.x, ride.to.z - car.z)
      if (d < 11 && Math.abs(car.speed) < 2.5) {
        const pace = ride.t / ride.par, stars = Math.max(1, (pace < 1 ? 3 : pace < 1.6 ? 2 : 1) - (ride.hits > 2 ? 1 : 0)), h = ride.h, to = ride.to
        save.rides++
        save.stars += stars
        people.drop(h, car.x + Math.cos(car.yaw) * -1.9, car.z - Math.sin(car.yaw) * -1.9, car.yaw - Math.PI / 2)
        host.say(h, pick(LINES.bye), 3.4)
        ride = null
        route = null
        wait = 5
        host.event('paid', { stars, to, n: save.rides })
      } else if (!driving && Math.hypot(P.x - car.x, P.z - car.z) > 45) cancel()
    }
    if (mark && Math.hypot(P.x - mark.x, P.z - mark.z) < 26) { mark = null; host.event('arrived') }
    guide(P, dt); prev.x = P.x; prev.y = P.y + 1; prev.z = P.z
  }
  const T = {
    courses, step, begin, cancel, medal, save, voice,
    get run() { return run }, get ride() { return ride }, get fares() { return fares }, get route() { return route }, get mark() { return mark },
    setMark(x, z) { mark = mark && Math.hypot(mark.x - x, mark.z - z) < 60 ? null : { x, z }; reroute = 0; return mark },
    near: (P, r = 3.2) => run || ride ? null : courses.find(c => Math.hypot(c.start.x - P.x, c.start.z - P.z) < r && P.y < 4),
    fareNear: car => ride || run || Math.abs(car.speed) > 3 ? null : fares.find(h => Math.hypot(h.x - car.x, h.z - car.z) < 7.5),
    pickup(h, car) {
      const away = n => { const d = Math.hypot(n.x - car.x, n.z - car.z); return d > 450 && d < 1700 }, far = names.filter(away)
      if (far.length < 5) far.push(...streets.filter(away))
      if (!far.length) return
      for (let k = 0; k < 8; k++) {
        const n = pick(far),
          road = map.nearestRoad(n.x, n.z, 90, r => r.c <= 3 && !r.bridge),
          r = road && router.route(car.x, car.z, road.x, road.z, 200)
        if (!r) continue
        people.board(h); fares = fares.filter(o => o !== h); fares.forEach(people.dismiss); fares = []
        ride = { h, to: { name: n.name, x: road.x, z: road.z }, t: 0, hits: 0, par: r.length / 11.5 + 12, x: car.x, z: car.z }
        mark = null
        route = r.p
        reroute = 1
        chat = 12
        Object.assign(voice, { x: car.x, y: car.y - .2, z: car.z })
        host.say(voice, pick(LINES.ask).replace('%', n.name.replace('остановка ', '')), 4)
        return ride
      }
    },
    hit(p) { if (ride && p > 6) { ride.hits++; if (chat < 30) { chat = 6; host.say(voice, pick(LINES.crash), 2.2) } } },
    // Куда сейчас ехать или лететь.
    goal() { return run ? run.c.rings[run.i] : ride ? ride.to : mark }
  }
  return T
}
