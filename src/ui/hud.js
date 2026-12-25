// Интерфейс: меню, подсказки, мини-карта, большая карта, реплики над головами.
import '@fontsource/golos-text/latin-500.css'
import '@fontsource/golos-text/latin-700.css'
import '@fontsource/golos-text/cyrillic-500.css'
import '@fontsource/golos-text/cyrillic-700.css'
import '@fontsource/golos-text/cyrillic-ext-500.css'
import '@fontsource/golos-text/cyrillic-ext-700.css'
import '@fontsource/unbounded/latin-700.css'
import '@fontsource/unbounded/latin-800.css'
import '@fontsource/unbounded/cyrillic-700.css'
import './style.css'
import { TYPE, clock as clockText } from '../game/tasks.js'

const el = (tag, cls, html = '') => { const e = document.createElement(tag); if (cls) e.className = cls; e.innerHTML = html; return e }
export const CARS = [['sedan', 'Седан', 0], ['suv', 'Внедорожник', 3], ['sport', 'Спорткар', 8]]
const KEYS = [['W A S D', 'идти, ехать'], ['Мышь', 'смотреть вокруг'], ['Пробел', 'прыжок, ручник'], ['Shift', 'бег, ускорение'],
  ['Клик или Q', 'паутина'], ['F', 'полёт'], ['C', 'вниз'], ['E', 'сесть, поздороваться'], ['T', 'позвать машину'], ['M', 'карта и задания'], ['P', 'найти адрес'], ['G', 'бросить задание'], ['N', 'сменить время суток'], ['O', 'снимок без надписей'], ['R', 'вернуться к «Оралу»']]
export const TIMES = [['auto', 'По кругу, 12 минут'], ['7', 'Утро'], ['13', 'День'], ['20.9', 'Закат'], ['0', 'Ночь']]

export function createUI(root, map, places, settings, on, game) {
  const load = root.querySelector('.load')
  const hud = el('div', 'hud'),
    radar = el('div', 'radar', '<p class="street"></p><canvas></canvas>'),
    gauge = el('div', 'gauge', '<b>0</b><span>км/ч</span><div></div>'),
    clock = el('div', 'clock'),
    act = el('div', 'act'),
    toast = el('div', 'toast'),
    tips = el('ul', 'tips'),
    job = el('div', 'job'),
    goal = el('div', 'goal', '<i></i><span></span>'),
    dot = el('div', 'dot'),
    says = el('div')
  hud.append(goal, tips, radar, gauge, clock, dot, act, job, toast, says); hud.hidden = act.hidden = job.hidden = goal.hidden = true
  job.onclick = () => on.quit(); act.onclick = () => on.act()
  const osm = el('a', 'osm', '© участники OpenStreetMap')
  osm.href = 'https://www.openstreetmap.org/copyright'
  osm.target = '_blank'
  osm.rel = 'noopener'

  const menu = el('div', 'menu'), box = el('div'); menu.append(box)
  box.innerHTML = `<h1>Uralsk Game</h1><p>Настоящие улицы и дома Уральска. Летай, качайся на паутине, подвози пассажиров, ставь рекорды в гонках, гоняй мяч и болтай с прохожими.</p>
    <div class="row"><button class="go">Играть</button><button class="alt where">Найти адрес</button><button class="alt again" hidden>В начало</button><button class="alt shot" hidden>Снимок</button></div>
    <div class="set"><label for="s-time">Время суток</label><select id="s-time">${TIMES.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select>
    <label for="s-car">Моя машина</label><select id="s-car"></select>
    <label for="s-q">Графика</label><select id="s-q"><option value="auto">Подобрать самой</option><option value="high">Высокая</option><option value="low">Быстрая</option></select>
    <label for="s-v">Громкость</label><input id="s-v" type="range" min="0" max="1" step=".05"><label for="s-m">Скорость камеры</label><input id="s-m" type="range" min=".3" max="2.5" step=".1"></div>
    <div class="keys">${KEYS.map(([k, t]) => `<div><kbd>${k}</kbd>${t}</div>`).join('')}</div>`
  const $ = s => box.querySelector(s), go = $('.go'), again = $('.again'), shot = $('.shot')
  const plural = (n, a, b, c) => n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? b : c
  const garage = () => {
    $('#s-car').innerHTML = CARS.map(([v, t, n]) => `<option value="${v}"${game.save.rides < n ? ' disabled' : ''}>${t}${game.save.rides < n ? `, откроется после ${n} ${plural(n, 'поездки', 'поездок', 'поездок')} с пассажирами` : ''}</option>`).join('')
    $('#s-car').value = settings.car
  }
  garage()
  for (const [id, k, num] of [['#s-time', 'time'], ['#s-car', 'car'], ['#s-q', 'quality'], ['#s-v', 'volume', 1], ['#s-m', 'mouse', 1]]) {
    const i = $(id)
    i.value = settings[k]
    i.oninput = () => { settings[k] = num ? +i.value : i.value; on.setting(k) }
  }
  $('.where').onclick = () => on.search(); go.onclick = () => on.play(); again.onclick = () => on.restart(); shot.onclick = () => on.photo()

  // ---------- карта ----------
  const city = el('div', 'city', '<canvas></canvas><aside><div class="find"><input type="search" aria-label="Адрес, улица или место" placeholder="Улица и дом" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="go" maxlength="80"><p class="hint"></p><ul class="found"></ul></div><h2>Задания</h2><ul class="jobs"></ul><p class="f"></p><h2>Места Уральска</h2><p class="n"></p><ul class="places"></ul></aside><button class="alt back">Вернуться в игру</button>'),
    cc = city.querySelector('canvas')
  city.hidden = true
  city.querySelector('.back').onclick = () => on.map(false)
  const view = { x: 0, z: 0, k: .2 }; let hero = { x: 0, z: 0, a: 0 }, aim = null
  const BG = '#20282f', WATER = '#2f6d8c', ROAD = ['#e9e5d8', '#cfccc2', '#a3a5a2', '#6c7377', '#59636a', '#59636a'], HOUSE = '#48525a'
  const water = new Path2D(), W = map.raw.water
  for (let i = 0; i < W.i.length; i += 3) {
    for (let k = 0; k < 3; k++) { const j = W.i[i + k] * 2; water[k ? 'lineTo' : 'moveTo'](W.v[j] / 10, W.v[j + 1] / 10) }
    water.closePath()
  }
  for (const p of map.raw.pools || []) { for (let i = 0; i < p.length; i += 2) water[i ? 'lineTo' : 'moveTo'](p[i] / 10, p[i + 1] / 10); water.closePath() }
  function paint(g, w, h, cx, cz, k, rot, detail, box2) {
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.fillStyle = BG
    g.fillRect(0, 0, w, h)
    g.translate(w / 2, h / 2)
    g.rotate(rot)
    g.scale(k, k)
    g.translate(-cx, -cz)
    const r = Math.hypot(w, h) / 2 / k,
      x0 = cx - r,
      x1 = cx + r,
      z0 = cz - r,
      z1 = cz + r,
      ring = (p, n = p.length) => { g.moveTo(p[0], p[1]); for (let i = 2; i < n; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath() }
    g.fillStyle = g.strokeStyle = WATER; g.fill(water); g.lineWidth = 1; g.stroke(water)
    if (detail) { g.fillStyle = HOUSE; g.beginPath(); for (const b of map.query(x0, z0, x1, z1)) if (b.kind >= 0 || b.shown) ring(b.ring); g.fill() }
    g.lineCap = g.lineJoin = 'round'
    for (let c = 5; c >= 0; c--) {
      if (!detail && c > 3) continue
      g.strokeStyle = ROAD[c]
      g.beginPath()
      for (const q of map.roads) {
        if (q.c !== c) continue
        let vis = false
        for (let i = 0; i < q.n; i++) { const X = q.p[i * 2], Z = q.p[i * 2 + 1]; if (X > x0 && X < x1 && Z > z0 && Z < z1) { vis = true; break } }
        if (!vis) continue
        g.moveTo(q.p[0], q.p[1])
        for (let i = 1; i < q.n; i++) g.lineTo(q.p[i * 2], q.p[i * 2 + 1])
      }
      g.lineWidth = Math.max((detail ? 1 : .8) / k, [13, 10, 7, 4, 2.5, 2][c])
      g.stroke()
    }
  }
  const pin = (g, x, z, k, open, r) => {
    g.beginPath()
    g.arc(x, z, r / k, 0, 7)
    g.fillStyle = open ? '#ffd25e' : '#8d979e'
    g.fill()
    g.lineWidth = 2 / k
    g.strokeStyle = '#12171c'
    g.stroke()
  }
  const arrow = (g, x, z, a, k, r) => {
    g.save()
    g.translate(x, z)
    g.rotate(-a)
    g.scale(r / k, r / k)
    g.beginPath()
    g.moveTo(0, 1.25)
    g.lineTo(-.8, -.9)
    g.lineTo(0, -.45)
    g.lineTo(.8, -.9)
    g.closePath()
    g.fillStyle = '#58c4e6'
    g.fill()
    g.lineWidth = .16
    g.strokeStyle = '#fff'
    g.stroke()
    g.restore()
  }
  const SHAPE = { fly: '#58c4e6', web: '#f5f6f4', car: '#ff9d42' },
    line = (g, p, k, w) => {
      g.beginPath()
      g.moveTo(p[0], p[1])
      for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1])
      g.lineJoin = g.lineCap = 'round'
      g.lineWidth = (w + 3) / k
      g.strokeStyle = 'rgba(18,23,28,.8)'
      g.stroke()
      g.lineWidth = w / k
      g.strokeStyle = '#ffd25e'
      g.stroke()
    }
  const start = (g, x, z, k, type, r) => {
    g.save()
    g.translate(x, z)
    g.rotate(Math.PI / 4)
    g.beginPath()
    g.rect(-r / k, -r / k, 2 * r / k, 2 * r / k)
    g.fillStyle = SHAPE[type]
    g.fill()
    g.lineWidth = 2 / k
    g.strokeStyle = '#12171c'
    g.stroke()
    g.restore()
  }
  function overlay(g, k, u, rot) { // маршрут, цель, старты и пассажиры
    if (game.route) line(g, game.route, k, 5 * u)
    if (!game.run && !game.ride) for (const c of game.courses) start(g, c.start.x, c.start.z, k, c.type, 5.5 * u)
    if (game.run) {
      const R = game.run.c.rings
      for (let i = Math.min(R.length - 1, game.run.i + 5); i >= game.run.i; i--) {
        g.beginPath()
        g.arc(R[i].x, R[i].z, (i === game.run.i ? 6.5 : 4) * u / k, 0, 7)
        g.lineWidth = 3 * u / k
        g.strokeStyle = i === game.run.i ? '#ffd25e' : 'rgba(255,210,94,.6)'
        g.stroke()
      }
    }
    for (const h of game.fares) {
      g.beginPath()
      g.arc(h.x, h.z, 5.5 * u / k, 0, 7)
      g.fillStyle = '#5fe07c'
      g.fill()
      g.lineWidth = 2 / k
      g.strokeStyle = '#12171c'
      g.stroke()
    }
    const t = game.ride ? game.ride.to : game.mark
    if (t) flag(g, t, k, u, rot)
  }
  const flag = (g, t, k, u, rot) => {
    g.save()
    g.translate(t.x, t.z)
    g.rotate(-rot)
    g.scale(u / k, u / k)
    g.beginPath()
    g.moveTo(0, 0)
    g.lineTo(-6, -11)
    g.arc(0, -14, 7, Math.PI * .8, Math.PI * .2)
    g.closePath()
    g.fillStyle = '#ff5e4d'
    g.fill()
    g.lineWidth = 2
    g.strokeStyle = '#fff'
    g.stroke()
    g.restore()
  }
  function drawCity() {
    const e = map.bounds; view.x = Math.max(e.x0, Math.min(e.x1, view.x)); view.z = Math.max(e.z0, Math.min(e.z1, view.z)) // карту не утащить за край
    const r = Math.min(2, devicePixelRatio),
      w = cc.width = cc.clientWidth * r,
      h = cc.height = cc.clientHeight * r,
      g = cc.getContext('2d'),
      k = view.k * r
    paint(g, w, h, view.x, view.z, k, 0, view.k > .28)
    for (const p of places) pin(g, p.x, p.z, k, p.open, 7 * r)
    overlay(g, k, 1.4 * r, 0)
    arrow(g, hero.x, hero.z, hero.a, k, 11 * r)
    if (aim) flag(g, aim, k, 1.8 * r, 0)
    if (view.k > .16) {
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.font = `700 ${13 * r}px "Golos Text"`
      g.textAlign = 'center'
      g.lineWidth = 4 * r
      g.strokeStyle = 'rgba(18,23,28,.85)'
      g.fillStyle = '#fff'
      const used = []
      for (const p of [...game.courses.map(c => ({ name: c.name, x: c.start.x, z: c.start.z, open: true })), ...places]) {
        const x = (p.x - view.x) * k + w / 2,
          y = (p.z - view.z) * k + h / 2 - 13 * r,
          t = p.open ? p.name : '?',
          b = [x - g.measureText(t).width / 2, y - 12 * r, x + g.measureText(t).width / 2, y + 3 * r]
        if (used.some(u => u[0] < b[2] && u[2] > b[0] && u[1] < b[3] && u[3] > b[1])) continue
        used.push(b)
        g.strokeText(t, x, y)
        g.fillText(t, x, y)
      }
    }
  }

  // ---------- поиск по адресу ----------
  const field = city.querySelector('.find input'), hint = city.querySelector('.hint'), found = city.querySelector('.found')
  const TIP = 'Можно писать по-русски и по-казахски, старое название, перекрёсток «Евразия и Курмангазы» или место: «вокзал», «Asia Mall».'
  let hits = [], pick = 0, book = null
  const away = d => d < 950 ? `${Math.max(10, Math.round(d / 10) * 10)} м отсюда` : `${(d / 1000).toFixed(1).replace('.', ',')} км отсюда`
  // Выбранная строка сразу видна на карте, ещё до переноса.
  const choose = (i, scroll) => {
    pick = i; aim = hits[i] || null
    ;[...found.children].forEach((li, j) => li.firstChild.classList.toggle('on', j === i))
    if (scroll) found.children[i]?.scrollIntoView({ block: 'nearest' })
    if (aim) { view.x = aim.x; view.z = aim.z; view.k = aim.kind === 'street' ? .5 : .9 } else { view.x = hero.x; view.z = hero.z; view.k = .42 }
    drawCity()
  }
  const look = () => {
    const q = field.value.trim(); city.classList.toggle('searching', q.length > 0); found.innerHTML = ''; hits = []
    if (!q) hint.textContent = TIP
    else if (!book) hint.textContent = 'Загружаю адреса…'
    else {
      hits = book.search(q, hero)
      hint.textContent = hits.length ? 'Нажми на адрес, чтобы появиться там.' : q.length < 2 ? '' : 'Ничего не нашлось. Проверь название или введи только улицу, без дома.'
      hits.forEach((h, i) => {
        const li = el('li'), b = el('button'), s = el('small')
        b.textContent = h.title
        s.textContent = [h.kind === 'street' ? 'середина улицы' : '', h.note, away(Math.hypot(h.x - hero.x, h.z - hero.z))].filter(Boolean).join(', ')
        b.append(s); b.onpointerenter = e => { if (e.pointerType === 'mouse' && pick !== i) choose(i) }; b.onclick = () => on.jump(h); li.append(b); found.append(li)
      })
    }
    choose(0)
  }
  field.oninput = look
  field.onkeydown = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (hits.length) choose((pick + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length, true) }
    else if (e.repeat && e.code === 'KeyP' && !field.value) e.preventDefault() // ещё не отпустили клавишу, которой открыли поиск
    else if (e.key === 'Enter' && hits[pick]) { e.preventDefault(); on.jump(hits[pick]) }
    else if (e.key === 'Escape' && field.value) { e.preventDefault(); e.stopPropagation(); field.value = ''; look() }
  }
  const openBook = () => { if (!book) on.book().then(b => { book = b; if (!city.hidden) look() }, () => { hint.textContent = 'Адреса не загрузились. Проверь интернет и открой карту ещё раз.' }) }

  let drag = null, moved = 0
  const fingers = new Map(), spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y) }
  // Масштаб вокруг точки: то, что под курсором или между пальцами, остаётся на месте.
  const zoomAt = (k, cx, cy) => {
    const b = cc.getBoundingClientRect(), u = cx - b.left - b.width / 2, v = cy - b.top - b.height / 2, n = Math.max(.05, Math.min(2, k))
    view.x += u / view.k - u / n
    view.z += v / view.k - v / n
    view.k = n
    drawCity()
  }
  const middle = () => { const [p, q] = [...fingers.values()]; return [(p.x + q.x) / 2, (p.y + q.y) / 2] }
  cc.onpointerdown = e => {
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    drag = fingers.size > 1 ? null : { x: e.clientX, y: e.clientY }
    moved = fingers.size > 1 ? 99 : 0
    cc.setPointerCapture(e.pointerId)
  }
  cc.onpointercancel = e => { fingers.delete(e.pointerId); drag = null }
  cc.onpointermove = e => {
    if (fingers.size === 2 && fingers.has(e.pointerId)) {
      const was = spread(), [mx, my] = middle()
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      const [nx, ny] = middle()
      view.x -= (nx - mx) / view.k
      view.z -= (ny - my) / view.k
      zoomAt(view.k * spread() / Math.max(20, was), nx, ny)
      return
    }
    if (!drag) return
    view.x -= (e.clientX - drag.x) / view.k
    view.z -= (e.clientY - drag.y) / view.k
    moved += Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y)
    drag = { x: e.clientX, y: e.clientY }
    drawCity() }
  cc.onpointerup = e => {
    fingers.delete(e.pointerId)
    drag = null
    if (moved > 6) return
    const b = cc.getBoundingClientRect(),
      x = (e.clientX - b.left - b.width / 2) / view.k + view.x,
      z = (e.clientY - b.top - b.height / 2) / view.k + view.z,
      p = places.find(p => p.open && Math.hypot(p.x - x, p.z - z) < 16 / view.k),
      c = game.courses.find(c => Math.hypot(c.start.x - x, c.start.z - z) < 16 / view.k)
    if (c) on.course(c); else if (p) on.travel(p); else { on.mark(x, z); drawCity() }
  }
  cc.onwheel = e => { e.preventDefault(); zoomAt(view.k * Math.exp(-e.deltaY * .0016), e.clientX, e.clientY) }
  function list() {
    const n = places.filter(p => p.open).length
    city.querySelector('.n').textContent = `Открыто ${n} из ${places.length}. Подойди или подлети к месту, чтобы открыть его. Открытые: нажми, чтобы перенестись.`
    const jobs = city.querySelector('.jobs')
    jobs.innerHTML = ''
    for (const c of game.courses) {
      const li = el('li'), b = el('button'), s = el('small'), t = game.save.best[c.id]
      b.textContent = c.name
      s.textContent = `${TYPE[c.type]}. ${t ? `Рекорд ${clockText(t)}${game.medal(c, t) ? ', ' + game.medal(c, t).toLowerCase() : ''}` : `Золото за ${clockText(c.par[0])}`}`
      b.append(s)
      b.onclick = () => on.course(c)
      li.append(b)
      jobs.append(li)
    }
    city.querySelector('.f').textContent = `Пассажиров подвезено: ${game.save.rides}. Садись в машину и ищи тех, кто машет. Нажми на карту, чтобы проложить дорогу.`
    const ul = city.querySelector('.places')
    ul.innerHTML = ''
    for (const p of places) {
      const li = el('li'), b = el('button')
      b.textContent = p.open ? p.name : 'Не открыто'
      b.disabled = !p.open
      b.onclick = () => on.travel(p)
      li.append(b)
      ul.append(li)
    }
  }

  // ---------- мини-карта ----------
  const rc = radar.querySelector('canvas'), rg = rc.getContext('2d'), street = radar.querySelector('.street'); rc.width = 392; rc.height = 276
  let rt = 0, roof = null, balls = []
  function drawRadar(x, z, look, head, others) {
    paint(rg, 392, 276, x, z, 1.05, look - Math.PI, true)
    for (const p of places) if (Math.hypot(p.x - x, p.z - z) < 260) pin(rg, p.x, p.z, 1.05, p.open, 9)
    overlay(rg, 1.05, 1.5, look - Math.PI); if (others) { rg.fillStyle = '#fff'; rg.fillRect(others.x - 3.4, others.z - 3.4, 6.8, 6.8) }
    for (const b of balls) if (Math.hypot(b.x - x, b.z - z) < 130) {
      rg.beginPath()
      rg.arc(b.x, b.z, 4.2, 0, 7)
      rg.fillStyle = b.hoop ? '#ff9a4d' : '#fff'
      rg.fill()
      rg.lineWidth = 1.6
      rg.strokeStyle = '#12171c'
      rg.stroke()
    }
    arrow(rg, x, z, head, 1.05, 13)
  }

  root.append(hud, osm, menu, city)
  let tt = 0, lastClock = ''
  const bubbles = []
  return {
    hud, menu, city, touchRoot: hud,
    ready() { load.style.opacity = 0; setTimeout(() => load.remove(), 500); go.focus() },
    state(s) {
      menu.hidden = s !== 'menu' && s !== 'pause'
      hud.hidden = s !== 'play'
      city.hidden = s !== 'map'
      go.textContent = s === 'pause' ? 'Продолжить' : 'Играть'
      again.hidden = shot.hidden = s !== 'pause'
      if (s === 'map') { list(); hero = on.where(); field.value = ''; look(); openBook() } else field.blur()
      if (!menu.hidden) { garage(); $('#s-time').value = settings.time; go.focus() }
    },
    search() { field.focus() },
    // В паузе сообщений не видно, поэтому о готовом снимке говорит сама кнопка.
    saved() { shot.textContent = 'Сохранено'; setTimeout(() => shot.textContent = 'Снимок', 1800) },
    toast(a, b = '') {
      toast.innerHTML = ''
      const t = el('b')
      t.textContent = a
      const q = el('span')
      q.textContent = b
      toast.append(t, q)
      toast.classList.add('on')
      tt = 3.4
    },
    tips(l) { tips.innerHTML = l.map(([k, t]) => `<li><kbd>${k}</kbd>${t}</li>`).join('') },
    action(k, t) { const h = t ? `<kbd>${k}</kbd>${t}` : ''; if (act.dataset.h !== h) { act.dataset.h = h; act.innerHTML = h; act.hidden = !t } },
    job(a, b) {
      const h = a ? `<b>${a}</b><span>${b}</span>` : ''
      if (job.dataset.h !== h) { job.dataset.h = h; job.innerHTML = h; job.hidden = !a }
    },
    say(h, text, secs = 2.6) {
      const old = bubbles.findIndex(b => b.h === h)
      if (old >= 0) { bubbles[old].e.remove(); bubbles.splice(old, 1) }
      if (bubbles.length > 3) bubbles.shift().e.remove()
      const e = el('div', 'say')
      e.textContent = text
      says.append(e)
      bubbles.push({ h, e, t: secs })
    },
    update(dt, s) {
      hero = { x: s.x, z: s.z, a: s.heading }; balls = s.balls
      if (tt > 0 && (tt -= dt) <= 0) toast.classList.remove('on')
      gauge.querySelector('b').textContent = Math.round(s.speed * 3.6)
      gauge.querySelector('div').textContent = s.high > 3 ? `Высота ${Math.round(s.high)} м` : ''
      const H = Math.floor(s.hour), q = `${String(H).padStart(2, '0')}:${String(Math.floor((s.hour - H) * 6) * 10).padStart(2, '0')}`
      if (q !== lastClock) { lastClock = q; clock.innerHTML = `${q}<small>${s.open} из ${places.length} мест</small>` }
      if ((rt -= dt) <= 0) {
        rt = .09
        const b = job.hidden ? null : job.getBoundingClientRect()
        roof = b ? [b.width / 2 + 40, b.bottom + 26] : null
        drawRadar(s.x, s.z, s.look, s.heading, s.car)
        const n = map.nearestRoad(s.x, s.z, 45, r => r.name)
        const near = n ? n.road.name : ''; if (near !== street.textContent) street.textContent = near
      }
      const G = s.goal; goal.hidden = !G
      if (G) { // метка цели держится у края экрана, если цель сбоку или за спиной
        const p = s.project(G.x, (G.y || 0) + (G.r ? 0 : 3), G.z), W2 = innerWidth / 2, H2 = innerHeight / 2
        let x = p.x - W2, y = p.y - H2
        if (p.z > 1) { x = -x; y = Math.abs(y) + H2 }
        const k = Math.min(1, (W2 - 46) / Math.max(1, Math.abs(x)), (H2 - 70) / Math.max(1, Math.abs(y))), out = k < 1 || p.z > 1; x *= k; y *= k
        if (roof && Math.abs(x) < roof[0] && y + H2 < roof[1]) y = roof[1] - H2 // не прячем под плашкой задания
        goal.style.transform = `translate(${W2 + x}px,${H2 + y}px)`
        goal.firstChild.style.transform = out ? `rotate(${Math.atan2(y, x)}rad)` : ''
        goal.classList.toggle('out', out)
        const d = Math.round(Math.hypot(G.x - s.x, G.z - s.z) / 10) * 10
        goal.lastChild.textContent = d > 25 || out ? d >= 1000 ? `${(d / 1000).toFixed(1)} км` : `${d} м` : ''
      }
      for (let i = bubbles.length - 1; i >= 0; i--) {
        const b = bubbles[i]; b.t -= dt; const p = s.project(b.h.x, b.h.y + 2.05, b.h.z)
        if (b.t <= 0 || !b.h.live) { b.e.remove(); bubbles.splice(i, 1); continue }
        b.e.style.visibility = p.z < 1 && p.d < 60 ? 'visible' : 'hidden'
        b.e.style.transform = `translate(${p.x}px,${p.y}px) translate(-50%,-100%) scale(${Math.max(.7, Math.min(1, 11 / p.d))})`
      }
    }
  }
}
