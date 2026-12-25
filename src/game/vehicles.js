// Транспорт: формы машин считаются кодом по плавным сечениям, марки и логотипы не используются.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { nearFade, shared, surface, LINE } from '../render/surface.js'
import { tint } from '../world/props.js'

// Плавная кривая по точкам без выбросов.
function curve(pts) {
  const n = pts.length, d = [], m = []
  for (let i = 0; i + 1 < n; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]))
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]))
  return x => {
    let i = 0
    while (i < n - 2 && x > pts[i + 1][0]) i++
    const h = pts[i + 1][0] - pts[i][0], t = Math.max(0, Math.min(1, (x - pts[i][0]) / h)), a = t * t, b = a * t
    return (2 * b - 3 * a + 1) * pts[i][1] + (b - 2 * a + t) * h * m[i] + (3 * a - 2 * b) * pts[i + 1][1] + (b - a) * h * m[i + 1]
  }
}

const MODELS = {
  sedan: {
    len: 2.3, wheel: [1.4, -1.36, .325], track: .775, wind: [.46, 1.16], rear: [-1.62, -1.0], doors: [1.0, .02, -.98], cabin: [1.02, -1.42],
      lamp: [.60, .735, .46], tail: [.80, .955, .42], grille: .40, sill: .27, pipes: [-.5],
    y0: [[-2.3, .42], [-2.1, .29], [-1.7, .23], [1.7, .21], [2.1, .22], [2.3, .32]], w: [[-2.3, .75], [-2.15, .83], [-1.7, .885], [-.8, .905],
      [.6, .905], [1.5, .895], [2.0, .86], [2.2, .80], [2.3, .70]],
    yb: [[-2.3, .90], [-2.2, 1.0], [-1.8, 1.03], [-1, 1.0], [0, .965], [.9, .935], [1.4, .88], [1.9, .795], [2.15, .73],
      [2.3, .62]], yr: [[-2.3, .9], [-2.2, 1.02], [-1.8, 1.055], [-1.62, 1.09], [-1.0, 1.37], [-.45, 1.45], [.05, 1.455], [.46, 1.38], [1.16, .97],
        [1.4, .9], [2.3, .6]], wr: [[-2.3, .62], [-1.7, .72], [-1, .6], [0, .605], [.46, .6], [1.16, .72], [2, .68], [2.3, .55]]
  },
  suv: {
    len: 2.35, wheel: [1.42, -1.4, .385], track: .81, wind: [.62, 1.12], rear: [-2.22, -1.98], doors: [1.02, .05, -.95], cabin: [1.0, -1.98],
      lamp: [.80, .95, .46], tail: [.86, 1.2, .62], grille: .5, sill: .42, pipes: [.52],
    y0: [[-2.35, .55], [-2.15, .42], [-1.7, .36], [1.7, .34], [2.1, .36], [2.35, .48]], w: [[-2.35, .84], [-2.2, .9], [-1.7, .945], [0, .95],
      [1.6, .945], [2.1, .92], [2.25, .88], [2.35, .80]],
    yb: [[-2.35, 1.1], [-2.2, 1.16], [-1.5, 1.16], [0, 1.13], [1.0, 1.1], [1.5, 1.08], [2.0, 1.03], [2.2, .97],
      [2.35, .84]], yr: [[-2.35, 1.12], [-2.24, 1.2], [-1.98, 1.62], [-1.5, 1.73], [-.6, 1.77], [.2, 1.76], [.62, 1.68], [1.12, 1.15], [1.5, 1.1],
        [2.35, .8]], wr: [[-2.35, .7], [-2, .68], [0, .7], [.62, .69], [1.12, .8], [2, .78], [2.35, .7]]
  },
  sport: {
    len: 2.2, wheel: [1.32, -1.24, .335], track: .83, wind: [.18, 1.0], rear: [-1.55, -.62], doors: [.86, -.42, -9], cabin: [.9, -.95],
      lamp: [.52, .62, .5], tail: [.70, .785, .3], grille: .3, sill: .2, pipes: [-.42, -.33, .33, .42],
    y0: [[-2.2, .36], [-2.0, .22], [-1.6, .15], [1.6, .14], [2.0, .15], [2.2, .22]], w: [[-2.2, .82], [-2.0, .91], [-1.3, .955], [-.4, .92],
      [.5, .92], [1.3, .95], [1.9, .9], [2.1, .8], [2.2, .66]],
    yb: [[-2.2, .8], [-2.05, .88], [-1.4, .9], [-.4, .84], [.5, .8], [1.2, .79], [1.7, .68], [2.05, .56],
      [2.2, .46]], yr: [[-2.2, .8], [-2.05, .9], [-1.55, .94], [-.62, 1.17], [-.2, 1.22], [.18, 1.18], [1.0, .82], [1.3, .8],
        [2.2, .45]], wr: [[-2.2, .6], [-1.5, .62], [-.5, .52], [.18, .53], [1.0, .72], [2, .7], [2.2, .55]]
  }
}

function shell(m, N = 60) {
  const F = Object.fromEntries(['y0', 'w', 'yb', 'yr', 'wr'].map(k => [k, curve(m[k])])), Z = [], K = 15
  for (let i = 0; i <= N; i++) { const t = i / N * 2 - 1; Z.push(Math.sign(t) * (1 - Math.pow(1 - Math.abs(t), 1.35)) * m.len) }
  const pos = [], sec = [], idx = [], cols = K * 2 - 1
  const section = (z, flat) => {
    const w = F.w(z),
      y0 = F.y0(z),
      yb = F.yb(z),
      yr = Math.max(F.yr(z), yb + .018),
      wr = Math.min(F.wr(z), w * .9),
      ym = y0 + (yb - y0) * .52,
      side = t => [w * .905 + (wr - w * .905) * (t + .06 * Math.sin(t * Math.PI)), yb + (yr - .035 - yb) * t]
    const P = [[0, y0], [w * .84, y0], [w * .95, y0 + .05], [w * .992, y0 + .15], [w * 1.0, ym], [w * .985, yb - .1], [w * .962, yb - .035],
      [w * .92, yb], side(.1), side(.4), side(.72), side(1), [wr * .9, yr - .006], [wr * .55, yr + .012], [0, yr + .018]]
    for (let j = -(K - 1); j < K; j++) {
      const k = Math.abs(j),
        s = j < 0 ? -1 : 1,
        x = P[k][0] * (flat ? 0 : 1) * s,
        e = Math.max(0, Math.min(1, (Math.abs(z) - m.len + .7) / .7)),
        q = P[k][0] / w
      // нос и корма скруглены в плане
      pos.push(x, P[k][1], z - Math.sign(z) * e * e * .2 * q * q * (flat ? 0 : 1)); sec.push(k, yr - yb, z)
    }
  }
  section(-m.len, true); for (const z of Z) section(z); section(m.len, true)
  const rows = Z.length + 2
  for (let i = 0; i + 1 < rows; i++) for (let j = 0; j + 1 < cols; j++) {
    const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1
    idx.push(a, b, c, b, d, c)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aSec', new THREE.Float32BufferAttribute(sec, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  // Нос и корма сходятся в вертикальную линию: без правки нормалей там виден шов.
  const nn = g.attributes.normal, v3 = new THREE.Vector3()
  for (let i = 0; i < rows; i++) {
    const t = i === 0 || i === rows - 1 ? 1 : i === 1 || i === rows - 2 ? .72 : i === 2 || i === rows - 3 ? .25 : 0
    if (!t) continue
    const s = i < rows / 2 ? -1 : 1
    for (let j = 0; j < cols; j++) {
      const n = i * cols + j
      v3.fromBufferAttribute(nn, n).lerp(new THREE.Vector3(t === 1 ? 0 : v3.x, .06, s), t).normalize()
      nn.setXYZ(n, v3.x, v3.y, v3.z)
    }
  }
  // Торцы: собственные нормали, чтобы бампер не «сдувался».
  const parts = [g.toNonIndexed()]
  const plain = (geo, x, y, z, code) => {
    geo.translate(x, y, z)
    geo.deleteAttribute('uv')
    const q = geo.index ? geo.toNonIndexed() : geo, n = q.attributes.position.count, a = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) a[i * 3] = code
    q.setAttribute('aSec', new THREE.BufferAttribute(a, 3))
    parts.push(q)
  }
  const [zf, zr, r] = m.wheel
  for (const z of [zf, zr]) for (const s of [1, -1]) {
    const c = new THREE.CylinderGeometry(r * 1.17, r * 1.17, .34, 18, 1, false)
    c.rotateZ(Math.PI / 2)
    plain(c, s * (m.track - .16), r + .01, z, -1)
  }
  for (const s of [1, -1]) {
    const g2 = new THREE.SphereGeometry(.1, 10, 8)
    g2.scale(1, .72, .62)
    plain(g2, s * (F.w(m.doors[0]) + .085), F.yb(m.doors[0]) + .09, m.doors[0] - .08, -2)
    const arm = new THREE.BoxGeometry(.12, .025, .05)
    plain(arm, s * (F.w(m.doors[0]) + .01), F.yb(m.doors[0]) + .05, m.doors[0] - .08, -1)
  }
  for (const s of m.pipes) {
    const c = new THREE.CylinderGeometry(.03, .03, .14, 12)
    c.rotateX(Math.PI / 2)
    plain(c, s, F.y0(-m.len + .2) + .045, -m.len + .17, -3)
  }
  const fin = new THREE.ConeGeometry(.05, .055, 4); fin.scale(.3, 1, 1.7); plain(fin, 0, F.yr(m.rear[1] + .12) + .034, m.rear[1] + .12, -1)
  return mergeGeometries(parts)
}
const f = v => v < 0 ? `(${v.toFixed(3)})` : v.toFixed(3)
// Номера: казахстанский образец, 07 — Западно-Казахстанская область. Сочетания случайные.
export const PLATES = 32
function plateTexture() {
  const W = 256, H = 64, c = document.createElement('canvas')
  c.width = W * 2
  c.height = H * PLATES / 2
  const g = c.getContext('2d'),
    ABC = 'ABCDEFHKLMNOPRSTUVXYZ',
    rnd = n => { const s = Math.sin(n * 78.233 + 4.1) * 43758.5453; return s - Math.floor(s) }
  g.textBaseline = 'middle'; g.textAlign = 'center'
  for (let i = 0; i < PLATES; i++) {
    const x = i % 2 * W,
      y = (i >> 1) * H,
      num = i ? String(100 + Math.floor(rnd(i) * 899)) : '007',
      abc = i ? [1, 2, 3].map(k => ABC[Math.floor(rnd(i * 7 + k * 3.3) * ABC.length)]).join('') : 'URA'
    g.fillStyle = '#15171a'; g.fillRect(x, y, W, H); g.fillStyle = '#eceae4'; g.fillRect(x + 4, y + 5, W - 8, H - 10)
    g.fillStyle = '#2aa3b8'; g.fillRect(x + 9, y + 12, 25, 17); g.fillStyle = '#f0c63c'; g.beginPath(); g.arc(x + 21.5, y + 20.5, 5, 0, 7); g.fill()
    g.fillStyle = '#15171a'; g.font = '700 17px Arial, sans-serif'; g.fillText('KZ', x + 21.5, y + 42)
    g.font = '700 44px "DIN Condensed", "Arial Narrow", Arial, sans-serif'
    g.fillText(num, x + 72, y + 35, 64)
    g.fillText(abc, x + 148, y + 35, 74)
    g.fillRect(x + 193, y + 5, 3, H - 10)
    g.fillText('07', x + 222, y + 35, 44)
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t
}
let plates = null
function carMaterial(m) {
  const [zf, zr, r] = m.wheel, L = m.len
  return surface({ side: THREE.DoubleSide, alphaToCoverage: true, grain: .03, scale: .6 }, {
    uniforms: { uPlates: { value: plates ??= plateTexture() } },
    vertexPars: 'attribute vec3 aSec; attribute vec4 iFx; varying vec3 vSec; varying vec3 vRest; varying vec4 vFx;', vertex: 'vSec=aSec; vRest=position; vFx=iFx;', fragmentPars: 'uniform sampler2D uPlates; varying vec3 vSec; varying vec3 vRest; varying vec4 vFx; ' + LINE,
    color: /* glsl */`
      vec3 pw=max(fwidth(vec3(abs(vRest.x),vRest.y,vSec.z)),vec3(.0005));
      ${nearFade(.4, 1.5, 'vFx.w')} vec3 rp=vRest; float ax=abs(rp.x), k=vSec.x, gh=vSec.y, zz=vSec.z;
      vec3 paint=diffuseColor.rgb; glossV=.62; shineV=.9; float pid=floor(vFx.z+.5);
      vec3 plate=texture2D(uPlates,(vec2(mod(pid,2.),${(PLATES / 2 - 1).toFixed(1)}-floor(pid*.5))+clamp(vec2(rp.x*sign(zz)+.26,rp.y-${f(m.sill + .172)})/vec2(.52,.116),.01,.99))/vec2(2.,${(PLATES / 2).toFixed(1)})).rgb;
      if(k>-.5){
        float d=min(length(vec2(rp.z-${f(zf)},rp.y-${f(r + .01)})),length(vec2(rp.z-${f(zr)},rp.y-${f(r + .01)})));
        if(d<${f(r * 1.17)}&&rp.y<${f(r * 2.4)}&&k<7.) discard;
        float dark=0., glass=0., t=(k-8.)/3.;
        if(k<2.6&&rp.y<${f(m.sill + .02)}) dark=1.;
        if(d<${f(r * 1.17 + .022)}&&rp.y<${f(r * 2.4)}) dark=1.;
        // стёкла: боковые, лобовое, заднее
        if(k>7.9&&k<11.1&&gh>.13&&t>.03&&t<.93&&zz<${f(m.cabin[0])}&&zz>${f(m.cabin[1])}) glass=1.-step(abs(zz-${f(m.doors[1])}),.035);
        float frontW=step(${f(m.wind[0] + .03)},zz)*step(zz,${f(m.wind[1] - .05)}), rearW=step(${f(m.rear[0] + .05)},zz)*step(zz,${f(m.rear[1] - .03)});
        if(k>11.25&&frontW+rearW>.5) glass=1.;
        // стыки дверей, капот, багажник, ручки
        float seam=min(min(abs(zz-${f(m.doors[0])}),abs(zz-${f(m.doors[1])})),abs(zz-${f(m.doors[2])}));
        if(k>2.4&&k<7.9) paint*=1.-.88*line(seam,.0065,pw.z);
        if(k>7.2&&glass<.5) paint*=1.-.85*max(k<9.&&zz>${f(m.wind[1])}&&abs(k-7.6)<.12&&gh<.05?1.-smoothstep(.01,.04,pw.x):0.,max(line(zz-${f(m.wind[1] + .0275)},.0075,pw.z),line(zz-${f(m.rear[0] - .007)},.007,pw.z)));
        if(k>4.6&&k<5.6&&(abs(zz-${f(m.doors[1] + .16)})<.075||abs(zz-${f(m.doors[2] + .16)})<.075)&&abs(k-5.1)<.16) paint*=.45;
        float fr=smoothstep(${f(L - .62)},${f(L - .5)},zz), bk=smoothstep(${f(L - .5)},${f(L - .38)},-zz);
        float seamY=${f(m.tail[0] - .1)}, seamF=${f(m.lamp[0] - .05)};
        
        vec3 c=paint;
        if(glass>.5){ c=vec3(.012,.015,.018); glossV=1.; shineV=.5; }
        else if(dark>.5){ c=vec3(.028); glossV=.12; shineV=0.; }
        if(fr>.5&&k<7.9){
          // бампер, решётка с хромом, нижний воздухозаборник, противотуманки
          if(ax>${f(m.grille + .03)}) c*=1.-.88*line(rp.y-seamF,.005,pw.y);
          float gy0=${f(m.lamp[0] - .05)}, gy1=${f(m.lamp[1] - .02)};
          if(ax<${f(m.grille)}&&rp.y>gy0&&rp.y<gy1){ float edge=min(${f(m.grille)}-ax,min(rp.y-gy0,gy1-rp.y)); c=edge<.012?vec3(.55):vec3(.018)+.20*step(.66,fract((rp.y-gy0)*34.)); glossV=edge<.012?.9:.2; shineV=edge<.012?.6:0.; }
          if(ax<.60&&rp.y>${f(m.sill + .04)}&&rp.y<${f(m.sill + .16)}){ c=vec3(.02)+.035*step(.5,fract(rp.y*45.))*step(.3,fract(ax*30.)); glossV=.08; shineV=0.; }
          float fog=length(vec2(ax-.68,(rp.y-${f(m.sill + .10)})*1.15)); if(fog<.062){ c=fog>.048?vec3(.03):vec3(.55,.56,.58); glossV=.9; }
          // фара: тёмный корпус, две линзы и полоса дневного света
          float top=${f(m.lamp[1])}+(ax-.6)*.12, bot=${f(m.lamp[0])}+(.8-ax)*.10;
          if(ax>${f(m.lamp[2])}&&rp.y<top&&rp.y>bot){
            float rim=min(min(top-rp.y,rp.y-bot),ax-${f(m.lamp[2])}); c=vec3(.07,.075,.08); glossV=1.; shineV=.5; float mid=(top+bot)*.5;
            float l1=length(vec2(ax-.63,rp.y-mid)), l2=length(vec2((ax-.76)*.9,rp.y-mid)), l=min(l1,l2);
            if(l<.052) c=l>.043?vec3(.5):mix(vec3(.85,.88,.92),vec3(.25,.28,.32),smoothstep(.0,.043,l));
            float drl=step(rp.y,bot+.022); if(drl>.5){ c=vec3(.92); glowAdd+=vec3(.55,.6,.65)*(.35+vFx.y); }
            if(rim<.006) c=vec3(.02); glowAdd+=vec3(1.,.93,.8)*vFx.y*(.25+5.*smoothstep(.052,.0,l));
          }
        }
        if(bk>.5&&k<8.5){
          // бампер, крышка багажника, ниша номера, катафоты
          c*=1.-.88*line(rp.y-seamY,.005,pw.y);
          if(rp.y>seamY) c*=1.-.88*line(ax-${f(m.tail[2] + .12)},.005,pw.x);
          if(ax<.34&&abs(rp.y-${f(m.sill + .23)})<.095) c=paint*.72;
          if(ax<${f(m.tail[2])}){ float ch=line(rp.y-${f((m.tail[0] + m.tail[1]) / 2 - .035)},.009,pw.y); c=mix(c,vec3(.5),ch); glossV=mix(glossV,.9,ch); }
          float t0=${f(m.tail[0])}+max(0.,.72-ax)*.16, t1=${f(m.tail[1])}+(ax-.6)*.05;
          if(ax>${f(m.tail[2])}&&rp.y>t0&&rp.y<t1){
            float rim=min(min(t1-rp.y,rp.y-t0),ax-${f(m.tail[2])}), v=(rp.y-t0)/(t1-t0), bar=smoothstep(.22,.12,abs(v-.3))+smoothstep(.16,.08,abs(v-.78));
            c=mix(vec3(.16,.012,.012),vec3(.62,.035,.03),bar); if(ax<${f(m.tail[2] + .1)}&&v>.55) c=vec3(.72,.72,.7);
            if(rim<.006) c=vec3(.03,.01,.01); glossV=1.; shineV=.5; glowAdd+=vec3(1.,.05,.03)*(vFx.y*.5*bar+vFx.x*2.4*(.35+bar));
          }
          if(ax>.58&&ax<.76&&abs(rp.y-${f(m.sill + .19)})<.018) c=vec3(.5,.03,.03);
          if(ax<.72-max(0.,rp.y-${f(m.sill + .04)})*1.6&&rp.y<${f(m.sill + .12)}){ c=vec3(.028)+.02*step(.5,fract(ax*9.)); glossV=.1; shineV=0.; }
        }
        if(abs(zz)>${f(L - .35)}&&ax<.262&&abs(rp.y-${f(m.sill + .23)})<.058){ c=plate; glossV=.2; }
        diffuseColor.rgb=c;
      } else if(k<-2.5){ diffuseColor.rgb=vec3(.42); glossV=.9; shineV=.4; }
      else if(k>-1.5){ diffuseColor.rgb=vec3(.012); glossV=0.; shineV=0.; }
      else if(rp.z<${f(m.doors[0] - .115)}){ diffuseColor.rgb=vec3(.05); glossV=1.; }`
  })
}

function wheel(seg = 26) {
  const P = [[.001, -.075], [.2, -.085], [.215, -.1], [.225, -.108], [.31, -.112], [.33, -.09], [.335, 0], [.33, .09], [.31, .112], [.225, .108],
    [.215, .1], [.2, .06], [.07, .045], [.05, .07], [.001, .075]].map(p => new THREE.Vector2(p[0] / .335, p[1] / .335))
  const g = new THREE.LatheGeometry(P, seg); g.rotateZ(-Math.PI / 2)
  const m = surface({ side: THREE.DoubleSide, alphaToCoverage: true, grain: .1 }, {
    vertexPars: 'attribute vec4 iFx; varying float vNear; varying vec3 vRest;', vertex: 'vRest=position; vNear=iFx.w;', fragmentPars: 'varying float vNear; varying vec3 vRest;',
    color: `${nearFade(.4, 1.5, 'vNear')} float r=length(vRest.yz), a=atan(vRest.y,vRest.z); vec3 c=vec3(.022); glossV=.05;
      if(r<.655){ float sp=abs(fract(a*5./6.2832)-.5)*2.; float on=step(.36+.25*r,sp)*step(.16,r); c=on>.5&&r<.57?vec3(.015):vec3(.5,.51,.53); glossV=on>.5&&r<.57?.0:.55; shineV=on>.5?0.:.5; if(r<.05) c=vec3(.1); }
      else if(abs(vRest.x)<.2) c*=.6+.7*step(.4,fract(a*22.));
      diffuseColor.rgb=c;`
  })
  return [g, m]
}

const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0)
function builder() {
  const parts = [], put = (g, hex) => { g.deleteAttribute('uv'); parts.push(tint(g.index ? g.toNonIndexed() : g, hex)) }
  return {
    parts, put,
    tube(a, b, r, hex, r2 = r) {
      const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r2, r, d.length(), 8)
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()))
      const c = a.clone().add(b).multiplyScalar(.5)
      g.translate(c.x, c.y, c.z)
      put(g, hex)
    },
    ring(y, z, R, r, hex, w = 1) {
      const g = new THREE.TorusGeometry(R, r, 7, 26)
      g.rotateY(Math.PI / 2)
      g.scale(w, 1, 1)
      g.translate(0, y, z)
      put(g, hex)
    },
    blob(x, y, z, sx, sy, sz, hex, rx = 0) {
      const g = new THREE.SphereGeometry(1, 14, 10)
      g.scale(sx, sy, sz)
      g.rotateX(rx)
      g.translate(x, y, z)
      put(g, hex)
    },
    box(x, y, z, sx, sy, sz, hex, rx = 0) { const g = new THREE.BoxGeometry(sx, sy, sz); g.rotateX(rx); g.translate(x, y, z); put(g, hex) }
  }
}
function motorcycle() {
  const b = builder(), W = '#fefefe', K = '#1a1b1d', S = '#a8acb0'
  for (const z of [.72, -.68]) {
    b.ring(.31, z, .27, .055, K, 1.15)
    b.ring(.31, z, .19, .016, S)
    b.tube(V(-.05, .31, z), V(.05, .31, z), .05, S)
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; b.tube(V(0, .31, z), V(0, .31 + Math.sin(a) * .19, z + Math.cos(a) * .19), .012, S) }
  }
  for (const x of [-.09, .09]) {
    b.tube(V(x, .31, .72), V(x, .92, .47), .022, S)
    b.tube(V(x, .31, -.68), V(x, .42, -.12), .024, K)
    b.tube(V(x * 1.3, .62, -.5), V(x * 1.1, .36, -.66), .02, S)
  }
  b.blob(0, .82, .2, .15, .13, .28, W, -.12)
  b.blob(0, .47, .1, .17, .17, .25, S)
  b.blob(0, .56, .12, .2, .1, .14, K)
  b.box(0, .8, -.24, .24, .07, .5, K, .04)
  b.blob(0, .77, -.56, .1, .07, .2, W, .35)
  b.tube(V(.17, .34, .2), V(.19, .4, -.75), .045, S)
  b.tube(V(-.36, 1.0, .36), V(.36, 1.0, .36), .016, K)
  b.blob(0, .86, .56, .1, .11, .08, S)
  b.blob(0, .64, .72, .07, .02, .24, W, -.1)
  b.box(0, .68, -.74, .14, .05, .03, '#8a1210')
  for (const x of [-.24, .24]) { b.tube(V(x * .4, .36, -.08), V(x, .36, -.08), .014, K); b.blob(x * 1.35, 1.12, .34, .05, .035, .015, K) }
  return mergeGeometries(b.parts)
}
function bicycle() {
  const b = builder(), W = '#fefefe', K = '#1a1b1d', S = '#a8acb0'
  for (const z of [.52, -.5]) {
    b.ring(.34, z, .325, .019, K)
    b.ring(.34, z, .3, .009, S)
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 8
      b.tube(V(0, .34 + Math.sin(a) * .3, z + Math.cos(a) * .3), V(0, .34 - Math.sin(a) * .3, z - Math.cos(a) * .3), .0025, S)
    }
  }
  const C = V(0, .3, -.06), H = V(0, .84, .33), T = V(0, .8, -.21)
  b.tube(C, H, .019, W); b.tube(T, H, .017, W); b.tube(C, T, .017, W); b.tube(T, V(0, .92, -.25), .013, S)
  for (const x of [-.05, .05]) {
    b.tube(V(x, .34, -.5), V(0, .3, -.06), .01, W)
    b.tube(V(x, .34, -.5), V(0, .79, -.21), .009, W)
    b.tube(V(x, .34, .52), V(x * .5, .8, .345), .012, W)
  }
  b.tube(H, V(0, 1.0, .29), .014, S)
  b.tube(V(-.27, 1.02, .24), V(.27, 1.02, .24), .013, K)
  b.box(0, .945, -.27, .13, .05, .25, K)
  b.ring(.3, -.06, .085, .008, S)
  b.tube(V(-.11, .3, -.06), V(.11, .3, -.06), .012, S)
  return mergeGeometries(b.parts)
}

export const PAINTS = ['#e9e9e6', '#e9e9e6', '#d5d6d6', '#a7abae', '#8b9095', '#2a2d31', '#1b1d20', '#1b1d20', '#4d5a66', '#6b1f22', '#27406a', '#b9ad95', '#3f4a3e', '#7a2f2a']
export function createVehicles(max = 150) {
  const group = new THREE.Group(),
    sets = {},
    dyn = (g, n, s, count) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(count * s), s)
      a.setUsage(THREE.DynamicDrawUsage)
      g.setAttribute(n, a)
      return a
    }
  const add = (k, geo, mat, count, model) => {
    const m = new THREE.InstancedMesh(geo, mat, count)
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3)
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    m.instanceColor.setUsage(THREE.DynamicDrawUsage)
    m.castShadow = m.receiveShadow = true
    m.frustumCulled = false
    group.add(m)
    return sets[k] = { m, model, n: 0, fx: dyn(geo, 'iFx', 4, count) }
  }
  for (const [k, m] of Object.entries(MODELS)) {
    const mat = carMaterial(m), n = k === 'sedan' ? max : 30
    add(k, shell(m), mat, n, m)
    add(k + '_far', shell(m, 22), mat, n, m)
  }
  const bike = () => surface({ vertexColors: true, alphaToCoverage: true, grain: .08, gloss: .35, shine: .5 },
    { vertexPars: 'attribute vec4 iFx; varying float vNear;', vertex: 'vNear=iFx.w;', fragmentPars: 'varying float vNear;', color: nearFade(.4, 1.2, 'vNear') })
  add('moto', motorcycle(), bike(), 12); add('bike', bicycle(), bike(), 12)
  const [wg, wm] = wheel(), wheels = add('wheel', wg, wm, max * 4), wheelsFar = add('wheel_far', wheel(9)[0], wm, max * 4)

  // Свет фар: пятно на дороге и огоньки, видны только в темноте.
  const bg = new THREE.PlaneGeometry(9, 19); bg.rotateX(-Math.PI / 2); bg.translate(0, 0, 11.4)
  const beam = new THREE.InstancedMesh(bg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uNight: shared.uNight }, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 u; uniform float uNight; void main(){ float d=1.-u.y,w=.1+d*.4,a=0.; for(int i=0;i<2;i++) a+=smoothstep(w,0.,abs(u.x-.5-(float(i)-.5)*.15*(1.+d))); a*=smoothstep(-.02,.34,d)*pow(max(0.,1.-d),1.35); gl_FragColor=vec4(vec3(1.,.9,.74)*a*.27*uNight,1.); }' }), max)
  beam.frustumCulled = false; beam.renderOrder = 3; group.add(beam)
  const PN = max * 4, pp = new Float32Array(PN * 3), pc = new Float32Array(PN * 3), pg = new THREE.BufferGeometry()
  pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pg.setAttribute('color', new THREE.BufferAttribute(pc, 3))
  const dots = new THREE.Points(pg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uH: shared.uHeight, uNight: shared.uNight }, vertexShader: 'uniform float uH,uNight; attribute vec3 color; varying vec3 c; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); float d=-p.z; c=color*uNight*smoothstep(900.,250.,d); gl_PointSize=clamp(uH*.85/max(d,.1),2.,90.); gl_Position=projectionMatrix*p; }', fragmentShader: 'varying vec3 c; void main(){ float r=length(gl_PointCoord-.5); gl_FragColor=vec4(c*(pow(max(0.,1.-r*2.),3.)*.8+smoothstep(.12,.05,r)*1.4),1.); }' }))
  dots.frustumCulled = false; dots.renderOrder = 6; group.add(dots)

  const W = new THREE.Matrix4(),
    Q = new THREE.Quaternion(),
    E = new THREE.Euler(0, 0, 0, 'YXZ'),
    P = new THREE.Vector3(),
    S = new THREE.Vector3(),
    C = new THREE.Color(),
    night = () => shared.uNight.value
  let nd = 0, nb = 0
  const eye = new THREE.Vector3()
  // Огонёк светит только вперёд или назад: сквозь кузов его не видно.
  const dot = (M, x, y, z, r, g, b) => {
    if (nd >= PN) return
    const m = M.elements
    P.set(x, y, z).applyMatrix4(M)
    const dx = eye.x - P.x,
      dy = eye.y - P.y,
      dz = eye.z - P.z,
      q = Math.sign(z) * (dx * m[8] + dy * m[9] + dz * m[10]) / (Math.hypot(dx, dy, dz) || 1),
      see = Math.min(1, Math.max(0, (q + .05) * 3))
    if (!see) return
    r *= see
    g *= see
    b *= see
    pp.set([P.x, P.y, P.z], nd * 3)
    pc.set([r, g, b], nd * 3)
    nd++
  }
  return {
    group, models: MODELS,
    begin(from) { if (from) eye.copy(from); for (const s of Object.values(sets)) s.n = 0; nd = nb = 0 },
    // o: { steer, spin, brake 0..1, lights 0..1 }
    put(kind, M, color, o = {}) {
      const s = sets[o.far && MODELS[kind] ? kind + '_far' : kind], ws = o.far ? wheelsFar : wheels, i = s.n
      if (i >= s.m.instanceMatrix.count) return
      s.n++; M.toArray(s.m.instanceMatrix.array, i * 16); C.set(color); s.m.instanceColor.setXYZ(i, C.r, C.g, C.b)
      const on = (o.lights ?? 1) * Math.min(1, night() * 1.6)
      const m = s.model, e = M.elements, dx = eye.x - e[12], dy = eye.y - e[13], dz = eye.z - e[14], gap = (v, r) => Math.max(0, Math.abs(v) - r)
      // Расстояние от камеры до кузова: вплотную вся машина тает разом.
      const near = Math.hypot(gap(dx * e[0] + dy * e[1] + dz * e[2], m ? .9 : .3), gap(dx * e[4] + dy * e[5] + dz * e[6] - .72, .72),
        gap(dx * e[8] + dy * e[9] + dz * e[10], m ? m.len : .9))
      s.fx.setXYZW(i, o.brake || 0, on, o.plate || 0, near)
      if (m) {
        const [zf, zr, r] = m.wheel
        for (const [x, z] of [[1, zf], [-1, zf], [1, zr], [-1, zr]]) {
          W.compose(P.set(x * m.track, r, z), Q.setFromEuler(E.set(o.spin || 0, z > 0 ? -(o.steer || 0) * .5 : 0, 0)), S.set(r, r, r))
          W.premultiply(M)
          if (ws.n < ws.m.instanceMatrix.count) { ws.fx.setW(ws.n, near); W.toArray(ws.m.instanceMatrix.array, ws.n++ * 16) }
        }
        if (on > .05) {
          const y = (m.lamp[0] + m.lamp[1]) / 2, t = (m.tail[0] + m.tail[1]) / 2, k = 1.1 + (o.brake || 0) * 2.2
          for (const x of [.66, -.66]) { dot(M, x, y, m.len - .02, 1.5, 1.3, 1.0); dot(M, x, t, -m.len + .02, k * .8, .05, .03) }
        }
      } else if (kind === 'moto' && on > .05) { dot(M, 0, .86, .68, 1.5, 1.3, 1); dot(M, 0, .68, -.78, .9, .05, .03) }
      if (on > .05 && kind !== 'bike' && nb < max) {
        W.makeTranslation(0, .05, kind === 'moto' ? -1.2 : 0).premultiply(M)
        W.toArray(beam.instanceMatrix.array, nb++ * 16)
      }
    },
    end() {
      for (const s of Object.values(sets)) {
        s.m.count = s.n
        s.m.visible = s.n > 0
        s.m.instanceMatrix.needsUpdate = s.m.instanceColor.needsUpdate = s.fx.needsUpdate = true
      }
      beam.count = nb
      beam.visible = nb > 0
      beam.instanceMatrix.needsUpdate = true
      pg.setDrawRange(0, nd)
      dots.visible = nd > 0
      pg.attributes.position.needsUpdate = pg.attributes.color.needsUpdate = true
    }
  }
}
