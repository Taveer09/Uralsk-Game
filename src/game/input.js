// Клавиатура и мышь. Если браузер не даёт захватить мышь, обзор работает перетаскиванием.
export function createInput(canvas) {
  const down = new Set(), hit = new Set()
  const I = { down, hit, dx: 0, dy: 0, web: false, locked: false, free: false, active: false, touch: false, onLock: null }
  const GAME = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyQ',
    'KeyE', 'KeyF', 'KeyC', 'KeyT', 'KeyR', 'KeyM', 'KeyH', 'KeyN', 'KeyG', 'KeyP', 'KeyO'])
  addEventListener('keydown', e => {
    if (e.metaKey || e.altKey) return
    if (I.active && GAME.has(e.code)) e.preventDefault()
    if (!e.repeat) hit.add(e.code)
    down.add(e.code)
  })
  addEventListener('keyup', e => { down.delete(e.code); if (e.key === 'Meta') down.clear() })
  addEventListener('blur', () => { down.clear(); I.web = false })
  let drag = false
  canvas.addEventListener('mousedown', e => {
    // После касания телефон присылает ещё и «мышь», она тут лишняя.
    if (!I.active || I.touch) return
    if (!I.locked) { drag = true; I.lock() }
    // Если браузер не даёт захватить мышь, одна кнопка и крутит камеру, и пускает паутину.
    if ((I.locked || I.free) && e.button === 0) { I.web = true; hit.add('Web') }
  })
  addEventListener('mouseup', () => { drag = false; I.web = false })
  const lim = v => Math.max(-140, Math.min(140, v))
  addEventListener('mousemove', e => { if (I.active && (I.locked || drag)) { I.dx += lim(e.movementX); I.dy += lim(e.movementY) } })
  canvas.addEventListener('contextmenu', e => e.preventDefault())
  document.addEventListener('pointerlockchange', () => {
    const was = I.locked
    I.locked = document.pointerLockElement === canvas
    if (I.locked) { refused = 0; I.free = false }
    if (was !== I.locked) I.onLock?.(I.locked)
  })
  // Отказ сразу после Esc временный, поэтому «свободный» режим включаем со второй неудачи подряд.
  let refused = 0
  const no = () => { if (++refused > 1) I.free = true }
  document.addEventListener('pointerlockerror', no)
  I.lock = () => {
    if (I.touch) return
    if (!canvas.requestPointerLock) { I.free = true; return }
    try { canvas.requestPointerLock()?.catch?.(() => {}) } catch { no() }
  }
  I.unlock = () => { if (document.pointerLockElement) document.exitPointerLock() }
  I.key = (...c) => c.some(k => down.has(k))
  I.pressed = (...c) => c.some(k => hit.has(k))
  I.end = () => { hit.clear(); I.dx = I.dy = 0 }
  return I
}
