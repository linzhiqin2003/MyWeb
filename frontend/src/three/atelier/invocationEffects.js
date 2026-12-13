import * as T from 'three'
import { elements } from './invocationScript.js'

// Three batches. Ring bands and rose share one indexed surface, all strands
// share one instanced strip, and all motes are evaluated on the GPU.
const { lerp, smootherstep } = T.MathUtils
const common = `
  uniform float uTime, uRise, uLock, uWeave, uGrand, uCount, uRain;
  uniform vec3 uCenter, uGold;
  uniform mat4 uCards[10];
  uniform float uSign[10];
  const float tau = 6.2831853;
`

function astrolabe() {
  const vertices = [], indices = []
  // A closed annular strip per dial. The last strip forms the facets of
  // the compass rose, with alternating long and short stellar points.
  for (let band = 0; band < 4; band++) {
    const segments = band === 3 ? 16 : 128
    for (let i = 0; i <= segments; i++) {
      const k = vertices.length / 3
      vertices.push(i / segments, 0, band, i / segments, 1, band)
      if (i < segments) indices.push(k, k+1, k+2, k+2, k+1, k+3)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices)
  return geometry
}

const dialVertex = common + /* glsl */ `
  uniform mat4 uDial[3];
  varying vec3 vDial;
  void main() {
    float a = tau * position.x;
    float r = .934 + .066 * position.y;
    int band = int(position.z);
    if (band == 3) {
      r = position.y * (.074 + .37 * pow(abs(cos(a*4.)), 4.) + .24 * pow(abs(cos(a*2.)), 4.));
      r *= .42 + .96 * uLock;
      band = 2;
    }
    vDial = position;
    gl_Position = projectionMatrix * viewMatrix * uDial[band] * vec4(cos(a)*r, 0., sin(a)*r, 1.);
  }
`
const dialFragment = common + /* glsl */ `
  varying vec3 vDial;
  void main() {
    float x=vDial.x, y=vDial.y, band=vDial.z;
    float a=tau*x;
    float facet=.5+.5*cos(3.*a+band+uTime*.75);
    float edge=smoothstep(.29,.46,abs(y-.5));
    float groove=1.-smoothstep(.02,.09,abs(y-.24));
    float scale=band<.5 ? 120. : band<1.5 ? 48. : 32.;
    float tick=abs(fract(x*scale+.5)-.5);
    float sector=abs(fract(x*12.+.5)-.5);
    float width=max(.038,fwidth(x)*scale*.46);
    float mark=(1.-smoothstep(.022,.022+width,tick))*step(.44,y);
    float major=1.-smoothstep(.012,.026+fwidth(x)*8.,sector);
    float shine=pow(max(0.,cos(a*2.-uTime*1.52+band)),18.);
    float lit=.39+.24*facet+.46*edge-.22*groove+.44*mark+shine*.7;
    vec3 col=mix(vec3(.37,.19,.056),uGold,lit)+vec3(.45,.35,.19)*major;
    float alpha=.94;
    if (band>2.5) {
      col=mix(uGold*.78,vec3(1.,.98,.78),step(.5,fract(8.*x))+.46*(1.-y));
      alpha=.64+.35*uLock;
    }
    gl_FragColor=vec4(col,alpha*smoothstep(.02,.38,uRise));
  }
`

const silkVertex = common + /* glsl */ `
  attribute vec4 aLink;
  varying vec4 vSilk;
  uniform float uWidth;
  vec3 path(float t) {
    int i=int(aLink.x), j=int(max(aLink.y,0.));
    vec3 start=(uCards[i]*vec4(.045,.006,-.09,1.)).xyz;
    vec3 end=(uCards[j]*vec4(-.045,.006,-.09,1.)).xyz;
    bool crown=aLink.y<0.;
    if (crown) end=uCenter+vec3(0.,.32*uGrand*uRise,0.);
    float arc=sin(t*3.14159265);
    vec3 p=mix(start,end,t);
    float fan=sin(float(i)*2.4);
    p.y+=arc*(crown ? .07 : .14+.06*abs(fan));
    if (uSign[i]<0.) p.y-=.035*sin(t*tau);
    p.x+=arc*(crown ? .135*fan : .04);
    p.z+=arc*(crown ? -.07 : .012);
    if(abs(aLink.z)>.5) p.y+=aLink.z*.025*arc*arc*arc;
    return mix(p,uCenter,uLock);
  }
  void main(){
    float t=position.x;
    float head=clamp(uWeave*1.55-aLink.w,0.,1.);
    float reach=abs(2.*t-1.);
    if (aLink.y<0. || aLink.z==.25) reach=t;
    if (abs(aLink.z)>.5) reach=1.-reach;
    vec4 p=viewMatrix*vec4(path(t),1.);
    vec2 d=(mat3(viewMatrix)*(path(t+.005)-path(t-.005))).xy;
    p.xy+=normalize(vec2(-d.y,d.x)+vec2(.000001))*position.y*uWidth;
    vSilk=vec4(position.y,head-reach,head,aLink.y<0. ? .61 : 1.);
    gl_Position=projectionMatrix*p;
  }
`
const silkFragment = common + /* glsl */ `
  varying vec4 vSilk;
  void main() {
    float side=abs(vSilk.x);
    float core=1.-smoothstep(.045,.20,side);
    float head=1.-smoothstep(.0,.095,abs(vSilk.y));
    float glow=(1.-side)*(1.-side);
    float mask=smoothstep(-.06,.02,vSilk.y)*smoothstep(.0,.09,vSilk.z);
    gl_FragColor=vec4(mix(uGold,vec3(1.,.97,.78),core),
      mask*vSilk.w*(core*.74+.31*glow+head*glow*.92)*uRise*(1.-uLock));
  }
`

const dustVertex = common + /* glsl */ `
  uniform float uSize, uRadius, uDensity;
  varying float vLight;
  void main() {
    float id=position.x, seed=position.y, lane=position.z;
    float f=fract(seed+.37*uTime);
    float a=tau*(f*1.64+.19*uTime+.5*mod(id,2.))+.52*lane;
    float r=uRadius*(1.-.84*f)*(.78+.22*lane);
    vec3 pos=uCenter+vec3(cos(a)*r,0.,sin(a)*r);
    pos.y=mix(.818,uCenter.y+.15*uGrand,f)+.038*lane;
    if(mod(id,4.)==0.){
      int i=int(mod(floor(id*.25),uCount));
      float angle=uSign[i]*(uTime*2.5+seed*tau);
      pos=(uCards[i]*vec4(cos(angle)*.108,.01+lane*.04,sin(angle)*.17,1.)).xyz;
    }
    float fall=clamp(uRain*1.5-.5*seed,0.,1.);
    vec3 rain=uCenter+vec3(.53*lane*cos(a),.37, .53*lane*sin(a));
    rain.y=mix(rain.y,.816,fall*fall);
    pos=mix(pos,rain,smoothstep(0.,.16,uRain));
    vec4 p=viewMatrix*vec4(pos,1.);
    vLight=uRise*(.4+.6*sin(f*3.14159265))*step(lane,uDensity);
    gl_PointSize=clamp((.5+lane)*uSize/max(.5,-p.z),1.8,9.);
    gl_Position=projectionMatrix*p;
  }
`
const dustFragment = common + /* glsl */ `
  varying float vLight;
  void main() {
    vec2 q=abs(gl_PointCoord-.5)*2.;
    float rays=max(0.,1.-length(q))*max(0.,1.-min(q.x,q.y)*6.);
    float glow=max(0.,1.-dot(q,q));
    gl_FragColor=vec4(uGold,(glow*glow*.65+rays)*vLight);
  }
`

export function createInvocationEffects(scene) {
  const dials = Array.from({length: 3}, () => new T.Matrix4())
  const cards = Array.from({length: 10}, () => new T.Matrix4())
  const center = new T.Vector3(), pose = new T.Object3D()
  const scalar = () => ({value: 0})
  const u = {
    uCards: {value: cards}, uDial: {value: dials}, uSign: {value: new Float32Array(10)},
    uGold: {value: new T.Color()}, uCenter: {value: center},
    uTime: scalar(), uRise: scalar(), uLock: scalar(), uWeave: scalar(), uRain: scalar(),
    uGrand: scalar(), uCount: {value: 1}, uWidth: scalar(), uRadius: scalar(), uSize: scalar(), uDensity: scalar(),
  }
  function batch(name, geometry, vertexShader, fragmentShader, points = false) {
    const material = new T.ShaderMaterial({
      uniforms: u, vertexShader, fragmentShader, transparent: true, depthWrite: false,
      blending: name === 'Dials' ? T.NormalBlending : T.AdditiveBlending,
      side: T.DoubleSide, forceSinglePass: true, toneMapped: false,
    })
    const mesh = points ? new T.Points(geometry, material) : new T.Mesh(geometry, material)
    mesh.name = 'Invocation' + name
    mesh.renderOrder = name === 'Dials' ? 3 : 4
    mesh.frustumCulled = false
    scene.add(mesh)
    return mesh
  }
  const brass = batch('Dials', astrolabe(), dialVertex, dialFragment)
  const strip = new T.InstancedBufferGeometry()
  const coords = [], indices = []
  for (let i=0; i<=32; i++) {
    const k=2*i
    coords.push(i/32,-1,0,i/32,1,0)
    if (i<32) indices.push(k,k+1,k+2,k+2,k+1,k+3)
  }
  const link = new T.InstancedBufferAttribute(new Float32Array(22*4),4)
  strip.setAttribute('position',new T.Float32BufferAttribute(coords,3))
  strip.setAttribute('aLink',link)
  strip.setIndex(indices)
  strip.instanceCount = 1
  const silk = batch('Silk', strip, silkVertex, silkFragment)
  const seeds = new Float32Array(384*3)
  for (let i=0; i<384; i++) {
    seeds[i*3] = i
    seeds[i*3+1] = (i*.618034)%1
    seeds[i*3+2] = (i*.754878)%1
  }
  const particles = new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(seeds,3))
  const dust = batch('Dust', particles, dustVertex, dustFragment, true)
  const tint = new T.Color()
  let radius = 0
  function hide() { brass.visible = silk.visible = dust.visible = false }
  function configure(plan, mobile, tier) {
    let n=0
    for (let b=0; b<plan.links.length; b++) {
      const {card_indices: ids, kind} = plan.links[b]
      const tension = kind === 'contrast' || kind === 'tension' || kind === 'choice_fork'
      for (let j=1; j<ids.length; j++) {
        const delay = b*.16+(j-1)*.21
        link.setXYZW(n++, ids[j-1], ids[j], tension ? 1 : ids.length === 3 ? .25 : 0, delay)
        if (tension) link.setXYZW(n++, ids[j-1], ids[j], -1, delay)
      }
    }
    const count = plan.heights.length
    if (plan.grand || count === 1) {
      for (let i=0; i<count; i++) link.setXYZW(n++, i, -1, 0, .12 + .3*i/count)
    }
    strip.instanceCount = n
    link.needsUpdate = true
    const high = tier === 'high'
    particles.setDrawRange(0, high ? (mobile ? 224 : 384) : tier === 'medium' ? 144 : 72)
    u.uSize.value = mobile ? 6 : 9
    u.uWidth.value = mobile ? .016 : .011
    u.uCount.value = count
    u.uSign.value.set(plan.directions)
    u.uGrand.value = Number(plan.grand)
    u.uGold.value.setRGB(1,.76,.34).lerp(tint.setHex(elements[plan.element][0], T.LinearSRGBColorSpace), .24)
    radius = plan.grand ? (mobile ? .315 : .375) : (mobile ? .403 : .58)
  }
  function tick(v, pool) {
    if (!v || v.ring < .001) return hide()
    const { plan, ring, lock, time, holdTime } = v
    const speed = elements[plan.element][1]
    const t = (time-plan.rise)*speed
    const r = radius*ring*(1-.56*lock)
    u.uTime.value = t+holdTime*.18
    u.uLock.value = lock
    u.uRise.value = ring
    u.uRadius.value = r
    u.uDensity.value = 1-.65*smootherstep(holdTime,0,.6)
    u.uWeave.value = v.weave
    u.uRain.value = plan.grand ? smootherstep(time,plan.bless-.42,v.checkpoint-.2)*(1-smootherstep(holdTime,0,.7)) : 0
    center.set(0,.82+ring*(plan.grand ? .323 : .345),(-.49+.14*lock)*ring)
    for (let i=0; i<plan.heights.length; i++) cards[i].copy(pool[i].mesh.matrix)
    for (let i=0; i<3; i++) {
      const sign = i===1 || (i===2 && plan.reverseInner) ? -1 : 1
      const rate = .55+.27*i
      const target = Math.ceil((plan.bless-plan.rise)*speed*rate/(Math.PI/2)) * Math.PI/2
      const angle = sign*(lerp(rate*t,target,lock)+holdTime*(.07+.027*i))
      const tilt = plan.grand ? (i===0 ? .23 : i===1 ? 1.17 : -1.24) : .12+i*.11
      pose.rotation.set(lerp(tilt,.53,lock)*ring, (i-1)*(plan.grand ? .94 : .29)*(1-lock), 0, 'YXZ')
      pose.rotateY(angle)
      pose.position.copy(center)
      pose.scale.setScalar(r*(1-i*(plan.grand ? .084 : .205)))
      pose.updateMatrix()
      dials[i].copy(pose.matrix)
    }
    brass.visible = dust.visible = true
    silk.visible = strip.instanceCount > 0 && v.weave > 0 && lock < 1
  }
  function include(bounds) {
    if (!brass.visible) return
    for (let i=0; i<3; i++) bounds.dial(dials[i])
    if (u.uGrand.value) bounds.box(-.02,center.y,center.z,.02,center.y+.39*u.uRise.value,center.z)
  }
  hide()
  return { tick, configure, hide, include }
}
