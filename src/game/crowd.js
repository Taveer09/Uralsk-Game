// Толпа: много людей с настоящими анимациями. Все кадры запечены в текстуру, кости крутит видеокарта.
import * as THREE from 'three'
import { JOINT, bodyGeometry, bodyMaterial, charOf, clip, jointCount, newPose, sampleClip, solve } from './body.js'
import { calm, createPoser, relaxed } from './hero.js'
import { shared } from '../render/surface.js'

const KINDS = { hoodie: [1, 2], tee: [0, 1], shorts: [0, 1], girl: [0, 1], dress: [0, 1] }
const CLIPS = ['Walk_Loop', 'Walk_Formal_Loop', 'Jog_Fwd_Loop', 'Idle_Loop']

// Нога до педали: углы бедра и колена по положению стопы (две кости, одна плоскость).
function leg(dz, dy, a = .43, b = .455) {
  const l = Math.min(a + b - .004, Math.hypot(dz, dy)),
    k = Math.acos((a * a + b * b - l * l) / (2 * a * b)),
    h = Math.acos((a * a + l * l - b * b) / (2 * a * l)),
    dir = Math.atan2(dz, -dy)
  return [-(dir + h) * 180 / Math.PI, (Math.PI - k) * 180 / Math.PI]
}

function extra(char) {
  const P = createPoser(char), A = newPose(), B = newPose(), arms = ['upperarm_r', 'lowerarm_r', 'hand_r']
  return {
    Stand: { n: 24, at(u, o) { sampleClip('Idle_Loop', u, o); relaxed(P, o, A) } },
    // разговор: жестикулирует то одна рука, то другая; телефон у уха; руки сложены
    TalkR: { n: clip('Idle_Talking_Loop').n, at(u, o) { calm(P, 'Idle_Talking_Loop', u, o, A, B, .12, .72) } },
    TalkL: { n: clip('Idle_Talking_Loop').n, at(u, o) { calm(P, 'Idle_Talking_Loop', u, o, A, B, .66, .1) } },
    Phone: { n: clip('Idle_TalkingPhone_Loop').n, at(u, o) { calm(P, 'Idle_TalkingPhone_Loop', u, o, A, B, 1, 1, 1) } },
    Fold: { n: clip('Idle_FoldArms_Loop').n, at(u, o) { calm(P, 'Idle_FoldArms_Loop', u, o, A, B, 1, 1, 1) } },
    // машет рукой
    Wave: { n: 24, at(u, o) {
      relaxed(P, sampleClip('Idle_Loop', u, o), A)
      P({ armR: [-162, 0, -16], foreR: [-16, 0, Math.sin(u * Math.PI * 4) * 28] }, A)
      for (const j of arms) o.q[JOINT[j]].copy(A.q[JOINT[j]])
    } },
    // удар по мячу: мах ногой, руки в противоход
    Kick: { n: 16, at(u, o) {
      relaxed(P, sampleClip('Idle_Loop', 0, o), A)
      const w = Math.sin(Math.min(1, u * 2.2) * 1.57)
      P({ legR: [26 - 92 * w, 0, -3], shinR: [62 - 56 * w], footR: [22], armL: [-38 * w, 0, 22], armR: [30 * w, 0, -20], legL: [-6, 0, 3], shinL: [16], spine: [6] }, A)
      for (const j of [...arms, 'upperarm_l', 'thigh_l', 'calf_l', 'thigh_r', 'calf_r', 'foot_r', 'spine_01']) o.q[JOINT[j]].copy(A.q[JOINT[j]])
    } },
    // смотрит вверх и показывает рукой
    Point: { n: 24, at(u, o) {
      relaxed(P, sampleClip('Idle_Loop', u, o), A)
      P({ chest: [-6], head: [-30 + Math.sin(u * 6.283) * 3], armR: [-128 + Math.sin(u * 6.283) * 5, 0, -8], foreR: [-8] }, A)
      for (const j of [...arms, 'Head', 'spine_03']) o.q[JOINT[j]].copy(A.q[JOINT[j]])
    } },
    Moto: { n: 1, at(u, o) {
      P({ hips: [14], spine: [10], chest: [6], head: [-24], armL: [-68, 8, 10], armR: [-68, -8, -10], foreL: [-26], foreR: [-26], legL: [-88, 14, 6],
        legR: [-88, -14, -6], shinL: [98], shinR: [98] }, o)
      o.y = .8
    } },
    Bike: { n: 24, at(u, o) {
      const f = q => leg(.14 + Math.sin(q) * .17, -.62 - Math.cos(q) * .17), l = f(u * 6.283), r = f(u * 6.283 + Math.PI), h = 16
      P({ hips: [h], spine: [12], chest: [6], head: [-26], armL: [-72, 4, 6], armR: [-72, -4, -6], foreL: [-14], foreR: [-14], legL: [l[0] - h, 4],
        shinL: [l[1]], legR: [r[0] - h, -4], shinR: [r[1]], footL: [-8], footR: [-8] }, o)
      o.y = 1.0
    } }
  }
}

function bake() {
  const J = jointCount(), rows = {}, list = []
  for (const c of ['m', 'f']) {
    for (const k of CLIPS) {
      rows[c + k] = [list.length, clip(k).n]
      for (let i = 0; i < clip(k).n; i++) list.push([c, o => sampleClip(k, i / clip(k).n, o)])
    }
    for (const [k, e] of Object.entries(extra(c))) {
      rows[c + k] = [list.length, e.n]
      for (let i = 0; i < e.n; i++) list.push([c, o => e.at(i / e.n, o)])
    }
  }
  const W = J * 3, data = new Float32Array(W * list.length * 4), pose = newPose(), G = Array.from({ length: J }, () => new THREE.Matrix4())
  list.forEach(([c, f], y) => {
    f(pose); solve(c, pose, G); const inv = charOf(c).inv
    for (let j = 0; j < J; j++) {
      const e = G[j].multiply(inv[j]).elements, o = (y * W + j * 3) * 4
      for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) data[o + r * 4 + k] = e[k * 4 + r]
    }
  })
  const t = new THREE.DataTexture(data, W, list.length, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true
  return { t, rows }
}

const SKIN = /* glsl */`
attribute vec4 skinIndex,skinWeight; attribute vec4 iPose; uniform highp sampler2D uBones;
mat4 boneAt(int j,int row){ vec4 a=texelFetch(uBones,ivec2(j*3,row),0),b=texelFetch(uBones,ivec2(j*3+1,row),0),c=texelFetch(uBones,ivec2(j*3+2,row),0); return mat4(a.x,b.x,c.x,0.,a.y,b.y,c.y,0.,a.z,b.z,c.z,0.,a.w,b.w,c.w,1.); }
mat4 skinMat(){ mat4 m=mat4(0.); int A=int(iPose.x),B=int(iPose.y); for(int i=0;i<4;i++){ float w=skinWeight[i]; if(w>.003){ int j=int(skinIndex[i]+.5); m+=w*(boneAt(j,A)*(1.-iPose.z)+boneAt(j,B)*iPose.z); } } return m; }`
const TONES = ['Top', 'Low', 'Skin', 'Hair', 'Shoe', 'Acc']
const VAR = TONES.map(t => `varying vec3 c${t};`).join('') + 'varying float cKind;'

export function createCrowd(max = 170) {
  const group = new THREE.Group(), { t, rows } = bake(), uBones = { value: t }, sets = {}
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide })
  depth.onBeforeCompile = s => {
    Object.assign(s.uniforms, shared, { uBones })
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${SKIN}`).replace('#include <begin_vertex>',
      '#include <begin_vertex>\ntransformed=(skinMat()*vec4(transformed,1.)).xyz;')
  }
  depth.customProgramCacheKey = () => 'crowd-depth'
  const mats = {}
  for (const c of ['m', 'f']) mats[c] = bodyMaterial(c, {
    uniforms: { uBones }, vertexPars: `${SKIN}\nattribute vec3 iTa,iTb; vec3 unpack(float v){ vec3 c=vec3(floor(v/65536.),floor(mod(v,65536.)/256.),mod(v,256.))/255.; return c*c; } ${VAR}`,
    vertex: `mat4 skM=skinMat(); objectNormal=mat3(skM)*objectNormal; cTop=unpack(iTa.x); cLow=unpack(iTa.y); cSkin=unpack(iTa.z); cHair=unpack(iTb.x); cShoe=unpack(iTb.y); cAcc=unpack(iTb.z); cKind=iPose.w;`, begin: 'transformed=(skM*vec4(transformed,1.)).xyz;', pars: VAR, whole: true, fade: [.75, 1.45]
  })
  for (const [k, lods] of Object.entries(KINDS)) sets[k] = lods.map((l, i) => {
    const geo = bodyGeometry(k, l),
      m = new THREE.InstancedMesh(geo, mats[geo.userData.char], max),
      at = (n, s) => {
        const a = new THREE.InstancedBufferAttribute(new Float32Array(max * s), s)
        a.setUsage(THREE.DynamicDrawUsage)
        geo.setAttribute(n, a)
        return a
      }
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    m.customDepthMaterial = depth
    m.castShadow = true
    m.receiveShadow = i === 0
    m.frustumCulled = false
    m.count = 0
    group.add(m)
    return { m, pose: at('iPose', 4), ta: at('iTa', 3), tb: at('iTb', 3), n: 0 }
  })
  const charKind = { hoodie: 'm', tee: 'm', shorts: 'm', girl: 'f', dress: 'f' }
  return {
    group, rows,
    begin() { for (const s of Object.values(sets)) for (const q of s) q.n = 0 },
    // look: { kind, style, c: 6 упакованных цветов }; clip a в момент u (0..1), при переходе mix — доля клипа b.
    put(look, M, far, a, u, b, ub, mix) {
      const s = sets[look.kind][far ? 1 : 0], i = s.n; if (i >= max) return
      const c = charKind[look.kind], A = rows[c + a], f = (u - Math.floor(u)) * A[1]
      let r0 = A[0] + Math.floor(f) % A[1], r1 = A[0] + (Math.floor(f) + 1) % A[1], k = f - Math.floor(f)
      if (b && mix > .01) {
        const Bq = rows[c + b]
        r0 = A[0] + Math.round(f) % A[1]
        r1 = Bq[0] + Math.floor((ub - Math.floor(ub)) * Bq[1]) % Bq[1]
        k = mix
      }
      s.n++; M.toArray(s.m.instanceMatrix.array, i * 16); s.pose.setXYZW(i, r0, r1, k, look.style)
      s.ta.setXYZ(i, look.c[0], look.c[1], look.c[2]); s.tb.setXYZ(i, look.c[3], look.c[4], look.c[5])
    },
    end() {
      for (const s of Object.values(sets)) for (const q of s) {
        q.m.count = q.n
        q.m.visible = q.n > 0
        if (q.n) { q.m.instanceMatrix.needsUpdate = q.pose.needsUpdate = q.ta.needsUpdate = q.tb.needsUpdate = true }
      }
    }
  }
}

// ---------- случайная внешность ----------
const col = new THREE.Color(), pick = a => a[Math.random() * a.length | 0]
const TOP = ['#8f3a34', '#34506e', '#c9b27a', '#4a6b52', '#d8d4ca', '#e9e7e1', '#23262b', '#7a7f86', '#9c6b4a', '#5a7f92', '#b9838a', '#2f3a34', '#c7cbd0', '#6d5a78'],
  LOW = ['#2b3850', '#3b4a66', '#24272c', '#5a5348', '#55657e', '#8a8374'],
  SHORT = ['#4a4f45', '#2b2f38', '#8a7f66', '#50617a'],
  DRESS = ['#a34a4a', '#34567a', '#d9c7a0', '#4f7a66', '#e6dfd2', '#2c2f3a', '#b0708a', '#c98f4a']
const SKINS = ['#e6d3c6', '#dcc3b0', '#cfae96', '#ecdccf', '#d6b8a2'],
  HAIR = ['#14100e', '#1c1512', '#241812', '#0f0e10', '#3a2618', '#5d4630', '#8a8580'],
  SHOE = ['#26282c', '#d9d7d2', '#5a4a3a', '#38424e', '#8a3a34']
export function randomLook(kind = pick(['tee', 'tee', 'tee', 'shorts', 'hoodie', 'girl', 'girl', 'dress', 'dress']), wear = {}) {
  const female = kind === 'girl' || kind === 'dress',
    hair = female ? pick(HAIR.slice(0, 6)) : pick(HAIR),
    list = [kind === 'dress' ? pick(DRESS) : pick(TOP), kind === 'shorts' ? pick(SHORT) : kind === 'dress' ? pick(DRESS) : pick(LOW), pick(SKINS),
      hair, pick(SHOE), pick(['#e8e4da', '#23262b', '#b8433a', '#d8b25a', '#3a5a7a'])]
  if (kind === 'dress') list[1] = list[0]
  for (const i in wear) list[i] = wear[i]
  // Цвет упакован в одно число (корень из яркости, по 8 бит на канал).
  const e = v => Math.round(Math.sqrt(v) * 255), c = list.map(h => { col.set(h); return e(col.r) * 65536 + e(col.g) * 256 + e(col.b) })
  return { kind, c, style: kind === 'hoodie' ? 1 : kind === 'dress' ? pick([5, 6, 6]) : pick([2, 3, 4, 5, 5, 5]), female,
    tall: female ? .93 + Math.random() * .06 : .97 + Math.random() * .08 }
}
