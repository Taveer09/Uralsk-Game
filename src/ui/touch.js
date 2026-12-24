// Управление пальцами: джойстик слева, обзор справа, кнопки действий.
export function createTouch(input, canvas, root, onMenu, onMap) {
  if (!matchMedia('(pointer: coarse)').matches) return null
  document.body.classList.add('touching'); input.touch = true
  const T = { mx: 0, mz: 0 }, w = document.createElement('div'); w.className = 'touch'
  w.innerHTML = '<div class="stick"><i></i></div><div class="pad"></div><div class="top"><button data-m>Карта</button><button data-p>Меню</button></div>'
  const stick = w.querySelector('.stick'), knob = stick.firstChild, pad = w.querySelector('.pad')
  let id = null
  const move = e => {
    const b = stick.getBoundingClientRect(),
      x = (e.clientX - b.left) / b.width * 2 - 1,
      y = (e.clientY - b.top) / b.height * 2 - 1,
      l = Math.max(1, Math.hypot(x, y))
    T.mx = x / l
    T.mz = -y / l
    knob.style.transform = `translate(${T.mx * 42}px,${-T.mz * 42}px)`
  }
  stick.onpointerdown = e => { id = e.pointerId; stick.setPointerCapture(id); move(e) }
  stick.onpointermove = e => { if (e.pointerId === id) move(e) }
  stick.onpointerup = stick.onpointercancel = () => { id = null; T.mx = T.mz = 0; knob.style.transform = '' }
  for (const [t, code, hold] of [['Полёт', 'KeyF'], ['Машина', 'KeyT'], ['Вниз', 'KeyC', 1], ['Действие', 'KeyE'], ['Быстро', 'ShiftLeft', 2],
    ['Прыжок', 'Space', 1], ['Паутина', 'Web', 1]]) {
    const b = document.createElement('button')
    b.textContent = t
    if (t.length > 7) b.classList.add('long')
    if (code === 'Web') b.style.gridColumn = '3'
    b.onpointerdown = e => {
      e.preventDefault()
      b.setPointerCapture(e.pointerId)
      if (hold === 2) { const on = b.classList.toggle('on'); on ? input.down.add(code) : input.down.delete(code); return }
      b.classList.add('on')
      input.hit.add(code)
      if (code === 'Web') input.web = true; else input.down.add(code)
    }
    b.onpointerup = b.onpointercancel = () => {
      if (hold === 2) return
      b.classList.remove('on')
      if (code === 'Web') input.web = false; else input.down.delete(code)
    }
    pad.append(b)
  }
  w.querySelector('[data-m]').onclick = onMap; w.querySelector('[data-p]').onclick = onMenu
  let look = null
  // Пауза и карта отпускают всё: иначе кнопка светится нажатой, а герой уже стоит.
  T.reset = () => { id = look = null; T.mx = T.mz = 0; knob.style.transform = ''; for (const b of pad.children) b.classList.remove('on') }
  document.addEventListener('gesturestart', e => e.preventDefault())
  canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !look) look = { id: e.pointerId, x: e.clientX, y: e.clientY } })
  canvas.addEventListener('pointermove', e => {
    if (look && e.pointerId === look.id) {
      input.dx += (e.clientX - look.x) * 2.1
      input.dy += (e.clientY - look.y) * 2.1
      look.x = e.clientX
      look.y = e.clientY
    }
  })
  for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, e => { if (look && e.pointerId === look.id) look = null })
  root.append(w)
  return T
}
