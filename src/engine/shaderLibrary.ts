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

vec3 palette(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 a = mix(u_palette0, u_palette1, smoothstep(0.0, 0.42, t));
  vec3 b = mix(u_palette2, u_palette3, smoothstep(0.42, 1.0, t));
  return mix(a, b, smoothstep(0.28, 0.82, t));
}

vec2 normalizedUv() {
  vec2 uv = (gl_FragCoord.xy * 2.0 - u_resolution.xy) / max(u_resolution.x, u_resolution.y);
  return uv;
}
`;

const uniforms = [
  { name: 'u_resolution', type: 'vec2' as const, description: 'Canvas resolution in pixels.' },
  { name: 'u_mouse', type: 'vec2' as const, description: 'Pointer position normalized to 0-1.' },
  { name: 'u_time', type: 'float' as const, description: 'Seconds since the shader started.' },
  { name: 'u_seed', type: 'float' as const, description: 'Stable seed for deterministic variations.' },
  { name: 'u_palette0..3', type: 'vec3' as const, description: 'Four curated color anchors.' }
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
  porcelain: [[0.018, 0.020, 0.032], [0.45, 0.50, 0.66], [0.82, 0.86, 0.94], [0.95, 0.51, 0.58]]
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
  }
];

export function getPreset(id: string): ShaderPreset {
  const preset = PRESETS.find((item) => item.id === id);
  if (!preset) throw new Error(`Unknown shader preset: ${id}`);
  return preset;
}
