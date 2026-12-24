// Старт: экран загрузки виден сразу, игра подключается следом. Ошибки показываем человеческим языком.
import { files, progress } from './files.js'

const box = document.querySelector('.load')
function fail(text) {
  if (!box) return
  box.style.opacity = 1; box.innerHTML = '<b>Не получилось запустить</b><span></span><button>Попробовать ещё раз</button>'
  box.querySelector('span').textContent = text; box.querySelector('button').onclick = () => location.reload()
}
try {
  if (!document.createElement('canvas').getContext('webgl2')) throw Object.assign(new Error('webgl'), { say: 'Браузер не поддерживает WebGL 2. Обнови его или открой игру в Chrome, Safari или Edge.' })
  await Promise.all([import('./main.js').then(() => progress('code', 1e9)), files.map, files.people])
} catch (e) {
  console.error(e); fail(e.say || 'Проверь интернет и обнови страницу.')
}
