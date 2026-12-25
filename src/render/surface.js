// Общая основа материалов: шум поверхности, отражение неба, дымка и свет фонарей ночью.
import * as THREE from 'three'

// Эти значения меняет daylight.js, поэтому весь город одновременно видит одно и то же время суток.
export const shared = {
  uTime: { value: 0 }, uNoise: { value: null },
  uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() },
  uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() },
  uAA: { value: 1 }, uNight: { value: 0 }, uLamp: { value: null }, uLampBox: { value: new THREE.Vector4(0, 0, 1, 1) }, uHeight: { value: 900 },
  uUp: { value: Array.from({ length: 18 }, () => new THREE.Vector4(1e6, 1e6, 1, 1)) }, uUpA: { value: Array.from({ length: 18 }, () => new THREE.Vector2(1, 0)) }
}
// Ночная подсветка известных зданий: прожекторы у стен светят снизу вверх. Каждое место — прямоугольник самого здания;
// длина uUpA — сила света: храмы ярче, большие светлые фасады слабее, иначе они белеют.
export function setUplights(list) {
  list.slice(0, 18).forEach((b, i) => {
    shared.uUp.value[i].set(b.cx, b.cz, b.w / 2 + 1, b.d / 2 + 1)
    const s = b.kind === 6 || b.kind === 7 ? 1 : .35
    shared.uUpA.value[i].set(Math.cos(b.a) * s, Math.sin(b.a) * s)
  })
}

export const AIR = /* glsl */`
#ifndef AIR_ON
#define AIR_ON
uniform vec3 uSun,uSunCol,uHor,uGlow,uZen; uniform float uNight;
vec3 airColor(vec3 d){
  vec2 a=normalize(d.xz+1e-5), b=normalize(uSun.xz+1e-5);
  float s=max(0.,dot(a,b)*.5+.5);
  return mix(uHor,uGlow,pow(s,5.)*smoothstep(.75,.0,d.y));
}
vec3 skyColor(vec3 d){
  float y=max(d.y,0.);
  return mix(airColor(d),uZen,1.-exp(-y*3.4));
}
#endif`

// Дымка для всех материалов сразу.
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vAir;\n#endif'
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vAir = transpose(mat3(viewMatrix)) * mvPosition.xyz;\n#endif'
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\n uniform vec3 fogColor; uniform float fogDensity; varying vec3 vAir;\n${AIR}\n#endif`
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  float airD=length(vAir); float airF=1.-exp(-pow(airD*fogDensity,1.5));
  gl_FragColor.rgb=mix(gl_FragColor.rgb,airColor(vAir/airD),airF*.92);
#endif`
// Доля пикселя шириной p, занятая планкой полуширины w на расстоянии d: тонкие детали вдали бледнеют, а не рвутся.
export const LINE = 'float line(float d,float w,float p){ return clamp((min(d+.5*p,w)-max(d-.5*p,-w))/p,0.,1.); }'
THREE.Material.prototype.onBeforeCompile = function (sh) { Object.assign(sh.uniforms, shared) }

// Всё, что оказалось вплотную к камере, растворяется и не закрывает героя. Материалу нужен alphaToCoverage: тогда видеокарта
// делает поверхность полупрозрачной, а без сглаживания она редеет точками.
// d — расстояние: по умолчанию до точки поверхности; у людей и машин одно на всю фигуру, иначе видно, что внутри.
export const nearFade = (a, b, d = 'distance(vW,cameraPosition)') => `{ float cd=${d}; if(cd<${b.toFixed(2)}){ float fn=fract(52.98*fract(dot(floor(gl_FragCoord.xy),vec2(.0671,.00584)))), fk=smoothstep(${a.toFixed(2)},${b.toFixed(2)},cd); if(uAA>.5){ fk=clamp(fk+(fn-.5)*.25,0.,1.); if(fk<.06) discard; diffuseColor.a*=fk; } else if(fn>fk) discard; } }`
// Бесшовный шум: R — мелкое зерно, G — мягкие пятна, B — трещины.
export function makeNoise(n = 512) {
  const lattice = (p, seed) => {
    const a = new Float32Array(p * p)
    let s = seed
    for (let i = 0; i < a.length; i++) { s = (s * 16807) % 2147483647; a[i] = s / 2147483647 }
    return a
  }
  const layer = (p, seed) => {
    const a = lattice(p, seed), o = new Float32Array(n * n), k = p / n
    for (let y = 0; y < n; y++) {
      const v = y * k, j = v | 0, fy = v - j, wy = fy * fy * (3 - 2 * fy), j0 = j % p * p, j1 = (j + 1) % p * p
      for (let x = 0; x < n; x++) {
        const u = x * k,
          i = u | 0,
          fx = u - i,
          wx = fx * fx * (3 - 2 * fx),
          i1 = (i + 1) % p,
          t = a[j0 + i] + (a[j0 + i1] - a[j0 + i]) * wx,
          b = a[j1 + i] + (a[j1 + i1] - a[j1 + i]) * wx
        o[y * n + x] = t + (b - t) * wy
      }
    }
    return o
  }
  const f = [8, 16, 32, 64, 128, 256].map((p, i) => layer(p, 77 + i * 913)), data = new Uint8Array(n * n * 4)
  for (let i = 0; i < n * n; i++) {
    const soft = f[0][i] * .45 + f[1][i] * .27 + f[2][i] * .16 + f[3][i] * .12, fine = f[3][i] * .25 + f[4][i] * .35 + f[5][i] * .4
    const crack = Math.min(1, Math.abs(f[1][i] * .6 + f[2][i] * .3 + f[3][i] * .1 - .5) * 14)
    data[i * 4] = fine * 255
    data[i * 4 + 1] = Math.max(0, Math.min(1, (soft - .5) * 1.7 + .5)) * 255
    data[i * 4 + 2] = crack * 255
    data[i * 4 + 3] = 255
  }
  const t = new THREE.DataTexture(data, n, n)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 8
  t.needsUpdate = true
  shared.uNoise.value = t
  return t
}

// Карта света фонарей сверху: одна текстура освещает ночью дороги, стены, людей и машины.
export function makeLampMap(map, extra = []) {
  const b = map.bounds, W = 2560, H = Math.round(W * (b.z1 - b.z0) / (b.x1 - b.x0)), c = document.createElement('canvas')
  c.width = W; c.height = H
  const g = c.getContext('2d'), kx = W / (b.x1 - b.x0), kz = H / (b.z1 - b.z0)
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'lighter'
  const spot = (x, z, r, rgb, a) => {
    const u = (x - b.x0) * kx, v = (z - b.z0) * kz, q = r * kx, m = g.createRadialGradient(u, v, 0, u, v, q)
    m.addColorStop(0, `rgba(${rgb},${a})`)
    m.addColorStop(.35, `rgba(${rgb},${a * .45})`)
    m.addColorStop(1, `rgba(${rgb},0)`)
    g.fillStyle = m
    g.fillRect(u - q, v - q, q * 2, q * 2)
  }
  for (const l of map.lamps) spot(l.x + Math.sin(l.a) * 1.9, l.z + Math.cos(l.a) * 1.9, 21, '255,176,96', .85)
  for (const l of extra) spot(l.x, l.z, l.r || 14, l.rgb || '255,214,170', l.a || .5)
  const t = new THREE.CanvasTexture(c)
  t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter
  // Картинка уже на видеокарте: холст больше не нужен, освобождаем память.
  t.onUpdate = () => { t.onUpdate = null; setTimeout(() => { c.width = c.height = 1 }) }
  shared.uLamp.value = t; shared.uLampBox.value.set(b.x0, b.z0, 1 / (b.x1 - b.x0), 1 / (b.z1 - b.z0))
}

// params: обычные параметры материала + grain (пятнистость), scale (размер шума на метр), gloss (отражение), shine (блик солнца).
// extra: куски шейдера. В color доступны vW, vWN, nA, nB (шум), glossV, glowAdd.
export function surface(params = {}, extra = {}) {
  const { grain = .3, scale = .25, gloss = 0, shine = 0, ...rest } = params
  return patch(new THREE.MeshLambertMaterial(rest), { grain, scale, gloss, shine, ...extra })
}
export function patch(m, { grain = .3, scale = .25, gloss = 0, shine = 0, uniforms = {}, vertexPars = '', vertex = '', begin = '', fragmentPars = '', color = '', glow = '', normal = '', uplit = false }) {
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, shared, uniforms)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime; varying vec3 vW; varying vec3 vWN;${uplit ? ' uniform float uNight; uniform vec4 uUp[18]; uniform vec2 uUpA[18]; varying float vUp;' : ''}\n${vertexPars}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${vertex}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${begin}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 w=vec4(transformed,1.); vec3 wn=objectNormal;
        #ifdef USE_INSTANCING
          w=instanceMatrix*w; wn=mat3(instanceMatrix)*wn;
        #endif
        vW=(modelMatrix*w).xyz; vWN=normalize(mat3(modelMatrix)*wn); }${uplit ? '\n        vUp=0.; if(uNight>.01) for(int i=0;i<18;i++){ vec2 q=vW.xz-uUp[i].xy, a=uUpA[i]; float s=max(length(a),.001); a/=s; q=abs(vec2(q.x*a.x+q.y*a.y,q.y*a.x-q.x*a.y))-uUp[i].zw; vUp=max(vUp,s*(1.-smoothstep(0.,1.5,max(q.x,q.y)))); }' : ''}`)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uTime,uAA; uniform sampler2D uNoise,uLamp; uniform vec4 uLampBox; varying vec3 vW; varying vec3 vWN; vec3 glowAdd; float glossV,shineV;${uplit ? ' varying float vUp;' : ''}\n${AIR}\n${fragmentPars}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        glowAdd=vec3(0.); glossV=${gloss.toFixed(3)}; shineV=${shine.toFixed(3)};
        vec2 bUv=abs(vWN.y)>.6?vW.xz:vec2(abs(vWN.x)>abs(vWN.z)?vW.z:vW.x,vW.y);
        vec3 nA=texture2D(uNoise,bUv*${scale.toFixed(4)}).rgb, nB=texture2D(uNoise,bUv.yx*${(scale * .137).toFixed(5)}).rgb;
        ${color}
        diffuseColor.rgb*=1.+((nA.r-.5)*.9+(nA.g-.5)*.6+(nB.g-.5)*.8)*${grain.toFixed(3)};`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${normal}`)
      .replace('#include <opaque_fragment>', `
        ${glow}
        ${uplit ? 'if(uNight>.01&&vUp>.01) outgoingLight+=diffuseColor.rgb*vec3(1.1,.88,.6)*vUp*uNight*(.16+.42*exp(-max(vW.y,0.)*.055))*(1.-.6*clamp(vWN.y,0.,1.));' : ''}
        { vec2 lu=(vW.xz-uLampBox.xy)*uLampBox.zw; if(uNight>.01&&lu.x>0.&&lu.y>0.&&lu.x<1.&&lu.y<1.) outgoingLight+=diffuseColor.rgb*texture2D(uLamp,lu).rgb*uNight*1.15*exp(-max(vW.y-5.,0.)*.22)*(.55+.45*clamp(vWN.y+.35,0.,1.)); }
        if(glossV>.001){ vec3 vd=normalize(vW-cameraPosition), wn=normalize(vWN); if(dot(vd,wn)>0.) wn=-wn; vec3 r=reflect(vd,wn); float fr=.05+.95*pow(clamp(1.-dot(-vd,wn),0.,1.),5.);
          vec3 env=mix(uHor*.32,skyColor(vec3(r.x,abs(r.y),r.z)),smoothstep(-.08,.06,r.y));
          outgoingLight=mix(outgoingLight,env,clamp(fr*glossV,0.,1.)); outgoingLight+=uSunCol*pow(max(dot(r,uSun),0.),260.)*shineV*6.; }
        outgoingLight+=glowAdd;
        #include <opaque_fragment>`)
  }
  m.customProgramCacheKey = () => [grain, scale, gloss, shine, vertexPars, vertex, begin, fragmentPars, color, glow, normal, uplit].join('|')
  return m
}
