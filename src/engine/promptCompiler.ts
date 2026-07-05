import type { CompiledShaderBrief, ShaderPreset, Vec3 } from '../types';
import { EFFECTS } from './effectLibrary';
import { PALETTES, PRESETS, withCommon } from './shaderLibrary';

const CANDIDATES: ShaderPreset[] = [...PRESETS, ...EFFECTS.map((effect) => effect.preset)];

const KEYWORDS: Array<{ terms: string[]; preset: string; reason: string }> = [
  { terms: ['pearl', 'mercury', 'luxury', 'editorial', 'silk', 'cream', 'fashion'], preset: 'liquid-mercury-pearl', reason: 'luxury/pearl language maps to molten editorial shimmer.' },
  { terms: ['aurora', 'northern', 'spectral', 'ambient', 'desktop', 'night', 'sky'], preset: 'aurora-silk-kernel', reason: 'aurora/desktop language maps to slow luminous spectral bands.' },
  { terms: ['object', 'sdf', '3d', 'raymarch', 'sculpture', 'product', 'crystal'], preset: 'obsidian-bloom-object', reason: 'object/product language maps to the raymarched ceremonial form.' },
  { terms: ['moss', 'forest', 'green', 'topographic', 'topology', 'calm', 'botanical'], preset: 'moss-gold-topology', reason: 'nature/topology language maps to botanical contour lines.' },
  { terms: ['ember', 'fire', 'molten', 'energy', 'music', 'filigree', 'hot'], preset: 'ember-filigree', reason: 'energy/fire language maps to molten linework.' },
  { terms: ['chrome', 'glass', 'porcelain', 'minimal', 'clean', 'blue', 'premium'], preset: 'porcelain-chrome-ripple', reason: 'glass/minimal language maps to porcelain chrome ripples.' },
  { terms: ['caustic', 'water', 'underwater', 'ocean', 'aqua', 'deep', 'abyss', 'marine'], preset: 'abyssal-caustics', reason: 'water/depth language maps to folded-sine caustics and volumetric god-rays.' },
  { terms: ['iridescence', 'nacre', 'abalone', 'pearl', 'bubble', 'soap', 'oil', 'spectral', 'bismuth', 'opalescent'], preset: 'nacre-iridescence', reason: 'iridescent/thin-film language maps to physically-based spectral interference.' },
  { terms: ['ink', 'sumi', 'calligraphy', 'marbling', 'brush', 'flow', 'paper', 'wash', 'japan', 'sumi-e'], preset: 'sumi-calligraphy', reason: 'ink/flow language maps to divergence-free curl-noise marbling.' },
  { terms: ['mandala', 'kaleidoscope', 'gold', 'gilded', 'symmetry', 'damascene', 'sacred', 'filigree', 'geometric'], preset: 'gilded-mandala', reason: 'symmetry/gold language maps to the kaleidoscopic Voronoi inlay.' },
  { terms: ['plasma', 'voltaic', 'lightning', 'electric', 'arc', 'energy', 'charge', 'neon', 'violet', 'tesla'], preset: 'voltaic-plasma', reason: 'energy/plasma language maps to raymarched dielectric breakdown channels.' },
  { terms: ['liquid metal', 'liquid-metal', 'chrome', 'mercury', 'silver', 'reflective', 'brand metal'], preset: 'logo-liquid-metal', reason: 'liquid metal/logo language maps to silhouette-preserving chrome material.' },
  { terms: ['heatmap', 'thermal', 'thermo', 'false color', 'heat wave', 'inner glow', 'outer glow'], preset: 'image-heatmap', reason: 'heatmap/thermal language maps to Paper-style animated heat waves and glow.' },
  { terms: ['inferno', 'cartography', 'contour scan', 'contour map'], preset: 'image-inferno-contours', reason: 'inferno/cartography language maps to static false-color contours.' },
  { terms: ['gem smoke', 'gemsmoke', 'gem-smoke', 'smoke', 'smoky', 'colored smoke', 'jewel smoke'], preset: 'asset-gem-smoke', reason: 'gem smoke language maps to Paper-style colored smoke composited inside and around the upload.' },
  { terms: ['crystal vapor', 'faceted vapor', 'jewel facets', 'crystal object', 'crystal', 'vapor', 'relight', 'product object'], preset: 'object-crystal-vapor-relight', reason: 'crystal/faceted object language maps to the original crystal vapor relight.' },
  { terms: ['spectral glass', 'prism', 'refraction', 'dispersion', 'chromatic aberration'], preset: 'image-spectral-glass', reason: 'prism/refraction language maps to gradient-normal spectral glass.' },
  { terms: ['pulse border', 'pulsing border', 'neon border', 'outline', 'wrap', 'stroke', 'glow border', 'paper border'], preset: 'asset-pulse-border', reason: 'border/wrap language maps to the universal silhouette SDF pulse wrapper.' },
  { terms: ['thin film', 'soap bubble', 'oil film', 'interference'], preset: 'field-thin-film-iridescence', reason: 'thin-film language maps to phenomenon-derived spectral interference.' },
  { terms: ['caustic lattice', 'pool caustic', 'water caustic', 'refracted seams'], preset: 'field-caustic-lattice', reason: 'caustic language maps to phenomenon-derived water light lattices.' }
];

function scorePrompt(prompt: string, presetId: string): number {
  const lower = prompt.toLowerCase();
  const row = KEYWORDS.find((item) => item.preset === presetId);
  const keywordScore = row ? row.terms.reduce((sum, term) => sum + (lower.includes(term) ? 4 : 0), 0) : 0;
  const preset = CANDIDATES.find((item) => item.id === presetId)!;
  const tagScore = preset.tags.reduce((sum, tag) => sum + (lower.includes(tag) ? 2 : 0), 0);
  const nameScore = preset.name.toLowerCase().split(/\s+/).reduce((sum, term) => sum + (lower.includes(term) ? 3 : 0), 0);
  return keywordScore + tagScore + nameScore;
}

function pickPreset(prompt: string): { preset: ShaderPreset; reason: string } {
  const scored = CANDIDATES.map((preset) => ({ preset, score: scorePrompt(prompt, preset.id) }))
    .sort((a, b) => b.score - a.score);
  const best = scored[0];
  const row = KEYWORDS.find((item) => item.preset === best.preset.id);
  return {
    preset: best.score <= 0 ? CANDIDATES[Math.abs(hashString(prompt)) % CANDIDATES.length] : best.preset,
    reason: best.score <= 0 ? 'No exact visual keyword hit; selected a seeded elegant base.' : row?.reason ?? 'Prompt matched preset tags.'
  };
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h | 0;
}

function paletteFromPrompt(prompt: string, base: readonly [Vec3, Vec3, Vec3, Vec3]): readonly [Vec3, Vec3, Vec3, Vec3] {
  const lower = prompt.toLowerCase();
  if (/red|pink|rose|coral|brand|burnbar/.test(lower)) return [[0.02, 0.015, 0.025], [0.18, 0.12, 0.24], [0.96, 0.36, 0.42], [0.50, 0.50, 1.0]];
  if (/green|moss|forest|olive|botanical/.test(lower)) return PALETTES.moss;
  if (/gold|amber|sun|warm|ember/.test(lower)) return PALETTES.ember;
  if (/blue|ice|porcelain|chrome|clean/.test(lower)) return PALETTES.porcelain;
  return base;
}

function generatedBody(prompt: string, baseId: string): string {
  const h = Math.abs(hashString(prompt));
  const swirl = 0.7 + (h % 17) / 23;
  const detail = 2.0 + (h % 11) * 0.18;
  const speed = 0.035 + (h % 7) * 0.006;
  const shape = baseId.includes('object') ? 'object' : baseId.includes('topology') ? 'contour' : baseId.includes('ember') ? 'filigree' : 'field';

  if (shape === 'object') {
    return withCommon(`
float scene(vec3 p) {
  p.xy *= rot(u_time * ${speed.toFixed(3)} + u_seed * 0.01);
  p.xz *= rot(0.4 + sin(u_time * 0.07) * 0.2);
  vec3 q = abs(p);
  float jewel = (q.x + q.y + q.z - ${swirl.toFixed(3)}) * 0.57735;
  float shell = abs(jewel) - 0.045;
  shell += sin((p.x - p.y + p.z) * ${(14 + (h % 9)).toFixed(1)} + u_time * 0.35) * 0.01;
  return shell;
}
vec3 normalAt(vec3 p) {
  vec2 e = vec2(0.002, 0.0);
  return normalize(vec3(scene(p + e.xyy) - scene(p - e.xyy), scene(p + e.yxy) - scene(p - e.yxy), scene(p + e.yyx) - scene(p - e.yyx)));
}
void main() {
  vec2 uv = normalizedUv();
  vec3 ro = vec3(0.0, 0.0, 2.75);
  vec3 rd = normalize(vec3(uv, -1.7));
  float t = 0.0;
  float halo = 0.0;
  bool hit = false;
  for (int i = 0; i < 70; i++) {
    float d = scene(ro + rd * t);
    halo += 0.011 / (0.03 + abs(d));
    if (abs(d) < 0.0018) { hit = true; break; }
    t += max(0.006, d * 0.72);
    if (t > 5.0) break;
  }
  vec3 col = u_palette0;
  if (hit) {
    vec3 p = ro + rd * t;
    vec3 n = normalAt(p);
    float fres = pow(1.0 - max(dot(n, -rd), 0.0), 4.0);
    float diff = max(dot(n, normalize(vec3(-0.35, 0.7, 0.55))), 0.0);
    col = mix(u_palette1 * 0.45, u_palette2, diff) + u_palette3 * fres;
  }
  col += (u_palette2 + u_palette3) * halo * 0.018;
  col *= 1.0 - smoothstep(0.6, 1.3, length(uv)) * 0.65;
  fragColor = vec4(pow(col, vec3(0.92)), 1.0);
}`);
  }

  return withCommon(`
void main() {
  vec2 uv = normalizedUv();
  vec2 p = uv * ${detail.toFixed(3)};
  p += (u_mouse - 0.5) * 0.22;
  p *= rot(${(0.08 + (h % 5) * 0.05).toFixed(3)} * sin(u_time * 0.11));
  float primary = fbm(p + vec2(u_time * ${speed.toFixed(3)}, -u_time * ${(speed * 0.7).toFixed(3)}));
  float secondary = fbm(p * ${swirl.toFixed(3)} - primary + u_seed * 0.037);
  float line = sin((primary + secondary) * ${(9 + (h % 14)).toFixed(1)} + u_time * ${(0.25 + (h % 7) * 0.04).toFixed(2)});
  float ink = smoothstep(0.78, 1.0, line) * 0.55;
  float glow = pow(max(0.0, line), 5.0) * 0.24;
  float shade = 1.0 - smoothstep(0.55, 1.28, length(uv)) * 0.68;
  vec3 col = mix(u_palette0, palette(0.18 + 0.72 * secondary), smoothstep(0.06, 0.92, primary));
  col += u_palette2 * ink + u_palette3 * glow;
  col *= shade;
  fragColor = vec4(pow(col, vec3(0.93)), 1.0);
}`);
}

export function compileBrief(prompt: string): CompiledShaderBrief {
  const cleanPrompt = prompt.trim() || 'elegant bespoke shader, efficient luxury background, slow motion, editorial polish';
  const { preset, reason } = pickPreset(cleanPrompt);
  const palette = paletteFromPrompt(cleanPrompt, preset.palette);
  const seed = Math.abs(hashString(cleanPrompt)) % 10000 / 100;
  const generated: ShaderPreset = {
    ...preset,
    id: `bespoke-${preset.id}`,
    name: `Bespoke ${preset.name}`,
    description: `Generated from: “${cleanPrompt}”`,
    tagline: 'Prompt-shaped local shader, ready for LLM refinement.',
    fragmentShader: generatedBody(cleanPrompt, preset.id),
    palette,
    seed,
    tags: Array.from(new Set([...preset.tags, 'bespoke', 'generated']))
  };

  const imaginePrompt = [
    'Create a reference still for a procedural shader and GPU kernel, not a flat illustration.',
    cleanPrompt,
    'Elegant bespoke visual system, refined material language, slow ambient motion implied, clean negative space, premium website hero background, no text, no logos.',
    'Use subtle texture, cinematic lighting, disciplined color palette, high-end design object sensibility.'
  ].join(' ');

  return {
    preset: generated,
    prompt: cleanPrompt,
    imaginePrompt,
    rationale: [reason, `Seed ${seed.toFixed(2)} creates deterministic motion and palette variation.`, 'Shader uses analytic noise/math only: no texture fetches, no external assets.']
  };
}

export function sanitizeShaderSource(source: string): string {
  let shader = source.trim();
  shader = shader.replace(/^```(?:glsl|wgsl|c|cpp)?/i, '').replace(/```$/i, '').trim();
  if (!shader.startsWith('#version 300 es')) {
    shader = withCommon(shader);
  }
  return shader;
}
