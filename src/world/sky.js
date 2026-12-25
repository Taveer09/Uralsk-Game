// Небо, солнце, луна и ход времени. Полный круг суток — 12 минут.
import * as THREE from 'three'
import { AIR, shared } from '../render/surface.js'

export const DAY_SECONDS = 720
const C = (r, g, b) => new THREE.Color(r, g, b)
// Ключи по высоте солнца (синус угла): цвета зенита, горизонта, зарева, солнца и рассеянного света.
const KEYS = [
  { e: -.24, zen: C(.0035, .006, .017), hor: C(.010, .015, .032), glow: C(.013, .018, .036), sun: C(.15, .21, .34), up: C(.074, .094, .148), low: C(.040, .038, .043), exp: 2.3 },
  { e: -.165, zen: C(.009, .016, .045), hor: C(.030, .038, .076), glow: C(.052, .046, .074), sun: C(.13, .19, .32), up: C(.070, .089, .150), low: C(.035, .033, .038), exp: 2.12 },
  { e: -.10, zen: C(.020, .035, .095), hor: C(.075, .085, .150), glow: C(.26, .13, .12), sun: C(.10, .15, .27), up: C(.092, .112, .19), low: C(.042, .038, .042), exp: 1.9 },
  { e: .00, zen: C(.085, .150, .32), hor: C(.34, .32, .37), glow: C(1.15, .50, .20), sun: C(1.1, .42, .14), up: C(.30, .34, .48), low: C(.11, .09, .08), exp: 1.35 },
  { e: .13, zen: C(.110, .235, .51), hor: C(.52, .57, .64), glow: C(1.05, .80, .52), sun: C(2.7, 1.72, .92), up: C(.61, .75, 1.00), low: C(.31, .26, .21), exp: 1.12 },
  { e: .40, zen: C(.085, .225, .58), hor: C(.56, .70, .86), glow: C(.80, .84, .86), sun: C(3.5, 3.05, 2.45), up: C(.72, .91, 1.21), low: C(.41, .365, .30), exp: .94 },
  { e: .90, zen: C(.075, .210, .57), hor: C(.55, .71, .89), glow: C(.66, .78, .90), sun: C(3.8, 3.45, 2.95), up: C(.68, .87, 1.16), low: C(.40, .36, .30), exp: .90 }
]

export function createSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { ...shared, uMoon: { value: new THREE.Vector3() }, uStar: { value: 0 } },
    vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`,
    fragmentShader: `
      uniform float uTime,uStar; uniform sampler2D uNoise; uniform vec3 uMoon; varying vec3 vD;
      ${AIR}
      float h3(vec3 p){ return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453); }
      float cl(vec2 p){ float a=texture2D(uNoise,p*.021).g*.62+texture2D(uNoise,p*.057+.3).g*.27+texture2D(uNoise,p*.17+.7).g*.13+texture2D(uNoise,p*.61).r*.05; return a; }
      void main(){
        vec3 d=normalize(vD); float y=max(d.y,0.), s=max(dot(d,uSun),0.);
        vec3 c=skyColor(d);
        // звёзды и луна
        if(uStar>.01&&d.y>0.){ vec3 q=d*170., i=floor(q); float r=h3(i); float st=smoothstep(.45,.0,length(fract(q)-.5))*step(.9965,r); c+=vec3(.85,.9,1.)*st*uStar*smoothstep(.02,.3,y)*(.35+.65*h3(i+3.))*.55;
          float m=dot(d,uMoon); vec3 mc=vec3(.85,.88,.95)*(.72+.28*texture2D(uNoise,d.xy*2.3).g); c=mix(c,mc*1.3,smoothstep(.99978,.99984,m)*uStar); c+=vec3(.10,.13,.20)*pow(max(m,0.),350.)*uStar; }
        // солнце
        float vis=smoothstep(-.06,.0,uSun.y);
        c+=uSunCol*(pow(s,900.)*.55+pow(s,48.)*.045+pow(s,8.)*.018)*vis;
        c+=uSunCol*9.*smoothstep(.99988,.99994,s)*vis;
        // кучевые облака с тенью снизу
        if(d.y>.015){
          vec2 p=d.xz/(y+.10)*2.1+vec2(uTime*.010,uTime*.004);
          float n=cl(p), a=smoothstep(.565,.70,n)*smoothstep(.015,.16,y);
          float t=cl(p+normalize(uSun.xz+1e-4)*.55), sh=clamp((n-t)*3.2+.55,0.,1.);
          vec3 lit=uSunCol*.24*mix(.55,1.,smoothstep(-.02,.25,uSun.y))+uZen*.25+uHor*.42, dark=uHor*.55+uZen*.35+uGlow*.06;
          vec3 cc=mix(dark,lit,sh*(1.-.45*smoothstep(.68,.9,n))); cc+=uSunCol*pow(s,14.)*.10*vis;
          c=mix(c,mix(cc,airColor(d),smoothstep(.22,.02,y)*.7),a*.92);
        }
        gl_FragColor=vec4(c,1.);
      }`
  })
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat)
  mesh.frustumCulled = false; mesh.renderOrder = -20
  return mesh
}

// Положение солнца на широте Уральска (51,2°) в середине лета. Полдень здесь около 13:30.
export function sunAt(hour, out) {
  const phi = 51.2 * Math.PI / 180, dec = 21 * Math.PI / 180, h = (hour - 13.5) * Math.PI / 12
  const up = Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(h)
  return out.set(-Math.cos(dec) * Math.sin(h), up, -(Math.sin(dec) * Math.cos(phi) - Math.cos(dec) * Math.sin(phi) * Math.cos(h))).normalize()
}

export function createDay(scene, sky) {
  const light = new THREE.DirectionalLight('#fff', 1), hemi = new THREE.HemisphereLight('#fff', '#fff', 1)
  light.castShadow = true
  light.shadow.mapSize.set(2048, 2048)
  const cam = light.shadow.camera
  cam.near = 10; cam.far = 1100
  scene.add(light, light.target, hemi)
  const sun = shared.uSun.value,
    moon = sky.material.uniforms.uMoon.value,
    dir = new THREE.Vector3(),
    right = new THREE.Vector3(),
    up = new THREE.Vector3(),
    q = new THREE.Vector3(),
    Y = new THREE.Vector3(0, 1, 0)
  const D = { hour: 9.5, exposure: 1, light, hemi, night: 0, set, tick, follow }
  function set(hour) {
    D.hour = (hour % 24 + 24) % 24
    sunAt(D.hour, sun)
    const e = sun.y
    let i = 0
    while (i < KEYS.length - 2 && e > KEYS[i + 1].e) i++
    const a = KEYS[i], b = KEYS[i + 1], k = THREE.MathUtils.smootherstep(e, a.e, b.e), mix = (o, n) => o.copy(a[n]).lerp(b[n], k)
    mix(shared.uZen.value, 'zen'); mix(shared.uHor.value, 'hor'); mix(shared.uGlow.value, 'glow')
    D.exposure = a.exp + (b.exp - a.exp) * k
    D.night = shared.uNight.value = 1 - THREE.MathUtils.smoothstep(e, -.09, .07)
    sky.material.uniforms.uStar.value = 1 - THREE.MathUtils.smoothstep(e, -.2, -.05)
    // Луна напротив солнца, но не ниже 25°, чтобы ночью были видны объёмы.
    moon.set(-sun.x, Math.max(.45, -sun.y), -sun.z).normalize()
    const isSun = e > -.045
    dir.copy(isSun ? sun : moon); if (isSun && dir.y < .055) { dir.y = .055; dir.normalize() }
    mix(light.color, 'sun')
    // Пока солнце сменяется луной, прямой свет гаснет, поэтому тени не прыгают.
    light.intensity = 1.75 * (isSun ? THREE.MathUtils.smoothstep(e, -.045, .03) : THREE.MathUtils.smoothstep(-e, .045, .13))
    shared.uSunCol.value.copy(light.color).multiplyScalar(isSun ? THREE.MathUtils.smoothstep(e, -.05, .02) : 0)
    mix(hemi.color, 'up'); mix(hemi.groundColor, 'low'); hemi.intensity = 1.35 + .85 * D.night
  }
  function tick(dt, speed = 1) { set(D.hour + dt * 24 / DAY_SECONDS * speed) }
  // Тень следует за игроком, шагая ровно по точкам карты теней, чтобы края не дрожали.
  function follow(p, size) {
    // Смещение растёт с размером точки карты теней: меньше — стены полосатые, больше — под балконами светлые щели.
    if (cam.right !== size) {
      light.shadow.bias = -.0002 * size / 95
      light.shadow.normalBias = .1 * size / 95
      cam.left = cam.bottom = -size
      cam.right = cam.top = size
      cam.updateProjectionMatrix()
    }
    right.copy(Y).cross(dir).normalize(); up.copy(dir).cross(right)
    const t = size * 2 / light.shadow.mapSize.x, a = Math.round(p.dot(right) / t) * t, b = Math.round(p.dot(up) / t) * t, c = p.dot(dir)
    q.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(dir, c)
    light.target.position.copy(q); light.position.copy(q).addScaledVector(dir, 520); light.target.updateMatrixWorld()
  }
  set(D.hour)
  return D
}
