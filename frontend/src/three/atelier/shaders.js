import * as THREE from 'three';

/**
 * Lightweight zero-postprocess custom GLSL shaders for the Candlelit Atelier.
 * Uses NormalBlending with smooth alpha attenuation so colors stay rich and
 * never wash out or trigger additive-blending alpha artifacts.
 */

export function createCandleFlameMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 },
      uSync: { value: 0 }, uSwell: { value: 1 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime, uSync, uSwell;
      attribute float aSeed;
      varying vec2 vUv;
      varying float vSeed;

      void main() {
        vUv = uv;
        vSeed = aSeed;
        vec3 pos = position;
        float sway = sin(uTime * 5.2 + aSeed * 11.3 + pos.y * 18.0) * 0.0045
                   + cos(uTime * 8.7 + aSeed * 5.1) * 0.0022;
        float tipFactor = smoothstep(0.0, 1.0, uv.y) * (1.0-uSync);
        pos.x += sway * tipFactor * tipFactor;
        pos.z += cos(uTime * 4.1 + aSeed * 7.7) * 0.0025 * tipFactor * tipFactor;
        pos.y *= 1.0 + sin(uTime * 7.4 + aSeed * 9.0) * 0.05 * tipFactor;
        pos.y *= 1.0 + (uSwell - 1.0) * (0.32 / 0.38);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uSync, uSwell;

      varying vec2 vUv;
      varying float vSeed;

      void main() {
        vec2 p = vec2((vUv.x - 0.5) * 2.1, vUv.y);
        // Teardrop silhouette
        float width = mix(0.62, 0.08, pow(clamp(p.y, 0.0, 1.0), 0.72));
        float dist = abs(p.x) / max(width, 0.001);
        float vertical = smoothstep(0.0, 0.14, p.y) * (1.0 - smoothstep(0.72, 1.0, p.y));
        float shape = (1.0 - smoothstep(0.35, 1.0, dist)) * vertical;

        if (shape < 0.01) discard;

        float core = exp(-dot(vec2(p.x * 2.4, (p.y - 0.24) * 3.0), vec2(p.x * 2.4, (p.y - 0.24) * 3.0)));
        vec3 outerCol = vec3(0.95, 0.42, 0.08);
        vec3 midCol = vec3(1.0, 0.76, 0.30);
        vec3 coreCol = vec3(1.0, 0.97, 0.86);

        vec3 col = mix(outerCol, midCol, smoothstep(0.12, 0.65, shape));
        col = mix(col, coreCol, clamp(core * 1.15, 0.0, 1.0));

        float flicker = 0.92 + 0.08 * sin(uTime * 10.5 + vSeed * 13.0);
        gl_FragColor = vec4(col * mix(flicker, 1.0, uSync) * uSwell, clamp(shape * 0.94, 0.0, 0.95));
      }
    `,
  });
}

/**
 * Single soft volumetric moonlight beam mesh shader (NormalBlending, depthWrite: false).
 */
export function createMoonbeamMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    uniforms: {
      uColor: { value: new THREE.Color('#8eb4db') },
      uOpacity: { value: 0.11 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      void main() {
        float fresnel = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 1.6);
        float along = smoothstep(0.0, 0.22, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
        float alpha = fresnel * along * uOpacity;
        if (alpha < 0.002) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

/**
 * Soft radial sprite texture for GPU floating golden dust motes & card contact shadow.
 */
export function createSoftRadialTexture(innerRgba, outerRgba, size = 64) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, innerRgba);
  g.addColorStop(0.45, innerRgba);
  g.addColorStop(1, outerRgba);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const gold = () => ({ value: new THREE.Color(1, 0.81, 0.48) })
const scalar = (value = 0) => ({ value })
function veil(uniforms, vertexShader, fragmentShader) {
  return new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.NormalBlending, vertexShader, fragmentShader,
  })
}

export function createHaloMaterial(flame) {
  return veil({ uSwell: flame.uniforms.uSwell, uSync: flame.uniforms.uSync, uTime: flame.uniforms.uTime }, /* glsl */ `
    uniform float uSwell, uSync, uTime;
    varying vec2 vUv;
    varying float light;
    void main(){
      vUv = uv;
      float size = length(instanceMatrix[0].xyz);
      bool lantern = size > 1.5;
      vec4 center = modelViewMatrix * instanceMatrix * vec4(0., lantern ? 0. : 0.032, 0., 1.);
      light = lantern ? 1.0 : uSwell + (1.-uSync)*0.07*sin(uTime*6.0 + float(gl_InstanceID)*2.7);
      center.xy += position.xy * (0.42 * light * size);
      gl_Position = projectionMatrix * center;
    }`, /* glsl */ `
    varying vec2 vUv;
    varying float light;
    void main() {
      float glow = 1.-smoothstep(0.,0.50,length(vUv-0.5));
      gl_FragColor = vec4(1.,0.60,0.21,0.22*glow*glow*light);
    }`)
}

export function createSacredSigilMaterial() {
  return veil({
    uTime: scalar(), uDraw: scalar(), uRotation: scalar(), uRipple: scalar(-1), uDouble: scalar(), uIntensity: scalar(), uEcho: scalar(), uGold: gold(),
    uHover: { value: new THREE.Vector2(2, 2) },
  }, /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv=uv;
      gl_Position=projectionMatrix * modelViewMatrix * vec4(position,1.);
    }`, /* glsl */ `
    varying vec2 vUv;
    uniform float uTime,uDraw,uRotation,uIntensity,uEcho,uRipple,uDouble;
    uniform vec3 uGold;
    uniform vec2 uHover;
    float stroke(float d,float w,float aa){
      return 1.-smoothstep(w,w+aa,abs(d));
    }
    void main(){
      vec2 p=(vUv-.5)*1.48;
      float r=length(p);
      float aa=max(.0004,fwidth(r));
      float a=atan(p.y,p.x) + uRotation;
      float arc=fract(.25-a/6.2831853);
      float stage=uDraw-.19*arc;
      float rings = stroke(r-.19,.0012,aa)*smoothstep(.08,.16,stage)
                  + stroke(r-.39,.0011,aa)*smoothstep(.28,.36,stage)
                  + stroke(r-.62,.0016,aa)*smoothstep(.51,.59,stage);
      float divisions=stroke(sin(6.*a)*r/6.,.0013,aa)*stroke(r-.56,.058,aa);
      float ticks=stroke(sin(24.*a)*r/24.,.0009,aa)*stroke(r-.603,.012,aa);
      float starRadius=.036+.109*pow(abs(cos(4.*a)),9.);
      float star=(stroke(r-starRadius,.0013,aa*1.7)+.38*stroke(r,.001,.055))
                *smoothstep(0.,.15,uDraw);
      float glow=.19*stroke(min(min(abs(r-.19),abs(r-.39)),abs(r-.62)),0.,.015)*smoothstep(0.,.08,uDraw-r);
      float line=rings+glow+star+max(divisions,ticks)*smoothstep(.60,.80,stage);
      float nearCard=1.-smoothstep(.05,.30,length(p-uHover));
      float alpha=line*(uIntensity+.12*uEcho+.36*nearCard);
      if(uRipple>=0.){
        float d=r-.83*sqrt(uRipple);
        float ripple=stroke(d,.003,.014)+.32*stroke(d,.005,.064)
          +uDouble*.78*stroke(d+.118,.002,.012);
        alpha+=ripple*(1.-smoothstep(.55,.74,r));
      }
      gl_FragColor=vec4(uGold,min(.88,alpha));
    }`)
}

export function createIncenseMaterial() {
  return veil({ uTime: scalar(), uStrength: scalar(), uCurl: scalar(), uSmokeColor: { value: new THREE.Color(.64,.72,.80) } },
    /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv=uv;
      vec4 base=modelViewMatrix*vec4(0.,0.,0.,1.);
      base.xy+=position.xy;
      gl_Position=projectionMatrix*base;
    }`, /* glsl */ `
    varying vec2 vUv;
    uniform float uTime,uStrength,uCurl;
    uniform vec3 uSmokeColor;
    void main() {
      float h=vUv.y;
      float curl=(sin(h*8.-uTime*1.15)*.16+sin(h*14.-uTime*.74)*.06)*h*(.6+.4*uCurl);
      float d=abs(vUv.x-.5-curl);
      float mist=(1.-smoothstep(0.,mix(.025,.22,h),d))*smoothstep(0.,.08,h)*(1.-smoothstep(.45,1.,h));
      gl_FragColor=vec4(mix(vec3(.92,.68,.42),uSmokeColor,smoothstep(0.,.35,h)),mist*uStrength);
    }`)
}

// Signed distance in table metres. The instance covers both the contact
// rectangle and its penumbra, so no blur texture or second pass is needed.
export function createCardShadowMaterial() {
  return veil({}, /* glsl */ `
    attribute vec4 aShadow;
    varying vec4 shadowData;
    varying vec2 point;
    void main() {
      shadowData = aShadow;
      point = (uv * 2. - 1.) * (aShadow.zw + aShadow.y);
      gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
    }`, /* glsl */ `
    varying vec4 shadowData;
    varying vec2 point;
    void main() {
      float radius = min(.009, min(shadowData.z, shadowData.w) * .35);
      vec2 q = abs(point) - shadowData.zw + radius;
      float sd = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - radius;
      float alpha = 1. - smoothstep(-shadowData.y, shadowData.y, sd);
      gl_FragColor = vec4(.014, .009, .006, alpha * shadowData.x);
    }`)
}

export function createSlotRingMaterial() {
  return veil({ uTime: scalar(), uGold: gold() }, /* glsl */ `
    attribute float aActive,aFilled,aBurst,aLift,aResonance,aScale;
    varying vec4 flags;
    varying vec2 vPoint,extra;
    void main(){
      flags=vec4(aActive,aFilled,aBurst,aLift);
      extra=vec2(aResonance,aScale);
      vec3 localPos=position;
      localPos.z*=max(1.,aScale*.74);
      vPoint=localPos.xz;
      gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(localPos,1.);
    }`, /* glsl */ `
    varying vec2 vPoint,extra;
    varying vec4 flags;
    uniform vec3 uGold;
    uniform float uTime;
    void main(){
      vec2 d=abs(vPoint)-vec2(.089,.151)*extra.y;
      float edge=abs(max(d.x,d.y));
      float border=1.-smoothstep(.001,.002+fwidth(edge),edge);
      float accent=flags.x*(.65+.20*sin(uTime*3.1));
      float aura=(1.-smoothstep(.001,.029,edge))*(flags.w*.48+extra.x*.22+accent*.19);
      float r=length(vPoint);
      float ripple=1.-smoothstep(.001,.006+fwidth(r),abs(r-mix(.09,.195,flags.z)));
      float pulse=step(0.,flags.z)*(1.-flags.z)*ripple;
      float outline=border*(mix(.24,.09,flags.y)+accent);
      float lift=smoothstep(0.,.85,flags.w);
      vec3 brass=mix(uGold,vec3(.94,.72,.41),lift);
      gl_FragColor=vec4(brass,min(.94,outline+aura+pulse*.90)*(1.-.40*lift));
    }`)
}

export function createThreadMaterial() {
  return veil({ uTrace: scalar(), uLink: scalar(), uEcho: scalar(), uOpacity: scalar(), uGold: gold() }, /* glsl */ `
    attribute float aProgress,aBranch,aCausal;
    varying vec3 path;
    void main() {
      path=vec3(aProgress,aBranch,aCausal);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`, /* glsl */ `
    varying vec3 path;
    uniform float uTrace,uEcho,uOpacity,uLink;
    uniform vec3 uGold;
    void main() {
      float tail=(1.-smoothstep(uTrace-.025,uTrace,path.x));
      float head=1.-smoothstep(0.,.075,abs(uTrace-path.x));
      float link=path.z*smoothstep(.05,.90,uLink);
      gl_FragColor=vec4(mix(uGold,vec3(1.,.94,.72),link*.55),
                        tail*(uOpacity+.20*uEcho+.21*head-.015*path.y+.26*link));
    }`)
}

export function createStardustMaterial() {
  return veil({ uTime: scalar(), uGold: gold() }, /* glsl */ `
    attribute float aBorn,aSeed;
    uniform float uTime;
    varying float intensity;
    void main() {
      float t=clamp((uTime-aBorn)/.65,0.,1.);
      float a=6.283185*aSeed;
      vec3 p=position+vec3(cos(a)*.15,.12+aSeed*.16-.13*t,sin(a)*.12)*t;
      intensity=(1.-t)*(1.-t);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      gl_PointSize=2.+3.*intensity;
    }`, /* glsl */ `
    uniform vec3 uGold;
    varying float intensity;
    void main() {
      gl_FragColor=vec4(uGold,intensity*(1.-smoothstep(.05,.50,length(gl_PointCoord-.5))));
    }`)
}
