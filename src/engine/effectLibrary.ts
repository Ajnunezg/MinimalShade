import type { EffectSpec, ShaderPreset, Vec3 } from '../types';
import { PALETTES, withCommon } from './shaderLibrary';

const assetUniforms = [
  { name: 'u_asset', type: 'sampler2D' as const, description: 'Uploaded image/logo/object texture bound by the renderer.' },
  { name: 'u_hasAsset', type: 'float' as const, description: '1 when an uploaded or demo asset is active.' },
  { name: 'u_assetHasTransparency', type: 'float' as const, description: '1 when alpha is meaningful for silhouette wrapping; 0 makes masks use luminance.' },
  { name: 'u_assetResolution', type: 'vec2' as const, description: 'Source asset pixel resolution.' }
];

const coreUniforms = [
  { name: 'u_resolution', type: 'vec2' as const, description: 'Canvas resolution in pixels.' },
  { name: 'u_mouse', type: 'vec2' as const, description: 'Pointer position normalized to 0-1.' },
  { name: 'u_time', type: 'float' as const, description: 'Seconds since the shader started.' },
  { name: 'u_seed', type: 'float' as const, description: 'Stable seed for deterministic variations.' },
  { name: 'u_palette0..3', type: 'vec3' as const, description: 'Four curated color anchors.' },
  ...assetUniforms
];

type EffectOptions = {
  referenceImage?: string;
  referencePrompt?: string;
  researchNotes?: string[];
};

function preset(
  id: string,
  name: string,
  tagline: string,
  description: string,
  category: EffectSpec['category'],
  assetKind: EffectSpec['assetKind'],
  palette: readonly [Vec3, Vec3, Vec3, Vec3],
  seed: number,
  tags: string[],
  fragmentBody: string,
  options: EffectOptions = {}
): EffectSpec {
  const shaderPreset: ShaderPreset = {
    id,
    name,
    tagline,
    description,
    fragmentShader: withCommon(fragmentBody),
    palette,
    seed,
    uniforms: coreUniforms,
    tags,
    referenceImage: options.referenceImage,
    referencePrompt: options.referencePrompt,
    researchNotes: options.researchNotes
  };

  return {
    id,
    name,
    tagline,
    description,
    category,
    assetKind,
    usesAsset: assetKind !== 'none',
    preset: shaderPreset,
    referenceImage: options.referenceImage,
    referencePrompt: options.referencePrompt,
    researchNotes: options.researchNotes
  };
}

export const EFFECTS: EffectSpec[] = [
  preset(
    'asset-pulse-border',
    'Pulse Border',
    'A restrained luminous contour that wraps uploads without shouting.',
    'A Paper-inspired but original silhouette wrapper: the shader builds an approximate signed-distance field from the uploaded subject mask, then applies a thin inner rim, quiet outer aura, and slow traveling pulse around arbitrary asset contours.',
    'asset',
    'logo',
    [[0.0, 0.0, 0.0], [0.05, 0.76, 0.99], [0.85, 0.08, 0.94], [1.0, 0.25, 0.18]],
    104.4,
    ['asset', 'border', 'pulse', 'glow', 'silhouette', 'text', 'logo', 'object'],
    `
float maskAt(vec2 uv) { return assetSubjectMask(uv); }

vec2 maskGradient(vec2 uv) {
  vec2 px = 1.5 / max(u_assetResolution, vec2(1.0));
  float dx = maskAt(uv + vec2(px.x, 0.0)) - maskAt(uv - vec2(px.x, 0.0));
  float dy = maskAt(uv + vec2(0.0, px.y)) - maskAt(uv - vec2(0.0, px.y));
  return vec2(dx, dy);
}

// Approximate SDF built from the live upload subject. It is intentionally local:
// enough for a fine contour aura without paying for a full distance transform.
float silhouetteSd(vec2 uv) {
  float center = maskAt(uv);
  bool inside = center > 0.5;
  float nearest = 0.090;
  for (int ring = 1; ring <= 7; ring++) {
    float r = float(ring) * 0.0085;
    for (int spoke = 0; spoke < 10; spoke++) {
      float a = (float(spoke) / 10.0) * 6.2831853;
      vec2 dir = vec2(cos(a), sin(a));
      vec2 q = uv + dir * r;
      float m = maskAt(q);
      if ((inside && m < 0.5) || (!inside && m > 0.5)) nearest = min(nearest, r);
    }
  }
  return inside ? -nearest : nearest;
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution.xy;
  vec2 p = normalizedUv();
  vec4 src = sampleAssetContain(uv);
  float mask = maskAt(uv);
  float sd = silhouetteSd(uv);
  vec2 grad = maskGradient(uv);
  float edge = smoothstep(0.018, 0.0, abs(sd));
  float border = smoothstep(0.042, 0.005, abs(sd));
  float outer = smoothstep(0.070, 0.006, sd) * step(0.0, sd);
  float inner = smoothstep(0.045, 0.000, -sd) * step(sd, 0.0);
  float smoke = fbm(p * 1.8 + grad * 0.9 + vec2(u_time * 0.035, -u_time * 0.025));
  float angle = atan(p.y, p.x) + smoke * 0.55 + u_seed * 0.013;
  float travelling = 0.5 + 0.5 * sin(u_time * 0.82 - sd * 46.0 + angle * 2.4);
  float pulse = 0.52 + 0.28 * travelling;
  vec3 neon = mix(vec3(0.62, 0.74, 1.0), vec3(1.0, 0.40, 0.50), smoothstep(0.05, 0.95, travelling));
  neon = mix(neon, vec3(0.92, 0.86, 0.72), edge * 0.18);

  vec3 bg = u_palette0 * (0.48 + 0.30 * fbm(p * 1.05));
  vec3 fill = mix(src.rgb * 0.72, src.rgb * 0.48 + neon * 0.10, inner);
  vec3 col = mix(bg, fill, smoothstep(0.05, 0.95, mask));
  col += neon * border * pulse * 0.72;
  col += neon * outer * (0.12 + 0.25 * smoke) * pulse;
  col += vec3(1.0, 0.94, 0.84) * edge * 0.34;
  col += src.rgb * mask * 0.16;
  col *= 1.0 - 0.35 * smoothstep(0.76, 1.36, length(p));
  fragColor = vec4(pow(col, vec3(0.92)), 1.0);
}`,
    {
      researchNotes: [
        'Builds a local signed-distance estimate from the uploaded subject, so the glow follows arbitrary text, logo, and object contours without wrapping opaque photo rectangles.',
        'Separates a thin inner rim, restrained outer aura, and slow traveling pulse; deliberately avoids broad neon slabs or messy rectangle borders.'
      ]
    }
  ),
  preset(
    'logo-liquid-metal',
    'Liquid Metal',
    'Paper-style mercury bands pulled through the uploaded mark.',
    'A from-scratch MinimalShade implementation of the Paper Liquid Metal behavior: animated chrome stripes, edge-contour distortion, red/blue dispersion, and tint burn all masked to the uploaded logo/text/object silhouette.',
    'logo',
    'logo',
    PALETTES.pearl,
    48.2,
    ['logo', 'liquid', 'metal', 'chrome', 'paper'],
    `
float maskAt(vec2 uv) { return assetMask(uv); }

vec2 maskGrad(vec2 uv) {
  vec2 px = 1.8 / max(u_assetResolution, vec2(1.0));
  float dx = maskAt(uv + vec2(px.x, 0.0)) - maskAt(uv - vec2(px.x, 0.0));
  float dy = maskAt(uv + vec2(0.0, px.y)) - maskAt(uv - vec2(0.0, px.y));
  return vec2(dx, dy);
}

float bandChannel(float phase, float blur, float bump, float shift) {
  float x = fract(phase + shift);
  float thinA = smoothstep(0.00, blur, x) * (1.0 - smoothstep(0.10 + 0.05 * bump, 0.16 + blur, x));
  float dark = smoothstep(0.18, 0.34 + blur, x) * (1.0 - smoothstep(0.44, 0.54 + blur, x));
  float thinB = smoothstep(0.50, 0.54 + blur, x) * (1.0 - smoothstep(0.59 + 0.08 * bump, 0.68 + blur, x));
  float ramp = smoothstep(0.58, 1.0, x);
  return clamp(0.12 + 0.78 * ramp + 0.95 * thinA + 0.45 * thinB - 0.72 * dark, 0.0, 1.0);
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution.xy;
  vec2 p = normalizedUv();
  vec4 src = sampleAssetContain(uv);
  float mask = maskAt(uv);
  vec2 g = maskGrad(uv);
  float contour = clamp(length(g) * 5.0, 0.0, 1.0);
  vec2 n = normalize(g + vec2(0.0007));
  vec2 angleDir = normalize(vec2(0.42, 0.91));
  float diagA = dot(p, angleDir);
  float diagB = dot(p, vec2(-angleDir.y, angleDir.x));
  float noise = fbm(p * 2.1 + n * 1.5 + vec2(u_time * 0.040, -u_time * 0.022));
  float edgeWarp = contour * (0.25 + 0.75 * noise);
  float bump = pow(clamp(1.0 - length(p + vec2(0.0, 0.18)), 0.0, 1.0), 1.25);
  float phase = diagA * 6.4 + diagB * 1.35 + noise * 0.85 + edgeWarp * 1.8 - u_time * 0.18;
  float blur = 0.025 + 0.075 * contour;
  float dispersion = (0.020 + 0.038 * contour) * (0.35 + 0.65 * bump);
  vec3 metal;
  metal.r = bandChannel(phase, blur, bump, dispersion + 0.018 * noise);
  metal.g = bandChannel(phase, blur * 0.82, bump, 0.0);
  metal.b = bandChannel(phase, blur, bump, -dispersion - 0.012 * noise);
  metal = mix(vec3(0.02, 0.022, 0.030), metal, 0.92);
  metal = mix(metal, vec3(1.0, 0.92, 0.72), bump * 0.16);
  metal = mix(metal, u_palette3, 0.12 * contour + 0.08 * smoothstep(0.55, 1.0, src.r));
  float rim = smoothstep(0.055, 0.0, abs(mask - 0.50));
  vec3 bg = u_palette0 * (0.66 + 0.30 * fbm(p * 1.1));
  vec3 col = mix(bg, metal, smoothstep(0.05, 0.92, mask));
  col += vec3(1.0, 0.96, 0.82) * rim * 0.62;
  col += u_palette2 * contour * mask * 0.18;
  col *= 1.0 - 0.46 * smoothstep(0.72, 1.32, length(p));
  fragColor = vec4(pow(col, vec3(0.88)), 1.0);
}`,
    {
      researchNotes: [
        'Paper reference behavior: animated stripe pattern distorted by image edges, with red/blue channel shifts and contour control.',
        'Original MinimalShade implementation: derives contour from the live alpha/luminance mask and keeps the metal inside the uploaded silhouette.'
      ]
    }
  ),
  preset(
    'image-heatmap',
    'Heatmap',
    'Animated heat waves flowing through an uploaded image or silhouette.',
    'A Paper-style heatmap treatment rebuilt for MinimalShade: inner glow, outer glow, contour energy, directional animated heat shadows, and a perceptual blue-purple-red-yellow-white ramp.',
    'image',
    'image',
    [[0.015, 0.010, 0.045], [0.08, 0.20, 0.78], [0.95, 0.08, 0.32], [1.0, 0.92, 0.45]],
    34.8,
    ['image', 'heatmap', 'thermal', 'contour', 'paper'],
    `
float signalAt(vec2 uv) {
  vec4 s = sampleAssetContain(uv);
  float l = luminance(s.rgb);
  float chroma = assetChroma(s.rgb);
  float darkInk = smoothstep(0.84, 0.24, l);
  float colorInk = smoothstep(0.16, 0.56, chroma) * smoothstep(0.82, 0.36, l);
  vec2 assetUv = assetUvContain(uv);
  float frameDistance = min(min(assetUv.x, 1.0 - assetUv.x), min(assetUv.y, 1.0 - assetUv.y));
  float frameFade = smoothstep(0.12, 0.26, frameDistance);
  return clamp(max(darkInk * 0.92, colorInk), 0.0, 1.0) * frameFade;
}

float blurSignal(vec2 uv, float radius) {
  vec2 px = radius / max(u_assetResolution, vec2(1.0));
  float s = signalAt(uv) * 0.30;
  s += signalAt(uv + vec2( px.x, 0.0)) * 0.12;
  s += signalAt(uv + vec2(-px.x, 0.0)) * 0.12;
  s += signalAt(uv + vec2(0.0,  px.y)) * 0.12;
  s += signalAt(uv + vec2(0.0, -px.y)) * 0.12;
  s += signalAt(uv + vec2( px.x,  px.y)) * 0.055;
  s += signalAt(uv + vec2(-px.x,  px.y)) * 0.055;
  s += signalAt(uv + vec2( px.x, -px.y)) * 0.055;
  s += signalAt(uv + vec2(-px.x, -px.y)) * 0.055;
  return s;
}

vec3 heatRamp(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.020, 0.010, 0.035);
  vec3 c1 = vec3(0.15, 0.035, 0.16);
  vec3 c2 = vec3(0.72, 0.10, 0.12);
  vec3 c3 = vec3(1.00, 0.45, 0.10);
  vec3 c4 = vec3(1.00, 0.82, 0.38);
  vec3 a = mix(c0, c1, smoothstep(0.00, 0.30, t));
  vec3 b = mix(c2, c3, smoothstep(0.38, 0.78, t));
  vec3 c = mix(b, c4, smoothstep(0.72, 1.00, t));
  return mix(a, c, smoothstep(0.22, 0.88, t));
}

float heatShadow(vec2 uv, float t) {
  float y = fract(uv.y - t);
  float band = smoothstep(0.10, 0.30, y) * (1.0 - smoothstep(0.32, 0.64, y));
  float bulb = exp(-dot((uv - vec2(0.50, fract(t + 0.20))) * vec2(1.0, 1.6), (uv - vec2(0.50, fract(t + 0.20))) * vec2(1.0, 1.6)) * 4.0);
  return clamp(0.32 * band + 0.42 * bulb, 0.0, 1.0);
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution.xy;
  vec2 p = normalizedUv();
  vec4 src = sampleAssetContain(uv);
  float shape = signalAt(uv);
  float innerBlur = blurSignal(uv, 6.0);
  float outerBlur = blurSignal(uv, 22.0);
  vec2 px = 2.0 / max(u_assetResolution, vec2(1.0));
  vec2 grad = vec2(signalAt(uv + vec2(px.x, 0.0)) - signalAt(uv - vec2(px.x, 0.0)), signalAt(uv + vec2(0.0, px.y)) - signalAt(uv - vec2(0.0, px.y)));
  float contour = clamp(length(grad) * 4.8, 0.0, 1.0);
  vec2 flowUv = uv - 0.5;
  flowUv = rot(-0.28) * flowUv + 0.5;
  vec2 assetUv = assetUvContain(uv);
  float frameDistance = min(min(assetUv.x, 1.0 - assetUv.x), min(assetUv.y, 1.0 - assetUv.y));
  float imageInterior = smoothstep(0.10, 0.24, frameDistance);
  float t0 = fract(u_time * 0.050);
  float wave = heatShadow(flowUv, t0) + 0.65 * heatShadow(flowUv, fract(t0 + 0.333)) + 0.42 * heatShadow(flowUv, fract(t0 + 0.666));
  float heat = shape * (0.18 + 0.42 * wave) + innerBlur * 0.18 + outerBlur * 0.055 + contour * 0.86;
  heat += (hash12(gl_FragCoord.xy + floor(u_time * 10.0)) - 0.5) * 0.018;
  heat = smoothstep(0.02, 0.95, clamp(heat, 0.0, 1.0)) * imageInterior;

  vec3 bg = vec3(0.014, 0.010, 0.020) * (0.82 + 0.24 * fbm(p * 1.2));
  vec3 thermal = heatRamp(heat);
  float coverage = smoothstep(0.12, 0.56, shape * 0.22 + innerBlur * 0.22 + contour * 0.58) * imageInterior;
  vec3 subject = mix(src.rgb * 0.55, thermal, 0.62);
  vec3 col = mix(bg, thermal, coverage);
  col = mix(col, subject, smoothstep(0.10, 0.92, shape) * 0.22);
  col += vec3(1.0, 0.74, 0.42) * contour * 0.22;
  col += vec3(1.0, 0.48, 0.24) * outerBlur * wave * 0.045 * imageInterior;
  col *= 1.0 - 0.40 * smoothstep(0.70, 1.32, length(p));
  fragColor = vec4(pow(col, vec3(0.94)), 1.0);
}`,
    {
      researchNotes: [
        'Paper reference behavior: flowing heat intensity through an input shape with inner/outer glow and contour contribution.',
        'Uses animated directional heat shadows plus live mask blur rather than a static false-color luma map.'
      ]
    }
  ),
  preset(
    'asset-gem-smoke',
    'Gem Smoke',
    'Colored smoke plumes composited inside and around any uploaded silhouette.',
    'A Paper-style Gem Smoke rebuilt as an asset wrapper: multicolor smoke gradients, independent inner/outer distortion, inner color fill, and exterior glow all tied to the uploaded alpha/luminance mask.',
    'asset',
    'logo',
    [[0.005, 0.004, 0.012], [0.10, 0.86, 0.92], [0.74, 0.30, 1.0], [1.0, 0.42, 0.62]],
    63.8,
    ['asset', 'gem', 'smoke', 'gemsmoke', 'vapor', 'paper'],
    `
float maskAt(vec2 uv) { return assetSubjectMask(uv); }

float blurMask(vec2 uv, float r) {
  vec2 px = r / max(u_assetResolution, vec2(1.0));
  float s = maskAt(uv) * 0.44;
  s += maskAt(uv + vec2( px.x, 0.0)) * 0.12;
  s += maskAt(uv + vec2(-px.x, 0.0)) * 0.12;
  s += maskAt(uv + vec2(0.0,  px.y)) * 0.12;
  s += maskAt(uv + vec2(0.0, -px.y)) * 0.12;
  s += maskAt(uv + vec2( px.x,  px.y)) * 0.02;
  s += maskAt(uv + vec2(-px.x,  px.y)) * 0.02;
  s += maskAt(uv + vec2( px.x, -px.y)) * 0.02;
  s += maskAt(uv + vec2(-px.x, -px.y)) * 0.02;
  return s;
}

vec2 smokeWarp(vec2 p, float strength) {
  vec2 q = p;
  for (int i = 1; i <= 4; i++) {
    float fi = float(i);
    q.x += strength / fi * cos(u_time * 0.22 + fi * 2.4 * q.y + u_seed * 0.01);
    q.y += strength / fi * cos(u_time * 0.18 + fi * 1.5 * q.x - u_seed * 0.01);
  }
  return q;
}

vec3 smokeGradient(float x) {
  x = clamp(x, 0.0, 1.0);
  vec3 a = mix(u_palette1 * 0.75, u_palette2 * 0.82, smoothstep(0.00, 0.52, x));
  vec3 b = mix(u_palette2 * 0.78, u_palette3 * 0.76, smoothstep(0.42, 1.00, x));
  return mix(a, b, smoothstep(0.28, 0.90, x)) * 1.34 + u_palette1 * 0.10;
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution.xy;
  vec2 p = normalizedUv();
  vec2 pointer = (u_mouse - 0.5) * 0.18;
  vec4 src = sampleAssetContain(uv);
  float alpha = maskAt(uv);
  float soft = blurMask(uv, 13.0);
  float outside = max(soft - alpha * 0.72, 0.0);
  vec2 smokeBase = rot(-0.42) * ((p + pointer) * vec2(0.92, 1.08));
  smokeBase.y += 0.08 * sin(u_time * 0.12) - 0.08;
  vec2 innerUv = smokeWarp(smokeBase + vec2(0.0, 0.22 * alpha), 0.08 + 0.14 * alpha);
  vec2 outerUv = smokeWarp(smokeBase, 0.18);
  float innerShape = exp(-dot(innerUv, innerUv) * 1.55) * (0.62 + 0.38 * fbm(innerUv * 2.0 + u_time * 0.024));
  float outerShape = exp(-dot(outerUv, outerUv) * 1.45) * (0.56 + 0.44 * fbm(outerUv * 2.35 - u_time * 0.018));
  float smokeMix = clamp(innerShape * alpha * 0.68 + outerShape * outside * 1.15, 0.0, 1.0);
  vec3 smoke = smokeGradient(smokeMix + 0.16 * fbm(smokeBase * 3.2));
  float rim = smoothstep(0.038, 0.0, abs(alpha - 0.50));
  float core = smoothstep(0.08, 0.86, alpha);
  vec3 bg = u_palette0 * (0.82 + 0.28 * fbm(p * 1.05));
  vec3 preserved = src.rgb * (0.38 + 0.16 * core);
  preserved = mix(preserved, smoke * 0.88 + preserved * 0.26, 0.76);
  vec3 col = bg;
  col = mix(col, smoke * (0.44 + 0.54 * smokeMix), smoothstep(0.030, 0.50, outside * outerShape));
  col = mix(col, preserved + smoke * 0.46, core);
  col += smoke * outside * 0.58 + (u_palette3 * 0.62 + u_palette1 * 0.34) * rim;
  col += (u_palette2 * 0.32 + smoke * 0.24) * pow(alpha, 1.8);
  col *= 0.82 + 0.12 * u_mouse.x;
  col *= 1.0 - 0.44 * smoothstep(0.76, 1.34, length(p));
  fragColor = vec4(pow(col, vec3(0.92)), 1.0);
}`,
    {
      researchNotes: [
        'Paper reference behavior: multicolor smoke fields placed over/around an uploaded shape with inner and outer distortion controls.',
        'This is smoke, not facets: no crystal shard lines; the uploaded silhouette acts as the compositing matte.'
      ]
    }
  ),
  preset(
    'image-spectral-glass',
    'Spectral Glass Lab',
    'Image refraction that behaves like a real prism, not a cheap RGB offset.',
    'A research-backed replacement for the old prism treatment: luminance-gradient normals bend the uploaded image, then red/green/blue sample at different indices of refraction for controlled chromatic dispersion.',
    'image',
    'image',
    PALETTES.porcelain,
    12.8,
    ['image', 'refraction', 'prism', 'dispersion'],
    `
float imageLuma(vec2 uv) {
  return luminance(sampleAssetCover(uv).rgb);
}

vec2 imageGradient(vec2 uv) {
  vec2 px = 1.5 / max(u_assetResolution, vec2(1.0));
  float dx = imageLuma(uv + vec2(px.x, 0.0)) - imageLuma(uv - vec2(px.x, 0.0));
  float dy = imageLuma(uv + vec2(0.0, px.y)) - imageLuma(uv - vec2(0.0, px.y));
  return vec2(dx, dy);
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution.xy;
  vec2 p = normalizedUv();
  vec2 mouse = (u_mouse - 0.5) * 0.016;
  vec2 grad = imageGradient(uv);
  float edgeEnergy = clamp(length(grad) * 4.5, 0.0, 1.0);
  vec2 normal = normalize(grad + vec2(0.0004));
  float glass = fbm(p * 1.4 + vec2(u_time * 0.018, -u_time * 0.012));
  vec2 bend = normal * (0.006 + 0.035 * edgeEnergy) + mouse + (glass - 0.5) * 0.01;

  vec4 base = sampleAssetCover(uv + bend * 0.45);
  vec3 split;
  split.r = sampleAssetCover(uv + bend * 0.84 + vec2(0.003, -0.001)).r;
  split.g = sampleAssetCover(uv + bend * 0.56).g;
  split.b = sampleAssetCover(uv + bend * 0.32 - vec2(0.003, -0.001)).b;

  float caustic = pow(edgeEnergy, 1.8) * (0.55 + 0.45 * glass);
  vec3 tint = palette(0.18 + 0.70 * glass);
  vec3 col = mix(base.rgb, split, 0.68);
  col = mix(col, tint, 0.10 + 0.22 * caustic);
  col += (u_palette2 + u_palette3) * caustic * 0.18;
  col += (hash12(gl_FragCoord.xy + floor(u_time * 20.0)) - 0.5) * 0.012;
  col *= 1.0 - 0.42 * smoothstep(0.62, 1.26, length(p));
  fragColor = vec4(pow(col, vec3(0.93)), 1.0);
}`,
    {
      researchNotes: [
        'Chromatic aberration is modeled as separate R/G/B refractive offsets rather than a uniform post-process shift.',
        'Refraction direction comes from image luminance gradients, so edges and silhouettes produce stronger spectral splitting.'
      ]
    }
  ),
  preset(
    'image-inferno-contours',
    'Inferno Contours',
    'Static inferno false-color contours for photos, scans, maps, and product imagery.',
    'A source-preserving analysis look: luminance and local contrast become a perceptually ordered inferno map with contour isolines. Kept as a useful MinimalShade original, separate from the Paper-style animated Heatmap.',
    'image',
    'image',
    PALETTES.ember,
    33.4,
    ['image', 'inferno', 'thermal', 'contour'],
    `
float imageLuma(vec2 uv) {
  return luminance(sampleAssetCover(uv).rgb);
}

vec3 infernoLite(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 a = mix(vec3(0.015, 0.010, 0.045), vec3(0.23, 0.035, 0.32), smoothstep(0.00, 0.35, t));
  vec3 b = mix(vec3(0.72, 0.12, 0.12), vec3(1.00, 0.62, 0.16), smoothstep(0.32, 0.72, t));
  vec3 c = mix(b, vec3(1.0, 0.94, 0.68), smoothstep(0.72, 1.0, t));
  return mix(a, c, smoothstep(0.22, 0.92, t));
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution.xy;
  vec2 p = normalizedUv();
  vec2 px = 2.0 / max(u_assetResolution, vec2(1.0));
  float l = imageLuma(uv);
  vec2 g = vec2(imageLuma(uv + vec2(px.x, 0.0)) - imageLuma(uv - vec2(px.x, 0.0)),
                imageLuma(uv + vec2(0.0, px.y)) - imageLuma(uv - vec2(0.0, px.y)));
  float localContrast = clamp(length(g) * 3.5, 0.0, 1.0);
  float signal = clamp(l * 0.76 + localContrast * 0.22 + 0.04 * fbm(p * 2.4 + u_time * 0.015), 0.0, 1.0);
  float major = smoothstep(0.026, 0.0, abs(fract(signal * 8.0) - 0.5));
  float minor = smoothstep(0.010, 0.0, abs(fract(signal * 32.0) - 0.5));
  vec3 col = infernoLite(signal);
  col += vec3(1.0, 0.76, 0.35) * major * 0.22 + vec3(1.0) * minor * 0.055;
  col = mix(col, sampleAssetCover(uv).rgb, 0.08); // keep a little source identity
  col *= 1.0 - 0.35 * smoothstep(0.65, 1.28, length(p));
  fragColor = vec4(pow(col, vec3(0.94)), 1.0);
}`,
    {
      researchNotes: [
        'Uses a monotonic heat/inferno-style scale to avoid jet/rainbow false-order ambiguity.',
        'Contours expose structure, making the effect useful for analysis-style visuals instead of only decoration.'
      ]
    }
  ),
  preset(
    'image-archival-halation',
    'Archival Halation',
    'Film bloom, soft grain, and edge-preserving warmth for editorial uploads.',
    'A complete replacement for the old dither effect: source-preserving highlight halation and subtle print grain, tuned to make real images usable as premium hero material.',
    'image',
    'image',
    PALETTES.pearl,
    37.9,
    ['image', 'halation', 'film', 'editorial'],
    `
void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution.xy;
  vec2 p = normalizedUv();
  vec4 src = sampleAssetCover(uv);
  vec2 px = 3.0 / max(u_assetResolution, vec2(1.0));
  vec3 blur = vec3(0.0);
  blur += sampleAssetCover(uv + vec2( px.x, 0.0)).rgb;
  blur += sampleAssetCover(uv + vec2(-px.x, 0.0)).rgb;
  blur += sampleAssetCover(uv + vec2(0.0,  px.y)).rgb;
  blur += sampleAssetCover(uv + vec2(0.0, -px.y)).rgb;
  blur *= 0.25;
  float hot = pow(max(luminance(blur) - 0.44, 0.0), 1.55) * 1.55;
  float weave = sin(gl_FragCoord.x * 0.17 + u_time * 0.05) * sin(gl_FragCoord.y * 0.21 - u_time * 0.04);
  vec3 warm = mix(vec3(1.0, 0.52, 0.38), u_palette3, 0.45 + 0.25 * weave);
  vec3 col = src.rgb;
  col = mix(col, palette(0.18 + 0.60 * luminance(src.rgb)), 0.12);
  col += warm * hot * 0.34;
  col += (hash12(gl_FragCoord.xy + floor(u_time * 12.0)) - 0.5) * 0.014;
  col *= 1.0 - 0.46 * smoothstep(0.62, 1.24, length(p));
  fragColor = vec4(pow(col, vec3(0.97)), 1.0);
}`,
    {
      researchNotes: ['Halation is driven by highlight spill from a small cross-kernel blur, not by posterizing/dithering the image.']
    }
  ),
  preset(
    'logo-chrome-vein-signet',
    'Chrome Vein Signet',
    'A brand mark becomes a veined chrome signet: reflective, alive, and still legible.',
    'The logo mask becomes a height field: finite-difference mask normals drive chrome environment bands, edge Fresnel, and living mercury-like veins. Kept as a MinimalShade original, separate from the Paper-style Liquid Metal stripe treatment.',
    'logo',
    'logo',
    PALETTES.pearl,
    48.2,
    ['logo', 'chrome', 'vein', 'signet'],
    `
float maskAt(vec2 uv) { return assetMask(uv); }

vec3 maskNormal(vec2 uv) {
  vec2 px = 2.0 / max(u_assetResolution, vec2(1.0));
  float dx = maskAt(uv + vec2(px.x, 0.0)) - maskAt(uv - vec2(px.x, 0.0));
  float dy = maskAt(uv + vec2(0.0, px.y)) - maskAt(uv - vec2(0.0, px.y));
  return normalize(vec3(-dx * 2.2, -dy * 2.2, 0.18));
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution.xy;
  vec2 p = normalizedUv();
  float mask = maskAt(uv);
  vec3 n = maskNormal(uv);
  float env = 0.5 + 0.5 * sin((n.x * 3.4 + n.y * 2.0 + p.y * 2.5) * 3.14159 + u_time * 0.36);
  float veins = pow(1.0 - abs(0.5 - fbm(p * 5.2 + n.xy * 1.7 + u_time * 0.035)) * 2.0, 4.8);
  float edge = smoothstep(0.020, 0.0, abs(mask - 0.42));
  vec3 chrome = mix(vec3(0.10, 0.09, 0.14), vec3(0.92, 0.90, 0.82), smoothstep(0.15, 0.92, env));
  chrome = mix(chrome, palette(0.30 + 0.58 * veins), 0.32);
  vec3 bg = u_palette0 * (0.70 + 0.40 * fbm(p * 1.2));
  vec3 col = mix(bg, chrome, smoothstep(0.04, 0.86, mask));
  col += u_palette3 * edge * 0.70;
  col += vec3(1.0, 0.92, 0.76) * veins * mask * 0.22;
  col *= 1.0 - 0.50 * smoothstep(0.68, 1.28, length(p));
  fragColor = vec4(pow(col, vec3(0.90)), 1.0);
}`,
    {
      researchNotes: [
        'Chrome is approximated by lighting a mask-derived normal with animated environment bands.',
        'Logo legibility is preserved by compositing metal only inside the silhouette and reserving edge Fresnel for the boundary.'
      ]
    }
  ),
  preset(
    'logo-signal-forge',
    'Signal Forge',
    'Logo motion as magnetic field lines, not random orbit dots.',
    'A useful brand animation: alpha/luminance forms contour isolines and magnetic scan paths around the mark, giving crisp product-launch motion while keeping the identity readable.',
    'logo',
    'logo',
    PALETTES.obsidian,
    55.1,
    ['logo', 'signal', 'field', 'contour'],
    `
void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution.xy;
  vec2 p = normalizedUv();
  float mask = assetMask(uv);
  float a = atan(p.y, p.x);
  float r = length(p);
  float contours = smoothstep(0.020, 0.0, abs(fract(mask * 9.0 + fbm(p * 2.0) * 0.22) - 0.5));
  float edge = smoothstep(0.028, 0.0, abs(mask - 0.48));
  float field = 0.0;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float band = sin(a * (3.0 + fi) + r * (9.0 + fi * 2.0) - u_time * (0.55 + fi * 0.08));
    field += smoothstep(0.88, 1.0, band) * exp(-r * (0.85 + fi * 0.14));
  }
  float pulse = smoothstep(0.42, 0.0, abs(fract(r * 5.0 - u_time * 0.22) - 0.5));
  vec3 bg = mix(u_palette0, u_palette1 * 0.45, fbm(p * 1.4));
  vec3 mark = mix(u_palette2 * 0.7, vec3(0.95, 0.98, 1.0), 0.45 + 0.45 * mask);
  vec3 col = bg + u_palette2 * field * 0.20 + u_palette3 * pulse * field * 0.08;
  col = mix(col, mark, smoothstep(0.12, 0.82, mask));
  col += u_palette3 * edge * 0.72 + u_palette2 * contours * mask * 0.23;
  col *= 1.0 - 0.56 * smoothstep(0.72, 1.32, r);
  fragColor = vec4(pow(col, vec3(0.92)), 1.0);
}`,
    {
      researchNotes: ['The mask is treated as scalar topology: contours and radial scan paths make the animation readable on arbitrary logos.']
    }
  ),
  preset(
    'object-crystal-vapor-relight',
    'Crystal Vapor Relight',
    'Object silhouettes filled with faceted vapor and jewel-colored depth.',
    'A practical object reveal material: the upload keeps its silhouette, while inside it a volumetric vapor field and angular crystal facets create depth without ugly plastic skinning. Kept as a MinimalShade original, separate from Paper-style Gem Smoke.',
    'object',
    'object',
    PALETTES.nacre,
    62.6,
    ['object', 'crystal', 'vapor', 'material'],
    `
float facet(vec2 p, float smoke) {
  vec2 q = p * 4.8 + smoke * 1.7;
  float a = sin(q.x * 2.1 + q.y * 1.3) + sin(q.x * -1.4 + q.y * 2.3);
  float b = sin(dot(q, vec2(2.7, -1.6))) * sin(dot(q, vec2(-1.2, 3.1)));
  return smoothstep(0.58, 1.0, abs(sin(a * 2.5 + b * 1.2)));
}

float maskAt(vec2 uv) { return assetMask(uv); }

vec3 objectNormal(vec2 uv) {
  vec2 px = 2.4 / max(u_assetResolution, vec2(1.0));
  float dx = maskAt(uv + vec2(px.x, 0.0)) - maskAt(uv - vec2(px.x, 0.0));
  float dy = maskAt(uv + vec2(0.0, px.y)) - maskAt(uv - vec2(0.0, px.y));
  float l = luminance(sampleAssetContain(uv).rgb);
  return normalize(vec3(-dx * 3.2, -dy * 3.2, 0.22 + l * 0.28));
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution.xy;
  vec2 p = normalizedUv();
  vec4 src = sampleAssetContain(uv);
  float mask = maskAt(uv);
  vec3 n = objectNormal(uv);
  vec2 mouse = (u_mouse - 0.5) * 0.22;
  vec2 flow = p + mouse + n.xy * 0.18 + vec2(0.10 * sin(p.y * 3.2 + u_time * 0.22), 0.08 * cos(p.x * 2.8 - u_time * 0.18));
  float smoke = fbm(flow * 2.6 + vec2(u_time * 0.055, -u_time * 0.026));
  smoke += 0.58 * fbm(flow * 6.4 - smoke * 1.4 + u_seed * 0.03);
  smoke = clamp(smoke * 0.82, 0.0, 1.0);
  float facets = facet(p + n.xy * 0.12, smoke);
  float shardA = smoothstep(0.035, 0.0, abs(sin(dot(p, vec2(7.0, -4.4)) + smoke * 4.0) * 0.5));
  float shardB = smoothstep(0.025, 0.0, abs(sin(dot(p, vec2(-5.3, 8.2)) - smoke * 5.0) * 0.5));
  float shards = (shardA + shardB) * smoothstep(0.10, 0.94, mask);
  float rim = smoothstep(0.040, 0.0, abs(mask - 0.48));
  float core = smoothstep(0.10, 0.95, mask);
  float innerDepth = smoothstep(0.18, 1.0, mask) * (0.55 + 0.45 * smoke);
  vec3 light = normalize(vec3(-0.35 + (u_mouse.x - 0.5) * 0.5, 0.70, 0.62));
  float diffuse = max(dot(n, light), 0.0);
  float fresnel = pow(1.0 - clamp(dot(n, vec3(0.0, 0.0, 1.0)), 0.0, 1.0), 2.6);
  vec3 gem = mix(vec3(0.05, 0.13, 0.20), u_palette1, smoke);
  gem = mix(gem, u_palette2, 0.40 + 0.38 * facets);
  gem = mix(gem, u_palette3, clamp(shards * 0.32 + pow(smoke, 3.0) * 0.34, 0.0, 0.7));
  vec3 preserved = mix(src.rgb * (0.32 + 0.65 * diffuse), gem, 0.72);
  preserved += vec3(0.95, 0.98, 1.0) * shards * 0.24 + u_palette3 * fresnel * 0.38;
  vec3 bg = u_palette0 * (0.70 + 0.35 * fbm(p * 1.1));
  vec3 col = mix(bg, preserved, core);
  col += u_palette3 * rim * 0.72 + u_palette2 * innerDepth * smoke * 0.20;
  col += vec3(0.9, 0.98, 1.0) * pow(max(diffuse, 0.0), 6.0) * core * 0.14;
  col *= 1.0 - 0.50 * smoothstep(0.74, 1.34, length(p));
  fragColor = vec4(pow(col, vec3(0.88)), 1.0);
}`,
    {
      researchNotes: [
        'Volumetric smoke is approximated with layered advected fbm inside the silhouette.',
        'Facet lines add gem depth while preserving the object outline and a portion of source color.'
      ]
    }
  ),
  preset(
    'object-spectral-relight',
    'Spectral Relight',
    'A useful product-render relight: preserve the object, improve the material.',
    'This replaces ornamental object skins with a practical shader: luminance-derived normals, rim light, contact shadow, and controlled spectral accents that keep products recognizable.',
    'object',
    'object',
    PALETTES.porcelain,
    71.7,
    ['object', 'relight', 'product', 'material'],
    `
float sourceLuma(vec2 uv) { return luminance(sampleAssetContain(uv).rgb); }

vec3 reliefNormal(vec2 uv) {
  vec2 px = 2.0 / max(u_assetResolution, vec2(1.0));
  float dx = sourceLuma(uv + vec2(px.x, 0.0)) - sourceLuma(uv - vec2(px.x, 0.0));
  float dy = sourceLuma(uv + vec2(0.0, px.y)) - sourceLuma(uv - vec2(0.0, px.y));
  return normalize(vec3(-dx * 2.5, -dy * 2.5, 0.32));
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution.xy;
  vec2 p = normalizedUv();
  vec4 src = sampleAssetContain(uv);
  float mask = assetMask(uv);
  vec3 n = reliefNormal(uv);
  vec3 l = normalize(vec3(-0.42 + (u_mouse.x - 0.5) * 0.6, 0.72, 0.55));
  float diff = max(dot(n, l), 0.0);
  float rim = pow(1.0 - max(dot(n, vec3(0.0, 0.0, 1.0)), 0.0), 2.2);
  float edge = smoothstep(0.030, 0.0, abs(mask - 0.48));
  vec3 relit = src.rgb * (0.42 + 0.72 * diff) + u_palette2 * rim * 0.20 + u_palette3 * edge * 0.25;
  vec3 bg = mix(u_palette0, u_palette1 * 0.38, fbm(p * 1.3));
  vec3 col = mix(bg, relit, smoothstep(0.03, 0.86, mask));
  col *= 1.0 - 0.48 * smoothstep(0.72, 1.34, length(p));
  fragColor = vec4(pow(col, vec3(0.95)), 1.0);
}`,
    {
      researchNotes: ['The object is not recolored wholesale; the shader preserves source RGB while deriving a normal field for product-style relighting.']
    }
  ),
  preset(
    'field-mercury-sheet',
    'Mercury Sheet',
    'Pure liquid metal as a responsive full-screen material.',
    'A texture-free liquid-metal field: analytic height normals, anisotropic chrome bands, and soft mercury ridges. Useful as a hero background even with no upload.',
    'effect',
    'none',
    PALETTES.pearl,
    84.9,
    ['effect', 'liquid', 'metal', 'field'],
    `
float heightField(vec2 p) {
  float h = fbm(p * 1.6 + vec2(u_time * 0.035, -u_time * 0.018));
  h += 0.45 * fbm(p * 4.2 - h + u_seed * 0.02);
  return h;
}

void main() {
  vec2 uv = normalizedUv();
  vec2 mouse = (u_mouse - 0.5) * 0.30;
  vec2 p = uv + mouse;
  float e = 0.018;
  float h = heightField(p);
  vec3 n = normalize(vec3(heightField(p - vec2(e, 0.0)) - heightField(p + vec2(e, 0.0)),
                         heightField(p - vec2(0.0, e)) - heightField(p + vec2(0.0, e)),
                         0.12));
  float env = 0.5 + 0.5 * sin((n.x * 4.0 + n.y * 2.7 + uv.y * 2.4) * PI + u_time * 0.18);
  float ridge = pow(1.0 - abs(0.5 - h) * 2.0, 5.0);
  vec3 metal = mix(vec3(0.08, 0.08, 0.12), vec3(0.94, 0.90, 0.80), smoothstep(0.08, 0.96, env));
  metal = mix(metal, palette(0.24 + 0.64 * h), 0.30);
  metal += u_palette3 * ridge * 0.24;
  metal *= 1.0 - 0.58 * smoothstep(0.64, 1.28, length(uv));
  fragColor = vec4(pow(metal, vec3(0.90)), 1.0);
}`,
    {
      researchNotes: ['Uses finite-difference height normals and animated environment bands to fake chrome without an environment texture.']
    }
  ),
  preset(
    'field-faceted-vapor',
    'Faceted Vapor Field',
    'A faceted vapor chamber for transitions, empty states, and launches.',
    'A pure procedural vapor volume: layered fbm advection, faceted interference lines, and controlled jewel colors with no uploaded asset required.',
    'effect',
    'none',
    PALETTES.nacre,
    93.3,
    ['effect', 'faceted', 'vapor', 'volume'],
    `
float plume(vec2 p) {
  float d = 0.0;
  float a = 0.55;
  for (int i = 0; i < 4; i++) {
    d += a * fbm(p + vec2(0.0, u_time * (0.035 + float(i) * 0.009)));
    p = rot(0.62) * p * 1.58 + d;
    a *= 0.55;
  }
  return d;
}

void main() {
  vec2 uv = normalizedUv();
  vec2 mouse = (u_mouse - 0.5) * 0.22;
  vec2 p = uv + mouse;
  float smoke = plume(p * vec2(1.0, 1.35));
  float core = exp(-dot(p, p) * 1.35) * (0.45 + smoke);
  float facets = smoothstep(0.82, 1.0, abs(sin((p.x - p.y) * 7.0 + smoke * 5.0))) * smoothstep(1.2, 0.2, length(p));
  vec3 col = mix(u_palette0, u_palette1, smoke * 0.55);
  col = mix(col, u_palette2, core * 0.55);
  col += u_palette3 * facets * 0.34 + vec3(0.85, 0.98, 1.0) * pow(core, 3.0) * 0.18;
  col *= 1.0 - 0.62 * smoothstep(0.66, 1.28, length(uv));
  fragColor = vec4(pow(col, vec3(0.92)), 1.0);
}`,
    {
      researchNotes: ['Volumetric smoke is approximated with layered fbm accumulation and depth-shaped attenuation for a cheap fullscreen field.']
    }
  ),
  preset(
    'field-thin-film-iridescence',
    'Thin Film Iridescence',
    'Soap-bubble interference bands for hero backgrounds and material studies.',
    'From the attached phenomena lookbook: a thin-film interference field with swirling thickness bands, rim darkening, and spectral color shifts inspired by soap bubbles and oil films.',
    'effect',
    'none',
    [[0.006, 0.004, 0.012], [0.05, 0.90, 0.82], [0.92, 0.18, 1.0], [1.0, 0.72, 0.12]],
    111.6,
    ['effect', 'iridescence', 'thin-film', 'soap', 'bubble'],
    `
vec3 spectrum(float t) {
  t = fract(t);
  return 0.55 + 0.45 * cos(6.2831853 * (vec3(0.00, 0.34, 0.67) + t));
}

void main() {
  vec2 uv = normalizedUv();
  vec2 p = uv;
  float r = length(p);
  float dome = sqrt(max(0.0, 1.0 - r * r * 0.72));
  vec2 flow = p;
  float swirl = atan(p.y, p.x) + 1.7 * fbm(p * 1.4 + u_time * 0.025);
  flow += 0.22 * vec2(cos(swirl), sin(swirl)) * (1.0 - r);
  float thickness = fbm(flow * 2.0 + vec2(u_time * 0.035, -u_time * 0.018));
  thickness += 0.55 * fbm(flow * 5.6 - thickness + u_seed * 0.011);
  float rings = sin((thickness * 9.5 + dome * 4.8 - r * 1.7) * 6.2831853);
  vec3 film = spectrum(thickness * 0.82 + dome * 0.26 + rings * 0.045);
  float highlight = pow(max(0.0, 1.0 - length(p - vec2(-0.28, 0.34)) * 1.7), 3.2);
  float rim = smoothstep(0.78, 1.05, r);
  vec3 col = mix(u_palette0, film, smoothstep(0.10, 0.94, 1.0 - r));
  col += vec3(1.0, 0.95, 0.78) * highlight * 0.38;
  col = mix(col, vec3(0.01, 0.006, 0.02), rim * 0.58);
  col *= 1.0 - 0.42 * smoothstep(0.80, 1.34, r);
  fragColor = vec4(pow(col, vec3(0.90)), 1.0);
}`,
    {
      referenceImage: '/references/thin-film-iridescence.png',
      referencePrompt: 'thin-film soap bubble iridescence, swirling spectral oil-film bands on black, high contrast material study',
      researchNotes: ['Derived from the attached phenomena lookbook entry for Thin-Film Iridescence: color comes from thickness/interference bands rather than a static rainbow gradient.']
    }
  ),
  preset(
    'field-caustic-lattice',
    'Caustic Lattice',
    'Swimming-pool caustic cells with bright refracted seams.',
    'From the attached phenomena lookbook: a folded-sine water caustic network with turquoise absorption, animated wave interference, and white-hot converging ridges.',
    'effect',
    'none',
    [[0.005, 0.025, 0.035], [0.02, 0.55, 0.58], [0.18, 0.95, 0.90], [1.0, 0.98, 0.82]],
    118.4,
    ['effect', 'caustic', 'water', 'lattice', 'phenomena'],
    `
float wave(vec2 p, float a, float f, float s) {
  vec2 d = vec2(cos(a), sin(a));
  return sin(dot(p, d) * f + u_time * s + 1.7 * sin(dot(p, d.yx) * (f * 0.37) - u_time * s * 0.6));
}

void main() {
  vec2 uv = normalizedUv();
  vec2 p = uv * vec2(1.35, 0.92);
  p += (u_mouse - 0.5) * 0.16;
  float w1 = wave(p, 0.15, 10.0, 0.58);
  float w2 = wave(p, 1.85, 12.5, -0.42);
  float w3 = wave(p, 2.75, 17.0, 0.34);
  float folded = abs(w1 + w2 * 0.72 + w3 * 0.48);
  float cells = pow(1.0 - smoothstep(0.14, 0.72, folded), 2.4);
  float fine = pow(1.0 - smoothstep(0.030, 0.16, abs(w1 * w2 - w3 * 0.35)), 3.0);
  float depth = fbm(p * 1.1 + vec2(0.0, u_time * 0.025));
  vec3 water = mix(u_palette0, u_palette1, 0.50 + 0.50 * depth);
  water = mix(water, u_palette2, cells * 0.55);
  water += vec3(1.0, 0.98, 0.86) * (fine * 0.55 + pow(cells, 3.0) * 0.35);
  water *= 1.0 - 0.38 * smoothstep(0.72, 1.36, length(uv));
  fragColor = vec4(pow(water, vec3(0.92)), 1.0);
}`,
    {
      referenceImage: '/references/caustic-lattice.png',
      referencePrompt: 'turquoise swimming pool caustics, white refracted cellular lattice, bright folded water light seams',
      researchNotes: ['Derived from the attached phenomena lookbook entry for Volumetric Caustics: multiple crossing waves fold into bright light ridges.']
    }
  )
];

export const EFFECT_GROUPS: Array<{ id: EffectSpec['category']; title: string; kicker: string; description: string }> = [
  { id: 'asset', title: 'Universal wrappers', kicker: 'anything with an edge', description: 'Upload text, logos, objects, or images; these kernels wrap the actual silhouette.' },
  { id: 'image', title: 'Image instruments', kicker: 'photos as systems', description: 'Prism, heatmap, and film treatments that keep uploads useful and legible.' },
  { id: 'logo', title: 'Brand materials', kicker: 'marks in motion', description: 'Liquid metal and signal-field logo kernels that preserve recognition.' },
  { id: 'object', title: 'Product materials', kicker: 'silhouette-aware', description: 'Useful relighting, smoke, and gem materials for object renders and cutouts.' },
  { id: 'effect', title: 'Fields & transitions', kicker: 'pure procedural', description: 'No asset needed: atmospheric kernels for pages, loaders, and backgrounds.' }
];
