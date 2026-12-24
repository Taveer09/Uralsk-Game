// Вид спортивных полей: покрытие и разметка одним шейдером, ворота, кольца, сетки, беговые дорожки.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { surface, LINE } from '../render/surface.js'
import { margin, rampH, gymPosts } from './fields.js'
import { tint } from './props.js'

// Плоский слой: рисуется вместе с землёй (ground.js), поэтому без толщины и мерцания.
export function fieldLayer(map, overlay) {
  const pos = [], nor = [], loc = [], dim = [], idx = []
  const vert = (x, z, u, v, w, d, t) => { pos.push(x, 0, z); nor.push(0, 1, 0); loc.push(u, v); dim.push(w, d, t); return pos.length / 3 - 1 }
  // Беговые дорожки: лента вдоль линии из карты, углы сглажены.
  for (const [w, shut, ...q] of map.raw.tracks || []) {
    let p = []; for (let i = 0; i < q.length; i += 2) p.push([q[i] / 10, q[i + 1] / 10])
    if (shut) for (let k = 0; k < 2; k++) p = p.flatMap((a, i) => {
      const b = p[(i + 1) % p.length]
      return [[a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]]
    })
    const n = p.length, h = w / 20; let s = 0, last = null
    for (let i = 0; i < (shut ? n + 1 : n); i++) {
      const a = shut ? p[(i + n - 1) % n] : p[Math.max(0, i - 1)],
        c = p[i % n],
        b = shut ? p[(i + 1) % n] : p[Math.min(n - 1, i + 1)],
        dx = b[0] - a[0],
        dz = b[1] - a[1],
        l = Math.hypot(dx, dz) || 1,
        nx = -dz / l * h,
        nz = dx / l * h
      if (i) s += Math.hypot(c[0] - p[(i - 1) % n][0], c[1] - p[(i - 1) % n][1])
      const e = [vert(c[0] - nx, c[1] - nz, -h, s, h, 0, 5), vert(c[0] + nx, c[1] + nz, h, s, h, 0, 5)]
      if (last) idx.push(last[0], last[1], e[0], last[1], e[1], e[0]); last = e
    }
  }
  for (const f of map.sport.fields) {
    const [a, b, c, d] = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => {
      const [x, z] = map.sport.spot(f, u * f.w / 2, v * f.d / 2)
      return vert(x, z, u * f.w / 2, v * f.d / 2, f.w / 2 - margin(f), f.d / 2 - margin(f), f.type)
    })
    idx.push(a, c, b, a, d, c)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('aL', new THREE.Float32BufferAttribute(loc, 2))
  g.setAttribute('aD', new THREE.Float32BufferAttribute(dim, 3))
  g.setIndex(idx)
  return [g, surface({ color: '#ffffff', grain: .4, scale: .3, side: THREE.DoubleSide, ...overlay }, {
    vertexPars: 'attribute vec2 aL; attribute vec3 aD; varying vec2 vL; varying vec3 vD;', vertex: 'vL=aL; vD=aD;',
    fragmentPars: 'varying vec2 vL; varying vec3 vD; ' + LINE + ' float corner(vec2 q,vec2 b,vec2 p){ return max(line(q.x-b.x,.06,p.x)*step(q.y,b.y+.06),line(q.y-b.y,.06,p.y)*step(q.x,b.x+.06)); }',
    color: `
      vec2 px=max(fwidth(vL),.002), H=vD.xy, A=abs(vL), q=vec2(H.x-A.x,A.y); float pr=max(px.x,px.y), ln=0., wear=.72+.5*(nB.r-.35); vec3 c;
      float inside=step(A.x,H.x+.06)*step(A.y,H.y+.06), edge=max(line(A.x-H.x,.06,px.x)*step(A.y,H.y+.06),line(A.y-H.y,.06,px.y)*step(A.x,H.x+.06)), mid=line(vL.x,.06,px.x);
      if(vD.z<1.5){ // футбол
        float big=1.-step(.5,vD.z), k=clamp(H.y/34.,.42,1.), bl=texture2D(uNoise,vW.xz*vec2(2.3,1.9)).r, stripe=step(.5,fract(vL.x/mix(8.,11.,big)));
        c=mix(vec3(.062,.115,.034),vec3(.070,.104,.032),big)*(.90+.17*stripe)*(1.+(bl-.5)*.5*smoothstep(40.,8.,distance(vW,cameraPosition)));
        float foot=smoothstep(7.,1.,length(vec2(q.x-3.,vL.y*.7)))*.9+smoothstep(9.,2.,length(vL))*.35; c=mix(c,vec3(.19,.155,.09),clamp(foot*smoothstep(.35,.62,nB.g+nA.r*.2),0.,.8)*.75);
        ln=max(edge,max(mid,max(line(length(vL)-9.15*k,.06,pr),1.-smoothstep(.16-pr,.16+pr,length(vL)))))*1.;
        ln=max(ln,max(corner(q,vec2(16.5,20.16)*k,px),corner(q,vec2(5.5,9.16)*k,px))); ln=max(ln,1.-smoothstep(.14-pr,.14+pr,length(q-vec2(11.*k,0.))));
        ln*=inside*wear;
      } else if(vD.z<2.5){ // баскетбол
        c=inside>.5?vec3(.200,.082,.052):vec3(.055,.105,.075); float key=corner(q,vec2(5.8,2.45),px); if(q.x<5.8&&q.y<2.45&&inside>.5) c=vec3(.055,.105,.075);
        ln=max(max(edge,mid),max(line(length(vL)-1.8,.05,pr),max(key,max(line(length(q-vec2(1.6,0.))-6.75,.05,pr)*step(1.6,q.x),line(A.y-6.75,.05,px.y)*step(q.x,1.6)))))*inside*wear;
      } else if(vD.z<3.5){ // волейбол на песке
        c=vec3(.36,.29,.185)*(.86+.3*nB.g); vec2 V=vec2(8.,4.); ln=max(line(A.x-V.x,.05,px.x)*step(A.y,V.y+.05),line(A.y-V.y,.05,px.y)*step(A.x,V.x+.05))*.9;
      } else if(vD.z<4.5){ // теннис
        bool court=A.x<11.89&&A.y<5.49; c=court?vec3(.052,.095,.135):vec3(.060,.112,.070);
        ln=max(line(A.x-11.89,.05,px.x)*step(A.y,5.54),line(A.y-5.49,.05,px.y)*step(A.x,11.94)); ln=max(ln,line(A.y-4.11,.05,px.y)*step(A.x,11.9)); ln=max(ln,max(line(A.x-6.4,.05,px.x)*step(A.y,4.11),line(vL.y,.05,px.y)*step(A.x,6.4)))*wear;
      } else if(vD.z>6.5){ // тренажёры: резиновая крошка плитами
        vec2 t=abs(fract(vL)-.5); float sp=texture2D(uNoise,vW.xz*3.7).r; c=mix(vec3(.060,.112,.070),vec3(.20,.075,.055),step(max(A.x-H.x+1.,A.y-H.y+1.),0.))*(.75+.5*sp); ln=0.; c*=1.-.35*max(smoothstep(.49-px.x,.5,t.x),smoothstep(.49-px.y,.5,t.y))*smoothstep(.2,.02,pr);
      } else if(vD.z>5.5){ // скейт-парк: гладкий бетон со швами
        vec2 t=abs(fract(vL/3.)-.5)*3.; c=vec3(.23,.232,.228)*(.84+.32*nB.g); c*=1.-.5*max(smoothstep(1.485-px.x,1.5,t.x),smoothstep(1.485-px.y,1.5,t.y))*smoothstep(.4,.05,pr); c*=1.-.25*smoothstep(.55,.75,nA.r);
      } else { // беговая дорожка
        float lanes=max(1.,floor(H.x*2./1.22+.5)), w=H.x*2./lanes, t=(vL.x+H.x)/w; c=vec3(.215,.072,.048)*(.88+.24*nB.g); ln=line((abs(fract(t+.5)-.5))*w,.035,px.x)*wear;
      }
      diffuseColor.rgb=mix(c,vec3(.62,.62,.58),clamp(ln,0.,1.)*.85);`
  })]
}

// Мячи: футбольный с чёрными пятиугольниками, баскетбольный со швами. Узор считается по точке на шаре.
export function createBallView() {
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 22, 16), surface({ color: '#ffffff', gloss: .35, grain: .05 }, {
    vertexPars: 'varying vec3 vB;', vertex: 'vB=position;', fragmentPars: 'varying vec3 vB;',
    color: `vec3 n=normalize(vB), q=abs(n); float k=max(dot(q,vec3(0.,.5257,.8507)),max(dot(q,vec3(.8507,0.,.5257)),dot(q,vec3(.5257,.8507,0.)))), w=max(fwidth(k),.002);
      if(diffuseColor.b>.4) diffuseColor.rgb*=mix(1.,.035,smoothstep(.930-w,.930+w,k));
      else { float s=min(min(q.x,q.y),abs(q.z-.58-.3*q.x*q.x)), e=max(fwidth(s),.002); diffuseColor.rgb*=mix(.08,1.,smoothstep(.018-e,.018+e,s)); }`
  }), 48),
    M = new THREE.Matrix4(),
    Q = new THREE.Quaternion(),
    P = new THREE.Vector3(),
    S = new THREE.Vector3(),
    A = new THREE.Vector3(),
    foot = new THREE.Color('#f1f1ec'),
    hoop = new THREE.Color('#b4501c')
  mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.count = 0
  return { mesh, draw(list, eye) {
    let n = 0
    for (const b of list) {
      if (n > 47 || Math.hypot(b.x - eye.x, b.z - eye.z) > 170) continue
      M.compose(P.set(b.x, b.y + b.r, b.z), Q.setFromAxisAngle(A.set(b.tx, 0, b.tz), b.turn), S.setScalar(b.r))
      mesh.setMatrixAt(n, M)
      mesh.setColorAt(n++, b.hoop ? hoop : foot)
    }
    mesh.count = n
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  } }
}

export function createSport(map) {
  const group = new THREE.Group(), parts = [], nets = { pos: [], nor: [], uv: [], idx: [] }
  const add = (g, c) => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); parts.push(tint(n, c)) }, UP = new THREE.Vector3(0, 1, 0)
  const net = (a, b, c, d, w, h) => {
    const i = nets.pos.length / 3, e = new THREE.Vector3().subVectors(b, a), n = new THREE.Vector3().subVectors(d, a).cross(e).normalize()
    for (const [p, u, v] of [[a, 0, 0], [b, w, 0], [c, w, h], [d, 0, h]]) {
      nets.pos.push(p.x, p.y, p.z)
      nets.nor.push(n.x, n.y, n.z)
      nets.uv.push(u, v)
    }
    nets.idx.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  for (const g of map.sport.gear) {
    const at = (u, y, v) => { const [x, z] = map.sport.spot(g.f, u, v); return new THREE.Vector3(x, y, z) }
    const tube = (a, b, r, c, seg = 7) => {
      const d = new THREE.Vector3().subVectors(b, a), m = new THREE.CylinderGeometry(r, r, d.length(), seg)
      m.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize()))
      m.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
      add(m, c)
    }
    if (g.kind === 'goal') {
      const W = '#e9e9e4',
        w = g.w / 2,
        h = g.h,
        U = g.u,
        B = U + g.side * g.deep,
        T = U + g.side * g.deep * .35,
        [a, b, c, d] = [at(U, 0, -w), at(U, 0, w), at(U, h, w), at(U, h, -w)],
        [e, f, i, j] = [at(B, 0, -w), at(B, 0, w), at(T, h, w), at(T, h, -w)]
      tube(a, d, .055, W, 9)
      tube(b, c, .055, W, 9)
      tube(d, c, .055, W, 9)
      for (const [p, q] of [[e, f], [f, i], [e, j], [d, j], [c, i], [a, e], [b, f]]) tube(p, q, .025, '#b9bab6', 5)
      net(e, f, i, j, g.w, h * 1.1); net(d, c, i, j, g.w, g.deep * .35); net(a, e, j, d, g.deep * .7, h); net(b, f, i, c, g.deep * .7, h)
    } else if (g.kind === 'hoop') {
      const s = g.side, P = g.u + s * 1.7, M = '#5b6266'
      tube(at(P, 0, 0), at(P, 3.1, 0), .09, M, 9)
      tube(at(P, 3.05, 0), at(g.u + s * .02, 3.35, 0), .06, M)
      tube(at(P, 2.4, 0), at(g.u + s * .02, 3.1, 0), .04, M)
      const m = new THREE.BoxGeometry(.05, 1.05, 1.8); m.rotateY(-g.f.a); const q = at(g.u, 3.42, 0); m.translate(q.x, q.y, q.z); add(m, '#e6e6e1')
      const r = new THREE.TorusGeometry(.225, .014, 5, 18)
      r.rotateX(Math.PI / 2)
      const o = at(g.u - s * .27, 3.05, 0)
      r.translate(o.x, o.y, o.z)
      add(r, '#c8502c')
      for (let k = 0; k < 6; k++) {
        const A = k / 6 * 6.283, C = (k + 1) / 6 * 6.283, p = (t, R, y) => new THREE.Vector3(o.x + Math.cos(t) * R, y, o.z + Math.sin(t) * R)
        net(p(A, .14, 2.62), p(C, .14, 2.62), p(C, .225, 3.05), p(A, .225, 3.05), .24, .43)
      }
    } else if (g.kind === 'ramp') {
      const { r } = g,
        top = '#8f8c84',
        side = new THREE.Color('#35627f'),
        deck = new THREE.Color(top),
        n = r.kind === 'quarter' ? 14 : 1,
        sh = new THREE.Shape()
      sh.moveTo(-r.w / 2, 0)
      sh.lineTo(r.w / 2, 0)
      const us = r.kind === 'box' ? [r.w / 2, -r.w / 2] : r.kind === 'hill' ? [r.w / 2 - r.run, r.run - r.w / 2] : [r.w / 2, ...Array.from({ length: n }, (_, i) => -r.w / 2 + r.run * (n - i) / n)]
      for (const u of us) sh.lineTo(u, rampH(r, u))
      const m = new THREE.ExtrudeGeometry(sh, { depth: r.d, bevelEnabled: false })
      m.translate(0, .005, -r.d / 2)
      // Дуга радиуса гладкая: нормали берём от настоящей окружности.
      if (r.kind === 'quarter') {
        const P = m.attributes.position, N = m.attributes.normal, R = (r.run * r.run + r.h * r.h) / 2 / r.h
        for (let i = 0; i < P.count; i++) if (N.getX(i) < -.005 && Math.abs(N.getZ(i)) < .5) {
          const q = Math.min(r.run, P.getX(i) + r.w / 2)
          N.setXYZ(i, -q / R, Math.sqrt(1 - q * q / R / R), 0)
        }
      }
      m.applyMatrix4(new THREE.Matrix4().makeRotationY(-r.a).setPosition(r.x, 0, r.z))
      const q = m.index ? m.toNonIndexed() : m
      q.deleteAttribute('uv')
      tint(q, top)
      const col = q.attributes.color, no = q.attributes.normal, vx = -Math.sin(r.a), vz = Math.cos(r.a)
      for (let i = 0; i < col.count; i++) {
        const k = Math.abs(no.getX(i) * vx + no.getZ(i) * vz) > .9 || Math.abs(no.getY(i)) < .05 ? side : deck
        col.setXYZ(i, k.r, k.g, k.b)
      }
      parts.push(q)
      // Стальная труба по верхней кромке, у радиусов сзади перила.
      const R = (u, y, v) => { const c = Math.cos(r.a), s = Math.sin(r.a); return new THREE.Vector3(r.x + u * c - v * s, y, r.z + u * s + v * c) },
        S = '#a9adaf',
        E = r.kind === 'quarter' ? [r.run - r.w / 2] : r.kind === 'box' ? [] : [r.w / 2 - r.run, r.run - r.w / 2]
      for (const u of E) tube(R(u, r.h, -r.d / 2), R(u, r.h, r.d / 2), .03, S)
      if (r.kind === 'box') for (const v of [-1, 1]) tube(R(-r.w / 2, r.h, v * r.d / 2), R(r.w / 2, r.h, v * r.d / 2), .025, S)
      if (r.kind === 'quarter') {
        const u = r.w / 2 - .05, m = Math.max(2, Math.round(r.d / 1.8))
        for (let i = 0; i <= m; i++) { const v = (i / m - .5) * (r.d - .1); tube(R(u, r.h, v), R(u, r.h + 1.05, v), .025, '#35627f', 5) }
        for (const y of [.55, 1.05]) tube(R(u, r.h + y, -r.d / 2 + .05), R(u, r.h + y, r.d / 2 - .05), .025, '#35627f', 5)
      }
    } else if (g.kind === 'rail') {
      const h = .45
      tube(at(-g.l / 2, h, g.v), at(g.l / 2, h, g.v), .035, '#d8b13a', 8)
      for (const u of [-1, 0, 1]) tube(at(u * (g.l / 2 - .3), 0, g.v), at(u * (g.l / 2 - .3), h, g.v), .03, '#35627f', 6)
    } else if (g.kind === 'gym') {
      const B = '#2a5f8f',
        Y = '#d8b13a',
        V = g.f.d * .26,
        P = gymPosts(g.f),
        H = [2.5, 2.5, 2.2, 1.9, 2.35, 2.35, 2.35, 2.35, 1.25, 1.25, 1.25, 1.25, 2.5, 2.5]
      P.forEach(([u, v], i) => tube(at(u, 0, v), at(u, H[i], v), .05, B, 8))
      for (const [i, h] of [[0, 2.42], [1, 2.12], [2, 1.82]]) tube(at(P[i][0], h, -V), at(P[i + 1][0], h, -V), .018, Y, 6)
      for (const v of [-.55, .55]) tube(at(-4.6, 2.33, V + v), at(-.6, 2.33, V + v), .035, B, 7)
      for (let u = -4.2; u < -.7; u += .4) tube(at(u, 2.33, V - .55), at(u, 2.33, V + .55), .016, Y, 5)
      for (const v of [-.3, .3]) tube(at(1.9, 1.25, V + v), at(4.5, 1.25, V + v), .024, Y, 6)
      for (let y = .3; y < 2.5; y += .27) tube(at(2.4, y, -V), at(3.4, y, -V), .018, Y, 5)
      const m = new THREE.BoxGeometry(1.5, .05, .36)
      m.rotateZ(.32)
      m.rotateY(-g.f.a)
      const q = at(5.6, .5, -V)
      m.translate(q.x, q.y, q.z)
      add(m, '#8a6a45')
      tube(at(6.2, 0, -V), at(6.2, .7, -V), .035, B)
      tube(at(4.95, 0, -V), at(4.95, .28, -V), .035, B)
    } else {
      const { half, h, drop } = g; for (const v of [-half, half]) tube(at(0, 0, v), at(0, h + .06, v), .05, '#5b6266', 8)
      net(at(0, h - drop, -half), at(0, h - drop, half), at(0, h, half), at(0, h, -half), half * 2, drop)
      tube(at(0, h, -half), at(0, h, half), .025, '#e9e9e4', 5)
    }
  }
  const solid = new THREE.Mesh(mergeGeometries(parts), surface({ vertexColors: true, grain: .06, gloss: .3 }))
  solid.castShadow = solid.receiveShadow = true
  const ng = new THREE.BufferGeometry()
  ng.setAttribute('position', new THREE.Float32BufferAttribute(nets.pos, 3))
  ng.setAttribute('normal', new THREE.Float32BufferAttribute(nets.nor, 3))
  ng.setAttribute('aN', new THREE.Float32BufferAttribute(nets.uv, 2))
  ng.setIndex(nets.idx)
  group.add(solid, new THREE.Mesh(ng, surface({ color: '#dcdcd6', side: THREE.DoubleSide, alphaToCoverage: true }, {
    vertexPars: 'attribute vec2 aN; varying vec2 vN;', vertex: 'vN=aN;', fragmentPars: 'varying vec2 vN; ' + LINE,
    color: `vec2 np=max(fwidth(vN),.0005), ng=(.5-abs(fract(vN/.12)-.5))*.12; float na=max(line(ng.x,.007,np.x),line(ng.y,.007,np.y)); na=mix(na,.2,smoothstep(.05,.11,max(np.x,np.y)));
      diffuseColor.a=na; if(na<(uAA>.5?.03:fract(52.98*fract(dot(floor(gl_FragCoord.xy),vec2(.0671,.00584)))))) discard;` })))
  return { group }
}
