// Дома: стены по контурам с карты, отделку и окна рисует шейдер, балконы и крыши объёмные.
import * as THREE from 'three'
import earcut from 'earcut'
import { surface, LINE } from '../render/surface.js'
import { COTTAGE, FACADES, NAMED, SPOTS, inSamal } from '../data/facades.js'
import { KIND } from './map.js'

const CHUNK = 420
const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s) }
const pick = (a, r) => a[Math.floor(r * a.length) % a.length]
// Краски чуть выгоревшие: насыщенность 0,68, яркость прежняя.
export const rgb = h => {
  const n = parseInt(h.slice(1), 16), c = [n >> 16, n >> 8 & 255, n & 255].map(v => (v / 255) ** 2.2), l = c[0] * .3 + c[1] * .59 + c[2] * .11
  return c.map(v => Math.round(255 * (l + (v - l) * .68) ** (1 / 2.2)))
}
export const faded = h => '#' + rgb(h).map(v => v.toString(16).padStart(2, '0')).join('')

// Обычные дома, для которых фото нет: [стена, отделка, материал]. Набор цветов — с улиц Уральска.
const HOUSE = [['#5a4638', '#e6e2d8', 2], ['#6b5442', '#3f78a8', 2], ['#4f4038', '#dcd6c8', 2], ['#b5a890', '#e8e4da', 1], ['#a59d90', '#d8d4cc', 1],
  ['#c0b193', '#e9e3d4', 1], ['#96573f', '#d9c7b0', 1], ['#d8ceba', '#f2eee4', 0], ['#cbb78f', '#f0e8d4', 0], ['#e2ddd2', '#5f8aa8', 0], ['#3f7f70', '#ecebe4', 3], ['#41709c', '#eef0f0', 3], ['#8c9a76', '#eeece2', 3], ['#dcd8cc', '#7a5a48', 5], ['#bfa47c', '#e7dcc4', 1]]
const LOW = [['#9b968c', '#d8d6d0', 1], ['#a79f93', '#dcd8d0', 1], ['#8e8a82', '#cfccc6', 1], ['#96583e', '#cdb8a2', 1], ['#a56a48', '#d8c6ae', 1],
  ['#c8b99c', '#e8dfcc', 1], ['#9d9385', '#d5d0c6', 1]]
const TINY = [['#d6bd86', '#f0e6cc', 0], ['#cfc4ae', '#efe9dc', 0], ['#a79f93', '#dcd8d0', 1], ['#96583e', '#cdb8a2', 1], ['#d2a98c', '#f0e4d8', 0]]
const TALL = [['#c9c2b6', '#e2ded6', 4], ['#bdb6aa', '#dcd8d0', 4], ['#d6d1c6', '#b88a68', 4], ['#b8997a', '#dccdb4', 1], ['#c4beb4', '#8ea4b0', 4]]
const CIVIC = [['#d6cbb6', '#efe9dc', 0], ['#c8c3ba', '#e4e1da', 4], ['#e0dbd0', '#f3f0ea', 0], ['#a4644a', '#d4c0a8', 1], ['#d5bd8a', '#efe6cc', 0],
  ['#9aa2a6', '#d2d8da', 5], ['#bcab92', '#dfd4c0', 1], ['#e4e2dc', '#4c7fa8', 5]]
const TRADE = [['#985a42', '#d8c4a8', 1], ['#a2744e', '#7c5638', 1], ['#d4a294', '#f3e9e0', 0], ['#dabb74', '#f4ecd6', 0], ['#cdcec8', '#f2f2ee', 0],
  ['#8e4636', '#c9ae90', 1], ['#84aeac', '#f0f2ee', 0], ['#e0d6c0', '#f5f0e4', 0]]
const PLAIN = { [KIND.shed]: [['#9a948a', '#b4aea4', 1], ['#8c8a84', '#a8a6a0', 4], ['#7f8a90', '#9aa4a8', 5], ['#8d5c48', '#a8806a', 1]],
  [KIND.plant]: [['#a8a196', '#c2bcb0', 4], ['#9c6a50', '#b89880', 1], ['#a3a8a8', '#c4c8c8', 5]], [KIND.church]: [['#e6e2d8', '#f6f4ee', 0]], [KIND.mosque]: [['#e7e2d6', '#d0b985', 0]], [KIND.site]: [['#9c9a96', '#9c9a96', 4]] }
const ROOF = ['#7a3a32', '#6a4a3a', '#4c6a58', '#48617a', '#8a8780', '#7f7c76', '#96938c', '#8c4438', '#5f6466']
const cottage = b => b.kind === KIND.house && inSamal(b.cx, b.cz)
const look = (b, s) => cottage(b) ? pick(COTTAGE, s) : b.kind === KIND.house ? pick(HOUSE, s) : b.kind === KIND.flats ? pick(b.floors > 6 ? TALL : b.floors < 4 ? TINY : LOW, s) : b.kind === KIND.civic ? pick(CIVIC, s) : b.kind === KIND.merchant ? pick(TRADE, s) : pick(PLAIN[b.kind] || CIVIC, s)

// Кому из домов достались настоящие цвета.
export function assignLooks(map) {
  const own = new Map(), kx = 111320 * Math.cos(51.206 * Math.PI / 180)
  for (const b of map.buildings) if (b.name && b.kind >= 0) for (const [re, v] of NAMED) if (re.test(b.name)) { own.set(b, v); break }
  const grab = (x, z, v, reach) => {
    let best = null, bd = reach
    for (const b of map.query(x - reach, z - reach, x + reach, z + reach)) {
      if (b.kind < 0 || own.has(b) || b.w * b.d < 70) continue
      let d = map.inRing(b.ring, x, z) ? 0 : 1e9
      if (d) for (let i = 0, n = b.ring.length; i < n; i += 2) {
        const ax = b.ring[i],
          az = b.ring[i + 1],
          ex = b.ring[(i + 2) % n] - ax,
          ez = b.ring[(i + 3) % n] - az,
          t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)))
        d = Math.min(d, Math.hypot(ax + ex * t - x, az + ez * t - z))
      }
      if (d < bd) { bd = d; best = b }
    }
    if (best) own.set(best, v)
  }
  for (const [x, z, v] of SPOTS) grab(x, z, v, 30)
  for (const [la, lo, ...v] of FACADES) grab((lo - 51.3765) * kx, (51.206 - la) * 111320, v, 32)
  return own
}

export const BAY = [2.7, 3.1, 3.4, 5, 5, 2.6, 3, 3, 3]
export function facadeMaterial() {
  return surface({ grain: .16, scale: .5 }, {
    uplit: true,
    vertexPars: 'attribute vec4 aCol,aTrim,aWall,aInfo; varying vec4 vWall,vInfo; varying vec3 vCol,vTrim;',
    vertex: 'vWall=aWall; vInfo=vec4(aInfo.x,aInfo.y,aInfo.z,aInfo.w); vCol=pow(aCol.rgb,vec3(2.2)); vTrim=pow(aTrim.rgb,vec3(2.2));',
    fragmentPars: `varying vec4 vWall,vInfo; varying vec3 vCol,vTrim;
      float hs(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453); }
      ${LINE}
      float box1(float x,float a,float b,float w){ return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x)); }`,
    // vWall: метры вдоль стены, высота от земли, длина стены, высота стены.
    // vInfo: тип + 10*материал, случайное число, этажи, вид поверхности (0 стена, 1 плоская крыша, 2 железо, 3 шифер, 4 гладкая).
    color: `
      float dist=length(vW-cameraPosition); diffuseColor.rgb=vCol;
      if(vInfo.w>.5){
        float cl=smoothstep(110.,20.,dist);
        if(vInfo.w>1.5&&vInfo.w<2.5){ float rb=fract(vWall.x/.48); diffuseColor.rgb*=1.-.35*cl*smoothstep(.07,.0,min(rb,1.-rb)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.20,.11,.07),smoothstep(.60,.85,nB.g)*.35); shineV=.05; }
        else if(vInfo.w>2.5&&vInfo.w<3.5){ diffuseColor.rgb*=1.+.22*cl*sin(vWall.x*42.); diffuseColor.rgb*=.80+.45*nB.g; }
        else if(vInfo.w<1.5){ diffuseColor.rgb*=.72+.55*nB.g; }
      } else {
        float kk=floor(vInfo.x+.5), mt=floor(kk/10.), kind=kk-mt*10., blank=step(6.5,mt); if(blank>.5) mt=5.; float sd=vInfo.y, u=vWall.x, y=vWall.y, L=vWall.z, H=vWall.w, fl=max(1.,vInfo.z), fh=H/fl;
        float bay=kind<.5?2.7:kind<1.5?3.1:kind<2.5?3.4:kind<4.5?5.:kind<5.5?2.6:3.;
        float nb=max(1.,floor(L/bay)), cu=u/L*nb, ci=floor(cu), fu=fract(cu), cw=L/nb, cy=y/fh, fi=floor(cy), fv=fract(cy);
        float wu=max(fwidth(cu)*.6,.003), wv=max(fwidth(cy)*.6,.003), rnd=hs(vec3(ci,fi,sd*91.)), rn2=hs(vec3(ci*3.1,fi+7.,sd*57.));
        vec3 wall=vCol, trim=vTrim; float cl=smoothstep(60.,14.,dist), mid=smoothstep(300.,60.,dist);
        // ---------- материал стены ----------
        if(mt>.5&&mt<1.5){ float row=floor(y/.077), bu=u/.26+mod(row,2.)*.5, by=y/.077, fbu=fwidth(u)/.26, fby=fwidth(by); vec2 bq=abs(vec2(fract(bu),fract(by))-.5); float id=hs(vec3(floor(bu),row,3.)), c2=smoothstep(30.,8.,dist);
          float mr=max(smoothstep(.5-.022-fbu,.5-.022+fbu*.3,bq.x)*min(1.,.05/fbu),smoothstep(.5-.07-fby,.5-.07+fby*.3,bq.y)*min(1.,.14/fby)); wall*=1.+((id-.5)*.17+(step(.93,id)*-.12))*c2; wall=mix(wall,wall*.62+vec3(.085),mr*.7*smoothstep(60.,20.,dist)); wall*=.93+.14*hs(vec3(floor(u/1.7),floor(y/1.1),sd)); }
        else if(mt>1.5&&mt<2.5){ float lg=fract(y/.24); wall*=mix(1.,.45+.8*sqrt(max(0.,1.-pow(lg*2.-1.,2.))),cl); wall*=.8+.5*texture2D(uNoise,vec2(u*.06,y*1.9)).r; }
        else if(mt>2.5&&mt<3.5){ float pl=fract(y/.14); wall*=1.-.38*cl*smoothstep(.12,.0,pl); wall=mix(wall,wall*1.5+.05,smoothstep(.62,.8,nA.g)*.35); }
        else if(mt>3.5&&mt<4.5){ float sm=max(smoothstep(.012+wu,.012,min(fu,1.-fu)),smoothstep(.016+wv,.016,min(fv,1.-fv))); wall*=1.-sm*.42*mid; wall*=.92+.16*hs(vec3(ci,fi,sd*7.)); }
        else if(mt>4.5&&mt<5.5){ float sm=max(smoothstep(.03,.0,fract(u/1.2)),smoothstep(.03,.0,fract(y/.6))); wall*=1.-.22*sm*cl; shineV=.03; }
        // грязь: подтёки сверху, пыль снизу
        float st=texture2D(uNoise,vec2(u*.11+sd,y*.013)).g; wall*=1.-.26*smoothstep(.45,.8,st)*smoothstep(0.,.9,y/H);
        wall=mix(wall,wall*vec3(.70,.64,.56),smoothstep(1.6,.0,y+nA.g*.8)*.7);
        // ---------- окна ----------
        float x0=kind<.5?.31:kind<1.5?.25:kind<2.5?.20:.28, x1=1.-x0, y0=kind<.5?.34:kind>1.5&&kind<2.5?.25:.30, y1=kind<.5?.80:.83;
        float has=step(1.8,L)*step(kind>2.5&&kind<4.5?.5:.05,rn2);
        if(kind>2.5&&kind<3.5) has=0.;
        if(kind>5.5&&kind<7.5){ x0=.36; x1=.64; y0=.30; y1=.74; has=step(3.,L); }
        if(mt>5.5){ x0=.03; x1=.97; y0=.05; y1=.95; has=1.; }
        float shop=step(fi,.5)*(kind>1.5&&kind<2.5?step(.35,sd):kind>.5&&kind<1.5?step(.62,sd)*step(12.,L):0.); if(mt>5.5) shop=0.; if(blank>.5) has=shop=0.;
        // магазины: у каждого три секции, в средней дверь; ten — кто там: полки, кафе или закрыто
        float ten=hs(vec3(floor(ci/3.),sd*13.,5.)), ten2=hs(vec3(floor(ci/3.),sd*29.,8.)), entry=shop*step(abs(mod(ci,3.)-1.),.5);
        if(shop>.5){ x0=.07; x1=.93; y0=entry>.5?.012:.13; y1=.78; has=1.; wall=mix(wall,trim,.45);
          vec3 fas=ten2<.3?vec3(.62,.60,.56):ten2<.5?vec3(.060,.066,.075):ten2<.66?vec3(.05,.10,.19):ten2<.8?vec3(.27,.050,.042):ten2<.9?vec3(.055,.15,.085):vec3(.36,.24,.10);
          float fb=box1(fv,.815,.965,wv)*box1(mod(cu,3.)/3.,.012,.988,wu*.34); wall=mix(wall,fas*(.92+.12*nA.g),fb); wall*=1.-.45*box1(fv,.79,.815,wv); }
        bool isDoor=blank<.5&&((kind>.5&&kind<2.5&&shop<.5&&fi<.5&&L>13.&&abs(mod(ci,5.)-2.)<.5)||(kind>4.5&&kind<5.5&&fi<.5&&ci==floor(nb*.5)&&L>9.)); if(isDoor) has=0.;
        float balc=(kind>.5&&kind<1.5&&fl>3.5&&fi>.5&&L>14.&&abs(mod(ci+floor(sd*3.),3.)-1.)<.5)?1.:0.;
        if(balc>.5){ x0=.14; x1=.86; y0=.04; } if(fi>fl-.5) has=0.;
        float ax=(fu-.5)/(x1-x0)*2., arch=(kind>4.5&&sd>.45&&mt<5.5)?smoothstep(.0,.03,fv-(y1-.13*ax*ax)):0.;
        float win=box1(fu,x0,x1,wu)*box1(fv,y0,y1,wv)*has*(1.-arch);
        float px=.07/cw, py=.07/fh, big=kind<.5||kind>4.5?1.9:1.;
        float cas=clamp(box1(fu,x0-px*big,x1+px*big,wu)*box1(fv,y0-py*big,y1+py*(big+.4),wv)*has*(1.-smoothstep(.0,.03,fv-(y1+py*big-.13*ax*ax)*(arch>0.||(kind>4.5&&sd>.45)?1.:9.)))-win,0.,1.);
        wall=mix(wall,trim,cas*(kind<.5||kind>4.5?.95:mt>.5&&mt<1.5?.25:.45)*step(mt,5.5));
        wall=mix(wall,vec3(.50,.50,.49),box1(fu,x0-px,x1+px,wu)*box1(fv,y0-py*1.6,y0-py*.4,wv)*has*step(mt,5.5)*step(balc+shop,.5)*mid);
        { float sk=(y0-py*1.6-fv)/.24, sx=min(fu-x0,x1-fu)/(x1-x0); wall*=1.-(.10+.16*smoothstep(.3,.8,nA.g))*smoothstep(0.,.06,sk)*(1.-smoothstep(.1,1.,sk+texture2D(uNoise,vec2(u*.5,sd)).r*.5))*smoothstep(-.02,.12,sx)*has*step(mt,5.5)*mid; }
        // ставни у частных домов
        if(kind<.5&&sd>.52&&mt<4.5){ float sw=(x1-x0)*.46; float sh=(box1(fu,x0-px*2.-sw,x0-px*2.,wu)+box1(fu,x1+px*2.,x1+px*2.+sw,wu))*box1(fv,y0,y1,wv)*has; wall=mix(wall,mix(trim,vec3(.12,.30,.46),step(.76,sd))*(.86+.14*step(.5,fract(y*9.))),sh); }
        // стекло: тёмная комната, шторы, рама, отражение неба
        float wx=(fu-x0)/(x1-x0), wy=(fv-y0)/(y1-y0), sash=.050/(cw*(x1-x0));
        float parts=shop>.5?2.:kind>1.5&&kind<4.5?2.:1.; float mx=abs(fract(wx*parts+.5)-.5)/parts; if(parts<1.5&&shop<.5) mx=min(mx,abs(wx-.62)); if(entry>.5) mx=min(abs(wx-.5),abs(abs(wx-.5)-.22)); float my=min(wy,1.-wy);
        float frm=max(line(min(mx,min(wx,1.-wx)),sash,wu*1.67/(x1-x0)),line(min(my,abs(wy-(kind<.5||kind>4.5?.68:shop>.5?.80:-1.))),sash,wv*1.67/(y1-y0)));
        vec3 room=mix(vec3(.020,.024,.030),vec3(.055,.050,.045),rnd), drape=mix(vec3(.42,.39,.35),mix(vec3(.38,.20,.16),vec3(.20,.28,.36),step(.5,rn2)),step(.72,rnd));
        // Комната за стеклом: луч взгляда продолжается внутрь до стен, пола, потолка и мебели.
        vec3 inside=room, lit=vec3(.45+.55*wy); float nearK=smoothstep(95.,60.,dist)*step(mt,5.5);
        vec3 TT=normalize(cross(vec3(0.,1.,0.),vWN)+vec3(1e-6)); TT*=dot(dFdx(vW),TT)*dFdx(u)+dot(dFdy(vW),TT)*dFdy(u)<0.?-1.:1.;
        if(nearK>.01&&win>.01){
          vec3 rd=normalize(vW-cameraPosition), r=vec3(dot(rd,TT),rd.y,max(.06,-dot(rd,normalize(vWN)))); if(abs(r.x)<.001) r.x=.001; if(abs(r.y)<.001) r.y=.001;
          float dp=shop>.5?5.:3.4; vec3 o=vec3(fu*cw,fv*fh,0.);
          float tx=((r.x>0.?cw:0.)-o.x)/r.x, ty=((r.y>0.?fh:0.)-o.y)/r.y, tz=dp/r.z, t=min(tx,min(ty,tz)); vec3 h=o+r*t, pc=mix(vec3(.66,.60,.48),mix(vec3(.50,.58,.60),vec3(.62,.50,.46),step(.6,rn2)),step(.4,rnd));
          if(t==ty) pc=r.y>0.?vec3(.78,.77,.74):mix(vec3(.34,.22,.13),vec3(.42,.40,.37),shop)*(.85+.15*step(.08,fract(h.x/.5)));
          else if(shop>.5&&h.y<2.3){ float sx=t==tz?h.x+ci*cw:h.z+9.;
            if(ten<.52){ float row=floor(h.y/.37), f=fract(h.y/.37), run=floor(sx/.55+row*.37), hh=hs(vec3(run,row,rnd*7.)), q=fract(sx/.115); vec3 good=(.5+.42*cos(6.2832*(hs(vec3(run,row,2.))+vec3(0.,.33,.67)))); good=mix(vec3(dot(good,vec3(.333))),good,.42)*(.35+.5*hh); good*=(.72+.28*smoothstep(0.,.16,min(q,1.-q)))*(q>.3&&q<.7&&f>.28&&f<.42?1.5:1.);
              pc=f<.09?vec3(.60,.59,.56):f<.42+.40*hh?good:vec3(.085,.080,.075); pc=mix(pc,vec3(.26,.25,.24),smoothstep(.10,.32,fwidth(sx)/.115)*.55*step(.09,f)); }
            else { pc=mix(vec3(.40,.31,.23),vec3(.52,.50,.46),step(.5,ten2)); vec2 pq=abs(vec2(fract(sx/1.5)-.5,h.y-1.55))-vec2(.20,.34); float pm=max(pq.x,pq.y); if(pm<.025&&hs(vec3(floor(sx/1.5),7.,sd*3.))>.52) pc=pm>0.?vec3(.05):vec3(.20,.17,.13)+.35*hs(vec3(floor(sx/1.5),2.,sd))*texture2D(uNoise,vec2(sx,h.y)*.35).rgb; pc*=h.y<.95?.6:1.; } }
          else if(shop<.5&&t==tz){ float w0=.12+.45*rn2; if(h.x/cw>w0&&h.x/cw<w0+.3&&h.y<fh*.72) pc=mix(vec3(.30,.19,.12),vec3(.62,.60,.56),step(.55,rnd))*(.8+.2*step(.03,abs(fract((h.x/cw-w0)/.15)-.5)-.44)); }
          float tm=(shop>.5?2.1:1.5)/r.z; vec3 m=o+r*tm; float mw=shop>.5?.16:.24; if(tm<t&&m.y<(shop>.5?1.05:.78)&&m.x/cw>mw&&m.x/cw<1.-mw*.6&&rn2>.25){ pc=shop>.5?vec3(.60,.58,.54)*(m.y>.98?1.25:.8):mix(vec3(.36,.24,.15),vec3(.40,.42,.46),rnd); h=m; }
          float fall=1./(1.+h.z*h.z*.16); inside=mix(room,pc*(.045+.20*fall),nearK); lit=mix(lit,pc*(.75+.75*smoothstep(0.,fh,h.y))*(.55+.45*fall)*1.25,nearK);
        }
        float open=.16+.34*rn2; float dr=1.-smoothstep(open-.02,open+.02,abs(wx-.5)); dr=(1.-dr)*step(.28,rnd)*step(shop,.5)*step(mt,5.5)*(.8+.2*sin(wx*60.)); float shut=shop*step(.80,ten); if(shut>.5){ dr=.9*step(entry,.5); drape=vec3(.50,.49,.46)*(.80+.20*mix(1.,step(.22,fract(y/.055)),cl)); }
        vec3 pane=mix(inside,drape*.55,dr*.8); pane*=1.-.55*smoothstep(1.-.13,1.,wy)-.30*smoothstep(.07,.0,wx);
        // вечером окна загораются по одному
        float on=step(1.-uNight*(kind<.5?.42:shop>.5?.85:kind>4.5?.40:kind>1.5?.30:.58),shop>.5?(shut>.5?-1.:ten2):fract(rnd*7.13+rn2*3.7))*step(.02,uNight);
        vec3 lamp=mix(vec3(1.25,.72,.33),vec3(1.05,.92,.72),step(.55,rn2)); if(rn2>.93) lamp=vec3(.45,.65,1.05); if(shop>.5) lamp=ten<.52?vec3(1.02,.97,.86):vec3(1.2,.80,.44);
        vec3 frame=mix(vec3(.74,.75,.75),trim,kind<.5||kind>4.5?.6:.15);
        pane=mix(pane,frame,frm*(mt>5.5?.5:1.));
        wall=mix(wall,pane,win); glossV=win*(1.-frm)*(mt>5.5?1.6:.95); shineV=max(shineV,win*(1.-frm)*.5);
        glowAdd+=lamp*win*(1.-frm)*on*(shop>.5?.36:.46)*mix(lit,vec3(.62,.58,.5),dr*.6)*(1.-dr*.35);
        // подъезды и двери
        if(isDoor){ float dw=.55/cw; float dr2=box1(fu,.5-dw,.5+dw,wu)*(1.-smoothstep(2.15,2.2,y)); vec2 dq=vec2((fu-.5)*cw,y); vec3 dc=mix(vec3(.15,.155,.17),mix(vec3(.20,.105,.06),vec3(.07,.12,.10),step(.75,sd)),step(.4,sd))*(.9+.2*nA.g);
          float jam=max(step(.49,abs(dq.x)),step(2.08,y)); vec2 pp=abs(vec2(abs(dq.x)-(kind>4.5?.24:0.),abs(y-1.08)-.5))-vec2(kind>4.5?.15:.33,.36); float pe=max(pp.x,pp.y); dc*=1.-.45*smoothstep(.02,.0,abs(pe))+.18*smoothstep(.035,.02,abs(pe+.03));
          if(kind>4.5&&pe<-.02&&y>1.2){ dc=vec3(.05,.06,.07); glossV=.9; } dc*=1.-.7*smoothstep(.012,.0,abs(dq.x))*step(4.5,kind); dc=mix(dc,trim*.85,jam);
          float hd=max(abs(dq.x-(kind>4.5?.06:.36))-.016,abs(y-1.05)-.11); dc=mix(dc,vec3(.62,.60,.55),step(hd,0.)); if(kind<4.5){ vec2 ip=abs(vec2(dq.x+.36,y-1.42))-vec2(.055,.1); if(max(ip.x,ip.y)<0.) dc=ip.y>-.05&&y>1.42?vec3(.35,.42,.36):vec3(.30,.31,.33); }
          wall=mix(wall,dc,dr2); glossV*=1.-dr2; glowAdd*=1.-dr2; float nav=box1(fu,.5-dw*1.7,.5+dw*1.7,wu)*box1(y,2.32,2.52,.02); wall=mix(wall,vec3(.45),nav); }
        // гаражи: у длинной стены ворота в ряд, у маленьких — только с одной стороны
        if(kind>2.5&&kind<3.5&&L>2.9&&sd>-.5){ float gw=L/max(1.,floor(L/3.7)), gi=floor(u/gw), gx=(fract(u/gw)-.5)*gw, turn=dot(vWN.xz,vec2(cos(sd*6.2832),sin(sd*6.2832))), gn=hs(vec3(gi,sd*17.,2.)); vec2 gq=vec2(abs(gx),y);
          float leaf=step(L>9.?0.:.72,turn)*step(gq.x,1.28)*step(y,2.12); vec3 gc=gn<.3?vec3(.10,.17,.13):gn<.55?vec3(.24,.075,.045):gn<.78?vec3(.26,.27,.27):vec3(.07,.13,.22); gc*=.8+.35*nA.g; gc=mix(gc,vec3(.20,.09,.04),smoothstep(.55,.8,nB.r+.3*nA.r)*smoothstep(1.6,.0,y)*.7);
          float ed=min(min(1.28-gq.x,2.12-y),abs(gx)); gc*=.45+.55*smoothstep(.02,.05+wu*cw,ed); gc*=1.-.3*smoothstep(.03,.0,abs(y-1.1))*step(.1,gq.x); if(max(abs(gx-.14)-.07,abs(y-1.02)-.05)<0.) gc=vec3(.42);
          wall=mix(wall,gc,leaf); }
        // цоколь, межэтажные пояса, карниз
        float base=kind<.5?.55:.8; wall=mix(wall,mix(vec3(.30,.29,.28),vCol*.55,.4),smoothstep(base+.02,base-.02,y)*step(shop,.5)*step(mt,5.5)*(kind>2.5&&kind<3.5?0.:1.));
        if(kind>4.5||(kind>1.5&&mt<.5)){ float belt=smoothstep(.03+wv,.03,min(fv,1.-fv))*step(.5,fl-1.)*step(.5,cy)*step(cy,fl-.5); wall=mix(wall,trim,belt*.85); wall=mix(wall,trim,smoothstep(.34,.30,min(u,L-u))*.8*step(6.,L)*mid); }
        float cor=smoothstep(H-.55,H-.5,y); wall=mix(wall,mix(wall*.8,trim,kind>4.5||mt<.5?.9:.35),cor); wall*=1.-.35*smoothstep(H-1.0,H-.56,y)*(1.-cor);
        if(kind>7.5){ wall=vCol*(.6+.4*step(.1,fv)); float hole=box1(fu,.06,.94,wu)*box1(fv,.12,.95,wv); wall=mix(wall,vec3(.05,.05,.055),hole); glossV=0.; shineV=0.; glowAdd=vec3(0.); }
        diffuseColor.rgb=wall;
      }`
  })
}

// Свет витрин на тротуаре: те же условия, что у магазинов в шейдере.
export function shopLights(map) {
  const out = []
  for (const b of map.buildings) {
    const s = b.plain ? .12 : hash((b.host || b).id + 1)
    if (b.kind < 0 || b.base > 1 || !(b.kind === 2 && s >= .35 || b.kind === 1 && s >= .62)) continue
    const r = b.ring, n = r.length / 2
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, dx = r[j * 2] - r[i * 2], dz = r[j * 2 + 1] - r[i * 2 + 1], L = Math.hypot(dx, dz); if (L < 12) continue
      const k = Math.round(L / 9)
      for (let q = 0; q < k; q++) {
        const t = (q + .5) / k
        out.push({ x: r[i * 2] + dx * t + dz / L * 2.2, z: r[i * 2 + 1] + dz * t - dx / L * 2.2, r: 10, rgb: '255,222,172', a: .3 })
      }
    }
  }
  return out
}

// Куда смотрят ворота гаража: длинная стена, рядом с которой ближе всего проезд. Угол нормали в долях круга.
function front(map, b) {
  const r = b.ring, n = r.length; let far = 0, best = 1e9, a = 0
  for (const pass of [0, 1]) for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const dx = r[i] - r[j], dz = r[i + 1] - r[j + 1], l = Math.hypot(dx, dz); if (!pass) { far = Math.max(far, l); continue }
    if (l < far * .6) continue
    let d = 0; for (const t of [.2, .5, .8]) d += map.nearestRoad(r[j] + dx * t + dz / l * 3, r[j + 1] + dz * t - dx / l * 3, 40)?.d ?? 40
    if (d < best) { best = d; a = Math.atan2(-dx / l, dz / l) }
  }
  return (a / (Math.PI * 2) + 1) % 1
}

export function createCity(map) {
  const chunks = new Map(), group = new THREE.Group(), doors = [], own = assignLooks(map), col = new THREE.Color()
  for (const b of map.buildings) {
    if (b.kind < 0) continue
    const key = `${Math.floor((b.cx - map.bounds.x0) / CHUNK)}:${Math.floor((b.cz - map.bounds.z0) / CHUNK)}`
    let list = chunks.get(key)
    if (!list) chunks.set(key, list = [])
    list.push(b)
  }
  const raise = (b, g) => {
    const r = b.ring,
      n = r.length / 2,
      s = b.plain ? .12 : hash((b.host || b).id + 1),
      s2 = hash((b.host || b).id * 3 + 5),
      real = own.get(b) || own.get(b.host),
      L0 = real || look(b, s)
    const k0 = real ? 1 : .92 + s2 * .16, wall = rgb(L0[0]).map(v => Math.min(255, v * k0)), trim = rgb(L0[1]), tag = b.kind + 10 * L0[2]
    b.look = L0
    const vert = (x, y, z, nx, ny, nz, c, a, i, q, w) => {
      g.pos.push(x, y, z)
      g.nor.push(nx * 127, ny * 127, nz * 127, 0)
      g.col.push(c[0], c[1], c[2], 255)
      g.trim.push(trim[0], trim[1], trim[2], 255)
      g.wall.push(a, i, q, w)
    }
    const sd = b.garage ? front(map, b) : b.kind === KIND.shed ? -1 : cottage(b) ? s * .5 : s, info = (roof, floors = 1) => g.info.push(tag, sd, floors, roof)
    const flatRoof = rgb(pick(['#5c5a58', '#66625e', '#545456', '#6e6a64'], s2)), H = b.eave, para = b.rise || b.kind === KIND.shed ? 0 : .5
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ax = r[i * 2], az = r[i * 2 + 1], bx = r[j * 2], bz = r[j * 2 + 1], L = Math.hypot(bx - ax, bz - az)
      if (L < .05) continue
      const nx = (bz - az) / L, nz = -(bx - ax) / L, k = g.pos.length / 3, top = H + para
      for (const [x, z, a] of [[ax, az, 0], [bx, bz, L]]) for (const y of [0, top]) { vert(x, y, z, nx, 0, nz, wall, a, y, L, H); info(0, b.floors) }
      g.idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3)
      // Подъезды: те же условия, что у дверей в шейдере.
      if ((b.kind === KIND.flats || b.kind === KIND.civic) && L > 13 && L0[2] < 6 && !(b.kind === KIND.civic ? s >= .35 : s >= .62) && b.base < 1) {
        const nb = Math.max(1, Math.floor(L / BAY[b.kind]))
        for (let c = 2; c < nb; c += 5) {
          const t = (c + .5) / nb, x = ax + (bx - ax) * t, z = az + (bz - az) * t
          if (!map.collide(x + nx * 1.6, z + nz * 1.6, .2, 2, .9, .05)) doors.push({ x, z, a: Math.atan2(nx, nz), flats: b.kind === KIND.flats, tone: hash(b.id * 11 + 2) })
        }
      }
      // Балконы у пятиэтажек и выше: та же сетка окон, что в шейдере.
      if (b.kind === KIND.flats && b.floors > 3 && L > 14) {
        const nb = Math.floor(L / BAY[1]), cw = L / nb, fh = H / b.floors, dx = (bx - ax) / L, dz = (bz - az) / L
        // Балкон не вешаем туда, где висит вывеска.
        const signs = b.sign ? map.signs.map(v => [(v.x - ax) * dx + (v.z - az) * dz, v.y, v.w / 2,
          Math.abs((v.x - ax) * nx + (v.z - az) * nz)]).filter(v => v[3] < 1.5 && v[0] > 0 && v[0] < L) : []
        for (let c = 0; c < nb; c++) if ((c + Math.floor(s * 3)) % 3 === 1) for (let f = 1; f < b.floors; f++) {
          if (signs.some(v => Math.abs(v[0] - cw * (c + .5)) < v[2] + cw * .45 && v[1] > f * fh - .8 && v[1] < (f + 1) * fh + .2)) continue
          const q = hash(b.id * 7 + c * 31 + f * 3), glazed = q > .38
          g.balc.push([ax + dx * cw * (c + .5) + nx * .55, f * fh - .12, az + dz * cw * (c + .5) + nz * .55, Math.atan2(nx, nz), cw * .9,
            glazed ? fh - .25 : 1.12, q, hash(b.id + c)])
        }
      }
      if (para) {
        const q = g.pos.length / 3
        for (const [x, z] of [[ax, az], [bx, bz]]) for (const y of [H, top]) {
          vert(x - nx * .25, y, z - nz * .25, -nx, 0, -nz, flatRoof, 0, 0, 1, 1)
          info(1)
        }
        g.idx.push(q, q + 2, q + 1, q + 2, q + 3, q + 1)
        const t = g.pos.length / 3
        for (const [x, z] of [[ax, az], [bx, bz]]) for (const o of [-.06, .25]) {
          vert(x - nx * o, top, z - nz * o, 0, 1, 0, trim, 0, 0, 1, 1)
          info(4)
        }
        g.idx.push(t, t + 1, t + 2, t + 2, t + 1, t + 3)
      }
    }
    const plain = { x: b.cx, z: b.cz, w: b.w, d: b.d, a: b.a, h: H + para, wall: L0[0], rise: 0 }
    g.plain.push(plain)
    if (b.rise) {
      // Вальмовая крыша над описанным прямоугольником со свесом.
      const c = Math.cos(b.a),
        q = Math.sin(b.a),
        ov = .5,
        hw = b.w / 2 + ov,
        hd = b.d / 2 + ov,
        ridge = Math.max(0, b.w / 2 - b.d / 2 * .8),
        y0 = H - .1,
        y1 = H + b.rise
      const hex = real && real[3] ? real[3] : pick(ROOF, s2), rc = rgb(hex); Object.assign(plain, { rise: b.rise, roof: hex })
      const slate = !real && /8a8780|7f7c76|96938c/.test(hex) ? 3 : 2
      const P = (u, v, y) => [b.cx + u * c - v * q, y, b.cz + u * q + v * c]
      const face = (cc, kind, ...p) => {
        const e1 = p[1].map((m, i) => m - p[0][i]), e2 = p[2].map((m, i) => m - p[0][i])
        let nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
        const l = Math.hypot(...nn) || 1, f = kind === 4 ? 1 : nn[1] < 0 ? -1 : 1, k = g.pos.length / 3
        nn = nn.map(m => m / l * f)
        const ex = p[1][0] - p[0][0], ez = p[1][2] - p[0][2], el = Math.hypot(ex, ez) || 1
        for (const m of p) { vert(...m, ...nn, cc, ((m[0] - p[0][0]) * ex + (m[2] - p[0][2]) * ez) / el, 0, 1, 1); info(kind) }
        for (let i = 2; i < p.length; i++) f > 0 ? g.idx.push(k, k + i - 1, k + i) : g.idx.push(k, k + i, k + i - 1)
      }
      const A = P(-hw, -hd, y0), B = P(hw, -hd, y0), D = P(hw, hd, y0), E = P(-hw, hd, y0), R0 = P(-ridge, 0, y1), R1 = P(ridge, 0, y1)
      face(rc, slate, A, B, R1, R0); face(rc, slate, D, E, R0, R1); face(rc, slate, B, D, R1); face(rc, slate, E, A, R0)
      // подшивка свеса и лобовая доска
      const dn = p => [p[0], p[1] - .18, p[2]], board = trim.map(v => v * .8)
      face(board, 4, dn(A), dn(B), dn(D), dn(E))
      for (const [p, e] of [[A, B], [B, D], [D, E], [E, A]]) face(board, 4, dn(p), p, e, dn(e))
      if (b.kind === KIND.house && s > .3) {
        const [x, , z] = P(ridge * .5 + .4, b.d * .16, 0), y = H + b.rise * .45, w = .3, cc = rgb('#94584a')
        for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const k = g.pos.length / 3
          for (const e of [-1, 1]) for (const yy of [y, H + b.rise + .55]) {
            vert(x + nx * w - nz * w * e, yy, z + nz * w + nx * w * e, nx, 0, nz, cc, 0, 0, 1, 1)
            info(4)
          }
          g.idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3, k, k + 1, k + 2, k + 1, k + 3, k + 2)
        }
      }
    } else {
      const k = g.pos.length / 3
      for (let i = 0; i < n; i++) { vert(r[i * 2], H, r[i * 2 + 1], 0, 1, 0, flatRoof, 0, 0, 1, 1); info(1) }
      const t = earcut(Array.from(r))
      for (let i = 0; i < t.length; i += 3) {
        const [a, d, e] = [t[i], t[i + 1], t[i + 2]],
          cr = (r[d * 2] - r[a * 2]) * (r[e * 2 + 1] - r[a * 2 + 1]) - (r[d * 2 + 1] - r[a * 2 + 1]) * (r[e * 2] - r[a * 2])
        cr > 0 ? g.idx.push(k + a, k + e, k + d) : g.idx.push(k + a, k + d, k + e)
      }
      if ((b.kind === KIND.flats || b.kind === KIND.civic) && b.w > 22 && b.floors > 2) {
        const c = Math.cos(b.a), q = Math.sin(b.a)
        for (let m = -b.w / 2 + 8; m < b.w / 2 - 5; m += 15) {
          const x = b.cx + m * c, z = b.cz + m * q
          if (!map.inRing(r, x, z)) continue
          block(g, vert, info, x, H, z, 2.4, 1.9, 1.7, b.a, wall)
          if (map.inRing(r, x + 5 * c, z + 5 * q)) block(g, vert, info, x + 5 * c, H, z + 5 * q, .8, 1.2, .8, b.a, flatRoof)
        }
      }
    }
  }
  const mat = facadeMaterial(), lods = [], blocks = []
  // Тень дают и освещённые стены с крышей: иначе у самой земли остаётся светлая полоска.
  mat.shadowSide = THREE.DoubleSide
  const bg = new THREE.BoxGeometry(1, 1, 1.05).toNonIndexed(); bg.translate(0, .5, 0)
  const bm = surface({ grain: .22, scale: .6 }, {
    vertexPars: 'varying vec3 vL; varying float vG,vK;', vertex: 'vL=position; vG=length(instanceMatrix[1].xyz); vK=abs(normal.z)>.5?position.x+.5:position.z/1.05+.5;', fragmentPars: 'varying vec3 vL; varying float vG,vK; ' + LINE,
    color: `float yy=vL.y*vG; float sidew=abs(vWN.y)<.5?1.:0.;
      diffuseColor.rgb*=1.-.25*sidew*smoothstep(.06,.0,fract(vL.x*7.))*step(yy,1.05);
      if(vG>1.6&&sidew>.5&&yy>1.08){ float q=vK; float m=min(fract(q*4.),1.-fract(q*4.)), pq=max(fwidth(q)*4.,.001), py=max(fwidth(yy),.001); float fr=max(mix(line(m,.06,pq),.12,smoothstep(.5,1.,pq)),max(line(yy-1.08,.08,py),line(vG-yy,.12,py))); diffuseColor.rgb=mix(vec3(.06,.065,.07),vec3(.68,.69,.68),fr); glossV=1.-fr; }
      if(vG<1.6&&vL.y>.93) diffuseColor.rgb=vec3(.32);`
  })
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), T = new THREE.Vector3(), S = new THREE.Vector3()
  const paints = ['#8f8c86', '#b4b0a6', '#4f6a84', '#6a8390', '#77584a', '#c4bca8', '#6b7a6a', '#a8a49a', '#46607c', '#cfccc4', '#9a958a']
  // Кварталы собираются по одному: черновые списки вершин сразу освобождают память.
  for (const list of chunks.values()) {
    const g = { pos: [], nor: [], col: [], trim: [], wall: [], info: [], idx: [], balc: [], plain: [] }
    for (const b of list) raise(b, g)
    const o = new THREE.BufferGeometry()
    o.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3))
    o.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(g.nor), 4, true))
    o.setAttribute('aCol', new THREE.BufferAttribute(new Uint8Array(g.col), 4, true))
    o.setAttribute('aTrim', new THREE.BufferAttribute(new Uint8Array(g.trim), 4, true))
    o.setAttribute('aWall', new THREE.Float32BufferAttribute(g.wall, 4)); o.setAttribute('aInfo', new THREE.Float32BufferAttribute(g.info, 4))
    o.setIndex(g.idx); o.computeBoundingSphere()
    const m = new THREE.Mesh(o, mat)
    m.castShadow = m.receiveShadow = true
    group.add(m)
    blocks.push({ m, list: g.plain, c: o.boundingSphere.center, r: o.boundingSphere.radius })
    if (g.balc.length) {
      const im = new THREE.InstancedMesh(bg, bm, g.balc.length)
      g.balc.forEach(([x, y, z, a, w, h, q, p], i) => {
        im.setMatrixAt(i, M.compose(T.set(x, y, z), Q.setFromAxisAngle(Y, a), S.set(w, h, 1)))
        im.setColorAt(i, col.set(pick(paints, hash(p * 91 + (q > .8 ? q : 0)))))
      })
      im.computeBoundingSphere(); im.castShadow = im.receiveShadow = true; group.add(im)
      lods.push({ m: im, c: im.boundingSphere.center, r: im.boundingSphere.radius })
    }
  }

  // ---------- дальние кварталы ----------
  const f = map.raw.far, n = f.length / 6, geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, .5, 0)
  // Окна считаются в координатах самой стены: целое число в ряду, рама и цоколь видны, если подойти к краю карты.
  const farMat = surface({ grain: .4, scale: .05 }, {
    vertexPars: 'varying vec3 vL; varying vec3 vS; varying vec3 vN0;',
      vertex: 'vL=position; vN0=normal; vS=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));',
    fragmentPars: 'varying vec3 vL; varying vec3 vS; varying vec3 vN0; float bar(float x,float a,float b,float w){ return smoothstep(a-w,a+w,x)*smoothstep(b+w,b-w,x); }',
    color: `if(vN0.y<.5){
      bool side=abs(vN0.x)>.5; float L=side?vS.z:vS.x, dd=length(vW-cameraPosition), fd=smoothstep(1100.,200.,dd), close=smoothstep(420.,120.,dd);
      vec2 cnt=vec2(max(1.,floor(L/3.2+.5)),max(1.,floor(vS.y/3.+.3))), q=vec2((side?vL.z:vL.x)+.5,vL.y)*cnt, f2=fract(q), px=vec2(.0009*dd)*cnt/vec2(L,vS.y)+.004;
      float hole=bar(f2.x,.3,.7,px.x)*bar(f2.y,.3,.78,px.y), rim=bar(f2.x,.265,.735,px.x)*bar(f2.y,.25,.81,px.y), post=bar(f2.x,.485,.515,px.x)*close;
      float r2=fract(sin(dot(floor(q)+vS.xz*3.7,vec2(12.9,78.2)))*43758.5);
      diffuseColor.rgb*=mix(1.,.62,close*(1.-smoothstep(.42,.5,vL.y*vS.y)));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.60,.61,.60),rim*close); float gl=hole*(1.-post);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.05,.055,.065),gl*mix(.8*fd,1.,close)); glossV=mix(glossV,.85,gl*close);
      glowAdd+=vec3(1.1,.75,.4)*gl*step(1.-uNight*.4,r2)*uNight*(.2+.3*fd); } else diffuseColor.rgb*=.75;`
  }), grey = new THREE.Color('#8d8a84')
  // Низким домам вдалеке — вальмовые крыши, иначе пригород похож на склад коробок.
  const E = .54,
    R = .2,
    P = [[-E, 0, -E], [E, 0, -E], [E, 0, E], [-E, 0, E], [-R, 1, 0], [R, 1, 0]],
    F = [[3, 2, 5], [3, 5, 4], [1, 0, 4], [1, 4, 5], [2, 1, 5], [0, 3, 4]],
    hip = new THREE.BufferGeometry()
  hip.setAttribute('position', new THREE.Float32BufferAttribute(F.flat().flatMap(i => P[i]), 3)); hip.computeVertexNormals()
  const hipMat = surface({ grain: .35, scale: .06 }),
    HIP = ['#8c2f26', '#7d8084', '#2f6a4c', '#335f88', '#8a8d8f', '#6b3a2c', '#a9a69c']
  // Простые дома: коробка с окнами и крыша. fade приглушает цвет, как воздух на большом расстоянии.
  const simple = (list, fade) => {
    const walls = new THREE.InstancedMesh(geo, farMat, list.length), low = list.filter(o => o.rise), tops = new THREE.InstancedMesh(hip, hipMat, low.length)
    list.forEach((o, i) => {
      walls.setMatrixAt(i, M.compose(T.set(o.x, 0, o.z), Q.setFromAxisAngle(Y, -o.a), S.set(o.w, o.h, o.d)))
      walls.setColorAt(i, col.set(o.wall).lerp(grey, fade))
    })
    low.forEach((o, i) => {
      const turn = o.d > o.w, long = Math.max(o.w, o.d), short = Math.min(o.w, o.d)
      tops.setMatrixAt(i, M.compose(T.set(o.x, o.h, o.z), Q.setFromAxisAngle(Y, -o.a + (turn ? Math.PI / 2 : 0)), S.set(long, o.rise, short)))
      tops.setColorAt(i, col.set(o.roof).lerp(grey, fade))
    })
    const g = new THREE.Group(); g.add(walls); if (low.length) g.add(tops)
    for (const m of g.children) m.computeBoundingSphere()
    group.add(g)
    return g
  }
  const outer = []
  for (let i = 0; i < n; i++) {
    const k = i * 6, w = f[k + 2] / 10, d = f[k + 3] / 10, h = f[k + 5] / 10, low = h <= 6 && Math.max(w, d) < 32
    outer.push({ x: f[k] / 10, z: f[k + 1] / 10, w, d, h, a: f[k + 4] / 1000, wall: h > 6 ? pick(TALL, hash(i))[0] : pick(HOUSE, hash(i))[0],
      rise: low ? Math.min(2.8, Math.min(w, d) * .28) : 0, roof: pick(HIP, hash(i * 3 + 1)) })
  }
  if (n) simple(outer, .3)
  for (const b of blocks) { b.far = simple(b.list, .08); b.far.visible = false; delete b.list }
  // Подробный квартал рисуется рядом, дальше его заменяют простые дома тех же цветов и размеров.
  return { group, doors, update(cam, reach = 420, detail = 1100) {
    for (const l of lods) l.m.visible = Math.hypot(l.c.x - cam.x, l.c.y - cam.y, l.c.z - cam.z) - l.r < reach
    for (const b of blocks) {
      const d = Math.hypot(b.c.x - cam.x, b.c.y - cam.y, b.c.z - cam.z) - b.r
      b.m.visible = d < detail
      b.far.visible = !b.m.visible
    }
  } }
}

function block(g, vert, info, x, y, z, w, h, d, a, c) {
  const co = Math.cos(a), si = Math.sin(a)
  const add = (n, p) => {
    const k = g.pos.length / 3
    for (const [u, v, t] of p) {
      vert(x + u * w / 2 * co - v * d / 2 * si, y + t * h, z + u * w / 2 * si + v * d / 2 * co, n[0] * co - n[2] * si, n[1], n[0] * si + n[2] * co, c, 0, 0, 1, 1)
      info(4)
    }
    g.idx.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }
  add([1, 0, 0], [[1, -1, 0], [1, -1, 1], [1, 1, 1], [1, 1, 0]]); add([-1, 0, 0], [[-1, 1, 0], [-1, 1, 1], [-1, -1, 1], [-1, -1, 0]])
  add([0, 0, 1], [[1, 1, 0], [1, 1, 1], [-1, 1, 1], [-1, 1, 0]]); add([0, 0, -1], [[-1, -1, 0], [-1, -1, 1], [1, -1, 1], [1, -1, 0]])
  add([0, 1, 0], [[-1, -1, 1], [-1, 1, 1], [1, 1, 1], [1, -1, 1]])
}
