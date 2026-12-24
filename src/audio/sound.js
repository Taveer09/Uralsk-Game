// Все звуки синтезируются прямо в браузере, файлов нет.
export function createSound() {
  let A = null, out, noise, wind, windF, eng, engF, engG, e1, e2, hum, tyre, swim
  const S = { volume: .7, on: false }
  const src = () => { const s = A.createBufferSource(); s.buffer = noise; s.loop = true; s.loopStart = 0; s.loopEnd = 2; return s }
  function loop(type, freq, q) {
    const s = src(), f = A.createBiquadFilter(), g = A.createGain()
    f.type = type
    f.frequency.value = freq
    f.Q.value = q
    g.gain.value = 0
    s.connect(f).connect(g).connect(out)
    s.start()
    return [g, f]
  }
  S.start = () => {
    if (A) { A.resume(); return }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return
    A = new C(); out = A.createGain(); out.gain.value = S.volume; const lim = A.createDynamicsCompressor(); out.connect(lim).connect(A.destination)
    noise = A.createBuffer(1, A.sampleRate * 2, A.sampleRate)
    const d = noise.getChannelData(0)
    let b = 0
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = b * .82 + w * .18; d[i] = (w * .35 + b * 1.4) * .7 }
    ;
    [wind, windF] = loop('bandpass', 420, .55);
    [hum] = loop('lowpass', 150, .2);
    [tyre] = loop('bandpass', 950, 2.2);
    [swim] = loop('lowpass', 520, .4)
    engF = A.createBiquadFilter()
    engF.type = 'lowpass'
    engF.frequency.value = 500
    engG = A.createGain()
    engG.gain.value = 0
    engF.connect(engG).connect(out)
    e1 = A.createOscillator()
    e1.type = 'sawtooth'
    e2 = A.createOscillator()
    e2.type = 'triangle'
    const m = A.createGain()
    m.gain.value = .5
    e1.connect(m).connect(engF)
    e2.connect(engF)
    e1.start()
    e2.start()
    S.on = true
  }
  S.setVolume = v => { S.volume = v; if (A) out.gain.setTargetAtTime(v, A.currentTime, .05) }
  S.pause = p => { if (A) out.gain.setTargetAtTime(p ? 0 : S.volume, A.currentTime, .12) }
  const burst = (type, f0, f1, q, vol, len, delay = 0) => {
    if (!A) return
    const t = A.currentTime + delay, s = src(), f = A.createBiquadFilter(), g = A.createGain()
    f.type = type
    f.Q.value = q
    f.frequency.setValueAtTime(f0, t)
    f.frequency.exponentialRampToValueAtTime(f1, t + len)
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(.0008, t + len)
    s.connect(f).connect(g).connect(out)
    s.start(t, Math.random() * 1.5)
    s.stop(t + len + .02)
  }
  const tone = (type, f0, f1, vol, len, delay = 0) => {
    if (!A) return
    const t = A.currentTime + delay, o = A.createOscillator(), g = A.createGain()
    o.type = type
    o.frequency.setValueAtTime(f0, t)
    o.frequency.exponentialRampToValueAtTime(f1, t + len)
    g.gain.setValueAtTime(.0001, t)
    g.gain.linearRampToValueAtTime(vol, t + Math.min(.02, len * .2))
    g.gain.exponentialRampToValueAtTime(.0008, t + len)
    o.connect(g).connect(out)
    o.start(t)
    o.stop(t + len + .02)
  }
  const play = {
    step: (p = 1) => burst('lowpass', 900 + Math.random() * 500, 180, .6, .62 * p, .08), web: () => {
      burst('bandpass', 3800, 700, 1.4, 1.5, .19)
      tone('triangle', 520, 130, .16, .12)
    }, release: () => burst('bandpass', 1500, 500, .8, .85, .16),
    jump: () => burst('lowpass', 700, 220, .5, 1.1, .14), land: p => {
      burst('lowpass', 420, 70, .5, .7 + p * 1.1, .16 + p * .2)
      tone('sine', 110, 42, .1 + p * .4, .18 + p * .2)
    }, slam: p => {
      burst('lowpass', 600, 45, .5, 2.4, .8)
      tone('sine', 95, 28, .8, .6)
    },
    splash: () => {
      burst('lowpass', 1900, 260, .5, .9, .6)
      burst('bandpass', 3000, 900, .7, .2, .45, .06)
    }, crash: p => {
      burst('bandpass', 1300, 200, .6, 1 + p * 2, .34)
      tone('square', 150, 48, .16 + p * .2, .15)
    }, fly: () => {
      burst('bandpass', 300, 1700, .7, 1.3, .5)
    },
    kick: p => {
      burst('lowpass', 900, 120, .6, .7 + p * .8, .09)
      tone('sine', 170, 70, .16 + p * .2, .1)
    }, ball: p => {
      burst('lowpass', 520, 130, .7, p * .7, .07)
      tone('sine', 150, 85, p * .16, .08)
    }, post: p => {
      for (const f of [612, 1130, 1717]) tone('triangle', f, f * .99, .09 * p, .5)
    }, net: () => burst('bandpass', 2600, 1100, .7, .5, .22),
    // Стая голубей срывается с места: частые мягкие хлопки, всё тише.
    wings: () => {
      for (let i = 0; i < 14; i++) burst('bandpass', 1100 + Math.random() * 500, 600, .8, .2 * (1 - i / 16), .05, i * .055 + Math.random() * .03)
    },
    horn: v => {
      for (const f of [392, 494]) tone('sawtooth', f, f * .995, .12 * v, .42)
    }, door: () => {
      burst('lowpass', 800, 90, .7, 1.4, .13)
      tone('sine', 130, 60, .3, .1)
    }, found: () => {
      [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, .11, .5, i * .09))
    }, click: () => tone('sine', 660, 520, .06, .06), ring: (k = 0) => {
      const f = 620 * Math.pow(2, k)
      tone('triangle', f, f, .12, .3)
      tone('sine', f * 1.5, f * 1.5, .07, .34, .05)
    }, start: () => [440, 587].forEach((f, i) => tone('triangle', f, f, .1, .25, i * .12)), win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone('triangle', f, f, .12, .6, i * .11)), lose: () => [392, 330].forEach((f, i) => tone('triangle', f, f, .09, .4, i * .16)),
    chirp: () => {
      const f = 2600 + Math.random() * 1700
      for (let i = 0; i < 2 + Math.random() * 3; i++) tone('sine', f * (1 + Math.random() * .2), f * (.75 + Math.random() * .4), .018 * Math.random() + .006, .08, i * .11)
    }, cricket: () => {
      for (let i = 0; i < 4; i++) tone('sine', 4300, 4250, .009, .035, i * .055)
    }
  }
  S.play = (n, p) => { if (A && S.on) play[n]?.(p) }
  // s: { air — скорость воздуха, drive: {speed, gas, slip}|null, street 0..1, night, high }
  let next = 0
  S.update = (dt, s) => {
    if (!A) return
    const t = A.currentTime, k = Math.min(1, s.air / 75), set = (p, v, c = .09) => p.setTargetAtTime(v, t, c)
    set(wind.gain, k * k * .55 + s.high * .05)
    set(windF.frequency, 260 + 1500 * k)
    set(hum.gain, .1 * s.street * (1 - .55 * s.night))
    set(swim.gain, s.water ? .12 : 0)
    if (s.drive) {
      const v = Math.abs(s.drive.speed), gear = Math.min(4, Math.floor(v / 9)), r = v < 1 ? .1 : .32 + (v - gear * 9) / 9 * .55, f = 34 + 92 * r
      set(e1.frequency, f, .06)
      set(e2.frequency, f * .5, .06)
      set(engF.frequency, 240 + 900 * r + 500 * Math.max(0, s.drive.gas), .08)
      set(engG.gain, .075 + .085 * Math.max(0, s.drive.gas))
      set(tyre.gain, Math.min(.3, Math.max(0, s.drive.slip - 3) * .05))
    } else {
      set(engG.gain, 0)
      set(tyre.gain, 0)
    }
    next -= dt
    if (next < 0) { next = .5 + Math.random() * 2.6; if (s.high < .5) { if (s.night > .6) play.cricket(); else if (s.night < .3) play.chirp() } }
  }
  return S
}
