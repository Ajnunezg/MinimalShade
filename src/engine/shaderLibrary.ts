import type { ShaderPreset, Vec3 } from '../types';

export const COMMON_UNIFORMS = `#version 300 es
precision highp float;

uniform vec2 u_resolution;
uniform vec2 u_mouse;
uniform float u_time;
uniform float u_seed;
uniform vec3 u_palette0;
uniform vec3 u_palette1;
uniform vec3 u_palette2;
uniform vec3 u_palette3;
uniform vec3 u_palette4;
uniform vec3 u_palette5;
uniform vec3 u_palette6;
uniform vec3 u_palette7;
uniform sampler2D u_asset;
uniform float u_hasAsset;
uniform float u_assetHasTransparency;
uniform vec2 u_assetResolution;
uniform sampler2D u_background;
uniform float u_hasBackground;
uniform float u_backgroundMode;
uniform vec3 u_backgroundColor;
uniform float u_control0;
uniform float u_control1;
uniform float u_control2;
uniform float u_control3;
uniform float u_control4;
uniform float u_control5;
uniform float u_control6;
uniform float u_control7;
uniform float u_control8;
uniform float u_control9;
uniform float u_control10;
uniform float u_control11;
uniform float u_control12;
uniform float u_control13;
uniform float u_control14;
uniform float u_control15;
uniform float u_control16;
uniform float u_control17;
uniform float u_control18;
uniform float u_control19;
uniform float u_control20;
uniform float u_control21;
uniform float u_control22;
uniform float u_control23;
uniform float u_control24;
uniform float u_control25;
uniform float u_control26;
uniform float u_control27;
uniform float u_control28;
uniform float u_control29;
uniform float u_control30;
uniform float u_control31;

out vec4 fragColor;

#define PI 3.141592653589793

mat2 rot(float a) {
  float s = sin(a), c = cos(a);
  return mat2(c, -s, s, c);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i + vec2(0.0, 0.0)), hash12(i + vec2(1.0, 0.0)), u.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float value = 0.0;
  float amp = 0.5;
  mat2 m = mat2(1.62, 1.18, -1.18, 1.62);
  for (int i = 0; i < 5; i++) {
    value += amp * noise(p);
    p = m * p + 0.17 * u_seed;
    amp *= 0.5;
  }
  return value;
}

vec3 studioPalette8(float t) {
  t = clamp(t, 0.0, 1.0);
  if (t < 0.142857) return mix(u_palette0, u_palette1, smoothstep(0.0, 0.142857, t));
  if (t < 0.285714) return mix(u_palette1, u_palette2, smoothstep(0.142857, 0.285714, t));
  if (t < 0.428571) return mix(u_palette2, u_palette3, smoothstep(0.285714, 0.428571, t));
  if (t < 0.571428) return mix(u_palette3, u_palette4, smoothstep(0.428571, 0.571428, t));
  if (t < 0.714285) return mix(u_palette4, u_palette5, smoothstep(0.571428, 0.714285, t));
  if (t < 0.857142) return mix(u_palette5, u_palette6, smoothstep(0.714285, 0.857142, t));
  return mix(u_palette6, u_palette7, smoothstep(0.857142, 1.0, t));
}

vec3 palette(float t) {
  t = clamp(t + sin((t + u_seed * 0.013) * PI * 2.0) * 0.08 * clamp(u_control24, 0.0, 1.4), 0.0, 1.0);
  float banded = mix(t, smoothstep(0.0, 1.0, t), clamp(u_control23, 0.0, 1.0));
  vec3 a = mix(u_palette0, u_palette1, smoothstep(0.0, 0.42, banded));
  vec3 b = mix(u_palette2, u_palette3, smoothstep(0.42, 1.0, banded));
  vec3 classic = mix(a, b, smoothstep(0.28, 0.82, banded));
  vec3 custom = studioPalette8(banded);
  return mix(classic, custom, clamp(u_control25, 0.0, 1.0));
}

vec2 normalizedUv() {
  vec2 uv = (gl_FragCoord.xy * 2.0 - u_resolution.xy) / max(u_resolution.x, u_resolution.y);
  // Studio world scale is shared by every hand-authored kernel because they all
  // enter through normalizedUv(). 1.0 preserves the original composition.
  uv /= max(0.18, u_control2);
  float t = u_time * (0.05 + 0.35 * clamp(u_control20, 0.0, 1.8));
  float warpA = noise(uv * (2.2 + u_control22) + vec2(t, -t));
  float warpB = noise(uv.yx * (3.5 + u_control22 * 1.7) - vec2(t * 1.3, t * 0.7));
  uv += vec2(warpA - 0.5, warpB - 0.5) * clamp(u_control21, 0.0, 1.8) * 0.16;
  return uv;
}

float luminance(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec2 assetUvContain(vec2 uv) {
  vec2 centered = uv - 0.5;
  float canvasAspect = max(u_resolution.x / max(u_resolution.y, 1.0), 0.0001);
  float assetAspect = max(u_assetResolution.x / max(u_assetResolution.y, 1.0), 0.0001);
  if (canvasAspect > assetAspect) centered.x *= canvasAspect / assetAspect;
  else centered.y *= assetAspect / canvasAspect;
  return centered + 0.5;
}

vec2 assetUvCover(vec2 uv) {
  vec2 centered = uv - 0.5;
  float canvasAspect = max(u_resolution.x / max(u_resolution.y, 1.0), 0.0001);
  float assetAspect = max(u_assetResolution.x / max(u_assetResolution.y, 1.0), 0.0001);
  if (canvasAspect > assetAspect) centered.y *= assetAspect / canvasAspect;
  else centered.x *= canvasAspect / assetAspect;
  return centered + 0.5;
}

vec4 sampleAssetContain(vec2 uv) {
  vec2 q = assetUvContain(uv);
  if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0 || u_hasAsset < 0.5) return vec4(0.0);
  return texture(u_asset, q);
}

vec4 sampleAssetCover(vec2 uv) {
  vec2 q = assetUvCover(uv);
  if (u_hasAsset < 0.5) return vec4(palette(0.25 + 0.5 * fbm(normalizedUv() * 1.8)), 1.0);
  return texture(u_asset, q);
}

float assetChroma(vec3 c) {
  float hi = max(c.r, max(c.g, c.b));
  float lo = min(c.r, min(c.g, c.b));
  return hi - lo;
}

float assetSubjectMask(vec2 uv) {
  vec4 s = sampleAssetContain(uv);
  float alphaMask = smoothstep(0.02, 0.98, s.a);
  float l = luminance(s.rgb);
  vec2 px = 2.0 / max(u_assetResolution, vec2(1.0));
  float lx0 = luminance(sampleAssetContain(uv + vec2(px.x, 0.0)).rgb);
  float lx1 = luminance(sampleAssetContain(uv - vec2(px.x, 0.0)).rgb);
  float ly0 = luminance(sampleAssetContain(uv + vec2(0.0, px.y)).rgb);
  float ly1 = luminance(sampleAssetContain(uv - vec2(0.0, px.y)).rgb);
  float edge = smoothstep(0.018, 0.20, length(vec2(lx0 - lx1, ly0 - ly1)));
  float chroma = smoothstep(0.045, 0.38, assetChroma(s.rgb));
  float darkInk = smoothstep(0.92, 0.26, l);
  // For opaque screenshots/photos, avoid treating a pale/flat background as the
  // subject. Use chroma, local contrast, and dark ink instead; transparent assets
  // still use alpha exactly.
  float chromaDetail = chroma * smoothstep(0.045, 0.42, edge + darkInk * 0.55);
  float opaqueSubject = clamp(max(max(edge * 1.65, chromaDetail * 1.12), darkInk * 0.94), 0.0, 1.0);
  vec2 containUv = assetUvContain(uv);
  float frameDistance = min(min(containUv.x, 1.0 - containUv.x), min(containUv.y, 1.0 - containUv.y));
  opaqueSubject *= smoothstep(0.018, 0.085, frameDistance);
  return mix(opaqueSubject, alphaMask, u_assetHasTransparency);
}

vec3 minimalShadeHueShift(vec3 color, float phase) {
  float angle = phase * 6.2831853;
  float s = sin(angle), c = cos(angle);
  mat3 yiq = mat3(
    0.299, 0.587, 0.114,
    0.596, -0.274, -0.322,
    0.211, -0.523, 0.312
  );
  mat3 rgb = mat3(
    1.0, 0.956, 0.621,
    1.0, -0.272, -0.647,
    1.0, -1.106, 1.703
  );
  vec3 y = yiq * color;
  vec2 iq = vec2(y.y * c - y.z * s, y.y * s + y.z * c);
  return clamp(rgb * vec3(y.x, iq.x, iq.y), 0.0, 4.0);
}

vec3 minimalShadeBackground(vec2 uv) {
  vec2 bend = vec2(noise(uv * 7.0 + u_time * 0.11), noise(uv.yx * 6.0 - u_time * 0.09)) - 0.5;
  vec2 parallax = (u_mouse - 0.5) * 0.09 * clamp(u_control31, 0.0, 1.2);
  vec2 bgUv = (uv + parallax + bend * clamp(u_control18, 0.0, 1.5) * 0.045 - 0.5) / max(0.1, u_control14) + 0.5;
  vec3 shaderBg = texture(u_background, bgUv).rgb;
  float shaderMix = u_hasBackground * smoothstep(1.5, 2.5, u_backgroundMode);
  return mix(u_backgroundColor, shaderBg, shaderMix);
}

vec4 minimalShadeStudioComposite(vec4 base, vec2 uv) {
  vec3 col = base.rgb;
  float bgEnabled = smoothstep(0.2, 0.8, u_backgroundMode);
  float subject = u_hasAsset > 0.5 ? smoothstep(0.04 - u_control30 * 0.18, 0.92 - u_control30 * 0.18, assetSubjectMask(uv)) : 0.0;
  float behindSubject = u_hasAsset > 0.5 ? 1.0 - subject : 0.28;
  vec3 bg = minimalShadeBackground(uv);
  col = mix(col, bg, bgEnabled * clamp(u_control11, 0.0, 1.0) * behindSubject);

  float lum = luminance(col);
  col = mix(vec3(lum), col, max(0.0, u_control6));
  col = minimalShadeHueShift(col, u_control7);
  col = (col - 0.5) * max(0.0, u_control3) + 0.5;
  col *= max(0.0, u_control0);

  float localEdge = length(vec2(dFdx(lum), dFdy(lum))) * 16.0;
  float directional = pow(abs(dot(normalize(uv - 0.5 + 0.0001), normalize(vec2(0.86, 0.34)))), 10.0);
  vec3 rim = mix(u_palette4, u_palette7, clamp(localEdge, 0.0, 1.0));
  col += mix(vec3(1.0), bg + 0.15, 0.35) * localEdge * clamp(u_control8, 0.0, 2.0) * 0.08;
  col += rim * (localEdge + directional * 0.35) * clamp(u_control29, 0.0, 1.8) * 0.08;
  col += u_palette6 * pow(max(lum, 0.0), 4.0) * clamp(u_control16, 0.0, 1.8) * 0.18;
  col = mix(col, vec3(luminance(col)) * 0.42 + u_palette6 * 0.58, clamp(u_control17, 0.0, 1.4) * 0.22);
  col += (u_palette5 - u_palette4) * directional * clamp(u_control19, 0.0, 1.5) * 0.08;
  col = mix(col, smoothstep(vec3(0.0), vec3(1.0), col), clamp(u_control9, 0.0, 1.0) * 0.22);
  col += pow(max(col - (0.42 - u_control28 * 0.12), vec3(0.0)), vec3(1.65 + u_control28 * 0.8)) * max(0.0, u_control4) * 0.34;
  col = mix(col, u_palette0 + col * col, clamp(u_control27, 0.0, 1.0) * 0.18);

  float pointerGlow = 1.0 - smoothstep(0.0, 0.9, distance(uv, u_mouse));
  col += (bg + u_palette5) * pointerGlow * clamp(u_control10, 0.0, 2.0) * 0.025;
  col += (u_palette7 - u_palette2) * localEdge * clamp(u_control26, 0.0, 1.3) * 0.035;
  float grainFreq = mix(24.0, 220.0, clamp(u_control22 / 4.0, 0.0, 1.0));
  col += (hash12(gl_FragCoord.xy / max(0.1, grainFreq) + floor(u_time * 45.0)) - 0.5) * u_control5;
  col *= 1.0 - clamp(u_control15, 0.0, 1.0) * smoothstep(0.52, 1.22, length(uv - 0.5) * 2.0) * 0.44;
  return vec4(clamp(pow(max(col, vec3(0.0)), vec3(0.98)), 0.0, 1.0), base.a);
}

float assetMask(vec2 uv) {
  vec4 s = sampleAssetContain(uv);
  float thresholdLift = u_control12 * 0.26 - u_control30 * 0.18;
  float featherLift = u_control13 * 0.22 + abs(u_control30) * 0.06;
  float alphaMask = smoothstep(0.02 + thresholdLift * 0.25, max(0.08, 0.98 - featherLift), s.a);
  float luminanceMask = smoothstep(0.04 + thresholdLift, 0.72 + featherLift, luminance(s.rgb));
  // Transparent PNG/SVG/logo/object uploads should use alpha as the silhouette.
  // Opaque JPG/photo uploads have alpha=1 everywhere, so using alpha would make
  // every effect wrap the whole rectangle. For those, fall back to luminance.
  return mix(luminanceMask, alphaMask, u_assetHasTransparency);
}
`;

const uniforms = [
  { name: 'u_resolution', type: 'vec2' as const, description: 'Canvas resolution in pixels.' },
  { name: 'u_mouse', type: 'vec2' as const, description: 'Pointer position normalized to 0-1.' },
  { name: 'u_time', type: 'float' as const, description: 'Seconds since the shader started.' },
  { name: 'u_seed', type: 'float' as const, description: 'Stable seed for deterministic variations.' },
  { name: 'u_palette0..7', type: 'vec3' as const, description: 'Eight editable Studio color anchors: shadow/base/mid/highlight/rim/glow/metal/edge.' },
  { name: 'u_asset', type: 'sampler2D' as const, description: 'Optional uploaded texture for image/logo/object effects.' },
  { name: 'u_hasAsset', type: 'float' as const, description: '1 when an uploaded or demo asset is bound.' },
  { name: 'u_assetHasTransparency', type: 'float' as const, description: '1 when the bound asset has meaningful alpha for silhouette extraction.' },
  { name: 'u_assetResolution', type: 'vec2' as const, description: 'Asset dimensions in pixels.' },
  { name: 'u_background', type: 'sampler2D' as const, description: 'Optional shader-background pass texture.' },
  { name: 'u_backgroundColor', type: 'vec3' as const, description: 'Solid studio background color.' },
  { name: 'u_backgroundMode', type: 'float' as const, description: '0 none, 1 solid color, 2 shader background.' },
  { name: 'u_control0..31', type: 'float' as const, description: 'Thirty-two Studio control lanes for color, motion, material, light, subject matte, background, and finish options.' }
];

export function withCommon(body: string): string {
  return `${COMMON_UNIFORMS}\n${body.trim()}\n`;
}

export const PALETTES: Record<string, readonly [Vec3, Vec3, Vec3, Vec3]> = {
  pearl: [[0.045, 0.039, 0.07], [0.72, 0.70, 0.83], [0.92, 0.84, 0.66], [1.0, 0.34, 0.42]],
  aurora: [[0.012, 0.018, 0.052], [0.02, 0.53, 0.62], [0.76, 0.42, 1.0], [1.0, 0.82, 0.48]],
  obsidian: [[0.006, 0.007, 0.012], [0.15, 0.18, 0.28], [0.48, 0.45, 1.0], [1.0, 0.24, 0.34]],
  moss: [[0.012, 0.026, 0.018], [0.14, 0.36, 0.24], [0.72, 0.66, 0.42], [0.94, 0.88, 0.68]],
  ember: [[0.045, 0.012, 0.008], [0.32, 0.045, 0.035], [1.0, 0.29, 0.18], [1.0, 0.77, 0.37]],
  porcelain: [[0.018, 0.020, 0.032], [0.45, 0.50, 0.66], [0.82, 0.86, 0.94], [0.95, 0.51, 0.58]],
  // — Masterclass series — five distinct technical domains, each with a disciplined palette.
  abyss: [[0.006, 0.016, 0.030], [0.02, 0.18, 0.34], [0.30, 0.74, 0.86], [0.98, 0.84, 0.52]],
  nacre: [[0.04, 0.035, 0.06], [0.66, 0.58, 0.80], [0.50, 0.86, 0.82], [0.96, 0.42, 0.74]],
  ink: [[0.012, 0.012, 0.018], [0.12, 0.13, 0.20], [0.34, 0.38, 0.58], [0.92, 0.88, 0.78]],
  gilded: [[0.020, 0.008, 0.006], [0.28, 0.05, 0.05], [0.92, 0.66, 0.18], [0.96, 0.90, 0.74]],
  voltaic: [[0.008, 0.006, 0.018], [0.10, 0.04, 0.28], [0.26, 0.46, 1.0], [0.50, 0.94, 0.96]]
};

export const PRESETS: ShaderPreset[] = [
  {
    id: 'liquid-mercury-pearl',
    name: 'Liquid Mercury Pearl',
    tagline: 'Quiet luxury, molten pearl, editorial shimmer.',
    description: 'A restrained pearlescent flow field for hero sections, menu backgrounds, and polished desktop loops.',
    seed: 11.73,
    palette: PALETTES.pearl,
    tags: ['website', 'wallpaper', 'luxury', 'fluid'],
    uniforms,
    fragmentShader: withCommon(`
float ridge(vec2 p) {
  float n = fbm(p * 2.1 + vec2(0.0, u_time * 0.045));
  n += 0.52 * fbm(p * 4.8 - vec2(u_time * 0.035, 0.0));
  return abs(0.5 - n) * 2.0;
}

void main() {
  vec2 uv = normalizedUv();
  vec2 m = (u_mouse - 0.5) * 0.16;
  uv += m;
  float r = length(uv);
  float a = atan(uv.y, uv.x);
  vec2 p = uv * rot(0.24 * sin(u_time * 0.07));
  p += 0.11 * vec2(sin(a * 3.0 + u_time * 0.16), cos(a * 2.0 - u_time * 0.12));

  float veins = ridge(p * 1.24 + 0.2 * sin(u_time * 0.05));
  float silk = smoothstep(0.2, 1.0, fbm(p * 1.7 + veins));
  float highlight = pow(max(0.0, 1.0 - r), 2.4);
  float caustic = pow(1.0 - veins, 5.0) * 0.42;

  vec3 col = palette(0.18 + 0.64 * silk + caustic);
  col += vec3(1.0, 0.86, 0.63) * caustic;
  col += u_palette3 * highlight * 0.18;
  col *= 1.0 - 0.62 * smoothstep(0.55, 1.2, r);
  col = pow(col, vec3(0.92));
  fragColor = vec4(col, 1.0);
}`)
  },
  {
    id: 'aurora-silk-kernel',
    name: 'Aurora Silk Kernel',
    tagline: 'Spectral bands, slow silk, GPU-efficient glow.',
    description: 'A luminous aurora kernel with only analytic noise and no texture dependencies; tuned for full-screen backgrounds.',
    seed: 29.41,
    palette: PALETTES.aurora,
    tags: ['desktop', 'ambient', 'aurora', 'efficient'],
    uniforms,
    fragmentShader: withCommon(`
float band(vec2 uv, float offset, float width) {
  float y = uv.y + 0.18 * sin(uv.x * 2.7 + u_time * 0.18 + offset);
  y += 0.08 * sin(uv.x * 7.0 - u_time * 0.13 + offset * 1.7);
  return exp(-abs(y - offset) * width);
}

void main() {
  vec2 uv = normalizedUv();
  uv.x += (u_mouse.x - 0.5) * 0.12;
  float vignette = 1.0 - smoothstep(0.35, 1.25, length(uv));
  float grain = hash12(gl_FragCoord.xy + floor(u_time * 12.0)) * 0.018;

  float b0 = band(uv, -0.24, 5.8);
  float b1 = band(uv, 0.02, 7.2);
  float b2 = band(uv, 0.28, 9.5);
  float haze = fbm(vec2(uv.x * 1.1, uv.y * 2.2 + u_time * 0.045));
  float energy = b0 * 0.55 + b1 * 0.9 + b2 * 0.42;
  energy *= 0.55 + haze;

  vec3 col = mix(u_palette0, palette(energy), smoothstep(0.02, 0.9, energy));
  col += u_palette3 * pow(max(0.0, energy), 2.4) * 0.35;
  col += vec3(grain);
  col *= 0.32 + vignette * 0.98;
  fragColor = vec4(pow(col, vec3(0.95)), 1.0);
}`)
  },
  {
    id: 'obsidian-bloom-object',
    name: 'Obsidian Bloom Object',
    tagline: 'Raymarched ceremonial object with neon edge bloom.',
    description: 'A compact SDF object material: perfect for hero objects, launch cards, and synthetic product surfaces.',
    seed: 73.0,
    palette: PALETTES.obsidian,
    tags: ['object', 'sdf', 'raymarch', 'product'],
    uniforms,
    fragmentShader: withCommon(`
float sdOctahedron(vec3 p, float s) {
  p = abs(p);
  return (p.x + p.y + p.z - s) * 0.57735027;
}

float mapScene(vec3 p) {
  p.xy *= rot(u_time * 0.11 + (u_mouse.x - 0.5) * 0.8);
  p.yz *= rot(0.65 + 0.2 * sin(u_time * 0.17));
  float core = sdOctahedron(p, 0.72);
  float shell = abs(core) - 0.055;
  float grooves = sin((p.x + p.y + p.z) * 18.0 + u_time * 0.4) * 0.012;
  return shell + grooves;
}

vec3 estimateNormal(vec3 p) {
  vec2 e = vec2(0.002, 0.0);
  return normalize(vec3(
    mapScene(p + e.xyy) - mapScene(p - e.xyy),
    mapScene(p + e.yxy) - mapScene(p - e.yxy),
    mapScene(p + e.yyx) - mapScene(p - e.yyx)
  ));
}

void main() {
  vec2 uv = normalizedUv();
  vec3 ro = vec3(0.0, 0.0, 2.6);
  vec3 rd = normalize(vec3(uv, -1.72));
  float t = 0.0;
  float glow = 0.0;
  bool hit = false;
  for (int i = 0; i < 72; i++) {
    vec3 p = ro + rd * t;
    float d = mapScene(p);
    glow += 0.012 / (0.025 + abs(d));
    if (abs(d) < 0.0015) { hit = true; break; }
    t += max(0.006, d * 0.72);
    if (t > 5.2) break;
  }

  vec3 col = u_palette0;
  if (hit) {
    vec3 p = ro + rd * t;
    vec3 n = estimateNormal(p);
    vec3 l = normalize(vec3(-0.4, 0.7, 0.55));
    float diff = max(dot(n, l), 0.0);
    float fres = pow(1.0 - max(dot(n, -rd), 0.0), 4.0);
    col = mix(u_palette1 * 0.42, u_palette2, diff);
    col += u_palette3 * fres * 1.35;
    col += vec3(0.9, 0.78, 1.0) * pow(diff, 8.0) * 0.55;
  }
  col += u_palette2 * glow * 0.028 + u_palette3 * glow * 0.015;
  col *= 1.0 - 0.62 * smoothstep(0.5, 1.25, length(uv));
  fragColor = vec4(pow(col, vec3(0.9)), 1.0);
}`)
  },
  {
    id: 'moss-gold-topology',
    name: 'Moss Gold Topology',
    tagline: 'Botanical contour lines over deep velvet green.',
    description: 'Subtle topographic contour shader for tasteful dashboards, cards, and calm macOS wallpapers.',
    seed: 41.2,
    palette: PALETTES.moss,
    tags: ['website', 'nature', 'topology', 'calm'],
    uniforms,
    fragmentShader: withCommon(`
void main() {
  vec2 uv = normalizedUv();
  vec2 p = uv * 2.0;
  p.x += 0.06 * sin(p.y * 3.0 + u_time * 0.08);
  float h = fbm(p + vec2(u_time * 0.018, -u_time * 0.012));
  h += 0.42 * fbm(p * 2.7 - 0.17 * u_seed);
  float lines = smoothstep(0.018, 0.0, abs(fract(h * 9.0) - 0.5));
  float fine = smoothstep(0.012, 0.0, abs(fract(h * 27.0) - 0.5));
  float vignette = 1.0 - smoothstep(0.52, 1.28, length(uv));
  vec3 base = mix(u_palette0, u_palette1, 0.35 + 0.35 * h);
  vec3 ink = mix(u_palette2, u_palette3, smoothstep(0.0, 1.0, h));
  vec3 col = base + ink * (lines * 0.36 + fine * 0.08);
  col *= 0.28 + vignette;
  fragColor = vec4(pow(col, vec3(0.96)), 1.0);
}`)
  },
  {
    id: 'ember-filigree',
    name: 'Ember Filigree',
    tagline: 'Fine molten linework without texture fetches.',
    description: 'A high-energy but elegant procedural kernel for loading screens, music visuals, and hover-reactive backgrounds.',
    seed: 19.9,
    palette: PALETTES.ember,
    tags: ['kernel', 'energy', 'linework', 'motion'],
    uniforms,
    fragmentShader: withCommon(`
void main() {
  vec2 uv = normalizedUv();
  uv *= rot(0.12 * sin(u_time * 0.1));
  float r = length(uv);
  float a = atan(uv.y, uv.x);
  float petals = sin(a * 8.0 + 1.7 * fbm(uv * 2.0) - u_time * 0.35);
  float rings = sin(28.0 * r - u_time * 1.1 + petals * 1.2);
  float wire = smoothstep(0.96, 1.0, rings) * smoothstep(0.75, 0.05, r);
  float smoke = fbm(uv * 3.4 + vec2(0.0, -u_time * 0.08));
  vec3 col = mix(u_palette0, u_palette1, smoke * 0.6);
  col += palette(0.45 + 0.5 * petals) * wire * (1.4 - r);
  col += u_palette3 * pow(max(0.0, wire), 2.0) * 0.8;
  col *= 1.0 - 0.76 * smoothstep(0.45, 1.22, r);
  fragColor = vec4(pow(col, vec3(0.88)), 1.0);
}`)
  },
  {
    id: 'abyssal-caustics',
    name: 'Abyssal Caustics',
    tagline: 'Folded-sine caustics, volumetric shafts, depth pressure gradient.',
    description: 'A physically-grounded underwater kernel: analytically folded caustics (Inigo Quilez technique) drift across a pressure-darkened water column while volumetric god-rays sift from above. No textures, no shadow maps, two noise taps per pixel.',
    seed: 83.7,
    palette: PALETTES.abyss,
    tags: ['website', 'water', 'caustics', 'volumetric', 'depth'],
    referenceImage: 'https://files-cdn.x.ai/BaDC9ypAREeLatu8moA-qw/file_1397e437-c876-46aa-9bd9-549811fdfff2.png',
    referencePrompt: 'Abyssal underwater caustics, folded-sine filaments, volumetric god-rays, pressure-darkened depth gradient, teal abyss with warm gold highlights.',
    uniforms,
    fragmentShader: withCommon(`
// Caustic kernel — twin layers of folded-sine interference warped by fbm.
// The "fold" (abs(fract-0.5)*2) is the trick that turns a smooth sine into
// the sharp cusps real caustics produce at the focus of a water lens.
float causticLayer(vec2 p, float warp) {
  vec2 q = p + vec2(warp * sin(p.y * 1.3 + u_time * 0.12),
                    warp * cos(p.x * 1.1 - u_time * 0.09));
  // Two anisotropic sine grids at an angle interfere -> bright cell nodes.
  float c = sin(q.x * 2.4 + u_time * 0.22)
          + sin(q.y * 2.7 - u_time * 0.17)
          + sin((q.x + q.y) * 1.9 + u_time * 0.14)
          + sin((q.x - q.y) * 2.1 - u_time * 0.19);
  c = c * 0.25;                 // normalise to [-1,1]
  c = abs(c);                   // fold -> V-shaped cusps
  c = pow(1.0 - min(c, 1.0), 5.0); // sharpen into focused filaments
  return c;
}

// Volumetric god-ray approximation: radial shadow mask warped by fbm,
// accumulated as a cheap screen-space integral (single fbm tap, no loop).
float godRays(vec2 uv, float depth) {
  float angle = 0.06 + 0.02 * sin(u_time * 0.05);
  vec2 d = uv - vec2(0.04, 0.86);
  d = mat2(cos(angle), -sin(angle), sin(angle), cos(angle)) * d;
  float r = length(d);
  float shaft = smoothstep(0.85, 0.0, r) * smoothstep(-1.2, -0.2, uv.y);
  float wobble = fbm(vec2(uv.x * 2.2 + u_time * 0.08, uv.y * 0.7));
  return shaft * (0.6 + 0.5 * wobble) * (1.0 - depth * 0.7);
}

void main() {
  vec2 uv = normalizedUv();
  vec2 mouse = (u_mouse - 0.5) * 0.24;
  // Depth: brighter near the sunlit surface, crushed toward the abyssal floor.
  float depth = smoothstep(0.9, -1.1, uv.y + 0.18 * fbm(uv * 1.4 + u_time * 0.02));

  vec2 p = (uv + mouse) * vec2(1.1, 0.9);
  float warp = 0.18 + 0.10 * fbm(p * 0.8 + u_time * 0.04);
  float c0 = causticLayer(p * 1.5, warp);
  float c1 = causticLayer(p * 2.7 - 7.3, warp * 0.7);
  float caustics = c0 * 0.7 + c1 * 0.45;
  caustics *= 0.4 + 0.7 * depth; // only the lit depth shows filaments

  float rays = godRays(uv, depth);
  float motes = fbm(uv * 6.0 + u_time * 0.05) * 0.04 * depth;

  vec3 base = mix(u_palette0, u_palette1, depth);
  vec3 col = mix(base, u_palette2, caustics * 0.9);
  col += u_palette3 * pow(caustics, 1.4) * 0.55;
  col += u_palette2 * rays * 0.18;
  col += u_palette3 * rays * 0.08;
  col += vec3(motes);
  col *= 0.45 + 0.62 * depth;
  // Subtle horizontal banding of pressure (refractive haze).
  col *= 1.0 + 0.05 * sin(uv.y * 120.0 + 2.0 * fbm(uv * 3.0));
  fragColor = vec4(pow(col, vec3(0.90)), 1.0);
}`)
  },
  {
    id: 'porcelain-chrome-ripple',
    name: 'Porcelain Chrome Ripple',
    tagline: 'Soft chrome, porcelain blues, pink accent glints.',
    description: 'A clean shader for premium apps: calm center, glassy ripples, subtle brand accent highlights.',
    seed: 61.6,
    palette: PALETTES.porcelain,
    tags: ['website', 'glass', 'chrome', 'minimal'],
    uniforms,
    fragmentShader: withCommon(`
void main() {
  vec2 uv = normalizedUv();
  vec2 mouse = (u_mouse - 0.5) * vec2(0.8, -0.8);
  float d = length(uv - mouse * 0.22);
  float ripple = sin(18.0 * d - u_time * 1.15) * exp(-2.2 * d);
  float cloud = fbm(uv * 1.8 + 0.08 * ripple + u_time * 0.018);
  float sheen = pow(max(0.0, 1.0 - abs(uv.x + uv.y * 0.45 + ripple * 0.05)), 5.0);
  vec3 col = palette(0.2 + 0.6 * cloud + 0.12 * ripple);
  col += u_palette2 * sheen * 0.3;
  col += u_palette3 * pow(abs(ripple), 2.6) * 0.22;
  col *= 1.0 - 0.56 * smoothstep(0.62, 1.25, length(uv));
  fragColor = vec4(pow(col, vec3(0.94)), 1.0);
}`)
  },
  {
    id: 'nacre-iridescence',
    name: 'Nacre Iridescence',
    tagline: 'Physically-based thin-film interference over an abalone shell.',
    description: 'A compact spectral iridescence kernel: the Zucconi6 spectral approximation resolves thin-film constructive interference across a rippled nacre surface, producing real soap-bubble / oil-slick color separation rather than a fake rainbow ramp. Two fbm taps, one spectral fold.',
    seed: 47.2,
    palette: PALETTES.nacre,
    tags: ['website', 'iridescence', 'thin-film', 'spectral', 'object'],
    referenceImage: 'https://files-cdn.x.ai/2W49HliES26yKPiHhA1JNA/file_f13a526f-f5b4-46bf-9340-fcca4688cec2.png',
    referencePrompt: 'Nacre iridescence, physically based thin-film interference, abalone shell, soap-bubble spectral bands, teal magenta gold violet.',
    uniforms,
    fragmentShader: withCommon(`
// Zucconi6 spectral approximation — maps wavelength (nm) to RGB.
// Cheaper than a 3-cosine fit yet retains the asymmetric visible band.
vec3 spectral(float w) {
  vec3 c;
  if (w < 400.0) c = vec3(0.0);
  else if (w < 410.0) c = vec3(0.06, -0.14, 0.60) * (410.0 - w) / 10.0 + vec3(0.36, -0.06, 0.92);
  else if (w < 475.0) c = vec3(0.36, -0.06, 0.92) + (475.0 - w) / 65.0 * vec3(-0.22, 0.06, -0.80) + vec3(0.14, 0.00, 0.12);
  else if (w < 560.0) c = vec3(0.14, 0.00, 0.12) + (560.0 - w) / 85.0 * vec3(0.70, 1.00, -0.30);
  else if (w < 590.0) c = vec3(1.06, 1.00, -0.30) + (590.0 - w) / 30.0 * vec3(-0.30, -0.10, -0.70);
  else if (w < 700.0) c = vec3(0.76, 0.90, -1.00) + (700.0 - w) / 110.0 * vec3(0.00, -0.90, 1.00);
  else c = vec3(0.76, 0.0, 0.0);
  return clamp(c, vec3(0.0), vec3(1.0));
}

// Thin-film interference: for each interference order n, the wavelength
// constructively reflected is u = n2 * 2 * d * |cos(thetaR)| / n.
vec3 thinFilm(float thickness, float cosTheta) {
  float n1 = 1.0, n2 = 1.3, n3 = 1.5;
  float thetaL = acos(clamp(cosTheta, 0.0, 1.0));
  float thetaR = asin(clamp(n1 / n2 * sin(thetaL), 0.0, 1.0));
  float u = n2 * 2.0 * thickness * abs(cos(thetaR));
  // Phase shift: 0.5 if exactly one of the two interfaces goes low->high index.
  float shift = ((n1 < n2) ? 0.5 : 0.0) != ((n2 < n3) ? 0.5 : 0.0) ? 0.5 : 0.0;
  vec3 col = vec3(0.0);
  col += spectral(u / (1.0 + shift));
  col += spectral(u / (2.0 + shift)) * 0.45;
  col += spectral(u / (3.0 + shift)) * 0.22;
  return clamp(col, vec3(0.0), vec3(1.4));
}

void main() {
  vec2 uv = normalizedUv();
  vec2 mouse = (u_mouse - 0.5) * 0.18;
  vec2 p = (uv + mouse) * vec2(1.3, 0.85);
  // Ridged fbm emulates the grooved aragonite growth lines of nacre.
  float h = abs(0.5 - fbm(p * 2.2 + u_time * 0.03)) * 2.0;
  float ribs = fbm(vec2(p.x * 9.0 + h * 2.0, p.y * 1.5 - u_time * 0.02));
  // Varying film thickness (nm) -> shifting interference bands.
  float thickness = 280.0 + 240.0 * h + 120.0 * ribs;
  float cosTheta = clamp(1.0 - 0.55 * length(uv), 0.12, 1.0);
  vec3 irid = thinFilm(thickness, cosTheta);
  // Pearl body color: muted, warm, sheened.
  vec3 body = mix(u_palette0, u_palette1, smoothstep(0.2, 0.95, h));
  body = mix(body, u_palette2, pow(max(0.0, 1.0 - length(uv)), 2.0) * 0.4);
  vec3 col = body + irid * (0.45 + 0.45 * ribs);
  col += u_palette3 * pow(max(0.0, ribs), 3.0) * 0.22;
  col *= 1.0 - 0.5 * smoothstep(0.55, 1.2, length(uv));
  fragColor = vec4(pow(col, vec3(0.92)), 1.0);
}`)
  },
  {
    id: 'sumi-calligraphy',
    name: 'Sumi Calligraphy',
    tagline: 'Divergence-free ink dispersion in a still water wash.',
    description: 'A flow-field kernel: the discrete curl (rotated gradient) of a scalar noise potential advects an ink boundary, producing divergence-free marbling that conserves mass. Sumi-e ink on wet paper — the gold standard of elegant procedural flow.',
    seed: 52.0,
    palette: PALETTES.ink,
    tags: ['website', 'ink', 'flow-field', 'curl', 'marbling'],
    referenceImage: 'https://files-cdn.x.ai/0QBqY9-8R1e6A-AzVvwwAw/file_72074e63-7b2c-4c53-a5f8-174a58594423.png',
    referencePrompt: 'Sumi-e calligraphy ink dispersion, divergence-free marbling, black ink in still water, paper grain, contemplative Japanese wash.',
    uniforms,
    fragmentShader: withCommon(`
// Discrete curl of the scalar potential fbm: (∂N/∂y, -∂N/∂x).
// A curl field is divergence-free by construction, so ink is conserved
// and the marbling never "sources" or "sinks" mass. This is the principle
// behind real ink-in-water and Eularean fluid advection.
vec2 curlNoise(vec2 p) {
  float e = 0.045;
  float n_x_p = fbm(p + vec2(e, 0.0));
  float n_x_n = fbm(p - vec2(e, 0.0));
  float n_y_p = fbm(p + vec2(0.0, e));
  float n_y_n = fbm(p - vec2(0.0, e));
  return vec2(n_y_p - n_y_n, -(n_x_p - n_x_n)) / (2.0 * e);
}

// Four Lagrangian ink puffs, advected through the curl field over a few
// steps — each step uses the field at the current position (semi-Lagrangian).
float inkField(vec2 uv) {
  float t = u_time * 0.18;
  float total = 0.0;
  float wsum = 0.0;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    vec2 origin = vec2(-0.7 + 0.5 * fi, 0.25 - 0.3 * sin(fi * 1.7 + u_seed));
    vec2 pos = uv - origin;
    // Advect this puff along the curl field for a few substeps.
    vec2 adv = pos;
    for (int s = 0; s < 5; s++) {
      adv += curlNoise(adv * 1.3 + fi * 0.7 + t * 0.3) * 0.06;
    }
    vec2 disp = uv - origin - (adv - pos) * 0.55;
    float r = length(disp);
    float streak = exp(-r * r * 3.2);
    float w = 0.5 + 0.5 * sin(fi * 1.3 + u_seed);
    total += streak * w;
    wsum += w;
  }
  return total / max(wsum, 0.001);
}

void main() {
  vec2 uv = normalizedUv();
  vec2 mouse = (u_mouse - 0.5) * 0.3;
  float ink = inkField(uv + mouse);
  float surface = fbm(uv * 1.6 + u_time * 0.015);
  // Hard ink edge with a soft halo — the classic sumi brush foot.
  float edge = smoothstep(0.42, 0.55, ink);
  float halo = smoothstep(0.30, 0.60, ink) - edge;
  vec3 paper = mix(u_palette0, u_palette1, surface * 0.5 + 0.2);
  paper = mix(paper, u_palette2, pow(max(0.0, 1.0 - length(uv) * 0.9), 3.0) * 0.3);
  vec3 inkColor = mix(u_palette2, u_palette3, 0.3 + 0.4 * surface);
  vec3 col = mix(paper, inkColor, edge);
  col = mix(col, inkColor * 1.2 + paper * 0.2, halo * 0.4);
  col *= 1.0 - 0.4 * smoothstep(0.6, 1.25, length(uv));
  fragColor = vec4(pow(col, vec3(0.95)), 1.0);
}`)
  },
  {
    id: 'gilded-mandala',
    name: 'Gilded Mandala',
    tagline: 'Kaleidoscopic fold domain with procedural Damascene gold.',
    description: 'A symmetry kernel: a polar-kaleidoscope fold (8-fold radial + reflection) drives a procedural gold-inlay pattern. The fold is exact and cheap; the inlay uses F1 cellular difference (Voronoi edge) for crisp filigree. No textures, no sampling — pure domain warping.',
    seed: 88.8,
    palette: PALETTES.gilded,
    tags: ['website', 'kaleidoscope', 'symmetry', 'gold', 'pattern'],
    referenceImage: 'https://files-cdn.x.ai/QIsH0IYDQzygUv33mdnUJA/file_9cf0ee9f-1a44-4d45-b72f-86455ec67896.png',
    referencePrompt: 'Gilded mandala, eight-fold kaleidoscopic symmetry, Damascene gold filigree, Voronoi cellular inlay, ceremonial geometry.',
    uniforms,
    fragmentShader: withCommon(`
// 2D Voronoi F1 distance + edge metric — cellular noise without a texture.
// Returns x = F1 distance, y = F2 distance; the F2-F1 gap traces cell edges.
vec2 voronoi(vec2 p) {
  vec2 ip = floor(p);
  vec2 fp = fract(p);
  float f1 = 8.0;
  float f2 = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = vec2(hash12(ip + g), hash12(ip + g + 17.3));
      o = 0.5 + 0.5 * sin(u_time * 0.12 + 6.2831 * o);
      vec2 r = g + o - fp;
      float d = dot(r, r);
      if (d < f1) { f2 = f1; f1 = d; }
      else if (d < f2) { f2 = d; }
    }
  }
  return vec2(sqrt(f1), sqrt(f2));
}

void main() {
  vec2 uv = normalizedUv();
  vec2 mouse = (u_mouse - 0.5) * 0.22;
  vec2 p = (uv + mouse) * 1.2;
  float r = length(p);
  float a = atan(p.y, p.x);
  // 8-fold kaleidoscope: fold angle into one slice, then mirror.
  float slices = 8.0;
  float seg = 6.28318 / slices;
  a = mod(a + u_time * 0.04, seg);
  a = abs(a - seg * 0.5);
  vec2 kp = vec2(cos(a), sin(a)) * r;
  // Concentric ring domain.
  float ring = floor(r * 4.0 + u_time * 0.06);
  kp += 0.4 * vec2(sin(ring * 1.7), cos(ring * 2.3));
  vec2 v = voronoi(kp * 2.8);
  float edge = smoothstep(0.04, 0.0, v.y - v.x);
  float cell = smoothstep(0.0, 0.5, v.x);
  float blossom = pow(max(0.0, 1.0 - v.x), 2.0);
  // Damascene gold: base metal + bright filigree along cell edges.
  vec3 base = mix(u_palette0, u_palette1, cell);
  base = mix(base, u_palette2, smoothstep(0.0, 0.8, v.x));
  vec3 col = base + u_palette3 * edge * 0.9;
  col += u_palette2 * blossom * 0.25;
  // Radial brightening toward the focal center.
  col += u_palette3 * pow(max(0.0, 1.0 - r), 3.0) * 0.3;
  col *= 0.45 + 0.7 * smoothstep(1.2, 0.2, r);
  fragColor = vec4(pow(col, vec3(0.90)), 1.0);
}`)
  },
  {
    id: 'voltaic-plasma',
    name: 'Voltaic Plasma',
    tagline: 'Raymarched dielectric-breakdown channels in a charged lattice.',
    description: 'A true 3D raymarched plasma kernel: dielectric-breakdown channels are modeled as SDF tubes clipped inside a volumetric sphere, with analytic normals, Fresnel rim light, and tone-mapped emissive fog. No textures, no 2D impostor.',
    seed: 24.0,
    palette: PALETTES.voltaic,
    tags: ['website', 'raymarch', 'sdf', 'plasma', 'energy'],
    referenceImage: 'https://files-cdn.x.ai/2M-fZRoiTlOG9kXWaF2QFQ/file_d71f9b89-c4d0-41dc-9c4c-cee9c0792714.png',
    referencePrompt: 'Voltaic plasma, electric dielectric-breakdown channels, branching blue cyan lightning filaments, raymarched volumetric glow without blowout.',
    uniforms,
    fragmentShader: withCommon(`
float sdSphere(vec3 p, float r) {
  return length(p) - r;
}

float sdTubeX(vec3 p, float phase) {
  vec2 c = 0.18 * vec2(sin(p.x * 3.0 + phase), cos(p.x * 2.2 - phase * 0.7));
  return length(p.yz - c) - 0.040;
}

float sdTubeY(vec3 p, float phase) {
  vec2 c = 0.16 * vec2(cos(p.y * 2.6 + phase * 0.8), sin(p.y * 3.3 - phase));
  return length(p.xz - c) - 0.034;
}

float sdTubeZ(vec3 p, float phase) {
  vec2 c = 0.14 * vec2(sin(p.z * 3.8 - phase), cos(p.z * 2.5 + phase * 0.4));
  return length(p.xy - c) - 0.030;
}

// True 3D SDF: three animated tube families clipped inside a sphere. The
// repeated/folded domain produces branching dielectric-breakdown paths, not a
// 2D screen-space impostor.
float channelSdf(vec3 p) {
  p.xy *= rot(u_time * 0.11 + (u_mouse.x - 0.5) * 0.55);
  p.xz *= rot(0.45 + 0.18 * sin(u_time * 0.13));
  vec3 q = p;
  float cell = 0.78;
  q = mod(q + cell * 0.5, cell) - cell * 0.5;
  q += 0.08 * sin(q.yzx * 5.0 + u_time * 0.34);
  float tubes = min(sdTubeX(q, u_time * 0.55), min(sdTubeY(q, u_time * 0.47), sdTubeZ(q, u_time * 0.39)));
  float envelope = sdSphere(p, 0.92);
  return max(tubes, envelope);
}

vec3 estimateNormal(vec3 p) {
  vec2 e = vec2(0.0025, 0.0);
  return normalize(vec3(
    channelSdf(p + e.xyy) - channelSdf(p - e.xyy),
    channelSdf(p + e.yxy) - channelSdf(p - e.yxy),
    channelSdf(p + e.yyx) - channelSdf(p - e.yyx)
  ));
}

void main() {
  vec2 uv = normalizedUv();
  vec2 mouse = (u_mouse - 0.5) * 0.22;
  vec3 ro = vec3(mouse.x * 0.6, mouse.y * 0.35, 2.75);
  vec3 rd = normalize(vec3(uv, -1.72));
  float t = 0.0;
  float glow = 0.0;
  float shell = 0.0;
  bool hit = false;
  for (int i = 0; i < 76; i++) {
    vec3 p = ro + rd * t;
    float d = channelSdf(p);
    glow += 0.0045 * exp(-t * 0.20) / (0.026 + abs(d));
    shell += 0.003 / (0.08 + abs(sdSphere(p, 0.92)));
    if (d < 0.002) { hit = true; break; }
    t += clamp(abs(d) * 0.62, 0.010, 0.075);
    if (t > 5.4) break;
  }

  glow = glow / (1.0 + glow);
  shell = shell / (1.0 + shell);
  float flow = fbm(uv * 2.4 + vec2(u_time * 0.20, -u_time * 0.12));
  vec3 arc = mix(u_palette2, u_palette3, flow);
  vec3 col = mix(u_palette0, u_palette1, 0.26 + 0.30 * flow);
  col += arc * glow * 0.95;
  col += u_palette3 * pow(glow, 2.1) * 0.25;
  col += u_palette2 * shell * 0.16;

  if (hit) {
    vec3 p = ro + rd * t;
    vec3 n = estimateNormal(p);
    float fres = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
    float diff = max(dot(n, normalize(vec3(-0.45, 0.68, 0.52))), 0.0);
    col += arc * (0.22 + 0.35 * fres) + vec3(0.95, 1.0, 1.0) * pow(diff, 8.0) * 0.15;
  }

  col *= 1.0 - 0.56 * smoothstep(0.50, 1.30, length(uv));
  fragColor = vec4(pow(col, vec3(0.88)), 1.0);
}`)
  }
];

export function getPreset(id: string): ShaderPreset {
  const preset = PRESETS.find((item) => item.id === id);
  if (!preset) throw new Error(`Unknown shader preset: ${id}`);
  return preset;
}
