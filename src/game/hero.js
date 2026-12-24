// Герой: обычный парень в худи, джинсах и кроссовках. Ходьба, бег, плавание — готовые анимации,
// полёт, паутина и лазание — позы, которые считаются кодом.
import * as THREE from 'three'
import { JOINT, bodyGeometry, bodyMaterial, charOf, copyPose, clip, jointCount, mixPose, newPose, parentOf, sampleClip } from './body.js'

const D = Math.PI / 180
// Упрощённый скелет для поз: руки опущены, все углы ноль.
const BONES = { hips: ['pelvis', null], spine: ['spine_01', 'hips'], chest: ['spine_03', 'spine'], head: ['Head', 'chest'],
  armL: ['upperarm_l', 'chest'], foreL: ['lowerarm_l', 'armL'], handL: ['hand_l', 'foreL'], armR: ['upperarm_r', 'chest'], foreR: ['lowerarm_r', 'armR'], handR: ['hand_r', 'foreR'], legL: ['thigh_l', 'hips'], shinL: ['calf_l', 'legL'], footL: ['foot_l', 'shinL'], legR: ['thigh_r', 'hips'], shinR: ['calf_r', 'legR'], footR: ['foot_r', 'shinR'] }
const KEYS = Object.keys(BONES)
const DOWN = { L: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2),
  R: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2) }

// Переводит позу из углов {имя:[x,y,z] в градусах} в повороты костей.
export function createPoser(char) {
  const c = charOf(char),
    N = jointCount(),
    G = {},
    e = new THREE.Euler(0, 0, 0, 'YXZ'),
    W = Array.from({ length: N }, () => new THREE.Quaternion()),
    want = new Array(N).fill(null),
    q = new THREE.Quaternion(),
    rest = newPose()
  for (const k of KEYS) G[k] = new THREE.Quaternion()
  sampleClip('Idle_Loop', 0, rest)
  const finger = Array.from({ length: N }, (_, i) => /index|middle|ring|pinky|thumb/.test(Object.keys(JOINT).find(k => JOINT[k] === i)))
  return function (a, out, fist = 0) {
    for (const k of KEYS) {
      const [b, p] = BONES[k], v = a[k] || [0, 0, 0]
      q.setFromEuler(e.set(v[0] * D, (v[1] || 0) * D, (v[2] || 0) * D, 'YXZ'))
      if (p) G[k].multiplyQuaternions(G[p], q); else G[k].copy(q)
      want[JOINT[b]] = k
    }
    for (let i = 0; i < N; i++) {
      const p = parentOf(i), k = want[i], l = out.q[i]
      if (k) {
        W[i].copy(G[k]); if (/^(arm|fore|hand)/.test(k)) W[i].multiply(DOWN[k.slice(-1)]); W[i].multiply(c.G[i])
        l.copy(W[p]).invert().multiply(W[i])
      } else {
        l.copy(c.L[i]); if (finger[i]) l.slerp(rest.q[i], 1)
        if (finger[i] && fist) { q.setFromAxisAngle(FIST, fist * (/thumb/.test(names[i]) ? .35 : 1.25)); l.multiply(q) }
        if (p < 0) W[i].copy(l); else W[i].multiplyQuaternions(W[p], l)
      }
    }
    out.x = 0; out.y = 1; out.z = 0
    return out
  }
}
// Обычная поза стоя: в исходном клипе ноги и руки расставлены как перед дракой.
export function relaxed(poser, pose, tmp, k = .62) {
  poser({ armL: [3, 0, 7], armR: [1, 0, -7], foreL: [-13], foreR: [-17], legL: [-2, 7, 3], legR: [2, -9, -3], shinL: [3], shinR: [2], foot: [0] }, tmp)
  tmp.x = pose.x * .5; tmp.y = 1.0; tmp.z = pose.z
  return mixPose(pose, tmp, k)
}
// Верх тела из готового клипа, а ноги спокойные: клипы сняты в широкой стойке. l и r — сколько брать от левой и правой руки.
const SIDE = { l: ['clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l'], r: ['clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r'] },
  CORE = ['spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head']
export function calm(poser, name, u, out, A, B, l, r, core = .6) {
  relaxed(poser, sampleClip('Idle_Loop', u, out), A, .8); sampleClip(name, u, B)
  for (const [list, k] of [[SIDE.l, l], [SIDE.r, r], [CORE, core]]) for (const j of list) if (JOINT[j] !== undefined) out.q[JOINT[j]].slerp(B.q[JOINT[j]], k)
  if (l > .9) for (const j in JOINT) if (/(index|middle|ring|pinky|thumb).*_l$/.test(j)) out.q[JOINT[j]].copy(B.q[JOINT[j]])
  if (r > .9) for (const j in JOINT) if (/(index|middle|ring|pinky|thumb).*_r$/.test(j)) out.q[JOINT[j]].copy(B.q[JOINT[j]])
  return out
}
const FIST = new THREE.Vector3(1, 0, 0), names = []

export const HERO_LOOK = { cTop: '#59636d', cLow: '#33425c', cSkin: '#e6d6cc', cHair: '#1b1410', cShoe: '#26292e', cAcc: '#c9c4b8' }

export function createHero() {
  for (const [k, i] of Object.entries(JOINT)) names[i] = k
  const root = new THREE.Group(), body = new THREE.Group(), N = jointCount(), c = charOf('m'), bones = []
  root.add(body)
  for (let i = 0; i < N; i++) {
    const b = new THREE.Bone()
    b.name = names[i]
    b.position.copy(c.O[i])
    b.quaternion.copy(c.L[i])
    bones.push(b)
    const p = parentOf(i);
    (p < 0 ? body : bones[p]).add(b)
  }
  const uniforms = {}, pars = 'uniform vec3 cTop,cLow,cSkin,cHair,cShoe,cAcc; uniform float cKind;'
  for (const [k, v] of Object.entries(HERO_LOOK)) uniforms[k] = { value: new THREE.Color(v) }
  uniforms.cKind = { value: 1 }
  const mesh = new THREE.SkinnedMesh(bodyGeometry('hoodie', 0), bodyMaterial('m', { uniforms, pars, fade: [.3, .5] }))
  mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true; body.add(mesh)
  root.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(bones, c.inv.map(m => m.clone())), new THREE.Matrix4())

  const poser = createPoser('m'), cur = newPose(), from = newPose(), goal = newPose(), A = newPose(), B = newPose(), a = {}, tmp = new THREE.Vector3()
  const set = (j, x = 0, y = 0, z = 0) => { const v = a[j] ??= [0, 0, 0]; v[0] = x; v[1] = y; v[2] = z },
    both = (n, x, y, z) => { set(n + 'L', x, y, z); set(n + 'R', x, y && -y, z && -z) }
  let key = '',
    fade = 1,
    fadeT = .2,
    phase = 0,
    time = 0,
    landT = 9,
    power = 0,
    bank = 0,
    bodyPitch = 0,
    bodyRoll = 0,
    lift = 0,
    lastHeading = 0,
    spin = 0,
    first = true,
    act = null,
    actT = 0,
    idleT = 0,
    kick = 0

  // Шаг, бег и спринт смешиваются по скорости с общей фазой ног.
  const GAIT = [['Walk_Loop', 1.5, 1.9], ['Jog_Fwd_Loop', 4.2, 3.6], ['Sprint_Loop', 8, 5.4]]
  function gait(v, dt, out) {
    let i = 0; while (i < GAIT.length - 2 && v > GAIT[i + 1][1]) i++
    const p = GAIT[i], q = GAIT[i + 1], k = Math.max(0, Math.min(1, (v - p[1]) / (q[1] - p[1]))), stride = p[2] + (q[2] - p[2]) * k
    phase = (phase + dt * Math.min(2.6, v / stride)) % 1
    sampleClip(p[0], phase, out); if (k > 0) mixPose(out, sampleClip(q[0], phase, B), k)
    return out
  }
  const go = (k, t) => { if (k !== key) { key = k; copyPose(from, cur); fade = first ? 1 : 0; fadeT = t; return true } return false }

  function pose(S, dt, t) {
    const v = S.v, flat = Math.hypot(v.x, v.z), sp = S.speed
    let pitch = 0, roll = 0, up = 0, fist = 0
    time += dt; landT += dt; kick = Math.max(0, kick - dt * 2); for (const j of KEYS) set(j)
    if (act && S.mode === 'ground' && flat < .6) { actT += dt; if (actT > clip(act).dur && !clip(act).loop) act = null } else if (act) act = null

    if (S.mode === 'drive') { go('drive', .15); sampleClip('Driving_Loop', t / clip('Driving_Loop').dur, goal) }
    else if (S.mode === 'ground') {
      if (landT < .5 && power > .25 && flat < 3) { go('land', .06); sampleClip('NinjaJump_Land', .12 + landT * .9, goal) }
      else if (act) {
        go('act' + act, .2)
        const u = actT / clip(act).dur
        if (act === 'Idle_Talking_Loop') calm(poser, act, u, goal, A, B, .12, .72); else sampleClip(act, u, goal)
      }
      else if (flat < .5) {
        go('idle', .22)
        idleT += dt
        const f = idleT % 26 > 19
        relaxed(poser, sampleClip('Idle_Loop', t / 2.5, goal), A)
        if (f) { sampleClip('Idle_FoldArms_Loop', t / 2.5, B); mixPose(goal, B, Math.min(1, (idleT % 26 - 19) * 2, (26 - idleT % 26) * 2)) }
      }
      else { idleT = 0; go('run', .16); gait(flat, dt, goal); pitch = Math.min(9, Math.max(0, flat - 5)); roll = -bank * Math.min(9, flat) }
    } else if (S.mode === 'swim') {
      go('swim', .3)
      const k = Math.min(1, flat / 2.2)
      sampleClip('Swim_Idle_Loop', t / 3.33, goal)
      if (k > 0) mixPose(goal, sampleClip('Swim_Fwd_Loop', t / 1.33, B), k)
      up = .02
    } else if (S.mode === 'climb') {
      go('climb', .14); phase += dt * (.45 + sp * .16); const q = Math.sin(phase * 6.283)
      set('hips', 4)
      set('armL', -150 + q * 26, 0, 16)
      set('armR', -150 - q * 26, 0, -16)
      set('foreL', -30 + q * 16)
      set('foreR', -30 - q * 16)
      both('hand', -20)
      set('legL', -52 + q * 34, 24, 10)
      set('legR', -52 - q * 34, -24, -10)
      set('shinL', 78 - q * 28)
      set('shinR', 78 + q * 28)
      both('foot', -8)
      set('head', -28)
      poser(a, goal)
    } else if (S.mode === 'fly') {
      const k = Math.min(1, sp / 22),
        fast = Math.min(1, Math.max(0, (sp - 34) / 30)),
        up2 = Math.atan2(v.y, Math.max(1, flat)) / D,
        b = Math.sin(t * 2.1)
      go('fly', .28); pitch = (80 - up2 * .95) * k; roll = -bank * 48 * k
      // зависание → полёт с рукой вперёд, на скорости вторая рука прижата к телу
      set('legL', -8 + b * 2 + 12 * k, 0, 2)
      set('legR', (-24 - b * 2) * (1 - k) + 5 * k, 0, -2)
      set('shinL', 14 * (1 - k) + 5 * k)
      set('shinR', 42 * (1 - k) + (8 + 22 * (1 - fast)) * k)
      set('armR', 8 * (1 - k) - 174 * k, 0, -24 * (1 - k) - 3 * k)
      set('foreR', -22 * (1 - k) - 5 * k)
      set('armL', 8 * (1 - k) + (-120 * (1 - fast) + 14 * fast) * k, 0, (24 + b * 3) * (1 - k) + (22 * (1 - fast) + 9 * fast) * k)
      set('foreL', -24 * (1 - k) + (-50 * (1 - fast) - 14 * fast) * k)
      both('foot', 12 + 36 * k); set('spine', -4 * k); set('chest', -9 * k); set('head', -52 * k); fist = k; up = (1 - k) * b * .05
      poser(a, goal, fist)
    } else if (S.mode === 'swing' && !(S.web && S.web.y < S.p.y + .9)) {
      const w = S.web, h = S.hand > 0 ? 'R' : 'L', o = h === 'R' ? 'L' : 'R', s = h === 'R' ? -1 : 1, rise = Math.max(-1, Math.min(1, v.y / 18))
      const back = w ? Math.atan2(flat ? ((w.x - S.p.x) * v.x + (w.z - S.p.z) * v.z) / flat : 0, Math.max(2, w.y - S.p.y - 1)) / D : 0
      go('swing' + h, .2); pitch = -rise * 26 + back * .35; roll = -bank * 24
      set('arm' + h, -174 - pitch * .6, 0, s * 8); set('fore' + h, -8); set('arm' + o, 34 + rise * 20, 0, -s * 42); set('fore' + o, -34)
      set('legL', -30 - rise * 38, 6, 4)
      set('legR', 6 - rise * 30, -4, -4)
      set('shinL', 58)
      set('shinR', 40 + rise * 24)
      both('foot', 26)
      set('spine', -8 * rise)
      set('head', 6 - pitch * .5)
      poser(a, goal, .8)
    } else if (S.mode === 'zip' || S.mode === 'swing') { // точка ниже груди: тянется к ней двумя руками, ныряя вниз
      go('zip', S.mode === 'zip' ? .12 : .2)
      pitch = 42 + Math.max(0, Math.min(34, -v.y * 2.2))
      both('arm', -165, 0, 6)
      both('fore', -8)
      set('legL', 12)
      set('legR', -34)
      set('shinL', 30)
      set('shinR', 84)
      both('foot', 34)
      set('head', -40)
      poser(a, goal, .8) }
    else {
      const f = Math.max(-1, Math.min(1, v.y / 16)), low = S.airTime < 1.1 && !S.dive && sp < 14
      if (S.dive) {
        go('dive', .3)
        pitch = 128
        both('arm', 16, 0, 12)
        both('fore', -8)
        both('leg', 4)
        both('shin', 10)
        both('foot', 40)
        set('head', -34)
        poser(a, goal)
      }
      else if (low) {
        go('jump', .1)
        sampleClip(v.y > 0 ? 'NinjaJump_Start' : 'NinjaJump_Idle_Loop', v.y > 0 ? .5 + .5 * (1 - Math.min(1, v.y / 9)) : t / 2, goal)
      }
      else if (f > 0) {
        go('rise', .2)
        pitch = 10
        set('legL', -58 * f - 8)
        set('legR', 14)
        set('shinL', 86 * f + 10)
        set('shinR', 34)
        set('armL', -60 * f, 0, 34)
        set('armR', 34, 0, -38)
        both('fore', -34)
        set('head', -8)
        poser(a, goal)
      }
      else {
        go('fall', .35)
        pitch = 24 * -f
        const w = Math.sin(t * 7)
        set('armL', -34 + 12 * w, 0, 78 + 6 * w)
        set('armR', -34 - 12 * w, 0, -78 + 6 * w)
        both('fore', -26)
        set('legL', -36 + 6 * w)
        set('legR', 8 - 6 * w)
        set('shinL', 60)
        set('shinR', 42)
        set('head', 14)
        poser(a, goal)
      }
    }
    if (S.wave > 0 && S.mode === 'ground') {
      set('armR', -158, 0, -20)
      set('foreR', -22, 0, Math.sin(t * 10) * 24)
      poser(a, A)
      const k = Math.min(1, S.wave * 3)
      for (const j of ['upperarm_r', 'lowerarm_r', 'hand_r']) goal.q[JOINT[j]].slerp(A.q[JOINT[j]], k)
    }

    // Удар по мячу: нога махом вперёд, руки в противоход. Бросок: руки вверх. S.kick — сколько секунд осталось.
    if (S.kick > 0 && S.mode === 'ground') {
      const u = 1 - S.kick / .42, k = Math.min(1, u * 8, (1 - u) * 3), w = Math.sin(Math.min(1, u * 2.2) * 1.57)
      if (S.throwing) {
        both('arm', -168 + 26 * w, 0, 12)
        both('fore', -34 + 30 * w)
        both('hand', 20 * w)
      } else {
        set('legR', 26 - 92 * w, 0, -3)
        set('shinR', 62 - 56 * w)
        set('footR', 22)
        set('armL', -38 * w, 0, 22)
        set('armR', 30 * w, 0, -20)
        set('legL', -6, 0, 3)
        set('shinL', 16)
      }
      poser(a, A)
      for (const j of S.throwing ? ['upperarm_l', 'lowerarm_l', 'hand_l', 'upperarm_r', 'lowerarm_r', 'hand_r'] : ['thigh_r', 'calf_r', 'foot_r', 'thigh_l', 'calf_l', 'upperarm_l', 'upperarm_r']) goal.q[JOINT[j]].slerp(A.q[JOINT[j]], k)
    }

    fade = Math.min(1, fade + dt / fadeT)
    copyPose(cur, goal); if (fade < 1) { const k = 1 - fade * fade * (3 - 2 * fade); mixPose(cur, from, k) }
    first = false
    for (let i = 0; i < N; i++) bones[i].quaternion.copy(cur.q[i])
    // Кость root повёрнута на −90°, поэтому таз ставим через обратный поворот.
    tmp.set(cur.x * c.high, cur.y * c.high, cur.z * c.high).applyQuaternion(qi.copy(c.L[0]).invert()); bones[JOINT.pelvis].position.copy(tmp)

    const turn = Math.atan2(Math.sin(S.heading - lastHeading), Math.cos(S.heading - lastHeading)); lastHeading = S.heading
    bank += (Math.max(-1, Math.min(1, turn / Math.max(dt, .004) * .55)) - bank) * (1 - Math.exp(-5 * dt))
    bodyPitch += (pitch * D - bodyPitch) * (1 - Math.exp(-(S.mode === 'fly' ? 6 : 9) * dt))
    bodyRoll += (roll * D - bodyRoll) * (1 - Math.exp(-7 * dt))
    lift += (up - lift) * (1 - Math.exp(-14 * dt))
    if (spin) spin = Math.max(0, spin - dt / .62)
    const flip = spin ? (1 - spin) * (1 - spin) * (3 - 2 * (1 - spin)) * Math.PI * 2 : 0
    root.position.set(S.p.x, S.p.y, S.p.z); root.rotation.set(0, S.heading, 0)
    // Наклоняем вокруг таза, а не вокруг ступней.
    const mid = S.mode === 'ground' ? .1 : c.high
    body.rotation.set(bodyPitch + flip, 0, bodyRoll)
    body.position.set(0, mid + lift, 0).sub(tmp.set(0, mid, 0).applyEuler(body.rotation))
    root.updateMatrixWorld(true)
  }
  const qi = new THREE.Quaternion()
  return {
    root, mesh, look: uniforms, pose,
    landed(p) { landT = 0; power = Math.min(1, p / 22) },
    flip() { spin = 1 },
    play(name) { act = name; actT = 0 },
    get acting() { return act },
    hand(side, out) { return bones[JOINT[side > 0 ? 'middle_01_r' : 'middle_01_l']].getWorldPosition(out) },
    reset() { first = true; bodyPitch = bodyRoll = 0 }
  }
}
