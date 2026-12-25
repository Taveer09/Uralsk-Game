// Прохожие: ходят по тротуарам настоящих улиц, здороваются, удивляются полётам, отскакивают от машины.
// Тела и анимации рисует crowd.js, здесь только поведение.
import * as THREE from 'three'
import { randomLook } from './crowd.js'
import { hangouts } from '../world/fields.js'

export const LINES = {
  hello: ['Сәлем! Қалайсың?', 'Салам!', 'О, привет!', 'Сәлеметсіз бе!', 'Здорово! Как дела?', 'Ассалаумағалейкум!', 'Привет! Мы знакомы?', 'Сәлем, бауырым!'],
  chat: ['Слышал, с телебашни весь город видно.', 'Пройдись по Назарбаева, там красиво.', 'Жайыққа барып көр, сол жақ өте әдемі!',
    'Я на автобус опаздываю, давай потом!', 'Говорят, кто-то летает над вокзалом. Это ты?', 'В City Center опять очередь…', 'Маған да ұшуды үйретші!', 'Жара сегодня, пойдём на Урал?', 'Дом Пугачёва видел? Это на юге города.', 'Орал — ең әдемі қала!', 'Только в реку не упади.', 'Ты как по стенам-то лазаешь?', 'Золотую церковь сверху видел?', 'Бүгін күн ыстық, ә?', 'Машина твоя? Прокатишь?'],
  night: ['Поздно уже, домой пора.', 'Түнде қала әдемі, иә?', 'Звёзды сегодня яркие.', 'Қайырлы түн!', 'Ночью тут тихо.'],
  morning: ['Қайырлы таң!', 'Доброе утро!', 'Рано ты сегодня.'],
  wow: ['Ого! Летит!', 'Мынаны қара!', 'Снимай, снимай!', 'Вот это да!', 'Ойбай!', 'Ничего себе!', 'Керемет!', 'Мам, смотри!'],
  dodge: ['Эй, осторожней!', 'Абайла!', 'Куда едешь?!', 'Ойбай, көлік!', 'Смотри, куда едешь!'],
  slam: ['Землетрясение?!', 'Вау, вот это приземление!', 'Асфальт пожалей!', 'Не болды?!']
}
const pickR = a => a[Math.random() * a.length | 0]
const N = 120

export function createPeople(map, crowd, say) {
  const M = new THREE.Matrix4(),
    Q = new THREE.Quaternion(),
    T = new THREE.Vector3(),
    S = new THREE.Vector3(),
    UP = new THREE.Vector3(0, 1, 0),
    q = {},
    out = {}
  const list = Array.from({ length: N }, (_, i) => ({ i, live: false, x: 0, y: 0, z: 0, yaw: 0, road: null, s: 0, dir: 1, side: 1, pace: 1.3, ox: 0,
    oz: 0, vx: 0, vz: 0, mode: 'walk', base: 'walk', t: 0, wave: 0, moved: 0, phase: Math.random(), still: Math.random(), look: randomLook(), cool: 0, met: 0, hop: 0, clip: 'Walk_Loop', prev: null, mix: 0 }))

  const offset = r => r.c >= 4 ? 0 : r.c === 2 ? r.w / 2 + .5 : r.w / 2 + 1.7
  // С какой стороны улицы можно идти: у раздельных направлений внутренняя сторона — это соседняя проезжая часть.
  // Проверяем кусками по 9 м; у самых концов улицы — перекрёсток, там дорогу переходят.
  const known = new Map(), PATH = [1], STEP = 9
  function walkable(r) {
    let w = known.get(r); if (w) return w
    const p = {}, o = offset(r), n = Math.max(1, Math.ceil(r.length / STEP)); w = { sides: [] }
    for (const side of [-1, 1]) {
      const bad = w[side] = new Uint8Array(n); let sum = 0
      for (let i = 0; i < n; i++) {
        const s = (i + .5) * STEP
        map.pointOn(r, s, p)
        const m = map.nearestRoad(p.x - p.dz * o * side, p.z + p.dx * o * side, 13, a => a !== r && a.c <= 3 && !a.bridge)
        if (m && m.d < m.road.w / 2 - .2) { sum++; if (s > 15 && s < r.length - 15) bad[i] = 1 }
      }
      if (sum < n * .6) w.sides.push(side)
    }
    known.set(r, w); return w
  }
  const sides = r => r.c >= 4 ? PATH : walkable(r).sides
  const onLane = (r, side, s) => r.c < 4 && walkable(r)[side][Math.max(0, Math.min(Math.ceil(r.length / STEP) - 1, Math.floor(s / STEP)))] === 1
  const ok = r => (r.c <= 2 || r.c === 4) && r.length > 18 && !r.bridge && sides(r).length > 0
  // Ближняя к человеку сторона улицы.
  function nearSide(h) {
    let best = Infinity, side = 1
    for (const s of sides(h.road)) { h.side = s; spot(h); const d = Math.hypot(out.x - h.x, out.z - h.z); if (d < best) { best = d; side = s } }
    h.side = side
  }
  function spot(h) {
    map.pointOn(h.road, h.s, q)
    const o = offset(h.road) * h.side
    out.x = q.x - q.dz * o; out.z = q.z + q.dx * o; out.dx = q.dx * h.dir; out.dz = q.dz * h.dir
  }
  const blocked = (x, z) => map.isWater(x, z) || map.query(x, z, x, z).some(b => b.base < 1 && map.inRing(b.ring, x, z))
  // Не больше трёх человек рядом, чтобы на тихой улице не выстраивалась очередь.
  const crowded = (h, x, z) => {
    let n = 0
    for (const o of list) if (o !== h && o.live && Math.abs(o.x - x) < 11 && Math.abs(o.z - z) < 11 && ++n > 2) return true
    return false
  }
  // На окраине и в степи людей мало: столько, сколько домов вокруг.
  const lively = new Map(), ROUND = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]
  function busy(x, z) {
    const i = Math.round(x / 50), j = Math.round(z / 50), k = i * 4096 + j; let v = lively.get(k)
    if (v === undefined) {
      let n = 0
      for (const b of map.query(i * 50 - 130, j * 50 - 130, i * 50 + 130, j * 50 + 130)) if (b.kind >= 0) n += b.floors > 2 ? 3 : 1
      lively.set(k, v = Math.max(.06, Math.min(1, n / 22)))
    }
    return v
  }
  function spawn(h, cx, cz, r0, r1) {
    for (let k = 0; k < 14; k++) {
      const a = Math.random() * 6.283, d = r0 + Math.random() * (r1 - r0), n = map.nearestRoad(cx + Math.cos(a) * d, cz + Math.sin(a) * d, 46, ok)
      if (!n || Math.random() > busy(n.x, n.z)) continue
      Object.assign(h, { at: null, road: n.road, s: n.s, dir: Math.random() < .5 ? -1 : 1, side: pickR(sides(n.road)),
        pace: 1.05 + Math.random() * .7, mode: 'walk', base: 'walk', ox: 0, oz: 0, vx: 0, vz: 0, wave: 0, t: 0, met: 0, hop: 0, cool: Math.random() * 4, stride: Math.random() < .5 ? 'Walk_Loop' : 'Walk_Formal_Loop', idle: 'Stand' })
      if (onLane(h.road, h.side, h.s)) continue
      spot(h)
      if (blocked(out.x, out.z) || Math.hypot(out.x - cx, out.z - cz) < r0 * .7 || crowded(h, out.x, out.z)) continue
      h.x = out.x; h.z = out.z; h.y = 0; h.yaw = Math.atan2(out.dx, out.dz); h.live = true
      h.look = randomLook()
      if (h.look.kind === 'hoodie' || h.look.kind === 'dress') h.stride = 'Walk_Formal_Loop'
      return true
    }
    h.live = false
    return false
  }
  // У рамп и турников днём всегда кто-то есть: места заняты, пока герой рядом.
  const hang = map.sport.fields.filter(f => f.type > 5).flatMap(f => hangouts(f).map(([u, v, tu, tv, idle]) => {
    const [x, z] = map.sport.spot(f, u, v), [tx, tz] = map.sport.spot(f, tu, tv)
    return { x, z, yaw: Math.atan2(tx - x, tz - z), idle }
  })).filter(p => !blocked(p.x, p.z))
  function visit(h, P, near) {
    const p = hang.find(p => { const d = Math.hypot(p.x - P.x, p.z - P.z); return d > near && d < 150 && !list.some(o => o.live && o.at === p) }),
      n = p && map.nearestRoad(p.x, p.z, 120, ok)
    if (!n) return false
    Object.assign(h, { road: n.road, s: n.s, dir: 1, side: 1, pace: 1.2, mode: 'stand', base: 'stand', idle: p.idle, vx: 0, vz: 0, wave: 0, t: 0,
      met: 0, hop: 0, cool: Math.random() * 4, stride: 'Walk_Loop', at: p, x: p.x, z: p.z, y: 0, yaw: p.yaw, live: true, look: randomLook(Math.random() < .5 ? 'shorts' : undefined) })
    nearSide(h); spot(h); h.ox = p.x - out.x; h.oz = p.z - out.z; return true
  }
  // Стоящие: с телефоном, со скрещёнными руками или двое болтают.
  function settle(h) {
    // Не вплотную к другим: иначе третий стоит посреди чужого разговора.
    if (Math.random() > .3 || list.some(o => o !== h && o.live && Math.abs(o.x - h.x) < 3.2 && Math.abs(o.z - h.z) < 3.2)) return
    h.mode = h.base = 'stand'; h.idle = pickR(['Phone', 'Fold', 'Stand', 'Phone']); h.yaw += Math.random() * 6.28
    if (Math.random() < .6) {
      const m = list.find(o => !o.live && !o.ride && o !== h); if (!m) return
      const a = h.yaw, x = h.x + Math.sin(a) * 1.05, z = h.z + Math.cos(a) * 1.05
      if (blocked(x, z)) return
      Object.assign(m, { ...h, i: m.i, look: randomLook(), x, z, ox: h.ox + Math.sin(a) * 1.05, oz: h.oz + Math.cos(a) * 1.05, yaw: a + Math.PI,
        still: Math.random(), idle: 'TalkL', fare: false })
      h.idle = 'TalkR'
    }
  }
  // На перекрёстке — случайная соседняя улица, иначе назад.
  function next(h) {
    const opts = map.joins(h.road, h.dir > 0 ? 1 : 0).filter(j => j.road !== h.road && ok(j.road))
    if (opts.length && Math.random() < .8) { const j = pickR(opts); h.road = j.road; h.dir = j.dir; h.s = j.s; nearSide(h) }
    else { h.dir *= -1; h.s = Math.max(.1, Math.min(h.road.length - .1, h.s)) }
  }
  const turnTo = (h, w, k) => { h.yaw += Math.atan2(Math.sin(w - h.yaw), Math.cos(w - h.yaw)) * Math.min(1, k) }

  let quiet = 0, first = true
  function update(dt, P, hero, car, driving, t, night = 0) {
    quiet -= dt
    let town = 0; for (const [i, j] of ROUND) town += busy(P.x + i * 90, P.z + j * 90) / ROUND.length
    const count = Math.round(N * (night > .5 ? .38 : 1) * (.12 + .88 * town))
    const showy = P.y < 60 && ['fly', 'swing', 'zip', 'climb'].includes(hero.mode)
    for (const h of list) {
      const d = Math.hypot(h.x - P.x, h.z - P.z)
      if (h.live && (d > (h.fare ? 330 : 175) || (h.i >= count && !h.fare && d > 90))) h.live = h.fare = false
      if (!h.live && !h.ride && h.i < count && Math.random() < (first ? 1 : .08) && !(night < .5 && visit(h, P, first ? 4 : 45)) && spawn(h, P.x + hero.v.x * .8, P.z + hero.v.z * .8, first ? 6 : 55, 150)) settle(h)
      if (!h.live) continue
      h.cool = h.fare ? 9 : h.cool - dt; h.t -= dt; h.wave = Math.max(0, h.wave - dt)
      if (h.mode === 'talk' || h.mode === 'stare') {
        turnTo(h, Math.atan2(P.x - h.x, P.z - h.z), dt * 6)
        if (h.t <= 0 || (h.mode === 'talk' && d > 9)) { h.mode = h.base; if (h.base === 'stand') h.idle = 'Stand' }
      } else if (showy && d < 42 && h.cool <= 0) {
        h.cool = 9 + Math.random() * 8
        if (Math.random() < .6) {
          h.mode = 'stare'; h.t = 2 + Math.random() * 2.2
          if (Math.random() < .4) h.wave = h.t
          if (quiet <= 0) { say(h, pickR(LINES.wow)); quiet = 1.6 }
        }
      }
      // Машина едет на человека — он отпрыгивает в сторону. Сбить никого нельзя.
      const cs = Math.hypot(car.vx, car.vz), dx = h.x - car.x, dz = h.z - car.z, cd = Math.hypot(dx, dz)
      if (driving && cs > 2 && cd < 5 + cs * .55) {
        const ux = car.vx / cs, uz = car.vz / cs, ahead = dx * ux + dz * uz, lat = dx * -uz + dz * ux
        if (ahead > -2.6 && Math.abs(lat) < 2.4) {
          const s = Math.sign(lat) || 1, f = 9 + cs * .35
          h.vx = -uz * s * f; h.vz = ux * s * f
          if (!h.hop) { h.hop = 1; if (h.cool < 6) { say(h, pickR(LINES.dodge)); h.cool = 9 } }
        }
      }
      // Собеседник держит обычное расстояние.
      if (d < 1.35 && P.y < 1 && !driving) {
        const l = d || 1, k = Math.min(1.35 - d, dt * 1.6)
        h.ox += (h.x - P.x) / l * k
        h.oz += (h.z - P.z) / l * k
      }
      if (cd < 1.9) { const l = cd || 1; h.ox += dx / l * (1.9 - cd); h.oz += dz / l * (1.9 - cd) }
      h.ox += h.vx * dt; h.oz += h.vz * dt
      const drag = Math.exp(-5 * dt); h.vx *= drag; h.vz *= drag
      h.hop = Math.max(0, h.hop - dt * 2.4)
      if (h.mode === 'walk' && !h.hop && h.base === 'walk') {
        const b = Math.exp(-.9 * dt); h.ox *= b; h.oz *= b
        h.s += h.dir * h.pace * dt
        if (h.s <= 0 || h.s >= h.road.length) next(h)
        else if (onLane(h.road, h.side, h.s + h.dir * 3) && !onLane(h.road, h.side, h.s - h.dir * 6)) h.dir *= -1 // тротуар кончился
      }
      spot(h)
      let tx = out.x + h.ox, tz = out.z + h.oz
      // Плавный переход на новую улицу вместо прыжка.
      const gap = Math.hypot(tx - h.x, tz - h.z), lim = (h.hop ? 14 : h.pace * 1.7) * dt
      if (gap > lim) { tx = h.x + (tx - h.x) / gap * lim; tz = h.z + (tz - h.z) / gap * lim }
      const c = map.collide(tx, tz, .2, 1.6, .3, .1)
      if (c) { tx = c.x; tz = c.z }
      // Ствол или столб на пути: обходим с той стороны, куда ближе.
      const p = d < 90 && map.postAt(tx, tz, .24)
      if (p) {
        const w = Math.sign((out.x + h.ox - p.x) * -p.nz + (out.z + h.oz - p.z) * p.nx) || 1, k = Math.min(lim, .12)
        tx = p.x - p.nz * w * k
        tz = p.z + p.nx * w * k
      }
      const mx = tx - h.x, mz = tz - h.z, moved = Math.hypot(mx, mz) / Math.max(dt, .001)
      if (h.mode === 'walk' && moved > .3 && !h.hop) turnTo(h, Math.atan2(mx, mz), dt * 6)
      h.x = tx; h.z = tz
      h.moved += (moved - h.moved) * Math.min(1, dt * 8)
      const c2 = h.moved > 3 ? 'Jog_Fwd_Loop' : h.moved > .35 ? h.stride : h.mode === 'talk' ? h.wave > .1 ? 'Wave' : 'TalkR' : h.mode === 'stare' ? h.wave > .1 ? 'Wave' : 'Point' : h.base === 'stand' ? h.idle : 'Stand'
      if (c2 !== h.clip) { h.prev = h.clip; h.clip = c2; h.mix = 1 }
      h.mix = Math.max(0, h.mix - dt * 4); h.phase += dt * h.moved / (h.moved > 3 ? 3.4 : 1.75); h.still += dt * .37
      h.y = Math.sin(Math.min(1, h.hop) * Math.PI) * .7
    }
    first = false
  }
  const clock = (h, c) => /Walk|Jog/.test(c) ? h.phase : h.still
  function draw(P, seen, game) {
    const at = game ? game.time : clock
    for (const h of game ? game.S.list : list) {
      if (!h.live || !seen(h.x, h.y + 1, h.z)) continue
      const s = h.look.tall, d = Math.hypot(h.x - P.x, h.z - P.z, P.y * .6)
      M.compose(T.set(h.x, h.y, h.z), Q.setFromAxisAngle(UP, h.yaw), S.set(s, s, s))
      crowd.put(h.look, M, d > 24, h.clip, at(h, h.clip), h.prev, h.prev ? at(h, h.prev) : 0, h.prev ? h.mix : 0)
    }
  }
  return {
    list, update, draw,
    nearest(P, r = 3.2) {
      let b = null, bd = r
      for (const h of list) if (h.live) { const d = Math.hypot(h.x - P.x, h.z - P.z, P.y); if (d < bd) { bd = d; b = h } }
      return b
    },
    greet(h, hour = 12) {
      h.mode = 'talk'
      h.t = 4.2
      h.wave = h.met ? 0 : 1.6
      h.cool = 8
      say(h, pickR(!h.met ? hour > 5 && hour < 10 && Math.random() < .6 ? LINES.morning : LINES.hello : (hour > 22 || hour < 5) && Math.random() < .5 ? LINES.night : LINES.chat), 3.6)
      h.met++
    },
    // Тяжёлое приземление рядом: люди отскакивают, никто не пострадал.
    slam(P) {
      let said = false
      for (const h of list) {
        const d = Math.hypot(h.x - P.x, h.z - P.z)
        if (!h.live || d > 16) continue
        const l = d || 1, k = (16 - d) * .55
        Object.assign(h, { vx: (h.x - P.x) / l * k, vz: (h.z - P.z) / l * k, hop: 1, mode: 'stare', t: 2.6, cool: 9 })
        if (!said) { said = true; say(h, pickR(LINES.slam)) }
      }
    },
    // Пассажир: ждёт у края дороги и машет, садится в машину, потом выходит.
    hail(cx, cz, r0, r1) {
      const h = list.find(o => !o.live && !o.ride) || list.filter(o => o.live && !o.fare && Math.hypot(o.x - cx, o.z - cz) > 70).pop()
      if (!h) return null
      for (let k = 0; k < 5; k++) {
        if (!spawn(h, cx, cz, r0, r1)) return null
        if (h.road.c <= 2 && !map.collide(h.x, h.z, .2, 1.6, .8, .1)) {
          h.fare = true
          h.mode = h.base = 'stand'
          h.idle = 'Wave'
          h.cool = 9
          h.yaw = Math.atan2(-(out.x - q.x), -(out.z - q.z))
          return h
        }
      }
      h.live = false; return null
    },
    dismiss(h) { h.fare = false; if (h.live && h.base === 'stand') h.mode = h.base = 'walk' },
    board(h) { h.fare = h.live = false; h.ride = true },
    drop(h, x, z, yaw) {
      const n = map.nearestRoad(x, z, 80, ok); h.ride = h.fare = false; if (!n) return
      Object.assign(h, { road: n.road, s: n.s, dir: 1, side: 1, live: true, x, z, y: 0, yaw, mode: 'talk', base: 'walk', t: 3.5, wave: 2.2, hop: 0,
        vx: 0, vz: 0, met: 1, cool: 9, moved: 0 })
      nearSide(h)
      spot(h)
      h.ox = x - out.x
      h.oz = z - out.z
    },
    refresh() { first = true; for (const h of list) if (!h.ride) h.live = h.fare = false }
  }
}
