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
float journalInkDepth = 0.0;
float journalGoldLeaf = 0.0;

vec3 journalInk(vec2 uv) {
  bool turning = uTurnDir != 0.0;
  float lift = sin(3.141593 * uTurnProgress);
  float shade = 1.0 - 0.14 * exp(-abs(uv.x - 0.5) * 26.0);
  bool old = false;
  if (vLeaf > 0.5) {
    old = gl_FrontFacing == (uTurnDir > 0.);
    uv.x = 0.5 + (uv.x - 0.5) * uTurnDir * (old ? 1. : -1.);
    shade -= 0.16 * lift * abs(uv.x - 0.5);
  } else if (turning) {
    old = (uv.x - 0.5) * uTurnDir < 0.0;
    float edge = 0.5 + 0.5 * uTurnDir * cos(3.141593 * uTurnProgress);
    shade -= lift * 0.36 * exp(-abs(uv.x - edge) * 12.0);
  }
  vec3 page = old ? texture2D(uPrevious, uv).rgb : texture2D(uSpread, uv).rgb;
  float grain = texture2D(bumpMap, uv * vec2(10.0, 6.5)).r;
  float luma = dot(page, vec3(0.299, 0.587, 0.114));
  // Calibrated in linear RGB (sRGB CanvasTexture decoded on sample):
  // separate dried iron-gall ink from burnished antique gold leaf under candlelight.
  float chromaRB = page.r - page.b;
  float inkMask = smoothstep(0.22, 0.04, luma) * smoothstep(0.28, 0.12, chromaRB);
  float goldMask = smoothstep(0.28, 0.40, chromaRB)
    * smoothstep(0.11, 0.04, page.b)
    * smoothstep(0.48, 0.30, luma)
    * smoothstep(0.10, 0.20, luma);
  // Subtle parchment-tooth micro-breakup lets vellum fibers breathe through dry quill ink.
  float toothLift = smoothstep(0.46, 0.94, grain);
  page = mix(page, page * 1.24 + vec3(0.022, 0.013, 0.005), inkMask * toothLift * 0.34);
  // Subtle warm paper weave variation across open parchment under angled candlelight.
  page *= 0.965 + 0.065 * grain;
  if (!old && uInkReveal < 1.) {
    float tooth = texture2D(bumpMap, uv * 4.0).r;
    float bloom = smoothstep(0., 0.72, uInkReveal * 1.24 - 0.34 * uv.y - tooth * 0.18);
    page = mix(vec3(0.76, 0.55, 0.31), page, bloom);
    inkMask *= bloom;
    goldMask *= bloom;
  }
  if (!turning && uHoverRect.z > 0.) {
    vec2 distanceToEdge = min(uv - uHoverRect.xy, uHoverRect.zw - uv);
    vec2 wash = smoothstep(vec2(0.), vec2(0.045, 0.026), distanceToEdge);
    page *= mix(vec3(1.), vec3(0.93, 0.80, 0.65), wash.x * wash.y);
  }
  journalInkDepth = inkMask;
  journalGoldLeaf = goldMask;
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
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        if (uOpen > 0.) {
          roughnessFactor = clamp(roughnessFactor + uOpen * (0.14 * journalInkDepth - 0.34 * journalGoldLeaf), 0.34, 0.96);
        }`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        if (uOpen > 0.) {
          metalnessFactor = clamp(metalnessFactor + uOpen * 0.48 * journalGoldLeaf, 0.0, 0.65);
        }`)
  }
  material.customProgramCacheKey = () => 'arcana-journal-v2'
  return uniforms
}
