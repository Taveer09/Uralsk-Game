// Люди: тела, одежда, скелет и анимации из people.pack (собирает tools/build-people.mjs).
import * as THREE from 'three'
import { files } from '../files.js'
import skinM from '../data/skin-m.jpg'
import skinF from '../data/skin-f.jpg'
import { nearFade, patch } from '../render/surface.js'

let H, B
export const JOINT = {}
const maps = {}
export async function loadBodies() {
  B = await files.people
  const n = new DataView(B).getUint32(0, true); H = JSON.parse(new TextDecoder().decode(new Uint8Array(B, 4, n))); H.at = 4 + n
  H.joints.forEach((j, i) => { JOINT[j] = i })
  await Promise.all([['m', skinM], ['f', skinF]].map(async ([k, u]) => {
    const t = await new THREE.TextureLoader().loadAsync(u)
    t.flipY = false
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 4
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    maps[k] = t
  }))
  for (const c of Object.values(H.clips)) {
    c.Q = new Int16Array(B, H.at + c.q, c.n * H.joints.length * 3)
    c.T = new Int16Array(B, H.at + c.t, c.n * 3)
  }
  for (const [k, c] of Object.entries(H.chars)) restOf(c, k)
}
export const clip = name => H.clips[name]
export const jointCount = () => H.joints.length

const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), va = new THREE.Vector3()
function restOf(c) {
  const n = H.joints.length; c.G = []; c.P = []; c.L = []; c.O = []
  for (let i = 0; i < n; i++) {
    const p = H.parent[i]; c.L[i] = new THREE.Quaternion().fromArray(c.q, i * 4); c.O[i] = new THREE.Vector3().fromArray(c.t, i * 3)
    c.G[i] = p < 0 ? c.L[i].clone() : c.G[p].clone().multiply(c.L[i])
    c.P[i] = p < 0 ? c.O[i].clone() : c.O[i].clone().applyQuaternion(c.G[p]).add(c.P[p])
  }
  c.inv = c.G.map((g, i) => new THREE.Matrix4().compose(c.P[i], g, new THREE.Vector3(1, 1, 1)).invert())
  c.high = c.P[JOINT.pelvis].y
}
export const charOf = k => H.chars[k]
export const parentOf = i => H.parent[i]

export function bodyGeometry(name, lod = 0) {
  const m = H.meshes[name],
    n = m.n,
    P = new Int16Array(B, H.at + m.p, n * 4),
    N = new Int8Array(B, H.at + m.nor, n * 4),
    g = new THREE.BufferGeometry(),
    pos = new Float32Array(n * 3),
    part = new Uint8Array(n),
    nor = new Int8Array(n * 3)
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) { pos[i * 3 + c] = P[i * 4 + c] / 16000; nor[i * 3 + c] = N[i * 4 + c] }
    part[i] = P[i * 4 + 3]
  }
  // Одежда в слоях: пояс брюк прячем под верх, а резинку ворота выводим наружу, иначе слои протыкают друг друга.
  const shift = (i, k) => { for (let c = 0; c < 3; c++) pos[i * 3 + c] += nor[i * 3 + c] / 127 * k }
  for (let i = 0; i < n; i++) if (part[i] === 5) shift(i, .004)
  if (!/dress/.test(name)) for (let i = 0; i < n; i++) {
    const y = pos[i * 3 + 1]
    if (part[i] === 2 && y > .9) shift(i, -.014 * Math.min(1, (y - .9) / .05)); else if (part[i] === 7 && y > 1.38) shift(i, .009)
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true))
  g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(B, H.at + m.uv, n * 2), 2, true))
  g.setAttribute('aPart', new THREE.BufferAttribute(part, 1))
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(B, H.at + m.j, n * 4), 4))
  g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(B, H.at + m.w, n * 4), 4, true))
  const [o, c] = m.lods[lod]; let index = new Uint16Array(B, H.at + o, c); g.userData.char = m.char
  if (!/dress/.test(name)) {
    // Брюки под футболкой не видны: выбрасываем их, ориентируясь на край верха со всех сторон.
    const SEC = 14,
      hem = new Float32Array(SEC).fill(9),
      sec = i => Math.floor((Math.atan2(pos[i * 3], pos[i * 3 + 2] + .03) / 6.2832 + .5) * SEC) % SEC
    for (let i = 0; i < n; i++) if (part[i] === 1 && Math.abs(pos[i * 3]) < .24) { const k = sec(i); hem[k] = Math.min(hem[k], pos[i * 3 + 1]) }
    const hid = i => part[i] === 2 && pos[i * 3 + 1] > hem[sec(i)] + .035, keep = []
    for (let i = 0; i < c; i += 3) { const [x, y, z] = [index[i], index[i + 1], index[i + 2]]; if (!(hid(x) && hid(y) && hid(z))) keep.push(x, y, z) }
    index = Uint16Array.from(keep)
  }
  g.setIndex(new THREE.BufferAttribute(index, 1))
  return g
}

// ---------- поза: локальные повороты всех костей и положение таза ----------
export function newPose() { return { q: Array.from({ length: H.joints.length }, () => new THREE.Quaternion()), y: 1, x: 0, z: 0 } }
export function copyPose(a, b) { for (let i = 0; i < a.q.length; i++) a.q[i].copy(b.q[i]); a.x = b.x; a.y = b.y; a.z = b.z; return a }
export function mixPose(a, b, t) {
  if (t <= 0) return a
  for (let i = 0; i < a.q.length; i++) a.q[i].slerp(b.q[i], t)
  a.x += (b.x - a.x) * t
  a.y += (b.y - a.y) * t
  a.z += (b.z - a.z) * t
  return a
}
const read = (Q, o, q) => {
  const x = Q[o] / 32767, y = Q[o + 1] / 32767, z = Q[o + 2] / 32767
  return q.set(x, y, z, Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z)))
}
// u — доля клипа 0..1. Положение таза хранится в осях корня: вверх там −z... поэтому переводим сразу.
export function sampleClip(name, u, out) {
  const c = H.clips[name],
    J = H.joints.length,
    f = c.loop ? (u - Math.floor(u)) * c.n : Math.min(c.n - 1, Math.max(0, u) * (c.n - 1)),
    a = Math.floor(f) % c.n,
    b = c.loop ? (a + 1) % c.n : Math.min(c.n - 1, a + 1),
    t = f - Math.floor(f)
  for (let i = 0; i < J; i++) { read(c.Q, (a * J + i) * 3, qa); read(c.Q, (b * J + i) * 3, qb); out.q[i].slerpQuaternions(qa, qb, t) }
  const T = c.T, l = k => (T[a * 3 + k] + (T[b * 3 + k] - T[a * 3 + k]) * t) / 16000
  va.set(l(0), l(1), l(2)).applyQuaternion(H.chars.m.L[0]); out.x = va.x; out.y = va.y; out.z = va.z
  return out
}
// Мировые матрицы костей (без перемещения самого человека) → out: Matrix4[].
const S1 = new THREE.Vector3(1, 1, 1), GQ = [], GP = []
export function solve(char, pose, out) {
  const c = H.chars[char]
  for (let i = 0; i < pose.q.length; i++) {
    const p = H.parent[i], g = GQ[i] ??= new THREE.Quaternion(), w = GP[i] ??= new THREE.Vector3()
    if (p < 0) { g.copy(pose.q[i]); w.copy(c.O[i]) } else { g.copy(GQ[p]).multiply(pose.q[i]); w.copy(c.O[i]).applyQuaternion(GQ[p]).add(GP[p]) }
    if (i === JOINT.pelvis) w.set(pose.x * c.high, pose.y * c.high, pose.z * c.high)
    out[i].compose(w, g, S1)
  }
  return out
}

// ---------- ткань, кожа, волосы ----------
const LOOK = /* glsl */`
  float pt=floor(vPart+.5); vec3 rp=vRest; vec3 nR=texture2D(uNoise,rp.xy*1.3+rp.z*.9).rgb;
  // Плетение ткани тоньше пикселя превращаем в ровный тон, иначе идёт рябь.
  float wv=pt<1.5?rp.x*210.+rp.y*90.:(rp.x+rp.y)*230., weave=mix(step(.5,fract(wv)),.5,smoothstep(.12,.42,fwidth(wv)));
  if(pt<.5){ vec3 k=texture2D(uSkinMap,vUvB).rgb; diffuseColor.rgb=mix(vec3(dot(k,vec3(.3,.59,.11))),k,.72)*cSkin*1.5; }
  else if(pt<1.5){ vec3 c=cTop; float ax=abs(rp.x);
    c*=.93+.07*weave;
    if(cKind>.5&&cKind<1.5){ // худи: карман-кенгуру, шнурки, швы рукавов
      float py=rp.y, pk=.115+.035*smoothstep(1.12,1.0,py); if(rp.z>.03&&py<1.135&&py>.965){ float e=min(abs(ax-pk),min(abs(py-1.135)+step(pk,ax),abs(py-.965)+step(pk,ax))); c*=1.-.45*smoothstep(.007,.002,e); if(ax<pk) c*=.95; }
      if(rp.z>.05&&abs(ax-.035)<.0035&&py>1.27&&py<1.45) c=vec3(.62);
      c*=1.-.3*smoothstep(.006,.0,abs(ax-.19))*step(1.3,py); }
    else if(cKind>1.5){ // футболка с простым рисунком: полоса или круг
      if(cKind<2.5){ float s=smoothstep(.0,.004,.045-abs(rp.y-1.27)); c=mix(c,cAcc,s); }
      else if(cKind<3.5){ float s=step(.5,fract(rp.y*13.)); c=mix(c,cAcc,s*.9); }
      else if(cKind<4.5&&rp.z>.0){ float d=length(vec2(rp.x,rp.y-1.29)); c=mix(c,cAcc,smoothstep(.075,.07,d)*smoothstep(.03,.036,abs(d-.045)+.02)); }
      else if(cKind>5.5){ float d=fract(dot(floor(rp*28.),vec3(.37,.71,.53))*3.7); vec3 g=fract(rp*28.)-.5; c=mix(c,cAcc,step(.35,d)*smoothstep(.3,.24,length(g))); } }
    diffuseColor.rgb=c; }
  else if(pt<2.5){ vec3 c=cLow; float ax=abs(rp.x);
    if(cKind>5.5&&cKind<6.5){ float d=fract(dot(floor(rp*28.),vec3(.37,.71,.53))*3.7); vec3 g=fract(rp*28.)-.5; c=mix(cTop,cAcc,step(.35,d)*smoothstep(.3,.24,length(g))); }
    else { // джинсы: диагональное плетение, потёртости на бёдрах и коленях, швы
      c*=.86+.28*weave; float wear=smoothstep(-.02,.07,rp.z)*(smoothstep(.95,.75,rp.y)*smoothstep(.45,.6,rp.y)); c=mix(c,c*1.7+.03,wear*.5*(.5+nR.g));
      c*=1.-.35*smoothstep(.005,.0,abs(rp.z+.03))*step(.13,ax); c*=1.-.3*smoothstep(.012,.0,abs(rp.y-.075)); }
    diffuseColor.rgb=c; }
  else if(pt<3.5){ vec3 c=cShoe; if(rp.z>.0&&rp.z<.085&&abs(abs(rp.x)-.108)<.017&&fract(rp.z*62.)<.45) c=mix(vec3(.85),cShoe,.15); c*=.9+.2*step(.052,rp.y); diffuseColor.rgb=c; }
  else if(pt<4.5) diffuseColor.rgb=vec3(.72,.71,.68)*(rp.y<.006?.35:1.);
  else if(pt<5.5){ float s=texture2D(uNoise,vec2(vUvB.x*9.,vUvB.y*.6)).r; diffuseColor.rgb=cHair*(.55+.9*s); glossV=.18; }
  else if(pt<6.5){ float r=length(vUvB-.5)*2.; vec3 c=mix(vec3(.72,.69,.66),vec3(.13,.065,.03),smoothstep(.50,.46,r)); c=mix(c,vec3(.008),smoothstep(.22,.19,r)); diffuseColor.rgb=c; glossV=.6; shineV=.5; }
  else if(pt<7.5) diffuseColor.rgb=cTop*(.72+.28*step(.5,fract((abs(rp.x)<.25?atan(rp.x,rp.z)*18.:atan(rp.y-1.456,rp.z+.07)*9.))));
  else diffuseColor.rgb=cHair*.6;`
// Складки на ткани: рельеф задан в координатах самой одежды, поэтому не плывёт при ходьбе и верно ловит свет с любой стороны.
const FOLDS = `if(pt>.5&&pt<2.5){ vec3 q=vRest; float away=smoothstep(14.,5.,length(vViewPosition)), slack=pt<1.5?.55+.9*smoothstep(1.16,1.0,q.y)+.8*smoothstep(.2,.42,abs(q.x)):.5+1.1*smoothstep(.12,.02,abs(q.y-.5))+1.3*smoothstep(.22,.08,q.y);
    vec2 fq=pt<1.5?vec2(q.x*1.1+q.y*.35+q.z*.8,q.y*.95-abs(q.x)*.5):vec2(q.x*.7+q.z*.7,q.y*1.25+q.z*.5);
    float fh=(texture2D(uNoise,fq*.42).g*.8+texture2D(uNoise,fq.yx*.9+.3).g*.2)*.011*slack*away;
    vec3 dpx=dFdx(-vViewPosition), dpy=dFdy(-vViewPosition), r1=cross(dpy,normal), r2=cross(normal,dpx); float det=dot(dpx,r1);
    normal=normalize(abs(det)*normal-sign(det)*(dFdx(fh)*r1+dFdy(fh)*r2)*1.6); }`
const SKIN = 'if(pt<.5||pt>7.5){ float w=dot(normalize(vWN),uSun)*.5+.5; outgoingLight+=diffuseColor.rgb*uSunCol*vec3(.30,.09,.05)*w*w*.16; } { vec3 vd=normalize(cameraPosition-vW); outgoingLight+=diffuseColor.rgb*uHor*pow(clamp(1.-dot(vd,normalize(vWN)),0.,1.),3.)*.35; }'

const VARS = 'varying float vPart; varying vec3 vRest; varying vec2 vUvB;'
// uniforms: { cTop, cLow, cSkin, cHair, cShoe, cAcc, cKind } — для героя; у толпы те же имена приходят из атрибутов.
export function bodyMaterial(char, { uniforms = {}, vertexPars = '', vertex = '', begin = '', pars = '', fade = [.95, 1.3], whole = false } = {}) {
  return patch(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, alphaToCoverage: true }), {
    grain: 0, scale: 1.1, uniforms: { uSkinMap: { value: maps[char] }, ...uniforms },
    vertexPars: `attribute float aPart; ${VARS} ${whole ? 'varying float vNear;' : ''}\n${vertexPars}`, vertex: `vPart=aPart; vRest=position; vUvB=uv; ${whole ? 'vec3 io=(modelMatrix*instanceMatrix[3]).xyz; vNear=distance(cameraPosition,vec3(io.x,clamp(cameraPosition.y,io.y+.2,io.y+1.7),io.z));' : ''}\n${vertex}`, begin,
    fragmentPars: `uniform sampler2D uSkinMap; ${VARS} ${whole ? 'varying float vNear;' : ''}\n${pars}`, color: (whole ? nearFade(...fade, 'vNear') : nearFade(...fade)) + LOOK, normal: FOLDS, glow: SKIN
  })
}
