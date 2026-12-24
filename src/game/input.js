// Клавиатура и мышь. Если браузер не даёт захватить мышь, обзор работает перетаскиванием.
export function createInput(canvas) {
  const down = new Set(), hit = new Set()
  const I = { down, hit, dx: 0, dy: 0, web: false, locked: false, active: false, onLock: null }
  const GAME = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyQ', 'KeyE', 'KeyF', 'KeyC', 'KeyT', 'KeyR', 'KeyM', 'KeyH', 'KeyN'])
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
    if (!I.active) return
    if (!I.locked) { drag = true; I.lock() }
    else if (e.button === 0) { I.web = true; hit.add('Web') }
  })
  addEventListener('mouseup', () => { drag = false; I.web = false })
  const lim = v => Math.max(-140, Math.min(140, v))
  addEventListener('mousemove', e => { if (I.active && (I.locked || drag)) { I.dx += lim(e.movementX); I.dy += lim(e.movementY) } })
  canvas.addEventListener('contextmenu', e => e.preventDefault())
  document.addEventListener('pointerlockchange', () => { const was = I.locked; I.locked = document.pointerLockElement === canvas; if (was !== I.locked) I.onLock?.(I.locked) })
  I.lock = () => { try { canvas.requestPointerLock?.()?.catch?.(() => {}) } catch { /* остаётся обзор перетаскиванием */ } }
  I.unlock = () => { if (document.pointerLockElement) document.exitPointerLock() }
  I.key = (...c) => c.some(k => down.has(k))
  I.pressed = (...c) => c.some(k => hit.has(k))
  I.end = () => { hit.clear(); I.dx = I.dy = 0 }
  return I
}
