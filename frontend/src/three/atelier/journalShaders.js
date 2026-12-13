import { Vector4 } from 'three'

// The right half of the authored mesh supplies the leaf's resting ridge and
// normals. Bend its width along a circular arc, twisting the two corners at
// slightly different rates. Both ends of the motion coincide with the GLB.
const leaf = /* glsl */ `
attribute float aLeaf;
varying float vLeaf;
uniform float uTurnProgress, uTurnDir;
uniform vec3 uPaperNormal;

vec3 turnLeaf(inout vec3 n) {
  float t = uTurnProgress;
  float lift = sin(3.141593 * t);
  float s = uv.x * 2.0 - 1.0;
  float curl = lift * (1.82 + (uv.y - 0.5) * 0.72);
  float angle = 3.141593 * t + curl * (0.5 * s - 0.57) + (uv.y - 0.5) * lift * 0.34;
  float arc = max(0.0001, s * curl * 0.5);
  float radius = position.x * sin(arc) / arc;
  float tangent = angle + arc;
  vec3 across = vec3(uTurnDir, 0.0, 0.0);
  vec3 slope = across * cos(tangent) + uPaperNormal * sin(tangent);
  // Preserve the curved surface slope at rest on either side of the spine.
  slope -= uPaperNormal * n.x / max(0.25, dot(n, uPaperNormal));
  vec3 up = cross(uPaperNormal, vec3(1.0, 0.0, 0.0));
  n = normalize(cross(slope, up));
  return vec3(0., position.yz) + across * (radius * cos(angle))
    + uPaperNormal * (radius * sin(angle) + 0.0016);
}
`

const ink = /* glsl */ `
varying float vLeaf;
uniform sampler2D uSpread, uPrevious;
uniform float uTurnProgress, uTurnDir, uInkReveal, uOpen;
uniform vec4 uHoverRect;

vec3 journalInk(vec2 uv) {
  bool turning = uTurnDir != 0.0;
  float lift = sin(3.141593 * uTurnProgress);
  float shade = 1.0;
  bool old = false;
  if (vLeaf > 0.5) {
    old = gl_FrontFacing == (uTurnDir > 0.);
    uv.x = 0.5 + (uv.x - 0.5) * uTurnDir * (old ? 1. : -1.);
    shade -= 0.15 * lift * abs(uv.x - 0.5);
  } else if (turning) {
    old = (uv.x - 0.5) * uTurnDir < 0.0;
    float edge = 0.5 + 0.5 * uTurnDir * cos(3.141593 * uTurnProgress);
    shade -= lift * 0.34 * exp(-abs(uv.x - edge) * 12.0);
  }
  vec3 page = old ? texture2D(uPrevious, uv).rgb : texture2D(uSpread, uv).rgb;
  if (!old && uInkReveal < 1.) {
    float tooth = texture2D(bumpMap, uv * 4.0).r;
    float bloom = smoothstep(0., 0.72, uInkReveal * 1.24 - 0.34 * uv.y - tooth * 0.18);
    page = mix(vec3(0.80, 0.58, 0.33), page, bloom);
  }
  if (!turning && uHoverRect.z > 0.) {
    vec2 distanceToEdge = min(uv - uHoverRect.xy, uHoverRect.zw - uv);
    vec2 wash = smoothstep(vec2(0.), vec2(0.045, 0.026), distanceToEdge);
    page *= mix(vec3(1.), vec3(0.93, 0.80, 0.65), wash.x * wash.y);
  }
  return page * shade;
}
`

export function bindJournalShaders(material, normal) {
  const uniforms = {
    uSpread: { value: material.map }, uPrevious: { value: material.map },
    uPaperNormal: { value: normal }, uTurnProgress: { value: 0 }, uTurnDir: { value: 0 },
    uInkReveal: { value: 0 }, uOpen: { value: 0 }, uHoverRect: { value: new Vector4(0, 0, 0, 0) },
  }
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = leaf + shader.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vLeaf = aLeaf;
        vec3 paperPosition = position;
        if (aLeaf > 0.5) paperPosition = turnLeaf(objectNormal);`)
      .replace('#include <begin_vertex>', 'vec3 transformed = paperPosition;')
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', ink + '\nvoid main() {')
      .replace('#include <map_fragment>', `#include <map_fragment>
        if (uOpen > 0.) diffuseColor.rgb = mix(diffuseColor.rgb, journalInk(vMapUv), uOpen);`)
  }
  material.customProgramCacheKey = () => 'arcana-journal'
  return uniforms
}
