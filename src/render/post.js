// Финальная обработка: затенение в углах, свечение, экспозиция, размытие на скорости.
import * as THREE from 'three'

const quad = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`
export function createPost(renderer) {
  const type = THREE.HalfFloatType
  const main = new THREE.WebGLRenderTarget(4, 4, { type, samples: 4 })
  main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType)
  const plain = o => new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, ...o })
  const half = [plain({ type }), plain({ type })], ao = [plain({ format: THREE.RedFormat }), plain({ format: THREE.RedFormat })]
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), scene = new THREE.Scene(), mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2))
  mesh.frustumCulled = false; scene.add(mesh)
  const pass = (fragmentShader, uniforms, defines) => new THREE.ShaderMaterial({ vertexShader: quad, fragmentShader, uniforms, defines: defines || {},
    depthTest: false, depthWrite: false })
  const DEP = 'uniform sampler2D z; uniform float near,far; float dep(vec2 u){ float d=texture2D(z,u).r; return near*far/(far-d*(far-near)); }'
  const nf = () => ({ z: { value: main.depthTexture }, near: { value: 1 }, far: { value: 1 } })
  const occl = pass(`${DEP} uniform vec2 px,k; varying vec2 vUv;
    vec3 pos(vec2 u){ float d=dep(u); return vec3((u*2.-1.)*k*d,-d); }
    void main(){
      vec3 p=pos(vUv); float d=-p.z; if(d>170.){ gl_FragColor=vec4(1.); return; }
      vec3 r=pos(vUv+vec2(px.x,0.))-p, l=p-pos(vUv-vec2(px.x,0.)), t=pos(vUv+vec2(0.,px.y))-p, b=p-pos(vUv-vec2(0.,px.y));
      vec3 n=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(t.z)<abs(b.z)?t:b));
      float a=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2831, R=clamp(d*.06,.35,2.2), o=0.;
      for(int i=0;i<9;i++){ float f=(float(i)+.5)/9.; a+=2.39996; vec2 u=vUv+vec2(cos(a),sin(a))*sqrt(f)*R/(d*k)*.5; vec3 v=pos(u)-p; float q=dot(v,v); o+=max(0.,dot(v,n)-.02*R-.0012*d)/(q/R+.18*R)*smoothstep(R*R*2.2,0.,q); }
      gl_FragColor=vec4(mix(clamp(1.-o*.155,0.,1.),1.,smoothstep(90.,170.,d)));
    }`, { ...nf(), px: { value: new THREE.Vector2() }, k: { value: new THREE.Vector2() } })
  const soft = pass(`${DEP} uniform sampler2D t; uniform vec2 px; varying vec2 vUv; void main(){ float d=dep(vUv),s=0.,w=0.; for(int i=-2;i<2;i++) for(int j=-2;j<2;j++){ vec2 u=vUv+(vec2(float(i),float(j))+.5)*px; float q=max(.001,1.-abs(dep(u)-d)/(d*.03+.05)); s+=texture2D(t,u).r*q; w+=q; } gl_FragColor=vec4(s/w); }`, { ...nf(), t: { value: ao[0].texture }, px: { value: new THREE.Vector2() } })
  const bright = pass(`uniform sampler2D t; uniform float e; varying vec2 vUv; void main(){ vec3 c=min(texture2D(t,vUv).rgb*e,vec3(12.)); if(!(c.r+c.g+c.b<1e3)) c=vec3(0.); float l=max(c.r,max(c.g,c.b)); gl_FragColor=vec4(c*smoothstep(1.,2.6,l),1.); }`, { t: { value: main.texture }, e: { value: 1 } })
  const blur = pass(`uniform sampler2D t; uniform vec2 d; varying vec2 vUv; void main(){ vec3 c=texture2D(t,vUv).rgb*.2; for(int i=1;i<6;i++){ float w=.2-float(i)*.032; vec2 o=d*(float(i)*1.7-.5); c+=(texture2D(t,vUv+o).rgb+texture2D(t,vUv-o).rgb)*w*.62; } gl_FragColor=vec4(c,1.); }`, { t: { value: null }, d: { value: new THREE.Vector2() } })
  const final = pass(`
    uniform sampler2D t,b,a; uniform float speed,time,flash,e,ao; varying vec2 vUv;
    float h1(float n){ return fract(sin(n*91.17)*4373.13); }
    vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
    void main(){
      vec2 c=vUv-.5; float r=length(c); vec3 col=texture2D(t,vUv).rgb; if(!(col.r+col.g+col.b<1e6)) col=texture2D(t,vUv+vec2(0.,.003)).rgb;
      // лёгкое размытие от центра на большой скорости
      if(speed>.03){ float j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))); vec2 s=c*speed*.013*smoothstep(.16,.72,r); for(int i=1;i<11;i++) col+=min(texture2D(t,vUv-s*(float(i)+j-.5)).rgb,vec3(9.)); col/=11.; }
      col*=mix(1.,texture2D(a,vUv).r,ao);
      col*=e; col+=texture2D(b,vUv).rgb*.30; col+=flash;
      col=aces(col*.82);
      float l=dot(col,vec3(.3,.59,.11)); col=mix(vec3(l),col,.94);
      col*=1.-smoothstep(.42,1.02,r)*.26;
      col=mix(col*12.92,1.055*pow(col,vec3(1./2.4))-.055,step(.0031308,col));
      gl_FragColor=vec4(col+(h1(vUv.x*913.+vUv.y*7177.+fract(time))-.5)/170.,1.);
    }`, { t: { value: main.texture }, b: { value: half[0].texture }, a: { value: ao[1].texture }, speed: { value: 0 }, time: { value: 0 },
      flash: { value: 0 }, e: { value: 1 }, ao: { value: 1 } })
  const draw = (mat, target) => { mesh.material = mat; renderer.setRenderTarget(target); renderer.render(scene, cam) }
  let useAo = true
  return {
    main, final,
    size(w, h) {
      main.setSize(w, h)
      for (const x of half) x.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2))
      for (const x of ao) x.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1))
      occl.uniforms.px.value.set(2 / w, 2 / h); soft.uniforms.px.value.set(2 / w, 2 / h)
    },
    samples(n) { if (main.samples !== n) { main.samples = n; main.dispose() } },
    ao(on) { useAo = on; final.uniforms.ao.value = on ? 1 : 0 },
    render(world, camera, exposure = 1) {
      renderer.setRenderTarget(main); renderer.render(world, camera)
      if (useAo) {
        for (const m of [occl, soft]) { m.uniforms.near.value = camera.near; m.uniforms.far.value = camera.far }
        const t = Math.tan(camera.fov * Math.PI / 360); occl.uniforms.k.value.set(t * camera.aspect, t)
        draw(occl, ao[0]); draw(soft, ao[1])
      }
      bright.uniforms.e.value = final.uniforms.e.value = exposure
      draw(bright, half[0])
      const w = half[0].width, h = half[0].height
      for (let i = 0; i < 2; i++) {
        blur.uniforms.t.value = half[0].texture
        blur.uniforms.d.value.set((1 + i) / w, 0)
        draw(blur, half[1])
        blur.uniforms.t.value = half[1].texture
        blur.uniforms.d.value.set(0, (1 + i) / h)
        draw(blur, half[0])
      }
      draw(final, null)
    }
  }
}
