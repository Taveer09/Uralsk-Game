// Заборы, остановки, светофоры и скамейки: только отрисовка, кусками, которые включаются рядом с игроком.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { surface, shared, LINE, nearFade } from '../render/surface.js'
import { CYCLE } from './streets.js'
import { tint, glowPoints } from './props.js'

const M = new THREE.Matrix4(),
  Q = new THREE.Quaternion(),
  T = new THREE.Vector3(),
  S = new THREE.Vector3(1, 1, 1),
  UP = new THREE.Vector3(0, 1, 0),
  col = new THREE.Color()

// Раскладывает экземпляры по квадратам; дальние квадраты не рисуются.
export function scatter(geo, mat, list, { cell = 240, far = 420, shadow = 150, place, extra, glass = false }) {
  const group = new THREE.Group(), cells = new Map(), parts = []
  for (const o of list) {
    const k = `${Math.floor(o.x / cell)}:${Math.floor(o.z / cell)}`
    let a = cells.get(k)
    if (!a) cells.set(k, a = [])
    a.push(o)
  }
  for (const a of cells.values()) {
    const g = new THREE.BufferGeometry(); g.index = geo.index; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k])
    const data = extra ? new Float32Array(a.length * extra.size) : null, m = new THREE.InstancedMesh(g, mat, a.length)
    a.forEach((o, i) => {
      place(o, T, Q, S)
      M.compose(T, Q, S)
      m.setMatrixAt(i, M)
      if (o.color) m.setColorAt(i, col.set(o.color))
      if (extra) extra.fill(o, data, i * extra.size)
    })
    if (extra) g.setAttribute(extra.name, new THREE.InstancedBufferAttribute(data, extra.size))
    m.receiveShadow = !glass; m.visible = false; m.computeBoundingSphere(); group.add(m); parts.push(m)
  }
  return { group, update(p) {
    for (const m of parts) {
      const b = m.boundingSphere, d = Math.hypot(b.center.x - p.x, p.y * .8, b.center.z - p.z) - b.radius
      m.visible = d < far
      m.castShadow = d < shadow
    }
  } }
}

// Провода — линии в пиксель: чем дальше, тем прозрачнее, поэтому выглядят тонкими.
function cables(grid) {
  const group = new THREE.Group(), cells = new Map(), parts = [], CELL = 320
  for (const w of grid.wires) {
    const { a, b } = w, k = `${Math.floor(a.x / CELL)}:${Math.floor(a.z / CELL)}`; let pos = cells.get(k); if (!pos) cells.set(k, pos = [])
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l, N = w.n > 1 ? 7 : 5
    for (let i = 0; i < w.n; i++) {
      const o = w.n > 1 ? (i - 1) * .58 : 0, y0 = grid.H - .08 + (w.n > 1 && i === 1 ? .46 : 0) - (w.n > 1 ? 0 : .45), y1 = b.y ?? y0
      const at = t => pos.push(a.x + (b.x - a.x) * t + nx * o, y0 + (y1 - y0) * t - w.sag * 4 * t * (1 - t), a.z + (b.z - a.z) * t + nz * o)
      for (let s = 0; s < N; s++) { at(s / N); at((s + 1) / N) }
    }
  }
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uH: shared.uHeight, uNight: shared.uNight },
    vertexShader: 'uniform float uH; varying float vA; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); float d=max(-p.z,.5); vA=min(.92,.022*uH*.83/d)*smoothstep(260.,130.,d); gl_Position=projectionMatrix*p; }', fragmentShader: 'uniform float uNight; varying float vA; void main(){ gl_FragColor=vec4(vec3(.035,.036,.04)*(1.-uNight*.8),vA); }' })
  for (const pos of cells.values()) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.computeBoundingSphere()
    const m = new THREE.LineSegments(g, mat)
    m.visible = false
    m.renderOrder = 4
    group.add(m)
    parts.push(m)
  }
  return { group, update(p) {
    for (const m of parts) {
      const b = m.geometry.boundingSphere
      m.visible = Math.hypot(b.center.x - p.x, p.y * .8, b.center.z - p.z) - b.radius < 260
    }
  } }
}

export function createYards(map, lots, streets, grid, doors) {
  const group = new THREE.Group(), all = [], add = s => { group.add(s.group); all.push(s) }

  // ---------- заборы ----------
  const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, .5, 0)
  const fenceMat = surface({ grain: .35, scale: .5, side: THREE.DoubleSide, alphaToCoverage: true }, {
    vertexPars: 'attribute vec3 aF; varying vec3 vF; varying vec2 vQ;', vertex: 'vF=aF; vQ=vec2((position.x+.5)*aF.y,position.y*aF.z);',
    fragmentPars: 'varying vec3 vF; varying vec2 vQ; ' + LINE + ' float rnd1(float n){ return fract(sin(n*127.1+vF.y*13.7)*4375.5); }',
    color: `
      float u=vQ.x, y=vQ.y, h=vF.z, near=1.-smoothstep(30.,90.,distance(vW,cameraPosition)); vec3 c=diffuseColor.rgb;
      bool flatSide=abs(vWN.y)<.5;
      if(vF.x<.5){ // профнастил: волны, верхняя планка, ржавчина снизу
        float w=fract(u/.22); float s=smoothstep(.0,.12,w)-smoothstep(.45,.57,w); c*=mix(.93,.78+.3*s,near); if(y>h-.05) c*=.7;
        c=mix(c,vec3(.23,.12,.06),smoothstep(.62,.8,nB.r+nA.g*.25)*smoothstep(.7,.0,y)*.55);
      } else if(vF.x<1.5){ // доски
        float p=u/.13, i=floor(p), f=fract(p), top=h-.10*rnd1(i)-.09*abs(f-.5)*2.; if(!flatSide||y>top) discard; float pw=max(fwidth(p),.001); diffuseColor.a=1.-line(abs(f-.95),.05,pw)*(1.-smoothstep(.3,.7,pw));
        c*=.72+.42*rnd1(i+3.); c*=1.-.25*smoothstep(.35,.0,y);
      } else if(vF.x<2.5){ // кирпич или блок со столбами
        float row=floor(y/.1), br=fract(u/.26+mod(row,2.)*.5); float seam=min(smoothstep(.0,.06,br)*smoothstep(1.,.94,br),smoothstep(.0,.14,fract(y/.1))); c*=mix(.94,.66+.36*seam,near*.9)*(.88+.24*rnd1(floor(u/.26)+row*7.));
        float post=abs(fract(u/3.)-.5); if(post>.45) c*=.82; if(y>h-.09) c=vec3(.52,.51,.48);
      } else if(vF.x<3.5){ // ворота
        float a=min(min(u,vF.y-u),min(y-.06,h-y)), mid=abs(u-vF.y*.5); float w=fract(u/.22); c*=.86+.2*(smoothstep(.0,.12,w)-smoothstep(.45,.57,w))*near; if(a<.07||mid<.05) c*=.55; if(abs(y-h*.55)<.03) c*=.65;
        if(y<.06) discard; if(mid>.06&&mid<.13&&abs(y-1.05)<.08) c=vec3(.7);
      } else { // сетка-рабица
        float post=min(fract(u/2.6),1.-fract(u/2.6))*2.6; vec2 g=abs(fract(vec2(u+y,u-y)/.11)-.5); float net=.5-max(g.x,g.y), px=max(fwidth(u),fwidth(y))*12.;
        if(flatSide&&post>.04&&y<h-.04) diffuseColor.a=mix(line(net,.07,px),.26,smoothstep(.45,.9,px));
        c*=.75;
      }
      // Щели и ячейки сглаживает видеокарта; без сглаживания точки отбрасываются вразнобой.
      if(diffuseColor.a<(uAA>.5?.03:fract(52.98*fract(dot(floor(gl_FragCoord.xy),vec2(.0671,.00584)))))) discard;
      diffuseColor.rgb=c;`
  })
  add(scatter(box, fenceMat, lots.fences.map(f => ({ ...f, x: (f.x0 + f.x1) / 2, z: (f.z0 + f.z1) / 2 })), {
    cell: 200, far: 460, shadow: 90, extra: { name: 'aF', size: 3, fill: (f, a, i) => {
      a[i] = f.type
      a[i + 1] = Math.hypot(f.x1 - f.x0, f.z1 - f.z0)
      a[i + 2] = f.h
    } },
    place: f => {
      const l = Math.hypot(f.x1 - f.x0, f.z1 - f.z0)
      T.set(f.x, 0, f.z)
      Q.setFromAxisAngle(UP, Math.atan2(-(f.z1 - f.z0), f.x1 - f.x0))
      S.set(l, f.h, f.type === 2 ? .22 : .05)
    }
  }))

  // ---------- остановки, скамейки, светофоры ----------
  const B = (w, h, d, x, y, z, c) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return tint(g, c) },
    plain = surface({ vertexColors: true, alphaToCoverage: true, grain: .25 }, { color: nearFade(1.2, 3.2) })
  const std = (o, s = 1) => { T.set(o.x, 0, o.z); Q.setFromAxisAngle(UP, o.a); S.set(s, s, s) }
  const stop = [B(3.8, .07, 1.7, 0, 2.42, -.1, '#5d666c'), B(3.6, .06, .06, 0, 2.34, .7, '#4b5358'), B(3.3, .06, .42, 0, .46, -.55, '#8a6a48'),
    B(4, .09, 2, 0, .03, -.05, '#8f8d88')]
  for (const x of [-1.75, 1.75]) stop.push(B(.07, 2.4, .07, x, 1.2, -.85, '#4b5358'), B(.07, 2.4, .07, x, 1.2, .6, '#4b5358'), B(.05, .46, .36, x * .72, .23, -.55, '#4b5358'))
  add(scatter(mergeGeometries(stop), surface({ vertexColors: true, grain: .15, gloss: .25, shine: .2 }), streets.stops, { cell: 500, far: 520, place: o => std(o) }))
  // Стёкла прозрачные, с рамкой из стоек.
  add(scatter(mergeGeometries([-.9, .9].map(x => B(1.66, 1.75, .03, x, 1.28, -.86, '#b4c8cc'))),
    surface({ vertexColors: true, grain: .3, gloss: .8, shine: .5, transparent: true, opacity: .34,
      depthWrite: false }), streets.stops, { cell: 500, far: 260, shadow: 0, glass: true, place: o => std(o) }))

  const bench = [B(1.7, .05, .13, 0, .46, -.16, '#87633f'), B(1.7, .05, .13, 0, .46, 0, '#87633f'), B(1.7, .05, .13, 0, .46, .16, '#87633f'),
    B(1.7, .12, .04, 0, .72, -.27, '#87633f'), B(1.7, .12, .04, 0, .9, -.31, '#87633f')]
  for (const x of [-.7, .7]) bench.push(B(.06, .46, .4, x, .23, 0, '#33383b'), B(.05, .55, .05, x, .72, -.31, '#33383b'))
  add(scatter(mergeGeometries(bench), plain, streets.benches, { cell: 400, far: 260, shadow: 70, place: o => std(o) }))
  const can = new THREE.CylinderGeometry(.19, .15, .62, 8, 1, true); can.translate(0, .42, 0)
  add(scatter(mergeGeometries([tint(can.toNonIndexed(), '#3f5a4c'), B(.3, .05, .3, 0, .09, 0, '#33383b').toNonIndexed()]),
    surface({ vertexColors: true, grain: .25, side: THREE.DoubleSide }), streets.benches.filter(b => b.bin).map(b => ({ x: b.x + Math.cos(b.a) * 1.35, z: b.z - Math.sin(b.a) * 1.35, a: b.a })), { cell: 400, far: 200, shadow: 50, place: o => std(o) }))

  // ---------- подъезды: козырёк, крыльцо, лавочка ----------
  const porch = bench => {
    const g = [B(2.4, .12, 1.35, 0, 2.66, .67, '#8d8a84'), B(2.44, .16, .05, 0, 2.65, 1.36, '#5d666c'), B(2.2, .13, 1.5, 0, .065, .75, '#8f8d88')]
    for (const x of [-1.08, 1.08]) g.push(B(.06, 2.5, .06, x, 1.35, 1.25, '#4b5358'))
    if (bench) {
      g.push(B(.38, .05, 1.3, 1.75, .45, .75, '#87633f'), B(.05, .4, 1.3, 1.58, .75, .75, '#87633f'))
      for (const z of [.25, 1.25]) g.push(B(.34, .45, .06, 1.75, .22, z, '#4b5358'))
    }
    return mergeGeometries(g)
  }
  for (const flats of [true, false]) add(scatter(porch(flats), plain,
    doors.filter(d => d.flats === flats).map(d => ({ ...d, color: ['#ffffff', '#dfe6ec', '#efe4d2', '#d9d3c8'][Math.floor(d.tone * 4)] })), { cell: 320, far: 420, shadow: 110, place: o => std(o) }))

  // ---------- столбы и провода ----------
  const post = new THREE.CylinderGeometry(.075, .12, grid.H + .3, 7); post.translate(0, (grid.H + .3) / 2, 0)
  const W = [B(.08, .09, 1.3, 0, grid.H - .25, 0, '#77716a').toNonIndexed(),
    ...[-.58, 0, .58].map(z => B(.06, .12, .06, 0, z ? grid.H - .15 : grid.H + .33, z, '#d9d6cd').toNonIndexed())]
  // Перекладина поперёк улицы, лампа смотрит на дорогу.
  const poleGeo = lit => mergeGeometries([tint(post.toNonIndexed(), '#8d877d'), ...W,
    ...(lit ? [B(.05, .05, 1.3, 0, 6.5, .65, '#5b6063').toNonIndexed(), B(.2, .1, .42, 0, 6.48, 1.35, '#8c9294').toNonIndexed()] : [])])
  const glow = []
  for (const lit of [true, false]) add(scatter(poleGeo(lit), plain, grid.poles.filter(p => p.lit === lit), { cell: 320, far: 520, shadow: 110, place: p => {
    T.set(p.x, 0, p.z)
    Q.setFromAxisAngle(UP, p.a + (p.side > 0 ? Math.PI : 0))
    S.set(1, 1, 1)
  } }))
  for (const p of grid.poles) if (p.lit) glow.push(p.x + Math.sin(p.a) * -p.side * 1.35, 6.4, p.z + Math.cos(p.a) * -p.side * 1.35)
  group.add(glowPoints(glow, '#ffc68a', 1.7, 420, true)); add(cables(grid))

  const pole = new THREE.CylinderGeometry(.06, .08, 3.5, 7); pole.translate(0, 1.75, 0)
  const sig = mergeGeometries([tint(pole.toNonIndexed(), '#60666a'), B(.34, 1, .22, 0, 3.05, .12, '#1d2022').toNonIndexed(),
    B(.44, 1.1, .03, 0, 3.05, .02, '#e8e8e4').toNonIndexed()])
  const sigMat = surface({ vertexColors: true, alphaToCoverage: true, grain: .2 }, {
    vertexPars: 'attribute vec2 aS; varying vec2 vS; varying vec3 vL;', vertex: 'vS=aS; vL=position;', fragmentPars: 'varying vec2 vS; varying vec3 vL;',
    // Те же фазы, что и у машин в streets.js.
    color: nearFade(1.2, 3.2) + `if(vL.z>.225){ float k=mod(uTime+vS.y+vS.x*${(CYCLE / 2).toFixed(2)},${CYCLE.toFixed(2)}); float on=k<${(CYCLE / 2 - 2.6).toFixed(2)}?2.:k<${(CYCLE / 2 - .6).toFixed(2)}?1.:0.;
      for(int i=0;i<3;i++){ float r=length(vL.xy-vec2(0.,3.36-float(i)*.31)); if(r<.125){ vec3 lamp=i==0?vec3(1.,.09,.05):i==1?vec3(1.,.62,.06):vec3(.08,1.,.42); float lit=abs(on-float(i))<.5?1.:0.; diffuseColor.rgb=lamp*.09; glowAdd+=lamp*lit*(1.5-r*4.); } } }`
  })
  add(scatter(sig, sigMat, streets.signals.flatMap(J => J.arms.filter(a => a.pole).map(a => ({ x: a.px, z: a.pz, a: Math.atan2(-a.dx, -a.dz), phase: a.phase, shift: J.shift }))), {
    cell: 600, far: 420, extra: { name: 'aS', size: 2, fill: (o, a, i) => { a[i] = o.phase; a[i + 1] = o.shift } }, place: o => std(o)
  }))
  return { group, update: p => all.forEach(s => s.update(p)),
    names: streets.stops.filter(s => s.name).flatMap(s => [0, Math.PI].map(turn => ({ text: s.name, x: s.x + Math.sin(s.a) * .72,
      z: s.z + Math.cos(s.a) * .72, a: s.a + turn, w: 3.2, y: 2.62, h: .34, off: 0, bg: ['#1d4f91', '#ffffff'] }))) }
}
